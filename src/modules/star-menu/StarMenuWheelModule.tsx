import { useEffect, useRef, useState } from 'react';
import bustaIcon from '../../assets/Bustagames.jpg';
import tonflipIcon from '../../assets/Tonflip.jpg';
import photifyIcon from '../../assets/Photify.jpg';
import type { StarMenuItemConfig } from '../../config/star-menu.js';
import type { SpinOddsSlice, SpinResult, SpinWheelCopy } from './StarMenuWheelModule.types.js';

export interface StarMenuWheelModuleProps {
  open: boolean;
  spinBusy: boolean;
  chances: number;
  chancesExpireAt: string | null;
  odds: SpinOddsSlice[];
  lastResult: SpinResult | null;
  notice: string;
  items: StarMenuItemConfig[];
  copy: SpinWheelCopy;
  onToggle: () => void;
  onSpin: () => void;
  onBuyStars: () => void;
  onBuyTon: () => void;
  onOpenExternal: (url: string) => void;
}

const externalAppIcons: Record<string, string> = {
  busta: bustaIcon,
  tonflip: tonflipIcon,
  photify: photifyIcon,
};

// One equal visual slice per prize/duration pair, plus a dedicated no-prize
// slice. The server remains authoritative for the odds and the result.
const SEGMENT_COLORS = [
  '#b45309', '#7c2d12', '#0f766e', '#155e75',
  '#4c1d95', '#831843', '#166534', '#7c2d12',
  '#1e3a8a', '#713f12', '#0f766e', '#3f3f46',
];

function segmentLabel(odds: SpinOddsSlice[], index: number, copy: SpinWheelCopy) {
  const slice = odds[index];
  if (!slice) return copy.noPrize;
  const prize = copy.prizes[slice.prize] || slice.prize;
  return `${prize}\n${slice.durationDays}${copy.daysShort}`;
}

export default function StarMenuWheelModule({
  open,
  spinBusy,
  chances,
  chancesExpireAt,
  odds,
  lastResult,
  notice,
  items,
  copy,
  onToggle,
  onSpin,
  onBuyStars,
  onBuyTon,
  onOpenExternal,
}: StarMenuWheelModuleProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [rotation, setRotation] = useState(0);
  const [animating, setAnimating] = useState(false);
  // The rail stays the star menu. Only the ticket item opened a panel before,
  // so the wheel opens from the spin item rather than the menu button.
  const [wheelOpen, setWheelOpen] = useState(false);

  // Closing the rail closes the disc with it, so the panel cannot be left
  // floating over the app with no visible way back.
  useEffect(() => {
    if (!open) setWheelOpen(false);
  }, [open]);

  // The landing slice is derived only from the result returned by the server.
  // A no-prize result lands on the explicit final no-prize slice, never a random
  // slice that could misleadingly look like a win.
  const segments = Math.max(1, odds.length + 1);
  useEffect(() => {
    if (!lastResult) return;
    const target = lastResult.prizeKey
      ? odds.findIndex((slice) =>
          slice.prize === lastResult.prizeKey &&
          slice.durationDays === lastResult.durationDays)
      : odds.length;
    // If the returned win no longer exists in the current odds, do not animate
    // to a different result. The status text below still shows the server result.
    if (target < 0) return;
    const sliceAngle = 360 / segments;
    // Five full turns plus the offset that puts the actual result under the
    // pointer at the top, minus half a slice so the pointer sits inside it.
    const landing = 360 * 5 + (360 - target * sliceAngle - sliceAngle / 2);
    setAnimating(true);
    setRotation((previous) => previous + landing);
    const timer = window.setTimeout(() => setAnimating(false), 2600);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lastResult]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const size = canvas.width;
    const radius = size / 2;
    const slice = (Math.PI * 2) / segments;
    ctx.clearRect(0, 0, size, size);
    for (let index = 0; index < segments; index += 1) {
      const start = index * slice - Math.PI / 2;
      ctx.beginPath();
      ctx.moveTo(radius, radius);
      ctx.arc(radius, radius, radius - 2, start, start + slice);
      ctx.closePath();
      ctx.fillStyle = SEGMENT_COLORS[index % SEGMENT_COLORS.length];
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.18)';
      ctx.lineWidth = 1.5;
      ctx.stroke();

      ctx.save();
      ctx.translate(radius, radius);
      ctx.rotate(start + slice / 2);
      ctx.textAlign = 'right';
      ctx.fillStyle = '#f8fafc';
      ctx.font = '600 9px ui-sans-serif, system-ui, sans-serif';
      const labelText = segmentLabel(odds, index, copy);
      const label = index >= odds.length
        ? labelText.split(/\s+/)
        : labelText.split('\n');
      label.forEach((line, lineIndex) => {
        ctx.fillText(line, radius - 12, lineIndex * 10 - (label.length - 1) * 5);
      });
      ctx.restore();
    }
    ctx.beginPath();
    ctx.arc(radius, radius, radius * 0.16, 0, Math.PI * 2);
    ctx.fillStyle = '#111827';
    ctx.fill();
    ctx.strokeStyle = '#f5c518';
    ctx.lineWidth = 2;
    ctx.stroke();
    // `wheelOpen` belongs here: the canvas only exists while the panel is
    // mounted, so the draw has to run again when the panel opens. Without it
    // the disc stayed blank because the first run found no canvas.
  }, [odds, segments, copy, wheelOpen]);

  const expiryLabel = chancesExpireAt
    ? copy.expiresOn.replace('{d}', new Date(chancesExpireAt).toLocaleDateString())
    : '';

  return (
    <>
      <aside aria-label={copy.menu} style={{ position: 'fixed', right: 0, top: '50%', transform: 'translateY(-50%)', zIndex: 5000, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '10px', padding: '10px', backgroundColor: 'rgba(30, 30, 30, 0.85)', borderTopLeftRadius: '16px', borderBottomLeftRadius: '16px', boxShadow: '-2px 0px 8px rgba(0,0,0,0.5)', backdropFilter: 'blur(4px)' }}>
        <button
          type="button"
          onClick={onToggle}
          aria-label={copy.menu}
          aria-expanded={open}
          style={{ background: 'none', border: 'none', fontSize: '32px', cursor: 'pointer', padding: 0, lineHeight: 1, filter: 'drop-shadow(0px 2px 4px rgba(0,0,0,0.6))', transition: 'transform 0.2s ease', transform: open ? 'scale(0.9)' : 'scale(1)' }}
          title={copy.menu}
        >
          ⭐
        </button>
        {open && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', marginTop: '4px' }}>
            <button
              type="button"
              onClick={() => setWheelOpen(true)}
              aria-label={`${copy.spinButton}. ${copy.chancesLeft.replace('{n}', String(chances))}`}
              title={copy.spinButton}
              style={{ position: 'relative', width: '42px', height: '42px', flex: '0 0 42px', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 0, overflow: 'hidden', background: 'radial-gradient(circle at 32% 25%, #6b5310 0%, #332700 60%, #1e1e1e 100%)', border: '2px solid #f5c518', borderRadius: '50%', color: '#ffe082', cursor: 'pointer', boxShadow: '0 2px 10px rgba(0,0,0,0.45), inset 0 0 0 3px rgba(245,197,24,0.14)' }}
            >
              <span style={{ fontSize: '20px', lineHeight: 1 }}>🎡</span>
              {chances > 0 && (
                <span style={{ position: 'absolute', bottom: '1px', right: '2px', padding: '0 3px', borderRadius: '6px', backgroundColor: 'rgba(28,22,4,0.95)', color: '#fff5c7', fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace', fontSize: '8px', fontWeight: 800 }}>
                  {chances}
                </span>
              )}
            </button>
            {items.map((app) => (
              <button
                type="button"
                key={app.id}
                onClick={() => onOpenExternal(app.url)}
                aria-label={app.label}
                title={app.label}
                style={{ width: '46px', height: '46px', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 0, background: 'transparent', border: 'none', cursor: 'pointer' }}
              >
                {externalAppIcons[app.icon] ? (
                  <img src={externalAppIcons[app.icon]} alt="" style={{ width: '42px', height: '42px', borderRadius: '50%', objectFit: 'cover', border: '2px solid #555' }} />
                ) : (
                  <span aria-hidden="true" style={{ width: '42px', height: '42px', display: 'flex', alignItems: 'center', justifyContent: 'center', borderRadius: '50%', border: '2px solid #555', backgroundColor: '#303030', color: '#fff', fontSize: '24px' }}>
                    {app.icon}
                  </span>
                )}
              </button>
            ))}
          </div>
        )}
      </aside>

      {wheelOpen && (
        <div
          role="dialog"
          aria-label={copy.title}
          style={{ position: 'fixed', inset: 0, zIndex: 5500, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '16px', backgroundColor: 'rgba(0,0,0,0.72)' }}
          onClick={() => setWheelOpen(false)}
        >
          <div
            onClick={(event) => event.stopPropagation()}
            style={{ width: '100%', maxWidth: '380px', maxHeight: '88vh', overflowY: 'auto', padding: '16px', borderRadius: '14px', border: '1px solid #4b3a08', backgroundColor: '#141109', color: '#f8fafc', boxShadow: '0 12px 40px rgba(0,0,0,0.6)' }}
          >
            <h2 style={{ margin: '0 0 4px', fontSize: '17px', fontWeight: 800 }}>{copy.title}</h2>
            <p style={{ margin: '0 0 12px', fontSize: '12px', lineHeight: 1.4, color: '#d1c9a8' }}>{copy.subtitle}</p>

            <div style={{ position: 'relative', width: '100%', maxWidth: '280px', margin: '0 auto 12px' }}>
              <div aria-hidden="true" style={{ position: 'absolute', top: -8, left: '50%', transform: 'translateX(-50%)', zIndex: 2, fontSize: '20px', filter: 'drop-shadow(0 2px 4px rgba(0,0,0,0.7))' }}>▼</div>
              <canvas
                ref={canvasRef}
                width={300}
                height={300}
                style={{ width: '100%', height: 'auto', display: 'block', borderRadius: '50%', backgroundColor: '#0b0b0f', boxShadow: '0 0 0 4px rgba(245,197,24,0.24)', transform: `rotate(${rotation}deg)`, transition: animating ? 'transform 2.5s cubic-bezier(0.16, 0.85, 0.12, 1)' : 'none' }}
              />
            </div>

            <div role="status" aria-live="polite" style={{ minHeight: '38px', marginBottom: '10px', textAlign: 'center', fontSize: '14px', fontWeight: 700, color: '#ffd369' }}>
              {spinBusy
                ? copy.spinning
                : lastResult
                  ? lastResult.prizeKey
                    ? copy.won
                        .replace('{prize}', copy.prizes[lastResult.prizeKey] || lastResult.prizeKey)
                        .replace('{days}', String(lastResult.durationDays || 0))
                    : copy.lost
                  : copy.idle}
            </div>

            <div style={{ marginBottom: '12px', fontSize: '12px', textAlign: 'center', color: '#cbd5e1' }}>
              {copy.chancesLeft.replace('{n}', String(chances))}
              {expiryLabel && chances > 0 ? ` · ${expiryLabel}` : ''}
            </div>

            <button
              type="button"
              onClick={onSpin}
              disabled={spinBusy || chances < 1}
              style={{ width: '100%', padding: '12px', marginBottom: '8px', border: 'none', borderRadius: '10px', backgroundColor: spinBusy || chances < 1 ? '#3f3f46' : '#f5c518', color: '#1a1a2e', fontSize: '15px', fontWeight: 800, cursor: spinBusy || chances < 1 ? 'not-allowed' : 'pointer' }}
            >
              {spinBusy ? copy.spinning : copy.spinButton}
            </button>

            <div style={{ display: 'flex', gap: '8px', marginBottom: '12px' }}>
              <button
                type="button"
                onClick={onBuyStars}
                style={{ flex: 1, padding: '10px', borderRadius: '9px', border: '1px solid #665500', backgroundColor: '#211b05', color: '#ffe082', fontSize: '12px', fontWeight: 700, cursor: 'pointer' }}
              >
                {copy.buyStars}
              </button>
              <button
                type="button"
                onClick={onBuyTon}
                style={{ flex: 1, padding: '10px', borderRadius: '9px', border: '1px solid #1d4ed8', backgroundColor: '#0f1c3f', color: '#bfdbfe', fontSize: '12px', fontWeight: 700, cursor: 'pointer' }}
              >
                {copy.buyTon}
              </button>
            </div>

            <button
              type="button"
              onClick={() => setWheelOpen(false)}
              style={{ width: '100%', padding: '10px', borderRadius: '9px', border: '1px solid #4b5563', backgroundColor: '#1f2937', color: '#f3f4f6', fontSize: '13px', fontWeight: 700, cursor: 'pointer' }}
            >
              {copy.close}
            </button>

            {notice && (
              <div role="status" aria-live="polite" style={{ marginTop: '10px', padding: '8px 10px', borderRadius: '8px', border: '1px solid #665500', backgroundColor: '#211b05', color: '#ffe082', fontSize: '12px', lineHeight: 1.35, overflowWrap: 'anywhere' }}>
                {notice}
              </div>
            )}
          </div>
        </div>
      )}

      {notice && !open && (
        <div role="status" aria-live="polite" style={{ position: 'fixed', right: '12px', bottom: '72px', zIndex: 6000, maxWidth: 'min(260px, calc(100vw - 24px))', padding: '8px 10px', borderRadius: '8px', border: '1px solid #665500', backgroundColor: '#211b05', color: '#ffe082', fontSize: '12px', lineHeight: 1.35, textAlign: 'center', overflowWrap: 'anywhere', boxShadow: '0 4px 14px rgba(0,0,0,0.45)' }}>
          {notice}
        </div>
      )}
    </>
  );
}
