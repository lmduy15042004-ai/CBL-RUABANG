// study-sync.js — Đồng bộ lịch học (user_events) & tiến độ cá nhân (user_study_state) PC <-> iPhone (v2.2.39)
'use strict';

let studySyncChannel = null;
let studySyncMissingTables = false;
let studySyncOnline = false;
let studyStatePushTimer = null;
let studyStateDirty = false;
let lastStudyStateUpdatedAtMs = 0;
// Only a successfully read server snapshot may skip a full download.
let studyStateReadSnapshot = null;
// Retain the last complete read for write reconciliation even after invalidation.
let studyStateWriteBase = null;
let studyStateReadEpoch = 0;
const STUDY_STATE_FULL_REFRESH_MS = 5 * 60 * 1000;
function invalidateStudyStateRead() {
  studyStateReadSnapshot = null;
  studyStateReadEpoch++;
}

function isMissingTableErr(err) {
  const code = String(err?.code || '');
  const msg = String(err?.message || '');
  return code === '42P01' || code === 'PGRST205' || /relation.*(user_events|user_study_state)|does not exist|schema cache/i.test(msg);
}

function sanitizeEventPayload(ev) {
  const copy = { ...ev };
  delete copy._updatedAtMs;
  // Never store/sync audio recordings to cloud
  delete copy.audioData;
  delete copy.audioMime;
  delete copy.audioSegments;
  return copy;
}

async function pushUserEvent(ev) {
  if (!ev || !ev.id) return false;
  ev._updatedAtMs = Date.now();
  if (!ev.createdBy && typeof getMemberName === 'function') ev.createdBy = getMemberName();
  const client = getSbClient();
  if (!client || !currentUser || studySyncMissingTables) return false;
  try {
    const payload = sanitizeEventPayload(ev);
    const { data, error } = await client
      .from('user_events')
      .upsert(
        { id: ev.id, user_id: ev._ownerId || currentUser.id, payload, is_deleted: false, updated_at: new Date(ev._updatedAtMs).toISOString() },
        { onConflict: 'id' }
      )
      .select('id,user_id,updated_at');
    if (error) {
      if (isMissingTableErr(error)) {
        studySyncMissingTables = true;
        studySyncOnline = false;
        return false;
      }
      throw error;
    }
    const row = Array.isArray(data) ? data[0] : null;
    if (row?.user_id) ev._ownerId = row.user_id;
    if (row?.updated_at) ev._updatedAtMs = Date.parse(row.updated_at) || ev._updatedAtMs;
    studySyncOnline = true;
    return true;
  } catch {
    return false;
  }
}

async function deleteUserEvent(id) {
  if (!id) return false;
  const client = getSbClient();
  if (!client || !currentUser || studySyncMissingTables) return false;
  try {
    const { error } = await client
      .from('user_events')
      .upsert(
        { id: String(id), user_id: currentUser.id, payload: {}, is_deleted: true, updated_at: new Date().toISOString() },
        { onConflict: 'id' }
      );
    if (error) {
      if (isMissingTableErr(error)) {
        studySyncMissingTables = true;
        studySyncOnline = false;
        return false;
      }
      throw error;
    }
    studySyncOnline = true;
    return true;
  } catch {
    return false;
  }
}

function syncUserEvents(silent = true, trailing = false) {
  if (!silent) markCloudRowDirty('user_events', '*');
  return runCloudSync('user_events', () => syncUserEventsImpl(silent), trailing);
}
async function syncUserEventsImpl(silent = true) {
  const client = getSbClient();
  if (!client || !currentUser || studySyncMissingTables) return false;
  const scope = cloudSyncScope();
  try {
    const { data, error } = await fetchVersionedRows(client, 'user_events', 'id,user_id,payload,is_deleted,updated_at');
    if (cloudSyncScope() !== scope) return false;
    if (error) {
      if (isMissingTableErr(error)) {
        studySyncMissingTables = true;
        studySyncOnline = false;
        return false;
      }
      throw error;
    }
    studySyncMissingTables = false;
    studySyncOnline = true;
    const cloudIds = new Set();
    let changed = false;

    for (const row of (data || [])) {
      if (!row || !row.id) continue;
      cloudIds.add(row.id);
      const cloudTs = row.updated_at ? Date.parse(row.updated_at) : 0;
      const idx = S.events.findIndex(x => x && x.id === row.id);
      if (row.is_deleted) {
        if (idx >= 0) {
          S.events.splice(idx, 1);
          changed = true;
        }
        continue;
      }
      const p = row.payload && typeof row.payload === 'object' ? row.payload : null;
      if (!p || !p.date) continue;
      if (idx >= 0) {
        const cur = S.events[idx];
        const localTs = Number(cur._updatedAtMs || 0);
        if (!localTs || cloudTs >= localTs) {
          const keepAudio = cur.audioData && !p.audioData ? cur.audioData : (p.audioData || '');
          S.events[idx] = { ...cur, ...p, id: row.id, _ownerId: row.user_id || cur._ownerId || '', _updatedAtMs: cloudTs || Date.now() };
          if (keepAudio) S.events[idx].audioData = keepAudio;
          changed = true;
        }
      } else {
        S.events.push({ ...p, id: row.id, _ownerId: row.user_id || '', _updatedAtMs: cloudTs || Date.now() });
        changed = true;
      }
    }

    const localOnly = S.events.filter(ev => ev && ev.id && !ev.demo && !cloudIds.has(ev.id));
    for (const ev of localOnly) {
      pushUserEvent(ev).catch(() => {});
    }

    if (changed) {
      await persist();
      if (!dlg.open && (page === 'home' || page === 'cal' || page === 'stats')) render();
    }
    if (!silent) toast('Đã đồng bộ ' + (data || []).filter(r => !r.is_deleted).length + ' buổi học.');
    return true;
  } catch (err) {
    if (!silent) toast('Lỗi đồng bộ lịch học: ' + (err?.message || 'lỗi mạng'));
    return false;
  }
}

function buildLessonProgressSnapshot() {
  const out = {};
  for (const n of (S.notes || [])) {
    if (!n || !n.id) continue;
    const mastery = Number(n.mastery || 0);
    const learned = Boolean(n.learned);
    const due = String(n.due || '');
    const step = Number(n.step || 0);
    if (!learned && mastery <= 0 && !due && step <= 0) continue;
    out[n.id] = {
      mastery,
      learned,
      due,
      step,
      updatedAtMs: Number(n._progUpdatedAtMs || n.updatedAtMs || 0)
    };
  }
  return out;
}

function mergeById(localArr, cloudArr) {
  const map = new Map();
  for (const x of (cloudArr || [])) {
    if (x && x.id) map.set(x.id, x);
  }
  let localAdded = false;
  for (const x of (localArr || [])) {
    if (x && x.id && !map.has(x.id)) {
      map.set(x.id, x);
      localAdded = true;
    }
  }
  return { merged: [...map.values()], localAdded };
}

function scheduleStudyStateSync(delayMs = 450) {
  studyStateDirty = true;
  if (studyStatePushTimer) clearTimeout(studyStatePushTimer);
  studyStatePushTimer = setTimeout(() => {
    studyStatePushTimer = null;
    pushUserStudyState().catch(() => {});
  }, delayMs);
}

async function pushUserStudyState() {
  if (studyStatePushTimer) {
    clearTimeout(studyStatePushTimer);
    studyStatePushTimer = null;
  }
  const client = getSbClient();
  if (!client || !currentUser || studySyncMissingTables) return false;
  const scope = cloudSyncScope();
  const cached = studyStateWriteBase?.scope === scope ? studyStateWriteBase : null;
  studyStateDirty = false;
  invalidateStudyStateRead();
  try {
    // A cached read is not sufficient authority for a whole-row upsert.
    if (cached && !await syncUserStudyStateImpl(true, cached.data)) {
      if (cloudSyncScope() === scope) studyStateDirty = true;
      return false;
    }
    if (cloudSyncScope() !== scope) return false;
    invalidateStudyStateRead();
    const writeBase = studyStateWriteBase;
    const writeEpoch = studyStateReadEpoch;
    const payload = structuredClone({
      user_id: currentUser.id,
      sessions: (S.sessions || []).filter(x => x && !x.demo),
      reviews: (S.reviews || []).filter(x => x && !x.demo),
      lesson_progress: buildLessonProgressSnapshot(),
      intervals: Array.isArray(S.intervals) && S.intervals.length ? S.intervals : [1, 3, 7, 14, 30]
    });
    const { data, error } = await client
      .from('user_study_state')
      .upsert(payload, { onConflict: 'user_id' })
      .select('updated_at');
    if (cloudSyncScope() !== scope) return false;
    if (error) {
      if (isMissingTableErr(error)) {
        studySyncMissingTables = true;
        studySyncOnline = false;
        return false;
      }
      throw error;
    }
    const row = Array.isArray(data) ? data[0] : null;
    if (row?.updated_at) {
      lastStudyStateUpdatedAtMs = Date.parse(row.updated_at) || Date.now();
      // The acknowledged payload is known for deletion reconciliation, but
      // must never serve as a cached server read.
      if (studyStateWriteBase === writeBase && studyStateReadEpoch === writeEpoch) {
        studyStateWriteBase = { scope, data: { ...payload, updated_at: row.updated_at } };
      }
    }
    studySyncOnline = true;
    return true;
  } catch {
    if (cloudSyncScope() === scope) studyStateDirty = true;
    return false;
  }
}

function syncUserStudyState(silent = true, trailing = false) {
  if (trailing || !silent) invalidateStudyStateRead();
  return runCloudSync('user_study_state', () => syncUserStudyStateImpl(silent), trailing);
}
function studyStateHasLocalChanges(data) {
  if (studyStateDirty) return true;
  for (const field of ['sessions', 'reviews']) {
    const known = new Set((Array.isArray(data[field]) ? data[field] : []).filter(Boolean).map(item => item.id));
    if ((S[field] || []).some(item => item && !item.demo && !known.has(item.id))) return true;
  }
  return Object.entries(buildLessonProgressSnapshot()).some(([id, progress]) =>
    progress.updatedAtMs > Number(data.lesson_progress?.[id]?.updatedAtMs || 0));
}

async function syncUserStudyStateImpl(silent = true, beforeWrite = null) {
  const client = getSbClient();
  if (!client || !currentUser || studySyncMissingTables) return false;
  const scope = cloudSyncScope();
  try {
    const epoch = studyStateReadEpoch;
    const userId = currentUser.id;
    const cached = studyStateReadSnapshot;
    let result;
    if (!beforeWrite && cached?.scope === scope && !cached.changing &&
        !studyStateHasLocalChanges(cached.data) &&
        Date.now() - cached.fullAt < STUDY_STATE_FULL_REFRESH_MS) {
      const probe = await client.from('user_study_state').select('updated_at').eq('user_id', userId).maybeSingle();
      if (cloudSyncScope() !== scope) return false;
      if (probe.error || !probe.data) result = probe;
      else if (epoch === studyStateReadEpoch && probe.data.updated_at === cached.data.updated_at &&
          !studyStateHasLocalChanges(cached.data)) {
        result = { data: structuredClone(cached.data), error: null };
      }
    }
    if (!result) {
      result = await client.from('user_study_state')
        .select('sessions,reviews,lesson_progress,intervals,updated_at')
        .eq('user_id', userId).maybeSingle();
      if (cloudSyncScope() !== scope) return false;
      if (!result.error && epoch === studyStateReadEpoch && typeof result.data?.updated_at === 'string' &&
          Number.isFinite(Date.parse(result.data.updated_at))) {
        // After a changed revision, use one direct read next time. Resume probes
        // once a full read observes a stable revision again.
        const changing = cached?.scope === scope && cached.data.updated_at !== result.data.updated_at;
        studyStateReadSnapshot = { scope, data: structuredClone(result.data), fullAt: Date.now(), changing };
        studyStateWriteBase = studyStateReadSnapshot;
      }
    }
    if (beforeWrite && epoch !== studyStateReadEpoch) return false;
    const { data, error } = result;
    if (error) {
      if (isMissingTableErr(error)) {
        studySyncMissingTables = true;
        studySyncOnline = false;
        return false;
      }
      throw error;
    }
    if (!data && epoch === studyStateReadEpoch) {
      studyStateReadSnapshot = null;
      studyStateWriteBase = null;
    }
    studySyncMissingTables = false;
    studySyncOnline = true;
    if (!data) {
      const hasLocal = (S.sessions || []).some(x => x && !x.demo) ||
        (S.reviews || []).some(x => x && !x.demo) ||
        Object.keys(buildLessonProgressSnapshot()).length > 0;
      if (hasLocal && !beforeWrite) pushUserStudyState().catch(() => {});
      return true;
    }

    const cloudTs = data.updated_at ? Date.parse(data.updated_at) : 0;
    let changed = false;
    let needsPush = false;

    // An edit can deliberately remove an already known record. Before a write,
    // preserve that removal, but still reconcile records added by another device.
    const incoming = field => {
      const rows = Array.isArray(data[field]) ? data[field] : [];
      if (!beforeWrite) return rows;
      const known = new Set((Array.isArray(beforeWrite[field]) ? beforeWrite[field] : []).filter(Boolean).map(x => x.id));
      const local = new Set((S[field] || []).filter(x => x && !x.demo).map(x => x.id));
      return rows.filter(x => x && (!known.has(x.id) || local.has(x.id)));
    };
    const sMerge = mergeById((S.sessions || []).filter(x => x && !x.demo), incoming('sessions'));
    if (sMerge.merged.length !== (S.sessions || []).filter(x => x && !x.demo).length) {
      S.sessions = [...(S.sessions || []).filter(x => x && x.demo), ...sMerge.merged];
      changed = true;
    }
    if (sMerge.localAdded) needsPush = true;

    const rMerge = mergeById((S.reviews || []).filter(x => x && !x.demo), incoming('reviews'));
    if (rMerge.merged.length !== (S.reviews || []).filter(x => x && !x.demo).length) {
      S.reviews = [...(S.reviews || []).filter(x => x && x.demo), ...rMerge.merged];
      changed = true;
    }
    if (rMerge.localAdded) needsPush = true;

    const cloudProg = data.lesson_progress && typeof data.lesson_progress === 'object' ? data.lesson_progress : {};
    for (const [nid, cp] of Object.entries(cloudProg)) {
      if (!cp || typeof cp !== 'object') continue;
      const n = (S.notes || []).find(x => x && x.id === nid);
      if (!n) continue;
      const lTs = Number(n._progUpdatedAtMs || 0);
      const cTs = Number(cp.updatedAtMs || cloudTs || 0);
      if (cTs > lTs || (!lTs && (cp.learned || cp.mastery || cp.due))) {
        const nextLearned = Boolean(cp.learned);
        const nextMastery = Number(cp.mastery || 0);
        const nextDue = String(cp.due || '');
        const nextStep = Number(cp.step || 0);
        if (n.learned !== nextLearned || Number(n.mastery || 0) !== nextMastery || String(n.due || '') !== nextDue || Number(n.step || 0) !== nextStep) {
          n.learned = nextLearned;
          n.mastery = nextMastery;
          n.due = nextDue;
          n.step = nextStep;
          n._progUpdatedAtMs = cTs || Date.now();
          changed = true;
        }
      } else if (lTs > cTs) {
        needsPush = true;
      }
    }

    if (Array.isArray(data.intervals) && data.intervals.length && cloudTs > lastStudyStateUpdatedAtMs &&
        (!beforeWrite || JSON.stringify(S.intervals) === JSON.stringify(beforeWrite.intervals))) {
      if (JSON.stringify(data.intervals) !== JSON.stringify(S.intervals)) {
        S.intervals = data.intervals;
        changed = true;
      }
    }
    lastStudyStateUpdatedAtMs = Math.max(lastStudyStateUpdatedAtMs, cloudTs);

    if (changed) {
      await persist();
      if (!dlg.open && !['pqReason','quizExplEditor'].includes(document.activeElement?.id)) render();
    }
    if (cloudSyncScope() !== scope || (beforeWrite && epoch !== studyStateReadEpoch)) return false;
    if (needsPush && !beforeWrite) scheduleStudyStateSync(300);
    if (!silent) toast('Đã đồng bộ tiến độ & lịch sử ôn tập!');
    return true;
  } catch (err) {
    if (!silent) toast('Lỗi đồng bộ tiến độ: ' + (err?.message || 'lỗi mạng'));
    return false;
  }
}

function connectStudySyncStreams(force = false) {
  const client = getSbClient();
  if (!client || !currentUser || studySyncMissingTables) return;
  if (!force && studySyncChannel && ['joined', 'joining'].includes(studySyncChannel.state)) return;
  const reconnect = Boolean(studySyncChannel);
  if (studySyncChannel) {
    try { client.removeChannel(studySyncChannel); } catch {}
    studySyncChannel = null;
  }
  try {
    const scope = cloudSyncScope();
    let subscribed = false;
    studySyncChannel = client
      .channel('cobala-user-study-sync')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'user_events' },
        payload => { markCloudRowDirty('user_events', payload.eventType === 'DELETE' ? payload.old?.id : payload.new?.id); syncUserEvents(true, true); }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'user_study_state', filter: 'user_id=eq.' + currentUser.id },
        () => { syncUserStudyState(true, true); }
      )
      .subscribe(status => {
        if (status === 'SUBSCRIBED' && cloudSyncScope() === scope) {
          studySyncOnline = true;
          if (reconnect || subscribed) syncUserStudyState(true, true);
          subscribed = true;
        }
      });
  } catch {}
}

if (typeof window !== 'undefined' && !window._cblStudySyncUnloadBound) {
  window._cblStudySyncUnloadBound = true;
  window.addEventListener('online', invalidateStudyStateRead);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden' && studyStateDirty) {
      pushUserStudyState().catch(() => {});
    }
  });
  window.addEventListener('beforeunload', () => {
    if (studyStateDirty) pushUserStudyState().catch(() => {});
  });
}
