// quiz-module.js — Trung tâm Ôn tập trắc nghiệm AI & Bảng Word 4 cột đồng bộ nhóm qua Supabase
let sharedQuizzes = [];
let quizRealtimeChannel = null;
let quizTableMissingNotified = false;
let quizState = {
  mode: 'list', // 'list' | 'take' | 'result'
  activeId: '',
  qIdx: 0,
  subFilter: '',
  noteFilter: '',
  tagFilter: '',
  query: '',
  resFilter: 'all', // 'all' | 'sure' | 'unsure' | 'disputed' | 'mismatch'
  resQuery: '',
  showRef: false
};

const CONF_META = {
  sure: { id: 'sure', label: 'Chắc chắn', icon: '✓', cls: 'q-sure' },
  unsure: { id: 'unsure', label: 'Không chắc', icon: '?', cls: 'q-unsure' },
  disputed: { id: 'disputed', label: 'Còn tranh cãi', icon: '⚡', cls: 'q-disputed' }
};

function _quizSig() {
  const sq = (typeof S !== 'undefined' && Array.isArray(S.quizzes)) ? S.quizzes : [];
  const sh = Array.isArray(sharedQuizzes) ? sharedQuizzes : [];
  return sq.length + ':' + (sq[0]?.updatedAt || '') + '|' + sh.length + ':' + (sh[0]?.updatedAt || '');
}
let _quizzesCache = null;
let _quizzesCacheKey = '';
const pendingQuizTimers = new Map();
const pendingQuizTargets = new Map();
const quizUploadJobs = new Map();
const quizPendingLocal=q=>!!q?.syncPendingUser&&quizInScope(q);
function resetQuizEditing(){
  flushAllPendingQuizSaves();
  pendingQuizTargets.clear();
  invalidateQuizCache();
  if(document.getElementById?.('studyLookup'))dlg.close();
}
async function quizCloudRequest(query, timeoutMs = 25000) {
  const controller = new AbortController();
  let timer;
  try {
    return await Promise.race([
      typeof query.abortSignal === 'function' ? query.abortSignal(controller.signal) : query,
      new Promise((_, reject) => { timer = setTimeout(() => {
        controller.abort(); reject(Object.assign(new Error('Timeout'), {name:'AbortError'}));
      }, timeoutMs); })
    ]);
  } finally { clearTimeout(timer); }
}
// Wire-only de-duplication: existing database rows and clients still get full original images.
function packQuizUpload(row) {
  if ((row.payload.questions || []).some(q=>Array.isArray(q?.stemImages)&&q.stemImages.some(src=>typeof src!=='string')))return null;
  const images = [], indices = new Map();
  let repeatedBytes = 0;
  const questions = (row.payload.questions || []).map(q => {
    if (!Array.isArray(q?.stemImages)) return q;
    return { ...q, stemImages: q.stemImages.map(src => {
      if (typeof src !== 'string' || !/^data:image\/[^;]+;base64,/i.test(src)) return src;
      if (indices.has(src)) { repeatedBytes += src.length; return indices.get(src); }
      const idx = images.length; images.push(src); indices.set(src, idx); return idx;
    }) };
  });
  if (repeatedBytes < 65536) return null;
  return {p_row:{...row,payload:{...row.payload,questions}},p_images:images};
}
const quizCompactCapabilities = new WeakMap();
function quizUploadTimeout(value) {
  // Allow large uploads on slower cellular uplinks; ordinary queries still use 25s.
  const bytes = new Blob([JSON.stringify(value)]).size;
  return Math.min(180000, Math.max(25000, Math.ceil(bytes / 125000 * 1000) + 12000));
}
async function quizUploadRow(client,row,owner) {
  const packed=packQuizUpload(row);
  if (packed && typeof client.rpc==='function') {
    let cached=quizCompactCapabilities.get(client);
    if(!cached || cached.expires<Date.now()){
      // Probe with no quiz contents, so an older backend never receives the large request twice.
      const probe=await quizCloudRequest(client.rpc('quiz_upload_compact_v1',{p_row:null,p_images:[]}));
      if(probe.error && !['PGRST202','42883'].includes(probe.error.code))return probe;
      cached={available:!probe.error,expires:Date.now()+60000};
      quizCompactCapabilities.set(client,cached);
    }
    if(currentUser?.id!==owner)throw Error('Account changed');
    if(cached.available){
      const result=await quizCloudRequest(client.rpc('quiz_upload_compact_v1',packed),quizUploadTimeout(packed));
      if(!result.error || !['PGRST202','42883'].includes(result.error.code))return result;
      // A migration may have been removed while the capability was cached.
      quizCompactCapabilities.delete(client);
    }
  }
  if(currentUser?.id!==owner)throw Error('Account changed');
  return quizCloudRequest(client.from('shared_quizzes').upsert(row,{onConflict:'id'}),quizUploadTimeout(row));
}
function quizCloudError(error) {
  const code = String(error?.code || error?.status || '');
  if (code === '23503') return 'Bộ đề chưa có trên máy chủ (23503).';
  if (code === '23505') return 'Tài khoản hoặc biểu tượng đã có bài làm (23505).';
  if (['42P01','PGRST205','PGRST202'].includes(code)) return 'Thiếu bảng hoặc hàm đồng bộ Supabase (' + code + ').';
  if (['42501','401','403','PGRST301'].includes(code)) return 'Phiên đăng nhập hoặc quyền đồng bộ không hợp lệ (' + code + ').';
  if (code === '40001') return 'Máy chủ có bản mới hơn; chưa ghi đè (40001).';
  if (code === '413') return 'Yêu cầu vượt giới hạn dung lượng máy chủ (413).';
  return (error?.name === 'AbortError' ? 'Máy chủ chưa phản hồi đúng hạn.' : 'Máy chủ chưa xác nhận đồng bộ.') + (code ? ' (' + code + ')' : '');
}

function invalidateQuizCache() {
  _quizzesCache = null;
  _quizzesCacheKey = '';
}

function allQuizzes() {
  const sig = JSON.stringify([currentUser?.id,quizProject(),_quizSig()]);
  if (_quizzesCache && _quizzesCacheKey === sig && !pendingQuizTargets.size) return _quizzesCache;
  const map = new Map();
  for (const q of (S.quizzes || [])) if (q?.id&&quizInScope(q)) map.set(q.id, q);
  for (const q of sharedQuizzes) if (q?.id && quizInScope(q) && !quizPendingLocal(map.get(q.id))) map.set(q.id, { ...q, shared: true });
  for (const [id, pq] of pendingQuizTargets.entries()) if (pq&&quizInScope(pq)) map.set(id, pq);
  const res = [...map.values()].sort((a, b) => (b.date || '').localeCompare(a.date || '') || (b.updatedAt || '').localeCompare(a.updatedAt || ''));
  _quizzesCache = res;
  _quizzesCacheKey = sig;
  return res;
}

function quizById(id) {
  if (!id) return null;
  if (pendingQuizTargets.has(id)&&quizInScope(pendingQuizTargets.get(id))) return pendingQuizTargets.get(id);
  const local = (S.quizzes || []).find(q => q?.id === id);
  if (quizPendingLocal(local)) return local;
  const sh = sharedQuizzes.find(q => q?.id === id);
  if (sh&&quizInScope(sh)) return { ...sh, shared: true };
  return quizInScope(local)?local:null;
}

function quizNoteIds(qz) {
  if (!qz) return [];
  const set = new Set();
  if (Array.isArray(qz.nids)) qz.nids.forEach(id => { if (id) set.add(id); });
  if (qz.nid) set.add(qz.nid);
  return [...set];
}

function quizTopicIds(qz) {
  if (!qz) return [];
  const set = new Set();
  if (Array.isArray(qz.tids)) qz.tids.forEach(id => { if (id) set.add(id); });
  const hasExplicitNotes = (Array.isArray(qz.nids) && qz.nids.length > 0) || Boolean(qz.nid);
  if (qz.tid && !hasExplicitNotes) set.add(qz.tid);
  return [...set];
}

function quizzesForTopic(tid) {
  if (!tid) return [];
  return allQuizzes().filter(q => quizTopicIds(q).includes(tid));
}

function quizzesForNote(nid) {
  if (!nid) return [];
  const ln = typeof note === 'function' ? note(nid) : null;
  const lTid = ln?.tid || '';
  return allQuizzes().filter(q => {
    if (quizNoteIds(q).includes(nid)) return true;
    if (lTid && quizTopicIds(q).includes(lTid)) return true;
    return false;
  });
}

function canDeleteQuiz(qz) {
  if (!qz) return false;
  if (!qz.shared) return true;
  if (!currentUser) return false;
  return !qz.userId || qz.userId === currentUser.id;
}

function refLetters(refStr) {
  return choiceLetters(refStr);
}

function isAnswerMatch(selected, refStr) {
  if (!selected) return false;
  const refs = refLetters(refStr);
  return refs.length > 0 && refs.join('/')===choiceLetters(selected).join('/');
}

function quizStats(qz) {
  const qs = qz?.questions || [];
  let answered = 0, sure = 0, unsure = 0, disputed = 0, withRef = 0, correct = 0;
  for (const q of qs) {
    // A historical group selection remains visible, but is not credited against repaired content until reconfirmed.
    if (q.groupAnswerNeedsReview) continue;
    if (q.selected) answered++;
    if (q.confidence === 'sure') sure++;
    else if (q.confidence === 'unsure') unsure++;
    else if (q.confidence === 'disputed') disputed++;
    if (refLetters(q.refAnswer).length) {
      withRef++;
      if (isAnswerMatch(q.selected, q.refAnswer)) correct++;
    }
  }
  return { total: qs.length, answered, sure, unsure, disputed, withRef, correct };
}

function mapQuizRow(row) {
  const p = row.payload || {};
  const nids = Array.isArray(p.nids) && p.nids.length ? p.nids.filter(Boolean) : (row.nid ? [row.nid] : []);
  const tids = Array.isArray(p.tids) && p.tids.length ? p.tids.filter(Boolean) : (row.tid && !nids.length ? [row.tid] : []);
  const qz = {
    id: row.id,
    userId: row.user_id || '',
    title: row.title || 'Bộ đề ôn tập',
    date: row.review_date || today(),
    sid: row.sid || '',
    tid: row.tid || tids[0] || '',
    tids,
    nid: row.nid || nids[0] || '',
    nids,
    tags: p.tags || '',
    sourceFileName: row.source_file_name || '',
    createdBy: row.created_by || 'Thành viên',
    questions: Array.isArray(p.questions) ? p.questions : [],
    personalFirst: Boolean(p.personalFirst),
    completed: Boolean(p.completed),
    completedAt: p.completedAt || '',
    completedBy: p.completedBy || '',
    updatedAt: row.updated_at || new Date().toISOString(),
    shared: true
  };
  if (typeof repairQuizExplanations === 'function') {
    for (const q of qz.questions) {
      if (q && q.explanationHtml) {
        q.explanationHtml = renderExplHtmlForView(q.explanationHtml);
      }
    }
  }
  return qz;
}

const quizProject=()=>typeof getSbConfig==='function'?getSbConfig()?.url||'':'';
const quizInScope=q=>!q?.syncPendingUser||(q.syncPendingUser===currentUser?.id&&
  (q.syncProject==null||q.syncProject===quizProject()));
function syncSharedQuizzes(silent = true, trailing = false) {
  if (!silent) markCloudRowDirty('shared_quizzes', '*');
  return runCloudSync('shared_quizzes', () => syncSharedQuizzesImpl(silent), trailing);
}
async function syncSharedQuizzesImpl(silent = true) {
  const client = getSbClient();
  if (!client || !currentUser) {
    sharedQuizzes = [];
    return;
  }
  const scope = cloudSyncScope();
  try {
    const { data, error } = await fetchVersionedRows(client, 'shared_quizzes', '*', 100);
    if (cloudSyncScope() !== scope) return false;
    if (error) {
      if ((error.code === '42P01' || error.code === 'PGRST205') && !silent && !quizTableMissingNotified) {
        quizTableMissingNotified = true;
        toast('Chưa tạo bảng shared_quizzes trên Supabase — hãy chạy lại supabase-setup.sql để bật đồng bộ nhóm.');
      }
      return;
    }
    const prevActive = quizState.activeId ? sharedQuizzes.find(x => x?.id === quizState.activeId) : null;
    const mapped = (data || []).map(mapQuizRow);
    for (let i = 0; i < mapped.length; i++) {
      const pendingLocal = pendingQuizTargets.get(mapped[i].id);
      if (pendingLocal&&quizInScope(pendingLocal)) mapped[i] = pendingLocal;
    }
    sharedQuizzes = mapped;
    invalidateQuizCache();
    const nextActive = quizState.activeId ? sharedQuizzes.find(x => x?.id === quizState.activeId) : null;
    const isTypingExpl = ['quizExplEditor','pqReason'].includes(document.activeElement?.id);
    const sameActiveEcho = page === 'review' && quizState.mode === 'take' && prevActive && nextActive && prevActive.updatedAt === nextActive.updatedAt;
    if ((page === 'review' && !isTypingExpl && !sameActiveEcho) || (page === 'lib' && activeNote)) render();
  } catch (err) {
    if (!silent) toast('Không thể đồng bộ bộ đề nhóm: ' + (err?.message || 'lỗi mạng'));
  }
}

function connectQuizStream(force = false) {
  const client = getSbClient();
  if (!client || !currentUser) return;
  if (!force && quizRealtimeChannel && ['joined', 'joining'].includes(quizRealtimeChannel.state)) return;
  if (quizRealtimeChannel) {
    try { client.removeChannel(quizRealtimeChannel); } catch {}
    quizRealtimeChannel = null;
  }
  try {
    quizRealtimeChannel = client
      .channel('cobala-shared-quizzes')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'shared_quizzes' }, payload => {
        markCloudRowDirty('shared_quizzes', payload.eventType === 'DELETE' ? payload.old?.id : payload.new?.id);
        syncSharedQuizzes(true, true);
      })
      .subscribe();
  } catch {}
}

function scheduleQuizSave(qz, delayMs = 450) {
  if (!qz || !qz.id) return;
  const owner=currentUser?.id,project=quizProject();
  if(owner&&!quizPendingLocal(qz)){
    qz.syncBaseAt=qz.shared?qz.updatedAt:'';
    qz.syncPendingUser=owner; qz.syncProject=project;
  }
  qz.updatedAt = new Date(Math.max(Date.now(),(Date.parse(qz.updatedAt)||0)+1)).toISOString();
  pendingQuizTargets.set(qz.id, qz);
  invalidateQuizCache();
  if (pendingQuizTimers.has(qz.id)) clearTimeout(pendingQuizTimers.get(qz.id));
  const timerId = setTimeout(() => {
    pendingQuizTimers.delete(qz.id);
    if(pendingQuizTargets.get(qz.id)!==qz)return;
    if(owner!==currentUser?.id||project!==quizProject()){pendingQuizTargets.delete(qz.id);invalidateQuizCache();return;}
    const target = qz;
    saveQuizSet(target, true).catch(() => {});
  }, delayMs);
  pendingQuizTimers.set(qz.id, timerId);
}

function flushAllPendingQuizSaves() {
  for (const [id, timerId] of pendingQuizTimers.entries()) {
    clearTimeout(timerId);
    pendingQuizTimers.delete(id);
    const target = pendingQuizTargets.get(id);
    if (target&&quizInScope(target)) saveQuizSet(target, true).catch(() => {});
    else pendingQuizTargets.delete(id);
  }
}

if (typeof window !== 'undefined' && !window._cblQuizUnloadBound) {
  window._cblQuizUnloadBound = true;
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') flushAllPendingQuizSaves();
  });
  window.addEventListener('beforeunload', flushAllPendingQuizSaves);
}

async function saveQuizSet(qz, silentToast = false, onLocalSaved = null, basePayload = null) {
  if(!quizInScope(qz))return false;
  const project=quizProject();
  if (!Array.isArray(S.quizzes)) S.quizzes = [];
  if (pendingQuizTimers.has(qz.id)) {
    clearTimeout(pendingQuizTimers.get(qz.id));
    pendingQuizTimers.delete(qz.id);
  }
  if (typeof repairQuizExplanations === 'function' && !qz._explRepaired) {
    repairQuizExplanations(qz);
    qz._explRepaired = true;
  }
  const owner = currentUser?.id;
  const saveStamp = new Date(Math.max(Date.now(), (Date.parse(qz.updatedAt)||0)+1)).toISOString();
  if (owner && !quizPendingLocal(qz)) { qz.syncBaseAt = qz.shared ? qz.updatedAt : ''; qz.syncPendingUser = owner; qz.syncProject=project; }
  qz.updatedAt = saveStamp;
  pendingQuizTargets.set(qz.id, qz);
  const localIdx = S.quizzes.findIndex(x => x.id === qz.id);
  if (localIdx >= 0) S.quizzes[localIdx] = structuredClone(qz);
  else S.quizzes.unshift(structuredClone(qz));
  invalidateQuizCache();
  await persist();
  if (currentUser?.id !== owner || project!==quizProject() || qz.updatedAt!==saveStamp) return false;
  if (onLocalSaved) onLocalSaved();

  const client = getSbClient();
  if (client && owner && currentUser?.id === owner) {
    try {
      const linkedIds = quizNoteIds(qz);
      const linkedTopicIds = quizTopicIds(qz);
      const row = {
        id: qz.id,
        user_id: qz.userId || currentUser.id,
        title: qz.title,
        review_date: qz.date,
        sid: qz.sid || '',
        tid: linkedTopicIds[0] || qz.tid || '',
        nid: linkedIds[0] || '',
        source_file_name: qz.sourceFileName || '',
        created_by: qz.createdBy || getMemberName(),
        payload: {
          ...basePayload,
          questions: structuredClone(qz.questions || []),
          nids: linkedIds,
          tids: linkedTopicIds,
          tags: qz.tags || '',
          personalFirst: Boolean(qz.personalFirst),
          completed: Boolean(qz.completed),
          completedAt: qz.completedAt || '',
          completedBy: qz.completedBy || ''
        },
        updated_at: qz.updatedAt
      };
      const key = owner + ':' + qz.id;
      const prev = quizUploadJobs.get(key) || Promise.resolve();
      const job = prev.catch(()=>{}).then(async() => {
        if (currentUser?.id !== owner||project!==quizProject()) throw Error('Account changed');
        // An old tab must not replace a newer group explanation or highlight.
        if(qz.shared&&qz.syncBaseAt&&qz.syncGuard){
          const update=client.from('shared_quizzes').update({payload:row.payload,updated_at:saveStamp})
            .eq('id',qz.id).eq('updated_at',qz.syncBaseAt).select('updated_at');
          const response=await quizCloudRequest(update,quizUploadTimeout(row));
          if(response.error)return response;
          if(!response.data?.length)return {error:{code:'40001'}};
          qz.syncBaseAt=response.data[0].updated_at;
          return response;
        }
        return quizUploadRow(client,row,owner);
      });
      quizUploadJobs.set(key, job);
      let error;
      try { ({error} = await job); } finally { if (quizUploadJobs.get(key) === job) quizUploadJobs.delete(key); }
      if (currentUser?.id !== owner||project!==quizProject()) return false;
      if (error) {
        qz.syncError = quizCloudError(error);
        if ((error.code === '42P01' || error.code === 'PGRST205') && !quizTableMissingNotified) {
          quizTableMissingNotified = true;
          toast('Đã lưu trên máy. Hãy chạy supabase-setup.sql mới trên Supabase để đồng bộ cho cả nhóm!');
        }
      } else {
        if (qz.updatedAt !== saveStamp || pendingQuizTargets.get(qz.id)?.updatedAt !== saveStamp) return false;
        qz.shared = true;
        delete qz.syncProject;delete qz.syncGuard;delete qz.syncError; delete qz.syncPendingUser; delete qz.syncBaseAt;
        const li = S.quizzes.findIndex(x => x.id === qz.id && x.updatedAt === saveStamp);
        if (li >= 0) { S.quizzes[li].shared = true; delete S.quizzes[li].syncProject;delete S.quizzes[li].syncGuard;delete S.quizzes[li].syncError; delete S.quizzes[li].syncPendingUser; delete S.quizzes[li].syncBaseAt; await persist(); }
        if (currentUser?.id !== owner || qz.updatedAt !== saveStamp || pendingQuizTargets.get(qz.id)?.updatedAt !== saveStamp) return false;
        const sIdx = sharedQuizzes.findIndex(x => x.id === qz.id);
        if (sIdx >= 0) sharedQuizzes[sIdx] = structuredClone(qz);
        else sharedQuizzes.unshift(structuredClone(qz));
        if (pendingQuizTargets.get(qz.id)?.updatedAt === saveStamp) pendingQuizTargets.delete(qz.id);
        invalidateQuizCache();
        if (!silentToast) toast('Đã lưu & đồng bộ lên nhóm!');
        return true;
      }
    } catch (error) { qz.syncError = quizCloudError(error); }
  }
  if (currentUser?.id !== owner||project!==quizProject()) return false;
  const failed = S.quizzes.find(x => x.id === qz.id && x.updatedAt === saveStamp);
  if (failed) failed.syncError = qz.syncError || 'Chưa có kết nối đồng bộ.';
  if (pendingQuizTargets.get(qz.id)?.updatedAt === saveStamp) pendingQuizTargets.delete(qz.id);
  invalidateQuizCache();
  if (!silentToast||(qz.syncGuard&&!basePayload)) toast('Đã lưu trên máy. ' + (qz.syncError || 'Chưa đồng bộ nhóm.'));
  return false;
}

async function retryQuizUpload(qz) {
  const owner = currentUser?.id;
  const client = getSbClient();
  if (quizUploadJobs.has(owner + ':' + qz.id)) { toast('Đang đồng bộ bộ đề; vui lòng đợi phản hồi.'); return false; }
  if (!owner || !client || (!quizPendingLocal(qz) && (qz.shared || qz.userId !== owner))) return false;
  try {
    const {data,error} = await quizCloudRequest(client.from('shared_quizzes').select('id,updated_at').eq('id',qz.id));
    if (error) throw error;
    if (currentUser?.id !== owner) return false;
    // Do not overwrite a newer remote quiz after an ambiguous timeout.
    if (data?.[0] && Date.parse(data[0].updated_at) !== Date.parse(qz.updatedAt) && Date.parse(data[0].updated_at) > Date.parse(qz.syncBaseAt || qz.updatedAt)) {
      toast('Máy chủ có bản mới hơn. Chưa ghi đè bản trên máy; hãy kiểm tra trước khi đồng bộ.');
      return false;
    }
    if (qz.shared && !data?.length) { toast('Bộ đề đã bị xóa trên máy chủ. Chưa tải lại để tránh khôi phục nhầm.'); return false; }
    return await saveQuizSet(qz, false);
  } catch(error) { toast(quizCloudError(error)); return false; }
}

async function deleteQuizSet(id) {
  const qz = quizById(id);
  if (!qz) return;
  if (!canDeleteQuiz(qz)) {
    toast('Chỉ người tạo bộ đề này mới có quyền xóa.');
    return;
  }
  if (quizUploadJobs.has((currentUser?.id || '') + ':' + id)) { toast('Đang đồng bộ bộ đề. Hãy đợi rồi xóa.'); return; }
  if (!confirm('Xóa bộ đề ôn tập “' + qz.title + '”?')) return;
  if (pendingQuizTimers.has(id)) clearTimeout(pendingQuizTimers.get(id));
  pendingQuizTimers.delete(id); pendingQuizTargets.delete(id);
  S.quizzes = (S.quizzes || []).filter(x => x.id !== id);
  sharedQuizzes = sharedQuizzes.filter(x => x.id !== id);
  await persist();
  const client = getSbClient();
  if (client && currentUser && qz.shared) {
    try { await client.from('shared_quizzes').delete().eq('id', id); } catch {}
  }
  if (quizState.activeId === id) {
    quizState.mode = 'list';
    quizState.activeId = '';
  }
  render();
  toast('Đã xóa bộ đề ôn tập');
}

// --- Lazy-load external parsers for Word (.docx) & PDF (.pdf) ---
function loadScriptOnce(src, checkFn) {
  if (checkFn()) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = src;
    s.onload = () => resolve();
    s.onerror = () => reject(new Error('Không tải được thư viện đọc file: ' + src));
    document.head.appendChild(s);
  });
}

async function compressDataUrl(dataUrl, maxW = 720, quality = 0.72) {
  try {
    const img = new Image();
    await new Promise((ok, no) => { img.onload = ok; img.onerror = no; img.src = dataUrl; });
    const scale = Math.min(1, maxW / Math.max(1, img.width));
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(img.width * scale));
    c.height = Math.max(1, Math.round(img.height * scale));
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.drawImage(img, 0, 0, c.width, c.height);
    return c.toDataURL('image/jpeg', quality);
  } catch {
    return dataUrl;
  }
}

// --- Markdown & Explanation Normalization Helpers (v1.6.6 MarkItDown Pipeline) ---
function inlineMdToHtml(str) {
  let s = esc(String(str || '').normalize('NFC'));
  s = s.replace(/!\[([^\]]*)\]\((https?:\/\/[^\s)]+|data:image\/[^\s)]+)\)/gi, '<img src="$2" alt="$1">');
  s = s.replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/gi, '<a href="$2" target="_blank" rel="noopener">$1</a>');
  s = s.replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>');
  s = s.replace(/__([^_]+)__/g, '<b>$1</b>');
  s = s.replace(/(^|[\s(])\*([^*\n]+)\*(?=[\s).,;:!?]|$)/g, '$1<i>$2</i>');
  s = s.replace(/`([^`\n]+)`/g, '<code>$1</code>');
  return s;
}

function markdownToCleanHtml(md) {
  const src = String(md || '').replace(/\r\n?/g, '\n').normalize('NFC').trim();
  if (!src) return '';
  const lines = src.split('\n');
  const out = [];
  let inUl = false;
  let inOl = false;
  const closeLists = () => {
    if (inUl) { out.push('</ul>'); inUl = false; }
    if (inOl) { out.push('</ol>'); inOl = false; }
  };
  for (let raw of lines) {
    const line = raw.trim();
    if (!line) {
      closeLists();
      continue;
    }
    const hm = line.match(/^#{1,4}\s+(.+)$/);
    if (hm) {
      closeLists();
      out.push('<p><b>' + inlineMdToHtml(hm[1].trim()) + '</b></p>');
      continue;
    }
    const ulm = line.match(/^[-*•+]\s+(.+)$/);
    if (ulm) {
      if (inOl) { out.push('</ol>'); inOl = false; }
      if (!inUl) { out.push('<ul>'); inUl = true; }
      out.push('<li>' + inlineMdToHtml(ulm[1].trim()) + '</li>');
      continue;
    }
    const olm = line.match(/^\d{1,2}[\.\)]\s+(.+)$/);
    if (olm) {
      if (inUl) { out.push('</ul>'); inUl = false; }
      if (!inOl) { out.push('<ol>'); inOl = true; }
      out.push('<li>' + inlineMdToHtml(olm[1].trim()) + '</li>');
      continue;
    }
    const bqm = line.match(/^>\s*(.+)$/);
    if (bqm) {
      closeLists();
      out.push('<blockquote>' + inlineMdToHtml(bqm[1].trim()) + '</blockquote>');
      continue;
    }
    closeLists();
    out.push('<p>' + inlineMdToHtml(line) + '</p>');
  }
  closeLists();
  return out.join('');
}

function sanitizeExplHtml(html) {
  let raw = String(html || '').trim();
  if (!raw) return '';
  // Preserve <img> tags safely if clean() exists, else use clean()
  let cleaned = typeof clean === 'function' ? clean(raw) : raw;
  // Convert any stray Markdown syntax inside HTML text nodes (e.g. from older imports)
  if (/(\*\*[^*\n]+\*\*|(^|\n|<p>|<br\s*\/?>)\s*[-*•]\s+)/i.test(cleaned)) {
    const tmp = document.createElement('div');
    tmp.innerHTML = cleaned;
    const walk = node => {
      if (node.nodeType === 3) {
        const t = node.nodeValue || '';
        if (/\*\*[^*\n]+\*\*|`[^`\n]+`/.test(t)) {
          const span = document.createElement('span');
          span.innerHTML = inlineMdToHtml(t);
          node.replaceWith(...span.childNodes);
        }
        return;
      }
      if (node.nodeType === 1 && !['SCRIPT', 'STYLE', 'CODE', 'PRE'].includes(node.tagName)) {
        [...node.childNodes].forEach(walk);
      }
    };
    walk(tmp);
    cleaned = tmp.innerHTML;
  }
  return cleaned.trim();
}

function unwrapEscapedHtmlDeep(str) {
  let s = String(str || '');
  // 1. Collapse multi-encoded &amp; chains (&amp;amp;lt; -> &lt;, &amp;nbsp; -> &nbsp;)
  for (let i = 0; i < 12; i++) {
    const next = s.replace(/&amp;(amp|lt|gt|quot|nbsp|#39|#x27);/gi, '&$1;');
    if (next === s) break;
    s = next;
  }
  // 2. Replace &nbsp; with regular space
  s = s.replace(/&nbsp;/gi, ' ');
  // 3. Unescape ONLY known HTML tags (&lt;p&gt;, &lt;/p&gt;, &lt;br&gt;, etc.) while keeping medical "< 2cm" / "> 2cm" as entities!
  const tagRe = /&lt;(\/?(?:p|br|div|ul|ol|li|b|strong|i|em|u|mark|span|blockquote|h[1-6]|img|a|code|pre|sub|sup)\b(?:\s[^<>]*?)?\/?)&gt;/gi;
  for (let i = 0; i < 6; i++) {
    const next = s.replace(tagRe, '<$1>');
    if (next === s) break;
    s = next;
  }
  return s;
}

function normalizeQuizQuestionExplanation(q, fallbackSource = '') {
  if (!q) return false;
  let changed = false;
  const beforeExpl = q.explanationHtml || '';
  const beforeSrc = q.source || '';

  let raw = String(beforeExpl || '').trim();
  if (!raw) return false;

  raw = unwrapEscapedHtmlDeep(raw);

  const hasHtmlTags = /<\/?(p|div|ul|ol|li|br|b|strong|i|em|mark|img|blockquote|h[1-6])\b/i.test(raw);
  let html = hasHtmlTags ? raw : markdownToCleanHtml(raw);

  // Strip leading redundant "Giải thích:" / "Chú thích:" label
  html = html.replace(/^(?:<p>\s*)+/i, '<p>');
  html = html.replace(/^(?:<p>\s*)?(?:<b>|<strong>)?\s*(?:Giải\s*thích|Chú\s*thích|Biện\s*luận|Lý\s*giải|Note)\s*[:\-]\s*(?:<\/b>|<\/strong>)?\s*/i, '<p>');

  // Extract leaked "Nguồn:" line out of explanation if present & flatten nested <p>
  const tmp = document.createElement('div');
  tmp.innerHTML = html;
  // Flatten nested <p><p>...</p></p>
  let unwrapped = true;
  while (unwrapped) {
    unwrapped = false;
    for (const p of [...tmp.querySelectorAll('p')]) {
      if (p.parentElement && p.parentElement.tagName === 'P') {
        p.replaceWith(...p.childNodes);
        unwrapped = true;
      }
    }
  }
  const blocks = [...tmp.querySelectorAll('p, div, li')];
  for (const el of blocks) {
    if (el.querySelector('img')) continue;
    const txt = (el.textContent || '').trim();
    const srcLeak = txt.match(/^(?:Nguồn|Tài\s*liệu(?:\s*tham\s*khảo)?|Source|Tham\s*khảo)\s*[:\-]\s*(.+)$/i);
    if (srcLeak) {
      const extractedSrc = srcLeak[1].trim();
      if (extractedSrc && (!q.source || q.source === fallbackSource || q.source === 'File tải lên' || q.source === 'Tài liệu tải lên')) {
        q.source = extractedSrc;
      }
      el.remove();
    }
  }
  // Remove empty <p></p> or whitespace-only divs
  tmp.querySelectorAll('p, div').forEach(el => {
    if (!el.querySelector('img') && !(el.textContent || '').replace(/\u00a0/g, ' ').trim()) el.remove();
  });

  const finalHtml = sanitizeExplHtml(tmp.innerHTML);
  if (finalHtml !== beforeExpl) {
    q.explanationHtml = finalHtml;
    changed = true;
  }
  if ((q.source || '') !== beforeSrc) changed = true;
  return changed;
}

function repairQuizExplanations(qz) {
  if (!qz || !Array.isArray(qz.questions)) return 0;
  let fixed = 0;
  for (const q of qz.questions) {
    if (normalizeQuizQuestionExplanation(q, qz.sourceFileName || '')) fixed++;
  }
  return fixed;
}

async function repairAllQuizzesExplanations() {
  const all = allQuizzes();
  if (!all.length) return toast('Chưa có bộ đề nào để chuẩn hóa.');
  let touchedQuizzes = 0;
  let fixedQuestions = 0;
  for (const qz of all) {
    const clone = structuredClone(qz);
    const n = repairQuizExplanations(clone);
    if (n > 0) {
      touchedQuizzes++;
      fixedQuestions += n;
      await saveQuizSet(clone, true);
    }
  }
  render();
  if (fixedQuestions > 0) {
    toast('Đã chuẩn hóa chú thích cho ' + fixedQuestions + ' câu hỏi (' + touchedQuizzes + ' bộ đề) & đồng bộ nhóm!');
  } else {
    toast('Tất cả chú thích hiện tại đều đã sạch và đúng chuẩn.');
  }
}

function renderExplHtmlForView(html) {
  const raw = String(html || '').trim();
  if (!raw) return '';
  const dummy = { explanationHtml: raw, source: '' };
  normalizeQuizQuestionExplanation(dummy, '');
  return typeof clean === 'function' ? clean(dummy.explanationHtml || '') : (dummy.explanationHtml || '');
}

function exportQuizToMarkdown(qz) {
  if (!qz) return '';
  const lines = [
    '# ' + (qz.title || 'Bộ đề ôn tập'),
    '',
    '- Môn: ' + (typeof sub === 'function' ? sub(qz.sid).name : (qz.sid || '')),
    '- Ngày ôn tập: ' + (qz.date || ''),
    qz.sourceFileName ? '- File gốc: ' + qz.sourceFileName : '',
    ''
  ].filter(Boolean);

  for (const q of (qz.questions || [])) {
    lines.push('## Câu ' + q.num + '. ' + String(q.stem || '').replace(/\n+/g, ' ').trim());
    for (const L of quizOptionKeys(q)) {
      if (q.options?.[L]) lines.push('- **' + L + '.** ' + q.options[L]);
    }
    if (q.refAnswer) lines.push('**Đáp án tham khảo:** ' + q.refAnswer);
    if (q.source) lines.push('**Nguồn:** ' + q.source);
    if (q.explanationHtml) {
      const tmp = document.createElement('div');
      tmp.innerHTML = q.explanationHtml;
      const explText = [...tmp.querySelectorAll('p, li, blockquote, div')]
        .map(el => (el.tagName === 'LI' ? '- ' : '') + (el.textContent || '').trim())
        .filter(Boolean)
        .join('\n') || (tmp.textContent || '').trim();
      if (explText) lines.push('**Giải thích:**\n' + explText);
    }
    lines.push('');
  }
  return lines.join('\n');
}

function downloadQuizMarkdown(qz) {
  const md = exportQuizToMarkdown(qz);
  const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
  const a = document.createElement('a');
  const safeName = (qz.title || 'bo-de-on-tap').replace(/[\\/:*?"<>|]/g, '-').slice(0, 80);
  a.href = URL.createObjectURL(blob);
  a.download = safeName + '.md';
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  toast('Đã tải xuống file Markdown (.md)');
}

function quizTextImportIssues(fileName) {
  if (/\.pdf$/i.test(fileName || '')) return ['PDF được đọc ở chế độ văn bản; cần xác minh bố cục, hình ảnh và nội dung gốc.'];
  if (/\.docx$/i.test(fileName || '')) return ['Word được đọc ở chế độ văn bản dự phòng; hình ảnh có thể không được giữ lại.'];
  return [];
}
function quizLegacyFallbackIssue(issue) {
  return /^(?:Word được đọc ở chế độ văn bản dự phòng|PDF được đọc ở chế độ văn bản;)/.test(String(issue||''));
}
function quizOptionKeys(q) {
  const max=Math.max(4, ...Object.keys(q?.options||{}).filter(k=>/^[A-F]$/.test(k)).map(k=>k.charCodeAt(0)-64));
  return 'ABCDEF'.slice(0,max).split('');
}

// Import checks are intentionally conservative: preserve the source, never repair it by guessing.
function quizExtractSourceNumber(value) {
  const m = String(value || '').match(/^(?:#{1,4}\s*)?(?:\*\*)?(?:(?:Câu|Question)\s*(\d+)\s*[\.:)\-]?|(\d+)\s*[\.\)])/i);
  return m ? Number(m[1] || m[2]) : null;
}

function quizImportIssues(q) {
  const issues = (Array.isArray(q?.importIssues) ? q.importIssues : []).filter(x=>!quizLegacyFallbackIssue(x));
  if (!String(q?.stem || '').trim()) issues.push('Thiếu nội dung câu hỏi.');
  const keys = q?.expectedOptionCount >= 2 && q.expectedOptionCount <= 6 ? 'ABCDEF'.slice(0,q.expectedOptionCount).split('') : quizOptionKeys(q);
  const missing = keys.filter(k => !String(q?.options?.[k] || '').trim());
  if (missing.length) issues.push('Thiếu phương án: ' + missing.join(', ') + '.');
  const fields = [['Nội dung câu hỏi', q?.stem], ...keys.map(k => ['Phương án ' + k, q?.options?.[k]])];
  for (const [label, value] of fields) {
    const text = String(value || '');
    if (/(?:_?~>\s*error\b|\[\s*(?:lỗi|error|thiếu dữ kiện)\s*\]|\uFFFD|[Iil|]{5,}|(?:\b\d{1,4}\s+){6,}\d{1,4}\b)/iu.test(text)) {
      issues.push(label + ' có dấu hiệu lỗi OCR hoặc dữ liệu bất thường; kiểm tra tài liệu gốc.');
    }
  }
  const stem = String(q?.stem || '');
  if (!q?.stemImages?.length &&
      /(?:dựa\s+vào|dựa\s+trên|quan\s+sát|xem|cho)\s+(?:kết\s+quả\s+)?(?:biểu\s+đồ|đồ\s+thị|hình\s*(?:ảnh|minh\s+họa)?|sơ\s+đồ|ảnh\b|bảng\s*(?:số\s+liệu)?)(?:\s|[.,:?]|$)|(?:biểu\s+đồ|hình\s*(?:ảnh)?|sơ\s+đồ|đồ\s+thị|bảng)\s+(?:trên|dưới|sau|bên|kèm)/iu.test(stem)) {
    issues.push('Câu hỏi tham chiếu hình/biểu đồ/bảng nhưng chưa có hình minh họa; xác minh tài liệu gốc.');
  }
  if(!q?.stemImages?.length && /(?:không có|bị mất|thiếu)\s*(?:hình|biểu đồ|băng ghi)|(?:hình|biểu đồ|băng ghi[^.\n]{0,60})[^.\n]{0,40}không có trong file gốc|(?:CTG|EFM|NST)\s+này|băng ghi\s*(?:CTG|EFM|NST)?\s*(?:dưới đây|sau đây|trên đây|này)|(?:so sánh|quan sát|đọc)[^.\n]{0,60}(?:EFM|CTG)\s*\.\s*\d/iu.test(stem)){
    issues.push('Câu hỏi cần hình/băng ghi chưa có; đối chiếu tài liệu gốc.');
  }
  return [...new Set(issues)];
}

// Import-only answer metadata. Keep unverified source keys out of scoring's existing refAnswer field.
function quizSourceAnswer(raw) {
  const sourceAnswerRaw=String(raw||'').trim();
  if(!sourceAnswerRaw)return {sourceAnswerRaw,sourceAnswerStatus:'MISSING',refAnswer:''};
  if(sourceAnswerRaw.includes('*'))return {sourceAnswerRaw,sourceAnswerStatus:'UNVERIFIED',refAnswer:''};
  if(/^[A-F](?:\s*[,;/+&]\s*[A-F])*$/i.test(sourceAnswerRaw))
    return {sourceAnswerRaw,sourceAnswerStatus:'CONFIRMED',refAnswer:sourceAnswerRaw.toUpperCase()};
  return {sourceAnswerRaw,sourceAnswerStatus:'CONFLICT',refAnswer:''};
}

function quizDocxContext(text) {
  const t=String(text||'').trim();
  const explicit=t.match(/^(?:Tình huống\s+cho\s+câu|(?:Dùng dữ kiện sau|Dựa vào bệnh cảnh sau|Sử dụng hình sau)\s+(?:trả lời\s+)?(?:cho\s+)?câu)\s*(\d+(?:(?:\s*(?:,|và|đến|tới|[-–])\s*)\d+)*)/iu);
  if(explicit){
    const parts=explicit[1].match(/\d+|đến|tới|[-–]|,|và/giu)||[], nums=[];
    for(let i=0;i<parts.length;i++){
      if(!/^\d+$/.test(parts[i]))continue;
      const n=Number(parts[i]);nums.push(n);
      if(/^(?:đến|tới|[-–])$/iu.test(parts[i+1]||'')&&/^\d+$/.test(parts[i+2]||'')){
        const end=Number(parts[i+2]);if(end>=n&&end-n<=10000){for(let k=n+1;k<=end;k++)nums.push(k);i+=2;}
      }
    }
    return {range:[...new Set(nums)]};
  }
  if(/^(?:Vấn đề|Tình huống|Case)\s+\d+\b|^(?:Dựa vào bệnh cảnh sau|Bệnh án sau đây dùng chung)/iu.test(t))return {range:null};
  return null;
}

// Split at actual line breaks and a consecutive A/B/... option sequence, not arbitrary medical numbers.
function expandQuizDocxRecords(records) {
  const expanded=[];
  for(const record of records){
    if(record.kind){expanded.push(record);continue;}
    const lines=String(record.text||'').split(/\r?\n/);
    const chunks=[];
    for(const line of lines){
      const markers=[...line.matchAll(/(?:^|[ \t]+)(?:\()?([A-F])\s*[.):\-]\s*/gi)];
      const start=markers.findIndex((m,i)=>m[1].toUpperCase()==='A'&&markers[i+1]?.[1].toUpperCase()==='B');
      if(start<0){chunks.push(line);continue;}
      const seq=[markers[start]];
      for(let i=start+1;i<markers.length;i++){
        if(markers[i][1].toUpperCase().charCodeAt(0)===65+seq.length)seq.push(markers[i]);
        else break;
      }
      const prefix=line.slice(0,seq[0].index).trim();if(prefix)chunks.push(prefix);
      for(let i=0;i<seq.length;i++)chunks.push(line.slice(seq[i].index,seq[i+1]?.index??line.length).trim());
    }
    for(let i=0;i<chunks.length;i++)expanded.push({...record,text:chunks[i],number:i===0?record.number:undefined,rids:i===0?record.rids:[],ambiguousInlineImage:i===0&&chunks.length>1&&record.rids?.length>0});
  }
  return expanded;
}

// Read numbered questions in DOCX paragraphs, including shared cases and their figures.
async function parseDocxParagraphQuiz(paragraphs, readImage, fileName, onProgress) {
  paragraphs=expandQuizDocxRecords(paragraphs);
  const questions=[];
  let section='', context=null, current=null, phase='stem', option='';
  const marker=/^(?:Câu(?:\s+số|\s+hỏi)?|Question|Q)\s*(\d+)\s*[.:)\/\-]?\s*([\s\S]*)$/iu;
  const opt=/^\(?([A-F])\s*[.):\-]\s*([\s\S]*)$/i;
  const append=(arr,t)=>{if(t.trim())arr.push(t.trim());};
  const makeContext=(text,range=null)=>({lines:text?[text]:[],images:[],issues:[],range,refs:[],positions:[],blocks:[]});
  const sourceBlock=p=>({location:p.location||null,text:p.text||'',runs:p.runs||[],imageReferences:p.rids||[]});
  const addImages=async (target,rids,location)=>{
    for(const [index,rid] of (rids||[]).entries()){
      (target.refs ||= []).push(rid);
      (target.positions ||= []).push({rid,location,index});
      let image=null;
      try{image=await readImage(rid);}catch{}
      if(image){if(!target.images.includes(image))target.images.push(image);}
      else target.issues.push('Không đọc được hình minh họa trong tài liệu gốc.');
    }
  };
  const finish=()=>{
    if(!current)return;
    const n=questions.length+1, keys=Object.keys(current.options), max=Math.max(1,...keys.map(k=>k.charCodeAt(0)-65));
    const sourceStem=current.lines.join('\n').trim();
    const q={id:'q-'+n+'-'+Math.random().toString(36).slice(2,6),num:n,sourceNum:current.sourceNum,
      sourceSection:section,sourceStem,sourceLocation:current.location||null,sourceContext:current.contextLines.join('\n'),sourceBlocks:[...current.contextBlocks,...current.blocks],sourceSelectionMode:/chọn\s+(?:một\s+hay\s+nhiều|nhiều)\s+(?:câu|đáp án)/iu.test(sourceStem)?'multiple':'unspecified',sourceImageRefs:[...current.contextRefs,...(current.refs||[])],sourceImagePositions:[...current.contextPositions,...(current.positions||[])],expectedOptionCount:max+1,
      stem:[...current.contextLines,sourceStem].filter(Boolean).join('\n\n'),
      stemImages:[...new Set([...current.contextImages,...current.images])],
      options:current.options,importIssues:[...new Set(current.issues)],...quizSourceAnswer(current.ref),
      source:current.source||fileName,explanationHtml:markdownToCleanHtml(current.expl.join('\n')),selected:'',confidence:'',updatedBy:''};
    if(q.sourceAnswerStatus==='CONFLICT')q.importIssues.push('Đáp án nguồn không xác định rõ; giữ nguyên để đối chiếu.');
    normalizeQuizQuestionExplanation(q,fileName);
    questions.push(q);current=null;option='';phase='stem';
  };
  for(let i=0;i<paragraphs.length;i++){
    const p=paragraphs[i], t=String(p.text||'').trim();
    if(p.kind==='answer'&&current){current.ref=t;current.blocks.push({...sourceBlock(p),role:'answer'});continue;}
    if(p.kind==='source'&&current){current.source=t;current.blocks.push({...sourceBlock(p),role:'source'});continue;}
    if(p.kind==='explanation'&&current){
      current.blocks.push({...sourceBlock(p),role:'explanation'});append(current.expl,p.mdText||t);
      for(const rid of p.rids||[]){let image=null;try{image=await readImage(rid);}catch{}if(image)current.expl.push('![]('+image+')');else current.issues.push('Không đọc được hình trong giải thích.');}
      continue;
    }
    if(p.kind==='context'&&!quizDocxContext(t)){
      if(current&&!t&&p.rids?.length){current.issues.push('Hàng ảnh không có số câu; kiểm tra vị trí nguồn.');current.blocks.push(sourceBlock(p));await addImages(current,p.rids,p.location||{paragraph:i});continue;}
      const wasQuestion=!!current;finish();
      if(!context||wasQuestion){context=makeContext('');if(wasQuestion)context.issues.push('Câu dẫn trong ô gộp không ghi phạm vi; cần đối chiếu.');}
      append(context.lines,t);context.blocks.push(sourceBlock(p));await addImages(context,p.rids,p.location||{paragraph:i});continue;
    }
    if(onProgress && i%80===0)onProgress('Đang đọc văn bản Word và hình ảnh '+i+'/'+paragraphs.length+'…');
    if(/^Đề\s+\d+\s*[.:)/\-]/iu.test(t)){
      finish();section=t;context=null;continue;
    }
    const ctxHeader=quizDocxContext(t);
    if(ctxHeader){
      finish();context=makeContext(t,ctxHeader.range);context.blocks.push(sourceBlock(p));await addImages(context,p.rids,p.location||{paragraph:i});continue;
    }
    const numeric=t.match(/^(?:\[(\d+)\]|(\d+)\s*[.)/\-])\s+([^\d].*)$/u);
    const nextIsOptionA=/^\(?A\s*[.):\-]/i.test(String(paragraphs[i+1]?.text||'').trim());
    const qm=p.number!=null?[t,p.number,t.replace(marker,'$2')]:t.match(marker)||(numeric&&nextIsOptionA?[t,numeric[1]||numeric[2],numeric[3]]:null);
    if(qm){
      finish();const sourceNum=Number(qm[1]);
      const ctx=context&&(!context.range||context.range.includes(sourceNum))?context:null;
      if(context?.range&&!ctx)context=null;
      current={sourceNum,lines:[qm[2].trim()],contextLines:ctx?[...ctx.lines]:[],contextImages:ctx?[...ctx.images]:[],
        images:[],refs:[],blocks:[sourceBlock(p)],contextBlocks:ctx?[...ctx.blocks]:[],contextRefs:ctx?[...ctx.refs]:[],contextPositions:ctx?[...ctx.positions]:[],location:p.location||null,issues:ctx?[...ctx.issues]:[],options:{},ref:'',source:'',expl:[]};
      if(p.ambiguousInlineImage)current.issues.push('Hình cùng đoạn chứa nhiều thành phần; kiểm tra vị trí nguồn.');
      await addImages(current,p.rids,p.location||{paragraph:i});continue;
    }
    if(!current){
      if(context){append(context.lines,t);context.blocks.push(sourceBlock(p));await addImages(context,p.rids,p.location||{paragraph:i});}
      else if(p.rids?.length){context=makeContext('');context.blocks.push(sourceBlock(p));await addImages(context,p.rids,p.location||{paragraph:i});}
      continue;
    }
    current.blocks.push(sourceBlock(p));
    const am=t.match(/^(?:Đáp án(?: tham khảo| đúng)?|Answer)\s*[:\-]\s*(.+)$/iu);
    const sm=t.match(/^(?:Nguồn|Source)\s*[:\-]\s*(.+)$/iu);
    const em=t.match(/^(?:Giải thích|Chú thích|Note)\s*[:\-]\s*(.*)$/iu);
    if(am){current.ref=am[1];phase='meta';continue;}
    if(sm){current.source=sm[1];phase='meta';continue;}
    if(em){append(current.expl,em[1]);phase='expl';}
    else if(phase==='expl')append(current.expl,t);
    else {
      const om=t.match(opt);
      if(om){
        option=om[1].toUpperCase();phase='opt';
        if(Object.hasOwn(current.options,option)){current.issues.push('Trùng nhãn phương án '+option+'.');current.options[option]+='\n'+t;}
        else current.options[option]=om[2].trim();
      }else if(phase==='opt'&&t)current.options[option]+='\n'+t;
      else if(phase==='stem')append(current.lines,t);
    }
    if(phase==='expl'){
      for(const rid of p.rids||[]){let image=null;try{image=await readImage(rid);}catch{}if(image)current.expl.push('![]('+image+')');else current.issues.push('Không đọc được hình trong giải thích.');}
    }else {if(p.ambiguousInlineImage)current.issues.push('Hình cùng đoạn chứa nhiều thành phần; kiểm tra vị trí nguồn.');await addImages(current,p.rids,p.location||{paragraph:i});}
  }
  finish();return questions;
}

// --- Direct 4-Column DOCX Table Parser (Câu hỏi | Đáp án tham khảo | Tên file | Giải thích) ---
// Reads word/document.xml + word/media/* via JSZip so it preserves:
// 1. All 4 columns cleanly without needing an AI key
// 2. Embedded CT/diagram images in BOTH Câu hỏi & Giải thích
// 3. Preserve source answer hints without grading unverified or ambiguous choices
async function parseDocxTableQuiz(file, onProgress, attemptRows=null, worksheetColumns=null) {
  if(file.size>50*1024*1024)throw Error('Tệp Word vượt quá giới hạn 50 MB.');
  await loadScriptOnce('https://cdn.jsdelivr.net/npm/jszip@3.10.1/dist/jszip.min.js', () => typeof window.JSZip !== 'undefined');
  const zip = await window.JSZip.loadAsync(await file.arrayBuffer());
  const docXml = await zip.file('word/document.xml')?.async('string');
  if (!docXml) return null;

  const relsXml = await zip.file('word/_rels/document.xml.rels')?.async('string') || '';
  const parser = new DOMParser();
  const doc = parser.parseFromString(docXml, 'application/xml');
  if(doc.getElementsByTagName('parsererror').length)throw Error('XML Word không hợp lệ.');
  const relsDoc = relsXml ? parser.parseFromString(relsXml, 'application/xml') : null;

  // Map rId -> media path inside zip
  const ridToTarget = {};
  if (relsDoc) {
    for (const rel of relsDoc.getElementsByTagName('Relationship')) {
      const id = rel.getAttribute('Id');
      const target = rel.getAttribute('Target') || '';
      if (id && target && rel.getAttribute('TargetMode') !== 'External') ridToTarget[id] = target.startsWith('/') ? target.slice(1) : ('word/' + target.replace(/^\.\//, ''));
    }
  }

  const W_NS = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
  const A_NS = 'http://schemas.openxmlformats.org/drawingml/2006/main';
  const R_NS = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';

  const imgCache = new Map();
  async function readDocxImage(rid) {
    if (!rid || !ridToTarget[rid]) return null;
    const mediaPath=ridToTarget[rid];
    if (imgCache.has(mediaPath)) return imgCache.get(mediaPath);
    const entry = zip.file(mediaPath);
    if (!entry) return null;
    const ext = ridToTarget[rid].split('.').pop().toLowerCase();
    const mime = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', bmp: 'image/bmp' }[ext];
    if (!mime) return null;
    const b64 = await entry.async('base64');
    const dataUrl = 'data:' + mime + ';base64,' + b64;
    imgCache.set(mediaPath, dataUrl);
    return dataUrl;
  }

  function directChildren(el, localName) {
    return [...el.childNodes].filter(n => n.nodeType === 1 && n.localName === localName);
  }

  function cellParagraphs(cell) {
    if (!cell) return [];
    const direct = directChildren(cell, 'p');
    const all = [...cell.getElementsByTagNameNS(W_NS, 'p')];
    return all.length >= direct.length ? all : direct;
  }

  function paraInfo(p) {
    let text = '';
    let mdText = '';
    let hasHighlight = false;
    const rids = [];
    const runs = [];
    const pPr = directChildren(p, 'pPr')[0];
    const isList = Boolean(pPr && pPr.getElementsByTagNameNS(W_NS, 'numPr').length);

    for (const r of p.getElementsByTagNameNS(W_NS, 'r')) {
      const rPr = directChildren(r, 'rPr')[0];
      let isBold = false;
      let isItalic = false;
      if (rPr) {
        const hi = rPr.getElementsByTagNameNS(W_NS, 'highlight')[0];
        if (hi && hi.getAttributeNS(W_NS, 'val') !== 'none') hasHighlight = true;
        const bEl = rPr.getElementsByTagNameNS(W_NS, 'b')[0];
        if (bEl && bEl.getAttributeNS(W_NS, 'val') !== '0' && bEl.getAttributeNS(W_NS, 'val') !== 'false') isBold = true;
        const iEl = rPr.getElementsByTagNameNS(W_NS, 'i')[0];
        if (iEl && iEl.getAttributeNS(W_NS, 'val') !== '0' && iEl.getAttributeNS(W_NS, 'val') !== 'false') isItalic = true;
      }
      let rText = '';
      for (const ch of r.childNodes) {
        if (ch.nodeType !== 1) continue;
        if (ch.localName === 't') rText += ch.textContent || '';
        else if (ch.localName === 'br' || ch.localName === 'cr') rText += '\n';
        else if (ch.localName === 'tab') rText += ' ';
      }
      const getVal=tag=>rPr?.getElementsByTagNameNS(W_NS,tag)[0]?.getAttributeNS(W_NS,'val')||'';
      const vertical=getVal('vertAlign');
      const format={bold:isBold,italic:isItalic,underline:getVal('u'),highlight:getVal('highlight'),color:getVal('color'),verticalAlign:vertical};
      if(rText)runs.push({text:rText,format});
      // The existing exam UI renders plain text: preserve medically significant indexes as Unicode.
      const normal='0123456789+-=()', subscript='₀₁₂₃₄₅₆₇₈₉₊₋₌₍₎', superscript='⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻⁼⁽⁾';
      if(vertical==='subscript'||vertical==='superscript'){
        const map=vertical==='subscript'?subscript:superscript;
        rText=[...rText].map(c=>normal.includes(c)?map[normal.indexOf(c)]:c).join('');
      }
      text += rText;
      if (rText) {
        if (isBold && rText.trim()) mdText += '**' + rText.trim() + '**' + (/\s$/.test(rText) ? ' ' : '');
        else if (isItalic && rText.trim()) mdText += '*' + rText.trim() + '*' + (/\s$/.test(rText) ? ' ' : '');
        else mdText += rText;
      }
    }
    for (const blip of p.getElementsByTagNameNS(A_NS, 'blip')) {
      const rid = blip.getAttributeNS(R_NS, 'embed');
      rids.push(rid || blip.getAttributeNS(R_NS, 'link') || null);
    }
    for (const imageData of p.getElementsByTagNameNS('urn:schemas-microsoft-com:vml', 'imagedata')) {
      rids.push(imageData.getAttributeNS(R_NS, 'id') || null);
    }
    const hasDrawing = p.getElementsByTagNameNS(W_NS, 'drawing').length || p.getElementsByTagNameNS(W_NS, 'pict').length || p.getElementsByTagNameNS(W_NS, 'object').length;
    if (hasDrawing && !rids.length) rids.push(null);
    return {
      text: text.normalize('NFC'),
      mdText: (isList && mdText.trim() ? '- ' + mdText.trim() : mdText).normalize('NFC'),
      hasHighlight,
      runs,
      rids
    };
  }

  // Extract document title & date from top paragraphs before table
  const body = doc.getElementsByTagNameNS(W_NS, 'body')[0];
  let detectedTitle = '';
  let detectedDate = '';
  if (body) {
    for (const ch of directChildren(body, 'p').slice(0, 6)) {
      const t = paraInfo(ch).text.trim();
      if (!t || /^cỏ ba lá/i.test(t) || /^chủ đề/i.test(t)) continue;
      if (!detectedTitle) detectedTitle = t;
      const dm = t.match(/(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})/);
      if (dm && !detectedDate) {
        detectedDate = dm[3] + '-' + pad(Number(dm[2])) + '-' + pad(Number(dm[1]));
      }
    }
  }

  // Numbered answer tables: source STT is authoritative; merged rows are context, never questions.
  // Feed source-ordered paragraph records to the same case/option engine used for plain Word.
  const headerMap = row => {
    const headings=directChildren(row,'tc').map(c=>cellParagraphs(c).map(p=>paraInfo(p).text).join(' ').trim().toLowerCase());
    const find=re=>headings.findIndex(h=>re.test(h));
    return {number:find(/^(?:stt|số câu|câu|no\.?|#)$/iu),q:find(/câu hỏi|nội dung|question/iu),ref:find(/đáp án|answer|^key$/iu),src:find(/tên file|nguồn|source/iu),expl:find(/giải thích|chú thích|ghi chú|explanation/iu)};
  };
  const bodyNodes=body?[...body.childNodes].filter(n=>n.nodeType===1):[];
  const numberedTables=bodyNodes.filter(n=>n.localName==='tbl'&&directChildren(n,'tr').length).filter(n=>{
    const m=headerMap(directChildren(n,'tr')[0]);return m.number>=0&&m.q>=0;
  });
  if(numberedTables.length){
    const records=[];
    let tableIndex=0;
    for(let k=0;k<bodyNodes.length;k++){
      const node=bodyNodes[k];
      if(node.localName==='p'){records.push({...paraInfo(node),location:{paragraph:k}});continue;}
      if(node.localName!=='tbl')continue;
      tableIndex++;
      const rows=directChildren(node,'tr');if(!rows.length)continue;
      const map=headerMap(rows[0]);
      if(map.q<0){ // A non-question table remains structured context rather than being silently dropped.
        for(let ri=0;ri<rows.length;ri++){
          const infos=directChildren(rows[ri],'tc').flatMap(c=>cellParagraphs(c).map(paraInfo));
          for(const info of infos)records.push({...info,kind:'context',location:{table:tableIndex,row:ri}});
        }
        continue;
      }
      for(let ri=1;ri<rows.length;ri++){
        const cells=directChildren(rows[ri],'tc');
        const get=i=>i<0?[]:cellParagraphs(cells[i]).map((p,pi)=>({...paraInfo(p),location:{table:tableIndex,row:ri,cell:i,paragraph:pi}}));
        const numberText=get(map.number).map(p=>p.text).join(' ').trim();
        const qInfos=get(map.q), loc={table:tableIndex,row:ri};
        const n=/^\d+$/.test(numberText)?Number(numberText):quizExtractSourceNumber(qInfos[0]?.text);
        if(n==null){
          // Headers/merged context cells may span all physical columns.
          const infos=cells.flatMap((c,ci)=>cellParagraphs(c).map((p,pi)=>({...paraInfo(p),location:{table:tableIndex,row:ri,cell:ci,paragraph:pi}})));
          if(cells.length>1&&qInfos.some(p=>p.text.trim()||p.rids.length)){
            for(const info of qInfos)records.push(info);
            const answer=get(map.ref).map(p=>p.text).join(' ').trim();if(answer)records.push({kind:'answer',text:answer});
            for(const info of get(map.expl))records.push({...info,kind:'explanation'});
          }else if(infos.some(p=>p.text.trim()||p.rids.length))for(const info of infos)records.push({...info,kind:'context'});
          continue;
        }
        if(!qInfos.length)qInfos.push({text:'',rids:[]});
        records.push({...qInfos[0],number:n,location:qInfos[0].location||loc});
        for(const info of qInfos.slice(1))records.push(info);
        records.push({kind:'answer',text:get(map.ref).map(p=>p.text).join(' '),rids:[]});
        const source=get(map.src).map(p=>p.text).join(' ').trim();if(source)records.push({kind:'source',text:source,rids:[]});
        for(const info of get(map.expl))records.push({...info,kind:'explanation'});
      }
    }
    const questions=await parseDocxParagraphQuiz(records,readDocxImage,file.name.normalize('NFC'),onProgress);
    return questions.length?{questions,detectedTitle,detectedDate}:null;
  }

  // Find every quiz table in document order; do not treat nested layout tables as quiz tables.
  const tables = body ? directChildren(body, 'tbl') : [];
  const quizRows = [];
  for (const tbl of tables) {
    const rows = directChildren(tbl, 'tr');
    if (rows.length < 2) continue;
    const hdrCells = directChildren(rows[0], 'tc').map(tc =>
      directChildren(tc, 'p').map(p => paraInfo(p).text).join(' ').trim().toLowerCase()
    );
    const worksheet=attemptRows&&worksheetColumns?.(hdrCells);
    const hasQ = worksheet?.question ?? hdrCells.findIndex(h => h.includes('câu hỏi') || h.includes('nội dung'));
    const hasRef = hdrCells.findIndex(h => h.includes('đáp án'));
    const hasSrc = hdrCells.findIndex(h => h.includes('tên file') || h.includes('nguồn'));
    const hasExpl = hdrCells.findIndex(h => h.includes('giải thích') || h.includes('chú thích'));
    if (hasQ >= 0 && (worksheet || hasRef >= 0 || hasSrc >= 0 || hasExpl >= 0)) {
      const colMap = { q: hasQ, ref: hasRef, src: hasSrc, expl: hasExpl };
      // Ignore duplicate header rows, not data rows.
      for (const row of rows.slice(1)) {
        const texts = directChildren(row, 'tc').map(tc => directChildren(tc, 'p').map(p => paraInfo(p).text).join(' ').trim().toLowerCase());
        if (texts.length === hdrCells.length && texts.every((text, i) => text === hdrCells[i])) continue;
        quizRows.push({ row, colMap, table:tables.indexOf(tbl)+1, sourceRow:rows.indexOf(row), headers:hdrCells });
      }
    }
  }
  if (!quizRows.length) {
    const questions = await parseDocxParagraphQuiz(body ? directChildren(body,'p').map((p,i)=>({...paraInfo(p),location:{paragraph:i}})) : [], readDocxImage, file.name.normalize('NFC'), onProgress);
    return questions.length ? {questions, detectedTitle, detectedDate} : null;
  }
  const questions = [];

  for (let i = 0; i < quizRows.length; i++) {
    if (onProgress && i % 8 === 0) onProgress('Đang đọc câu ' + (i + 1) + '/' + quizRows.length + ' (kèm hình ảnh & đáp án)…');
    const { row, colMap } = quizRows[i];
    const cells = directChildren(row, 'tc');
    const importIssues = [];
    if (!cells.length) continue;

    const qCell = cells[colMap.q];
    const refCell = cells[colMap.ref];
    const srcCell = cells[colMap.src];
    const explCell = cells[colMap.expl];
    // 1. Parse Question Cell (stem, options A-D, highlighted options, embedded images)
    const qLines = [];
    const stemImages = [];
    for (const p of cellParagraphs(qCell)) {
      const info = paraInfo(p);
      for (const rid of info.rids) {
        let durl = null;
        try { durl = await readDocxImage(rid); } catch {}
        if (durl) stemImages.push(durl);
        else importIssues.push('Không đọc được hình minh họa trong nội dung câu hỏi; kiểm tra file gốc.');
      }
      for (const subLine of info.text.split('\n')) {
        const trimmed = subLine.trim();
        if (trimmed) qLines.push({ text: trimmed, hi: info.hasHighlight });
      }
    }
    // Even a malformed numbered row is kept for review rather than silently dropped.
    if (!qLines.length && !stemImages.length && !importIssues.length &&
        !cells.some(c => cellParagraphs(c).some(p => paraInfo(p).text.trim() || paraInfo(p).rids.length))) continue;

    const stemParts = [];
    const options = {};
    const extraAfterOpts = [];
    const highlightedOpts = [];
    let currentOpt = '';

    for (const ln of qLines) {
      const m = ln.text.match(/^\(?([A-F])\s*[.):\-]\s*(.*)$/i);
      if (m) {
        currentOpt = m[1].toUpperCase();
        if (options[currentOpt]) {
          importIssues.push('Trùng nhãn phương án ' + currentOpt + '; kiểm tra cấu trúc câu hỏi.');
          options[currentOpt] += '\n' + ln.text;
        } else options[currentOpt] = (m[2] || '').trim();
        if (ln.hi) highlightedOpts.push(currentOpt);
      } else if (!currentOpt) {
        stemParts.push(ln.text);
      } else {
        // Lines after D (e.g. "[CÂU THIẾU DỮ KIỆN]", "TH1: ...", clinical notes)
        if (/^(\[|TH\d|Câu này|Diagnosis|On MRI)/i.test(ln.text) || currentOpt === 'D') {
          extraAfterOpts.push(ln.text);
        } else {
          options[currentOpt] = (options[currentOpt] + ' ' + ln.text).trim();
          if (ln.hi && !highlightedOpts.includes(currentOpt)) highlightedOpts.push(currentOpt);
        }
      }
    }

    const sourceNum = quizExtractSourceNumber(stemParts[0]);
    let stem = stemParts.join('\n').replace(/^Câu\s*\d+\s*[\.:)\-]?\s*/i, '').trim();
    if (!stem && qLines.length) stem = qLines[0].text;
    if (extraAfterOpts.length) {
      stem += '\n' + extraAfterOpts.join('\n');
    }

    if(attemptRows){
      attemptRows.push({stem,afterOptions:extraAfterOpts.join('\n'),options,sourceNum,table:quizRows[i].table,sourceRow:quizRows[i].sourceRow,
        headers:quizRows[i].headers,issues:importIssues,
        cells:cells.map(c=>cellParagraphs(c).map(paraInfo)),
        unsupported:['ins','del','moveFrom','moveTo','commentReference','drawing','pict','object'].some(k=>row.getElementsByTagNameNS(W_NS,k).length)});
      continue;
    }
    // 2. Reference Answer (Col 2, or fallback to highlighted options in Col 1)
    const refRaw = refCell
      ? cellParagraphs(refCell).map(p => paraInfo(p).text.trim()).filter(Boolean).join(' ').trim()
      : '';
    const answer = quizSourceAnswer(refRaw);
    if(!refRaw && highlightedOpts.length){answer.sourceAnswerRaw=[...new Set(highlightedOpts)].join('/')+' (tô màu trong đề)';answer.sourceAnswerStatus='UNVERIFIED';}
    if(answer.sourceAnswerStatus==='CONFLICT')importIssues.push('Đáp án nguồn không xác định rõ; giữ nguyên để đối chiếu.');

    // 3. Source (Col 3: Tên file)
    const source = srcCell
      ? cellParagraphs(srcCell).map(p => paraInfo(p).text.trim()).filter(Boolean).join(' · ').trim()
      : (file.name.normalize('NFC'));

    // 4. Explanation (Col 4: Giải thích — preserving paragraphs, bold/bullets & embedded images!)
    const explParts = [];
    if (explCell) {
      for (const p of cellParagraphs(explCell)) {
        const info = paraInfo(p);
        const mdLine = info.mdText.trim();
        if (mdLine) {
          const rendered = markdownToCleanHtml(mdLine);
          if (rendered) explParts.push(rendered);
        }
        for (const rid of info.rids) {
          let durl = null;
          try { durl = await readDocxImage(rid); } catch {}
          if (durl) explParts.push('<p><img src="' + durl + '"></p>');
          else importIssues.push('Không đọc được hình minh họa trong giải thích; kiểm tra file gốc.');
        }
      }
    }

    const num = questions.length + 1;
    const qObj = {
      id: 'q-' + num + '-' + Math.random().toString(36).slice(2, 6),
      num,
      sourceNum,
      expectedOptionCount:Math.max(4,...Object.keys(options).map(k=>k.charCodeAt(0)-64)),
      importIssues: [...new Set(importIssues)],
      stem,
      stemImages,
      options,
      ...answer,
      source: source || file.name.normalize('NFC'),
      selected: '',
      confidence: '',
      explanationHtml: explParts.join(''),
      updatedBy: ''
    };
    normalizeQuizQuestionExplanation(qObj, file.name.normalize('NFC'));
    questions.push(qObj);
  }

  return questions.length ? { questions, detectedTitle, detectedDate } : null;
}

// --- Browser-Native MarkItDown Converter (.docx / .pdf / .md / .txt -> clean Markdown) ---
function pdfItemsToMarkdownLines(items) {
  const rows = [];
  for (const it of (items || [])) {
    const str = String(it.str || '');
    if (!str.trim()) continue;
    const x = Number(it.transform?.[4] || 0);
    const y = Number(it.transform?.[5] || 0);
    const h = Math.abs(Number(it.height || it.transform?.[0] || 10));
    let row = rows.find(r => Math.abs(r.y - y) <= 3.2);
    if (!row) {
      row = { y, maxH: h, cells: [] };
      rows.push(row);
    }
    row.maxH = Math.max(row.maxH, h);
    row.cells.push({ x, str });
  }
  rows.sort((a, b) => b.y - a.y);
  const out = [];
  let prevY = null;
  for (const r of rows) {
    r.cells.sort((a, b) => a.x - b.x);
    let line = '';
    for (let i = 0; i < r.cells.length; i++) {
      const cur = r.cells[i];
      if (i > 0 && !/\s$/.test(line) && !/^\s/.test(cur.str)) line += ' ';
      line += cur.str;
    }
    line = line.replace(/\s{2,}/g, ' ').trim();
    if (!line) continue;
    if (prevY !== null && (prevY - r.y) > r.maxH * 1.75) out.push('');
    out.push(line);
    prevY = r.y;
  }
  return out.join('\n');
}

async function convertDocxToMarkdown(file) {
  if (typeof window !== 'undefined' && window.MarkItDownDocx) {
    try {
      const md = await window.MarkItDownDocx.convertDocxToMarkdown(file, { includeImages: false });
      if (md && md.trim()) return md;
    } catch (err) {
      console.warn('MarkItDownDocx fallback:', err);
    }
  }
  await loadScriptOnce('https://cdn.jsdelivr.net/npm/jszip@3.10.1/dist/jszip.min.js', () => typeof window.JSZip !== 'undefined');
  const zip = await window.JSZip.loadAsync(await file.arrayBuffer());
  const docXml = await zip.file('word/document.xml')?.async('string');
  if (!docXml) {
    await loadScriptOnce('https://cdn.jsdelivr.net/npm/mammoth@1.8.0/mammoth.browser.min.js', () => typeof window.mammoth !== 'undefined');
    const res = await window.mammoth.extractRawText({ arrayBuffer: await file.arrayBuffer() });
    return (res.value || '').normalize('NFC');
  }
  const parser = new DOMParser();
  const doc = parser.parseFromString(docXml, 'application/xml');
  const W_NS = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
  const direct = (el, name) => [...el.childNodes].filter(n => n.nodeType === 1 && n.localName === name);

  const pToMd = p => {
    const pPr = direct(p, 'pPr')[0];
    const pStyle = pPr ? (pPr.getElementsByTagNameNS(W_NS, 'pStyle')[0]?.getAttributeNS(W_NS, 'val') || '') : '';
    const isList = Boolean(pPr && pPr.getElementsByTagNameNS(W_NS, 'numPr').length);
    let txt = '';
    for (const r of p.getElementsByTagNameNS(W_NS, 'r')) {
      const rPr = direct(r, 'rPr')[0];
      const b = rPr && rPr.getElementsByTagNameNS(W_NS, 'b')[0];
      const isBold = Boolean(b && b.getAttributeNS(W_NS, 'val') !== '0' && b.getAttributeNS(W_NS, 'val') !== 'false');
      let rt = '';
      for (const ch of r.childNodes) {
        if (ch.nodeType !== 1) continue;
        if (ch.localName === 't') rt += ch.textContent || '';
        else if (ch.localName === 'br' || ch.localName === 'cr') rt += '\n';
        else if (ch.localName === 'tab') rt += ' ';
      }
      if (rt) txt += (isBold && rt.trim() ? '**' + rt.trim() + '**' + (/\s$/.test(rt) ? ' ' : '') : rt);
    }
    txt = txt.trim();
    if (!txt) return '';
    if (/^Heading1|^Title/i.test(pStyle)) return '# ' + txt.replace(/\*\*/g, '');
    if (/^Heading[2-4]/i.test(pStyle)) return '## ' + txt.replace(/\*\*/g, '');
    if (isList) return '- ' + txt;
    return txt;
  };

  const body = doc.getElementsByTagNameNS(W_NS, 'body')[0];
  if (!body) return '';
  const blocks = [];
  for (const ch of body.childNodes) {
    if (ch.nodeType !== 1) continue;
    if (ch.localName === 'p') {
      const line = pToMd(ch);
      if (line) blocks.push(line);
    } else if (ch.localName === 'tbl') {
      const rows = direct(ch, 'tr');
      rows.forEach((tr, rIdx) => {
        const cells = direct(tr, 'tc').map(tc =>
          [...tc.getElementsByTagNameNS(W_NS, 'p')].map(pToMd).filter(Boolean).join('<br>').replace(/\|/g, '\\|')
        );
        if (!cells.length) return;
        blocks.push('| ' + cells.join(' | ') + ' |');
        if (rIdx === 0) blocks.push('| ' + cells.map(() => '---').join(' | ') + ' |');
      });
      blocks.push('');
    }
  }
  return blocks.join('\n').normalize('NFC');
}

async function convertFileToMarkdown(file) {
  const ext = (file.name.split('.').pop() || '').toLowerCase();
  if (ext === 'md' || ext === 'txt') {
    return (await file.text()).replace(/\r\n?/g, '\n').normalize('NFC');
  }
  if (ext === 'docx') {
    return await convertDocxToMarkdown(file);
  }
  if (ext === 'pdf') {
    await loadScriptOnce('https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.min.js', () => typeof window.pdfjsLib !== 'undefined');
    window.pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.worker.min.js';
    const buf = await file.arrayBuffer();
    const pdf = await window.pdfjsLib.getDocument({ data: buf }).promise;
    const pages = [];
    const maxPages = pdf.numPages;
    for (let i = 1; i <= maxPages; i++) {
      const p = await pdf.getPage(i);
      const tc = await p.getTextContent();
      const pageMd = pdfItemsToMarkdownLines(tc.items);
      if (!pageMd) throw new Error('Trang PDF ' + i + ' không có văn bản trích xuất được; cần OCR hoặc DOCX gốc để không bỏ sót nội dung.');
      pages.push(pageMd);
    }
    return pages.join('\n\n').normalize('NFC');
  }
  throw new Error('Chỉ hỗ trợ file Word (.docx), PDF (.pdf), Markdown (.md) hoặc văn bản (.txt).');
}

async function extractTextFromQuizFile(file) {
  return await convertFileToMarkdown(file);
}

// --- Markdown Table + Structured Quiz Parser (State-Machine, never splits inside explanations!) ---
function parseMarkdownTableQuiz(mdText, fileName) {
  const lines = String(mdText || '').replace(/\r\n?/g, '\n').split('\n');
  const groups = [];
  let current = [];
  for (const ln of [...lines, '']) {
    const t = ln.trim();
    if (t.startsWith('|') && t.endsWith('|')) current.push(t);
    else if (current.length) { groups.push(current); current = []; }
  }
  const splitCells = row => row.slice(1, -1).split(/(?<!\\)\|/).map(c => c.replace(/\\\|/g, '|').trim());
  const mappedRows = [];
  for (const tableRows of groups) {
    if (tableRows.length < 3) continue;
    const hdr = splitCells(tableRows[0]).map(h => h.replace(/\*\*/g, '').toLowerCase());
    const hasQ = hdr.findIndex(h => h.includes('câu hỏi') || h.includes('nội dung') || h.includes('question'));
    if (hasQ < 0) continue;
    const hasRef = hdr.findIndex(h => h.includes('đáp án') || h.includes('answer'));
    const hasSrc = hdr.findIndex(h => h.includes('tên file') || h.includes('nguồn') || h.includes('source'));
    const hasExpl = hdr.findIndex(h => h.includes('giải thích') || h.includes('chú thích') || h.includes('explanation'));
    for (const row of tableRows.slice(1)) {
      const cells = splitCells(row);
      if (cells.every(c => /^:?-{2,}:?$/.test(c))) continue;
      mappedRows.push({ cells, hasQ, hasRef, hasSrc, hasExpl });
    }
  }
  const questions = [];
  for (const { cells, hasQ, hasRef, hasSrc, hasExpl } of mappedRows) {
    const qRaw = (cells[hasQ] || '').replace(/<br\s*\/?>/gi, '\n').trim();
    if (!qRaw && cells.every(c => !c.trim())) continue;
    const qLines = qRaw.split('\n').map(x => x.trim()).filter(Boolean);
    const stemParts = [];
    const options = { A: '', B: '', C: '', D: '' };
    const importIssues = quizTextImportIssues(fileName);
    let curOpt = '';
    for (const ql of qLines) {
      const cleanLine = ql.replace(/^[-*]\s+/, '');
      const m = cleanLine.match(/^(?:\*\*)?([A-D])(?:\*\*)?\s*[\.\)]\s*(?:\*\*)?(.*)$/);
      if (m) {
        curOpt = m[1].toUpperCase();
        if (options[curOpt]) {
          importIssues.push('Trùng nhãn phương án ' + curOpt + '; kiểm tra cấu trúc câu hỏi.');
          options[curOpt] += '\n' + cleanLine;
        } else options[curOpt] = m[2].replace(/\*\*/g, '').trim();
      } else if (!curOpt) {
        stemParts.push(cleanLine.replace(/\*\*/g, ''));
      } else {
        options[curOpt] = (options[curOpt] + ' ' + cleanLine.replace(/\*\*/g, '')).trim();
      }
    }
    const sourceNum = quizExtractSourceNumber(stemParts[0] || qLines[0]);
    const stem = stemParts.join('\n').replace(/^(?:#+\s*)?(?:Câu|Question)\s*\d+\s*[\.:)\-]?\s*/i, '').trim();
    const refAnswer = hasRef >= 0 ? (cells[hasRef] || '').replace(/<br\s*\/?>/gi, ' ').replace(/\*\*/g, '').trim() : '';
    const source = hasSrc >= 0 ? (cells[hasSrc] || '').replace(/<br\s*\/?>/gi, ' · ').replace(/\*\*/g, '').trim() : '';
    const explMd = hasExpl >= 0 ? (cells[hasExpl] || '').replace(/<br\s*\/?>/gi, '\n').trim() : '';

    const num = questions.length + 1;
    const qObj = {
      id: 'q-' + num + '-' + Math.random().toString(36).slice(2, 6),
      num,
      sourceNum,
      importIssues,
      stem: stem || qLines[0] || '',
      stemImages: [],
      options,
      refAnswer,
      source: source || fileName || 'Markdown',
      selected: '',
      confidence: '',
      explanationHtml: markdownToCleanHtml(explMd),
      updatedBy: ''
    };
    normalizeQuizQuestionExplanation(qObj, fileName || '');
    questions.push(qObj);
  }
  return questions;
}

// --- Smart Vietnamese MCQ State-Machine Parser (Markdown + Plain Text) ---
function parseQuestionsLocally(rawText, fileName) {
  const cleanText = String(rawText || '').replace(/\r\n?/g, '\n').replace(/\t/g, ' ').normalize('NFC').trim();
  if (!cleanText) return [];

  // First try Markdown 4-column table if present
  const tblQs = parseMarkdownTableQuiz(cleanText, fileName);
  if (tblQs.length) return tblQs;

  // Recognize complete inline A–D sets without letting an incomplete stem bypass review.
  const lines = cleanText.split('\n').flatMap(line => {
    const markers = [...line.matchAll(/(?:^|\s)([A-D])\s*[.)]\s+/g)];
    if (markers.map(m => m[1]).join('') !== 'ABCD') return [line];
    const parts = [line.slice(0, markers[0].index).trim()];
    for (let i = 0; i < markers.length; i++) {
      parts.push(line.slice(markers[i].index, markers[i+1]?.index ?? line.length).trim());
    }
    return parts.filter(Boolean);
  });
  const qStartRe = /^(?:#{1,4}\s*)?(?:\*\*)?(?:(?:Câu|Question)\s*\d+\s*[\.:)\-]?|\d{1,3}\s*[\.\)])\s*(.+)$/i;
  const optStartRe = /^(?:[-*]\s+)?(?:\*\*)?([A-D])(?:\*\*)?\s*[\.\)]\s*(.+)$/i;
  const ansLineRe = /^(?:[-*•>]\s*)?(?:\*\*)?(?:Đáp\s*án(?:\s*tham\s*khảo|\s*đúng)?|Answer|Chọn)(?:\*\*)?\s*[:\-]\s*(.+)$/i;
  const srcLineRe = /^(?:[-*•>]\s*)?(?:\*\*)?(?:Nguồn|Tài\s*liệu(?:\s*tham\s*khảo)?|Source|Tham\s*khảo)(?:\*\*)?\s*[:\-]\s*(.+)$/i;
  const explLineRe = /^(?:#{1,4}\s*|[-*•>]\s*)?(?:\*\*)?(?:Giải\s*thích|Chú\s*thích|Biện\s*luận|Lý\s*giải|Chú\s*giải|Note)(?:\*\*)?\s*[:\-]?\s*(.*)$/i;

  const questions = [];
  let cur = null;
  let section = 'stem'; // 'stem' | 'opt' | 'expl'
  let curOpt = '';

  const flushQuestion = () => {
    if (!cur) return;
    const optCount = ['A', 'B', 'C', 'D'].filter(L => cur.options[L].trim()).length;
    if (cur.explicit || (cur.stem.trim() && optCount >= 2)) {
      const num = questions.length + 1;
      const qObj = {
        id: 'q-' + num + '-' + Math.random().toString(36).slice(2, 6),
        num,
        sourceNum: cur.sourceNum,
        importIssues: [...quizTextImportIssues(fileName), ...cur.importIssues],
        stem: cur.stem.replace(/\n{2,}/g, '\n').trim(),
        stemImages: [],
        options: {
          A: cur.options.A.trim(),
          B: cur.options.B.trim(),
          C: cur.options.C.trim(),
          D: cur.options.D.trim()
        },
        refAnswer: cur.refAnswer.trim(),
        source: cur.source.trim() || fileName || 'File tải lên',
        selected: '',
        confidence: '',
        explanationHtml: markdownToCleanHtml(cur.explLines.join('\n')),
        updatedBy: ''
      };
      normalizeQuizQuestionExplanation(qObj, fileName || '');
      questions.push(qObj);
    }
    cur = null;
  };

  for (let i = 0; i < lines.length; i++) {
    const rawLine = lines[i];
    const line = rawLine.trim();
    if (!line) {
      if (cur && section === 'expl') cur.explLines.push('');
      continue;
    }

    const qm = line.match(qStartRe);
    // Only treat "1. ..." as a new question if NOT inside an explanation OR if it explicitly says "Câu N" / "## Câu N"
    const isExplicitQ = /^(?:#{1,4}\s*)?(?:\*\*)?(?:Câu|Question)\s*\d+/i.test(line);
    if (qm && (isExplicitQ || !cur || section !== 'expl')) {
      flushQuestion();
      cur = {
        sourceNum: quizExtractSourceNumber(line),
        importIssues: [],
        explicit: isExplicitQ,
        stem: qm[1].replace(/\*\*/g, '').trim(),
        options: { A: '', B: '', C: '', D: '' },
        refAnswer: '',
        source: '',
        explLines: []
      };
      section = 'stem';
      curOpt = '';
      continue;
    }

    if (!cur) continue;

    const am = line.match(ansLineRe);
    if (am) {
      const letters = am[1].toUpperCase().match(/[A-D]/g);
      cur.refAnswer = letters ? [...new Set(letters)].join('/') : am[1].replace(/\*\*/g, '').trim();
      section = 'meta';
      continue;
    }

    const sm = line.match(srcLineRe);
    if (sm) {
      cur.source = sm[1].replace(/\*\*/g, '').trim();
      section = 'meta';
      continue;
    }

    const em = line.match(explLineRe);
    if (em && !/^[A-D]\s*[\.\)]/.test(line)) {
      section = 'expl';
      const firstExpl = em[1].replace(/^\*\*\s*/, '').trim();
      if (firstExpl) cur.explLines.push(firstExpl);
      continue;
    }

    if (section !== 'expl') {
      const om = line.match(optStartRe);
      if (om) {
        curOpt = om[1].toUpperCase();
        if (cur.options[curOpt]) {
          cur.importIssues.push('Trùng nhãn phương án ' + curOpt + '; kiểm tra cấu trúc câu hỏi.');
          cur.options[curOpt] += '\n' + line;
        } else cur.options[curOpt] = om[2].replace(/\*\*/g, '').trim();
        section = 'opt';
        continue;
      }
    }

    if (section === 'stem') {
      cur.stem += (cur.stem ? '\n' : '') + line.replace(/\*\*/g, '');
    } else if (section === 'opt' && curOpt) {
      cur.options[curOpt] += ' ' + line.replace(/\*\*/g, '');
    } else if (section === 'expl') {
      cur.explLines.push(rawLine.replace(/\s+$/, ''));
    }
  }
  flushQuestion();

  // Fallback for single-line inline options (A. ... B. ... C. ... D. ...)
  if (!questions.length) {
    const blocks = cleanText.split(/(?=(?:^|\n)\s*(?:Câu\s*\d+\s*[\.:)\-]|Question\s*\d+\s*[\.:)\-]))/gi)
      .map(b => b.trim())
      .filter(b => b.length > 15);
    for (const blk of blocks) {
      const optMatch = blk.match(/(?:^|\n|\s)A\s*[\.\)]\s+/);
      const optB = blk.match(/(?:^|\n|\s)B\s*[\.\)]\s+/);
      if (!optMatch || !optB) continue;
      const stemRaw = blk.slice(0, optMatch.index).replace(/^(?:Câu|Question)\s*\d+\s*[\.:)\-]?\s*/i, '').trim();
      const rest = blk.slice(optMatch.index).trim();
      const getOpt = (letter, nextLetters) => {
        const nextPattern = nextLetters.length
          ? '(?=(?:\\n|\\s+)(?:' + nextLetters.map(l => l + '\\s*[\\.\\)]\\s+').join('|') + '|Đáp\\s*án|Answer|Nguồn|Source|Giải\\s*thích|Chú\\s*thích|$))'
          : '(?=(?:\\n|\\s+)(?:Đáp\\s*án|Answer|Nguồn|Source|Giải\\s*thích|Chú\\s*thích|$))';
        const re = new RegExp('(?:^|\\n|\\s)' + letter + '\\s*[\\.\\)]\\s+([\\s\\S]*?)' + nextPattern, 'i');
        const m = rest.match(re);
        return m ? m[1].replace(/\s+/g, ' ').trim() : '';
      };
      const optA = getOpt('A', ['B', 'C', 'D']);
      const optBText = getOpt('B', ['C', 'D']);
      const optC = getOpt('C', ['D']);
      const optD = getOpt('D', []);
      if (!stemRaw || (!optA && !optBText)) continue;
      const ansM = rest.match(/(?:Đáp\s*án(?:\s*tham\s*khảo|\s*đúng)?|Answer|Chọn)\s*[:\-]?\s*([A-D](?:\s*[,;/+&]\s*[A-D])*)\b/i);
      const srcM = rest.match(/(?:Nguồn|Tài\s*liệu|Source|Tham\s*khảo)\s*[:\-]\s*([^\n]+)/i);
      const explM = rest.match(/(?:Giải\s*thích|Chú\s*thích|Biện\s*luận|Lý\s*giải)\s*[:\-]\s*([\s\S]+)/i);
      const num = questions.length + 1;
      const qObj = {
        id: 'q-' + num + '-' + Math.random().toString(36).slice(2, 6),
        num,
        sourceNum: quizExtractSourceNumber(blk),
        importIssues: quizTextImportIssues(fileName),
        stem: stemRaw.replace(/\s+/g, ' '),
        stemImages: [],
        options: { A: optA, B: optBText, C: optC, D: optD },
        refAnswer: ansM ? ansM[1].toUpperCase() : '',
        source: srcM ? srcM[1].trim() : (fileName || 'File tải lên'),
        selected: '',
        confidence: '',
        explanationHtml: explM ? markdownToCleanHtml(explM[1].trim()) : '',
        updatedBy: ''
      };
      normalizeQuizQuestionExplanation(qObj, fileName || '');
      questions.push(qObj);
    }
  }
  return questions;
}

// --- Gemini AI MCQ Extraction ---
async function parseQuestionsWithAI(rawText, fileName, subjectName, onProgress) {
  const key = getGeminiKey();
  if (!key) return parseQuestionsLocally(rawText, fileName);

  const chunkSize = 14000;
  const chunks = [];
  for (let i = 0; i < rawText.length; i += chunkSize) {
    chunks.push(rawText.slice(i, i + chunkSize));
  }
  const maxChunks = chunks.length;
  const allParsed = [];

  for (let c = 0; c < maxChunks; c++) {
    if (onProgress) onProgress('AI đang phân tích phần ' + (c + 1) + '/' + maxChunks + '…');
    const prompt = 'Bạn là trợ lý y khoa. Hãy đọc văn bản đề trắc nghiệm môn "' + subjectName + '" từ tệp "' + (fileName || 'tài liệu') + '" dưới đây và trích xuất TẤT CẢ các câu hỏi trắc nghiệm thành JSON hợp lệ (không bọc markdown) có dạng:\n' +
      '{"questions":[{"sourceNum":"Số câu gốc (hoặc null nếu không có)","stem":"Nội dung câu hỏi đầy đủ","options":{"A":"...","B":"...","C":"...","D":"..."},"refAnswer":"A hoặc B hoặc C hoặc D (để rỗng nếu file không ghi đáp án)","source":"Tên nguồn/sách/đề trích trong file (nếu không có ghi tên file)","explanation":"Phần giải thích/chú thích có trong file (nếu có)"}]}\n\nVăn bản:\n' + chunks[c];

    try {
      const res = await fetch('https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent?key=' + encodeURIComponent(key), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: { responseMimeType: 'application/json' }
        })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error?.message || 'Lỗi Gemini API');
      const rawJson = data?.candidates?.[0]?.content?.parts?.[0]?.text || '{}';
      const parsed = JSON.parse(rawJson);
      if (Array.isArray(parsed.questions)) {
        for (const item of parsed.questions) {
          if (!item?.stem || !item?.options) continue;
          const num = allParsed.length + 1;
          const ref = String(item.refAnswer || '').trim().toUpperCase();
          const qObj = {
            id: 'q-' + num + '-' + Math.random().toString(36).slice(2, 6),
            num,
            sourceNum: Number.isInteger(Number(item.sourceNum)) && Number(item.sourceNum) > 0 ? Number(item.sourceNum) : null,
            importIssues: [...quizTextImportIssues(fileName), 'Câu hỏi đã được AI trích xuất; cần đối chiếu với tài liệu gốc.'],
            stem: String(item.stem).trim(),
            stemImages: [],
            options: {
              A: String(item.options.A || '').trim(),
              B: String(item.options.B || '').trim(),
              C: String(item.options.C || '').trim(),
              D: String(item.options.D || '').trim()
            },
            refAnswer: /^[A-D]/.test(ref) ? ref : '',
            source: String(item.source || fileName || 'Tài liệu tải lên').trim(),
            selected: '',
            confidence: '',
            explanationHtml: item.explanation ? markdownToCleanHtml(String(item.explanation).trim()) : '',
            updatedBy: ''
          };
          normalizeQuizQuestionExplanation(qObj, fileName || '');
          allParsed.push(qObj);
        }
      }
    } catch (err) {
      console.warn('Gemini quiz parse error on chunk', c, err);
      throw new Error('Không thể trích xuất đầy đủ phần ' + (c + 1) + '/' + maxChunks + ' của tài liệu.');
    }
  }

  return allParsed.length ? allParsed : parseQuestionsLocally(rawText, fileName);
}

// --- Modal: + Tạo bộ đề ôn tập mới ---
function setupQuizMultiNotePicker(hostEl, initialSid, initialNids = [], initialTids = []) {
  if (!hostEl) return { getSelected: () => [], getSelectedTopics: () => [], setSid: () => {} };
  const selected = new Set((initialNids || []).filter(Boolean));
  const selectedTopics = new Set((initialTids || []).filter(Boolean));
  let curSid = initialSid || '';
  let searchQ = '';
  let lastClickedIdx = -1;

  const getChapters = () => {
    return (S.topics || []).filter(t =>
      (!curSid || t.sid === curSid) &&
      !String(t.id).includes('-topic-lesson-') &&
      !String(t.id).startsWith('topic-note-')
    );
  };

  const getPool = () => {
    const base = S.notes.filter(n => (!curSid || n.sid === curSid) && !(typeof isPersonalNote === 'function' && isPersonalNote(n)) && !(typeof isSessionNote === 'function' && isSessionNote(n)));
    return base.sort((a, b) => (a.order || 999) - (b.order || 999));
  };

  function renderPicker() {
    const listScroll = hostEl.querySelector('.qz-pick-list')?.scrollTop || 0;
    const chapters = getChapters();
    const pool = getPool();
    const nq = normalize(searchQ);
    const filtered = nq
      ? pool.filter(n => normalize([n.name, topic(n.tid), sub(n.sid).name].join(' ')).includes(nq))
      : pool;
    const shown = filtered.slice(0, 120);

    const selTopicChips = [...selectedTopics].map(tid => {
      const tp = (S.topics || []).find(x => x.id === tid);
      return tp
        ? '<span class="qz-sel-chip is-topic-chip"><span>📚 ' + esc(tp.name) + '</span><button type="button" data-qz-unpick-topic="' + esc(tid) + '" aria-label="Bỏ chương">×</button></span>'
        : '';
    }).filter(Boolean).join('');

    const selChips = [...selected].map(id => {
      const nn = note(id);
      return nn
        ? '<span class="qz-sel-chip"><span>' + esc(nn.name) + '</span><button type="button" data-qz-unpick="' + esc(id) + '" aria-label="Bỏ bài">×</button></span>'
        : '';
    }).filter(Boolean).join('');

    const chapPickerHtml = chapters.length
      ? '<div class="qz-chap-picker"><small class="muted" style="display:block;margin-bottom:4px">Gắn nhanh cả chương / chủ đề (tiết kiệm dung lượng):</small><div class="filters" style="margin:0;gap:5px">' +
          chapters.map(t => {
            const on = selectedTopics.has(t.id);
            return '<button type="button" class="chip' + (on ? ' on' : '') + '" data-qz-pick-topic="' + esc(t.id) + '" style="padding:3px 9px;font-size:12px">📚 ' + esc(t.name) + '</button>';
          }).join('') +
        '</div></div>'
      : '';

    hostEl.innerHTML =
      '<div class="qz-multi-picker">' +
        '<div class="qz-sel-chips">' + ((selTopicChips + selChips) || '<small class="muted">Chưa gắn chương hoặc bài cụ thể (Đề tổng hợp) — chọn nhanh bên dưới</small>') + '</div>' +
        chapPickerHtml +
        '<input type="search" class="qz-pick-search" value="' + esc(searchQ) + '" placeholder="🔍 Tìm tên bài học hoặc chương để gắn nhãn…">' +
        '<small class="muted" style="display:block;margin:2px 0 4px">Chạm từng bài để chọn hoặc bỏ chọn. Trên máy tính: Shift + bấm để chọn một dãy.</small>' +
        '<div class="qz-pick-list">' +
          (shown.map((n, idx) => {
            const on = selected.has(n.id) || (n.tid && selectedTopics.has(n.tid));
            const byChap = Boolean(n.tid && selectedTopics.has(n.tid));
            return '<label class="qz-pick-item' + (on ? ' on' : '') + (byChap ? ' by-chap' : '') + '" data-qz-idx="' + idx + '">' +
              '<input type="checkbox" data-qz-pick="' + esc(n.id) + '" data-qz-idx="' + idx + '" ' + (on ? 'checked' : '') + (byChap ? ' disabled' : '') + '>' +
              '<span><b>' + (n.order ? (n.order + '. ') : '') + esc(n.name) + '</b><small>' + esc(topic(n.tid)) + (byChap ? ' · Đã gắn cả chương' : '') + '</small></span>' +
            '</label>';
          }).join('') || '<small class="muted" style="padding:8px;display:block">Không tìm thấy bài học khớp từ khóa.</small>') +
        '</div>' +
      '</div>';

    hostEl.querySelector('.qz-pick-list').scrollTop = listScroll;
    const inp = hostEl.querySelector('.qz-pick-search');
    if (inp) {
      inp.oninput = () => {
        searchQ = inp.value;
        lastClickedIdx = -1;
        const pos = inp.selectionStart;
        renderPicker();
        const nextInp = hostEl.querySelector('.qz-pick-search');
        if (nextInp) { nextInp.focus(); try { nextInp.setSelectionRange(pos, pos); } catch {} }
      };
    }
    hostEl.querySelectorAll('[data-qz-pick-topic]').forEach(b => {
      b.onclick = () => {
        const tid = b.dataset.qzPickTopic;
        if (selectedTopics.has(tid)) selectedTopics.delete(tid);
        else selectedTopics.add(tid);
        renderPicker();
      };
    });
    hostEl.querySelectorAll('[data-qz-unpick-topic]').forEach(b => {
      b.onclick = () => {
        selectedTopics.delete(b.dataset.qzUnpickTopic);
        renderPicker();
      };
    });
    hostEl.querySelectorAll('[data-qz-pick]').forEach(cb => {
      let shift = false;
      cb.onclick = ev => { shift = ev.shiftKey; };
      cb.onchange = () => {
        const idx = Number(cb.dataset.qzIdx);
        const nid = cb.dataset.qzPick;
        const targetState = cb.checked;
        if (shift && lastClickedIdx >= 0 && idx >= 0) {
          const [lo, hi] = [Math.min(lastClickedIdx, idx), Math.max(lastClickedIdx, idx)];
          for (let i = lo; i <= hi; i++) {
            const row = shown[i];
            if (!row || (row.tid && selectedTopics.has(row.tid))) continue;
            if (targetState) selected.add(row.id);
            else selected.delete(row.id);
          }
        } else {
          if (targetState) selected.add(nid);
          else selected.delete(nid);
        }
        lastClickedIdx = idx;
        renderPicker();
      };
    });
    hostEl.querySelectorAll('[data-qz-unpick]').forEach(b => {
      b.onclick = () => {
        selected.delete(b.dataset.qzUnpick);
        renderPicker();
      };
    });
  }

  renderPicker();
  return {
    getSelected: () => [...selected],
    getSelectedTopics: () => [...selectedTopics],
    setSid: nextSid => { curSid = nextSid; searchQ = ''; lastClickedIdx = -1; renderPicker(); }
  };
}

// Merge only the fields the user actually compared. Keep source with its
// explanation. Never transfer answers across changed stems or options.
const modeFields={
  keep:{label:'Đáp án',keys:['selected','confidence','multiSelect']},
  note:{label:'Lời giải và nguồn',keys:['explanationHtml','source']},
  highlight:{label:'Tô sáng',keys:['groupHighlight']}
};
function modeAnswerPairs(local,remote,equal){
  if(local.length!==remote.length||new Set(local.map(q=>q.id)).size!==local.length)return null;
  const pairs=[];
  for(const [index,q] of local.entries()){
    const other=remote[index];
    if(!q.id||q.id!==other?.id)return null;
    if(equal(q,other))continue;
    if(q.groupAnswerNeedsReview||other.groupAnswerNeedsReview||
       [q,other].some(v=>v.answerResolutions!=null&&!Array.isArray(v.answerResolutions)))return null;
    const left={...q},right={...other};
    const fields=[];
    for(const [field,{keys}] of Object.entries(modeFields)){
      const take=obj=>Object.fromEntries(keys.map(k=>{
        const value=obj[k];delete obj[k];return [k,value];
      }));
      const a=take(left),b=take(right);
      if(equal(a,b))continue;
      if(field==='keep'&&[q,other].some(v=>v.selected&&!choiceValid(v,v.selected)))return null;
      fields.push({field,local:a,group:b});
    }
    // A stale device may not yet know about earlier conflict resolutions.
    // Retain both logs without including a complete log inside a new entry.
    const missing=(left.answerResolutions||[]).filter(entry=>
      !(right.answerResolutions||[]).some(saved=>equal(entry,saved)));
    delete left.answerResolutions;delete right.answerResolutions;
    delete left.updatedBy;delete right.updatedBy;
    delete left.groupAnswerNeedsReview;delete right.groupAnswerNeedsReview;
    if(!equal(left,right))return null;
    if(!fields.length&&q.updatedBy!==other.updatedBy)fields.push({field:'author',local:{},group:{}});
    if(!fields.length)fields.push({field:'history'});
    fields[0].missing=missing;
    fields[0].firstForQuestion=true;
    for(const part of fields){
      pairs.push({...part,index,id:q.id,num:q.num||index+1,name:part.field+index,
        localBy:q.updatedBy,groupBy:other.updatedBy});
    }
  }
  return pairs.length?pairs:null;
}

function modePreview(field,value){
  if(field==='note'){
    // Inert template: never render imported HTML, links or remote media.
    const t=document.createElement('template');
    t.innerHTML=value.explanationHtml||'';
    t.content.querySelectorAll('br,p,div').forEach(n=>n.after(' '));
    const count=t.content.querySelectorAll('img').length;
    return [t.content.textContent.trim()||'Không có chữ',count&&count+' ảnh',value.source&&'Nguồn · '+value.source].filter(Boolean).join(' · ');
  }
  if(field==='highlight'){
    return value.groupHighlight?.marks?.map(m=>(m.field==='stem'?'Đề bài':m.field)+' · “'+m.text+'”').join(' / ')||'Không tô sáng';
  }
  if(field==='author')return '';
  return [value.selected||'Bỏ trống',CONF_META[value.confidence]?.label,value.multiSelect&&'Chọn nhiều'].filter(Boolean).join(' · ');
}

function modeAnswerPicker(review,decision){
  const list=review.querySelector('ul');
  list.replaceChildren();
  for(const pair of decision.pairs){
    if(pair.field==='history')continue;
    const li=document.createElement('li'),box=document.createElement('fieldset'),legend=document.createElement('legend');
    legend.textContent='Câu '+pair.num+' · '+(modeFields[pair.field]?.label||'Người cập nhật');
    box.append(legend);
    for(const side of ['local','group']){
      const label=document.createElement('label'),radio=document.createElement('input');
      radio.type='radio';radio.name=pair.name;radio.value=side;radio.required=true;
      const answer=pair[side],text=document.createElement('span');
      const author=pair[side+'By'];
      text.textContent=[side==='local'?'Máy này':'Nhóm',modePreview(pair.field,answer),author||
        (pair.field==='author'?'Chưa ghi tên':'')].filter(Boolean).join(' · ');
      label.append(radio,text);box.append(label);
    }
    li.append(box);list.append(li);
  }
  review.hidden=false;review.open=true;
  const first=list.querySelector('input');
  review.addEventListener('invalid',()=>{review.open=true},true);
  first.focus();
}

function applyModeAnswers(server,decision,values){
  const questions=server.payload.questions.slice();
  for(const pair of decision.pairs){
    const q={...questions[pair.index]};
    if(pair.missing?.length)q.answerResolutions=[...(q.answerResolutions||[]),...pair.missing];
    if(pair.field==='history'){questions[pair.index]=q;continue;}
    const keep=values[pair.name];
    if(keep!=='local'&&keep!=='group')throw Error('Chọn bản muốn giữ cho từng mục.');
    for(const [key,value] of Object.entries(pair[keep])){
      if(value===undefined)delete q[key];else q[key]=value;
    }
    if(pair.firstForQuestion){
      if(pair[keep+'By']===undefined)delete q.updatedBy;else q.updatedBy=pair[keep+'By'];
    }
    q.answerResolutions=[...(q.answerResolutions||[]),{field:pair.field,local:pair.local,group:pair.group,keep,
      localBy:pair.localBy,groupBy:pair.groupBy,
      localAt:decision.localAt,groupAt:decision.groupAt,at:new Date().toISOString()}];
    questions[pair.index]=q;
  }
  return {...server,resolved:true,payload:{...server.payload,questions}};
}

// A failed save can leave a durable pending flag with no active upload.
async function syncModeDraft(qz,active,decision,values){
  const client=getSbClient(),stamp=qz.updatedAt,base=qz.syncBaseAt;
  if(!client)throw Error('Chưa kết nối máy chủ. Thay đổi vẫn được giữ trên máy.');
  const {data,error}=await quizCloudRequest(client.from('shared_quizzes').select('updated_at,payload,title,review_date,sid,nid,tid,source_file_name').eq('id',qz.id));
  if(!active())return;
  if(error)throw Error(quizCloudError(error));
  const server=data?.[0],local=quizById(qz.id);
  if(!server?.updated_at||!Array.isArray(server.payload?.questions))throw Error('Không đọc được đề trên máy chủ. Bản trên máy vẫn được giữ.');
  if(local!==qz||local.updatedAt!==stamp||!quizPendingLocal(local)||pendingQuizTargets.has(qz.id))throw Error('Đề vừa được sửa. Kiểm tra lại trước khi đổi chế độ.');
  const sameTime=(a,b)=>a===b||(/Z$/.test(a||'')&&Date.parse(a)===Date.parse(b)&&!/\.\d{3}\d*[1-9]/.test(b));
  const sameContent=(a,b)=>JSON.stringify(a,sortedKeys)===JSON.stringify(b,sortedKeys);
  function sortedKeys(_,v){
    return v&&typeof v==='object'&&!Array.isArray(v)?Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]])):v;
  }
  // A timed-out upload can already be committed with a server timestamp.
  // Only the mode may differ. Do not replay the entire pending payload.
  const stored=server.payload;
  const sameQuestions=sameContent(qz.questions,stored.questions);
  const links={...stored,nid:server.nid,tid:server.tid};
  const sameSettings=!!qz.completed===!!stored.completed&&
    ['tags','completedAt','completedBy'].every(k=>(qz[k]||'')===(stored[k]||''))&&
    (qz.title||'')===(server.title||'')&&(qz.sid||'')===(server.sid||'')&&
    (qz.date||'')===(server.review_date||'')&&(qz.sourceFileName||'')===(server.source_file_name||'')&&
    sameContent(quizNoteIds(qz),quizNoteIds(links))&&sameContent(quizTopicIds(qz),quizTopicIds(links));
  if(decision){
    const pairs=sameSettings&&modeAnswerPairs(qz.questions,stored.questions,sameContent);
    if(stamp!==decision.localAt||server.updated_at!==decision.groupAt||!sameContent(pairs,decision.pairs))
      throw Error('Bài đã thay đổi trong lúc chọn. Mở lại để đối chiếu bản mới.');
    return applyModeAnswers(server,decision,values);
  }
  if(sameQuestions&&sameSettings)return server;
  if(!sameTime(base,server.updated_at)){
    const byId=new Map(stored.questions.map(q=>[q.id,q]));
    const differences=qz.questions.flatMap((q,i)=>{
      const other=byId.get(q.id);
      if(sameContent(q,other))return [];
      const choice=x=>String(x?.selected||'–').slice(0,20);
      const detail=!other?'thiếu trên máy chủ':q.stem!==other.stem?'khác nội dung câu hỏi':
        !sameContent(q.options,other.options)?'khác phương án trả lời':
        !sameContent(q.stemImages,other.stemImages)?'khác hình trong đề':
        choice(q)!==choice(other)?
        'máy này '+choice(q)+', nhóm '+choice(other):
        q.explanationHtml!==other.explanationHtml?'khác lời giải':
        q.source!==other.source?'khác nguồn':
        !sameContent(q.groupHighlight,other.groupHighlight)?'khác phần tô sáng':
        'khác dữ liệu · '+[...new Set([...Object.keys(q),...Object.keys(other)])].filter(k=>!sameContent(q[k],other[k])).join(', ');
      return ['Câu '+(q.num||i+1)+' · '+detail];
    });
    if(!sameSettings)differences.push('Khác thông tin hoặc trạng thái bộ đề');
    if(stored.questions.length!==qz.questions.length)differences.push('Số câu trên máy và nhóm khác nhau');
    const error=Error('Bài trên thiết bị khác có thay đổi. Đã giữ cả hai bản. Mở phần đối chiếu trước khi thử lại.');
    const pairs=sameSettings&&modeAnswerPairs(qz.questions,stored.questions,sameContent);
    if(pairs){
      error.decision={pairs,localAt:stamp,groupAt:server.updated_at};
      if(pairs.every(pair=>pair.field==='history'))return applyModeAnswers(server,error.decision,{});
    }
    error.differences=differences.length?differences:['Thứ tự câu đã thay đổi'];
    throw error;
  }
  const pending={...qz,syncGuard:true,syncBaseAt:server.updated_at,_explRepaired:true};
  if(!await saveQuizSet(pending,true,null,server.payload))throw Error(pending.syncError||'Chưa lưu được bài nhóm. Bản trên máy vẫn được giữ.');
}

function quizModeDialog(id){
  const initial=quizById(id);
  if(!initial)return;
  const owner=currentUser?.id,project=quizProject(),openingStamp=initial.updatedAt;
  const personal=!!initial.personalFirst;
  const warning=personal?'Nhóm có thể giải ngay mà không cần chờ đủ ba thành viên. Bài cá nhân vẫn được giữ và lịch sử cá nhân sẽ tạm ẩn.':
    'Bài chung vẫn được giữ. Cả ba thành viên cần hoàn thành bài cá nhân để tiếp tục giải chung.';
  const key=owner+':'+id;
  const busy=()=>pendingQuizTimers.has(id)||pendingQuizTargets.has(id)||quizUploadJobs.has(key);
  const blocked=q=>quizPendingLocal(q)||busy()||pqOwnAny(q)?._pending;
  const current=()=>owner===currentUser?.id&&project===quizProject()&&dlg.open;
  const changeError='Đề đã thay đổi. Mở lại cài đặt để kiểm tra bản mới.';
  const wasPending=!!blocked(initial);
  const notice=wasPending?'<p role="status">Bài đang chờ đồng bộ. Hệ thống sẽ kiểm tra trước khi chuyển.</p>':'';
  let decision=null;
  form('Đổi chế độ làm đề','<p><b>'+esc(initial.title)+'</b></p><p>Hiện tại · '+(personal?'Làm cá nhân trước':'Giải chung trực tiếp')+'</p><p>'+warning+'</p>'+notice+'<p role="status" id="modeProgress" data-inline-error></p><details id="modeDifferences" hidden><summary>Đối chiếu với nhóm</summary><ul></ul></details>',async(values,formEl)=>{
    const status=formEl?.querySelector('#modeProgress');
    const review=formEl?.querySelector('#modeDifferences');
    if(review&&!decision)review.hidden=true;
    const active=()=>current()&&(!formEl||formEl.isConnected);
    if(!active())return;
    try{
      if(status)status.textContent='Đang kiểm tra đồng bộ…';
      const own=pqOwnAny(initial);
      if(own?._pending){
        if(!await pqDrain(own))throw Error('Bài cá nhân chưa lưu được. Mở tiến độ cá nhân để kiểm tra kết nối hoặc xử lý xung đột.');
      }
      // Wait for debounced edits and the entire save (including local acknowledgement).
      for(let i=0;i<100&&active()&&busy();i++)await new Promise(resolve=>setTimeout(resolve,100));
      if(!active())return;
      let latest=quizById(id);
      if(!latest||!!latest.personalFirst!==personal)throw Error(changeError);
      if(busy())throw Error('Lượt lưu trước vẫn đang chạy. Hãy thử lại khi kết nối ổn định.');
      let acknowledged;
      if(decision&&!quizPendingLocal(latest))throw Error(changeError);
      if(quizPendingLocal(latest)){
        if(status)status.textContent='Đang lưu thay đổi của nhóm…';
        if(!latest.shared){
          throw Error('Đề mới chỉ có trên máy. Chọn Đồng bộ lại trên thẻ đề để tải lên trước khi chuyển chế độ.');

        }else{
          try{
            if(decision){
              if(decision.pairs.some(p=>p.field!=='history'&&!['local','group'].includes(values[p.name]))){
                review.open=true;throw Error('Chọn bản muốn giữ cho từng mục.');
              }
              review.querySelectorAll('fieldset').forEach(el=>el.disabled=true);
            }
            acknowledged=await syncModeDraft(latest,active,decision,values);
          }catch(error){
            if(active()&&review&&error.decision){
              decision=error.decision;
              modeAnswerPicker(review,decision);
              status.textContent='Chọn bản muốn giữ cho từng mục. Phần giống nhau được giữ nguyên. Cả hai bản được lưu trong lịch sử.';
              formEl.querySelector('button.primary').textContent='Lưu lựa chọn và đổi chế độ';
              return;
            }
            if(active()&&review&&error.differences){
              review.querySelector('ul').replaceChildren(...error.differences.map(text=>{
                const li=document.createElement('li');li.textContent=text;return li;
              }));
              review.hidden=false;review.open=true;
            }
            throw error;
          }
        }
        if(!active())return;
        if(acknowledged&&latest!==quizById(id))throw Error(changeError);
        latest=quizById(id);
      }
      if(!latest||!!latest.personalFirst!==personal||busy()||pqOwnAny(latest)?._pending||(!acknowledged&&quizPendingLocal(latest))||latest.shared&&!latest.updatedAt)throw Error(changeError);
      if(!wasPending&&latest.updatedAt!==openingStamp)throw Error(changeError);
      const stamp=latest.updatedAt;
      if(status)status.textContent='Đang xác nhận chế độ mới…';
      let synced=false;
      if(latest.shared){
        // Read the stored payload at the expected revision. UI normalization must
        // never rewrite explanations, choices or unknown fields during a mode edit.
        const client=getSbClient();
        if(!client||!owner)throw Error('Cần kết nối để đổi chế độ của đề nhóm.');
        const stale='Đề đã thay đổi. Đồng bộ và mở lại cài đặt.';
        const snapshot=acknowledged?{data:[acknowledged]}:await quizCloudRequest(client.from('shared_quizzes').select('payload').eq('id',id).eq('updated_at',stamp));
        const payload=snapshot.data?.[0]?.payload;
        const now=quizById(id);
        if(snapshot.error)throw Error(quizCloudError(snapshot.error));
        if(!payload||!Array.isArray(payload.questions)||(!acknowledged&&!!payload.personalFirst!==personal)||
           !now||now.updatedAt!==stamp||(!acknowledged&&blocked(now))||!active())throw Error(stale);
        const expected=acknowledged?.updated_at||stamp;
        const updated_at=new Date(Math.max(Date.now(),Date.parse(expected)+1)).toISOString();
        const result=!acknowledged?.resolved&&!!payload.personalFirst===!personal?{data:[acknowledged]}:await quizCloudRequest(client.from('shared_quizzes').update({
          payload:{...payload,personalFirst:!personal},updated_at
        }).eq('id',id).eq('updated_at',expected).select('updated_at'));
        if(owner!==currentUser?.id||project!==quizProject())return;
        if(result.error)throw Error(quizCloudError(result.error));
        if(!result.data?.[0]?.updated_at)throw Error(stale);
        if(acknowledged){
          if(quizById(id)!==latest||latest.updatedAt!==stamp||busy()||!quizPendingLocal(latest))throw Error(changeError);
          if(acknowledged.resolved)latest.questions=structuredClone(payload.questions);
          for(const k of ['syncProject','syncGuard','syncError','syncPendingUser','syncBaseAt'])delete latest[k];
          const index=sharedQuizzes.findIndex(q=>q.id===id);
          if(index>=0)sharedQuizzes[index]=structuredClone(latest);
        }
        synced=true;
        for(const list of [sharedQuizzes,S.quizzes||[]]){
          const item=list.find(q=>q.id===id);
          if(item&&item.updatedAt===stamp&&!quizPendingLocal(item)){
            item.personalFirst=!personal;item.updatedAt=result.data[0].updated_at;
          }
        }
        invalidateQuizCache();
        markCloudRowDirty('shared_quizzes',id);
        await persist();
      }else{
        synced=await saveQuizSet({...latest,personalFirst:!personal,_explRepaired:true},true);
      }
      if(owner!==currentUser?.id||project!==quizProject())return;
      if(!active())return;
      if(quizState.activeId===id){quizState.mode='list';quizState.activeId='';pqGroupId='';}
      dlg.close();render();
      toast(synced?'Đã đổi chế độ làm đề.':'Đã lưu trên máy. Máy chủ chưa xác nhận đổi chế độ.');
    }finally{
      if(review&&decision)review.querySelectorAll('fieldset').forEach(el=>el.disabled=false);
    }
  },personal?'Chuyển sang giải chung':'Chuyển sang cá nhân trước');
}

function openEditQuizLinksModal(quizId) {
  const qz = quizById(quizId);
  if (!qz) return;
  let curSid = qz.sid || S.subjects[0]?.id || '';
  form(
    '🔗 Gắn bài học & Nhãn cho bộ đề',
    '<p class="muted" style="margin-bottom:8px"><b>' + esc(qz.title) + '</b> — có thể gắn cùng lúc nhiều bài học trong Thư viện.</p>' +
    select('Môn học', 'sid', pairs(S.subjects), curSid) +
    '<div role="group" aria-label="Liên kết nhiều bài học trong Thư viện"><b>Liên kết nhiều bài học trong Thư viện</b><div id="quizEditLinksHost"></div></div>' +
    field('Nhãn / Tags (cách nhau bằng dấu phẩy)', 'tags', qz.tags || '', 'text', false),
    async v => {
      const nids = pickerApi.getSelected();
      const tids = pickerApi.getSelectedTopics();
      const firstNote = nids[0] ? note(nids[0]) : null;
      qz.sid = v.sid;
      qz.nids = nids;
      qz.nid = nids[0] || '';
      qz.tids = tids;
      qz.tid = tids[0] || firstNote?.tid || '';
      qz.tags = String(v.tags || '').trim();
      const synced = await saveQuizSet(qz, true);
      dlg.close();
      render();
      toast('Đã cập nhật liên kết (' + tids.length + ' chương, ' + nids.length + ' bài)' + (synced ? ' & đồng bộ nhóm!' : ' trên máy; chưa đồng bộ nhóm.'));
    },
    'Lưu liên kết & Nhãn'
  );
  const formEl = dlg.querySelector('form');
  const pickerApi = setupQuizMultiNotePicker(formEl.querySelector('#quizEditLinksHost'), curSid, quizNoteIds(qz), quizTopicIds(qz));
  if (formEl.elements.sid) {
    formEl.elements.sid.onchange = () => pickerApi.setSid(formEl.elements.sid.value);
  }
}

// --- Import preview: no quiz is saved until the uploader explicitly reviews it. ---
function selectQuizImportRange(questions, from, to) {
  if (!Number.isInteger(from) || !Number.isInteger(to) || from < 1 || to > questions.length || from > to) {
    throw new Error('Phạm vi câu hỏi không hợp lệ.');
  }
  return questions.slice(from - 1, to).map((q, i) => ({...structuredClone(q), num: i + 1}));
}

function reviewQuizImport(questions, fileName) {
  const draft = structuredClone(questions);
  const owner = currentUser?.id || '';
  return new Promise(resolve => {
    const d = document.createElement('dialog');
    d.className = 'quiz-import-review';
    d.setAttribute('aria-label', 'Kiểm tra đề trước khi xuất bản');
    d.innerHTML = '<h2>Kiểm tra đề trước khi xuất bản</h2>' +
      '<p class="muted">' + esc(fileName || 'Nội dung nhập') + ' · ' + draft.length + ' câu. Đối chiếu với đề gốc trước khi tạo bộ đề.</p>' +
      (draft.some(q=>(q.importIssues||[]).some(quizLegacyFallbackIssue))?'<p class="q-import-warning">Tài liệu đang được đọc ở chế độ văn bản; một số hình có thể không được giữ. Kiểm tra đề gốc.</p>':'') +
      '<div class="two"><label>Từ vị trí câu<input type="number" min="1" max="' + draft.length + '" value="1" data-qi="from"></label>' +
      '<label>Đến vị trí câu<input type="number" min="1" max="' + draft.length + '" value="' + draft.length + '" data-qi="to"></label></div>' +
      '<button type="button" data-qi="range">Áp dụng phạm vi (tạo đề riêng)</button>' +
      '<p class="muted" data-qi="summary" aria-live="polite"></p>' +
      '<label>Lọc câu xem trước<select data-qi="filter"><option value="all">Tất cả</option><option value="flag">Cần kiểm tra</option><option value="image">Có hình ảnh</option><option value="context">Có tình huống chung</option><option value="unverified">Đáp án chưa xác nhận</option></select></label>' +
      '<label>Câu hỏi<select data-qi="question"></select></label>' +
      '<div class="row"><button type="button" data-qi="prev">Câu trước</button><button type="button" data-qi="next">Câu sau</button><button type="button" data-qi="flag">Đến câu có cảnh báo</button></div>' +
      '<div data-qi="editor"></div><p role="alert" data-qi="error"></p>' +
      '<label style="display:flex;align-items:flex-start;gap:8px"><input type="checkbox" data-qi="ack" style="width:auto;margin-top:4px">Tôi đã kiểm tra đề và chấp nhận xuất bản kể cả các câu còn cảnh báo.</label>' +
      '<div class="row"><button type="button" data-qi="cancel">Hủy</button><button type="button" class="primary" data-qi="publish" disabled>Xuất bản bộ đề</button></div>';
    const el = n => d.querySelector('[data-qi="' + n + '"]');
    document.body.append(d);
    let from=1, to=draft.length, idx=0, busy=false, finished=false, visible=[];
    const err = msg => { el('error').textContent = msg; };
    const warningCount=()=>draft.slice(from-1,to).filter(q=>quizImportIssues(q).length).length;
    const refreshPublish=()=>{const count=warningCount();el('ack').parentElement.style.display=count?'flex':'none';el('publish').disabled=busy||Boolean(count&&!el('ack').checked)||Number(el('from').value)!==from||Number(el('to').value)!==to;};
    const invalidateAck = () => { el('ack').checked=false; refreshPublish(); };
    const label = i => (draft[i].sourceSection?draft[i].sourceSection.split(/[.:]/)[0]+' – ':'') + 'Câu ' + (draft[i].sourceNum ?? i + 1) + (quizImportIssues(draft[i]).length ? ' ⚠' : '');
    const summary = () => {
      const count = warningCount();
      const picked=draft.slice(from-1,to), sections=new Set(picked.map(q=>q.sourceSection).filter(Boolean)), images=new Set(picked.flatMap(q=>q.stemImages||[])), confirmed=picked.filter(q=>q.refAnswer).length, unverified=picked.filter(q=>!q.refAnswer&&q.sourceAnswerStatus==='UNVERIFIED').length;
      el('summary').textContent = (to-from+1) + ' câu được chọn · '+(sections.size?sections.size+' đề thành phần · ':'')+images.size+' hình riêng biệt · '+confirmed+' đáp án xác nhận · '+unverified+' chưa xác nhận · '+(picked.length-confirmed-unverified)+' còn lại chưa có đáp án xác nhận · ' + count + ' câu có cảnh báo. Câu có ⚠ vẫn có thể xuất bản.';
      for (const opt of el('question').options) opt.textContent = label(Number(opt.value));
      el('prev').disabled=busy||visible.indexOf(idx)<=0; el('next').disabled=busy||visible.indexOf(idx)>=visible.length-1; el('flag').disabled=busy||!count; refreshPublish();
      const issueBox = el('editor').querySelector('[data-qi="issues"]');
      if (issueBox) {const issues=quizImportIssues(draft[idx]);issueBox.hidden=!issues.length;issueBox.textContent=issues.join(' · ');}
    };
    const renderEditor = () => {
      const q = draft[idx];
      el('editor').innerHTML = '<p class="quiz-import-flag" data-qi="issues" role="status"></p>' +
        ((q.importIssues||[]).some(x=>!quizLegacyFallbackIssue(x)) ? '<button type="button" data-qi="verified">Đã đối chiếu và xử lý cảnh báo trích xuất</button>' : '') +
        '<label>Nội dung câu hỏi<textarea data-qfield="stem" rows="5">' + esc(q.stem || '') + '</textarea></label>' +
        quizOptionKeys(q).map(l => '<label>Phương án ' + l + '<textarea data-qopt="' + l + '" rows="2" style="min-height:48px">' + esc(q.options?.[l] || '') + '</textarea></label>').join('') +
        '<label>Đáp án tham khảo<input data-qfield="refAnswer" value="' + esc(q.refAnswer || '') + '"></label>' +
        (q.sourceAnswerRaw && q.sourceAnswerStatus!=='CONFIRMED'?'<p class="muted">Đáp án nguồn: '+esc(q.sourceAnswerRaw)+' (chưa xác nhận, không dùng để chấm điểm)</p>':'') +
        (q.sourceSelectionMode==='multiple'?'<p class="muted">Khi làm câu này, chế độ Chọn nhiều sẽ tự bật.</p>':'') +
        '<label>Nguồn<input data-qfield="source" value="' + esc(q.source || '') + '"></label>' +
        '<details><summary>Giải thích tham khảo</summary>' + renderExplHtmlForView(q.explanationHtml || '') + '</details>' +
        '<div data-qi="images"></div><label>Thêm hình minh họa<input type="file" accept="image/png,image/jpeg,image/webp,image/gif" multiple data-qi="add"></label>';
      const renderImages = () => {
        el('images').innerHTML = (q.stemImages || []).map((src,i) => '<div class="q-stem-thumb"><img src="' + esc(src) + '" alt="Hình ' + (i+1) + '"><button type="button" data-rm="' + i + '">Xóa hình</button></div>').join('');
      };
      renderImages();
      if(el('verified')) el('verified').onclick=()=>{ if(!confirm('Bạn đã đối chiếu đề gốc và xử lý các cảnh báo trích xuất của câu này?'))return; q.importIssues=[]; q.importReviewedAt=new Date().toISOString(); invalidateAck(); renderEditor(); };
      el('editor').oninput = e => {
        const name=e.target.dataset.qfield, opt=e.target.dataset.qopt;
        if (name) {q[name]=e.target.value;if(name==='refAnswer'&&q.sourceAnswerStatus)q.reviewedRefAnswer=e.target.value;}
        else if(opt) { q.options ||= {}; q.options[opt]=e.target.value; }
        else return;
        invalidateAck(); summary();
      };
      el('images').onclick = e => {
        const b=e.target.closest('[data-rm]');
        if(!b || busy) return;
        q.stemImages.splice(Number(b.dataset.rm),1); renderImages(); invalidateAck(); summary();
      };
      el('add').onchange = async e => {
        const files=[...e.target.files]; busy=true; invalidateAck(); el('question').disabled=true; el('range').disabled=true; summary(); err('');
        try {
          for (const f of files) {
            if (!/^image\/(png|jpeg|gif|webp)$/.test(f.type)) throw Error('Định dạng hình không được hỗ trợ.');
            const url=await new Promise((ok,no)=>{const r=new FileReader();r.onload=()=>ok(r.result);r.onerror=no;r.readAsDataURL(f);});
            (q.stemImages ||= []).push(url);
          }
        } catch(e) { err(e.message || 'Không đọc được hình.'); }
        finally { busy=false; el('question').disabled=false; el('range').disabled=false; renderImages(); summary(); }
      };
      summary();
    };
    const renderRange = () => {
      const filter=el('filter').value;
      const indexes=Array.from({length:to-from+1},(_,i)=>from-1+i);
      visible=indexes.filter(i=>{
        const q=draft[i];
        return filter==='all'||(filter==='flag'&&quizImportIssues(q).length)||(filter==='image'&&q.stemImages?.length)||(filter==='context'&&q.sourceContext)||(filter==='unverified'&&q.sourceAnswerStatus==='UNVERIFIED'&&!q.refAnswer);
      });
      if(!visible.length){visible=indexes;el('filter').value='all';err('Không có câu khớp bộ lọc trong phạm vi đã chọn.');}
      el('question').innerHTML=visible.map(i=>'<option value="'+i+'">'+esc(label(i))+'</option>').join('');
      idx=visible[0];el('question').value=String(idx);renderEditor();invalidateAck();
    };
    el('filter').onchange=()=>{err('');renderRange();};
    const applyRange = () => {
      try {
        const a=Number(el('from').value), b=Number(el('to').value);
        selectQuizImportRange(draft,a,b); from=a; to=b; err(''); renderRange();
      } catch(e) { err(e.message); invalidateAck(); }
    };
    el('range').onclick = applyRange;
    for(const name of ['from','to']) el(name).oninput = invalidateAck;
    const jump = i => { if(busy || !Number.isInteger(i) || i < from-1 || i >= to) return; idx=i; el('question').value=String(i); renderEditor(); };
    el('question').onchange = () => jump(Number(el('question').value));
    el('prev').onclick = () => jump(visible[visible.indexOf(idx)-1]);
    el('next').onclick = () => jump(visible[visible.indexOf(idx)+1]);
    el('flag').onclick = () => { for(let n=1;n<=to-from+1;n++){const i=from-1+(idx-from+1+n)%(to-from+1);if(quizImportIssues(draft[i]).length){if(!visible.includes(i)){el('filter').value='all';renderRange();}jump(i);break;}} };
    el('ack').onchange = refreshPublish;
    const finish = result => { if(finished) return; finished=true; d.close(); d.remove(); resolve(result); };
    el('cancel').onclick = () => finish(null);
    d.oncancel=e=>{e.preventDefault();finish(null);};
    d.onclose=()=>finish(null);
    el('publish').onclick = () => {
      if(busy || (warningCount()&&!el('ack').checked)) return;
      if((currentUser?.id || '') !== owner) {err('Tài khoản đã thay đổi. Hãy nhập lại đề.');return;}
      if(Number(el('from').value)!==from || Number(el('to').value)!==to) {err('Hãy áp dụng phạm vi mới và kiểm tra lại đề.');invalidateAck();return;}
      const result=selectQuizImportRange(draft,from,to);
      finish(result);
    };
    renderRange(); d.showModal();
  });
}

async function autoConvertDocxToQuiz(file, opts = {}) {
  const fileName = (file?.name || 'de-on-tap.docx').normalize('NFC');
  let questions = [];
  let autoTitle = '';
  let autoDate = '';

  // Priority 1: Direct 4-column DOCX table parser (preserves images & highlighted answers)
  if (typeof parseDocxTableQuiz === 'function') {
    try {
      const tableRes = await parseDocxTableQuiz(file, () => {});
      if (tableRes && tableRes.questions && tableRes.questions.length) {
        questions = tableRes.questions;
        autoTitle = tableRes.detectedTitle || '';
        autoDate = tableRes.detectedDate || '';
      }
    } catch(e) {if(/\.docx$/i.test(fileName))throw Error('Không đọc được cấu trúc Word: '+(e.message||'tệp không hợp lệ'));}
  }

  // Priority 2: MarkItDown DOCX -> rich Markdown -> structured quiz parser
  let mdText = '';
  if (!questions.length) {
    mdText = await convertFileToMarkdown(file);
    questions = parseQuestionsLocally(mdText, fileName);

  }

  if (!questions.length) return null;
  const originalCount = questions.length;
  questions = await reviewQuizImport(questions, fileName);
  if (!questions) return null;

  const finalSid = opts.sid || S.subjects[0]?.id || '';
  const finalTid = opts.tid || '';
  const finalNid = opts.nid || '';
  const baseTitle = (opts.title || '').trim() || autoTitle || fileName.replace(/\.(docx|pdf|md|txt)$/i, '');
  const finalTitle = baseTitle + (questions.length !== originalCount ? ' — ' + questions.length + ' câu (chọn lọc)' : '');
  const newQuiz = {
    id: 'qz-' + uid(),
    userId: currentUser?.id || '',
    title: finalTitle.normalize('NFC'),
    date: opts.date || autoDate || today(),
    sid: finalSid,
    tid: finalTid,
    tids: finalTid ? [finalTid] : [],
    nid: finalNid,
    nids: finalNid ? [finalNid] : [],
    tags: String(opts.tags || '').trim(),
    sourceFileName: fileName,
    createdBy: getMemberName(),
    questions,
    completed: false,
    completedAt: '',
    completedBy: '',
    updatedAt: new Date().toISOString(),
    shared: false
  };
  await saveQuizSet(newQuiz, true);
  return newQuiz;
}

function openCreateQuizModal(preset = {}) {
  if (!needSub()) return;
  const sid = preset.sid || S.subjects[0].id;
  const initTid = preset.tid || '';
  const initNids = Array.isArray(preset.nids) ? preset.nids : (preset.nid ? [preset.nid] : []);

  form(
    '+ Tạo bộ đề ôn tập mới',
    '<p class="muted" style="margin-bottom:8px">Tải lên <b>Markdown (.md)</b> (chuẩn <i>MarkItDown</i>), <b>Word (.docx) dạng câu hỏi hoặc bảng</b> hoặc <b>PDF (.pdf)</b> — hệ thống phân tích câu hỏi và cảnh báo dữ liệu nghi lỗi để bạn kiểm tra trước khi đồng bộ nhóm.</p>' +
    '<label>1. Tải file Word (.docx), PDF (.pdf) hoặc Markdown (.md)<input type="file" name="quizFile" accept=".docx,.pdf,.md,.txt"></label>' +
    field('2. Tên bộ đề ôn tập (tự điền từ file nếu để trống)', 'title', preset.title || '', 'text', false) +
    '<div class="two">' +
      field('Ngày ôn tập', 'date', preset.date || today(), 'date', true) +
      select('Môn ôn tập', 'sid', pairs(S.subjects), sid) +
    '</div>' +
    '<div role="group" aria-label="Liên kết bài học trong Thư viện"><b>Liên kết bài học trong Thư viện (chọn 1 hoặc nhiều bài)</b><div id="quizCreateLinksHost"></div></div>' +
    field('Nhãn / Tags (tùy chọn, cách nhau bằng dấu phẩy)', 'tags', preset.tags || '', 'text', false) +
    select('Chế độ làm đề', 'quizMode', [['group','Giải đề chung trực tiếp'],['personal','Làm đề cá nhân trước']], preset.personalFirst ? 'personal' : 'group') +
    '<details style="margin:6px 0"><summary><small>Xem / sửa Markdown (.md) hoặc dán nhanh đề trắc nghiệm (tùy chọn)</small></summary><div class="row" style="margin:6px 0"><button type="button" class="chip" id="quizPreviewMdBtn">🔄 Chuyển file thành Markdown để kiểm tra</button></div><textarea name="rawText" id="quizMdPreviewBox" rows="5" placeholder="## Câu 1. Nội dung câu hỏi...\n- A. ...\n- B. ...\n- C. ...\n- D. ...\n**Đáp án tham khảo:** B\n**Nguồn:** ...\n**Giải thích:** ..."></textarea></details>' +
    '<p id="quizParseStatus" class="muted" style="font-weight:600;color:var(--blue)" hidden></p>',
    async (v, f) => {
      const file = f.elements.quizFile?.files?.[0];
      const statusEl = f.querySelector('#quizParseStatus');
      const setSt = msg => { if (statusEl) { statusEl.hidden = false; statusEl.textContent = msg; } };

      let questions = [];
      let fileName = file ? file.name.normalize('NFC') : '';
      let autoTitle = '';
      let autoDate = '';
      const rawMd = (v.rawText || '').trim();
      const isDocx=!!file&&/\.docx$/i.test(fileName);
      const editedMd = isDocx||rawMd === f.querySelector('#quizMdPreviewBox')?.dataset.originalPreview ? '' : rawMd;

      // Priority 1: If user uploaded .md or edited the Markdown box directly
      if (file && /\.(md|txt)$/i.test(fileName) && !editedMd) {
        setSt('Đang đọc file Markdown (.md) chuẩn MarkItDown…');
        const mdText = await convertFileToMarkdown(file);
        questions = parseQuestionsLocally(mdText, fileName);
      }

      // Priority 2: Direct 4-column DOCX table parser (instant, keeps CT images & highlighted answers!)
      if (!questions.length && file && fileName.toLowerCase().endsWith('.docx') && !editedMd) {
        setSt('Đang đọc câu hỏi, tình huống và hình ảnh Word…');
        try {
          const tableRes = await parseDocxTableQuiz(file, setSt);
          if (tableRes && tableRes.questions.length) {
            questions = tableRes.questions;
            autoTitle = tableRes.detectedTitle || '';
            autoDate = tableRes.detectedDate || '';
          }
        } catch (err) {
          throw Error('Không đọc được cấu trúc Word: '+(err.message||'tệp không hợp lệ'));
        }
      }

      // Priority 3: Convert DOCX/PDF -> Markdown (MarkItDown-style) then parse locally or with AI
      if (!questions.length) {
        let rawText = editedMd;
        if (file && !rawText) {
          setSt('Đang chuyển ' + fileName + ' sang Markdown chuẩn MarkItDown…');
          rawText = await convertFileToMarkdown(file);
        }
        if (!rawText) throw new Error('Hãy tải lên file Word/PDF/Markdown hoặc dán nội dung câu hỏi.');
        setSt('Đang tách câu hỏi & chuẩn hóa chú thích từ Markdown…');
        questions = parseQuestionsLocally(rawText, fileName);

      }

      if (!questions.length) {
        throw new Error('Không tìm thấy câu hỏi trắc nghiệm (A, B, C, D) trong file. Hãy kiểm tra lại định dạng hoặc bấm “Chuyển file thành Markdown để kiểm tra”.');
      }

      const originalCount = questions.length;
      questions = await reviewQuizImport(questions, fileName);
      if (!questions) { setSt('Đã hủy xuất bản. Chưa lưu bộ đề.'); return; }
      const baseTitle = (v.title || '').trim() || autoTitle || fileName.replace(/\.(docx|pdf|md|txt)$/i, '') || ('Ôn tập ' + sub(v.sid).name);
      const finalTitle = baseTitle + (questions.length !== originalCount ? ' — ' + questions.length + ' câu (chọn lọc)' : '');
      const finalDate = v.date || autoDate || today();
      const pickedNids = createPickerApi.getSelected();
      const pickedTids = createPickerApi.getSelectedTopics();
      const linkedNote = pickedNids[0] ? note(pickedNids[0]) : null;

      const newQuiz = {
        id: 'qz-' + uid(),
        userId: currentUser?.id || '',
        title: finalTitle.normalize('NFC'),
        date: finalDate,
        sid: v.sid,
        tid: pickedTids[0] || linkedNote?.tid || initTid || '',
        tids: pickedTids,
        nid: pickedNids[0] || '',
        nids: pickedNids,
        tags: String(v.tags || '').trim(),
        personalFirst: v.quizMode === 'personal',
        sourceFileName: fileName,
        createdBy: getMemberName(),
        questions,
        completed: false,
        completedAt: '',
        completedBy: '',
        updatedAt: new Date().toISOString(),
        shared: false
      };

      setSt('Đang lưu ' + questions.length + ' câu hỏi trên máy…');
      const owner = currentUser?.id;
      const synced = await saveQuizSet(newQuiz, true, () => {
        quizState.activeId = newQuiz.id;
        quizState.mode = 'take';
        quizState.qIdx = 0;
        quizState.showRef = false;
        dlg.close();
        if (newQuiz.personalFirst) pqOpen(newQuiz).catch(()=>{}); else go('review');
        toast('Đã lưu trên máy. Đang đồng bộ nhóm…');
      });
      if (currentUser?.id !== owner) return;
      if (quizState.activeId === newQuiz.id && page === 'review') {
        if (newQuiz.personalFirst && synced) await pqFetch(newQuiz, true);
        if (!['pqReason','quizExplEditor'].includes(document.activeElement?.id)) render();
      }
      toast(synced ? 'Đã tạo & đồng bộ ' + questions.length + ' câu lên nhóm!' : 'Đã lưu trên máy. ' + (newQuiz.syncError || 'Đồng bộ nhóm chưa xác nhận.'));
    },
    'Kiểm tra đề trước khi xuất bản'
  );

  // Sync multi-lesson picker when subject changes + auto-fill title/date on file pick
  const formEl = dlg.querySelector('form');
  const sidSel = formEl.elements.sid;
  const createPickerApi = setupQuizMultiNotePicker(formEl.querySelector('#quizCreateLinksHost'), sid, initNids, initTid ? [initTid] : []);
  const fileIn = formEl.elements.quizFile;
  if (sidSel) {
    sidSel.onchange = () => createPickerApi.setSid(sidSel.value);
  }
  if (fileIn) {
    fileIn.onchange = () => {
      const f = fileIn.files?.[0];
      if (!f) return;
      const base = f.name.normalize('NFC').replace(/\.(docx|pdf|md|txt)$/i, '');
      if (formEl.elements.title && !formEl.elements.title.value.trim()) {
        formEl.elements.title.value = base;
      }
      // Auto-detect DDMMYYYY in filename like "20112026-HCC.docx"
      const m = base.match(/^(\d{2})(\d{2})(\d{4})\b/);
      if (m && formEl.elements.date) {
        const dStr = m[3] + '-' + m[2] + '-' + m[1];
        if (/^\d{4}-\d{2}-\d{2}$/.test(dStr)) formEl.elements.date.value = dStr;
      }
    };
  }
  const previewMdBtn = formEl.querySelector('#quizPreviewMdBtn');
  const mdPreviewBox = formEl.querySelector('#quizMdPreviewBox');
  if (previewMdBtn && mdPreviewBox) {
    previewMdBtn.onclick = async () => {
      const f = fileIn?.files?.[0];
      if (!f) return toast('Hãy chọn file Word, PDF hoặc Markdown ở mục 1 trước.');
      const statusEl = formEl.querySelector('#quizParseStatus');
      if (statusEl) { statusEl.hidden = false; statusEl.textContent = 'Đang chuyển ' + f.name + ' sang Markdown…'; }
      try {
        const md = await convertFileToMarkdown(f);
        mdPreviewBox.value = md;
        mdPreviewBox.dataset.originalPreview = md.trim();
        if (statusEl) statusEl.textContent = 'Đã chuyển xong sang Markdown (' + md.length + ' ký tự). Word vẫn được nhập từ cấu trúc gốc để giữ ảnh; sửa câu trong màn hình xem trước.';
      } catch (err) {
        toast(err?.message || 'Không chuyển được sang Markdown');
      }
    };
  }
}

// --- Helper: Renumber questions 1..N ---
function renumberQuizQuestions(qz) {
  if (!qz || !Array.isArray(qz.questions)) return;
  qz.questions.forEach((item, idx) => { item.num = idx + 1; });
}

// --- Modal: Full Question Editor (Stem, Images, A/B/C/D, Ref Answer, Source, Explanation, Delete) ---
function quizQuestionIssues(q) {
  return typeof quizImportIssues === 'function' ? quizImportIssues(q) : [];
}

function quizQuestionIssueNotice(q, idx, editable = false) {
  const issues = quizQuestionIssues(q);
  if (!issues.length) return '';
  return '<div class="q-import-warning" role="status"><b>⚠ Câu hỏi cần kiểm tra theo đề gốc</b>' +
    '<ul>' + issues.map(issue => '<li>' + esc(issue) + '</li>').join('') + '</ul>' +
    (editable ? btn('Sửa nội dung / hình minh họa', 'quizEditQMeta', idx, 'chip') : '') + '</div>';
}

function quizSourceNumber(q) {
  return q.sourceNum != null && q.sourceNum !== q.num ? ' · Câu gốc ' + esc(q.sourceNum) : '';
}

function applyQuizQuestionContentRepair(q, {stem, options, stemImages, reviewed = false}) {
  const stemText = String(stem || '').trim();
  if (!stemText) throw new Error('Vui lòng nhập nội dung câu hỏi.');
  const nextOptions = Object.fromEntries(quizOptionKeys({options}).map(letter => [letter, String(options?.[letter] || '').trim()]));
  const nextImages = Array.isArray(stemImages) ? [...stemImages] : [];
  if (q.selected && !q.groupAnswerNeedsReview && ((q.stem || '') !== stemText || quizOptionKeys({options:{...q.options,...nextOptions}}).some(letter => (q.options?.[letter] || '') !== (nextOptions[letter]||'')) || JSON.stringify(q.stemImages || []) !== JSON.stringify(nextImages))) {
    q.groupAnswerNeedsReview = true;
    q.groupAnswerBeforeRepair = {selected:q.selected, optionText:choiceText(q,q.selected), confidence:q.confidence || ''};
  }
  q.stem = stemText;
  q.options = nextOptions;
  q.stemImages = nextImages;
  if (reviewed) {
    q.importIssues = [];
    q.importReviewedAt = new Date().toISOString();
  }
  return q;
}

function openEditQuizQuestionModal(quizId, qIdx, opts = {}) {
  const qz = quizById(quizId);
  if (!qz) return;
  if (!Array.isArray(qz.questions)) qz.questions = [];
  const isNew = !!opts.isNew;
  const returnToManager = !!opts.returnToManager;
  // Before personal completion, allow only flagged content repairs; do not expose the reference answer or explanation.
  const repairOnly = qz.personalFirst && !pqCanReview(qz);
  if (repairOnly && isNew) return toast('Chỉ được sửa câu hỏi báo lỗi trước khi hoàn thành bộ đề cá nhân.');
  const q = isNew
    ? {
        id: 'q_' + uid(),
        num: qz.questions.length + 1,
        stem: '',
        options: { A: '', B: '', C: '', D: '' },
        refAnswer: '',
        source: qz.sourceFileName || '',
        selected: '',
        confidence: '',
        explanationHtml: '',
        stemImages: [],
        updatedBy: getMemberName()
      }
    : qz.questions[qIdx];
  if (!q) return;
  const issues = quizQuestionIssues(q);
  if (repairOnly && !issues.length) return toast('Câu này chưa được đánh dấu lỗi. Hãy hoàn thành bộ đề cá nhân trước khi chỉnh sửa toàn bộ.');

  let stemImgs = Array.isArray(q.stemImages) ? [...q.stemImages] : [];
  const titleText = isNew
    ? ('Thêm câu hỏi mới · Câu ' + (qz.questions.length + 1))
    : ('Chỉnh sửa câu hỏi · Câu ' + q.num);

  const refChipsHtml = quizOptionKeys(q).map(L =>
    '<button type="button" class="chip q-ref-chip ' + (refLetters(q.refAnswer).includes(L) ? 'on' : '') + '" data-qrefpick="' + L + '">' + L + '</button>'
  ).join('');

  form(
    titleText,
    (issues.length ? quizQuestionIssueNotice(q, qIdx) + '<p class="muted">Đối chiếu file gốc; giữ nguyên thứ tự A–D và câu hỏi này để không làm mất lịch sử bài làm.</p>' : '') +
    '<label>Nội dung câu hỏi *</label>' +
    '<textarea name="stem" id="modalQuizStem" rows="3" required placeholder="Nhập nội dung câu hỏi…">' + esc(q.stem || '') + '</textarea>' +
    '<div class="q-stem-img-mgr">' +
      '<div class="spread" style="margin-bottom:6px"><label style="margin:0">Hình minh họa đề bài (CT, X-quang, sơ đồ…)</label>' +
      '<button type="button" class="chip img-add-btn lib-q-tool-btn" id="modalAddStemImgBtn">' + ic('image') + '<span>Thêm ảnh đề bài</span></button></div>' +
      '<div id="modalStemImgsList" class="q-stem-img-list"></div>' +
      '<input hidden style="display:none" type="file" id="modalStemImgInput" accept="image/*" multiple>' +
    '</div>' +
    '<div class="q-opts-edit-grid">' +
      quizOptionKeys(q).map(L =>
        '<div><label>Đáp án ' + L + '</label><input name="opt' + L + '" value="' + esc(q.options?.[L] || '') + '" placeholder="Nhập phương án ' + L + '…"></div>'
      ).join('') +
    '</div>' +
    (repairOnly ? '' : '<div class="two">' +
      '<div>' +
        '<label>Đáp án tham khảo (chọn đủ các đáp án đúng, ví dụ B/C)</label>' +
        '<div class="q-ref-pick-row">' +
          '<input name="refAnswer" id="modalQuizRefInp" value="' + esc(q.refAnswer || '') + '" placeholder="A, B, C, D…">' +
          '<div class="q-ref-chips">' + refChipsHtml + '</div>' +
        '</div>' +
      '</div>' +
      field('Nguồn tham khảo (Tên file / Đề)', 'source', q.source || qz.sourceFileName || '') +
    '</div>' +
    '<label>Giải thích chi tiết (hỗ trợ chèn ảnh &amp; dán Ctrl+V)</label>' +
    '<div class="editbar event-editbar">' +
      Object.entries({ bold: 'Đậm', italic: 'Nghiêng', mark: 'Tô sáng', insertUnorderedList: 'Danh sách', image: ic('image') + '<span>Thêm ảnh</span>' })
        .map(([k, l]) => '<button type="button" class="' + (k === 'image' ? 'img-add-btn lib-q-tool-btn' : '') + '" data-qfmt="' + k + '">' + l + '</button>').join('') +
    '</div>' +
    '<div id="modalQuizExpl" class="study-editor" contenteditable="true" data-placeholder="Nhập giải thích, dán ảnh (Ctrl+V) hoặc bấm Thêm ảnh…">' + renderExplHtmlForView(q.explanationHtml || '') + '</div>' +
    '<input hidden style="display:none" type="file" id="modalQuizImg" accept="image/*" multiple>') +
    (issues.length ? '<label class="q-import-review-checkbox"><input type="checkbox" name="importReviewed" value="yes"> Tôi đã đối chiếu đề gốc, sửa nội dung và kiểm tra đủ hình minh họa. Xóa các cảnh báo trích xuất đã xử lý (cảnh báo chưa đạt vẫn hiển thị).</label>' : '') +
    (!repairOnly && !isNew && qz.questions.length > 1
      ? '<div class="q-edit-danger-row"><button type="button" class="link q-del-btn" id="modalDelQuestionBtn">🗑 Xóa câu hỏi này khỏi bộ đề</button></div>'
      : ''),
    async v => {
      applyQuizQuestionContentRepair(q, {stem:v.stem, options:Object.fromEntries(quizOptionKeys(q).map(l=>[l,(v['opt'+l]||'').trim()])), stemImages:stemImgs, reviewed:issues.length > 0 && v.importReviewed === 'yes'});
      if (!repairOnly) {
        q.source = (v.source || '').trim();
        q.refAnswer = (v.refAnswer || '').trim().toUpperCase();
        q.explanationHtml = clean($('#modalQuizExpl')?.innerHTML || '');
      }
      q.updatedBy = getMemberName();
      if (isNew) {
        qz.questions.push(q);
        renumberQuizQuestions(qz);
        quizState.qIdx = qz.questions.length - 1;
      }
      await saveQuizSet(qz, false);
      if (returnToManager) {
        openManageQuizQuestionsModal(qz.id);
      } else {
        dlg.close();
        render();
      }
    },
    isNew ? 'Thêm câu & Đồng bộ nhóm' : 'Lưu & Đồng bộ nhóm'
  );

  // Render & manage stem images
  const imgListEl = $('#modalStemImgsList');
  const stemImgIn = $('#modalStemImgInput');
  const addStemBtn = $('#modalAddStemImgBtn');
  const renderStemImgs = () => {
    if (!imgListEl) return;
    if (!stemImgs.length) {
      imgListEl.innerHTML = '<small class="muted">Chưa có hình minh họa cho đề bài này.</small>';
      return;
    }
    imgListEl.innerHTML = stemImgs.map((s, i) =>
      '<div class="q-stem-thumb"><img src="' + esc(s) + '" alt="Ảnh ' + (i + 1) + '"><button type="button" class="q-stem-thumb-del" data-rm-simg="' + i + '" title="Xóa ảnh">✕</button></div>'
    ).join('');
  };
  renderStemImgs();
  if (imgListEl) {
    imgListEl.onclick = ev => {
      const rm = ev.target.closest('[data-rm-simg]');
      if (!rm) return;
      stemImgs.splice(Number(rm.dataset.rmSimg), 1);
      renderStemImgs();
    };
  }
  if (addStemBtn && stemImgIn) {
    addStemBtn.onclick = () => stemImgIn.click();
    stemImgIn.onchange = async ev => {
      const files = [...(ev.target.files || [])];
      for (const f of files) {
        try {
          const dataUrl = await new Promise((ok, no) => {
            const fr = new FileReader();
            fr.onload = () => ok(fr.result);
            fr.onerror = no;
            fr.readAsDataURL(f);
          });
          const comp = await compressDataUrl(dataUrl, 960, 0.78);
          stemImgs.push(comp);
        } catch {}
      }
      ev.target.value = '';
      renderStemImgs();
    };
  }

  // Quick-pick reference answer chips
  const refInp = $('#modalQuizRefInp');
  const syncRefChips = () => {
    const active = refLetters(refInp?.value || '');
    dlg.querySelectorAll('[data-qrefpick]').forEach(ch => {
      ch.classList.toggle('on', active.includes(ch.dataset.qrefpick));
    });
  };
  if (refInp) refInp.oninput = syncRefChips;
  dlg.querySelectorAll('[data-qrefpick]').forEach(ch => {
    ch.onclick = () => {
      if (!refInp) return;
      const L = ch.dataset.qrefpick;
      const cur = refLetters(refInp.value);
      const next = cur.includes(L) ? cur.filter(x => x !== L) : [...cur, L].sort();
      refInp.value = next.join('/');
      syncRefChips();
    };
  });

  // Delete question button
  const delBtn = $('#modalDelQuestionBtn');
  if (delBtn) {
    delBtn.onclick = async () => {
      if (qz.questions.length <= 1) return toast('Bộ đề cần có ít nhất 1 câu hỏi.');
      if (!confirm('Xóa Câu ' + q.num + ' khỏi bộ đề “' + qz.title + '”?')) return;
      qz.questions.splice(qIdx, 1);
      renumberQuizQuestions(qz);
      quizState.qIdx = Math.max(0, Math.min(quizState.qIdx, qz.questions.length - 1));
      await saveQuizSet(qz, false);
      if (returnToManager) {
        openManageQuizQuestionsModal(qz.id);
      } else {
        dlg.close();
        render();
      }
    };
  }

  // Explanation rich-text toolbar & image paste
  const ed = $('#modalQuizExpl'), bar = dlg.querySelector('.event-editbar'), imgIn = $('#modalQuizImg');
  if (bar) {
    bar.onmousedown = ev => ev.preventDefault();
    bar.onclick = ev => {
      const b = ev.target.closest('[data-qfmt]');
      if (!b) return;
      const k = b.dataset.qfmt;
      if (k === 'image') { imgIn?.click(); return; }
      ed?.focus();
      const cmds = { mark: ['hiliteColor', '#ffeb98'] };
      const [cmd, val] = cmds[k] || [k, null];
      document.execCommand(cmd, false, val);
    };
  }
  if (imgIn) {
    imgIn.onchange = async ev => {
      await insertEditorImages(ed, [...ev.target.files]);
      ev.target.value = '';
    };
  }
  if (ed) bindRichImagePaste(ed);
}

// --- Patch existing quiz explanations/sources/refAnswers from .md / .docx / .pdf without losing group selections ---
async function patchQuizExplanationsFromFile(qz, file) {
  if (!qz || !file) return 0;
  const fileName = file.name.normalize('NFC');
  let parsed = [];
  if (fileName.toLowerCase().endsWith('.docx')) {
    try {
      const tableRes = await parseDocxTableQuiz(file);
      if (tableRes?.questions?.length) parsed = tableRes.questions;
    } catch {}
  }
  if (!parsed.length) {
    const md = await convertFileToMarkdown(file);
    parsed = parseQuestionsLocally(md, fileName);
  }
  if (!parsed.length) throw new Error('Không đọc được câu hỏi/chú thích từ file đã chọn.');

  let updated = 0;
  const normStem = s => normalize(String(s || '')).replace(/\s+/g, ' ').trim().slice(0, 90);
  for (let i = 0; i < qz.questions.length; i++) {
    const target = qz.questions[i];
    const tKey = normStem(target.stem);
    let src = parsed.find(p => normStem(p.stem) === tKey);
    if (!src && i < parsed.length) src = parsed[i];
    if (!src) continue;
    let changed = false;
    if (src.explanationHtml && src.explanationHtml !== target.explanationHtml) {
      target.explanationHtml = src.explanationHtml;
      changed = true;
    }
    if (src.source && (!target.source || target.source === qz.sourceFileName)) {
      target.source = src.source;
      changed = true;
    }
    if (src.refAnswer && !target.refAnswer) {
      target.refAnswer = src.refAnswer;
      changed = true;
    }
    if (normalizeQuizQuestionExplanation(target, qz.sourceFileName || '')) changed = true;
    if (changed) {
      target.updatedBy = getMemberName();
      updated++;
    }
  }
  return updated;
}

// Restore the original DOCX content into existing IDs only if every row can be matched.
// No positional-only fallback, no answer-key changes, no deletion of prior attempts.
function buildQuizSourceRepairPlan(qz, parsed) {
  const existing=qz?.questions||[];
  if(!existing.length||existing.length!==parsed.length)throw Error('Số câu không khớp ('+existing.length+' / '+parsed.length+'). Không sửa đề cũ để tránh ghép sai câu.');
  const norm=x=>String(x||'').normalize('NFC').replace(/[\*_`]/g,'').replace(/\s+/g,' ').trim().toLowerCase();
  const unmatched=[];
  existing.forEach((q,i)=>{
    const src=parsed[i], sameNum=q.sourceNum==null||src.sourceNum==null||Number(q.sourceNum)===Number(src.sourceNum);
    if(!sameNum||!norm(q.stem)||![norm(src.sourceStem||src.stem),norm(src.stem)].includes(norm(q.stem)))unmatched.push(i+1);
  });
  if(unmatched.length)throw Error('Không khớp nội dung ở câu '+unmatched.slice(0,12).join(', ')+(unmatched.length>12?'…':'')+'. Không tự động ghi đè; hãy chọn đúng Word gốc.');
  const next=structuredClone(qz);
  let imageCount=0, changed=0;
  next.questions.forEach((q,i)=>{
    const src=parsed[i], images=q.stemImages?.length?q.stemImages:(src.stemImages||[]);
    if(!q.stemImages?.length&&images.length)imageCount++;
    const before=JSON.stringify([q.stem,q.options,q.stemImages,q.importIssues,q.expectedOptionCount]);
    applyQuizQuestionContentRepair(q,{stem:src.stem,options:src.options,stemImages:images});
    q.sourceNum=src.sourceNum??q.sourceNum;q.sourceStem=src.sourceStem||src.stem;
    if(src.sourceSection)q.sourceSection=src.sourceSection;
    if(src.expectedOptionCount)q.expectedOptionCount=src.expectedOptionCount;
    q.importIssues=(src.importIssues||[]).filter(x=>!quizLegacyFallbackIssue(x));
    if(JSON.stringify([q.stem,q.options,q.stemImages,q.importIssues,q.expectedOptionCount])!==before)changed++;
  });
  return {quiz:next,changed,imageCount,flagged:next.questions.filter(q=>quizImportIssues(q).length).length};
}
function quizHasLegacyFallback(qz) {
  return (qz?.questions||[]).some(q=>(q.importIssues||[]).some(quizLegacyFallbackIssue));
}
function openRestoreQuizSourceModal(quizId) {
  const qz=quizById(quizId);
  if(!qz)return;
  const owner=currentUser?.id||'', originalStamp=qz.updatedAt;
  form('Khôi phục từ Word gốc',
    '<p>Chọn đúng tài liệu Word đã dùng để tạo đề. Hệ thống sẽ tự đối chiếu toàn bộ câu, khôi phục tình huống, phương án và hình bị thiếu. Giữ ID, đáp án tham khảo, giải thích và lịch sử đã làm. Hình đã thêm thủ công được giữ.</p>'+
    '<label>File Word gốc<input type="file" name="restoreFile" accept=".docx" required></label>'+
    '<p id="quizRestoreStatus" class="muted"></p>',
    async (v,f)=>{
      const file=f.elements.restoreFile.files?.[0];
      if(!file||!/\.docx$/i.test(file.name))throw Error('Hãy chọn file .docx gốc.');
      const status=f.querySelector('#quizRestoreStatus');
      const parsed=await parseDocxTableQuiz(file,msg=>{status.textContent=msg;});
      if(!parsed?.questions?.length)throw Error('Không đọc được cấu trúc đề Word.');
      const live=quizById(quizId);
      if(!live||live.updatedAt!==originalStamp||(currentUser?.id||'')!==owner)throw Error('Bộ đề hoặc tài khoản đã thay đổi. Hãy mở lại chức năng khôi phục.');
      const plan=buildQuizSourceRepairPlan(live,parsed.questions);
      if(!confirm('Khớp '+parsed.questions.length+' câu. Sửa '+plan.changed+' câu, thêm hình cho '+plan.imageCount+' câu, còn '+plan.flagged+' câu cần kiểm tra. Tiếp tục lưu cùng ID và lịch sử cũ?'))return;
      if(quizById(quizId)?.updatedAt!==originalStamp||(currentUser?.id||'')!==owner)throw Error('Bộ đề đã thay đổi. Hãy thử lại.');
      await saveQuizSet(plan.quiz,false);dlg.close();render();
      toast('Đã khôi phục '+plan.changed+' câu · thêm hình cho '+plan.imageCount+' câu · '+plan.flagged+' cảnh báo.');
    },'Đối chiếu và khôi phục');
}

// --- Modal: Manage & Edit All Questions in a Quiz Set ---
function openManageQuizQuestionsModal(quizId, searchQuery = '') {
  const qz = quizById(quizId);
  if (!qz) return;
  if (!Array.isArray(qz.questions)) qz.questions = [];

  // Restricted manager: never display references, explanations, exports, or destructive controls before completion.
  if (qz.personalFirst && !pqCanReview(qz)) {
    const problems = qz.questions.map((q, idx) => ({q, idx})).filter(({q}) => quizQuestionIssues(q).length);
    modal('Kiểm tra câu hỏi báo lỗi', '<p class="muted">Có ' + problems.length + ' câu cần đối chiếu đề gốc. Việc sửa giữ nguyên định danh và lịch sử bài làm cá nhân.</p>' + btn('Khôi phục từ Word gốc','quizRestoreSource',qz.id,'chip') +
      '<div class="q-mgr-list">' + problems.map(({q, idx}) => '<div class="q-mgr-item"><div class="q-mgr-item-main"><b>Câu ' + q.num + quizSourceNumber(q) + '</b><div class="q-mgr-stem">' + esc((q.stem || '').slice(0,160)) + '</div>' + quizQuestionIssueNotice(q,idx) + '</div><button type="button" class="chip" data-qrepair-edit="' + idx + '">Sửa</button></div>').join('') + '</div>' +
      btn('Xong', 'close', '', 'primary'));
    dlg.querySelectorAll('[data-qrepair-edit]').forEach(b => b.onclick = () => openEditQuizQuestionModal(qz.id,Number(b.dataset.qrepairEdit),{returnToManager:true}));
    return;
  }

  modal(
    'Chỉnh sửa bộ câu hỏi · ' + qz.questions.length + ' câu',
    '<div class="q-mgr-top">' +
      '<div class="q-mgr-title-row">' +
        '<input id="qMgrTitleInp" value="' + esc(qz.title || '') + '" placeholder="Tên bộ đề ôn tập…">' +
        '<button type="button" class="chip" id="qMgrSaveTitleBtn">Lưu tên bộ đề</button>' +
      '</div>' +
      '<div class="q-mgr-bar">' +
        '<input id="qMgrSearchInp" type="search" value="' + esc(searchQuery) + '" placeholder="Tìm theo số câu, nội dung hoặc đáp án…">' +
        '<button type="button" class="primary" id="qMgrAddBtn">+ Thêm câu hỏi</button>' +
      '</div>' +
      '<div class="row" style="margin-top:8px;flex-wrap:wrap;gap:6px">' +
        btn('Khôi phục từ Word gốc','quizRestoreSource',qz.id,'chip') +
        '<button type="button" class="chip" id="qMgrRepairExplBtn">↻ Chuẩn hóa chú thích tất cả câu</button>' +
        '<button type="button" class="chip" id="qMgrPatchExplBtn">📥 Vá chú thích từ .md / Word</button>' +
        '<button type="button" class="chip" id="qMgrExportMdBtn">⬇ Xuất .md</button>' +
        '<input hidden style="display:none" type="file" id="qMgrPatchFileIn" accept=".md,.docx,.pdf,.txt">' +
      '</div>' +
    '</div>' +
    '<div id="qMgrList" class="q-mgr-list"></div>' +
    '<div class="actions" style="margin-top:12px">' +
      '<button type="button" class="primary" id="qMgrDoneBtn">Xong</button>' +
    '</div>'
  );

  const listEl = $('#qMgrList');
  const searchEl = $('#qMgrSearchInp');
  const titleEl = $('#qMgrTitleInp');

  const renderMgrList = () => {
    if (!listEl) return;
    const nq = normalize(searchEl?.value || '');
    const items = qz.questions.map((q, idx) => ({ q, idx })).filter(({ q }) => {
      if (!nq) return true;
      const hay = normalize(['cau ' + q.num, q.stem, q.options?.A, q.options?.B, q.options?.C, q.options?.D, q.refAnswer, q.source].join(' '));
      return hay.includes(nq);
    });
    if (!items.length) {
      listEl.innerHTML = '<div class="muted" style="padding:18px;text-align:center">Không tìm thấy câu hỏi phù hợp.</div>';
      return;
    }
    listEl.innerHTML = items.map(({ q, idx }) => {
      const optCount = quizOptionKeys(q).filter(L => (q.options?.[L] || '').trim()).length;
      const imgCount = (q.stemImages || []).length;
      return '<div class="q-mgr-item">' +
        '<div class="q-mgr-item-main">' +
          '<div class="q-mgr-meta">' +
            '<span class="badge">Câu ' + q.num + quizSourceNumber(q) + '</span>' +
            (q.refAnswer ? '<span class="q-badge q-sure">ĐA: ' + esc(q.refAnswer) + '</span>' : '<span class="q-badge">Chưa có ĐA</span>') +
            '<small class="muted">' + optCount + ' phương án' + (imgCount ? ' · ' + imgCount + ' ảnh' : '') + '</small>' +
          '</div>' +
          '<div class="q-mgr-stem">' + esc((q.stem || '').slice(0, 160)) + ((q.stem || '').length > 160 ? '…' : '') + '</div>' + quizQuestionIssueNotice(q, idx) +
        '</div>' +
        '<div class="q-mgr-acts">' +
          '<button type="button" class="chip" data-qm-edit="' + idx + '" title="Chỉnh sửa câu này">✏️ Sửa</button>' +
          '<button type="button" class="chip" data-qm-up="' + idx + '" ' + (idx === 0 ? 'disabled' : '') + ' title="Đưa lên">↑</button>' +
          '<button type="button" class="chip" data-qm-down="' + idx + '" ' + (idx === qz.questions.length - 1 ? 'disabled' : '') + ' title="Đưa xuống">↓</button>' +
          (qz.questions.length > 1 ? '<button type="button" class="chip q-del-chip" data-qm-del="' + idx + '" title="Xóa câu">✕</button>' : '') +
        '</div>' +
      '</div>';
    }).join('');
  };

  renderMgrList();
  if (searchEl) searchEl.oninput = renderMgrList;

  const saveTitleBtn = $('#qMgrSaveTitleBtn');
  if (saveTitleBtn && titleEl) {
    saveTitleBtn.onclick = async () => {
      const t = titleEl.value.trim();
      if (!t) return toast('Tên bộ đề không được để trống.');
      qz.title = t;
      await saveQuizSet(qz, false);
      render();
    };
  }

  const addBtn = $('#qMgrAddBtn');
  if (addBtn) {
    addBtn.onclick = () => openEditQuizQuestionModal(qz.id, qz.questions.length, { isNew: true, returnToManager: true });
  }

  const repairBtn = $('#qMgrRepairExplBtn');
  if (repairBtn) {
    repairBtn.onclick = async () => {
      const n = repairQuizExplanations(qz);
      if (n > 0) {
        await saveQuizSet(qz, false);
        openManageQuizQuestionsModal(qz.id, searchEl?.value || '');
        render();
        toast('Đã chuẩn hóa chú thích cho ' + n + ' câu hỏi!');
      } else {
        toast('Tất cả chú thích trong bộ đề này đều đã sạch.');
      }
    };
  }

  const exportMdBtn = $('#qMgrExportMdBtn');
  if (exportMdBtn) exportMdBtn.onclick = () => downloadQuizMarkdown(qz);

  const patchBtn = $('#qMgrPatchExplBtn');
  const patchIn = $('#qMgrPatchFileIn');
  if (patchBtn && patchIn) {
    patchBtn.onclick = () => patchIn.click();
    patchIn.onchange = async ev => {
      const f = ev.target.files?.[0];
      if (!f) return;
      try {
        const updated = await patchQuizExplanationsFromFile(qz, f);
        await saveQuizSet(qz, false);
        openManageQuizQuestionsModal(qz.id, searchEl?.value || '');
        render();
        toast('Đã vá chú thích cho ' + updated + '/' + qz.questions.length + ' câu & giữ nguyên đáp án đã chọn!');
      } catch (err) {
        toast(err?.message || 'Không vá được chú thích từ file');
      } finally {
        ev.target.value = '';
      }
    };
  }

  const doneBtn = $('#qMgrDoneBtn');
  if (doneBtn) {
    doneBtn.onclick = () => { dlg.close(); render(); };
  }

  if (listEl) {
    listEl.onclick = async ev => {
      const editBtn = ev.target.closest('[data-qm-edit]');
      if (editBtn) {
        openEditQuizQuestionModal(qz.id, Number(editBtn.dataset.qmEdit), { returnToManager: true });
        return;
      }
      const upBtn = ev.target.closest('[data-qm-up]');
      if (upBtn) {
        const i = Number(upBtn.dataset.qmUp);
        if (i > 0) {
          [qz.questions[i - 1], qz.questions[i]] = [qz.questions[i], qz.questions[i - 1]];
          renumberQuizQuestions(qz);
          await saveQuizSet(qz, true);
          renderMgrList();
        }
        return;
      }
      const downBtn = ev.target.closest('[data-qm-down]');
      if (downBtn) {
        const i = Number(downBtn.dataset.qmDown);
        if (i < qz.questions.length - 1) {
          [qz.questions[i], qz.questions[i + 1]] = [qz.questions[i + 1], qz.questions[i]];
          renumberQuizQuestions(qz);
          await saveQuizSet(qz, true);
          renderMgrList();
        }
        return;
      }
      const delBtn = ev.target.closest('[data-qm-del]');
      if (delBtn) {
        const i = Number(delBtn.dataset.qmDel);
        if (qz.questions.length <= 1) return toast('Bộ đề cần có ít nhất 1 câu hỏi.');
        if (!confirm('Xóa Câu ' + qz.questions[i].num + ' khỏi bộ đề?')) return;
        qz.questions.splice(i, 1);
        renumberQuizQuestions(qz);
        quizState.qIdx = Math.max(0, Math.min(quizState.qIdx, qz.questions.length - 1));
        await saveQuizSet(qz, false);
        openManageQuizQuestionsModal(qz.id, searchEl?.value || '');
      }
    };
  }
}

// --- Screen 1: Overview List of Shared Quizzes + Search & Multi-Lesson Filter ---
if(typeof document!=='undefined'&&document.addEventListener){
  document.addEventListener('click',event=>{
    const button=event.target.closest?.('[data-quiz-options]');
    if(!button)return;
    const panel=button.closest('.quiz-actions').querySelector('.quiz-option-panel');
    panel.hidden=!panel.hidden;
    button.setAttribute('aria-expanded',String(!panel.hidden));
  });
  document.addEventListener('keydown',event=>{
    if(event.key!=='Escape')return;
    const card=event.target.closest?.('.quiz-actions');
    const button=card?.querySelector('[data-quiz-options][aria-expanded="true"]');
    if(!button)return;
    event.preventDefault();
    button.click();
    button.focus({preventScroll:true});
  });
}

function quizCardActions(qz,st){
  const panelId='quiz-options-'+encodeURIComponent(qz.id);
  const icon=path=>'<svg aria-hidden="true" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="'+path+'"/></svg>';
  const pending=quizPendingLocal(qz);
  const retry=pending||(!qz.shared&&qz.userId===currentUser?.id);
  const author=esc(qz.createdBy||'Thành viên');
  const primary=qz.personalFirst?'Vào bộ đề':qz.completed?'Làm lại':st.answered?'Tiếp tục':'Làm bài';
  const lookup=qz.personalFirst?'<button type="button" data-study-search="'+esc(qz.id)+'">Tìm trong đề</button>':
    btn('Tìm &amp; kết quả','quizResult',qz.id);
  return '<footer class="quiz-actions">'+
    '<div class="quiz-status"><small class="muted" role="status" aria-atomic="true">'+
      (pending?'Chờ đồng bộ':qz.shared?'Nhóm':'Trên máy')+' · '+author+'</small>'+
      (retry?btn('Đồng bộ lại','quizRetryUpload',qz.id,'link'):'')+'</div>'+
    '<div class="quiz-action-pair">'+btn(primary,'quizOpen',qz.id,'primary')+lookup+'</div>'+
    '<div class="quiz-action-pair quiz-secondary">'+
      btn(icon('M3 7h17m-4-4 4 4-4 4M21 17H4m4-4-4 4 4 4')+'Đổi chế độ','quizChangeMode',qz.id)+
      '<button type="button" data-quiz-options aria-expanded="false" aria-controls="'+panelId+'">Tùy chọn'+icon('M6 9l6 6 6-6')+'</button></div>'+
    '<div class="quiz-option-panel" id="'+panelId+'" hidden>'+btn('Gắn bài','quizEditLinks',qz.id)+
      (canDeleteQuiz(qz)?btn('Xóa đề','quizDelete',qz.id,'link'):'')+'</div></footer>';
}

function renderQuizListScreen() {
  const all = allQuizzes();
  const nq = normalize(quizState.query || '');
  const usedNoteIds = new Set();
  const usedTagsMap = new Map();
  for (const q of all) {
    quizNoteIds(q).forEach(id => usedNoteIds.add(id));
    String(q.tags || '').split(/[,;]+/).map(s => s.trim()).filter(Boolean).forEach(t => {
      const k = normalize(t);
      if (!usedTagsMap.has(k)) usedTagsMap.set(k, { label: t, count: 0 });
      usedTagsMap.get(k).count++;
    });
  }
  const linkedNoteOpts = [...usedNoteIds]
    .map(id => note(id))
    .filter(Boolean)
    .filter(n => !quizState.subFilter || n.sid === quizState.subFilter)
    .sort((a, b) => (a.order || 999) - (b.order || 999))
    .map(n => [n.id, (n.order ? n.order + '. ' : '') + n.name]);

  const filtered = all.filter(qz => {
    if (quizState.subFilter && qz.sid !== quizState.subFilter) return false;
    const nids = quizNoteIds(qz);
    if (quizState.noteFilter && !nids.includes(quizState.noteFilter)) return false;
    if (quizState.tagFilter) {
      const tList = String(qz.tags || '').split(/[,;]+/).map(s => normalize(s.trim())).filter(Boolean);
      if (!tList.includes(quizState.tagFilter)) return false;
    }
    if (!nq) return true;
    const linkedNames = nids.map(id => note(id)?.name || '').join(' ');
    return normalize([qz.title, sub(qz.sid).name, linkedNames, qz.tags, qz.sourceFileName, qz.createdBy].join(' ')).includes(nq);
  });

  const configured = isSbConfigured(getSbConfig());
  const syncLabel = !configured
    ? '○ Chưa cấu hình Supabase'
    : (!currentUser ? '○ Đăng nhập để đồng bộ nhóm' : '● Đã đồng bộ ' + sharedQuizzes.length + ' bộ đề nhóm');

  const cardsHtml = filtered.length
    ? '<div class="quiz-cards">' + filtered.map(qz => {
        const st = quizStats(qz);
        const pct = st.total ? Math.round(st.answered * 100 / st.total) : 0;
        const nids = quizNoteIds(qz);
        const linkedNotes = nids.map(id => note(id)).filter(Boolean);
        const qTags = String(qz.tags || '').split(/[,;]+/).map(s => s.trim()).filter(Boolean);
        return '<article class="card quiz-set-card">' +
          '<div class="spread"><span class="badge">' + esc(sub(qz.sid).name) + '</span><small>' + fmt(qz.date) + '</small></div>' +
          '<h3 style="margin:8px 0 4px">' + esc(qz.title) + '</h3>' +
          (qz.personalFirst ? '<span class="badge">Làm đề cá nhân trước</span>' : '') +
          (linkedNotes.length
            ? '<div class="qz-link-chips">' + linkedNotes.map(ln => '<button type="button" class="link quiz-lib-link" data-a="note" data-id="' + esc(ln.id) + '">🔗 ' + esc(ln.name) + '</button>').join('') + '</div>'
            : (qz.sourceFileName?'<details class="quiz-source"><summary>Nguồn đề</summary><small>'+esc(qz.sourceFileName)+'</small></details>':'<small class="muted">Đề tổng hợp</small>')) +
          (qTags.length ? '<div class="qz-link-chips">' + qTags.map(t => '<button type="button" class="chip qz-tag-chip" data-a="quizTagFilter" data-id="' + esc(normalize(t)) + '">🏷 ' + esc(t) + '</button>').join('') + '</div>' : '') +
          '<div class="quiz-mini-stats">' +
            '<span class="q-badge q-sure">✓ ' + st.sure + ' Chắc chắn</span>' +
            '<span class="q-badge q-unsure">? ' + st.unsure + ' Không chắc</span>' +
            '<span class="q-badge q-disputed">⚡ ' + st.disputed + ' Tranh cãi</span>' +
          '</div>' +
          '<div class="spread" style="margin-top:6px"><small>Đã chọn <b>' + st.answered + '/' + st.total + '</b> câu' + (st.withRef ? ' · Khớp tham khảo ' + st.correct + '/' + st.withRef : '') + '</small><small>' + pct + '%</small></div>' +
          progress(pct) +
          quizCardActions(qz,st) +
        '</article>';
      }).join('') + '</div>'
    : '<div class="card">' + empty((quizState.query || quizState.noteFilter || quizState.tagFilter || quizState.subFilter) ? 'Không tìm thấy bộ đề phù hợp với bộ lọc hiện tại.' : 'Chưa có bộ đề trắc nghiệm nào. Bấm “+ Tạo bộ đề ôn tập” để tải file Word 4 cột hoặc PDF lên — hệ thống sẽ tự tạo giao diện cho cả nhóm cùng làm!') + '</div>';

  const hasFilters = Boolean(quizState.subFilter || quizState.noteFilter || quizState.tagFilter || quizState.query);
  const tagChipsHtml = usedTagsMap.size
    ? '<div class="filters" style="margin:8px 0 0"><span class="muted" style="font-size:12px;align-self:center">🏷 Nhãn:</span>' + [...usedTagsMap.entries()].map(([k, v]) => btn(esc(v.label) + ' (' + v.count + ')' + (quizState.tagFilter === k ? ' ×' : ''), 'quizTagFilter', k, 'chip ' + (quizState.tagFilter === k ? 'on' : ''))).join('') + '</div>'
    : '';

  return head(
    'Trung tâm ôn tập',
    'Tải file Markdown (.md chuẩn MarkItDown), Word bảng 4 cột hoặc PDF — tự động tách câu hỏi, gắn nhiều bài học & đồng bộ nhóm.',
    '<div class="row"><button type="button" data-study-search>Tìm câu hỏi và đáp án</button>' + btn('↻ Chuẩn hóa chú thích', 'quizRepairAll') + btn('↻ Đồng bộ', 'quizSync') + btn('+ Tạo bộ đề ôn tập', 'quizCreate', '', 'primary') + '</div>'
  ) +
  '<div class="card" style="padding:14px 18px;margin-bottom:16px">' +
    '<div class="spread row" style="margin-bottom:10px">' +
      '<span class="sync-pill ' + ((configured && currentUser) ? '' : 'off') + '">' + syncLabel + '</span>' +
      (hasFilters ? btn('✕ Bỏ bộ lọc', 'quizClearFilters', '', 'chip filter-clear-btn') : '') +
    '</div>' +
    '<div class="quiz-filter-row">' +
      '<input id="quizListSearch" type="search" placeholder="🔍 Tìm tên đề, bài học liên kết, nhãn, người tạo…" value="' + esc(quizState.query || '') + '">' +
      '<select id="quizNoteFilterSelect" aria-label="Lọc theo bài học đã gắn">' + opts([['', '📚 Tất cả bài học đã gắn (' + all.length + ' đề)'], ...linkedNoteOpts], quizState.noteFilter || '') + '</select>' +
    '</div>' +
    '<div class="filters" style="margin:8px 0 0">' + [['', 'Tất cả môn'], ...pairs(S.subjects)].map(([id, t]) => btn(esc(t), 'quizSubFilter', id, 'chip ' + (quizState.subFilter === id ? 'on' : ''))).join('') + '</div>' +
    tagChipsHtml +
  '</div>' +
  cardsHtml;
}

// --- Screen 2: Quiz Taking View (Matching Approved Mockup 2 + Embedded Stem Images) ---
function renderQuizTakeScreen(qz) {
  const qs = qz.questions || [];
  if (!qs.length) {
    quizState.mode = 'list';
    return renderQuizListScreen();
  }
  quizState.qIdx = Math.max(0, Math.min(quizState.qIdx, qs.length - 1));
  const q = qs[quizState.qIdx];
  const st = quizStats(qz);
  const linkedList = quizNoteIds(qz).map(id => note(id)).filter(Boolean);
  const refs = refLetters(q.refAnswer);

  const gridHtml = qs.map((item, idx) => {
    const cls = [
      'q-pill',
      item.confidence ? (CONF_META[item.confidence]?.cls || '') : (item.selected ? 'q-picked' : ''),
      idx === quizState.qIdx ? 'q-cur' : '',
      quizQuestionIssues(item).length || item.groupAnswerNeedsReview ? 'q-import-flagged' : ''
    ].filter(Boolean).join(' ');
    return '<button type="button" class="' + cls + '" data-a="quizJump" data-id="' + idx + '">' + item.num + ' · ' + esc(item.selected || '–') + (quizQuestionIssues(item).length || item.groupAnswerNeedsReview ? ' ⚠' : '') + '</button>';
  }).join('');

  const stemImgsHtml = (q.stemImages && q.stemImages.length)
    ? '<div class="q-stem-imgs">' + q.stemImages.map((src, i) => '<img src="' + esc(src) + '" alt="Hình câu ' + q.num + '" data-a="quizZoomImg" data-id="' + i + '" title="Bấm để phóng to ảnh">').join('') + '</div>'
    : '';

  const optsHtml = quizOptionKeys(q).map(letter => {
    const text = q.options?.[letter] || '';
    if (!text) return '';
    const isSel = !q.groupAnswerNeedsReview && choiceLetters(q.selected).includes(letter);
    const isRef = quizState.showRef && refs.includes(letter);
    return '<button type="button" class="q-opt ' + (isSel ? 'on' : '') + (isRef ? ' is-ref' : '') + '" aria-pressed="' + isSel + '" data-a="quizSelectOpt" data-id="' + letter + '">' +
      '<span class="q-letter">' + letter + '</span>' +
      '<span class="q-opt-text" data-pq-field="' + letter + '">' + pqMarkedText(text,q.groupHighlight,letter) + '</span>' +
      (isRef ? '<span class="q-ref-tag">Đáp án tham khảo</span>' : '') +
      (qz.personalFirst ? pqBubbles(qz, q, letter) : '') +
    '</button>';
  }).join('');

  const confHtml = ['sure', 'unsure', 'disputed'].map(cKey => {
    const cm = CONF_META[cKey];
    const active = q.confidence === cKey;
    return '<button type="button" class="q-conf-btn ' + cm.cls + (active ? ' active' : '') + '" data-a="quizSetConf" data-id="' + cKey + '">' + cm.icon + ' ' + cm.label + '</button>';
  }).join('');

  const refBanner = '<div class="q-source-banner">' +
    '<span>📄 <b>Nguồn:</b> ' + esc(q.source || qz.sourceFileName || 'Chưa ghi nguồn') +
    ' &nbsp;·&nbsp; <b>Đáp án tham khảo:</b> ' +
    (quizState.showRef
      ? (q.refAnswer ? '<b class="q-ref-val">' + esc(q.refAnswer) + '</b>' : '<span class="muted">File chưa ghi đáp án</span>')
      : '<button type="button" class="link" data-a="quizToggleRef" style="padding:0">👁 Bấm để hiện</button>') +
    '</span>' +
    '<button type="button" class="link" data-a="quizEditQMeta" data-id="' + quizState.qIdx + '" style="padding:0">✎ Sửa nguồn / Đáp án</button>' +
  '</div>';

  return '<div class="quiz-topbar spread row">' +
    '<div class="row">' +
      btn('‹ Danh sách bộ đề', 'quizBack', '', 'link') +
      '<b>' + esc(qz.title) + '</b>' +
      '<span class="badge">' + esc(sub(qz.sid).name) + ' · ' + fmt(qz.date) + '</span>' +
      linkedList.map(ln => '<button type="button" class="chip" data-a="note" data-id="' + esc(ln.id) + '">🔗 ' + esc(ln.name) + '</button>').join('') +
    '</div>' +
    '<div class="row">' +
      '<button type="button" data-study-search>Tìm câu hỏi</button>' +
      btn('Đổi chế độ', 'quizChangeMode', qz.id) + btn('Gắn bài', 'quizEditLinks', qz.id) +
      btn('📋 Quản lý bộ câu', 'quizManageQs', qz.id) +
      btn(quizState.showRef ? '🙈 Ẩn đáp án tham khảo' : '👁 Hiện đáp án tham khảo', 'quizToggleRef') +
      btn('Lưu & Hoàn thành', 'quizFinish', qz.id, 'primary') +
    '</div>' +
  '</div>' +
  '<div class="quiz-layout">' +
    '<aside class="card quiz-nav-card">' +
      quizPanel(qz,st.answered,false) +
      '<div class="q-grid" id="quizPanelGrid" tabindex="0" role="region" aria-label="Danh sách câu chung">' + gridHtml + '</div>' +
      btn('+ Thêm câu', 'quizAddQ', qz.id, 'chip') +
      '<div class="q-legend">' +
        '<span><i class="lg-dot q-sure"></i>Chắc chắn (' + st.sure + ')</span>' +
        '<span><i class="lg-dot q-unsure"></i>Không chắc (' + st.unsure + ')</span>' +
        '<span><i class="lg-dot q-disputed"></i>Còn tranh cãi (' + st.disputed + ')</span>' +
        '<span><i class="lg-dot q-cur-dot"></i>Đang mở</span>' +
      '</div>' +
      '<small class="muted" style="display:block;margin-top:8px">Bấm một ô để nhảy tới câu đó. Mọi thay đổi tự động đồng bộ nhóm.</small></div>' +
    '</aside>' +
    '<div class="quiz-main-col">' +
      '<article class="card quiz-question-card">' +
        '<div class="spread row"><span class="q-eyebrow">Câu ' + q.num + '/' + st.total + quizSourceNumber(q) + ' · ' + esc(sub(qz.sid).name) + '</span><div class="row">' + (q.updatedBy ? '<small class="muted">Cập nhật: ' + esc(q.updatedBy) + '</small>' : '') + btn('✏️ Sửa câu hỏi', 'quizEditQMeta', quizState.qIdx, 'chip') + '</div></div>' +
        '<div class="pq-marker"><button type="button" data-pq-mark="add">Tô vàng cho nhóm</button><button type="button" data-pq-mark="clear">Xóa tô vàng câu này</button></div>' +
        '<h3 class="q-stem" data-pq-field="stem">' + pqMarkedText(q.stem,q.groupHighlight,'stem') + '</h3>' + quizQuestionIssueNotice(q,quizState.qIdx,true) +
        (q.groupAnswerNeedsReview ? '<div class="q-import-warning"><b>Nhóm đã trả lời phiên bản cũ.</b><p>Đáp án cũ: '+esc(q.groupAnswerBeforeRepair?.selected || q.selected)+' · '+esc(q.groupAnswerBeforeRepair?.optionText || '')+'. Chọn lại đáp án cho phiên bản mới để tính kết quả.</p></div>' : '') +
        stemImgsHtml + choiceControl(q,q,'quizMulti') +
        '<div class="q-opts">' + optsHtml + '</div>' +
        '<div class="q-conf-row"><small class="muted">Mức độ tự tin:</small>' + confHtml + '</div>' +
        '<div class="quiz-nav-footer">' +
          btn('‹ Câu trước', 'quizPrev', '', quizState.qIdx === 0 ? 'disabled' : '') +
          '<small>Đã chọn <b>' + st.answered + '/' + st.total + '</b> câu</small>' +
          '<div class="row">' +
            (quizState.qIdx < st.total - 1 ? btn('Câu sau ›', 'quizNext', '', 'primary') : btn('Lưu & Hoàn thành', 'quizFinish', qz.id, 'primary')) +
          '</div>' +
        '</div>' +
      '</article>' +
      (qz.personalFirst ? pqDetails(qz, q) : '') +
      '<article class="card quiz-expl-card">' +
        '<div class="spread"><h3>📝 Chú thích &amp; Giải thích</h3>' + btn('Lưu giải thích & Đồng bộ', 'quizSaveExpl', '', 'primary') + '</div>' +
        refBanner +
        '<div class="editbar event-editbar" id="quizExplBar">' +
          Object.entries({ bold: 'Đậm', italic: 'Nghiêng', mark: 'Tô sáng', insertUnorderedList: 'Danh sách', image: ic('image') + '<span>Thêm ảnh</span>' })
            .map(([k, l]) => '<button type="button" class="' + (k === 'image' ? 'img-add-btn lib-q-tool-btn' : '') + '" data-qefmt="' + k + '">' + l + '</button>').join('') +
        '</div>' +
        '<div id="quizExplEditor" class="study-editor" contenteditable="true" role="textbox" aria-label="Giải thích câu hỏi" data-placeholder="Viết giải thích cho câu này, bấm Thêm ảnh hoặc dán ảnh chụp (Ctrl+V) trực tiếp tại đây…">' + renderExplHtmlForView(q.explanationHtml || '') + '</div>' +
        '<input hidden style="display:none" type="file" id="quizExplImg" accept="image/*" multiple>' +
        '<small class="muted">Mẹo: Dán ảnh chụp màn hình bằng <b>Ctrl+V</b> hoặc bấm <b>Thêm ảnh</b> để đính kèm sơ đồ, bảng phân độ vào phần giải thích.</small>' +
      '</article>' +
    '</div>' +
  '</div>';
}

function quizGroupWritable(qz){
  return !!qz && (!qz.personalFirst || (pqGroupId===qz.id && pqGroupReady(qz) && pqCanReview(qz)));
}

function bindQuizTakeEditors() {
  const ed = $('#quizExplEditor'), bar = $('#quizExplBar'), imgIn = $('#quizExplImg');
  if (!ed) return;
  const quizId=quizState.activeId,idx=quizState.qIdx,owner=currentUser?.id,project=quizProject();
  const initial=quizById(quizId)?.questions?.[idx];
  if(!initial)return;
  const original=initial.id?null:pqSnapshot(initial);
  let previous=ed.innerHTML;
  // Write through before any background render; only persist after a pause.
  const capture=ev=>{
    if(!ed.isConnected||owner!==currentUser?.id||project!==quizProject()||
       page!=='review'||quizState.mode!=='take'||quizState.activeId!==quizId||quizState.qIdx!==idx)return;
    const target=quizById(quizId),q=target?.questions?.[idx];
    if(!q||!quizGroupWritable(target)||(initial.id?q.id!==initial.id:(q!==initial&&pqQuestionContentChanged(original,q))))return;
    const html=ed.innerHTML;
    if(html===previous&&ev?.type!=='compositionend')return;
    previous=html;
    q.explanationHtml=clean(html);
    q.updatedBy=getMemberName();
    if(target.shared)target.syncGuard=true;
    scheduleQuizSave(target,ev?.isComposing?5000:1400);
  };
  ed.addEventListener('input',capture);
  ed.addEventListener('compositionend',capture);
  ed.addEventListener('blur',capture);
  if (bar) {
    bar.onmousedown = ev => ev.preventDefault();
    bar.onclick = ev => {
      const b = ev.target.closest('[data-qefmt]');
      if (!b) return;
      const k = b.dataset.qefmt;
      if (k === 'image') { imgIn?.click(); return; }
      ed.focus();
      const cmds = { mark: ['hiliteColor', '#ffeb98'] };
      const [cmd, val] = cmds[k] || [k, null];
      document.execCommand(cmd, false, val);
      capture();
    };
  }
  if (imgIn) {
    imgIn.onchange = async ev => {
      await insertEditorImages(ed, [...ev.target.files]);
      capture();
      ev.target.value = '';
    };
  }
  bindRichImagePaste(ed);
}

// --- Screen 3: Results & Archive View (Matching Approved Mockup 3) ---
function renderQuizResultScreen(qz) {
  const st = quizStats(qz);
  const linked = qz.nid ? note(qz.nid) : null;
  const nq = normalize(quizState.resQuery || '');

  const filtered = (qz.questions || []).map((q, idx) => ({ q, idx })).filter(({ q }) => {
    if (quizState.resFilter === 'sure' && q.confidence !== 'sure') return false;
    if (quizState.resFilter === 'unsure' && q.confidence !== 'unsure') return false;
    if (quizState.resFilter === 'disputed' && q.confidence !== 'disputed') return false;
    if (quizState.resFilter === 'mismatch' && !(refLetters(q.refAnswer).length && !isAnswerMatch(q.selected, q.refAnswer))) return false;
    if (nq) {
      const hay = normalize([q.stem, q.source, ...Object.values(q.options||{}), q.selected, q.refAnswer, (q.explanationHtml || '').replace(/<[^>]+>/g, ' ')].join(' '));
      if (!hay.includes(nq)) return false;
    }
    return true;
  });

  const scoreDisplay = st.withRef ? (st.correct + '/' + st.withRef) : (st.answered + '/' + st.total);
  const scoreSub = st.withRef ? ('Khớp ' + Math.round(st.correct * 100 / st.withRef) + '% câu có đáp án tham khảo') : 'Đã chọn đáp án (chưa có đáp án tham khảo)';

  const itemsHtml = filtered.length
    ? filtered.map(({ q, idx }) => {
        const cm = q.confidence ? CONF_META[q.confidence] : null;
        const selText = q.groupAnswerNeedsReview ? ((q.groupAnswerBeforeRepair?.selected || q.selected) + '. ' + (q.groupAnswerBeforeRepair?.optionText || '') + ' · Phiên bản cũ, chưa xác nhận lại') : q.selected ? (q.selected + '. ' + (choiceText(q,q.selected))) : 'Chưa chọn';
        const refs = refLetters(q.refAnswer);
        const refText = q.refAnswer
          ? (refs.length && choiceText(q,q.refAnswer) ? (q.refAnswer + ' · ' + choiceText(q,q.refAnswer)) : q.refAnswer)
          : 'Chưa có trong file';
        const isRight = !q.groupAnswerNeedsReview && refs.length && isAnswerMatch(q.selected, q.refAnswer);
        const isWrong = !q.groupAnswerNeedsReview && refs.length && q.selected && !isRight;
        const imgsHtml = (q.stemImages && q.stemImages.length)
          ? '<div class="q-stem-imgs">' + q.stemImages.map(src => '<img src="' + esc(src) + '" alt="Hình câu ' + q.num + '">').join('') + '</div>'
          : '';
        return '<article class="card quiz-res-card ' + (cm ? cm.cls + '-border' : '') + '">' +
          '<div class="spread row">' +
            '<div class="row">' +
              '<span class="badge">Câu ' + q.num + quizSourceNumber(q) + '</span>' +
              (cm ? '<span class="q-badge ' + cm.cls + '">' + cm.icon + ' ' + cm.label + '</span>' : '<span class="q-badge">Chưa gắn mức độ</span>') +
              '<span class="q-src-pill">📄 ' + esc(q.source || qz.sourceFileName || 'Tài liệu ôn tập') + '</span>' +
            '</div>' +
            btn('✏️ Sửa câu hỏi', 'quizEditQMeta', idx) +
          '</div>' +
          '<h3 style="margin:10px 0">' + esc(q.stem).replace(/\n/g, '<br>') + '</h3>' + quizQuestionIssueNotice(q,idx,true) +
          (q.groupAnswerNeedsReview ? '<p class="q-import-warning">Câu đã sửa nội dung sau khi nhóm chọn đáp án. Chưa tính vào kết quả cho đến khi nhóm xác nhận lại.</p>' : '') +
          imgsHtml +
          '<div class="q-compare-box ' + (isRight ? 'is-right' : (isWrong ? 'is-wrong' : '')) + '">' +
            '<div><small>Nhóm chọn</small><p><b>' + esc(selText) + '</b></p></div>' +
            '<div><small>Đáp án tham khảo (Word/PDF)</small><p><b>' + esc(refText) + '</b></p></div>' +
          '</div>' +
          '<div class="notecontent q-saved-expl">' +
            (q.explanationHtml ? '<b>Giải thích chi tiết:</b>' + renderExplHtmlForView(q.explanationHtml) : '<small class="muted">Chưa có giải thích. Bấm “✏️ Sửa câu hỏi” để bổ sung cho cả nhóm.</small>') +
          '</div>' +
        '</article>';
      }).join('')
    : '<div class="card">' + empty('Không có câu hỏi nào khớp bộ lọc hiện tại.') + '</div>';

  return '<div class="quiz-topbar spread row">' +
    '<div class="row">' +
      btn('‹ Danh sách bộ đề', 'quizBack', '', 'link') +
      (linked ? '<button type="button" class="q-badge q-sure" data-a="note" data-id="' + esc(linked.id) + '">🔗 Đã liên kết Thư viện · ' + esc(linked.name) + '</button>' : '') +
    '</div>' +
    '<div class="row">' +
      (linked ? btn('Mở trong Thư viện', 'note', linked.id) : '') +
      btn('↻ Chuẩn hóa chú thích', 'quizRepairOne', qz.id) +
      btn('⬇ Xuất .md', 'quizExportMd', qz.id) +
      btn('✏️ Chỉnh sửa bộ câu hỏi', 'quizManageQs', qz.id) +
      btn('Làm lại / Tiếp tục chỉnh sửa', 'quizOpen', qz.id, 'primary') +
    '</div>' +
  '</div>' +
  '<div class="head"><h1>Kết quả &amp; Lưu trữ: ' + esc(qz.title) + '</h1><p>' + esc(sub(qz.sid).name) + ' · Ngày ôn tập ' + fmt(qz.date) + ' · ' + st.total + ' câu hỏi · Tạo bởi ' + esc(qz.createdBy || 'Thành viên') + '</p></div>' +
  '<div class="quiz-kpis">' +
    '<div class="card"><small>Kết quả đối chiếu</small><strong>' + scoreDisplay + '</strong><small class="muted">' + scoreSub + '</small></div>' +
    '<div class="card kpi-sure"><small>Chắc chắn</small><strong>' + st.sure + ' câu</strong><small class="muted">Tự tin cao</small></div>' +
    '<div class="card kpi-unsure"><small>Không chắc</small><strong>' + st.unsure + ' câu</strong><small class="muted">Cần ôn lại</small></div>' +
    '<div class="card kpi-disputed"><small>Còn tranh cãi</small><strong>' + st.disputed + ' câu</strong><small class="muted">Cần nhóm thảo luận</small></div>' +
  '</div>' +
  '<div class="card" style="padding:14px 18px;margin:14px 0"><div class="spread row">' +
    '<div class="filters" style="margin:0">' +
      [['all', 'Tất cả (' + st.total + ')'], ['sure', '✓ Chắc chắn (' + st.sure + ')'], ['unsure', '? Không chắc (' + st.unsure + ')'], ['disputed', '⚡ Còn tranh cãi (' + st.disputed + ')'], ['mismatch', 'Khác đáp án tham khảo']].map(([k, l]) => btn(l, 'quizResFilter', k, 'chip ' + (quizState.resFilter === k ? 'on' : ''))).join('') +
    '</div>' +
    '<input id="quizResSearch" aria-label="Tìm câu hỏi, đáp án hoặc giải thích" type="search" style="max-width:260px" placeholder="Tìm trong bài ôn tập…" value="' + esc(quizState.resQuery || '') + '">' +
  '</div></div>' +
  itemsHtml;
}

function renderQuizReviewPage() {
  const personalView = pqRender(quizById(quizState.activeId));
  if (personalView !== null) return personalView;
  if (quizState.mode === 'take') {
    const qz = quizById(quizState.activeId);
    if (qz) return renderQuizTakeScreen(qz);
  }
  if (quizState.mode === 'result') {
    const qz = quizById(quizState.activeId);
    if (qz) return renderQuizResultScreen(qz);
  }
  quizState.mode = 'list';
  return renderQuizListScreen();
}

// --- Section rendered inside Library's noteDetail(n) ---
function renderNoteQuizzesSection(n) {
  const list = quizzesForNote(n.id);
  return section(
    'Bộ đề ôn tập gắn với bài học này (' + list.length + ')',
    btn('+ Tạo đề ôn cho bài này', 'quizCreateForNote', n.id, 'primary')
  ) + (list.length
    ? '<div class="quiz-cards">' + list.map(qz => {
        const st = quizStats(qz);
        return '<article class="card quiz-set-card">' +
          '<div class="spread"><b>' + esc(qz.title) + '</b><small>' + fmt(qz.date) + '</small></div>' +
          '<div class="quiz-mini-stats">' +
            '<span class="q-badge q-sure">✓ ' + st.sure + ' Chắc chắn</span>' +
            '<span class="q-badge q-unsure">? ' + st.unsure + ' Không chắc</span>' +
            '<span class="q-badge q-disputed">⚡ ' + st.disputed + ' Tranh cãi</span>' +
          '</div>' +
          '<div class="row" style="margin-top:8px">' +
            (qz.personalFirst ? btn('Vào bộ đề cá nhân','quizOpen',qz.id,'primary') : btn('Xem kết quả & giải thích', 'quizResult', qz.id, 'primary') + btn('Làm bài', 'quizOpen', qz.id)) +
          '</div>' +
        '</article>';
      }).join('') + '</div>'
    : '<div class="card">' + empty('Chưa có bộ đề trắc nghiệm nào gắn với bài học này. Bấm “+ Tạo đề ôn cho bài này” để tải file Word/PDF đề trắc nghiệm lên.') + '</div>');
}

// --- Action Dispatcher for Quiz Events ---
async function handleQuizAction(a, id) {
  if (await pqHandle(a, id)) return true;
  const qz = quizById(quizState.activeId);
  const flushCurrentExpl = () => {
    const ed = $('#quizExplEditor');
    const curQ = qz?.questions?.[quizState.qIdx];
    if (curQ && ed) {
      const nextHtml = clean(ed.innerHTML);
      if (nextHtml !== (curQ.explanationHtml || '')) {
        curQ.explanationHtml = nextHtml;
        return true;
      }
    }
    return false;
  };

  switch (a) {
    case 'quizCreate':
      openCreateQuizModal();
      return true;
    case 'quizCreateForNote': {
      const nn = note(id);
      openCreateQuizModal(nn ? { sid: nn.sid, tid: nn.tid, nid: nn.id, title: 'Ôn tập: ' + nn.name } : {});
      return true;
    }
    case 'quizSync':
      await syncSharedQuizzes(false);
      toast('Đã đồng bộ bộ đề ôn tập nhóm');
      return true;
    case 'quizRepairAll':
      await repairAllQuizzesExplanations();
      return true;
    case 'quizRepairOne': {
      const target = quizById(id || quizState.activeId);
      if (!target) return true;
      const n = repairQuizExplanations(target);
      if (n > 0) {
        await saveQuizSet(target, false);
        render();
        toast('Đã chuẩn hóa chú thích cho ' + n + ' câu hỏi!');
      } else {
        toast('Tất cả chú thích trong bộ đề này đều đã sạch.');
      }
      return true;
    }
    case 'quizExportMd': {
      const target = quizById(id || quizState.activeId);
      if (target) downloadQuizMarkdown(target);
      return true;
    }
    case 'quizSubFilter':
      quizState.subFilter = id;
      quizState.noteFilter = '';
      render();
      return true;
    case 'quizTagFilter':
      quizState.tagFilter = (id && quizState.tagFilter === id) ? '' : id;
      render();
      return true;
    case 'quizClearFilters':
      quizState.subFilter = '';
      quizState.noteFilter = '';
      quizState.tagFilter = '';
      quizState.query = '';
      render();
      return true;
    case 'quizRetryUpload': {
      const target = quizById(id); if (target) await retryQuizUpload(target); render(); return true;
    }
    case 'quizChangeMode': {
      const target=id||quizState.activeId;
      if(target===quizState.activeId){
        if(quizState.mode==='personal')pqFlushNotes();
        if(quizState.mode==='take'&&qz&&flushCurrentExpl()){
          if(qz.shared)qz.syncGuard=true;
          scheduleQuizSave(qz);
        }
      }
      quizModeDialog(target);return true;
    }
    case 'quizEditLinks':
      openEditQuizLinksModal(id || quizState.activeId);
      return true;
    case 'quizBack': {
      const dirty = flushCurrentExpl();
      quizState.mode = 'list';
      render();
      if (qz && (dirty || pendingQuizTimers.has(qz.id) || pendingQuizTargets.has(qz.id))) {
        saveQuizSet(qz, true).catch(() => {});
      }
      return true;
    }
    case 'quizOpen':
      quizState.activeId = id;
      quizState.mode = 'take';
      quizState.qIdx = 0;
      go('review');
      return true;
    case 'quizResult':
      quizState.activeId = id;
      quizState.mode = 'result';
      quizState.resFilter = 'all';
      quizState.resQuery = '';
      go('review');
      return true;
    case 'quizDelete':
      await deleteQuizSet(id);
      return true;
    case 'quizJump': {
      const dirty = flushCurrentExpl();
      quizState.qIdx = Number(id) || 0;
      render();
      if (dirty && qz) scheduleQuizSave(qz);
      return true;
    }
    case 'quizPrev': {
      const dirty = flushCurrentExpl();
      if (quizState.qIdx > 0) quizState.qIdx--;
      render();
      if (dirty && qz) scheduleQuizSave(qz);
      return true;
    }
    case 'quizNext': {
      const dirty = flushCurrentExpl();
      if (qz && quizState.qIdx < qz.questions.length - 1) quizState.qIdx++;
      render();
      if (dirty && qz) scheduleQuizSave(qz);
      return true;
    }
    case 'quizMulti':
    case 'quizSelectOpt': {
      if (quizState.mode!=='take'||!quizGroupWritable(qz)) return true;
      flushCurrentExpl();
      const curQ = qz.questions[quizState.qIdx];
      if (!curQ)return true;
      if(a==='quizMulti'){
        if(!choiceToggleMode(curQ,curQ))return true;
      }else{
        if(!/^[A-F]$/.test(id)||!curQ.options?.[id])return true;
        curQ.selected=choiceNext(curQ,curQ,id,curQ.groupAnswerNeedsReview);
        curQ.groupAnswerNeedsReview = false;
        curQ.updatedBy = getMemberName();
        if(!curQ.selected)curQ.confidence='';
        else if (!curQ.confidence) curQ.confidence = 'sure';
      }
      if(qz.shared)qz.syncGuard=true;
      scheduleQuizSave(qz);
      render();
      return true;
    }
    case 'quizSetConf': {
      if (!qz) return true;
      flushCurrentExpl();
      const curQ = qz.questions[quizState.qIdx];
      if (curQ) {
        curQ.confidence = curQ.confidence === id ? '' : id;
        curQ.updatedBy = getMemberName();
      }
      scheduleQuizSave(qz);
      render();
      return true;
    }
    case 'quizToggleRef':
      flushCurrentExpl();
      quizState.showRef = !quizState.showRef;
      render();
      return true;
    case 'quizSaveExpl':
      if (!qz) return true;
      flushCurrentExpl();
      qz.questions[quizState.qIdx].updatedBy = getMemberName();
      await saveQuizSet(qz, false);
      render();
      return true;
    case 'quizEditQMeta':
      openEditQuizQuestionModal(quizState.activeId, Number(id));
      return true;
    case 'quizRestoreSource':
      openRestoreQuizSourceModal(id || quizState.activeId); return true;
    case 'quizManageQs':
      flushCurrentExpl();
      openManageQuizQuestionsModal(id || quizState.activeId);
      return true;
    case 'quizAddQ':
      flushCurrentExpl();
      openEditQuizQuestionModal(id || quizState.activeId, (quizById(id || quizState.activeId)?.questions?.length) || 0, { isNew: true });
      return true;
    case 'quizZoomImg': {
      const imgSrc = qz?.questions?.[quizState.qIdx]?.stemImages?.[Number(id)];
      if (imgSrc) modal('Xem hình minh họa · Câu ' + (quizState.qIdx + 1), '<img src="' + esc(imgSrc) + '" style="width:100%;height:auto;border-radius:10px" alt="Hình minh họa">');
      return true;
    }
    case 'quizFinish':
      if (!qz) return true;
      flushCurrentExpl();
      qz.completed = true;
      qz.completedAt = new Date().toISOString();
      qz.completedBy = getMemberName();
      quizState.mode = 'result';
      quizState.resFilter = 'all';
      render();
      toast('Đã lưu kết quả ôn tập & liên kết với Thư viện!');
      await saveQuizSet(qz, true);
      return true;
    case 'quizResFilter':
      quizState.resFilter = id;
      render();
      return true;
    default:
      return false;
  }
}
