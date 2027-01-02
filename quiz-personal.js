// Individual preparation workflow for shared quizzes.
'use strict';
const PQ_MEMBERS = [
  {id:'doraemon', name:'Quần Hồng Chấm Bi', label:'Bi'},
  {id:'seiryu', name:'Chủ nhật CLB X', label:'LMD'},
  {id:'koi', name:'Bác sĩ đẹp gái', label:'Cá'}
];
const pqFetchJobs = new Map();
const pqRows = new Map(), pqServerRows = new Map(), pqProgressRows = new Map(), pqTimers = new Map(), pqQueues = new Map();
const pqProject=()=>typeof getSbConfig==='function'?getSbConfig()?.url||'':'';
let pqSessionUser = '',pqSessionProject='';
function pqEnsureSessionScope(){
  const owner=currentUser?.id||'';if(pqSessionUser===owner && pqSessionProject===pqProject())return;
  pqFlushNotes();pqRenderedQuestion=null;
  pqSessionProject=pqProject();pqLegacy=false;
  pqGeneration++;pqQueues.clear();pqFetchJobs.clear();pqFailures.clear();pqStorageErrors.clear();pqConflicts.clear();
  pqSessionUser=owner;if(typeof paiClearSession==='function')paiClearSession();pqRows.clear();pqServerRows.clear();pqProgressRows.clear();pqIcon='';pqGroupId='';pqError='';
  for(const {timer} of pqTimers.values())clearTimeout(timer);pqTimers.clear();
}
let pqIcon = '', pqBusy = false, pqError = '', pqLoadingId = '', pqGroupId = '';
const pqMember = id => PQ_MEMBERS.find(m => m.id === id);
const pqIconHtml = id => typeof personalIconSvg === 'function' ? personalIconSvg(id) : esc(pqMember(id)?.label || id);
const pqKey = (qid, icon) => qid + '::' + icon;
const pqData = row => row?.payload || {drafts:{}, histories:{}, submittedIds:[], cursor:0};
const pqOwn = qz => (pqRows.get(qz.id) || []).find(r => r.user_id === currentUser?.id && r.icon_id === pqIcon);
const pqOwnAny = qz => (pqRows.get(qz.id) || []).find(r => r.user_id === currentUser?.id && PQ_MEMBERS.some(m=>m.id===r.icon_id));
function pqProgress(qz,row) {
  const ids = new Set(pqData(row).submittedIds || []);
  const total = qz.questions?.length || 0;
  const count = (qz.questions || []).filter(q => ids.has(q.id)).length;
  return {count,total,done:total>0 && count===total};
}
function pqGroupReady(qz) {
  const rows = pqServerRows.get(qz.id) || [];
  const meta = pqProgressRows.get(qz.id) || [];
  return PQ_MEMBERS.every(m => {
    const ownOrVisible=rows.find(r=>r.icon_id===m.id);
    if(ownOrVisible)return pqProgress(qz,ownOrVisible).done;
    const p=meta.find(r=>r.icon_id===m.id);
    return !!p && p.total_count===qz.questions.length && p.total_count>0 && p.completed_count===p.total_count;
  });
}
function pqCanReview(qz) { const own=(pqServerRows.get(qz.id)||[]).find(r=>r.user_id===currentUser?.id);return pqProgress(qz,own).done; }
function pqLocalKey(qid,icon,user) { return 'cbl-personal-quiz-v1:'+(pqProject()?pqProject()+':':'')+user+':'+qid+':'+icon; }
// Only localStorage needs a JSON codec. Never send references to the RPC,
// exports or IndexedDB. Older readers skip the envelope rather than replay
// a history with missing questions. Original unwrapped rows remain readable.
function pqEncodeLocal(row){
  const histories=row.payload?.histories;
  if(!histories)return JSON.stringify(row);
  const refs=[],packed={...histories};
  for(const [id,list] of Object.entries(histories)){
    if(!Array.isArray(list))continue;
    const seen=new Map(),draft=row.payload.drafts?.[id]?.question;
    if(draft?.stemImages?.length)seen.set(JSON.stringify(draft),-1);
    for(const [i,item] of list.entries()){
      if(!item?.question?.stemImages?.length)continue;
      const key=JSON.stringify(item.question);
      if(key.length<1024)continue;
      if(!seen.has(key)){seen.set(key,i);continue;}
      if(packed[id]===list)packed[id]=list.slice();
      const {question,...entry}=item;
      packed[id][i]=entry;
      refs.push([id,i,seen.get(key)]);
    }
  }
  if(!refs.length)return JSON.stringify(row);
  return JSON.stringify({cblSnapshots:1,refs,row:{...row,payload:{...row.payload,histories:packed}}});
}
function pqDecodeLocal(value){
  const data=JSON.parse(value||'null');
  if(data?.cblSnapshots!==1||data.payload)return data;
  const {row,refs}=data,{histories,drafts}=row.payload;
  for(const [id,i,source] of refs){
    const list=histories[id];
    if(!Array.isArray(list)||!Number.isInteger(i)||!Number.isInteger(source)||source>=i||
       !list[i]||Object.hasOwn(list[i],'question'))throw Error('Invalid local history');
    const question=source===-1?drafts?.[id]?.question:list[source]?.question;
    if(!question)throw Error('Missing local snapshot');
    list[i].question=structuredClone(question);
  }
  return row;
}
const pqDeclined=new Set();
function pqReadLocal(qid,icon,allowLegacy=false) {
  try {
    const legacy='cbl-personal-quiz-v1:'+currentUser?.id+':'+qid+':'+icon;
    const key=pqLocalKey(qid,icon,currentUser?.id);
    let value=localStorage.getItem(key);
    if(allowLegacy&&!value&&legacy!==key&&!pqDeclined.has(key)){
      const bound=localStorage.getItem(legacy+':project');
      if(bound&&bound!==pqProject())return null;
      value=localStorage.getItem(legacy);
      if(value&&!bound){
        if(!confirm('Có bản nháp cũ chưa rõ dự án cho '+pqMember(icon).label+'. Bạn xác nhận bản nháp thuộc '+pqProject()+' và muốn khôi phục ở đây?')){
          pqDeclined.add(key);return null;
        }
        try{localStorage.setItem(legacy+':project',pqProject());}catch{}
      }
    }
    const raw=pqDecodeLocal(value);
    return raw && raw.user_id===currentUser?.id && raw.quiz_id===qid && raw.icon_id===icon && raw.payload ? raw:null;
  }catch{return null;}
}
const pqFailures=new Map(), pqStorageErrors=new Set(), pqConflicts=new Set();
let pqGeneration=0, pqLegacy=false;
function pqSyncStatus(qz,quiet=false){
  const row=pqOwnAny(qz);
  if(!row)return '';
  const key=pqKey(qz.id,row.icon_id);
  const storage=pqStorageErrors.has(key)?'Không lưu được trên máy. Đừng đóng trang. ':'';
  if(pqConflicts.has(key))return storage+'Bài trên máy chủ đã thay đổi. Bản nháp được giữ riêng, chưa ghi đè.';
  if(quiet&&(!row._pending||!pqFailures.has(key)))return storage;
  if(!row._pending)return storage+(pqServer(row)?'Đã đồng bộ.':'Chưa xác nhận với máy chủ.');
  const error=pqFailures.get(key);
  if(error?.checking)return storage+'Đang xác minh lần lưu trước…';
  if(error)return storage+error.message+' Sẽ tự thử lại sau '+error.delay/1000+' giây.';
  return storage+(pqQueues.has(key)?'Đang đồng bộ…':storage?'Chờ đồng bộ.':'Đã lưu trên máy, chờ đồng bộ.');
}
function pqSyncHtml(qz,quiet=false){
  const message=pqSyncStatus(qz,quiet);
  const own=pqOwnAny(qz);
  const conflict=own&&pqConflicts.has(pqKey(qz.id,own.icon_id));
  return '<div id="pqSync" role="status"'+(quiet?' data-quiet="1"':'')+(message?'':' hidden')+'>'+esc(message)+'</div>'+
    (own?'<button type="button" data-a="pqResolve"'+(conflict?'':' hidden')+'>Lưu bản nháp riêng và tải bản máy chủ</button>':'');
}
function pqNotify(row){
  if(row.user_id!==currentUser?.id||quizState.activeId!==row.quiz_id)return;
  const el=document.getElementById?.('pqSync');
  if(el){
    const resolve=el.nextElementSibling;
    if(resolve?.dataset.a==='pqResolve')resolve.hidden=!pqConflicts.has(pqKey(row.quiz_id,row.icon_id));
    const message=pqSyncStatus({id:row.quiz_id},el.dataset?.quiet==='1');
    el.hidden=!message;
    el.textContent=message;
  }
}
// Each unsent operation owns its key. A stale tab may update the confirmed
// cache, but only the editor of an operation retires its pending copy.
const pqLocalWrites=new Map(),pqSavedKeys=new WeakMap();
async function pqRestore(qid,icon){
  const owner=currentUser?.id,key=pqLocalKey(qid,icon,owner),prefix=key+':pending:';
  const copies=[],notes=[];
  const notePrefix=key+':note:';
  function collect(value,k){
    if(value?.user_id!==owner||value.quiz_id!==qid||value.icon_id!==icon||!value.payload)return;
    if(k.startsWith(prefix))pqSavedKeys.set(value,k);
    copies.push(value);
  }
  collect(pqReadLocal(qid,icon),key);
  try{
    for(let i=0;i<localStorage.length;i++){
      const k=localStorage.key(i);
      if(k?.startsWith(notePrefix))notes.push([k,JSON.parse(localStorage.getItem(k))]);
      if(k?.startsWith(prefix))collect(pqDecodeLocal(localStorage.getItem(k)),k);
    }
  }catch{}
  if(typeof ensureDb==='function')try{
    await pqLocalWrites.get(key);
    const db=await ensureDb();
    const read=operation=>new Promise((resolve,reject)=>{
      const req=operation(db.transaction('workspace').objectStore('workspace'));
      req.onsuccess=()=>resolve(req.result);
      req.onerror=()=>reject(req.error);
    });
    collect(await read(store=>store.get(key)),key);
    const keys=await read(store=>store.getAllKeys(IDBKeyRange.bound(prefix,prefix+'\uffff')));
    for(const k of keys)if(typeof k==='string'&&k.startsWith(prefix))collect(await read(store=>store.get(k)),k);
  }catch{}
  // A text journal is valid only against the exact attempt it came from.
  for(const [k,n] of notes.sort((a,b)=>b[1].at-a[1].at)){
    const base=copies.find(r=>n.parent?r._pending?.id===n.parent:!r._pending&&r.updated_at===n.base);
    if(!base||typeof n.text!=='string'||k!==notePrefix+n.id)continue;
    pqDraft(base,{id:n.q}).reason=n.text;
    base._pending={id:n.id,base:n.base};
    base._savedAt=n.at;
    pqNoteKeys.set(base,k);
  }
  return copies.sort((a,b)=>Number(!!b._pending)-Number(!!a._pending)||(b._savedAt||0)-(a._savedAt||0))[0];
}
function pqWriteLocal(row,previous=row){
  const key=pqKey(row.quiz_id,row.icon_id), queueKey=pqNoteTimers.get(previous)?.queueKey||pqLocalKey(row.quiz_id,row.icon_id,row.user_id);
  const storageKey=row._pending?queueKey+':pending:'+row._pending.id:queueKey;
  const note=pqNoteKeys.get(previous);
  pqStopNote(previous);
  const clearNote=()=>{
    if(!note)return;
    try{localStorage.removeItem(note);}catch{}
    if(pqNoteKeys.get(previous)===note)pqNoteKeys.delete(previous);
  };
  const old=pqSavedKeys.get(previous);
  const retire=old&&old!==storageKey?old:null;
  if(row._pending)pqSavedKeys.set(row,storageKey);else pqSavedKeys.delete(row);
  const generation=pqGeneration;
  row._savedAt=Math.max(Date.now(),(row._savedAt||0)+1);
  row._confirmed=!row._pending;
  let saved=false;
  try {
    localStorage.setItem(storageKey,pqEncodeLocal(row));
    saved=true;clearNote();
    pqStorageErrors.delete(key);
    if(retire)localStorage.removeItem(retire);
  } catch { if(!saved)pqStorageErrors.add(key); }
  if(typeof ensureDb!=='function'||(saved&&!retire))return;
  if(!saved)pqStorageErrors.delete(key); // Wait for the fallback before showing an error.
  const snapshot=saved?null:structuredClone(row);
  const job=Promise.resolve(pqLocalWrites.get(queueKey)).then(async()=>{
    const db=await ensureDb();
    await new Promise((resolve,reject)=>{
      const tx=db.transaction('workspace','readwrite');
      tx.oncomplete=resolve;
      tx.onerror=tx.onabort=()=>reject(tx.error);
      const store=tx.objectStore('workspace');
      if(snapshot)store.put(snapshot,storageKey);
      if(retire)store.delete(retire);
    });
    if(!saved)clearNote();
    if(!saved&&retire)localStorage.removeItem(retire);
    if(pqLocalWrites.get(queueKey)===job&&generation===pqGeneration){
      pqStorageErrors.delete(key);pqNotify(row);
    }
  }).catch(()=>{
    if(!saved&&pqLocalWrites.get(queueKey)===job&&generation===pqGeneration){
      pqStorageErrors.add(key);pqNotify(row);
    }
  }).finally(()=>{if(pqLocalWrites.get(queueKey)===job)pqLocalWrites.delete(queueKey);});
  pqLocalWrites.set(queueKey,job);
}
function pqSetRow(row) {
  const rows=pqRows.get(row.quiz_id)||[];
  pqRows.set(row.quiz_id,[...rows.filter(r=>r.icon_id!==row.icon_id),row]);
}
function pqServer(row){
  return pqServerRows.get(row.quiz_id)?.find(r=>r.icon_id===row.icon_id&&r.user_id===row.user_id);
}
function pqCancel(key){
  clearTimeout(pqTimers.get(key)?.timer);
  pqTimers.delete(key);
}
function pqSchedule(row,ms){
  const key=pqKey(row.quiz_id,row.icon_id);
  pqCancel(key);
  if(pqConflicts.has(key))return;
  const timer=setTimeout(()=>{pqTimers.delete(key);return pqDrain(row);},ms);
  pqTimers.set(key,{timer,row});
}
function pqFetchOutcome(qz, renderAfter=false, poll=false) {
  pqEnsureSessionScope();
  const key = (currentUser?.id || '') + ':' + qz.id;
  let job=pqFetchJobs.get(key);
  if(!job){
    job=pqFetchImpl(qz,renderAfter,poll).finally(()=>{if(pqFetchJobs.get(key)===job)pqFetchJobs.delete(key);});
    pqFetchJobs.set(key,job);
  }
  return job;
}
function pqFetch(qz,renderAfter=false,poll=false){
  const job=pqFetchOutcome(qz,renderAfter,poll);
  const recovery=!poll&&pqAutoPollState?.scope===pqPollScope(qz)?pqAutoPollState:null;
  return job.then(outcome=>{
    const ok=outcome==='ok';
    if(ok&&recovery?.failures&&pqAutoPollState===recovery&&recovery.scope===pqPollScope(qz)){
      recovery.failures=0;recovery.last=Date.now();recovery.next=recovery.last+60000;
    }
    return ok;
  });
}
async function pqFetchImpl(qz, renderAfter=false,poll=false) {
  const owner=currentUser?.id,generation=pqGeneration;
  const active=()=>currentUser?.id===owner&&generation===pqGeneration&&pqProject()===pqSessionProject;
  if(!pqOwnAny(qz)&&!pqServerRows.has(qz.id)){
    const copies=await Promise.all(PQ_MEMBERS.map(m=>pqRestore(qz.id,m.id)));
    if(!active())return 'scope-changed';
    if(!copies.some(Boolean)){
      for(const member of PQ_MEMBERS){
        const legacy=pqReadLocal(qz.id,member.id,true);
        if(legacy){copies.push(legacy);break;}
      }
    }
    const local=copies.filter(Boolean).sort((a,b)=>Number(!!b._pending)-Number(!!a._pending))[0];
    if(local && !pqOwnAny(qz)){
      pqSetRow(local);
      if(pqNoteKeys.has(local))pqWriteLocal(local);
    }
  }
  if(!qz.shared && qz.userId===owner) {
    pqError='Bộ đề chưa xác nhận đồng bộ nhóm. Bấm Đồng bộ để tải lại bộ đề trước khi đồng bộ bài làm.';
    return 'deferred';
  }

  const previous=pqServerRows.get(qz.id);
  try {
    if(!owner||!getSbClient())throw Error('Cần đăng nhập và kết nối Supabase.');
    const light=poll&&!!previous;
    const personalPoll=light&&quizState.mode==='personal'&&quizState.activeId===qz.id;
    const [attempts,progressResult]=await Promise.all([
      quizCloudRequest(getSbClient().from('quiz_personal_attempts').select(light?'icon_id,user_id,updated_at':'*').eq('quiz_id',qz.id)),
      personalPoll?{data:pqProgressRows.get(qz.id)||[]}:quizCloudRequest(getSbClient().rpc('quiz_personal_progress',{p_quiz_id:qz.id}))
    ]);
    if(!active())return 'scope-changed';
    if(attempts.error)throw attempts.error;
    if(progressResult.error)throw progressResult.error;
    // An acknowledgement during the read supersedes this possibly older response.
    if(previous!==pqServerRows.get(qz.id))return 'superseded';
    let rows=attempts.data||[];
    if(light){
      const unchanged=m=>previous.find(r=>r.icon_id===m.icon_id&&r.user_id===m.user_id&&r.updated_at===m.updated_at);
      const changed=rows.filter(m=>!unchanged(m)).map(m=>m.icon_id);
      if(!changed.length&&rows.length===previous.length&&!pqError&&
         JSON.stringify(progressResult.data)===JSON.stringify(pqProgressRows.get(qz.id)))return 'ok';
      rows=rows.map(unchanged).filter(Boolean);
      if(changed.length){
        const more=await quizCloudRequest(getSbClient().from('quiz_personal_attempts').select('*').eq('quiz_id',qz.id).in('icon_id',changed));
        if(!active())return 'scope-changed';
        if(previous!==pqServerRows.get(qz.id))return 'superseded';
        if(more.error)throw more.error;
        rows.push(...more.data);
      }
    }
    const local=pqOwnAny(qz);
    const editing=quizState.activeId===qz.id&&quizState.mode==='personal'&&page==='review';
    // Do not move the editor's version underneath unsaved IME text or a note upload.
    if(editing&&local&&!local._pending&&pqEditorBusy(local))return 'deferred';
    pqProgressRows.set(qz.id,progressResult.data||[]);
    pqServerRows.set(qz.id,structuredClone(rows));
    pqRows.set(qz.id,rows);
    pqError='';
    if(local){
      const key=pqKey(qz.id,local.icon_id),server=pqServer(local);
      if(local._pending){
        pqSetRow(local);
        if(!pqQueues.has(key)){
          const failed=pqFailures.get(key)?.snapshot;
          if(server?.payload?._syncId===local._pending.id){
            pqCancel(key);pqConflicts.delete(key);pqFailures.delete(key);
            delete local._pending;
            local.updated_at=server.updated_at;
            local.payload._syncId=server.payload._syncId;
            pqWriteLocal(local);
          }else if(failed&&failed._pending.base===local._pending.base&&
                   server?.payload?._syncId===failed._pending.id&&
                   typeof server.updated_at==='string'&&Number.isFinite(Date.parse(server.updated_at))){
            // A full read confirmed the prior operation, not the newer local edits.
            pqConflicts.delete(key);pqFailures.delete(key);
            local._pending.base=server.updated_at;
            pqWriteLocal(local);pqSchedule(local,1500);
          }else if(local._pending.base!==(server?.updated_at||null)){
            pqCancel(key);pqConflicts.add(key);
          }else if(!pqTimers.has(key))pqSchedule(local,1500);
        }
      }else if(!local._confirmed && !previous && (!server||JSON.stringify(local.payload)!==JSON.stringify(server.payload))){
        // Legacy local-only drafts have no known base. Never overwrite a remote attempt by timestamp.
        pqSetRow(local);
        local._pending={base:null,id:crypto.randomUUID()};
        pqWriteLocal(local);
        if(server||pqProgressRows.get(qz.id).some(m=>m.icon_id===local.icon_id))pqConflicts.add(key);else pqSchedule(local,1500);
      }else if(server)pqWriteLocal(server);
    }
    if(editing&&local&&!pqBusy){
      const next=pqOwnAny(qz);
      if(!next||next.icon_id!==local.icon_id){quizState.mode='personalHub';render();}
      else if(next!==local&&next.updated_at!==local.updated_at)render();
      else pqNotify(local);
    }else if(renderAfter && quizState.activeId===qz.id && page==='review' && quizState.mode!=='personal' && document.activeElement?.id!=='quizExplEditor')render();
    return 'ok';
  }catch(e){
    if(!active())return 'scope-changed';
    pqError='Chưa tải được tiến độ cá nhân. '+quizCloudError(e);
    const local=pqOwnAny(qz);
    if(local?._pending && !previous){
      const key=pqKey(qz.id,local.icon_id);
      if(!pqTimers.has(key)){
        const timer=setTimeout(()=>{pqTimers.delete(key);return pqFetch(qz,true);},3000);
        pqTimers.set(key,{timer,row:local,fetch:qz});
      }
    }
    if(renderAfter && quizState.activeId===qz.id && page==='review' && quizState.mode!=='personal' && document.activeElement?.id!=='quizExplEditor')render();
    return 'error';
  }
}
// Append only new revisions. Reuse the draft question in SQL instead of
// uploading the same snapshot (including figures) on each explanation edit.
function pqPatch(payload,base={}){
  const {drafts,histories,importRevisions,importImages,...meta}=payload;
  const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
  const patch={meta:{},drafts:{},histories:{},importRevisions:{},importImages:{}};
  for(const [k,v] of Object.entries(meta))if(!same(v,base[k]))patch.meta[k]=v;
  for(const [id,src] of Object.entries(importImages||{}))if(base.importImages?.[id]!==src)patch.importImages[id]=src;
  for(const [id,d] of Object.entries(drafts||{})){
    const previous=base.drafts?.[id];
    if(same(d,previous))continue;
    const update={...d};
    if(d.question&&same(d.question,previous?.question))delete update.question;
    patch.drafts[id]=update;
  }
  for(const [field,map] of Object.entries({histories,importRevisions})){
    for(const [id,items] of Object.entries(map||{})){
      const added=items.slice(base[field]?.[id]?.length||0);
      if(!added.length)continue;
      patch[field][id]=added.map(item=>{
        if(field!=='histories'||!item.question||!same(item.question,drafts?.[id]?.question))return item;
        const {question,...rest}=item;
        return {...rest,_useDraft:true};
      });
    }
  }
  return patch;
}
async function pqSend(snapshot){
  const {quiz_id,icon_id,user_id,_pending,payload}=snapshot;
  const sb=getSbClient(),base=pqServer(snapshot),generation=pqGeneration;
  if(!sb)throw Error('Mất kết nối.');
  if(_pending.base!==(base?.updated_at||null))throw {code:'40001'};
  if(!pqLegacy){
    const result=await quizCloudRequest(sb.rpc('quiz_personal_patch',{
      p_quiz_id:quiz_id,p_icon_id:icon_id,p_user_id:user_id,p_base:_pending.base,p_patch:pqPatch(payload,base?.payload)
    }));
    if(generation!==pqGeneration||pqProject()!==pqSessionProject||user_id!==currentUser?.id)throw Error('Phiên đã thay đổi.');
    if(!result.error){
      if(typeof result.data!=='string'||!Number.isFinite(Date.parse(result.data)))throw Error('Chưa có xác nhận.');
      return result.data;
    }
    if(result.error.code!=='PGRST202')throw result.error;
    pqLegacy=true;
  }
  // Pre-migration servers still support guarded updates through PostgREST.
  const updated_at=new Date(Math.max(Date.now(),(Date.parse(_pending.base)||0)+1)).toISOString();
  const table=sb.from('quiz_personal_attempts');
  const query=_pending.base
    ?table.update({payload,updated_at}).eq('quiz_id',quiz_id).eq('icon_id',icon_id).eq('user_id',user_id).eq('updated_at',_pending.base)
    :table.insert({quiz_id,icon_id,user_id,payload,updated_at});
  const {data,error}=await quizCloudRequest(query.select('updated_at'));
  if(error)throw error;
  if(!data?.[0]?.updated_at)throw {code:'40001'};
  return data[0].updated_at;
}
// A lost response can leave a committed operation followed by a CAS conflict.
// Confirm only the exact operation; never fetch another member's payload.
async function pqCommittedStamp(snapshot){
  try{
    const {quiz_id,icon_id,user_id,_pending}=snapshot;
    const result=await quizCloudRequest(getSbClient().from('quiz_personal_attempts')
      .select('updated_at,sync_id:payload->>_syncId')
      .eq('quiz_id',quiz_id).eq('icon_id',icon_id).eq('user_id',user_id),5000);
    const row=result.data?.[0];
    if(result.error||!Array.isArray(result.data)||result.data.length!==1||row?.sync_id!==_pending.id||
       typeof row.updated_at!=='string'||!Number.isFinite(Date.parse(row.updated_at)))return null;
    return row.updated_at;
  }catch{return null;}
}
function pqDrain(row){
  const key=pqKey(row.quiz_id,row.icon_id), generation=pqGeneration;
  pqCancel(key);
  if(pqQueues.has(key))return pqQueues.get(key);
  if(!pqServerRows.has(row.quiz_id)){
    const qz=quizById(row.quiz_id);
    if(!qz||row.user_id!==currentUser?.id||pqProject()!==pqSessionProject)return false;
    return pqFetch(qz,true).then(ok=>ok&&generation===pqGeneration&&
      (pqOwnAny(qz)===row?pqDrain(row):!pqOwnAny(qz)?._pending));
  }
  const active=()=>generation===pqGeneration && pqProject()===pqSessionProject && row.user_id===currentUser?.id;
  const job=Promise.resolve().then(async()=>{
    while(active() && row._pending && !pqConflicts.has(key)){
      if(pqNoteTimers.has(row))pqWriteLocal(row);
      // Finish the uncertain operation before sending edits made after its lost reply.
      // The failed snapshot is isolated from the mutable local draft.
      const failed=pqFailures.get(key)?.snapshot;
      const snapshot=failed&&failed._pending.base===row._pending.base?failed:structuredClone(row);
      snapshot.payload._syncId=snapshot._pending.id;
      try{
        let stamp;
        try{stamp=await pqSend(snapshot);}
        catch(e){
          if(!active()||!['40001','23505'].includes(e.code)||pqFailures.get(key)?.id!==snapshot._pending.id)throw e;
          const before=pqServer(snapshot),failure=pqFailures.get(key);
          failure.checking=true;pqNotify(row);
          try{stamp=await pqCommittedStamp(snapshot);}
          finally{failure.checking=false;}
          if(!active())return false;
          const current=pqServer(snapshot);
          // A newer concurrent read must not be replaced by an older acknowledgement.
          if(!stamp||(current!==before&&current?.updated_at!==stamp))throw e;
        }
        if(!active())return false;
        // A successful RPC can also acknowledge an older revision after a concurrent read.
        const observed=pqServer(snapshot)?.updated_at||null;
        if(observed!==snapshot._pending.base&&observed!==stamp)throw {code:'40001'};
        delete snapshot._pending;
        snapshot.updated_at=stamp;
        const rows=pqServerRows.get(row.quiz_id)||[];
        pqServerRows.set(row.quiz_id,[...rows.filter(r=>r.icon_id!==row.icon_id),snapshot]);
        pqFailures.delete(key);
        if(row._pending.id===snapshot.payload._syncId){
          delete row._pending;
          row.updated_at=stamp;
          row.payload._syncId=snapshot.payload._syncId;
        }else row._pending.base=stamp;
        pqWriteLocal(row);
      }catch(e){
        if(!active())return false;
        if(['40001','23505'].includes(e.code))pqConflicts.add(key);
        else{
          const count=(pqFailures.get(key)?.count||0)+1;
          const delay=[3000,10000,30000,60000][Math.min(count-1,3)];
          // A transport failure is ambiguous; a definite SQL error is not.
          const uncertain=failed===snapshot||!e?.code||/^(08|57P0[123]|PGRST00)/.test(e.code);
          pqFailures.set(key,{count,delay,id:snapshot._pending.id,snapshot:uncertain?snapshot:null,message:quizCloudError(e)});
          pqSchedule(row,delay);
        }
        return false;
      }
    }
    return active()&&!row._pending;
  }).finally(()=>{if(pqQueues.get(key)===job){pqQueues.delete(key);pqNotify(row);}});
  pqQueues.set(key,job);pqNotify(row);
  return job;
}
function pqSave(row){return pqTouch(row,true);}
function pqTouch(row, immediate=false){
  pqEnsureSessionScope();
  if(!currentUser||row.user_id!==currentUser.id)return false;
  const base=row._pending?row._pending.base:(pqServer(row)?.updated_at||(row._confirmed?row.updated_at:null));
  row._pending={id:crypto.randomUUID(),base};
  pqSetRow(row);pqWriteLocal(row);pqNotify(row);
  if(immediate)return pqDrain(row);
  if(!pqQueues.has(pqKey(row.quiz_id,row.icon_id)))pqSchedule(row,1500);
}
function pqFlushAll(){
  pqFlushNotes();
  const jobs=[...pqQueues.values()];
  for(const {row,fetch} of [...pqTimers.values()]){
    if(fetch){pqCancel(pqKey(row.quiz_id,row.icon_id));jobs.push(pqFetch(fetch,true));}
    else jobs.push(pqDrain(row));
  }
  return Promise.all(jobs);
}
window.addEventListener('online',()=>{pqFlushAll();const qz=quizById(quizState.activeId);if(qz?.personalFirst)pqFetch(qz,true);});
window.addEventListener('pagehide',pqFlushAll);
document.addEventListener('visibilitychange',()=>{if(document.hidden)pqFlushAll();});
function pqDraft(row,q) {
  const p=pqData(row); row.payload=p;
  p.drafts ||= {};
  return p.drafts[q.id] ||= {selected:'',confidence:'',reason:''};
}
function pqValid(d,q) {
  return !!d && choiceValid(q,d.selected);
}
function pqSnapshot(q) {
  return {stem:q.stem||'',options:structuredClone(q.options||{}),num:q.num,source:q.source||'',stemImages:structuredClone(q.stemImages||[])};
}
function pqQuestionContentChanged(snapshot,q) {
  if(!snapshot||!q)return false;
  return (snapshot.stem||'')!==(q.stem||'') || quizOptionKeys({options:{...snapshot.options,...q.options}}).some(letter=>(snapshot.options?.[letter]||'')!==(q.options?.[letter]||'')) || JSON.stringify(snapshot.stemImages||[])!==JSON.stringify(q.stemImages||[]);
}
function pqDraftNeedsReview(d,q) { return !!d?.selected && pqQuestionContentChanged(d.question,q); }
// A revision is recorded when a valid answer is left, changed, or submitted.
function pqRecord(row,q) {
  const d=pqDraft(row,q);
  // Old drafts must be recorded against their original version, even when a choice has since been removed.
  if(!pqValid(d,d.question||q))return false;
  const p=pqData(row);p.histories||={};
  const history=p.histories[q.id]||=[];
  const snapshot=d.question||pqSnapshot(q);
  const last=history.at(-1);
  if(last && last.selected===d.selected && last.confidence===d.confidence && last.reason===d.reason && last.worksheetSource===d.worksheetSource && JSON.stringify(last.importImages||[])===JSON.stringify(d.importImages||[]) && JSON.stringify(last.question)===JSON.stringify(snapshot))return false;
  history.push({...(d.worksheetSource?{worksheetSource:d.worksheetSource}:{}),selected:d.selected,confidence:d.confidence,reason:d.reason,importImages:[...(d.importImages||[])],at:new Date().toISOString(),question:snapshot});
  return true;
}
// Journal only text during a typing burst. The full attempt can contain MB of images.
let pqRenderedQuestion=null;
const pqNoteKeys=new WeakMap(),pqNoteTimers=new Map();
function pqStopNote(row){
  clearTimeout(pqNoteTimers.get(row)?.timer);
  pqNoteTimers.delete(row);
}
function pqFlushNotes(){
  for(const row of pqNoteTimers.keys())pqWriteLocal(row);
}
function pqReasonInput(ev){
  pqEnsureSessionScope();
  const qz=quizById(quizState.activeId),row=qz&&pqOwn(qz),q=qz?.questions?.[quizState.qIdx];
  const el=document.getElementById('pqReason');
  // Rendering already checks the snapshot and marks stale questions read-only.
  if(!row||!q||!el||el.readOnly||(ev&&ev.target!==el)||quizState.mode!=='personal')return;
  const d=pqDraft(row,q);
  if(pqRenderedQuestion&&pqRenderedQuestion!==q){
    if(q.id!==pqRenderedQuestion.id||pqDraftNeedsReview(d,q)){
      el.readOnly=true;
      toast('Đề đã thay đổi. Hãy sao chép ghi chú và mở lại câu hỏi.');
      return;
    }
    pqRenderedQuestion=q;
  }
  if(d.reason===el.value&&ev?.type!=='compositionend')return;
  d.reason=el.value;
  let burst=pqNoteTimers.get(row);
  if(!burst){
    const parent=row._pending?.id;
    const base=parent?row._pending.base:(pqServer(row)?.updated_at||(row._confirmed?row.updated_at:null));
    burst={parent,base,queueKey:pqLocalKey(row.quiz_id,row.icon_id,row.user_id)};
  }
  // Another tab may already have recovered the previous text. An ACK for
  // that version must never retire a later edit in the same typing burst.
  const previous=pqNoteKeys.get(row);
  const {id,base}=row._pending={id:crypto.randomUUID(),base:burst.base};
  const k=burst.queueKey+':note:'+id;
  try{
    localStorage.setItem(k,JSON.stringify({id,base,parent:burst.parent,q:q.id,text:d.reason,at:Math.max(Date.now(),(row._savedAt||0)+1)}));
    pqNoteKeys.set(row,k);
    if(previous)localStorage.removeItem(previous);
  }catch{} // Full checkpoint below also supports IndexedDB-only storage.
  pqCancel(pqKey(row.quiz_id,row.icon_id));
  clearTimeout(burst.timer);
  burst.timer=setTimeout(()=>pqWriteLocal(row),ev?.isComposing?5000:650);
  pqNoteTimers.set(row,burst);
  if(!pqQueues.has(pqKey(row.quiz_id,row.icon_id)))pqSchedule(row,ev?.isComposing?6000:1500);
}
for(const type of ['input','compositionend'])document.addEventListener(type,ev=>{
  if(ev.target?.id==='pqReason')pqReasonInput(ev);
});
document.addEventListener('focusout',ev=>{if(ev.target?.id==='pqReason')pqFlushNotes();});
function pqLeave(qz,row) {
  if(!qz||!row)return;
  const q=qz.questions?.[quizState.qIdx];
  if(q&&pqRecord(row,q))pqTouch(row);
}
async function pqOpen(qz) {
  pqEnsureSessionScope();
  pqIcon='';pqGroupId='';pqError='';pqLoadingId=qz.id;
  quizState.activeId=qz.id;quizState.mode='personalHub';quizState.qIdx=0;
  go('review');render();
  await pqFetch(qz);
  if(quizState.activeId!==qz.id)return;
  pqLoadingId='';pqIcon=pqOwnAny(qz)?.icon_id||'';
  render();
}
function pqStatus(qz) {
  return '<div class="pq-member-status">'+PQ_MEMBERS.map(m=>{
    const row=(pqServerRows.get(qz.id)||[]).find(r=>r.icon_id===m.id);
    const meta=(pqProgressRows.get(qz.id)||[]).find(r=>r.icon_id===m.id);
    const p=row?pqProgress(qz,row):{count:Number(meta?.completed_count||0),total:qz.questions.length,done:!!meta && meta.total_count===qz.questions.length && meta.total_count>0 && meta.completed_count===meta.total_count};
    return '<div class="pq-member-row"><span class="pq-ico">'+pqIconHtml(m.id)+'</span><div><b>'+esc(m.name)+'</b><small>'+p.count+'/'+p.total+' câu đã nộp hợp lệ</small>'+progress(p.total?Math.round(p.count*100/p.total):0)+'</div><span class="q-badge '+(p.done?'q-sure':'q-unsure')+'">'+(p.done?'Hoàn thành':'Chưa xong')+'</span></div>';
  }).join('')+'</div>';
}
function pqHub(qz) {
  const own=pqOwnAny(qz), ownDone=pqCanReview(qz), ready=pqGroupReady(qz)&&ownDone;
  const flagged=(qz.questions||[]).filter(q=>quizQuestionIssues(q).length).length;
  return '<div class="quiz-topbar spread row">'+btn('‹ Danh sách bộ đề','quizBack','','link')+'<div class="row">'+btn('↻ Đồng bộ','pqRefresh',qz.id)+btn('Đổi chế độ','quizChangeMode',qz.id)+btn('Gắn bài','quizEditLinks',qz.id)+(currentUser?.app_metadata?.smart_import_admin===true?btn('AI Usage','pqAIUsage',qz.id):'')+'</div></div>'+
    '<div class="head"><h1>'+esc(qz.title)+'</h1><p>Làm đề cá nhân trước · '+qz.questions.length+' câu</p></div>'+
    '<div class="card pq-hub"><h3>Chọn biểu tượng thành viên</h3><div class="pq-choices">'+PQ_MEMBERS.map(m=>'<button type="button" class="pq-choice '+(own?.icon_id===m.id?'on':'')+'" data-a="pqChoose" data-id="'+m.id+'"><span class="pq-ico">'+pqIconHtml(m.id)+'</span><b>'+esc(m.label)+'</b><small>'+esc(m.name)+'</small></button>').join('')+'</div>'+
    (pqLoadingId===qz.id?'<p class="muted">Đang tải tiến độ…</p>':'')+(quizPendingLocal(qz)?'<p class="pq-warning">Bộ đề đang chờ đồng bộ nhóm. Bấm Đồng bộ để thử lại nếu bị gián đoạn.</p>':'')+(pqError?'<p class="pq-warning">'+esc(pqError)+'</p>':'')+
    pqSyncHtml(qz)+'<h3>Tiến độ làm đề</h3>'+pqStatus(qz)+
    '<div class="row pq-actions">'+(ownDone?btn('Xem đáp án & lịch sử','pqReview',qz.id,'primary'):'')+
    (own?btn('Nhập bài làm','pqImportAttempt',qz.id,'primary'):'')+
    (ready?btn('Giải đề chung','pqGroup',qz.id,'primary'):'<button type="button" disabled>🔒 Giải đề chung (chờ đủ 3 thành viên)</button>')+
    (ready&&qz.completed?btn('Kết quả chung','pqGroupResult',qz.id):'')+
    (ownDone?btn('✏️ Quản lý câu hỏi','quizManageQs',qz.id):flagged?btn('⚠ Kiểm tra '+flagged+' câu báo lỗi','quizManageQs',qz.id):'')+(quizHasLegacyFallback(qz)?btn('Khôi phục từ Word gốc','quizRestoreSource',qz.id,'chip'):'')+'</div></div>';
}
function pqHistoryRows(qz,q) {
  return (pqRows.get(qz.id)||[]).flatMap(row=>
    (pqData(row).histories?.[q.id]||[]).map((h,i,all)=>({...h,importPool:row.payload,icon:row.icon_id,number:i+1,latest:i===all.length-1})));
}
function pqBubbles(qz,q,letter) {
  if(!qz.personalFirst || !(pqCanReview(qz)||pqGroupReady(qz)))return '';
  const h=pqHistoryRows(qz,q).filter(x=>choiceLetters(x.selected).includes(letter));
  if(!h.length)return '';
  return '<span class="pq-bubbles"><span class="pq-count" title="Số thành viên chọn đáp án này ở lần mới nhất của phiên bản hiện tại">'+h.filter(x=>x.latest&&!pqQuestionContentChanged(x.question,q)).length+'/3</span>'+h.map(x=>{const old=pqQuestionContentChanged(x.question,q);return '<span class="pq-bubble '+(x.latest?'pq-latest':'')+(old?' pq-old':'')+'" title="'+esc((pqMember(x.icon)?.name||x.icon)+' · L'+x.number+(x.latest?' · gần nhất':'')+(old?' · phiên bản cũ':''))+'">'+pqIconHtml(x.icon)+' L'+x.number+(old?' (cũ)':'')+'</span>';}).join('')+'</span>';
}
function pqDetails(qz,q) {
  if(!qz.personalFirst||!(pqCanReview(qz)||pqGroupReady(qz)))return '';
  const h=pqHistoryRows(qz,q);
  return '<details class="card pq-details"><summary>💬 Lời giải thích và lịch sử thành viên ('+h.length+')</summary>'+
    (h.length?'<div class="pq-table-wrap"><table class="pq-table"><thead><tr><th>Thành viên / Lần</th><th>Đáp án</th><th>Độ tự tin</th><th>Giải thích</th></tr></thead><tbody>'+h.map(x=>{
      const changed=pqQuestionContentChanged(x.question,q);
      return '<tr><td><span class="pq-bubble">'+pqIconHtml(x.icon)+' L'+x.number+'</span><small>'+esc(pqMember(x.icon)?.name||x.icon)+'</small>'+(x.latest?'<small>Gần nhất</small>':'')+'<small>'+esc(new Date(x.at).toLocaleString('vi-VN'))+'</small></td><td><b>'+esc(x.selected)+'</b><small>'+esc(choiceText(x.question,x.selected))+'</small></td><td>'+(['sure','unsure'].includes(x.confidence)?'<span class="q-badge '+CONF_META[x.confidence].cls+'">'+CONF_META[x.confidence].label+'</span>':'—')+'</td><td><div class="pq-reason-text">'+esc(x.reason||'')+'</div>'+(x.worksheetSource?'<small>Nguồn: '+esc(x.worksheetSource)+'</small>':'')+paiImageHtml(x.importPool,x.importImages)+(changed?'<details><summary>Phiên bản câu hỏi khi trả lời</summary><p>'+esc(x.question.stem)+'</p>'+Object.entries(x.question.options||{}).map(([k,v])=>'<p>'+esc(k+'. '+v)+'</p>').join('')+'</details>':'')+'</td></tr>';
    }).join('')+'</tbody></table></div>':'<p class="muted">Chưa có lịch sử trả lời.</p>')+'</details>';
}
function pqPersonal(qz,view=false) {
  const row=pqOwn(qz)||pqOwnAny(qz);
  if(!row || (view&&!pqCanReview(qz)))return pqHub(qz);
  pqIcon=row.icon_id;
  const qs=qz.questions||[];if(!qs.length)return pqHub(qz);
  quizState.qIdx=Math.max(0,Math.min(quizState.qIdx,qs.length-1));
  const q=qs[quizState.qIdx],d=pqDraft(row,q),p=pqProgress(qz,pqServer(row));
  const stale=view?pqQuestionContentChanged(pqData(row).histories?.[q.id]?.at(-1)?.question,q):pqDraftNeedsReview(d,q);
  pqRenderedQuestion=q;
  const displayAnswer=view?(pqData(row).histories?.[q.id]?.at(-1)?.selected||''):d.selected;
  const complete=qs.filter(item=>pqValid(pqData(row).drafts?.[item.id],item)&&!pqDraftNeedsReview(pqData(row).drafts?.[item.id],item)).length;
  const grid=qs.map((item,i)=>{const dd=pqData(row).drafts?.[item.id]||{},flag=quizQuestionIssues(item).length||pqDraftNeedsReview(dd,item);return '<button class="q-pill '+(dd.confidence?CONF_META[dd.confidence]?.cls||'':'')+(i===quizState.qIdx?' q-cur':'')+(flag?' q-import-flagged':'')+'" data-a="pqJump" data-id="'+i+'">'+item.num+' · '+esc(dd.selected||'–')+(flag?' ⚠':'')+'</button>';}).join('');
  const imgs=(q.stemImages||[]).map((src,i)=>'<img src="'+esc(src)+'" alt="Hình câu '+q.num+'" data-a="quizZoomImg" data-id="'+i+'">').join('');
  const opts=quizOptionKeys(q).map(letter=>q.options?.[letter]?'<button type="button" aria-pressed="'+choiceLetters(displayAnswer).includes(letter)+'" class="q-opt '+(choiceLetters(displayAnswer).includes(letter)?'on':'')+(view&&refLetters(q.refAnswer).includes(letter)?' is-ref':'')+'" '+(view?'disabled':'data-a="pqOption" data-id="'+letter+'"')+'><span class="q-letter">'+letter+'</span><span class="q-opt-text" data-pq-field="'+esc(letter)+'">'+pqMarkedText(q.options[letter],d,letter)+'</span>'+(view&&refLetters(q.refAnswer).includes(letter)?'<span class="q-ref-tag">Đáp án tham khảo</span>':'')+(view?pqBubbles(qz,q,letter):'')+'</button>':'').join('');
  return '<div class="quiz-topbar spread row pq-top">'+btn('‹ Tiến độ bộ đề','pqHub','','link')+'<b>'+esc(qz.title)+'</b><span class="pq-bubble">'+pqIconHtml(row.icon_id)+esc(pqMember(row.icon_id)?.name||'')+'</span><div class="row">'+(view?btn('Làm lại / sửa đáp án','pqResume',qz.id,'primary'):btn('Nộp bài','pqSubmit',qz.id,'primary'))+'<button type="button" data-study-search>Tìm câu hỏi</button>'+btn('Đổi chế độ','quizChangeMode',qz.id)+btn('Tải mẫu Word hiện tại','pqExportAttempt',qz.id)+btn('Nhập bài làm','pqImportAttempt',qz.id)+(pqGroupReady(qz)?btn('Giải đề chung','pqGroup',qz.id):'')+'</div></div>'+
  pqSyncHtml(qz,true)+(pqError?'<p class="pq-warning">'+esc(pqError)+'</p>':'')+
  '<div class="quiz-layout pq-layout"><aside class="card quiz-nav-card">'+quizPanel(qz,complete,true)+'<div class="q-grid" id="quizPanelGrid" tabindex="0" role="region" aria-label="Danh sách câu cá nhân">'+grid+'</div><small class="muted">Đã nộp hợp lệ: '+p.count+'/'+p.total+'. Tiến độ tự động lưu theo tài khoản & biểu tượng.</small></div></aside>'+
  '<div class="quiz-main-col"><article class="card quiz-question-card"><div class="q-eyebrow">Câu '+q.num+'/'+qs.length+quizSourceNumber(q)+(view?' · Đối chiếu đáp án':' · Làm đề cá nhân')+'</div>'+(view?'':'<div class="pq-marker"><button type="button" data-pq-mark="add">Tô sáng</button><button type="button" data-pq-mark="clear">Xóa tô sáng</button></div>')+'<h3 class="q-stem" data-pq-field="stem">'+pqMarkedText(q.stem,d,'stem')+'</h3>'+quizQuestionIssueNotice(q,quizState.qIdx,true)+(stale?'<div class="q-import-warning" role="status"><b>Nội dung câu đã được sửa sau lần bạn chọn đáp án.</b><p>Lịch sử cũ được giữ nguyên. '+(view?'Bấm Làm lại / sửa đáp án để xác nhận lại.':'Chọn lại đáp án cho phiên bản mới.')+'</p></div>':'')+(imgs?'<div class="q-stem-imgs">'+imgs+'</div>':'')+(view?'':choiceControl(q,d,'pqMulti'))+'<div class="q-opts">'+opts+'</div>'+
  (view?'<p><b>Đáp án cá nhân gần nhất:</b> '+esc(displayAnswer||'–')+'</p>':'<div class="q-conf-row"><small>Mức độ tự tin (tùy chọn)</small>'+['sure','unsure'].map(k=>'<button class="q-conf-btn '+CONF_META[k].cls+(d.confidence===k?' active':'')+'" data-a="pqConfidence" data-id="'+k+'"'+(stale?' disabled':'')+'>'+CONF_META[k].label+'</button>').join('')+'</div><label for="pqReason"><b>Lời giải thích (tùy chọn)</b></label><textarea id="pqReason" rows="5" placeholder="Giải thích vì sao chọn đáp án này…"'+(stale?' readonly':'')+'>'+esc(d.reason||'')+'</textarea>'+pqNoteTools(row,d,stale)+'<small class="muted">Chỉ cần chọn đáp án để nộp bài.</small>')+
  (!view&&d.worksheetSource?'<details><summary>Nguồn từ bài làm Word</summary><p style="white-space:pre-wrap">'+esc(d.worksheetSource)+'</p></details>':'')+
  '<div class="quiz-nav-footer">'+btn('‹ Câu trước','pqPrev','',quizState.qIdx===0?'disabled':'')+'<small>'+ (quizState.qIdx+1)+'/'+qs.length+'</small>'+(quizState.qIdx<qs.length-1?btn('Câu sau ›','pqNext','','primary'):view?btn('Về tiến độ','pqHub','','primary'):btn('Nộp bài','pqSubmit',qz.id,'primary'))+'</div></article>'+
  (view?pqDetails(qz,q)+'<article class="card"><h3>Đáp án và giải thích tham khảo</h3><p>'+esc(q.refAnswer||'Chưa có')+'</p>'+renderExplHtmlForView(q.explanationHtml||'')+'</article>':'')+'</div></div>';
}
async function pqHandle(a,id){
  pqEnsureSessionScope();
  const target=quizById(id||quizState.activeId);
  const qz=quizById(quizState.activeId);
  if((a==='quizOpen'||a==='quizResult') && target?.personalFirst){await pqOpen(target);return true;}
  if(a==='quizBack'&&qz?.personalFirst&&['personal','personalReview','personalHub'].includes(quizState.mode)){
    if(quizState.mode==='personal')pqLeave(qz,pqOwn(qz));quizState.mode='list';render();return true;
  }
  if(qz?.personalFirst && ['take','result'].includes(quizState.mode) && ['quizMulti','quizSelectOpt','quizSetConf','quizFinish','quizSaveExpl'].includes(a) && (pqGroupId!==qz.id || !pqGroupReady(qz) || !pqCanReview(qz))){toast('Cả ba thành viên cần hoàn thành đề trước.');quizState.mode='personalHub';render();return true;}
  if(a==='quizZoomImg'&&typeof pqZoom==='function'){
    const src=qz?.questions?.[quizState.qIdx]?.stemImages?.[Number(id)];
    if(src)pqZoom(src,quizState.qIdx+1);
    return true;
  }
  if(!a.startsWith('pq'))return false;
  if(!qz?.personalFirst)return true;
  const row=pqOwn(qz)||pqOwnAny(qz),q=qz.questions?.[quizState.qIdx];
  switch(a){
    case 'pqAIUsage': await paiUsage();return true;
    case 'pqExportAttempt': if(row&&confirm(paiIdentity(qz,row)+'\nTải mẫu Word trống? Nếu đã làm trên mẫu cũ, hãy chọn Nhập bài làm.')){try{await paiExport(qz);}catch(e){toast(e.message);}}return true;
    case 'pqImportAttempt': if(row)paiOpen(qz,row);return true;
    case 'pqResolve': {
      if(!row||pqBusy||!pqConflicts.has(pqKey(qz.id,row.icon_id)))return true;
      const generation=pqGeneration;
      if(!await pqFetch(qz)||generation!==pqGeneration||pqOwnAny(qz)!==row||quizState.activeId!==qz.id){
        render();return true;
      }
      if(!confirm('Tải bản nháp dạng JSON về máy và chuyển sang bản trên máy chủ?'))return true;
      const link=document.createElement('a');
      link.href=URL.createObjectURL(new Blob([JSON.stringify(row)],{type:'application/json'}));
      link.download='ban-nhap-'+qz.id+'.json';link.click();
      setTimeout(()=>URL.revokeObjectURL(link.href),60000);
      if(!confirm('Chỉ tiếp tục nếu đã tải được bản nháp. Dùng bản máy chủ?'))return true;
      const key=pqKey(qz.id,row.icon_id);
      pqConflicts.delete(key);pqFailures.delete(key);pqCancel(key);
      pqRows.set(qz.id,structuredClone(pqServerRows.get(qz.id)||[]));
      const fresh=pqOwnAny(qz);
      if(fresh)pqWriteLocal(fresh,row);
      else{
        delete row._pending;
        pqWriteLocal({...row,payload:null},row);
      }
      quizState.mode='personalHub';await pqFetch(qz);render();return true;
    }
    case 'pqRefresh': {
      if(pqBusy)return true;
      pqBusy=true;try{
        if((!qz.shared || quizPendingLocal(qz)) && !await retryQuizUpload(qz)){pqError='Bộ đề chưa đồng bộ nhóm. '+(qz.syncError||'Hãy thử lại.');render();return true;}
        if(await pqFetch(quizById(qz.id)||qz,true)){
          const pending=pqOwnAny(qz);
          if(pending?._pending)await pqDrain(pending);
        }
        render();
      }finally{pqBusy=false;}return true;
    }
    case 'pqChoose': {
      const m=pqMember(id); if(!m)return true;
      modal('Xác nhận thành viên','<div class="pq-confirm"><span class="pq-ico">'+pqIconHtml(id)+'</span><p><b>Bạn có phải là '+esc(m.name)+' không?</b></p><div class="row">'+btn('Không','close')+btn('Đúng rồi','pqConfirm',id,'primary')+'</div></div>');return true;
    }
    case 'pqConfirm': {
      if(pqBusy)return true;
      pqBusy=true;try{
        const generation=pqGeneration,ok=await pqFetch(qz);
        if(generation!==pqGeneration||currentUser?.id!==pqSessionUser||pqProject()!==pqSessionProject)return true;
        if(!ok){
          const cached=pqOwnAny(qz);
          if(!cached||cached.icon_id!==id||!(cached._confirmed||cached._pending)){toast(pqError);return true;}
          pqIcon=id;dlg.close();quizState.qIdx=Number(cached.payload.cursor)||0;
          quizState.mode='personal';render();return true;
        }
        const claimed=(pqRows.get(qz.id)||[]).find(r=>r.icon_id===id);
        const other=pqOwnAny(qz);
        if((claimed&&claimed.user_id!==currentUser.id)||(!claimed&&(pqProgressRows.get(qz.id)||[]).some(p=>p.icon_id===id))){toast('Biểu tượng này đã được thành viên khác chọn.');return true;}
        if(other&&other.icon_id!==id){toast('Tài khoản đã có bài làm với biểu tượng '+pqMember(other.icon_id)?.label+'.');return true;}
        pqIcon=id;
        const rr=claimed||{quiz_id:qz.id,icon_id:id,user_id:currentUser.id,payload:{drafts:{},histories:{},submittedIds:[],cursor:0},updated_at:new Date().toISOString()};
        if(!claimed){if(!await pqSave(rr)){toast(pqSyncStatus(qz));return true;}pqSetRow(rr);pqWriteLocal(rr);}
        else if(!rr._pending)pqWriteLocal(rr);
        dlg.close();quizState.qIdx=Number(rr.payload.cursor)||0;quizState.mode=pqCanReview(qz)?'personalReview':'personal';render();
      }finally{pqBusy=false;}return true;
    }
    case 'pqResume': if(row){if(!row._pending)pqWriteLocal(row);pqIcon=row.icon_id;quizState.mode='personal';render();}return true;
    case 'pqHub': if(quizState.mode==='personal')pqLeave(qz,row);quizState.mode='personalHub';await pqFetch(qz);render();return true;
    case 'pqReview': if(row&&pqCanReview(qz)){pqIcon=row.icon_id;quizState.mode='personalReview';quizState.qIdx=Number(row.payload.cursor)||0;await pqFetch(qz);render();}return true;
    case 'pqGroup':
    case 'pqGroupResult': {
      if(quizState.mode==='personal')pqLeave(qz,row);
      if(!await pqFetch(qz)||!pqGroupReady(qz)||!pqCanReview(qz)){toast('Chờ cả 3 thành viên hoàn thành toàn bộ đề.');return true;}
      pqGroupId=qz.id;quizState.mode=a==='pqGroup'?'take':'result';quizState.qIdx=0;quizState.showRef=true;render();return true;
    }
    case 'pqMulti':
      if(row&&q&&quizState.mode==='personal'&&choiceToggleMode(q,pqDraft(row,q))){pqTouch(row);render();}
      return true;
    case 'pqOption': if(row&&q&&quizState.mode==='personal'&&/^[A-F]$/.test(id)&&q.options?.[id]){
      const d=pqDraft(row,q);
      const stale=pqDraftNeedsReview(d,q),next=choiceNext(q,d,id,stale);
      if(d.selected!==next||stale){
        pqRecord(row,q);
        d.selected=next;d.question=pqSnapshot(q);d.confidence='';
        pqTouch(row);render();
      }
      }return true;
    case 'pqConfidence': if(row&&q&&quizState.mode==='personal'&&['sure','unsure'].includes(id)&&!pqDraftNeedsReview(pqDraft(row,q),q)){const draft=pqDraft(row,q);draft.confidence=draft.confidence===id?'':id;pqTouch(row);render();}return true;
    case 'pqJump':case 'pqPrev':case 'pqNext': {
      if(quizState.mode==='personal')pqLeave(qz,row);
      quizState.qIdx=Math.max(0,Math.min(qz.questions.length-1,a==='pqJump'?Number(id):quizState.qIdx+(a==='pqNext'?1:-1)));
      if(row){row.payload.cursor=quizState.qIdx;pqTouch(row);}
      render();return true;
    }
    case 'pqSubmit': {
      if(typeof pqUploading!=='undefined'&&[...pqUploading].some(t=>t.row===row)){toast('Chờ đính ảnh xong rồi nộp bài.');return true;}
      if(!row||quizState.mode!=='personal'||pqBusy)return true;
      const selected=qz.questions.filter(item=>pqData(row).drafts?.[item.id]?.selected);
      const invalid=selected.filter(item=>!choiceValid(item,pqData(row).drafts[item.id].selected));
      const staleQuestions=selected.filter(item=>pqDraftNeedsReview(pqData(row).drafts[item.id],item));
      if(invalid.length||staleQuestions.length){
        modal('Chưa thể nộp bài','<p>Vui lòng bổ sung các câu sau:</p>'+
        (invalid.length?'<p><b>Đáp án đã được sửa:</b> '+esc(invalid.map(x=>x.num).join(', '))+'</p>':'')+
        (staleQuestions.length?'<p><b>Nội dung câu đã sửa, cần chọn lại:</b> '+esc(staleQuestions.map(x=>x.num).join(', '))+'</p>':'')+
        btn('Quay lại làm bài','close','','primary'));return true;
      }
      if(!selected.length){toast('Hãy trả lời ít nhất một câu trước khi nộp.');return true;}
      if(selected.length<qz.questions.length&&!confirm('Nộp một phần ('+selected.length+'/'+qz.questions.length+' câu)? Bạn có thể tiếp tục sau.'))return true;
      pqBusy=true;
      try {
        const ids=new Set(pqData(row).submittedIds||[]);
        selected.forEach(item=>{pqRecord(row,item);ids.add(item.id);});
        row.payload.submittedIds=[...ids];row.payload.cursor=quizState.qIdx;row.payload.lastSubmittedAt=new Date().toISOString();
        const synced=await pqTouch(row,true);
        if(currentUser?.id!==row.user_id||quizState.activeId!==qz.id)return true;
        if(!synced){toast('Máy chủ chưa xác nhận nộp bài. '+pqSyncStatus(qz));return true;}
        await pqFetch(qz);
        if(currentUser?.id!==row.user_id||quizState.activeId!==qz.id)return true;
        if(!selected.every(item=>pqServer(row)?.payload.submittedIds?.includes(item.id))){
          toast('Chưa xác nhận đủ câu đã nộp. Hãy đồng bộ lại.');return true;
        }
        quizState.mode=pqCanReview(qz)?'personalReview':'personalHub';
        toast(pqProgress(qz,row).done?'Đã hoàn thành bộ đề cá nhân!':'Đã nộp bài một phần.');render();
      } finally {pqBusy=false;}
      return true;
    }
    default:return true;
  }
}
function pqRender(qz) {
  pqEnsureSessionScope();
  if(!qz?.personalFirst)return null;
  if(quizState.mode==='personalHub')return pqHub(qz);
  if(quizState.mode==='personal')return pqPersonal(qz,false);
  if(quizState.mode==='personalReview')return pqPersonal(qz,true);
  if(['take','result'].includes(quizState.mode) && (pqGroupId!==qz.id || !pqGroupReady(qz) || !pqCanReview(qz)))return pqHub(qz);
  return null;
}
function pqEditorBusy(row){
  return document.activeElement?.id==='pqReason'||document.querySelector?.('dialog[open]')||
    (typeof pqUploading!=='undefined'&&[...pqUploading].some(t=>t.row===row))||
    !!window.getSelection?.()?.toString();
}
// Throttle only background reads. Explicit refresh, submission, recovery and writes
// still use pqFetch/pqDrain directly, including pending-draft conflict handling.
let pqAutoPollState=null;
function pqPollScope(qz){return JSON.stringify([pqSessionProject,pqSessionUser,pqGeneration,qz.id,quizState.mode]);}
function pqAutoPoll(qz,foreground=false){
  pqEnsureSessionScope();
  if(!currentUser?.id||!qz?.id)return;
  const scope=pqPollScope(qz);
  if(pqAutoPollState?.scope!==scope)pqAutoPollState={scope,next:0,last:-Infinity,failures:0,job:null};
  const state=pqAutoPollState,now=Date.now();
  if(state.job)return state.job;
  // Focus/visibility can refresh early after 12s, but cannot bypass error cooldown.
  if(now<state.next&&(!foreground||state.failures||now-state.last<12000))return;
  const previous=pqServerRows.get(qz.id),progress=pqProgressRows.get(qz.id);
  state.last=now;
  state.job=pqFetchOutcome(qz,true,true).then(outcome=>{
    const ok=outcome==='ok';
    if(pqAutoPollState!==state||outcome==='scope-changed')return ok;
    const changed=previous!==pqServerRows.get(qz.id)||progress!==pqProgressRows.get(qz.id);
    state.failures=outcome==='error'?Math.min(state.failures+1,3):0;
    // Unchanged: 60s. Changed/deferred/superseded: 12s. Actual errors: 60/120/240s.
    state.next=Date.now()+(state.failures?60000*2**(state.failures-1):ok&&!changed?60000:12000);
    return ok;
  }).finally(()=>{state.job=null;});
  return state.job;
}
function pqFollow(foreground=false){
  if(page!=='review'||quizState.mode!=='personal'||pqBusy||document.hidden||navigator.onLine===false)return;
  const qz=quizById(quizState.activeId),row=qz?.shared&&pqOwn(qz);
  if(!row||row._pending||pqEditorBusy(row))return;
  return pqAutoPoll(qz,foreground);
}
function pqFollowGroup(foreground=false){
  const qz=quizById(quizState.activeId);
  if(page==='review'&&qz?.personalFirst&&qz.shared&&navigator.onLine!==false&&['personalHub','personalReview','take','result'].includes(quizState.mode)&&!pqBusy&&!document.hidden&&!['quizExplEditor','pqReason'].includes(document.activeElement?.id)&&!document.querySelector('dialog[open]'))return pqAutoPoll(qz,foreground);
}
function pqForeground(){return quizState.mode==='personal'?pqFollow(true):pqFollowGroup(true);}
setInterval(pqFollow,6000);
window.addEventListener('focus',pqForeground);
document.addEventListener('visibilitychange',pqForeground);
document.addEventListener('focusout',ev=>{if(ev.target.id==='pqReason')setTimeout(()=>pqFollow(true),250);});
// Refresh member progress without disrupting an in-progress answer editor.
setInterval(pqFollowGroup,12000);

