import net from 'node:net';
import crypto from 'node:crypto';

// Minimal RFC 6455 client used only for the Chromium DevTools protocol.
// Node 22 ships a global WebSocket; Node 20 does not, and the browser suites
// used to fail outright there with "WebSocket is not defined". This keeps the
// tests runnable on both instead of skipping the only end-to-end coverage.

const CONNECTING = 0;
const OPEN = 1;
const CLOSING = 2;
const CLOSED = 3;

const MAX_PAYLOAD = 256 * 1024 * 1024;

function encodeFrame(opcode, payload) {
  const length = payload.length;
  let header;
  if (length < 126) {
    header = Buffer.alloc(2);
    header[1] = 0x80 | length;
  } else if (length < 65536) {
    header = Buffer.alloc(4);
    header[1] = 0x80 | 126;
    header.writeUInt16BE(length, 2);
  } else {
    header = Buffer.alloc(10);
    header[1] = 0x80 | 127;
    header.writeBigUInt64BE(BigInt(length), 2);
  }
  header[0] = 0x80 | opcode;
  const mask = crypto.randomBytes(4);
  const masked = Buffer.alloc(length);
  for (let index = 0; index < length; index += 1) {
    masked[index] = payload[index] ^ mask[index % 4];
  }
  return Buffer.concat([header, mask, masked]);
}

class FrameReader {
  constructor() {
    this.buffer = Buffer.alloc(0);
  }

  push(chunk) {
    this.buffer = this.buffer.length === 0 ? chunk : Buffer.concat([this.buffer, chunk]);
    const frames = [];
    for (;;) {
      const frame = this.take();
      if (!frame) return frames;
      frames.push(frame);
    }
  }

  take() {
    if (this.buffer.length < 2) return null;
    const first = this.buffer[0];
    const second = this.buffer[1];
    const fin = (first & 0x80) !== 0;
    const opcode = first & 0x0f;
    const masked = (second & 0x80) !== 0;
    let length = second & 0x7f;
    let offset = 2;
    if (length === 126) {
      if (this.buffer.length < offset + 2) return null;
      length = this.buffer.readUInt16BE(offset);
      offset += 2;
    } else if (length === 127) {
      if (this.buffer.length < offset + 8) return null;
      const big = this.buffer.readBigUInt64BE(offset);
      if (big > BigInt(MAX_PAYLOAD)) throw new Error('Chromium sent an oversized frame.');
      length = Number(big);
      offset += 8;
    }
    let mask = null;
    if (masked) {
      if (this.buffer.length < offset + 4) return null;
      mask = this.buffer.subarray(offset, offset + 4);
      offset += 4;
    }
    if (this.buffer.length < offset + length) return null;
    let payload = this.buffer.subarray(offset, offset + length);
    if (mask) {
      const unmasked = Buffer.alloc(length);
      for (let index = 0; index < length; index += 1) {
        unmasked[index] = payload[index] ^ mask[index % 4];
      }
      payload = unmasked;
    }
    this.buffer = this.buffer.subarray(offset + length);
    return { fin, opcode, payload };
  }
}

export class CdpWebSocket {
  constructor(url) {
    const parsed = new URL(url);
    if (parsed.protocol !== 'ws:') {
      throw new Error(`Unsupported Chromium debugging URL: ${url}`);
    }
    this.url = url;
    this.readyState = CONNECTING;
    this.listeners = new Map();
    this.reader = new FrameReader();
    this.pendingMessage = [];
    this.pendingOpcode = null;
    this.closedEmitted = false;

    const host = parsed.hostname;
    const port = Number(parsed.port || 80);
    const key = crypto.randomBytes(16).toString('base64');
    this.socket = net.connect({ host, port }, () => {
      this.socket.write(
        `GET ${parsed.pathname}${parsed.search} HTTP/1.1\r\n`
        + `Host: ${host}:${port}\r\n`
        + 'Upgrade: websocket\r\n'
        + 'Connection: Upgrade\r\n'
        + `Sec-WebSocket-Key: ${key}\r\n`
        + 'Sec-WebSocket-Version: 13\r\n\r\n',
      );
    });
    this.socket.setNoDelay(true);
    this.socket.on('error', (error) => {
      this.readyState = CLOSED;
      this.emit('error', { type: 'error', error, message: error.message });
      this.finishClose();
    });
    this.socket.on('close', () => {
      this.readyState = CLOSED;
      this.finishClose();
    });

    let handshakeBuffer = Buffer.alloc(0);
    let upgraded = false;
    this.socket.on('data', (chunk) => {
      if (upgraded) {
        this.consume(chunk);
        return;
      }
      handshakeBuffer = Buffer.concat([handshakeBuffer, chunk]);
      const end = handshakeBuffer.indexOf('\r\n\r\n');
      if (end === -1) return;
      const head = handshakeBuffer.subarray(0, end).toString('latin1');
      const rest = handshakeBuffer.subarray(end + 4);
      if (!/^HTTP\/1\.1 101/.test(head)) {
        this.readyState = CLOSED;
        this.emit('error', {
          type: 'error',
          message: `Chromium refused the debugging upgrade: ${head.split('\r\n')[0]}`,
        });
        this.socket.destroy();
        return;
      }
      upgraded = true;
      this.readyState = OPEN;
      this.emit('open', { type: 'open' });
      if (rest.length > 0) this.consume(rest);
    });
  }

  consume(chunk) {
    let frames;
    try {
      frames = this.reader.push(chunk);
    } catch (error) {
      this.emit('error', { type: 'error', error, message: error.message });
      this.socket.destroy();
      return;
    }
    for (const frame of frames) this.handleFrame(frame);
  }

  handleFrame({ fin, opcode, payload }) {
    if (opcode === 0x9) {
      this.socket.write(encodeFrame(0xa, payload));
      return;
    }
    if (opcode === 0xa) return;
    if (opcode === 0x8) {
      this.close();
      return;
    }
    if (opcode === 0x0) {
      this.pendingMessage.push(payload);
    } else {
      this.pendingMessage = [payload];
      this.pendingOpcode = opcode;
    }
    if (!fin) return;
    const data = Buffer.concat(this.pendingMessage).toString('utf8');
    this.pendingMessage = [];
    this.pendingOpcode = null;
    this.emit('message', { type: 'message', data });
  }

  addEventListener(type, listener, options = {}) {
    if (!this.listeners.has(type)) this.listeners.set(type, []);
    this.listeners.get(type).push({ listener, once: Boolean(options.once) });
  }

  removeEventListener(type, listener) {
    const entries = this.listeners.get(type);
    if (!entries) return;
    this.listeners.set(type, entries.filter((entry) => entry.listener !== listener));
  }

  emit(type, event) {
    const entries = this.listeners.get(type);
    if (!entries || entries.length === 0) return;
    for (const entry of [...entries]) {
      if (entry.once) this.removeEventListener(type, entry.listener);
      entry.listener.call(this, event);
    }
  }

  finishClose() {
    if (this.closedEmitted) return;
    this.closedEmitted = true;
    this.emit('close', { type: 'close', code: 1006, reason: '' });
  }

  send(data) {
    if (this.readyState !== OPEN) {
      throw new Error('The Chromium debugging connection is not open.');
    }
    this.socket.write(encodeFrame(0x1, Buffer.from(String(data), 'utf8')));
  }

  close() {
    if (this.readyState === CLOSED || this.readyState === CLOSING) return;
    this.readyState = CLOSING;
    const payload = Buffer.alloc(2);
    payload.writeUInt16BE(1000, 0);
    try {
      this.socket.write(encodeFrame(0x8, payload));
    } catch {}
    this.socket.end();
    setTimeout(() => this.socket.destroy(), 250).unref?.();
  }
}

export function createCdpWebSocket(url) {
  if (typeof globalThis.WebSocket === 'function') {
    return new globalThis.WebSocket(url);
  }
  return new CdpWebSocket(url);
}
