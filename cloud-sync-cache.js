// Cached cloud snapshots. The UI keeps complete rows; only changed rows cross the network.
'use strict';

const cloudSnapshots = new Map();
const cloudSyncJobs = new Map();
const cloudDirtyRows = new Map();
const cloudPendingSnapshots = new Set();
// Keep each value below the large-value blob storage path in IndexedDB.
const CLOUD_CACHE_CHUNK_CHARS = 16 * 1024;
let cloudDirtySequence = 0;
const CLOUD_FULL_REFRESH_MS = 24 * 60 * 60 * 1000;

function cloudSyncScope() {
  return currentUser ? JSON.stringify([getSbConfig().url, currentUser.id]) : '';
}

function runCloudSync(name, task, trailing = false) {
  const scope = cloudSyncScope();
  if (!scope) return Promise.resolve(false);
  const key = scope + ':' + name;
  const existing = cloudSyncJobs.get(key);
  if (existing) {
    if (trailing) existing.again = true;
    return existing.promise;
  }
  const job = { again: false, promise: null };
  job.promise = Promise.resolve().then(async () => {
    let result;
    do {
      job.again = false;
      if (cloudSyncScope() !== scope) return false;
      result = await task();
    } while (job.again);
    return result;
  }).finally(() => {
    if (cloudSyncJobs.get(key) === job) cloudSyncJobs.delete(key);
  });
  cloudSyncJobs.set(key, job);
  return job.promise;
}

function markCloudRowDirty(table, id) {
  const scope = cloudSyncScope();
  if (!scope) return;
  const key = 'cloud-snapshot-v1:' + scope + ':' + table;
  if (!cloudDirtyRows.has(key)) cloudDirtyRows.set(key, new Map());
  cloudDirtyRows.get(key).set(id || '*', ++cloudDirtySequence);
}

function cloudChunkCount(header) {
  return header?.format === 'chunked-v1' && Number.isSafeInteger(header.count) &&
    header.count > 0 && header.count <= 100000 ? header.count : 0;
}

function cloudCachePartKey(key, index) {
  return key + ':part:' + index;
}

function readCloudSnapshot(db, key) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction('workspace');
    const store = tx.objectStore('workspace');
    let value = null;
    tx.oncomplete = () => resolve(value);
    let failure;
    tx.onerror = event => { failure = event?.target?.error || tx.error || failure; };
    tx.onabort = () => reject(tx.error || failure || new Error('IndexedDB transaction aborted'));
    const request = store.get(key);
    request.onsuccess = () => {
      const header = request.result;
      if (Array.isArray(header?.rows)) {
        value = header; // Read legacy snapshots without another full fetch.
        return;
      }
      const count = cloudChunkCount(header);
      if (!count) return;
      const parts = new Array(count);
      let remaining = count;
      for (let i = 0; i < count; i++) {
        const part = store.get(cloudCachePartKey(key, i));
        part.onsuccess = () => {
          parts[i] = part.result;
          if (--remaining) return;
          if (parts.some(p => typeof p !== 'string' || p.length > CLOUD_CACHE_CHUNK_CHARS)) return;
          try {
            const serialized = parts.join('');
            if (serialized.length !== header.length) return;
            const parsed = JSON.parse(serialized);
            if (Array.isArray(parsed?.rows) && Number.isFinite(parsed.fullAt)) value = parsed;
          } catch {
            // Corrupt or incomplete snapshot: refetch instead of returning incomplete rows.
          }
        };
      }
    };
  });
}

function writeCloudSnapshot(db, key, serialized) {
  const count = Math.ceil(serialized.length / CLOUD_CACHE_CHUNK_CHARS);
  return new Promise((resolve, reject) => {
    const tx = db.transaction('workspace', 'readwrite');
    const store = tx.objectStore('workspace');
    tx.oncomplete = resolve;
    let failure;
    tx.onerror = event => { failure = event?.target?.error || tx.error || failure; };
    tx.onabort = () => reject(tx.error || failure || new Error('IndexedDB transaction aborted'));
    const previous = store.get(key);
    previous.onsuccess = () => {
      try {
        for (let i = 0; i < count; i++) {
          const start = i * CLOUD_CACHE_CHUNK_CHARS;
          store.put(serialized.slice(start, start + CLOUD_CACHE_CHUNK_CHARS), cloudCachePartKey(key, i));
        }
        for (let i = count; i < cloudChunkCount(previous.result); i++) store.delete(cloudCachePartKey(key, i));
        // Header and parts commit together. Failed writes leave the previous snapshot intact.
        store.put({ format: 'chunked-v1', count, length: serialized.length }, key);
      } catch (error) {
        failure = error;
        try { tx.abort(); } catch { reject(error); }
      }
    };
  });
}

function warnCloudCache(key, operation, error) {
  // Only table and error name; never log account IDs or cached content.
  console.warn('[Cỏ Ba Lá] Cache ' + operation + ': ' + key.slice(key.lastIndexOf(':') + 1),
    error?.name || 'IndexedDBError');
}

function canPersistCloudCache(scope) {
  return !!scope && cloudSyncScope() === scope && cblAuthStorage.isRemember();
}

async function withCloudCacheDb(scope, task) {
  for (let attempt = 0; attempt < 2; attempt++) {
    if (!canPersistCloudCache(scope)) return null;
    let connection;
    try {
      connection = await ensureDb();
      if (!canPersistCloudCache(scope)) return null;
      return await task(connection);
    } catch (error) {
      if (attempt === 1) throw error;
      if (connection && canPersistCloudCache(scope) &&
          (error?.name === 'InvalidStateError' || /closing|closed/i.test(error?.message || ''))) {
        // Reopen only the failed connection, not an already recovered connection.
        try {
          if (await ensureDb() === connection && canPersistCloudCache(scope)) await ensureDb(true);
        } catch {}
      }
    }
  }
}

async function getCloudSnapshot(key) {
  if (cloudSnapshots.has(key)) return cloudSnapshots.get(key);
  const scope = cloudSyncScope();
  try {
    return await withCloudCacheDb(scope, connection => readCloudSnapshot(connection, key));
  } catch (error) {
    warnCloudCache(key, 'read failed', error);
    return null;
  }
}

async function putCloudSnapshot(key, value) {
  const scope = cloudSyncScope();
  if (!scope || !key.startsWith('cloud-snapshot-v1:' + scope + ':')) return;
  cloudSnapshots.set(key, value);
  if (!canPersistCloudCache(scope)) {
    cloudPendingSnapshots.delete(key);
    return;
  }
  cloudPendingSnapshots.add(key);
  try {
    const serialized = JSON.stringify(value);
    const saved = await withCloudCacheDb(scope, async connection => {
      await writeCloudSnapshot(connection, key, serialized);
      return true;
    });
    if (saved) cloudPendingSnapshots.delete(key);
  } catch (error) {
    warnCloudCache(key, 'write failed', error);
  }
  // Memory remains usable. The next unchanged refresh retries persistent storage.
}

async function readCloudPages(client, table, columns, orderColumn, limit) {
  const rows = [];
  const pageSize = 100;
  for (let offset = 0; offset < limit; offset += pageSize) {
    const count = Math.min(pageSize, limit - offset);
    const result = await client.from(table).select(columns)
      .order(orderColumn, { ascending: false }).order('id', { ascending: true })
      .range(offset, offset + count - 1);
    if (result.error) throw result.error;
    if (!Array.isArray(result.data)) throw new Error('Invalid cloud response: ' + table);
    rows.push(...result.data);
    if (result.data.length < count) break;
  }
  return rows;
}

async function fetchVersionedRows(client, table, columns = '*', limit = Infinity) {
  const scope = cloudSyncScope();
  const key = 'cloud-snapshot-v1:' + scope + ':' + table;
  const checkScope = () => {
    if (!scope || cloudSyncScope() !== scope) throw new Error('Cloud account changed');
  };
  try {
    const cached = await getCloudSnapshot(key);
    checkScope();
    const now = Date.now();
    const dirty = new Map(cloudDirtyRows.get(key) || []);
    const clearDirty = () => {
      const current = cloudDirtyRows.get(key);
      if (!current) return;
      for (const [id, seq] of dirty) if (current.get(id) === seq) current.delete(id);
      if (!current.size) cloudDirtyRows.delete(key);
    };
    let rows;
    let fullAt = cached?.fullAt || 0;
    if (!cached || !Array.isArray(cached.rows) || now - fullAt >= CLOUD_FULL_REFRESH_MS || dirty.has('*')) {
      rows = await readCloudPages(client, table, columns, 'updated_at', limit);
      fullAt = now;
    } else {
      const manifestColumns = table === 'user_events' ? 'id,updated_at,is_deleted' : 'id,updated_at';
      const manifest = await readCloudPages(client, table, manifestColumns, 'updated_at', limit);
      checkScope();
      const byId = new Map(cached.rows.map(row => [row.id, row]));
      const needed = manifest.filter(row => {
        const local = byId.get(row.id);
        return dirty.has(row.id) || !local || !row.updated_at || local.updated_at !== row.updated_at ||
          (table === 'user_events' && local.is_deleted !== row.is_deleted);
      }).map(row => row.id);
      for (let i = 0; i < needed.length; i += 50) {
        const result = await client.from(table).select(columns).in('id', needed.slice(i, i + 50));
        if (result.error) throw result.error;
        if (!Array.isArray(result.data)) throw new Error('Invalid cloud response: ' + table);
        checkScope();
        for (const id of needed.slice(i, i + 50)) byId.delete(id);
        for (const row of result.data) byId.set(row.id, row);
      }
      // The manifest defines membership, including rows removed while offline.
      rows = manifest.map(row => byId.get(row.id)).filter(Boolean);
      if (!needed.length && rows.length === cached.rows.length &&
          rows.every((row, i) => row === cached.rows[i])) {
        if (cloudPendingSnapshots.has(key)) await putCloudSnapshot(key, cached);
        else cloudSnapshots.set(key, cached);
        checkScope();
        clearDirty();
        return { data: structuredClone(rows), error: null, unchanged: true };
      }
    }
    checkScope();
    await putCloudSnapshot(key, { rows, fullAt });
    checkScope();
    clearDirty();
    return { data: structuredClone(rows), error: null, unchanged: false };
  } catch (error) {
    return { data: null, error };
  }
}
