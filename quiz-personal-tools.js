// Personal annotations belong to a draft; never change the shared question.
'use strict';
function pqMarkedText(text,d,field){
  const value=String(text||'');
  let cursor=0,html='';
  for(const m of d?.marks||[]){
    if(m.field!==field||!Number.isInteger(m.start)||m.start<cursor||!m.text||value.slice(m.start,m.start+m.text.length)!==m.text)continue;
    html+=esc(value.slice(cursor,m.start))+'<mark>'+esc(m.text)+'</mark>';
    cursor=m.start+m.text.length;
  }
  return html+esc(value.slice(cursor));
}
function pqEditor(){
  if(page!=='review'||quizState.mode!=='personal')return null;
  const qz=quizById(quizState.activeId),row=qz&&pqOwn(qz),q=qz?.questions[quizState.qIdx];
  return row&&q?{qz,row,q,d:pqDraft(row,q)}:null;
}
function pqSelection(){
  const sel=window.getSelection();
  if(!sel?.rangeCount||sel.isCollapsed)return null;
  const range=sel.getRangeAt(0),node=range.startContainer;
  const host=(node.parentElement?.closest('[data-pq-field]')||node.closest?.('[data-pq-field]'));
  if(!host||!host.contains(range.endContainer))return null;
  const prefix=range.cloneRange();
  prefix.selectNodeContents(host);prefix.setEnd(node,range.startOffset);
  return {host,field:host.dataset.pqField,start:prefix.toString().length,text:range.toString()};
}
let pqLastRange=null;
document.addEventListener('selectionchange',()=>{pqLastRange=pqSelection();});
document.addEventListener('pointerdown',ev=>{
  if(ev.target.closest?.('[data-pq-mark]')){
    const choice=pqSelection()||pqLastRange;
    if(choice?.host.isConnected)ev.target.closest('[data-pq-mark]').pqChoice=choice;
    ev.preventDefault();
  }
});
document.addEventListener('click',ev=>{
  const choice=pqSelection();
  if(choice&&ev.target.closest?.('[data-a="pqOption"],[data-a="quizSelectOpt"]')?.contains(choice.host)){
    ev.preventDefault();ev.stopImmediatePropagation();return;
  }
  const b=ev.target.closest?.('[data-pq-mark]');
  if(!b)return;
  const group=page==='review'&&quizState.mode==='take'?quizById(quizState.activeId):null;
  if(group&&!quizGroupWritable(group))return;
  const question=group?.questions?.[quizState.qIdx];
  const ctx=question?{q:question,d:{marks:question.groupHighlight?.marks||[]}}:pqEditor();
  if(!ctx)return;
  const {row,d,q}=ctx;
  if(b.dataset.pqMark==='clear')d.marks=[];
  else{
    const r=b.pqChoice||choice||pqLastRange;b.pqChoice=null;
    if(!r?.host.isConnected||!r.text.trim())return toast('Bôi đen một đoạn trong câu hỏi hoặc phương án trước.');
    const value=r.field==='stem'?q.stem:q.options[r.field];
    if(value.slice(r.start,r.start+r.text.length)!==r.text)return;
    let start=r.start,end=start+r.text.length;
    const keep=(d.marks||[]).filter(m=>{
      if(m.field!==r.field||m.start>end||m.start+m.text.length<start)return true;
      start=Math.min(start,m.start);end=Math.max(end,m.start+m.text.length);return false;
    });
    d.marks=[...keep,{field:r.field,start,text:value.slice(start,end)}].sort((a,b)=>a.start-b.start);
  }
  pqLastRange=null;window.getSelection().removeAllRanges();
  if(group){if(group.shared)group.syncGuard=true;q.groupHighlight=d;q.updatedBy=getMemberName();scheduleQuizSave(group);}
  else pqTouch(row);
  for(const host of document.querySelectorAll('[data-pq-field]')){
    const f=host.dataset.pqField;
    host.innerHTML=pqMarkedText(f==='stem'?q.stem:q.options[f],d,f);
  }
},true);

function pqNoteTools(row,d,stale){
  if(stale)return paiImageHtml(row.payload,d.importImages);
  return '<div class="pq-note-tools"><label class="pq-file">＋ Thêm ảnh<input type="file" id="pqNoteFiles" accept="image/png,image/jpeg,image/webp" multiple></label><small class="muted">Hoặc dán ảnh vào ô ghi chú</small></div>'+
    '<div id="pqAttachments">'+pqAttachments(row,d)+'</div>';
}
function pqAttachments(row,d){
  return (d.importImages||[]).map((id,i)=>'<div class="pq-attachment">'+paiImageHtml(row.payload,[id])+
    '<button type="button" data-pq-remove="'+esc(id)+'" aria-label="Gỡ ảnh '+(i+1)+'">Gỡ ảnh</button></div>').join('');
}
function pqRefreshAttachments(ctx){
  const box=document.getElementById('pqAttachments');
  if(box&&pqEditor()?.q.id===ctx.q.id)box.innerHTML=pqAttachments(ctx.row,ctx.d);
}
document.addEventListener('click',ev=>{
  const b=ev.target.closest?.('[data-pq-remove]');if(!b)return;
  const ctx=pqEditor();if(!ctx)return;
  const {row,d,q}=ctx;
  pqRecord(row,q);
  d.importImages=(d.importImages||[]).filter(id=>id!==b.dataset.pqRemove);
  pqTouch(row);pqRefreshAttachments(ctx);
});
async function pqImageFile(file,pool){
  if(!/^image\/(png|jpeg|webp)$/.test(file.type)||file.size>PAI_MAX_FILE)throw Error('Chọn PNG, JPEG hoặc WebP dưới 25 MB.');
  const url=URL.createObjectURL(file),im=new Image();
  try{
    im.src=url;await im.decode();
    if(file.size<=PAI_MAX_IMAGE_BYTES){
      const bytes=new Uint8Array(await file.arrayBuffer()),id=await paiDigest(bytes);
      const reader=new FileReader();
      pool[id]=await new Promise((ok,fail)=>{reader.onload=()=>ok(reader.result);reader.onerror=fail;reader.readAsDataURL(file);});
      return id;
    }
    const id=await paiImagePool(im,0,im.naturalHeight,pool);
    if(!id)throw Error('Ảnh quá lớn. Hãy cắt vùng cần ghi chú.');
    return id;
  }finally{URL.revokeObjectURL(url);}
}
const pqUploading=new Set();
async function pqAddFiles(files){
  const ctx=pqEditor();if(!ctx||pqDraftNeedsReview(ctx.d,ctx.q))return;
  const {row,qz,q,d}=ctx,scope=paiScope(row.user_id);
  const active=()=>scope.active()&&pqOwnAny(qz)===row&&row.payload.drafts[q.id]===d;
  const token={row};pqUploading.add(token);
  try{
    for(const file of files){
      try{
        const pool={},id=await pqImageFile(file,pool);
        if(!active())return;
        if(d.importImages?.includes(id)){toast('Ảnh đã có trong ghi chú.');continue;}
        const plan={items:[{qid:q.id,num:q.num,images:[id]}],issues:[]};
        const refs=await paiStoreImages(row,qz,plan,pool,row.user_id,scope);
        if(!active())return;
        if(!refs[id])throw Error('Chưa đính được ảnh. Hãy giữ ảnh gốc và thử lại.');
        pqRecord(row,q);
        (row.payload.importImages||={})[id]=refs[id];
        d.importImages=[...new Set([...(d.importImages||[]),id])];
        pqTouch(row);pqRefreshAttachments(ctx);
        if(plan.pendingImages)toast('Ảnh đang chờ tải lên từ thiết bị này.');
      }catch(e){if(active())toast(e.message||'Không đọc được ảnh.');}
    }
  }finally{pqUploading.delete(token);}
}
document.addEventListener('change',ev=>{
  if(ev.target.id!=='pqNoteFiles')return;
  const files=Array.from(ev.target.files);ev.target.value='';pqAddFiles(files);
});
document.addEventListener('paste',ev=>{
  if(ev.target.id!=='pqReason'||ev.target.readOnly)return;
  const files=Array.from(ev.clipboardData?.files||[]).filter(f=>f.type.startsWith('image/'));
  if(files.length){ev.preventDefault();pqAddFiles(files);}
});

function pqZoom(src,num){
  modal('Xem hình minh họa · Câu '+num,
    '<div class="pq-zoom"><div class="pq-scroll"><img draggable="false" src="'+esc(src)+'" alt="Hình minh họa"></div>'+
    '<div class="pq-controls"><button type="button" data-step="-1" aria-label="Thu nhỏ">−</button><button type="button" data-step="0" title="Về kích thước ban đầu">100%</button><button type="button" data-step="1" aria-label="Phóng to">+</button>'+
    '<button type="button" class="pq-grip" aria-label="Kéo để đổi kích thước ảnh" title="Kéo để đổi kích thước ảnh">◢</button></div></div>');
  const wrap=dlg.querySelector('.pq-zoom'),grip=wrap.querySelector('.pq-grip'),img=wrap.querySelector('img'),reset=wrap.querySelector('[data-step="0"]');
  let zoom=100,drag;
  function set(value){
    zoom=Math.round(Math.min(500,Math.max(40,value)));
    img.style.width=zoom+'%';reset.textContent=zoom+'%';
  }
  wrap.onclick=e=>{if(e.target.dataset.step!==undefined){const step=Number(e.target.dataset.step);set(step?zoom+25*step:100);}};
  grip.onpointerdown=e=>{
    e.preventDefault();grip.setPointerCapture(e.pointerId);
    drag={x:e.clientX,y:e.clientY,zoom};
  };
  grip.onpointermove=e=>{if(drag)set(drag.zoom+e.clientX-drag.x+e.clientY-drag.y);};
  grip.onlostpointercapture=()=>{drag=null;};
  grip.onkeydown=e=>{if(e.key.startsWith('Arrow')){e.preventDefault();set(zoom+(['ArrowRight','ArrowUp'].includes(e.key)?10:-10));}};
}

document.addEventListener('click',ev=>{
  const locate=ev.target.closest?.('[data-grid-current]');
  if(locate){
    const grid=locate.closest('#quizPanelBody').querySelector('#quizPanelGrid');
    quizFilterGrid(grid,'all');
    grid.querySelector('.q-cur')?.focus({preventScroll:true});
    return;
  }
  const button=ev.target.closest?.('.pq-nav-toggle');
  if(!button)return;
  const body=button.closest('.quiz-nav-card').querySelector('#quizPanelBody');
  quizPanelState.manual=true;
  quizPanelState.open=body.hidden;
  body.hidden=!quizPanelState.open;
  button.setAttribute('aria-expanded',String(quizPanelState.open));
  if(!body.hidden)quizRevealCurrent(body.querySelector('.q-grid'));
});
document.addEventListener('keydown',ev=>{
  if(ev.key!=='Escape'||ev.defaultPrevented)return;
  const panel=ev.target.closest?.('.quiz-nav-card');
  if(!panel||panel.querySelector('#quizPanelBody')?.hidden)return;
  const filter=panel.querySelector('[data-grid-filter]');
  if(!filter)return;
  ev.preventDefault();
  if(filter.value!=='all'){
    quizFilterGrid(panel.querySelector('#quizPanelGrid'),'all');
    filter.focus({preventScroll:true});
  }else{
    const button=panel.querySelector('.pq-nav-toggle');
    button.click();
    button.focus({preventScroll:true});
  }
});
document.addEventListener('change',ev=>{
  const select=ev.target;
  if(select.matches?.('[data-grid-filter]')){
    quizFilterGrid(select.closest('#quizPanelBody').querySelector('#quizPanelGrid'),select.value);
    return;
  }
  if(!select.matches?.('[data-quick-answer],[data-quiz-jump]')||!select.isConnected)return;
  const jump=select.hasAttribute('data-quiz-jump'),key=select.value;
  if(!(jump?/^\d+$/:/^[A-F]$/).test(key))return;
  const layout=select.closest('.quiz-layout');
  const target=layout?.querySelector((jump?'.q-pill':'.q-opt')+'[data-id="'+key+'"]');
  if(!target||target.disabled)return;
  if(jump)quizPanelState.filter='all';
  else select.value='';
  target.click();
  requestAnimationFrame(()=>{
    if(document.activeElement===document.body)document.querySelector(jump?'[data-quiz-jump]':'[data-quick-answer]')?.focus({preventScroll:true});
  });
});

// Follow the current viewport until the learner chooses a layout.
if(typeof matchMedia==='function'){
  const wideQuiz=matchMedia('(min-width:901px)');
  const fitQuizPanel=()=>{
    const body=document.getElementById('quizPanelBody');
    if(!body||quizPanelState.manual)return;
    const button=body.closest('.quiz-nav-card').querySelector('.pq-nav-toggle');
    if(!wideQuiz.matches&&body.contains(document.activeElement))button.focus({preventScroll:true});
    quizPanelState.open=wideQuiz.matches;
    body.hidden=!wideQuiz.matches;
    button.setAttribute('aria-expanded',String(wideQuiz.matches));
  };
  wideQuiz.addEventListener('change',fitQuizPanel);
  window.addEventListener('resize',fitQuizPanel);
}
