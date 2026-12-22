// Cached cloud snapshots. The UI keeps complete rows; only changed rows cross the network.
'use strict';

const cloudSnapshots = new Map();
const cloudSyncJobs = new Map();
const cloudDirtyRows = new Map();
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

async function getCloudSnapshot(key) {
  if (cloudSnapshots.has(key)) return cloudSnapshots.get(key);
  try {
    if (!cblAuthStorage.isRemember()) return null;
    const db = await ensureDb();
    return await new Promise((resolve, reject) => {
      const request = db.transaction('workspace').objectStore('workspace').get(key);
      request.onsuccess = () => resolve(request.result || null);
      request.onerror = () => reject(request.error);
    });
  } catch {
    return null;
  }
}

async function putCloudSnapshot(key, value) {
  cloudSnapshots.set(key, value);
  try {
    if (!cblAuthStorage.isRemember()) return;
    const db = await ensureDb();
    await new Promise((resolve, reject) => {
      const tx = db.transaction('workspace', 'readwrite');
      tx.objectStore('workspace').put(value, key);
      tx.oncomplete = resolve;
      tx.onerror = tx.onabort = () => reject(tx.error);
    });
  } catch {
    // IndexedDB failure must not prevent cloud synchronization.
  }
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
        cloudSnapshots.set(key, cached);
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
