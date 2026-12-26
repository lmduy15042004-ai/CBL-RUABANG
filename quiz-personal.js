// Individual preparation workflow for shared quizzes.
'use strict';
const PQ_MEMBERS = [
  {id:'doraemon', name:'Quần Hồng Chấm Bi', label:'Bi'},
  {id:'seiryu', name:'Chủ nhật CLB X', label:'LMD'},
  {id:'koi', name:'Bác sĩ đẹp gái', label:'Cá'}
];
const pqFetchJobs = new Map();
const pqRows = new Map(), pqServerRows = new Map(), pqProgressRows = new Map(), pqTimers = new Map(), pqQueues = new Map();
let pqSessionUser = '';
function pqEnsureSessionScope(){
  const owner=currentUser?.id||'';if(pqSessionUser===owner)return;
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
function pqLocalKey(qid,icon,user) { return 'cbl-personal-quiz-v1:'+user+':'+qid+':'+icon; }
function pqReadLocal(qid,icon) {
  try { const raw=JSON.parse(localStorage.getItem(pqLocalKey(qid,icon,currentUser?.id))||'null'); return raw && raw.user_id===currentUser?.id ? raw:null; } catch { return null; }
}
function pqWriteLocal(row) {
  try { localStorage.setItem(pqLocalKey(row.quiz_id,row.icon_id,row.user_id), JSON.stringify(row)); }
  catch { pqError='Bộ nhớ thiết bị đầy; vui lòng đợi đồng bộ trước khi rời đề.'; }
}
function pqSetRow(row) {
  const rows = pqRows.get(row.quiz_id)||[];
  pqRows.set(row.quiz_id,[...rows.filter(r=>r.icon_id!==row.icon_id),row]);
}
function pqFetch(qz, renderAfter=false) {
  pqEnsureSessionScope();
  const key = (currentUser?.id || '') + ':' + qz.id;
  if (pqFetchJobs.has(key)) return pqFetchJobs.get(key);
  const job = pqFetchImpl(qz, renderAfter).finally(()=>{if(pqFetchJobs.get(key)===job)pqFetchJobs.delete(key);});
  pqFetchJobs.set(key,job);
  return job;
}
async function pqFetchImpl(qz, renderAfter=false) {
  const owner = currentUser?.id;
  // Read only the signed-in account's saved row even if the server is unavailable.
  for (const member of PQ_MEMBERS) {
    const local = pqReadLocal(qz.id,member.id);
    if(local && !(pqRows.get(qz.id)||[]).some(r=>r.icon_id===member.id && (r.user_id!==owner || String(r.updated_at)>=String(local.updated_at))))pqSetRow(local);
  }
  if(!qz.shared && qz.userId===owner) {
    pqError='Bộ đề chưa xác nhận đồng bộ nhóm. Bấm Đồng bộ để tải lại bộ đề trước khi đồng bộ bài làm.';
    return false;
  }
  if (!currentUser || !getSbClient()) { pqError='Cần đăng nhập và kết nối Supabase.'; return false; }
  const beforeRows=JSON.stringify(pqRows.get(qz.id)||[]),beforeProgress=JSON.stringify(pqProgressRows.get(qz.id)||[]),beforeError=pqError;
  try {
    const [attempts,progressResult]=await Promise.all([
      quizCloudRequest(getSbClient().from('quiz_personal_attempts').select('*').eq('quiz_id',qz.id)),
      quizCloudRequest(getSbClient().rpc('quiz_personal_progress',{p_quiz_id:qz.id}))
    ]);
    if(currentUser?.id!==owner)return false;
    if(attempts.error) throw attempts.error;
    if(progressResult.error) throw progressResult.error;
    const rows=attempts.data||[];
    pqProgressRows.set(qz.id,progressResult.data||[]);
    pqServerRows.set(qz.id,structuredClone(rows));
    for(const m of PQ_MEMBERS) {
      const local=pqReadLocal(qz.id,m.id);
      const server=rows.find(r=>r.icon_id===m.id);
      if(local && (!server || (server.user_id===local.user_id && String(local.updated_at)>String(server.updated_at))) && (server || !(pqProgressRows.get(qz.id)||[]).some(p=>p.icon_id===m.id))) {
        if(!server || server.user_id===local.user_id) {
          const idx=rows.findIndex(r=>r.icon_id===m.id);
          if(idx>=0) rows[idx]=local; else rows.push(local);
          if(!pqQueues.has(pqKey(local.quiz_id,local.icon_id)))pqSave(local);
        }
      }
    }
    pqRows.set(qz.id,rows);
    pqError='';
    if(renderAfter && quizState.activeId===qz.id && page==='review' && quizState.mode!=='personal' && (beforeRows!==JSON.stringify(rows)||beforeProgress!==JSON.stringify(pqProgressRows.get(qz.id)||[])||beforeError!==pqError)) render();
    return true;
  } catch(e) {
    if(currentUser?.id!==owner)return false;
    pqError='Chưa tải được tiến độ cá nhân. '+quizCloudError(e);
    if(renderAfter && quizState.activeId===qz.id && page==='review' && quizState.mode!=='personal' && beforeError!==pqError) render();
    return false;
  }
}
function pqSave(row) {
  const key=pqKey(row.quiz_id,row.icon_id);
  const snapshot=structuredClone(row);
  const previous=pqQueues.get(key)||Promise.resolve();
  const job=previous.catch(()=>{}).then(async()=>{
    if(!currentUser || currentUser.id!==snapshot.user_id || !getSbClient()) return false;
    try {
      const {error}=await quizCloudRequest(getSbClient().from('quiz_personal_attempts').upsert(snapshot,{onConflict:'quiz_id,icon_id'}));
      if(currentUser?.id!==snapshot.user_id)return false;
      if(error) throw error;
      const serverRows=pqServerRows.get(snapshot.quiz_id)||[];
      pqServerRows.set(snapshot.quiz_id,[...serverRows.filter(r=>r.icon_id!==snapshot.icon_id),snapshot]);
      pqError='';
      return true;
    } catch(e) {
      if(currentUser?.id!==snapshot.user_id)return false;
      pqError='Chưa đồng bộ bài làm cá nhân. '+quizCloudError(e)+' Bấm Đồng bộ để thử lại.';
      return false;
    }
  });
  pqQueues.set(key, job);
  job.finally(()=>{if(pqQueues.get(key)===job) pqQueues.delete(key);});
  return job;
}
function pqTouch(row, immediate=false) {
  row.updated_at=new Date().toISOString();
  pqSetRow(row); pqWriteLocal(row);
  const key=pqKey(row.quiz_id,row.icon_id);
  if(pqTimers.has(key)) clearTimeout(pqTimers.get(key).timer);
  if(immediate) {pqTimers.delete(key); return pqSave(row);}
  const timer=setTimeout(()=>{pqTimers.delete(key);pqSave(row);},450);
  pqTimers.set(key,{timer,row});
}
function pqFlushAll() {
  for(const [key,{timer,row}] of pqTimers) {clearTimeout(timer);pqTimers.delete(key);pqSave(row);}
}
window.addEventListener('online',()=>{const qz=quizById(quizState.activeId);if(qz?.personalFirst)pqFetch(qz,true);});
window.addEventListener('pagehide',pqFlushAll);
document.addEventListener('visibilitychange',()=>{if(document.hidden)pqFlushAll();});
function pqDraft(row,q) {
  const p=pqData(row); row.payload=p;
  p.drafts ||= {};
  return p.drafts[q.id] ||= {selected:'',confidence:'',reason:''};
}
function pqValid(d,q) {
  return !!d && !!q.options?.[d.selected] && ['sure','unsure'].includes(d.confidence) && !!String(d.reason||'').trim();
}
function pqSnapshot(q) {
  return {stem:q.stem||'',options:structuredClone(q.options||{}),num:q.num,source:q.source||'',stemImages:structuredClone(q.stemImages||[])};
}
function pqQuestionContentChanged(snapshot,q) {
  if(!snapshot||!q)return false;
  return (snapshot.stem||'')!==(q.stem||'') || quizOptionKeys({options:{...snapshot.options,...q.options}}).some(letter=>(snapshot.options?.[letter]||'')!==(q.options?.[letter]||'')) || JSON.stringify(snapshot.stemImages||[])!==JSON.stringify(q.stemImages||[]);
}
function pqDraftNeedsReview(d,q) { return !!d?.selected && pqQuestionContentChanged(d.question,q); }
// A revision is recorded when a fully explained answer is left, changed, or submitted.
function pqRecord(row,q) {
  const d=pqDraft(row,q);
  // Old drafts must be recorded against their original version, even when a choice has since been removed.
  if(!pqValid(d,d.question||q))return false;
  const p=pqData(row);p.histories||={};
  const history=p.histories[q.id]||=[];
  const snapshot=d.question||pqSnapshot(q);
  const last=history.at(-1);
  if(last && last.selected===d.selected && last.confidence===d.confidence && last.reason===d.reason && JSON.stringify(last.importImages||[])===JSON.stringify(d.importImages||[]) && JSON.stringify(last.question)===JSON.stringify(snapshot))return false;
  history.push({selected:d.selected,confidence:d.confidence,reason:d.reason,importImages:[...(d.importImages||[])],at:new Date().toISOString(),question:snapshot});
  return true;
}
function pqReasonInput(){
  const qz=quizById(quizState.activeId),row=qz&&pqOwn(qz),q=qz?.questions?.[quizState.qIdx];
  if(!row||!q)return;
  const el=document.getElementById('pqReason');
  if(el&&!pqDraftNeedsReview(pqDraft(row,q),q)){pqDraft(row,q).reason=el.value;pqTouch(row);}
}
document.addEventListener('input',ev=>{if(ev.target?.id==='pqReason')pqReasonInput();});
function pqLeave(qz,row) {
  if(!qz||!row)return;
  const q=qz.questions?.[quizState.qIdx];
  if(q) pqRecord(row,q);
  row.payload.cursor=quizState.qIdx;
  pqTouch(row);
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
  return '<div class="quiz-topbar spread row">'+btn('‹ Danh sách bộ đề','quizBack','','link')+'<div class="row">'+btn('↻ Đồng bộ','pqRefresh',qz.id)+btn('🔗 Cài đặt đề','quizEditLinks',qz.id)+(currentUser?.app_metadata?.smart_import_admin===true?btn('AI Usage','pqAIUsage',qz.id):'')+'</div></div>'+
    '<div class="head"><h1>'+esc(qz.title)+'</h1><p>Làm đề cá nhân trước · '+qz.questions.length+' câu</p></div>'+
    '<div class="card pq-hub"><h3>Chọn biểu tượng thành viên</h3><div class="pq-choices">'+PQ_MEMBERS.map(m=>'<button type="button" class="pq-choice '+(own?.icon_id===m.id?'on':'')+'" data-a="pqChoose" data-id="'+m.id+'"><span class="pq-ico">'+pqIconHtml(m.id)+'</span><b>'+esc(m.label)+'</b><small>'+esc(m.name)+'</small></button>').join('')+'</div>'+
    (pqLoadingId===qz.id?'<p class="muted">Đang tải tiến độ…</p>':'')+(quizPendingLocal(qz)?'<p class="pq-warning">Bộ đề đang chờ đồng bộ nhóm. Bấm Đồng bộ để thử lại nếu bị gián đoạn.</p>':'')+(pqError?'<p class="pq-warning">'+esc(pqError)+'</p>':'')+
    '<h3>Tiến độ làm đề</h3>'+pqStatus(qz)+
    '<div class="row pq-actions">'+(ownDone?btn('Xem đáp án & lịch sử','pqReview',qz.id,'primary'):'')+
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
  const h=pqHistoryRows(qz,q).filter(x=>x.selected===letter);
  if(!h.length)return '';
  return '<span class="pq-bubbles"><span class="pq-count" title="Số thành viên chọn đáp án này ở lần mới nhất của phiên bản hiện tại">'+h.filter(x=>x.latest&&!pqQuestionContentChanged(x.question,q)).length+'/3</span>'+h.map(x=>{const old=pqQuestionContentChanged(x.question,q);return '<span class="pq-bubble '+(x.latest?'pq-latest':'')+(old?' pq-old':'')+'" title="'+esc((pqMember(x.icon)?.name||x.icon)+' · L'+x.number+(x.latest?' · gần nhất':'')+(old?' · phiên bản cũ':''))+'">'+pqIconHtml(x.icon)+' L'+x.number+(old?' (cũ)':'')+'</span>';}).join('')+'</span>';
}
function pqDetails(qz,q) {
  if(!qz.personalFirst||!(pqCanReview(qz)||pqGroupReady(qz)))return '';
  const h=pqHistoryRows(qz,q);
  return '<details class="card pq-details"><summary>💬 Lời giải thích và lịch sử thành viên ('+h.length+')</summary>'+
    (h.length?'<div class="pq-table-wrap"><table class="pq-table"><thead><tr><th>Thành viên / Lần</th><th>Đáp án</th><th>Độ tự tin</th><th>Giải thích</th></tr></thead><tbody>'+h.map(x=>{
      const changed=pqQuestionContentChanged(x.question,q);
      return '<tr><td><span class="pq-bubble">'+pqIconHtml(x.icon)+' L'+x.number+'</span><small>'+esc(pqMember(x.icon)?.name||x.icon)+'</small>'+(x.latest?'<small>Gần nhất</small>':'')+'<small>'+esc(new Date(x.at).toLocaleString('vi-VN'))+'</small></td><td><b>'+esc(x.selected)+'</b><small>'+esc(x.question?.options?.[x.selected]||'')+'</small></td><td><span class="q-badge '+(x.confidence==='sure'?'q-sure':'q-unsure')+'">'+(x.confidence==='sure'?'Chắc chắn':'Không chắc')+'</span></td><td><div class="pq-reason-text">'+esc(x.reason)+'</div>'+paiImageHtml(x.importPool,x.importImages)+(changed?'<details><summary>Phiên bản câu hỏi khi trả lời</summary><p>'+esc(x.question.stem)+'</p>'+Object.entries(x.question.options||{}).map(([k,v])=>'<p>'+esc(k+'. '+v)+'</p>').join('')+'</details>':'')+'</td></tr>';
    }).join('')+'</tbody></table></div>':'<p class="muted">Chưa có lịch sử trả lời.</p>')+'</details>';
}
function pqPersonal(qz,view=false) {
  const row=pqOwn(qz)||pqOwnAny(qz);
  if(!row || (view&&!pqCanReview(qz)))return pqHub(qz);
  pqIcon=row.icon_id;
  const qs=qz.questions||[];if(!qs.length)return pqHub(qz);
  quizState.qIdx=Math.max(0,Math.min(quizState.qIdx,qs.length-1));
  const q=qs[quizState.qIdx],d=pqDraft(row,q),p=pqProgress(qz,row);
  const stale=view?pqQuestionContentChanged(pqData(row).histories?.[q.id]?.at(-1)?.question,q):pqDraftNeedsReview(d,q);
  const displayAnswer=view?(pqData(row).histories?.[q.id]?.at(-1)?.selected||''):d.selected;
  const complete=qs.filter(item=>pqValid(pqData(row).drafts?.[item.id],item)&&!pqDraftNeedsReview(pqData(row).drafts?.[item.id],item)).length;
  const grid=qs.map((item,i)=>{const dd=pqData(row).drafts?.[item.id]||{},flag=quizQuestionIssues(item).length||pqDraftNeedsReview(dd,item);return '<button class="q-pill '+(dd.confidence?CONF_META[dd.confidence]?.cls||'':'')+(i===quizState.qIdx?' q-cur':'')+(flag?' q-import-flagged':'')+'" data-a="pqJump" data-id="'+i+'">'+item.num+' · '+(dd.selected||'–')+(flag?' ⚠':'')+'</button>';}).join('');
  const imgs=(q.stemImages||[]).map((src,i)=>'<img src="'+esc(src)+'" alt="Hình câu '+q.num+'" data-a="quizZoomImg" data-id="'+i+'">').join('');
  const opts=quizOptionKeys(q).map(letter=>q.options?.[letter]?'<button type="button" class="q-opt '+(displayAnswer===letter?'on':'')+(view&&refLetters(q.refAnswer).includes(letter)?' is-ref':'')+'" '+(view?'disabled':'data-a="pqOption" data-id="'+letter+'"')+'><span class="q-letter">'+letter+'</span><span class="q-opt-text">'+esc(q.options[letter])+'</span>'+(view&&refLetters(q.refAnswer).includes(letter)?'<span class="q-ref-tag">Đáp án tham khảo</span>':'')+(view?pqBubbles(qz,q,letter):'')+'</button>':'').join('');
  return '<div class="quiz-topbar spread row">'+btn('‹ Tiến độ bộ đề','pqHub','','link')+'<b>'+esc(qz.title)+'</b><span class="pq-bubble">'+pqIconHtml(row.icon_id)+esc(pqMember(row.icon_id)?.name||'')+'</span><div class="row">'+(view?btn('Làm lại / sửa đáp án','pqResume',qz.id,'primary'):btn('Nộp bài','pqSubmit',qz.id,'primary'))+btn('Tải đề Word','pqExportAttempt',qz.id)+btn('Nhập bài làm','pqImportAttempt',qz.id)+(pqGroupReady(qz)?btn('Giải đề chung','pqGroup',qz.id):'')+'</div></div>'+
  (pqError?'<p class="pq-warning">'+esc(pqError)+'</p>':'')+
  '<div class="quiz-layout"><aside class="card quiz-nav-card"><div class="spread"><h3>Bảng câu hỏi</h3><b>'+complete+'/'+qs.length+'</b></div><div class="q-grid">'+grid+'</div><small class="muted">Đã nộp hợp lệ: '+p.count+'/'+p.total+'. Tiến độ tự động lưu theo tài khoản & biểu tượng.</small></aside>'+
  '<div class="quiz-main-col"><article class="card quiz-question-card"><div class="q-eyebrow">Câu '+q.num+'/'+qs.length+quizSourceNumber(q)+(view?' · Đối chiếu đáp án':' · Làm đề cá nhân')+'</div><h3 class="q-stem">'+esc(q.stem).replace(/\n/g,'<br>')+'</h3>'+quizQuestionIssueNotice(q,quizState.qIdx,true)+(stale?'<div class="q-import-warning" role="status"><b>Nội dung câu đã được sửa sau lần bạn chọn đáp án.</b><p>Lịch sử cũ được giữ nguyên. '+(view?'Bấm Làm lại / sửa đáp án để xác nhận lại.':'Chọn lại một phương án (kể cả phương án cũ), độ tự tin và giải thích cho phiên bản mới.')+'</p></div>':'')+(imgs?'<div class="q-stem-imgs">'+imgs+'</div>':'')+'<div class="q-opts">'+opts+'</div>'+
  (view?'<p><b>Đáp án cá nhân gần nhất:</b> '+esc(displayAnswer||'–')+'</p>':'<div class="q-conf-row"><small>Mức độ tự tin:</small>'+['sure','unsure'].map(k=>'<button class="q-conf-btn '+CONF_META[k].cls+(d.confidence===k?' active':'')+'" data-a="pqConfidence" data-id="'+k+'"'+(stale?' disabled':'')+'>'+CONF_META[k].label+'</button>').join('')+'</div><label for="pqReason"><b>Chú thích / Lời giải thích *</b></label><textarea id="pqReason" rows="5" placeholder="Giải thích vì sao chọn đáp án này…"'+(stale?' readonly':'')+'>'+esc(d.reason||'')+'</textarea>'+paiImageHtml(row.payload,d.importImages)+'<small class="muted">Mỗi câu đã chọn phải có mức độ tự tin và lời giải thích trước khi nộp.</small>')+
  '<div class="quiz-nav-footer">'+btn('‹ Câu trước','pqPrev','',quizState.qIdx===0?'disabled':'')+'<small>'+ (quizState.qIdx+1)+'/'+qs.length+'</small>'+(quizState.qIdx<qs.length-1?btn('Câu sau ›','pqNext','','primary'):view?btn('Về tiến độ','pqHub','','primary'):btn('Nộp bài','pqSubmit',qz.id,'primary'))+'</div></article>'+
  (view?pqDetails(qz,q)+'<article class="card"><h3>Đáp án và giải thích tham khảo</h3><p>'+esc(q.refAnswer||'Chưa có')+'</p>'+renderExplHtmlForView(q.explanationHtml||'')+'</article>':'')+'</div></div>';
}
async function pqHandle(a,id){
  const target=quizById(id||quizState.activeId);
  const qz=quizById(quizState.activeId);
  if((a==='quizOpen'||a==='quizResult') && target?.personalFirst){await pqOpen(target);return true;}
  if(a==='quizBack'&&qz?.personalFirst&&['personal','personalReview','personalHub'].includes(quizState.mode)){
    if(quizState.mode==='personal')pqLeave(qz,pqOwn(qz));quizState.mode='list';render();return true;
  }
  if(qz?.personalFirst && ['take','result'].includes(quizState.mode) && ['quizSelectOpt','quizSetConf','quizFinish','quizSaveExpl'].includes(a) && (pqGroupId!==qz.id || !pqGroupReady(qz) || !pqCanReview(qz))){toast('Cả ba thành viên cần hoàn thành đề trước.');quizState.mode='personalHub';render();return true;}
  if(!a.startsWith('pq'))return false;
  if(!qz?.personalFirst)return true;
  const row=pqOwn(qz)||pqOwnAny(qz),q=qz.questions?.[quizState.qIdx];
  switch(a){
    case 'pqAIUsage': await paiUsage();return true;
    case 'pqExportAttempt': if(row){try{await paiExport(qz);}catch(e){toast(e.message);}}return true;
    case 'pqImportAttempt': if(row)paiOpen(qz,row);return true;
    case 'pqRefresh': {
      if(pqBusy)return true;
      pqBusy=true;try{
        if((!qz.shared || quizPendingLocal(qz)) && !await retryQuizUpload(qz)){pqError='Bộ đề chưa đồng bộ nhóm. '+(qz.syncError||'Hãy thử lại.');render();return true;}
        await pqFetch(quizById(qz.id)||qz,true);render();
      }finally{pqBusy=false;}return true;
    }
    case 'pqChoose': {
      const m=pqMember(id); if(!m)return true;
      modal('Xác nhận thành viên','<div class="pq-confirm"><span class="pq-ico">'+pqIconHtml(id)+'</span><p><b>Bạn có phải là '+esc(m.name)+' không?</b></p><div class="row">'+btn('Không','close')+btn('Đúng rồi','pqConfirm',id,'primary')+'</div></div>');return true;
    }
    case 'pqConfirm': {
      if(pqBusy)return true;
      pqBusy=true;try{
        if(!await pqFetch(qz)){toast(pqError);return true;}
        const claimed=(pqRows.get(qz.id)||[]).find(r=>r.icon_id===id);
        const other=pqOwnAny(qz);
        if((claimed&&claimed.user_id!==currentUser.id)||(!claimed&&(pqProgressRows.get(qz.id)||[]).some(p=>p.icon_id===id))){toast('Biểu tượng này đã được thành viên khác chọn.');return true;}
        if(other&&other.icon_id!==id){toast('Tài khoản đã có bài làm với biểu tượng '+pqMember(other.icon_id)?.label+'.');return true;}
        pqIcon=id;
        const rr=claimed||{quiz_id:qz.id,icon_id:id,user_id:currentUser.id,payload:{drafts:{},histories:{},submittedIds:[],cursor:0},updated_at:new Date().toISOString()};
        if(!claimed){if(!await pqSave(rr)){toast(pqError);return true;}pqSetRow(rr);pqWriteLocal(rr);}
        dlg.close();quizState.qIdx=Number(rr.payload.cursor)||0;quizState.mode=pqCanReview(qz)?'personalReview':'personal';render();
      }finally{pqBusy=false;}return true;
    }
    case 'pqResume': if(row){pqIcon=row.icon_id;quizState.mode='personal';render();}return true;
    case 'pqHub': if(quizState.mode==='personal')pqLeave(qz,row);quizState.mode='personalHub';await pqFetch(qz);render();return true;
    case 'pqReview': if(row&&pqCanReview(qz)){pqIcon=row.icon_id;quizState.mode='personalReview';quizState.qIdx=Number(row.payload.cursor)||0;await pqFetch(qz);render();}return true;
    case 'pqGroup':
    case 'pqGroupResult': {
      if(quizState.mode==='personal')pqLeave(qz,row);
      if(!await pqFetch(qz)||!pqGroupReady(qz)||!pqCanReview(qz)){toast('Chờ cả 3 thành viên hoàn thành toàn bộ đề.');return true;}
      pqGroupId=qz.id;quizState.mode=a==='pqGroup'?'take':'result';quizState.qIdx=0;quizState.showRef=true;render();return true;
    }
    case 'pqOption': if(row&&q&&quizState.mode==='personal'){
      const d=pqDraft(row,q);
      if(d.selected!==id||pqDraftNeedsReview(d,q)){pqRecord(row,q);d.selected=id;d.question=pqSnapshot(q);d.reason='';d.confidence='';pqTouch(row);render();}
      }return true;
    case 'pqConfidence': if(row&&q&&quizState.mode==='personal'&&['sure','unsure'].includes(id)&&!pqDraftNeedsReview(pqDraft(row,q),q)){pqDraft(row,q).confidence=id;pqTouch(row);render();}return true;
    case 'pqJump':case 'pqPrev':case 'pqNext': {
      if(quizState.mode==='personal')pqLeave(qz,row);
      quizState.qIdx=Math.max(0,Math.min(qz.questions.length-1,a==='pqJump'?Number(id):quizState.qIdx+(a==='pqNext'?1:-1)));
      if(row){row.payload.cursor=quizState.qIdx;pqTouch(row);}
      render();return true;
    }
    case 'pqSubmit': {
      if(!row||quizState.mode!=='personal'||pqBusy)return true;
      const selected=qz.questions.filter(item=>pqData(row).drafts?.[item.id]?.selected);
      const noReason=selected.filter(item=>!String(pqData(row).drafts[item.id].reason||'').trim());
      const noConf=selected.filter(item=>!['sure','unsure'].includes(pqData(row).drafts[item.id].confidence));
      const invalid=selected.filter(item=>!item.options?.[pqData(row).drafts[item.id].selected]);
      const staleQuestions=selected.filter(item=>pqDraftNeedsReview(pqData(row).drafts[item.id],item));
      if(noReason.length||noConf.length||invalid.length||staleQuestions.length){
        modal('Chưa thể nộp bài','<p>Vui lòng bổ sung các câu sau:</p>'+
        (noReason.length?'<p><b>Thiếu giải thích:</b> '+esc(noReason.map(x=>x.num).join(', '))+'</p>':'')+
        (noConf.length?'<p><b>Thiếu độ tự tin:</b> '+esc(noConf.map(x=>x.num).join(', '))+'</p>':'')+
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
        if(!synced){toast('Đã lưu trên máy nhưng chưa nộp thành công lên nhóm. Thử đồng bộ lại.');return true;}
        await pqFetch(qz);quizState.mode=pqCanReview(qz)?'personalReview':'personalHub';
        toast(pqProgress(qz,row).done?'Đã hoàn thành bộ đề cá nhân!':'Đã nộp bài một phần.');render();
      } finally {pqBusy=false;}
      return true;
    }
    default:return true;
  }
}
function pqRender(qz) {
  if(!qz?.personalFirst)return null;
  if(quizState.mode==='personalHub')return pqHub(qz);
  if(quizState.mode==='personal')return pqPersonal(qz,false);
  if(quizState.mode==='personalReview')return pqPersonal(qz,true);
  if(['take','result'].includes(quizState.mode) && (pqGroupId!==qz.id || !pqGroupReady(qz) || !pqCanReview(qz)))return pqHub(qz);
  return null;
}
// Refresh member progress without disrupting an in-progress answer editor.
setInterval(()=>{const qz=quizById(quizState.activeId);if(page==='review'&&qz?.personalFirst&&qz.shared&&navigator.onLine!==false&&['personalHub','personalReview','take','result'].includes(quizState.mode)&&!pqBusy&&!document.hidden&&!['quizExplEditor','pqReason'].includes(document.activeElement?.id)&&!document.querySelector('dialog[open]'))pqFetch(qz,true);},12000);

