import { isPendingAccessConfirmed } from './access-entitlements.js';

export function trackEvent(name, data) {
  if (typeof window === 'undefined') return;

  try {
    window.umami?.track(name, data);
  } catch {
    // Analytics must never break checkout or other app behavior.
  }
}

const FILTER_RENEWAL_CLAIM_PREFIX = 'whos-nearby:filter-renewal-confirmed:v1:';
const FILTER_RENEWAL_CLAIM_TTL_MS = 180 * 24 * 60 * 60 * 1000;
const FILTER_RENEWAL_CLAIM_DB = 'whos-nearby-renewal-claims';
const FILTER_RENEWAL_CLAIM_STORE = 'claims';
const claimDatabaseOpens = new WeakMap();

function hashRenewalKey(value) {
  let first = 0x811c9dc5;
  let second = 0x9e3779b9;
  for (let index = 0; index < value.length; index += 1) {
    const character = value.charCodeAt(index);
    first = Math.imul(first ^ character, 0x01000193);
    second = Math.imul(second ^ character, 0x85ebca6b);
  }
  return `${(first >>> 0).toString(16)}${(second >>> 0).toString(16)}`;
}

function openClaimDatabase(indexedDb) {
  if (!indexedDb || typeof indexedDb.open !== 'function') return Promise.resolve(null);
  const cached = claimDatabaseOpens.get(indexedDb);
  if (cached) return cached;

  const opening = new Promise((resolve) => {
    let request;
    try {
      request = indexedDb.open(FILTER_RENEWAL_CLAIM_DB, 1);
    } catch {
      resolve(null);
      return;
    }
    request.onupgradeneeded = () => {
      const database = request.result;
      if (!database.objectStoreNames.contains(FILTER_RENEWAL_CLAIM_STORE)) {
        database.createObjectStore(FILTER_RENEWAL_CLAIM_STORE);
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => resolve(null);
    request.onblocked = () => resolve(null);
  });
  claimDatabaseOpens.set(indexedDb, opening);
  return opening;
}

// localStorage is only eventually consistent across renderer processes: a tab that
// wins a Web Lock immediately after another tab released it can still read its own
// stale cached copy of the claim key and double-claim the same renewal. IndexedDB
// read-write transactions are serialized by the browser and observe committed
// writes, so they are the correct cross-window check-and-set primitive.
// Returns true when claimed, false when an unexpired claim exists, and null when
// IndexedDB is unavailable so the caller can fall back to localStorage.
async function claimRenewalAtomically(indexedDb, claimKey, now, ttlMs) {
  const database = await openClaimDatabase(indexedDb);
  if (!database) return null;

  return new Promise((resolve) => {
    let transaction;
    try {
      transaction = database.transaction(FILTER_RENEWAL_CLAIM_STORE, 'readwrite');
    } catch {
      resolve(null);
      return;
    }
    const store = transaction.objectStore(FILTER_RENEWAL_CLAIM_STORE);
    let claimed = false;
    const existing = store.get(claimKey);
    existing.onsuccess = () => {
      const value = existing.result;
      const existingAt = Number(value);
      if (value !== undefined && Number.isFinite(existingAt) && now - existingAt < ttlMs) {
        claimed = false;
        return;
      }
      store.put(now, claimKey);
      claimed = true;
    };
    existing.onerror = () => {
      claimed = false;
    };
    transaction.oncomplete = () => resolve(claimed);
    transaction.onerror = () => resolve(null);
    transaction.onabort = () => resolve(null);
  });
}

export function createSharedRenewalClaim({ locks, storage, indexedDb } = {}) {
  return async (renewalKey) => {
    try {
      const browserWindow = typeof window === 'undefined' ? null : window;
      const lockManager = locks || browserWindow?.navigator?.locks;
      const sharedStorage = storage || browserWindow?.localStorage;
      if (typeof lockManager?.request !== 'function' || !sharedStorage) return false;

      const claimKey = `${FILTER_RENEWAL_CLAIM_PREFIX}${hashRenewalKey(renewalKey)}`;
      const localDatabase = indexedDb === undefined ? browserWindow?.indexedDB : indexedDb;
      return await lockManager.request(claimKey, async () => {
        const now = Date.now();
        const atomic = await claimRenewalAtomically(localDatabase, claimKey, now, FILTER_RENEWAL_CLAIM_TTL_MS);
        if (atomic === true) {
          // Mirror the winning claim into localStorage for observability and for
          // same-process readers; the decision itself came from IndexedDB.
          try {
            sharedStorage.setItem(claimKey, String(now));
          } catch {}
          return true;
        }
        if (atomic === false) return false;

        // IndexedDB unavailable: fall back to the localStorage check-and-set.
        try {
          const existingValue = sharedStorage.getItem(claimKey);
          if (existingValue !== null) {
            const existingAt = Number(existingValue);
            if (!Number.isFinite(existingAt) ||
                Date.now() - existingAt < FILTER_RENEWAL_CLAIM_TTL_MS) {
              return false;
            }
            sharedStorage.removeItem(claimKey);
          }

          sharedStorage.setItem(claimKey, String(Date.now()));
          return sharedStorage.getItem(claimKey) !== null;
        } catch {
          return false;
        }
      });
    } catch {
      // If cross-window coordination is unavailable, fail closed rather than emit duplicates.
      return false;
    }
  };
}

export function createFilterRenewalConfirmationReporter(
  track = trackEvent,
  claimRenewal = createSharedRenewalClaim(),
) {
  const reportedRenewals = new Set();

  return async (paymentStatus, marker, profile) => {
    if (paymentStatus !== 'paid' || !isPendingAccessConfirmed(marker, profile)) {
      return false;
    }

    // Keep the deduplication key local. It must never be sent as event data.
    const renewalKey = `${marker.accountId}:${marker.minimumExpiry}`;
    if (reportedRenewals.has(renewalKey)) return false;
    reportedRenewals.add(renewalKey);

    let claimed = false;
    try {
      claimed = await claimRenewal(renewalKey);
    } catch {
      reportedRenewals.delete(renewalKey);
      return false;
    }
    if (!claimed) return false;

    try {
      track('filter_renewal_confirmed', { location: marker.location });
    } catch {
      // Analytics failures must not change the payment result.
    }
    return true;
  };
}
