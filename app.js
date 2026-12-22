'use strict';
const $=s=>document.querySelector(s), app=$('#app'), dlg=$('#dialog'), uid=()=>crypto.randomUUID(), esc=x=>String(x??'').normalize('NFC').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])), pad=n=>String(n).padStart(2,'0'), dateKey=d=>d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate()), local=(v)=>new Date(v+'T12:00'), plus=(v,n)=>{let d=local(v);d.setDate(d.getDate()+n);return dateKey(d)}, today=()=>dateKey(new Date()), fmt=(v,long=false)=>local(v).toLocaleDateString('vi-VN',long?{weekday:'long',day:'numeric',month:'long',year:'numeric'}:{}), monday=v=>plus(v,-((local(v).getDay()+6)%7)), fy=v=>local(v).getFullYear()-(local(v).getMonth()<8?1:0);
const paths={home:'M3 10l9-7 9 7v11h-6v-7H9v7H3z',cal:'M3 6h18v15H3z M7 3v6m10-6v6M3 11h18',lib:'M3 4h4v16H3zm6 0h4v16H9zm6 1 4-1 3 15-4 1z',notes:'M4 3h13v6m0 8v4H4z M9 15l10-10 3 3-10 10-4 1z',stats:'M3 21h18M6 17v-6m6 6V4m6 13V8',review:'M20 10a8 8 0 1 0-1 7m1-14v7h-7',settings:'M12 3l2 2 3 0 1 3 3 2-1 3 0 3-3 1-2 3-3-1-3 1-2-3-3-1 0-3-1-3 3-2 1-3 3 0z M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0',clock:'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0M12 6v6l4 2',fire:'M13 2c2 7 7 8 7 13a8 8 0 0 1-16 0c0-4 3-7 5-9 0 4 2 5 2 5z',up:'M12 16V3m-5 5 5-5 5 5M4 15v6h16v-6',search:'M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0m-2 6 6 6',bell:'M4 17h16l-2-3V9a6 6 0 0 0-12 0v5zm6 3h4',plus:'M12 4v16M4 12h16',book:'M2 4c4-1 7 0 10 2 3-2 6-3 10-2v15c-4-1-7 0-10 2-3-2-6-3-10-2zM12 6v15',edit:'M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z',trash:'M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14M10 11v6M14 11v6',clip:'M21.44 11.05l-9.19 9.19a6 6 0 0 1-8.49-8.49l9.19-9.19a4 4 0 0 1 5.66 5.66l-9.2 9.19a2 2 0 0 1-2.83-2.83l8.49-8.48',quiz:'M9 5H7a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-2M9 5a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2a2 2 0 0 1-2 2h-2a2 2 0 0 1-2-2zM9 12h.01M12 12h4M9 16h.01M12 16h4',help:'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zm0-5.5h.01M9.5 9a2.5 2.5 0 0 1 4.8.8c0 1.6-2.3 2.1-2.3 3.2',image:'M3 5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5zm4 11l3.5-4.5 2.5 3 3.5-4.5 4.5 6H7zM8.5 8.5a1.5 1.5 0 1 1 0 .01',link:'M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71'};
const ic=k=>'<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="'+paths[k]+'"/></svg>', pages={home:'Trang chủ',cal:'Lịch học',lib:'Thư viện',stats:'Tiến độ',review:'Ôn tập',settings:'Cài đặt'},types=['Học bài mới','Soạn bài','Ôn tập','Luyện đề','Kiểm tra','Deadline'],colors=['#4374c5','#9270b5','#309578','#de842b','#d32f45','#ce6394'],palette=['#557b94','#a94d54','#4c8479','#876b9a','#aa7842','#45699c'];
const btn=(label,action,id='',cls='')=>'<button type="button" class="'+cls+'" data-a="'+action+'" data-id="'+esc(id)+'">'+label+'</button>', opts=(items,sel)=>items.map(([v,n])=>'<option value="'+esc(v)+'" '+(String(v)===String(sel)?'selected':'')+'>'+esc(n)+'</option>').join(''), field=(label,name,val='',type='text',req=false)=>'<label>'+label+'<input name="'+name+'" type="'+type+'" value="'+esc(val)+'" '+(req?'required':'')+'></label>', select=(label,name,items,val)=>'<label>'+label+'<select name="'+name+'">'+opts(items,val)+'</select></label>', head=(t,p,a='')=>'<div class="head spread"><div><h1>'+t+'</h1><p>'+p+'</p></div>'+a+'</div>', section=(t,a='')=>'<div class="spread section"><h2>'+t+'</h2>'+a+'</div>', empty=t=>'<p class="empty">'+t+'</p>', sub=id=>S.subjects.find(x=>x.id===id)||{name:'Chưa phân môn',color:palette[0],icon:'✚'}, topic=id=>{const f=S.topics.find(x=>x.id===id);if(f)return f.name;const m=String(id||'').match(/^bsnt26-([a-z0-9]+)-topic-lesson-(\d+)$/);if(m&&typeof syllabi!=='undefined'){const bk=syllabi.find(b=>b.key===m[1]);const ls=bk?.lessons?.[Number(m[2])-1];if(ls)return ls.name;}const nt=S.notes.find(x=>x.id===id||('topic-note-'+x.id)===id);return nt?nt.name:'Chưa chọn'}, note=id=>S.notes.find(x=>x.id===id), eventBy=id=>S.events.find(x=>x.id===id), pairs=a=>a.map(x=>[x.id,x.name]), dot=c=>'<i class="dot" style="background:'+c+'"></i>';
let S,db,page='home', libTab='files', focus=today(), year=fy(focus),view='Năm học', semester='',subFilter='',typeFilter='', kind='',libSub='',libTag='',onlyShared=false,query='',list=false,pg=0,reviewId='',showAnswer=false,activeNote='',timer,toastTimer;
let libCollapsedSubs=new Set(), libCollapsedChaps=new Set(), libDueCollapsed=false, libRecentCollapsed=false;
function getNoteFontSize(){try{const v=Number(localStorage.getItem('co_ba_la_note_font_size'));return (v>=13&&v<=26)?v:17}catch{return 17}}
function setNoteFontSize(px){const v=Math.max(13,Math.min(26,Math.round(Number(px)||17)));try{localStorage.setItem('co_ba_la_note_font_size',String(v))}catch{}document.documentElement.style.setProperty('--nb-font-size',v+'px');document.querySelectorAll('[data-nb-fontsize-lbl]').forEach(el=>{el.textContent=v+'px'});return v}
const NOTE_FONT_SIZES=[13,14,15,16,17,18,19,20,22,24,26];
function closeNoteFontMenu(){document.getElementById('nbFontSizeMenu')?.remove()}
function toggleNoteFontMenu(anchor){
  const existing=document.getElementById('nbFontSizeMenu');
  if(existing){const same=existing._anchor===anchor;closeNoteFontMenu();if(same)return}
  if(!anchor)return;
  const cur=getNoteFontSize();
  const menu=document.createElement('div');
  menu.id='nbFontSizeMenu';
  menu.className='nb-fs-menu';
  menu._anchor=anchor;
  menu.innerHTML=NOTE_FONT_SIZES.map(sz=>'<button type="button" class="nb-fs-opt'+(sz===cur?' on':'')+'" data-sz="'+sz+'"><span>'+sz+'px'+(sz===17?' <small>(Mặc định)</small>':'')+'</span>'+(sz===cur?'<b>✓</b>':'')+'</button>').join('');
  const host=(dlg&&dlg.open)?dlg:document.body;
  host.appendChild(menu);
  const r=anchor.getBoundingClientRect();
  const mw=menu.offsetWidth||165;
  const mh=menu.offsetHeight||280;
  const left=Math.max(8,Math.min(r.left,window.innerWidth-mw-8));
  const top=(r.bottom+6+mh<=window.innerHeight)?(r.bottom+6):Math.max(8,r.top-mh-6);
  menu.style.left=left+'px';
  menu.style.top=top+'px';
  menu.addEventListener('click',ev=>{
    ev.stopPropagation();
    const opt=ev.target.closest('[data-sz]');
    if(!opt)return;
    setNoteFontSize(Number(opt.dataset.sz));
    closeNoteFontMenu();
  });
  setTimeout(()=>{
    const onOut=ev=>{if(!menu.contains(ev.target)&&ev.target!==anchor&&!anchor.contains(ev.target)){closeNoteFontMenu();document.removeEventListener('click',onOut,true);window.removeEventListener('resize',closeNoteFontMenu)}};
    document.addEventListener('click',onOut,true);
    window.addEventListener('resize',closeNoteFontMenu,{once:true});
  },0);
}
setNoteFontSize(getNoteFontSize());
const DOC_CATS=[
  {id:'Bộ môn',shortTag:'Gốc',label:'📌 [Gốc] Slide · TBL',full:'[Gốc] Slide / Bài giảng Bộ môn (Ngoại) / TBL (Sản) — mở đối chiếu',cls:'cat-dept'},
  {id:'Khóa trước',shortTag:'Anh/Chị',label:'🎓 Bài soạn Anh/Chị',full:'Bài soạn Khóa trước (Anh/Chị)',cls:'cat-senior'},
  {id:'Tham khảo',shortTag:'Guideline',label:'🧭 Guideline · Tham khảo',full:'Guideline / Phác đồ / Tài liệu tham khảo',cls:'cat-ref'},
  {id:'Tự soạn · AI',shortTag:'Tự soạn',label:'✦ Tự soạn · AI',full:'Tự soạn · AI (Gõ tay / Script thu âm AI)',cls:'cat-ai'}
];
function catMeta(k){return DOC_CATS.find(c=>c.id===k)||null}
function docCatSvg(id,cls=''){
  const c=cls?(' '+cls):'';
  if(id==='Bộ môn')return '<svg class="doc-ico cat-dept'+c+'" viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8M12 16v4M7 9h10M7 12h6"/></svg>';
  if(id==='Khóa trước')return '<svg class="doc-ico cat-senior'+c+'" viewBox="0 0 24 24" aria-hidden="true"><path d="M22 10L12 5 2 10l10 5 10-5z"/><path d="M6 12.5v4.5c0 1.7 2.7 3 6 3s6-1.3 6-3v-4.5"/><path d="M20 11v6"/></svg>';
  if(id==='Tham khảo')return '<svg class="doc-ico cat-ref'+c+'" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/><path d="M9 9l2 2 4-4"/></svg>';
  if(id==='Tự soạn · AI')return '<svg class="doc-ico cat-ai'+c+'" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3l1.9 4.6L18.5 9.5l-4.6 1.9L12 16l-1.9-4.6L5.5 9.5l4.6-1.9z"/><path d="M5 17l.9 2.1L8 20l-2.1.9L5 23l-.9-2.1L2 20l2.1-.9z"/></svg>';
  return '<svg class="doc-ico'+c+'" viewBox="0 0 24 24" aria-hidden="true"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6"/></svg>';
}
function resolveDocCat(f){
  if(!f)return null;
  const direct=catMeta(f.kind);
  if(direct)return direct;
  const code=extractCode(f).toUpperCase();
  if(code.endsWith('-BM'))return catMeta('Bộ môn');
  if(code.endsWith('-KT'))return catMeta('Khóa trước');
  if(code.endsWith('-GL'))return catMeta('Tham khảo');
  if(code.endsWith('-AI'))return catMeta('Tự soạn · AI');
  const txt=normalize([f.tags,f.name,f.kind].join(' '));
  if(/\b(goc|tbl|bo mon|bai giang|slide)\b/.test(txt))return catMeta('Bộ môn');
  if(/\b(khoa truoc|anh chi|senior)\b/.test(txt))return catMeta('Khóa trước');
  if(/\b(guideline|phac do|tham khao|tokyo|bclc|nccn|esmo)\b/.test(txt))return catMeta('Tham khảo');
  if(/\b(tu soan|script|ghi am)\b/.test(txt))return catMeta('Tự soạn · AI');
  return null;
}
function docChipPrefix(f){
  const cat=resolveDocCat(f);
  if(cat)return docCatSvg(cat.id)+'<span class="doc-mini-tag '+cat.cls+'">'+esc(cat.shortTag)+'</span>';
  return docCatSvg('');
}
const PERSONAL_ICONS=[
  {id:'koi',label:'Cá',title:'Bài soạn cá nhân · Cá',cls:'pi-koi'},
  {id:'doraemon',label:'Bi',title:'Bài soạn cá nhân · Bi',cls:'pi-doraemon'},
  {id:'seiryu',label:'LMD',title:'Bài soạn cá nhân · LMD',cls:'pi-seiryu'}
];
function parsePersonalNoteId(id){
  const m=String(id||'').match(/^pnote::(.+?)::(doraemon|koi|seiryu)(?:::(.+))?$/);
  return m?{lessonId:m[1],iconId:m[2],extraId:m[3]||''}:null;
}
function detectAuthorIconFromTags(tagsStr){
  const list=String(tagsStr||'').split(/[,;]+/).map(s=>normalize(s.trim())).filter(Boolean);
  for(const t of list){
    if(t==='ca'||t==='ca koi'||t==='koi')return 'koi';
    if(t==='bi'||t==='doraemon')return 'doraemon';
    if(t==='lmd'||t==='seiryu'||t==='le minh duy')return 'seiryu';
  }
  return '';
}
function resolveTargetLessonFromTopicId(tid,sid=''){
  if(!tid||typeof S==='undefined'||!Array.isArray(S?.notes))return null;
  const m=String(tid).match(/^bsnt26-([a-z0-9]+)-topic-lesson-(\d+)$/);
  if(m){
    const directId='bsnt26-'+m[1]+'-lesson-'+m[2];
    const hit=S.notes.find(x=>x.id===directId);
    if(hit)return hit;
    const tName=topic(tid);
    if(tName&&tName!=='Chưa chọn'){
      const nk=normalize(tName);
      return S.notes.find(x=>(!sid||x.sid===sid)&&!x.syllabusKey===false&&normalize(x.name)===nk)||S.notes.find(x=>normalize(x.name)===nk)||null;
    }
  }
  const m2=String(tid).match(/^topic-note-(.+)$/);
  if(m2){
    return S.notes.find(x=>x.id===m2[1])||null;
  }
  return null;
}
function isPersonalNote(n){
  if(!n)return false;
  if(parsePersonalNoteId(n.id))return true;
  if(n.syllabusKey||isSessionNote(n))return false;
  const ico=detectAuthorIconFromTags(n.tags);
  if(!ico)return false;
  if(Array.isArray(n.nids)&&n.nids.length>0)return true;
  if(resolveTargetLessonFromTopicId(n.tid,n.sid))return true;
  return false;
}
function personalIconMeta(iconId){return PERSONAL_ICONS.find(x=>x.id===iconId)||PERSONAL_ICONS[0]}
function personalIconSvg(iconId,cls=''){
  const c=cls?(' '+cls):'';
  if(iconId==='doraemon')return '<svg class="pi-ico pi-doraemon'+c+'" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9.5" fill="#1d8fe1" stroke="#0f4c81" stroke-width="1.3"/><ellipse cx="12" cy="13.8" rx="7.2" ry="6.2" fill="#fff"/><circle cx="9.8" cy="8.8" r="2.1" fill="#fff" stroke="#0f4c81" stroke-width="1"/><circle cx="14.2" cy="8.8" r="2.1" fill="#fff" stroke="#0f4c81" stroke-width="1"/><circle cx="10.2" cy="9" r=".7" fill="#0f172a"/><circle cx="13.8" cy="9" r=".7" fill="#0f172a"/><circle cx="12" cy="11.2" r="1.4" fill="#dc2626"/><path d="M12 12.6v3.4M8.5 14.5c1.2 1.8 5.8 1.8 7 0" fill="none" stroke="#0f4c81" stroke-width="1.1" stroke-linecap="round"/><path d="M6.2 18.2h11.6" stroke="#dc2626" stroke-width="2" stroke-linecap="round"/><circle cx="12" cy="19.3" r="1.5" fill="#facc15" stroke="#b45309" stroke-width=".8"/></svg>';
  if(iconId==='koi')return '<svg class="pi-ico pi-koi'+c+'" viewBox="0 0 24 24" aria-hidden="true"><g fill="none" stroke="#ef4444" stroke-width="1.55" stroke-linecap="round" stroke-linejoin="round"><path d="M6.8 12.5C7.2 7.5 11.0 5.0 14.8 6.4C17.5 7.4 19.4 9.8 20.4 13.8C19.0 12.8 17.8 12.7 16.9 13.2C17.3 10.6 16.5 8.8 14.8 8.3C12.4 7.8 11.4 12.2 6.8 12.5Z"/><path d="M8.6 7.9C9.2 5.4 10.6 4.4 11.9 4.2C11.9 5.3 11.8 6.0 11.7 6.5"/><circle cx="9.6" cy="10.2" r="1" fill="#ef4444" stroke="none"/></g><g transform="rotate(180 12 12)" fill="none" stroke="#c79a3b" stroke-width="1.55" stroke-linecap="round" stroke-linejoin="round"><path d="M6.8 12.5C7.2 7.5 11.0 5.0 14.8 6.4C17.5 7.4 19.4 9.8 20.4 13.8C19.0 12.8 17.8 12.7 16.9 13.2C17.3 10.6 16.5 8.8 14.8 8.3C12.4 7.8 11.4 12.2 6.8 12.5Z"/><path d="M8.6 7.9C9.2 5.4 10.6 4.4 11.9 4.2C11.9 5.3 11.8 6.0 11.7 6.5"/><circle cx="9.6" cy="10.2" r="1" fill="#c79a3b" stroke="none"/></g></svg>';
  return '<svg class="pi-ico pi-seiryu'+c+'" viewBox="0 0 32 32" aria-hidden="true"><g stroke="#49253c" stroke-width="1.25" stroke-linejoin="round" stroke-linecap="round"><path d="M6.6 19.2C7.5 15.7 11.8 12.8 17.5 12.6L22.1 13.5C24.9 13.1 27 14.9 28.4 17.1Q29.7 18.6 31 18.5C29.6 20.9 26.9 21.2 24.8 22.8Q22.2 24.5 24.5 27.3L25.2 28H21.4Q19.4 27.5 18.4 25.5Q14.5 26.6 10.9 25.4L12.6 28H8.7Q6.1 26.1 6.1 22.5Z" fill="#ffd5b3"/><path d="M11.2 25.1Q14.7 26.5 18.5 25.1L19.6 27.5H16.7L15.6 26.1M6.6 23.4Q9.3 24 12.4 22.5" fill="#e6a889"/><path d="M2.1 21.9 2.8 18.8 1.4 19.3Q2.1 15.4 5.2 12.9L3 12.6Q6 9.7 10.1 9.2L7.9 7.8Q11.7 5.7 15.8 7.1L14.6 4.8Q19.6 4.9 22.5 7.2L22.2 5.4Q26.5 7.4 27.2 11.5L28.4 9.6Q29.2 13.3 26.7 15Q23.9 12.8 21.1 13.9C18.7 11.5 17.8 14.4 20.3 15.8Q17.1 20.8 12.3 21.7Q7.9 22.5 5 21.3L3.1 23.5Z" fill="#b77d47"/><path d="M4 15.3Q8 10.3 16 10.3Q23 10.3 26.6 13.9Q23.7 12.8 21.1 13.9C18.7 11.5 17.8 14.4 20.3 15.8Q17.1 20.8 12.3 21.7Q7.9 22.5 5 21.3L3.1 23.5 4.2 19.6 2.8 20.2Z" fill="#9b633d" stroke="none"/><path d="M6.7 13.2l1.7-.5m2.4-1.9 1.8-.5m3-1.3 2 .3m3.1.4 2 .7M5.2 17l1.5-.4m3.2-1.1 2.1-.4m4.1-1.8 2-.2m-7 5.4 2-.6m2.5 1.2 1.9-.6" fill="none" stroke="#49253c" stroke-width="1"/><path d="M18.4 25.5Q17.8 24.2 18.5 22.9" fill="none"/><circle cx="25.2" cy="17" r=".85" fill="#49253c" stroke="none"/><circle cx="30" cy="18.5" r=".68" fill="#49253c" stroke="none"/></g></svg>';
}
function personalNoteIconId(n){
  const p=parsePersonalNoteId(n?.id);
  if(p)return p.iconId;
  return detectAuthorIconFromTags(n?.tags);
}
function personalNotesForLessonByIcon(lessonId,iconId){
  const out=[];
  const seen=new Set();
  for(const x of S.notes){
    if(!x||!hasWrittenNote(x)||x.id===lessonId||isSessionNote(x))continue;
    const p=parsePersonalNoteId(x.id);
    const ico=p?p.iconId:detectAuthorIconFromTags(x.tags);
    if(ico!==iconId)continue;
    const matchDirect=p&&p.lessonId===lessonId;
    const matchNids=Array.isArray(x.nids)&&x.nids.includes(lessonId);
    const matchTid=!p&&resolveTargetLessonFromTopicId(x.tid,x.sid)?.id===lessonId;
    if(matchDirect||matchNids||matchTid){
      if(!seen.has(x.id)){seen.add(x.id);out.push(x)}
    }
  }
  return out.sort((a,b)=>(b.updatedAtMs||0)-(a.updatedAtMs||0));
}
function personalNoteFor(lessonId,iconId){return personalNotesForLessonByIcon(lessonId,iconId)[0]||null}
function personalNotesForLesson(lessonId){return PERSONAL_ICONS.flatMap(icon=>personalNotesForLessonByIcon(lessonId,icon.id).map(n=>({icon,note:n})))}
function parseSessionNoteId(id){const m=String(id||'').match(/^snote::(.+)$/);return m?m[1]:''}
function isSessionNote(n){
  if(!n)return false;
  if(parseSessionNoteId(n.id))return true;
  if(n.syllabusKey||parsePersonalNoteId(n.id)||detectAuthorIconFromTags(n.tags))return false;
  return hasTagInList(n.tags||'','Bài soạn tại buổi học')&&Array.isArray(n.nids)&&n.nids.length>0;
}
function sessionNotesForLesson(lessonId){
  const out=[];
  const seen=new Set();
  const direct=S.notes.find(x=>x&&x.id===('snote::'+lessonId));
  if(direct){seen.add(direct.id);out.push(direct)}
  for(const x of S.notes){
    if(!x||seen.has(x.id)||x.id===lessonId)continue;
    if(isSessionNote(x)&&Array.isArray(x.nids)&&x.nids.includes(lessonId)){
      seen.add(x.id);
      out.push(x);
    }
  }
  return out;
}
function sessionNoteForLesson(lessonId){return sessionNotesForLesson(lessonId)[0]||null}
function extraNotesForLesson(lessonId){return S.notes.filter(x=>x.id!==lessonId&&!isPersonalNote(x)&&!isSessionNote(x)&&Array.isArray(x.nids)&&x.nids.includes(lessonId)&&hasWrittenNote(x))}
function resolveLessonFromTagsOrName(tagsStr='',nameStr='',preferredSid=''){
  const rawStr=String(tagsStr||'');
  const codeMap={SAN:'bsnt26-san',NGOAI:'bsnt26-ngoai',GP:'bsnt26-gp',SL:'bsnt26-sl',HS:'bsnt26-hs',DT:'bsnt26-dt'};
  const genericTags=new Set(['ca','bi','lmd','bai soan tai buoi hoc','nhap tu word','de cuong bsnt 2026','de cuong on thi bsnt 2026','khoa truoc','cbl']);
  const codeRe=/(?:^|[\s,;\[\]])#?(SAN|NGOAI|GP|SL|HS|DT)[-\s_]?0*(\d{1,3})(?:-[A-Z0-9]+)?(?=$|[\s,;\[\]])/gi;
  let cm;
  while((cm=codeRe.exec(rawStr))!==null){
    const sid=codeMap[cm[1].toUpperCase()];
    const num=Number(cm[2]);
    const hit=S.notes.find(x=>x&&x.syllabusKey&&x.sid===sid&&Number(x.order)===num);
    if(hit)return hit;
  }
  const list=typeof extractCleanTagList==='function'?extractCleanTagList(rawStr):rawStr.split(/[,;]+/).map(x=>x.trim()).filter(Boolean);
  for(const rawTag of list){
    const mBai=String(rawTag).trim().match(/^(?:bai|bài)\s*0*(\d{1,3})(?:\b|[.:])/i);
    if(mBai){
      const num=Number(mBai[1]);
      if(preferredSid){
        const hit=S.notes.find(x=>x&&x.syllabusKey&&x.sid===preferredSid&&Number(x.order)===num);
        if(hit)return hit;
      }
      const allHits=S.notes.filter(x=>x&&x.syllabusKey&&Number(x.order)===num);
      if(allHits.length===1)return allHits[0];
    }
  }
  if(typeof autoMatchLessonForFile==='function'){
    for(const rawTag of list){
      const nt=normalize(rawTag);
      if(nt.length<6||genericTags.has(nt))continue;
      const m=autoMatchLessonForFile(rawTag,preferredSid);
      if(m&&m.nid){const hit=note(m.nid);if(hit)return hit}
    }
    if(nameStr){
      const m=autoMatchLessonForFile(nameStr,preferredSid);
      if(m&&m.nid){const hit=note(m.nid);if(hit)return hit}
    }
  }
  return null;
}
function repairTaggedAndCblNotes(state){
  if(!state||!Array.isArray(state.notes))return false;
  let changed=false;
  const target77=state.notes.find(x=>x&&x.id==='bsnt26-san-lesson-77')||state.notes.find(x=>x&&x.syllabusKey&&x.sid==='bsnt26-san'&&Number(x.order)===77);
  for(const n of state.notes){
    if(!n||n.syllabusKey||n.customLesson||/^lesson::/.test(String(n.id||'')))continue;
    const nm=normalize(n.name||'');
    if(target77&&nm.includes('tam soat nhiem trung o thai phu hiv')){
      const curNids=Array.isArray(n.nids)?n.nids:[];
      if(!curNids.includes(target77.id)){n.nids=[...curNids,target77.id];changed=true;n._needsCloudSync=true}
      if(n.sid!==target77.sid){n.sid=target77.sid;changed=true;n._needsCloudSync=true}
      if(target77.tid&&n.tid!==target77.tid){n.tid=target77.tid;changed=true;n._needsCloudSync=true}
      if(!parsePersonalNoteId(n.id)&&!detectAuthorIconFromTags(n.tags)&&!hasTagInList(n.tags||'','Bài soạn tại buổi học')){
        n.tags=toggleTagInList(n.tags||'','Bài soạn tại buổi học');
        changed=true;
        n._needsCloudSync=true;
      }
      continue;
    }
    if(!Array.isArray(n.nids)||n.nids.length===0){
      const hit=resolveLessonFromTagsOrName(n.tags||'','',n.sid||'');
      if(hit){
        n.nids=[hit.id];
        if(hit.sid)n.sid=hit.sid;
        if(hit.tid)n.tid=hit.tid;
        changed=true;
        n._needsCloudSync=true;
      }
    }
  }
  return changed;
}
function migrateLegacyNotesToSessionNotes(state){
  if(!state||state.sessionNoteMigVersion===1||!Array.isArray(state.notes))return false;
  let changed=false;
  for(const n of [...state.notes]){
    if(!n||!n.id||isPersonalNote(n)||isSessionNote(n))continue;
    if(!hasWrittenNote(n))continue;
    const sId='snote::'+n.id;
    if(!state.notes.some(x=>x.id===sId)){
      state.notes.push({
        id:sId,
        sid:n.sid||'',
        tid:n.tid||'',
        name:n.name,
        tags:(typeof hasTagInList==='function'&&typeof toggleTagInList==='function'&&!hasTagInList(n.tags||'','Bài soạn tại buổi học'))?toggleTagInList(n.tags||'','Bài soạn tại buổi học'):(n.tags||'Bài soạn tại buổi học'),
        body:n.body||'',
        blocks:Array.isArray(n.blocks)?JSON.parse(JSON.stringify(n.blocks)):[],
        created:n.created||today(),
        updated:n.updated||today(),
        updatedBy:n.updatedBy||'',
        updatedAtMs:n.updatedAtMs||Date.now(),
        step:0,
        mastery:0,
        due:''
      });
      changed=true;
    }
  }
  state.sessionNoteMigVersion=1;
  return true;
}
function ensureSessionNoteTags(state){
  if(!state||!Array.isArray(state.notes))return false;
  let changed=false;
  for(const n of state.notes){
    if(!isSessionNote(n))continue;
    if(!hasTagInList(n.tags||'','Bài soạn tại buổi học')){
      n.tags=toggleTagInList(n.tags||'','Bài soạn tại buổi học');
      changed=true;
    }
  }
  return changed;
}
const FILE_NOTE_KINDS=[
  {id:'Bài soạn · Cá',iconId:'koi',label:'Cá',full:'Bài soạn cá nhân · Cá'},
  {id:'Bài soạn · Bi',iconId:'doraemon',label:'Bi',full:'Bài soạn cá nhân · Bi'},
  {id:'Bài soạn · LMD',iconId:'seiryu',label:'LMD',full:'Bài soạn cá nhân · LMD'},
  {id:'Bài soạn tại buổi học',iconId:'',label:'📝 Tại buổi học',full:'Bài soạn tại buổi học'}
];
function fileNoteRole(f){
  if(!f)return null;
  const k=String(f.kind||'').trim();
  const hit=FILE_NOTE_KINDS.find(x=>x.id===k);
  if(hit)return hit.iconId?{type:'personal',iconId:hit.iconId}:{type:'session'};
  const nk=normalize(k);
  if(nk==='bai soan tai buoi hoc')return {type:'session'};
  if(nk==='bai soan ca nhan'||nk==='bai soan'){
    const ico=detectAuthorIconFromTags(f.tags);
    if(ico)return {type:'personal',iconId:ico};
  }
  return null;
}
function unwrapParentLessonId(nid){
  if(!nid)return '';
  const p=typeof parsePersonalNoteId==='function'?parsePersonalNoteId(nid):null;
  if(p?.lessonId)return p.lessonId;
  const s=typeof parseSessionNoteId==='function'?parseSessionNoteId(nid):'';
  if(s)return s;
  return nid;
}
function resolveLessonIdForFile(f){
  if(!f)return '';
  if(f.nid)return unwrapParentLessonId(f.nid);
  if(/^bsnt26-.*-pdf$/.test(String(f.id||'')))return '';
  const codeMap={SAN:'bsnt26-san',NGOAI:'bsnt26-ngoai',GP:'bsnt26-gp',SL:'bsnt26-sl',HS:'bsnt26-hs',DT:'bsnt26-dt'};
  const code=String(extractCode(f)||'').trim();
  const mc=code.match(/^(SAN|NGOAI|GP|SL|HS|DT)[-\s_]?0*(\d{1,3})(?:-[A-Z0-9]+)?$/i);
  if(mc){
    const sid=codeMap[mc[1].toUpperCase()];
    const num=Number(mc[2]);
    const hit=S.notes.find(x=>x&&x.syllabusKey&&x.sid===sid&&Number(x.order)===num);
    if(hit)return hit.id;
  }
  if(typeof resolveLessonFromTagsOrName==='function'&&f.tags){
    const hitTag=resolveLessonFromTagsOrName(f.tags,'',f.sid||'');
    if(hitTag&&(!f.sid||hitTag.sid===f.sid))return unwrapParentLessonId(hitTag.id);
  }
  return '';
}
let _lessonFilesIdxCache = { sig: '', byLesson: new Map(), resolvedByFileId: new Map(), rev: 0 };
function invalidateLessonFilesIndex(){ _lessonFilesIdxCache.rev++; _lessonFilesIdxCache.sig = ''; }
function getLessonFilesIndex(){
  const sfLen = sharedFiles.length, lfLen = S.files.length, nLen = S.notes.length;
  const sig = sfLen + '|' + lfLen + '|' + nLen + '|' + (sharedFiles[0]?.id||'') + '|' + (sharedFiles[sfLen-1]?.id||'') + '|' + (S.files[lfLen-1]?.id||'') + '|' + (sharedFiles[0]?.updated||'') + '|' + _lessonFilesIdxCache.rev;
  if (_lessonFilesIdxCache.sig === sig) return _lessonFilesIdxCache;
  const byLesson = new Map();
  const resolvedByFileId = new Map();
  const all = [...sharedFiles.map(f=>({...f,shared:true})), ...S.files];
  for (const f of all) {
    const rid = resolveLessonIdForFile(f);
    resolvedByFileId.set(f.id, rid);
    if (rid) {
      let arr = byLesson.get(rid);
      if (!arr) { arr = []; byLesson.set(rid, arr); }
      arr.push(f);
    }
  }
  _lessonFilesIdxCache = { sig, byLesson, resolvedByFileId, rev: _lessonFilesIdxCache.rev };
  return _lessonFilesIdxCache;
}
function allLessonFilesRaw(nid){return nid?(getLessonFilesIndex().byLesson.get(nid)||[]):[]}
function filesForNote(nid){return allLessonFilesRaw(nid).filter(f=>!fileNoteRole(f))}
function personalFilesForLessonByIcon(lessonId,iconId){return allLessonFilesRaw(lessonId).filter(f=>{const r=fileNoteRole(f);return r&&r.type==='personal'&&r.iconId===iconId})}
function personalFilesForLesson(lessonId){return PERSONAL_ICONS.flatMap(icon=>personalFilesForLessonByIcon(lessonId,icon.id).map(file=>({icon,file})))}
function sessionFilesForLesson(lessonId){return allLessonFilesRaw(lessonId).filter(f=>fileNoteRole(f)?.type==='session')}
function filesForTopic(tid){return [...sharedFiles.map(f=>({...f,shared:true})),...S.files].filter(f=>f.tid&&f.tid===tid&&!f.nid)}
function hasWrittenNote(n){if(!n)return false;if(n.learned||n.updatedBy)return true;if(Array.isArray(n.blocks)&&n.blocks.length)return true;const b=String(n.body||'');if(!n.syllabusKey)return b.replace(/<[^>]+>/g,'').trim().length>0;return /<img\b|data-nb-block|<h3>📝/i.test(b)}
function extractCode(f){if(f.docCode)return f.docCode;const m=String(f.tags||'').match(/\[?#([A-Za-z0-9_-]{2,24})\]?/);return m?m[1]:''}
let sharedFiles=[], sharedOnline=false, sbClient=null, sbChannel=null, currentUser=null, authTab='login';
function getLocalFullName(){try{return (localStorage.getItem('co_ba_la_member')||'').trim()}catch{return ''}}
function getLocalDisplayName(){try{return (localStorage.getItem('co_ba_la_display_name')||'').trim()}catch{return ''}}
function getMemberName(){
  if(currentUser?.displayName)return currentUser.displayName;
  const localDisp=getLocalDisplayName();
  if(localDisp)return localDisp;
  if(currentUser?.fullName)return currentUser.fullName;
  const localFull=getLocalFullName();
  if(localFull)return localFull;
  if(currentUser?.email)return currentUser.email.split('@')[0];
  return 'Khách';
}
function updateAvatar(){
  const el=$('#profile');if(!el)return;
  if(!currentUser){el.textContent='Đăng nhập';el.title='Đăng nhập / Đăng ký thành viên';return}
  const name=getMemberName();
  const full=currentUser.fullName||'';
  const parts=name.trim().split(/\s+/);
  const initials=parts.length>=2?(parts[0][0]+parts[parts.length-1][0]).toUpperCase():name.slice(0,2).toUpperCase();
  if(currentUser.memberIcon==='seiryu')el.innerHTML=personalIconSvg('seiryu','profile-icon');
  else el.textContent=initials||'TV';
  el.title=(full&&full!==name?(name+' · '+full):name)+' ('+(currentUser.email||'')+') — Nhấn để xem tài khoản';
}
function getSbConfig(){
  let localCfg=null;
  try{localCfg=JSON.parse(localStorage.getItem('co_ba_la_sb_cfg')||'null')}catch{}
  const base=window.CO_BA_LA_SUPABASE||{};
  const url=(localCfg?.url||base.url||'').trim().replace(/\/+$/,'');
  const anonKey=(localCfg?.anonKey||base.anonKey||'').trim();
  const bucket=(localCfg?.bucket||base.bucket||'cobala-files').trim()||'cobala-files';
  return {url,anonKey,bucket};
}
function isSbConfigured(cfg){
  return Boolean(cfg.url&&cfg.anonKey&&!cfg.url.includes('YOUR_PROJECT_ID')&&!cfg.anonKey.includes('YOUR_SUPABASE_ANON_KEY'));
}
const cblAuthStorage={
  isRemember(){try{return localStorage.getItem('co_ba_la_remember_me')!=='0'}catch{return true}},
  getItem(k){try{return this.isRemember()?(localStorage.getItem(k)||sessionStorage.getItem(k)):(sessionStorage.getItem(k)||localStorage.getItem(k))}catch{return null}},
  setItem(k,v){try{if(this.isRemember()){localStorage.setItem(k,v);sessionStorage.removeItem(k)}else{sessionStorage.setItem(k,v);localStorage.removeItem(k)}}catch{}},
  removeItem(k){try{localStorage.removeItem(k);sessionStorage.removeItem(k)}catch{}}
};
function getSbClient(){
  const cfg=getSbConfig();
  if(!isSbConfigured(cfg)||!window.supabase?.createClient)return null;
  if(!sbClient||sbClient._cobalaKey!==(cfg.url+'|'+cfg.anonKey)){
    sbClient=window.supabase.createClient(cfg.url,cfg.anonKey,{
      auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:true,storage:cblAuthStorage}
    });
    sbClient._cobalaKey=cfg.url+'|'+cfg.anonKey;
  }
  return sbClient;
}
let authGateMode='login';
let authGateChecked=false;
let isPasswordRecoveryMode=/[?&#](type=recovery|recovery=1)\b/i.test(location.href);
function verifyMemberActivationCode(rawCode){
  const code=String(rawCode||'').trim().toUpperCase();
  if(!code)return null;
  const map=window.CO_BA_LA_SUPABASE?.memberCodes||{};
  const hit=map[code];
  return hit?{code,label:hit.label||code,icon:hit.icon||''}:null;
}
function updateAuthGate(checking=false){
  const gate=$('#authGate');
  if(!gate)return;
  const loadEl=$('#authGateLoading'),boxEl=$('#authGateBox'),recEl=$('#authRecoveryBox'),recEmailEl=$('#authRecEmail');
  if(checking){
    document.body.classList.add('auth-locked');
    gate.hidden=false;
    if(loadEl)loadEl.hidden=false;
    if(boxEl)boxEl.hidden=true;
    if(recEl)recEl.hidden=true;
    return;
  }
  if(isPasswordRecoveryMode){
    document.body.classList.add('auth-locked');
    gate.hidden=false;
    if(loadEl)loadEl.hidden=true;
    if(boxEl)boxEl.hidden=true;
    if(recEl)recEl.hidden=false;
    if(recEmailEl)recEmailEl.textContent=currentUser?.email?'Tài khoản: '+currentUser.email:'Nhập mật khẩu mới cho tài khoản Cỏ Ba Lá của bạn.';
    return;
  }
  const unlocked=Boolean(currentUser)||!isSbConfigured(getSbConfig());
  document.body.classList.toggle('auth-locked',!unlocked);
  gate.hidden=unlocked;
  if(loadEl)loadEl.hidden=true;
  if(boxEl)boxEl.hidden=unlocked;
  if(recEl)recEl.hidden=true;
}
function bindAuthGate(){
  const gate=$('#authGate');
  if(!gate||gate.dataset.bound)return;
  gate.dataset.bound='1';
  const formEl=$('#authGateForm'),nameWrap=$('#authGateNameWrap'),nameInp=$('#authGateName'),emailInp=$('#authGateEmail'),passInp=$('#authGatePass'),codeInp=$('#authGateCode'),remInp=$('#authGateRemember'),msgEl=$('#authGateMsg'),subBtn=$('#authGateSubmit'),eyeBtn=$('#authGateEye'),forgotBtn=$('#authGateForgot');
  try{
    if(codeInp&&!codeInp.value)codeInp.value=localStorage.getItem('co_ba_la_last_member_code')||'';
    const savedRem=localStorage.getItem('co_ba_la_remember_me');
    if(remInp)remInp.checked=savedRem!=='0';
    if(emailInp&&!emailInp.value&&savedRem!=='0')emailInp.value=localStorage.getItem('co_ba_la_last_email')||'';
  }catch{}
  const setTab=mode=>{
    authGateMode=mode==='register'?'register':'login';
    const isReg=authGateMode==='register';
    gate.querySelectorAll('[data-gate-tab]').forEach(b=>b.classList.toggle('on',b.dataset.gateTab===authGateMode));
    if(nameWrap)nameWrap.hidden=!isReg;
    if(nameInp)nameInp.required=isReg;
    if(passInp)passInp.autocomplete=isReg?'new-password':'current-password';
    if(forgotBtn)forgotBtn.hidden=isReg;
    if(subBtn)subBtn.textContent=isReg?'Tạo tài khoản & Vào web':'Đăng nhập vào Cỏ Ba Lá';
    if(msgEl){msgEl.hidden=true;msgEl.textContent='';msgEl.classList.remove('ok')}
  };
  gate.querySelectorAll('[data-gate-tab]').forEach(b=>b.onclick=()=>setTab(b.dataset.gateTab));
  if(eyeBtn&&passInp){
    eyeBtn.onclick=()=>{passInp.type=passInp.type==='password'?'text':'password';eyeBtn.textContent=passInp.type==='password'?'👁':'🙈'};
  }
  if(forgotBtn){
    forgotBtn.onclick=async()=>{
      const email=(emailInp?.value||'').trim();
      if(msgEl){msgEl.hidden=true;msgEl.textContent='';msgEl.classList.remove('ok')}
      if(!email||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)){
        if(msgEl){msgEl.textContent='Vui lòng nhập đúng Email thành viên ở trên rồi bấm Gửi link đặt lại mật khẩu.';msgEl.hidden=false}
        emailInp?.focus();
        return;
      }
      forgotBtn.disabled=true;
      const oldTxt=forgotBtn.textContent;
      forgotBtn.textContent='Đang gửi link đặt lại…';
      try{
        const msg=await sendPasswordResetLink(email);
        if(msgEl){msgEl.textContent=msg;msgEl.classList.add('ok');msgEl.hidden=false}
        toast('Đã gửi email đặt lại mật khẩu!');
      }catch(err){
        if(msgEl){msgEl.textContent=err?.message||'Không gửi được email đặt lại mật khẩu.';msgEl.classList.remove('ok');msgEl.hidden=false}
      }finally{
        forgotBtn.disabled=false;
        forgotBtn.textContent=oldTxt;
      }
    };
  }
  if(formEl){
    formEl.onsubmit=async ev=>{
      ev.preventDefault();
      const client=getSbClient();
      if(!client){updateAuthGate(false);return}
      const isReg=authGateMode==='register';
      const email=(emailInp?.value||'').trim();
      const password=passInp?.value||'';
      const fullName=(nameInp?.value||'').trim();
      const codeMeta=verifyMemberActivationCode(codeInp?.value);
      const rememberMe=remInp?Boolean(remInp.checked):true;
      if(msgEl){msgEl.hidden=true;msgEl.textContent='';msgEl.classList.remove('ok')}
      if(subBtn){subBtn.disabled=true;subBtn.textContent=isReg?'Đang tạo tài khoản…':'Đang đăng nhập…'}
      try{
        if(!codeMeta)throw new Error('Mã kích hoạt thành viên chưa đúng. Hãy liên hệ trưởng nhóm để lấy mã.');
        try{
          localStorage.setItem('co_ba_la_remember_me',rememberMe?'1':'0');
          if(rememberMe&&email)localStorage.setItem('co_ba_la_last_email',email);
          else localStorage.removeItem('co_ba_la_last_email');
          localStorage.setItem('co_ba_la_last_member_code',codeMeta.code);
          if(codeMeta.icon)localStorage.setItem('co_ba_la_member_icon',codeMeta.icon);
        }catch{}
        if(isReg){
          if(!fullName)throw new Error('Vui lòng nhập họ và tên.');
          if(password.length<6)throw new Error('Mật khẩu cần tối thiểu 6 ký tự.');
          const {data,error}=await client.auth.signUp({email,password,options:{data:{full_name:fullName,member_code:codeMeta.code,member_icon:codeMeta.icon}}});
          if(error)throw error;
          if(data?.session){
            setUserFromSession(data.session);
            toast('Đăng ký thành công! Chào mừng '+currentUser.fullName);
            await syncSharedFiles(true);connectSharedStream();
            if(typeof syncSharedQuizzes==='function'){await syncSharedQuizzes(true);connectQuizStream()}
            if(typeof syncSharedNotes==='function'){await syncSharedNotes(true);connectNotesStream()}
            if(typeof syncQuestionsInitial==='function'){await syncQuestionsInitial();connectQuestionsStream()}
            if(typeof syncUserEvents==='function'){await Promise.all([syncUserEvents(true),syncUserStudyState(true)]);connectStudySyncStreams()}
            render();
          }else if(msgEl){
            msgEl.textContent='Đã tạo tài khoản! Hãy kiểm tra email để xác nhận rồi chuyển sang tab Đăng nhập.';
            msgEl.classList.add('ok');
            msgEl.hidden=false;
          }
        }else{
          const {data,error}=await client.auth.signInWithPassword({email,password});
          if(error)throw error;
          setUserFromSession(data.session);
          toast('Xin chào '+currentUser.fullName+'!');
          await syncSharedFiles(true);connectSharedStream();
          if(typeof syncSharedQuizzes==='function'){await syncSharedQuizzes(true);connectQuizStream()}
          if(typeof syncSharedNotes==='function'){await syncSharedNotes(true);connectNotesStream()}
          if(typeof syncQuestionsInitial==='function'){await syncQuestionsInitial();connectQuestionsStream()}
          if(typeof syncUserEvents==='function'){await Promise.all([syncUserEvents(true),syncUserStudyState(true)]);connectStudySyncStreams()}
          render();
        }
      }catch(err){
        let m=err?.message||'Không thể đăng nhập. Vui lòng thử lại.';
        if(/Invalid login credentials/i.test(m))m='Email hoặc mật khẩu chưa đúng. Vui lòng kiểm tra lại.';
        else if(/Email not confirmed/i.test(m))m='Tài khoản chưa xác nhận email. Vui lòng mở hộp thư để xác nhận.';
        else if(/User already registered/i.test(m))m='Email này đã được đăng ký. Hãy chuyển sang tab Đăng nhập.';
        if(msgEl){msgEl.textContent=m;msgEl.classList.remove('ok');msgEl.hidden=false}
      }finally{
        if(subBtn){subBtn.disabled=false;subBtn.textContent=authGateMode==='register'?'Tạo tài khoản & Vào web':'Đăng nhập vào Cỏ Ba Lá'}
      }
    };
  }
  const recForm=$('#authRecoveryForm'),recPass1=$('#authRecPass1'),recPass2=$('#authRecPass2'),recMsg=$('#authRecMsg'),recSub=$('#authRecSubmit'),recBack=$('#authRecBack'),recEye1=$('#authRecEye1'),recEye2=$('#authRecEye2');
  if(recEye1&&recPass1)recEye1.onclick=()=>{recPass1.type=recPass1.type==='password'?'text':'password';recEye1.textContent=recPass1.type==='password'?'👁':'🙈'};
  if(recEye2&&recPass2)recEye2.onclick=()=>{recPass2.type=recPass2.type==='password'?'text':'password';recEye2.textContent=recPass2.type==='password'?'👁':'🙈'};
  if(recBack){
    recBack.onclick=()=>{
      isPasswordRecoveryMode=false;
      if(/[?&#](type=recovery|recovery=1|access_token|code=)/i.test(location.href)){
        try{history.replaceState(null,'',location.pathname)}catch{}
      }
      updateAuthGate(false);
    };
  }
  if(recForm){
    recForm.onsubmit=async ev=>{
      ev.preventDefault();
      const client=getSbClient();
      if(!client)return;
      const p1=recPass1?.value||'';
      const p2=recPass2?.value||'';
      if(recMsg){recMsg.hidden=true;recMsg.textContent='';recMsg.classList.remove('ok')}
      if(p1.length<6){
        if(recMsg){recMsg.textContent='Mật khẩu mới phải có ít nhất 6 ký tự.';recMsg.hidden=false}
        return;
      }
      if(p1!==p2){
        if(recMsg){recMsg.textContent='Hai lần nhập mật khẩu chưa khớp.';recMsg.hidden=false}
        return;
      }
      if(recSub){recSub.disabled=true;recSub.textContent='Đang lưu mật khẩu mới…'}
      try{
        const {data:sessData}=await client.auth.getSession();
        if(!sessData?.session){
          throw new Error('Phiên đặt lại mật khẩu đã hết hạn hoặc không hợp lệ. Hãy bấm "Quên mật khẩu" để gửi lại link mới.');
        }
        const {error}=await client.auth.updateUser({password:p1});
        if(error)throw error;
        isPasswordRecoveryMode=false;
        try{history.replaceState(null,'',location.pathname)}catch{}
        if(recMsg){recMsg.textContent='Đổi mật khẩu thành công! Đang vào Cỏ Ba Lá…';recMsg.classList.add('ok');recMsg.hidden=false}
        toast('Đã đặt lại mật khẩu mới thành công!');
        setUserFromSession(sessData.session);
        updateAuthGate(false);
        await syncSharedFiles(true);connectSharedStream();
        if(typeof syncSharedQuizzes==='function'){await syncSharedQuizzes(true);connectQuizStream()}
        if(typeof syncSharedNotes==='function'){await syncSharedNotes(true);connectNotesStream()}
        if(typeof syncQuestionsInitial==='function'){await syncQuestionsInitial();connectQuestionsStream()}
        render();
      }catch(err){
        if(recMsg){recMsg.textContent=err?.message||'Không thể đặt lại mật khẩu.';recMsg.classList.remove('ok');recMsg.hidden=false}
      }finally{
        if(recSub){recSub.disabled=false;recSub.textContent='Lưu mật khẩu mới & Vào Cỏ Ba Lá'}
      }
    };
  }
}
function setUserFromSession(session){
  const u=session?.user;
  currentUser=u?{
    id:u.id,
    email:u.email||'',
    memberIcon:u.user_metadata?.member_icon||verifyMemberActivationCode(u.user_metadata?.member_code)?.icon||'',
    fullName:(u.user_metadata?.full_name||getLocalFullName()||u.email?.split('@')[0]||'Thành viên').trim(),
    displayName:(u.user_metadata?.display_name||getLocalDisplayName()||'').trim()
  }:null;
  updateAvatar();
  if(authGateChecked)updateAuthGate(false);
}
function canDeleteShared(f){
  return Boolean(currentUser&&f?.userId&&f.userId===currentUser.id);
}
function mapSbRow(r){
  return {id:r.id,userId:r.user_id||'',name:r.name,storagePath:r.storage_path,publicUrl:r.public_url,coverUrl:r.cover_url||'',docCode:r.doc_code||'',size:r.size,sid:r.sid||'',tid:r.tid||'',nid:r.nid||'',kind:r.kind||'Tham khảo',ext:r.ext,tags:r.tags||'',uploadedBy:r.uploaded_by||'Thành viên',updated:r.updated||today(),uploadedAt:r.uploaded_at,shared:true};
}
function formatUploaderName(f){
  if(currentUser&&f?.userId&&f.userId===currentUser.id)return getMemberName();
  return f?.uploadedBy||'Thành viên';
}
async function sendPasswordResetLink(email){
  const client=getSbClient();
  if(!client)throw new Error('Chưa cấu hình Supabase.');
  const clean=String(email||'').trim();
  if(!clean||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean))throw new Error('Vui lòng nhập email hợp lệ.');
  const isLocal=!location.origin||location.origin==='null'||/localhost|127\.0\.0\.1/i.test(location.hostname);
  const redirectTo=isLocal?'https://lmduy15042004-ai.github.io/CBL-RUABANG/?recovery=1':(location.origin+location.pathname+'?recovery=1');
  const {error}=await client.auth.resetPasswordForEmail(clean,{redirectTo});
  if(error){
    const m=String(error.message||'');
    if(/rate limit/i.test(m))throw new Error('Bạn vừa gửi yêu cầu, hãy đợi khoảng 60 giây rồi thử lại.');
    throw error;
  }
  return 'Đã gửi link đặt lại mật khẩu tới '+clean+'. Hãy kiểm tra hộp thư (cả mục Spam).';
}
function openResetPasswordModal(){
  const client=getSbClient();
  if(!client)return;
  form('Đặt lại mật khẩu mới',
    '<p class="muted" style="margin-bottom:8px">Nhập mật khẩu mới cho tài khoản <b>'+esc(currentUser?.email||'')+'</b>.</p>'+
    field('Mật khẩu mới (tối thiểu 6 ký tự)','newPassword','','password',true)+
    field('Nhập lại mật khẩu mới','confirmPassword','','password',true),
    async v=>{
      const p1=String(v.newPassword||'');
      const p2=String(v.confirmPassword||'');
      if(p1.length<6)throw new Error('Mật khẩu phải có ít nhất 6 ký tự.');
      if(p1!==p2)throw new Error('Hai lần nhập mật khẩu chưa khớp.');
      const {error}=await client.auth.updateUser({password:p1});
      if(error)throw error;
      if(location.hash.includes('access_token')||location.hash.includes('type=recovery')){
        try{history.replaceState(null,'',location.pathname+location.search)}catch{}
      }
      dlg.close();
      toast('Đã cập nhật mật khẩu mới thành công!');
    },'Lưu mật khẩu mới');
}
async function initAuth(){
  bindAuthGate();
  updateAuthGate(true);
  const client=getSbClient();
  if(!client){authGateChecked=true;setUserFromSession(null);return}
  try{
    const sessRes=await Promise.race([
      client.auth.getSession(),
      new Promise(ok=>setTimeout(()=>ok({data:{session:null},timedOut:true}),8000))
    ]);
    authGateChecked=true;
    setUserFromSession(sessRes?.data?.session||null);
    client.auth.onAuthStateChange((ev,session)=>{
      const prevId=currentUser?.id;
      if(ev==='PASSWORD_RECOVERY'){
        isPasswordRecoveryMode=true;
      }
      setUserFromSession(session);
      if(ev==='PASSWORD_RECOVERY'){
        updateAuthGate(false);
      }
      if(currentUser?.id!==prevId){
        if(currentUser){
          syncSharedFiles(true);connectSharedStream();
          if(typeof syncSharedQuizzes==='function'){syncSharedQuizzes(true);connectQuizStream()}
          if(typeof syncSharedNotes==='function'){syncSharedNotes(true);connectNotesStream()}
          if(typeof syncQuestionsInitial==='function'){syncQuestionsInitial();connectQuestionsStream()}
          if(typeof syncUserEvents==='function'){syncUserEvents(true);syncUserStudyState(true);connectStudySyncStreams()}
          render();
        }else{sharedFiles=[];sharedOnline=false;render()}
      }
    });
  }catch{authGateChecked=true;updateAuthGate(false)}
}

let lastAutoSyncAt=0;
function getLocalUnsyncedFiles(){
  return (S?.files||[]).filter(f=>f&&f.data&&!f.demo);
}
async function pushLocalFilesToCloud(silent=false){
  const client=getSbClient();
  if(!client||!currentUser)return 0;
  const locals=getLocalUnsyncedFiles();
  if(!locals.length)return 0;
  const cfg=getSbConfig();
  const who=getMemberName();
  let pushed=0;
  for(const f of [...locals]){
    try{
      const blob=await (await fetch(f.data)).blob();
      const ext=(f.ext||f.name.split('.').pop()||'pdf').toLowerCase();
      const fileId='shared-'+uid();
      const storagePath=currentUser.id+'/'+fileId+'.'+ext;
      const {error:upErr}=await client.storage.from(cfg.bucket).upload(storagePath,blob,{contentType:blob.type||'application/octet-stream',upsert:false});
      if(upErr)throw upErr;
      const {data:pub}=client.storage.from(cfg.bucket).getPublicUrl(storagePath);
      const cleanCode=extractCode(f);
      const fullRow={id:fileId,user_id:currentUser.id,name:f.name,storage_path:storagePath,public_url:pub.publicUrl,cover_url:'',doc_code:cleanCode,size:blob.size||0,sid:f.sid||'',tid:f.tid||'',nid:f.nid||'',kind:f.kind||'Bộ môn',ext,tags:f.tags||'',uploaded_by:f.uploadedBy||who,updated:f.updated||today()};
      let {data:dbRow,error:dbErr}=await client.from('shared_files').insert(fullRow).select().single();
      if(dbErr&&/column.*(cover_url|doc_code)/i.test(dbErr.message||'')){
        const {cover_url,doc_code,...fb}=fullRow;
        const retry=await client.from('shared_files').insert(fb).select().single();
        dbRow=retry.data;dbErr=retry.error;
      }
      if(dbErr)throw dbErr;
      const mapped=mapSbRow(dbRow||fullRow);
      if(!sharedFiles.some(x=>x.id===mapped.id))sharedFiles.unshift(mapped);
      S.files=S.files.filter(x=>x.id!==f.id);
      pushed++;
    }catch{}
  }
  if(pushed){await persist();render();if(!silent)toast('Đã đẩy '+pushed+' tệp cục bộ lên đám mây cho cả nhóm!')}
  return pushed;
}
function askSyncAfterSave(summaryText){
  const locals=getLocalUnsyncedFiles();
  const loggedIn=Boolean(getSbClient()&&currentUser);
  modal(
    'Bạn có muốn đồng bộ ngay không?',
    '<p style="margin-bottom:10px"><b>'+esc(summaryText)+'</b></p>'+
    '<p class="muted" style="margin-bottom:12px">Bấm <b>Đồng bộ ngay</b> để làm mới dữ liệu trên đám mây Supabase, giúp <b>PC, iPhone và tất cả thành viên trong nhóm</b> thấy ngay bản cập nhật mới nhất.</p>'+
    (locals.length?'<div class="batch-replace-note" style="margin-bottom:12px">☁ Phát hiện <b>'+locals.length+' tệp</b> đang lưu cục bộ trên máy này — bấm Đồng bộ ngay để đẩy lên đám mây luôn.</div>':'')+
    '<div class="actions" style="justify-content:flex-end;margin-top:14px">'+
      '<button type="button" id="confirmSyncLaterBtn">Để sau</button>'+
      '<button type="button" class="primary" id="confirmSyncNowBtn">'+(loggedIn?'↻ Đồng bộ ngay':'Đăng nhập & Đồng bộ')+'</button>'+
    '</div>'
  );
  dlg.querySelector('#confirmSyncLaterBtn').onclick=()=>dlg.close();
  dlg.querySelector('#confirmSyncNowBtn').onclick=async()=>{
    if(!getSbClient()||!currentUser){dlg.close();return authModal('login')}
    const b=dlg.querySelector('#confirmSyncNowBtn');
    if(b){b.disabled=true;b.textContent='Đang đồng bộ…'}
    await pushLocalFilesToCloud(true);
    await syncSharedFiles(false);
    lastAutoSyncAt=Date.now();
    dlg.close();
  };
}
function triggerAutoSyncIfNeeded(force=false){
  if(!currentUser||!getSbClient())return;
  if(!force&&Date.now()-lastAutoSyncAt<15000)return;
  lastAutoSyncAt=Date.now();
  syncSharedFiles(true);
  connectSharedStream();
  if(typeof syncSharedQuizzes==='function'){syncSharedQuizzes(true);connectQuizStream()}
  if(typeof syncSharedNotes==='function'){syncSharedNotes(true);connectNotesStream()}
  if(typeof syncQuestionsDelta==='function'){syncQuestionsDelta();connectQuestionsStream()}
  if(typeof syncUserEvents==='function'){syncUserEvents(true);syncUserStudyState(true);connectStudySyncStreams()}
  if(typeof checkAppVersion==='function')checkAppVersion();
}
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')triggerAutoSyncIfNeeded()});
window.addEventListener('focus',()=>triggerAutoSyncIfNeeded());

async function syncSharedFiles(silent=true){
  const client=getSbClient();
  if(!client){sharedOnline=false;render();if(!silent)toast('Chưa cấu hình Supabase.');return}
  if(!currentUser){sharedFiles=[];sharedOnline=false;render();if(!silent)toast('Hãy đăng nhập để đồng bộ tài liệu nhóm.');return}
  try{
    const {data,error}=await client.from('shared_files').select('*').order('uploaded_at',{ascending:false});
    if(error)throw error;
    sharedFiles=(data||[]).map(mapSbRow);
    invalidateLessonFilesIndex();
    sharedOnline=true;
    const myName=getMemberName();
    if(myName&&myName!=='Khách'&&myName!==currentUser.email?.split('@')[0]&&sharedFiles.some(f=>f.userId===currentUser.id&&f.uploadedBy!==myName)){
      client.from('shared_files').update({uploaded_by:myName}).eq('user_id',currentUser.id).then(({error:uErr})=>{
        if(!uErr){sharedFiles.forEach(f=>{if(f.userId===currentUser.id)f.uploadedBy=myName});render();}
      }).catch(()=>{});
    }
    render();
    if(!silent)toast('Đã đồng bộ '+sharedFiles.length+' tài liệu nhóm.');
  }catch(err){
    sharedOnline=false;
    render();
    if(!silent)toast('Lỗi đồng bộ: '+(err.message||'Kiểm tra lại kết nối Supabase.'));
  }
}
function connectSharedStream(force=false){
  const client=getSbClient();
  if(!client||!currentUser)return;
  if(!force&&sbChannel&&sbChannel.state==='joined')return;
  if(sbChannel){try{client.removeChannel(sbChannel)}catch{}sbChannel=null}
  try{
    sbChannel=client.channel('cobala-shared-files')
      .on('postgres_changes',{event:'INSERT',schema:'public',table:'shared_files'},payload=>{
        const item=mapSbRow(payload.new);
        if(!sharedFiles.some(x=>x.id===item.id)){
          sharedFiles.unshift(item);
          sharedOnline=true;
          render();
          toast((item.uploadedBy||'Thành viên')+' vừa tải lên: '+item.name);
        }
      })
      .on('postgres_changes',{event:'UPDATE',schema:'public',table:'shared_files'},payload=>{
        const item=mapSbRow(payload.new);
        const idx=sharedFiles.findIndex(x=>x.id===item.id);
        if(idx>=0){const prevData=(sharedFiles[idx].publicUrl===item.publicUrl)?sharedFiles[idx].data:null;sharedFiles[idx]={...item,data:prevData};render()}
      })
      .on('postgres_changes',{event:'DELETE',schema:'public',table:'shared_files'},payload=>{
        const oldId=payload.old?.id;
        if(oldId){sharedFiles=sharedFiles.filter(x=>x.id!==oldId);render()}
      })
      .subscribe(status=>{if(status==='SUBSCRIBED'){sharedOnline=true;render()}});
  }catch{}
}
function authModal(tab=authTab){
  authTab=tab;
  const client=getSbClient();
  if(!client)return sbConfigForm();
  if(currentUser){
    const disp=currentUser.displayName||currentUser.fullName;
    modal('Tài khoản thành viên','<p><b>Họ và tên:</b> '+esc(currentUser.fullName)+'</p><p><b>Tên hiện diện trên web:</b> '+esc(disp)+'</p><p><b>Email:</b> '+esc(currentUser.email)+'</p><div class="actions">'+btn('✎ Chỉnh họ tên / tên hiện diện','editDisplayName')+btn('Đăng xuất','logout','','primary')+'</div>');
    return;
  }
  const isReg=tab==='register';
  form(isReg?'Đăng ký thành viên mới':'Đăng nhập thành viên',
    '<div class="filters" style="margin-bottom:12px">'+btn('Đăng nhập','authTab','login','chip '+(!isReg?'on':''))+btn('Đăng ký mới','authTab','register','chip '+(isReg?'on':''))+'</div>'+
    (isReg?field('Họ và tên (hiển thị khi đăng tài liệu)','fullName','','text',true):'')+
    field('Email','email','','email',true)+
    field('Mật khẩu (tối thiểu 6 ký tự)','password','','password',true)+
    (!isReg?'<div style="display:flex;justify-content:flex-end;margin:-4px 0 8px"><button type="button" id="authModalForgotBtn" class="auth-forgot-btn">Quên mật khẩu? Gửi link đặt lại</button></div>':''),
    async v=>{
      const mapAuthErr=e=>{const m=String(e?.message||'');if(m.includes('Invalid login credentials'))return new Error('Sai email hoặc mật khẩu.');if(m.includes('User already registered'))return new Error('Email này đã được đăng ký, hãy chuyển sang tab Đăng nhập.');if(m.includes('Password should be at least'))return new Error('Mật khẩu phải có ít nhất 6 ký tự.');if(m.includes('Email not confirmed'))return new Error('Email chưa được xác nhận. Hãy tắt Confirm email trong Supabase Authentication.');return e};
      if(isReg){
        const {data,error}=await client.auth.signUp({email:v.email.trim(),password:v.password,options:{data:{full_name:v.fullName.trim()}}});
        if(error)throw mapAuthErr(error);
        if(data?.session){
          setUserFromSession(data.session);
          dlg.close();
          await syncSharedFiles(true);
          connectSharedStream();
          toast('Đăng ký và đăng nhập thành công!');
        }else{
          dlg.close();
          toast('Đã tạo tài khoản! Hãy kiểm tra email xác nhận hoặc đăng nhập.');
        }
      }else{
        const {data,error}=await client.auth.signInWithPassword({email:v.email.trim(),password:v.password});
        if(error)throw mapAuthErr(error);
        setUserFromSession(data.session);
        dlg.close();
        await syncSharedFiles(true);
        connectSharedStream();
        toast('Chào mừng '+getMemberName()+'!');
      }
    },isReg?'Đăng ký':'Đăng nhập');
  const mForgot=dlg.querySelector('#authModalForgotBtn');
  if(mForgot){
    mForgot.onclick=async()=>{
      const f=dlg.querySelector('form');
      const errBox=f?.querySelector('#formError');
      const email=(f?.elements?.email?.value||'').trim();
      if(errBox){errBox.hidden=true;errBox.textContent=''}
      if(!email){
        if(errBox){errBox.textContent='Vui lòng nhập Email trước rồi bấm Quên mật khẩu.';errBox.hidden=false}
        f?.elements?.email?.focus();
        return;
      }
      mForgot.disabled=true;
      try{
        const msg=await sendPasswordResetLink(email);
        toast(msg);
        if(errBox){errBox.textContent=msg;errBox.style.color='#065f46';errBox.hidden=false}
      }catch(err){
        if(errBox){errBox.textContent=err?.message||'Không gửi được link đặt lại.';errBox.style.color='';errBox.hidden=false}
      }finally{mForgot.disabled=false}
    };
  }
}
function editDisplayNameForm(){
  const curFull=currentUser?.fullName||getLocalFullName()||'';
  const curDisp=currentUser?.displayName||getLocalDisplayName()||'';
  form('Chỉnh họ tên & tên hiện diện',
    field('Họ và tên','fullName',curFull,'text',true)+
    field('Tên hiện diện trên web (để trống sẽ dùng họ và tên)','displayName',curDisp,'text',false)+
    '<p style="font-size:12px;opacity:.75;margin:4px 0 0">Tên hiện diện sẽ hiển thị trên ảnh đại diện góc trên, tài liệu tải lên, bài soạn và lịch học nhóm.</p>',
    async v=>{
      const fullName=v.fullName.trim()||'Thành viên';
      const displayName=v.displayName.trim();
      try{
        localStorage.setItem('co_ba_la_member',fullName);
        if(displayName)localStorage.setItem('co_ba_la_display_name',displayName);
        else localStorage.removeItem('co_ba_la_display_name');
      }catch{}
      const shownName=displayName||fullName;
      if(currentUser){
        const client=getSbClient();
        if(client){
          const {data,error}=await client.auth.updateUser({data:{full_name:fullName,display_name:displayName}});
          if(error)throw error;
          if(data?.user){currentUser.fullName=fullName;currentUser.displayName=displayName;}
          try{
            const {error:sfErr}=await client.from('shared_files').update({uploaded_by:shownName}).eq('user_id',currentUser.id);
            if(!sfErr)sharedFiles.forEach(f=>{if(f.userId===currentUser.id)f.uploadedBy=shownName});
          }catch{}
        }else{
          currentUser.fullName=fullName;currentUser.displayName=displayName;
        }
      }
      S.files.forEach(f=>{if(!f.shared||f.userId===currentUser?.id)f.uploadedBy=shownName});
      updateAvatar();dlg.close();render();
      toast('Đã cập nhật: '+shownName);
    },'Lưu thay đổi');
}
function sbConfigForm(){const cfg=getSbConfig();form('Kết nối Supabase (Chia sẻ nhóm)','<p>Dán <b>Project URL</b> và <b>Anon Public Key</b> từ Supabase Dashboard. Để áp dụng cho mọi thành viên, hãy lưu 2 giá trị này vào file <code>supabase-config.js</code> trên GitHub.</p>'+field('Project URL','url',cfg.url.includes('YOUR_PROJECT_ID')?'':cfg.url,'url',true)+field('Anon Public Key','anonKey',cfg.anonKey.includes('YOUR_SUPABASE_ANON_KEY')?'':cfg.anonKey,'text',true)+field('Tên Storage Bucket','bucket',cfg.bucket,'text',true),async v=>{try{localStorage.setItem('co_ba_la_sb_cfg',JSON.stringify({url:v.url.trim(),anonKey:v.anonKey.trim(),bucket:v.bucket.trim()||'cobala-files'}))}catch{}sbClient=null;dlg.close();await initAuth();await syncSharedFiles(false);connectSharedStream()})}
function seed(){
  return {subjects:[],topics:[],notes:[],events:[],sessions:[],files:[],reviews:[],intervals:[1,3,7,14,30],dark:false,rev:0};
}
function seedSyllabusEvents(state){
  const syllabusNotes=state.notes.filter(n=>Boolean(n.syllabusKey));
  if(!syllabusNotes.length)return false;
  const count=Math.min(40,syllabusNotes.length);
  for(let i=0;i<count;i++){
    const n=syllabusNotes[i];
    const date=plus(today(),i===0?1:i+1);
    state.events.push({
      id:'syl-e-'+i,
      name:n.name,
      sid:n.sid,
      tid:n.tid,
      nid:n.id,
      date,
      start:i%2?'18:30':'19:00',
      end:'21:00',
      type:types[i%6],
      priority:'Bình thường',
      status:'Chưa bắt đầu',
      memo:'',
      agenda:[['19:00','Đọc tổng quan đề cương'],['19:20','Học kiến thức chính'],['20:00','Làm câu hỏi lượng giá'],['20:45','Tổng kết']]
    });
  }
  return true;
}
function enforceSyllabusOnly(state){
  if(state.syllabusOnlyVersion===4)return false;
  const validSids=new Set(syllabi.map(b=>'bsnt26-'+b.key));
  state.subjects=state.subjects.filter(s=>!s.demo&&validSids.has(s.id));
  state.topics=state.topics.filter(t=>!t.demo&&validSids.has(t.sid));
  state.notes=state.notes.filter(n=>!n.demo&&(Boolean(n.syllabusKey)||validSids.has(n.sid)));
  const validNids=new Set(state.notes.map(n=>n.id));
  state.events=state.events.filter(e=>!e.demo&&validSids.has(e.sid)&&(!e.nid||validNids.has(e.nid)));
  state.files=state.files.filter(f=>!/^demoFile/.test(f.id)&&validSids.has(f.sid));
  state.sessions=state.sessions.filter(s=>!s.demo&&validSids.has(s.sid));
  state.reviews=state.reviews.filter(r=>!r.demo&&validNids.has(r.nid));
  const dedup=arr=>{const m=new Map();for(const x of arr)if(x?.id&&!m.has(x.id))m.set(x.id,x);return [...m.values()]};state.subjects=dedup(state.subjects);state.topics=dedup(state.topics);state.notes=dedup(state.notes);state.files=dedup(state.files);state.syllabusOnlyVersion=4;
  return true;
}
function cleanSeededEvents(state){
  if(!state||state.cleanSeededEventsVersion===1)return false;
  if(Array.isArray(state.events)){
    state.events=state.events.filter(e=>e&&!e.demo&&!/^syl-e-/.test(String(e.id))&&!/^thc-2026-/.test(String(e.id)));
  }
  if(Array.isArray(state.sessions)){
    state.sessions=state.sessions.filter(s=>s&&!s.demo&&!/^sess-thc-2026-/.test(String(s.id)));
  }
  state.cleanSeededEventsVersion=1;
  return true;
}
function migrateWordPersonalNotesAndTopics(state){
  if(!state||!Array.isArray(state.topics)||!Array.isArray(state.notes))return false;
  const badTopics=state.topics.filter(t=>t&&(String(t.id).includes('-topic-lesson-')||String(t.id).startsWith('topic-note-')));
  let changed=false;
  const resolveLesson=(tid,sid)=>{
    const m=String(tid||'').match(/^bsnt26-([a-z0-9]+)-topic-lesson-(\d+)$/);
    if(m){
      const direct=state.notes.find(x=>x.id===('bsnt26-'+m[1]+'-lesson-'+m[2]));
      if(direct)return direct;
    }
    const m2=String(tid||'').match(/^topic-note-(.+)$/);
    if(m2){
      const direct=state.notes.find(x=>x.id===m2[1]);
      if(direct)return direct;
    }
    const bt=badTopics.find(t=>t.id===tid);
    if(bt?.name){
      const nk=normalize(bt.name);
      return state.notes.find(x=>(!sid||x.sid===sid)&&x.syllabusKey&&normalize(x.name)===nk)||null;
    }
    return null;
  };
  for(const n of state.notes){
    if(!n||n.syllabusKey)continue;
    if(n.tid&&(String(n.tid).includes('-topic-lesson-')||String(n.tid).startsWith('topic-note-'))){
      const target=resolveLesson(n.tid,n.sid);
      if(target){
        const curNids=Array.isArray(n.nids)?n.nids.filter(Boolean):[];
        if(!curNids.includes(target.id))curNids.push(target.id);
        n.nids=[...new Set(curNids)];
        n.tid=target.tid||'';
        n._needsCloudSync=true;
        changed=true;
      }else{
        n.tid='';
        changed=true;
      }
    }
  }
  if(badTopics.length){
    const badIds=new Set(badTopics.map(t=>t.id));
    state.topics=state.topics.filter(t=>t&&!badIds.has(t.id));
    changed=true;
  }
  return changed;
}
function applyStudyLogData(state){
  if(!Array.isArray(window.THEC_MEC_STUDY_LOG)||!window.THEC_MEC_STUDY_LOG.length)return false;
  if(state.studyLogVersion===1)return false;
  for(const item of window.THEC_MEC_STUDY_LOG){
    for(const nid of (item.nids||[])){
      const n=state.notes.find(x=>x.id===nid);
      if(!n)continue;
      n.learned=true;
      n.mastery=Math.max(Number(n.mastery)||0,item.mastery||85);
      n.updated=item.date;
      n.step=Math.max(Number(n.step)||0,2);
      if(!n.due)n.due=plus(item.date,(state.intervals&&state.intervals[Math.min(n.step,state.intervals.length-1)])||14);
      const marker='Bài soạn tay nhóm ('+fmt(item.date)+')';
      if(!(n.body||'').includes(marker)){
        const block='<h2>📝 '+marker+'</h2><p><i>'+esc(item.memo)+'</i></p>'+item.html;
        const isTemplate=!(n.body||'').trim()||(n.body||'').includes('Đang cập nhật nội dung')||(n.body||'').length<650;
        n.body=isTemplate?block:(block+'<h3>Ghi chú đề cương gốc</h3>'+n.body);
      }
    }
  }
  state.studyLogVersion=1;
  return true;
}
const tableKeys=['subjects','topics','notes','events','sessions','files','reviews'];
let dbOpenPromise=null;
function openWorkspaceDb(){
  return Promise.race([
    new Promise((ok,no)=>{
      let r=indexedDB.open('co-ba-la-workspace-v1',2);
      r.onupgradeneeded=()=>{
        if(!r.result.objectStoreNames.contains('workspace'))r.result.createObjectStore('workspace');
        if(!r.result.objectStoreNames.contains('blobs'))r.result.createObjectStore('blobs');
      };
      r.onsuccess=()=>{
        const d=r.result;
        d.onversionchange=()=>{if(db===d)db=null;try{d.close()}catch{}};
        d.onclose=()=>{if(db===d)db=null};
        ok(d);
      };
      r.onerror=()=>no(r.error);
      r.onblocked=()=>no(Error('IndexedDB blocked'));
    }),
    new Promise((_,no)=>setTimeout(()=>no(Error('IndexedDB timeout')),3500))
  ]);
}
async function ensureDb(forceReopen=false){
  if(forceReopen&&db){try{db.close()}catch{}db=null}
  if(db)return db;
  if(!dbOpenPromise){
    dbOpenPromise=openWorkspaceDb().then(d=>{db=d;return d}).finally(()=>{dbOpenPromise=null});
  }
  return dbOpenPromise;
}
function isIdbClosingErr(err){
  const msg=String(err?.message||err||'');
  return err?.name==='InvalidStateError'||/closing|closed/i.test(msg);
}
async function saveFileBlob(id,data){
  for(let attempt=0;attempt<2;attempt++){
    let curDb;
    try{curDb=await ensureDb(attempt>0)}catch{return}
    if(!curDb||!curDb.objectStoreNames.contains('blobs'))return;
    try{
      await new Promise((ok,no)=>{
        let tx=curDb.transaction('blobs','readwrite');
        tx.objectStore('blobs').put(data,id);
        tx.oncomplete=ok;
        tx.onerror=()=>no(tx.error);
      });
      return;
    }catch(err){
      if(attempt===0&&isIdbClosingErr(err)){db=null;continue}
      throw err;
    }
  }
}
async function loadFileBlob(id){
  for(let attempt=0;attempt<2;attempt++){
    let curDb;
    try{curDb=await ensureDb(attempt>0)}catch{return null}
    if(!curDb||!curDb.objectStoreNames.contains('blobs'))return null;
    try{
      return await new Promise((ok,no)=>{
        let r=curDb.transaction('blobs').objectStore('blobs').get(id);
        r.onsuccess=()=>ok(r.result||null);
        r.onerror=()=>no(r.error);
      });
    }catch(err){
      if(attempt===0&&isIdbClosingErr(err)){db=null;continue}
      return null;
    }
  }
  return null;
}
async function offloadHeavyFileBlobs(state){if(!state||!Array.isArray(state.files))return false;let changed=false;for(const f of state.files){if(f.data&&f.data.length>40000&&!/^bsnt26-.*-pdf$/.test(String(f.id))){await saveFileBlob(f.id,f.data);f.hasBlob=true;delete f.data;changed=true}}return changed}
async function optimizeLegacyWorkspace(state){if(!state||state.perfOptVersion===1)return false;let changed=false;if(Array.isArray(state.files)){for(const f of state.files){const m=/^bsnt26-([a-z0-9]+)-pdf$/.exec(String(f.id));if(m){if(!f.pdfUrl){f.pdfUrl='assets/syllabi/'+m[1]+'.pdf';changed=true}if(f.data){delete f.data;changed=true}}else if(f.data&&f.data.length>40000){await saveFileBlob(f.id,f.data);f.hasBlob=true;delete f.data;changed=true}}}if(Array.isArray(window.THEC_MEC_STUDY_LOG)){const byEv=new Map(window.THEC_MEC_STUDY_LOG.map(x=>[x.eventId,x]));if(Array.isArray(state.events)){for(const ev of state.events){const srcItem=byEv.get(ev.id);if(srcItem&&ev.studyNote&&ev.studyNote.includes('data:image/')){ev.studyNote=srcItem.html;changed=true}}}if(Array.isArray(state.notes)){const byNote=new Map();for(const item of window.THEC_MEC_STUDY_LOG){for(const nid of (item.noteIds||[item.primaryNid])){if(nid)byNote.set(nid,item)}}for(const n of state.notes){const srcItem=byNote.get(n.id);if(srcItem&&n.body&&n.body.includes('data:image/')&&n.body.includes('Buổi học ngày')){n.body=n.body.replace(/<img[^>]+src="data:image\/[^"]+"[^>]*>/g,'');changed=true}}}}state.perfOptVersion=1;return true}
async function init(){
  updateAvatar();
  try{
    db=await ensureDb();
    S=await new Promise((ok,no)=>{let r=db.transaction('workspace').objectStore('workspace').get('data');r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error)});
  }catch(err){console.warn('IndexedDB init fallback:',err)}
  if(!S)S=seed();
  if(!Array.isArray(S.subjects))S.subjects=[];
  if(!Array.isArray(S.topics))S.topics=[];
  if(!Array.isArray(S.notes))S.notes=[];
  if(!Array.isArray(S.events))S.events=[];
  if(!Array.isArray(S.sessions))S.sessions=[];
  if(!Array.isArray(S.files))S.files=[];
  if(!Array.isArray(S.reviews))S.reviews=[];
  if(!Array.isArray(S.quizzes))S.quizzes=[];
  if(!Array.isArray(S.removedLessonIds))S.removedLessonIds=[];
  if(!S.subjects.length)S.syllabusVersion=0;
  const installed=installSyllabi(S);
  const ensuredSyllabi=typeof ensureAllSyllabusLessons==='function'?ensureAllSyllabusLessons(S):false;
  const cleaned=enforceSyllabusOnly(S);
  const logApplied=applyStudyLogData(S);
  const eventsCleaned=cleanSeededEvents(S);
  const wordNotesMig=migrateWordPersonalNotesAndTopics(S);
  const prepped=prepareNoteBodies(S);
  let opted=false;
  try{opted=await optimizeLegacyWorkspace(S)}catch{}
  const sessMig=migrateLegacyNotesToSessionNotes(S);
  const sessTagMig=ensureSessionNoteTags(S);
  const cblRepaired=repairTaggedAndCblNotes(S);
  if(db&&(prepped||installed||ensuredSyllabi||cleaned||logApplied||eventsCleaned||wordNotesMig||opted||sessMig||sessTagMig||cblRepaired)){
    try{await persist()}catch(e){console.warn('persist fallback:',e)}
  }
  if(typeof loadLocalLessonReads==='function')loadLocalLessonReads();
  render();
  await initAuth();
  await Promise.all([
    (async()=>{
      await syncSharedFiles(true);connectSharedStream();
    })(),
    (async()=>{
      if(typeof syncSharedQuizzes==='function'){await syncSharedQuizzes(true);connectQuizStream()}
    })(),
    (async()=>{
      if(typeof syncQuestionsInitial==='function'){await syncQuestionsInitial();connectQuestionsStream()}
    })(),
    (async()=>{
      if(typeof syncSharedNotes==='function'){
        await syncSharedNotes(true);
        const remig=migrateWordPersonalNotesAndTopics(S);
        const reEnsured=typeof ensureAllSyllabusLessons==='function'?ensureAllSyllabusLessons(S):false;
        const reRepaired=repairTaggedAndCblNotes(S);
        if(remig||reEnsured||reRepaired){await persist();if(!dlg.open)render()}
        for(const mn of S.notes.filter(x=>x&&x._needsCloudSync)){
          delete mn._needsCloudSync;
          if(typeof pushNoteToCloud==='function')await pushNoteToCloud(mn,true);
        }
        connectNotesStream();
      }
    })()
  ]);
  if(typeof syncUserEvents==='function'){await Promise.all([syncUserEvents(true),syncUserStudyState(true)]);connectStudySyncStreams()}
  checkAppVersion()
}
let pending=Promise.resolve();async function persist(){try{await ensureDb()}catch{}if(!db)return;await offloadHeavyFileBlobs(S);let data=structuredClone(S),revision=S.rev++;data.rev=S.rev;pending=pending.catch(()=>{}).then(async()=>{for(let attempt=0;attempt<2;attempt++){const curDb=await ensureDb(attempt>0);try{await new Promise((ok,no)=>{let tx=curDb.transaction('workspace','readwrite'),st=tx.objectStore('workspace'),r=st.get('data');r.onsuccess=()=>{if(r.result&&r.result.rev!==revision){tx.abort();return}st.put(data,'data')};tx.oncomplete=ok;tx.onabort=tx.onerror=()=>no(tx.error||Error('Không lưu được thay đổi. Hãy tải lại trang để đọc bản đã lưu.'))});return}catch(err){if(attempt===0&&isIdbClosingErr(err)){db=null;continue}throw err}}});return pending}
function toast(t){let el=$('#toast');if(!el){el=document.createElement('div');el.id='toast';el.className='toast';document.body.append(el)}if(dlg?.open&&el.parentElement!==dlg)dlg.append(el);else if(!dlg?.open&&el.parentElement!==document.body)document.body.append(el);el.textContent=t;el.style.display='block';clearTimeout(toastTimer);toastTimer=setTimeout(()=>el.style.display='none',3500)}
async function saved(t='Đã lưu'){if(dlg.open)dlg.close();render();toast(t);return persist()}
function modal(title,html){dlg.classList.remove('fullscreen-dialog','ev-dlg-narrow','ev-dlg-wide','ev-dlg-full');dlg.style.width='';dlg.style.height='';dlg.innerHTML='<div class="spread"><h2>'+esc(title)+'</h2>'+btn('✕','close','','link')+'</div>'+html;if(!dlg.open)dlg.showModal();dlg.scrollTop=0}
function form(title,html,save,submitLabel='Lưu'){modal(title,'<form>'+html+'<p id="formError" class="form-error" hidden></p><div class="actions">'+btn('Hủy','close')+'<button class="primary">'+esc(submitLabel)+'</button></div></form>');dlg.querySelector('form').onsubmit=async e=>{e.preventDefault();let f=e.currentTarget,button=f.querySelector('button.primary'),errBox=f.querySelector('#formError');if(errBox){errBox.hidden=true;errBox.textContent=''}button.disabled=true;try{await save(Object.fromEntries(new FormData(f)),f)}catch(err){const msg=err?.message||'Có lỗi xảy ra, vui lòng thử lại.';if(errBox){errBox.textContent=msg;errBox.hidden=false}toast(msg)}finally{button.disabled=false}}}
function go(p){if(location.hash==='#'+p)render();else location.hash=p}window.onhashchange=()=>{dlg.close();render();scrollTo(0,0)};
function status(e){if(e.status==='Đã hoàn thành')return e.status;let now=Date.now();if(now>=new Date(e.date+'T'+e.start)&&now<new Date(e.date+'T'+e.end))return 'Đang diễn ra';return e.status}
const due=()=>S.notes.filter(n=>n.due&&n.due<=today()),upcoming=()=>S.events.filter(e=>e.status!=='Đã hoàn thành'&&new Date(e.date+'T'+e.end)>Date.now()).sort((a,b)=>(a.date+a.start).localeCompare(b.date+b.start)), minutes=(v)=>Math.round(v/60*10)/10, weekTime=()=>S.sessions.filter(s=>s.date>=monday(today())&&s.date<=today()).reduce((a,s)=>a+s.minutes,0);
function streak(){let dates=new Set(S.sessions.map(s=>s.date)),d=today(),n=0;if(!dates.has(d))d=plus(d,-1);while(dates.has(d)){n++;d=plus(d,-1)}return n}
function eventsOn(d){return [...S.events.filter(e=>e.date===d),...S.notes.filter(n=>n.due===d).map(n=>({id:'r:'+n.id,nid:n.id,name:n.name,sid:n.sid,type:'Ôn tập',date:d,start:'',end:''}))].filter(e=>(!subFilter||e.sid===subFilter)&&(!typeFilter||e.type===typeFilter)).sort((a,b)=>a.start.localeCompare(b.start))}
function eventRow(e,showDate=false){
  const dow=['CN','T2','T3','T4','T5','T6','T7'][local(e.date).getDay()];
  const dayTag=showDate?(e.date===today()?'Hôm nay':dow+' '+fmt(e.date).slice(0,5)):'';
  const timeStr=e.start?(e.end?e.start+'–'+e.end:e.start):'Trong ngày';
  return '<button class="agendaRow" data-a="'+(e.id.startsWith('r:')?'reviewOne':'event')+'" data-id="'+esc(e.id.replace(/^r:/,''))+'">'+dot(colors[types.indexOf(e.type)])+'<span><b>'+esc(e.name)+'</b><small>'+esc(sub(e.sid).name)+' · '+esc(e.type)+'</small></span><time>'+ (dayTag?'<small class="agenda-day">'+esc(dayTag)+'</small>':'')+esc(timeStr)+'</time></button>';
}
function weekStrip(){
  const start=monday(today());
  return '<div class="week">'+Array.from({length:7},(_,i)=>{
    let d=plus(start,i);
    const items=S.events.filter(e=>e.date===d);
    const kinds=[...new Set(items.map(e=>e.type))];
    const dots=kinds.slice(0,3).map(k=>dot(colors[types.indexOf(k)])).join('');
    return btn('<small>'+['T2','T3','T4','T5','T6','T7','CN'][i]+'</small>'+local(d).getDate()+(dots?'<em class="week-dots">'+dots+'</em>':''),'day',d,(d===today()?'today ':'')+(items.length?'has-ev':''));
  }).join('')+'</div>';
}
function clock(){let e=upcoming()[0],el=$('#count');if(!el||!e)return;if(el.dataset.id!==e.id){render();return}let s=Math.max(0,Math.floor((new Date(e.date+'T'+e.start)-Date.now())/1000));el.innerHTML=s?[Math.floor(s/86400),Math.floor(s/3600)%24,Math.floor(s/60)%60,s%60].map((v,i)=>'<b>'+pad(v)+'<small>'+['NGÀY','GIỜ','PHÚT','GIÂY'][i]+'</small></b>').join(''):'<span class="badge">Đang diễn ra</span>'}
const quick=(k,l,a)=>btn(ic(k)+l,a);
function subjectCoverUrl(sid){
  const s=String(sid||'');
  const v=encodeURIComponent(document.querySelector('meta[name="app-version"]')?.content||'2.2.31');
  const q=v?'?v='+v:'';
  const m=s.match(/^bsnt26-(ngoai|san|gp|sl|hs|dt)$/);
  if(m)return 'assets/covers/'+m[1]+'.svg'+q;
  const nm=normalize(sub(sid)?.name||'');
  if(/ngoai/.test(nm))return 'assets/covers/ngoai.svg'+q;
  if(/san|phu khoa/.test(nm))return 'assets/covers/san.svg'+q;
  if(/giai phau/.test(nm))return 'assets/covers/gp.svg'+q;
  if(/sinh ly/.test(nm))return 'assets/covers/sl.svg'+q;
  if(/hoa sinh/.test(nm))return 'assets/covers/hs.svg'+q;
  if(/di truyen/.test(nm))return 'assets/covers/dt.svg'+q;
  return '';
}
function home(){let e=upcoming()[0],week=upcoming().filter(e=>e.date<=plus(monday(today()),6)).slice(0,5);const eBg=e?(e.posterImage||subjectCoverUrl(e.sid)):'';return '<section class="hero"><div class="eyebrow">'+ic('cal')+' &nbsp;'+esc(fmt(today(),true))+'</div><h1>Chào mừng trở lại!</h1><p>Hôm nay bạn sẽ chinh phục kiến thức nào?</p><div class="meta"><span>'+ic('clock')+minutes(weekTime())+' giờ tuần này</span><span>'+ic('fire')+streak()+' ngày liên tiếp</span><span>'+ic('review')+due().length+' bài cần ôn</span></div><div class="actions">'+quick('plus','Thêm lịch học','newEvent')+quick('notes','Viết bài soạn','newNote')+quick('up','Tải tài liệu','upload')+quick('review','Bắt đầu ôn tập','toReview')+'</div></section>'+section('Kế hoạch học tập',btn('Xem lịch học','toCal','','link'))+'<div class="layout"><article class="card next">'+(e?'<div class="poster'+(eBg?' has-bg':'')+'"'+(eBg?' style="background:linear-gradient(180deg,rgba(16,35,92,.22),rgba(16,35,92,.72)),url(\''+esc(eBg)+'\') center/cover no-repeat"':'')+'><small>CỎ BA LÁ</small><strong>'+esc(sub(e.sid).name.toUpperCase())+'</strong></div><div class="info"><span class="eyebrow" style="color:#be4850">● &nbsp; Buổi học tiếp theo</span><h3>'+esc(e.name)+'</h3><small>'+esc(sub(e.sid).name)+' · '+esc(topic(e.tid))+'</small><p class="meta"><small>'+fmt(e.date)+' &nbsp;·&nbsp; '+e.start+'–'+e.end+' · '+((new Date(e.date+'T'+e.end)-new Date(e.date+'T'+e.start))/60000)+' phút</small></p><div class="next-links">'+btn(ic('notes')+' ✦ Tự soạn · AI','quickWriteNote',e.id,'link')+(note(e.nid)?btn(ic('book')+' Xem bài soạn','note',e.nid,'link'):'')+'</div><div id="count" class="clock" data-id="'+esc(e.id)+'"></div>'+btn('Chi tiết buổi học','event',e.id,'link')+'</div>':empty('Chưa có buổi học sắp tới.')+btn('Thêm lịch học','newEvent'))+'</article><article class="card"><div class="spread"><h3>Lịch tuần này</h3><small>'+fmt(monday(today())).slice(0,-5)+' – '+fmt(plus(monday(today()),6))+'</small></div>'+weekStrip()+(week.map(ev=>eventRow(ev,true)).join('')||empty('Tuần này chưa có buổi học sắp tới.'))+'</article></div>'+section('Thư viện gần đây',btn('Mở thư viện','toLib','','link'))+'<div class="shelf compact">'+allDocs().sort((a,b)=>b.updated.localeCompare(a.updated)).slice(0,4).map(docCard).join('')+'</div>'}
function monthCard(y,m){let first=new Date(y,m,1,12),count=new Date(y,m+1,0).getDate();return '<article class="card"><h3>Tháng '+(first.getMonth()+1)+' <small>'+first.getFullYear()+'</small></h3><div class="days">'+['T2','T3','T4','T5','T6','T7','CN'].map(x=>'<b>'+x+'</b>').join('')+'<span></span>'.repeat((first.getDay()+6)%7)+Array.from({length:count},(_,i)=>{let d=dateKey(new Date(y,m,i+1,12)),items=eventsOn(d),kinds=[...new Set(items.map(e=>e.type))];return btn((i+1)+'<em>'+kinds.slice(0,5).map(k=>dot(colors[types.indexOf(k)])).join('')+'</em>','day',d,'day '+(d===today()?'today ':'')+(kinds.includes('Kiểm tra')?'exam ':'')+(kinds.includes('Ôn tập')?'review':''))}).join('')+'</div></article>'}
const filterSelect=(id,arr,val)=>'<select aria-label="'+esc(arr[0][1])+'" data-filter="'+id+'">'+opts(arr,val)+'</select>';
function calendar(){let start=year+'-09-01',offset=semester==='2'?6:0,months=semester?6:12,from=dateKey(new Date(year,8+offset,1,12)),end=dateKey(new Date(year,8+offset+months,0,12)),range=(view==='Tuần'?monday(focus):focus),milestones=S.events.filter(e=>e.date>=from&&e.date<=end&&(['Kiểm tra','Deadline','Ôn tập'].includes(e.type)||e.milestone)&&(!subFilter||e.sid===subFilter)&&(!typeFilter||e.type===typeFilter)).sort((a,b)=>a.date.localeCompare(b.date));return head('Lịch học của tôi','Toàn bộ kế hoạch học tập trong một không gian.',btn('+ Thêm hoạt động','newEvent',focus,'primary'))+'<div class="card"><div class="filters">'+filterSelect('subject',[['','Tất cả môn học'],...pairs(S.subjects)],subFilter)+filterSelect('type',[['','Tất cả hoạt động'],...types.map(t=>[t,t])],typeFilter)+filterSelect('semester',[['','Cả hai học kỳ'],['1','Học kỳ 1'],['2','Học kỳ 2']],semester)+filterSelect('year',Array.from(new Set([year,...Array.from({length:11},(_,i)=>fy(today())-5+i)])).sort().map(y=>[y,y+' – '+(y+1)]),year)+'</div><div class="spread row"><div class="chiprow">'+['Ngày','Tuần','Tháng','Năm học'].map(v=>btn(v,'view',v,'chip '+(v===view?'on':''))).join('')+'</div><div class="row">'+btn('‹','prev')+btn('Hôm nay','today')+btn('›','next')+'</div></div></div><div class="filters">'+types.map((t,i)=>'<span class="chip">'+dot(colors[i])+t+'</span>').join('')+'</div>'+(view==='Năm học'?'<div class="months">'+Array.from({length:months},(_,i)=>monthCard(year,8+i+offset)).join('')+'</div>':view==='Tháng'?monthCard(local(focus).getFullYear(),local(focus).getMonth()):Array.from({length:view==='Tuần'?7:1},(_,i)=>{let d=plus(range,i);return section(fmt(d,true),btn('+ Thêm','newEvent',d,'link'))+'<div class="card">'+(eventsOn(d).map(eventRow).join('')||empty('Chưa có hoạt động.'))+'</div>'}).join(''))+section('Mốc học tập')+'<div class="timeline">'+(milestones.map(e=>btn('<small>'+fmt(e.date)+' · '+esc(e.milestone||e.type)+'</small>'+esc(e.name),'event',e.id)).join('')||empty('Chưa có mốc trong thời gian này.'))+'</div>'}
function selectDay(d){modal(fmt(d,true),(eventsOn(d).map(eventRow).join('')||empty('Chưa có hoạt động phù hợp.'))+btn('+ Thêm hoạt động','newEvent',d,'primary'))}
function subjectFields(sid,tid){return '<div class="two">'+select('Môn học','sid',pairs(S.subjects),sid)+select('Chủ đề','tid',pairs(S.topics.filter(t=>t.sid===sid)),tid)+'</div>'}
function updateTopics(f){f.tid.innerHTML=opts(pairs(S.topics.filter(t=>t.sid===f.sid.value)),null);if(f.nid)f.nid.innerHTML=opts([['','Chưa liên kết'],...pairs(S.notes.filter(n=>n.sid===f.sid.value))],'')}
const needSub=()=>{if(S.subjects.length)return true;subjectForm();toast('Hãy tạo môn học đầu tiên.');return false};
function eventNoteIds(e){
  if(!e)return [];
  const set=new Set();
  if(Array.isArray(e.nids))e.nids.forEach(id=>{if(id)set.add(id)});
  if(e.nid)set.add(e.nid);
  return [...set];
}
function eventTopicIds(e){
  if(!e)return [];
  const set=new Set();
  if(Array.isArray(e.tids))e.tids.forEach(id=>{if(id)set.add(id)});
  if(e.tid)set.add(e.tid);
  return [...set];
}
function hasEventStudyContent(html){
  if(!html)return false;
  if(/<img\b/i.test(html))return true;
  return String(html).replace(/<[^>]+>/g,' ').replace(/&nbsp;/gi,' ').trim().length>0;
}
function eventAiHtml(e){
  let html='';
  if(e.summaryRows?.length)html+='<h3>Bảng tóm tắt AI</h3><table><tr><th>Chủ đề</th><th>Trọng tâm</th><th>Cần ôn</th></tr>'+e.summaryRows.map(r=>'<tr><td><b>'+esc(r.topic||'')+'</b></td><td>'+esc(r.keyPoints||'')+'</td><td>'+esc(r.action||'')+'</td></tr>').join('')+'</table>';
  if(String(e.transcript||'').trim())html+='<h3>Script buổi học</h3><p>'+esc(e.transcript).replace(/\n/g,'<br>')+'</p>';
  return clean(html);
}
function eventBlockHash(b){
  const {id,...content}=b;
  const str=JSON.stringify(content);
  let hash=2166136261;
  for(let i=0;i<str.length;i++)hash=Math.imul(hash^str.charCodeAt(i),16777619);
  return (hash>>>0).toString(36);
}
function eventSourceBlocks(html){
  if(!hasEventStudyContent(html))return [];
  // The block editor drops inline images when rendering text. Keep them as image blocks.
  return htmlToBlocks(html).flatMap(b=>{
    const images=[];
    const extract=value=>{
      const tpl=document.createElement('template');
      tpl.innerHTML=value||'';
      tpl.content.querySelectorAll('img').forEach(img=>{
        if(img.getAttribute('src'))images.push(nbDefaultBlock('image',{src:img.getAttribute('src'),caption:img.getAttribute('alt')||''}));
        img.remove();
      });
      return tpl.innerHTML;
    };
    if(b.html)b.html=extract(b.html);
    if(Array.isArray(b.rows))b.rows=b.rows.map(row=>row.map(extract));
    return [b,...images];
  });
}
function updateEventSource(blocks,prefix,html){
  const next=eventSourceBlocks(html).map((b,i)=>({...b,id:prefix+i+':'+eventBlockHash(b)}));
  const ids=new Set(next.map(b=>b.id));
  const first=blocks.findIndex(b=>String(b.id).startsWith(prefix));
  const result=blocks.filter(b=>!String(b.id).startsWith(prefix)||String(b.id).split(':').pop()!==eventBlockHash(b));
  // Keep library edits, even if they were made inside a source block.
  for(const b of result)if(ids.has(b.id))b.id=nbUid();
  const at=first<0?result.length:Math.min(first,result.length);
  result.splice(at,0,...next);
  return result;
}
function saveEventStudyToLibrary(e,rawHtml=e?.studyNote||''){
  if(!e)return null;
  e.studyNote=clean(rawHtml||'');
  const ai=eventAiHtml(e);
  const manual=ai&&e.studyNote.endsWith(ai)?e.studyNote.slice(0,-ai.length):e.studyNote;
  if(!hasEventStudyContent(manual)&&!hasEventStudyContent(ai))return null;
  const linkedIds=eventNoteIds(e).filter(nid=>Boolean(note(nid)));
  const primary=note(linkedIds[0]);
  const snId='snote::event::'+e.id;
  const referenced=note(e.savedLibraryNoteId);
  const existing=(isSessionNote(referenced)?referenced:null)||note(snId);
  const header='<h3>📝 '+esc(e.name||'Buổi học')+' ('+fmt(e.date)+')</h3>';
  const source=clean(header+manual);
  const prefix='cbl-session:'+e.id+':';
  const oldBody=String(existing?.body||'');
  let blocks=existing?.blocks?.length?existing.blocks.filter(b=>b&&b.type!=='meta'):eventSourceBlocks(oldBody);
  const managed=blocks.some(b=>String(b.id).startsWith(prefix+'manual:'));
  const legacySource=clean(header+e.studyNote);
  const legacyExact=!managed&&existing&&[source,legacySource].includes(clean(oldBody))&&(!existing.blocks?.length||blocksToHtml(blocks)===blocksToHtml(eventSourceBlocks(oldBody)));
  if(legacyExact)blocks=[];
  // Existing legacy notes can contain other sessions. Do not replace their text.
  if(!managed&&!legacyExact&&existing&&oldBody.includes(source)){
    e.libraryManualSource=eventBlockHash({html:source});
  }
  const manualHash=eventBlockHash({html:source});
  if(!existing||legacyExact||e.libraryManualSource!==manualHash){
    blocks=updateEventSource(blocks,prefix+'manual:',source);
    e.libraryManualSource=manualHash;
  }
  blocks=updateEventSource(blocks,prefix+'ai:',ai);
  const savedNote=existing||{id:snId,created:today(),due:'',step:0,mastery:0};
  Object.assign(savedNote,{
    name:existing?.name||((e.name||'Buổi học')+' · Bài soạn tại buổi học ('+fmt(e.date)+')'),
    sid:e.sid||primary?.sid||existing?.sid||'',
    tid:e.tid||primary?.tid||existing?.tid||'',
    nids:existing&&existing.id!==snId?[...new Set([...(existing.nids||[]),...linkedIds])]:linkedIds,
    tags:hasTagInList(existing?.tags||'','Bài soạn tại buổi học')?existing.tags:[existing?.tags,'Bài soạn tại buổi học'].filter(Boolean).join(', '),
    body:blocksToHtml(blocks),blocks,updated:today(),updatedAtMs:Date.now(),learned:true
  });
  delete savedNote._bodySearchLen;
  if(!existing)S.notes.push(savedNote);
  e.savedLibraryNoteId=savedNote.id;
  return savedNote;
}
async function syncEventStudy(e,rawHtml=e.studyNote||''){
  const sn=saveEventStudyToLibrary(e,rawHtml);
  await persist();
  const noteSynced=sn&&typeof pushNoteToCloud==='function'?await pushNoteToCloud(sn,true):false;
  const eventSynced=typeof pushUserEvent==='function'?await pushUserEvent(e):false;
  await persist();
  return {sn,synced:noteSynced&&eventSynced};
}
function to12h(hhmm){
  const m=String(hhmm||'19:00').match(/^(\d{1,2}):(\d{2})$/);
  let h=m?Number(m[1]):19,min=m?Number(m[2]):0;
  h=Math.max(0,Math.min(23,h));min=Math.max(0,Math.min(59,min));
  const ap=h>=12?'PM':'AM';
  const h12=h%12||12;
  return {h12,min,ap};
}
function to24h(h12,min,ap){
  let h=Number(h12)%12;
  if(ap==='PM')h+=12;
  return pad(h)+':'+pad(Math.max(0,Math.min(59,Number(min)||0)));
}
function fmt12hLabel(hhmm){
  const {h12,min,ap}=to12h(hhmm);
  return h12+':'+pad(min)+' '+ap;
}
function timeWheelField(label,name,val){
  const v=/^\d{2}:\d{2}$/.test(String(val||''))?val:'19:00';
  return '<button type="button" class="tw-card" data-tw-trigger="'+esc(name)+'">'+
    '<small>'+esc(label)+'</small>'+
    '<strong data-tw-display="'+esc(name)+'">'+esc(fmt12hLabel(v))+'</strong>'+
    '<input type="hidden" name="'+esc(name)+'" value="'+esc(v)+'" required>'+
  '</button>';
}
function mountTimeWheelPickers(formEl){
  const wrap=formEl?.querySelector('.tw-wrap');
  if(!wrap)return;
  const pop=wrap.querySelector('.tw-pop');
  if(!pop)return;
  const ITEM_H=34;
  let activeName='';
  let closeTimer=null;
  const hrs=Array.from({length:12},(_,i)=>i+1);
  const mins=Array.from({length:60},(_,i)=>i);
  const aps=['AM','PM'];
  const buildCol=(key,items,fmtFn)=>'<div class="tw-col" data-tw-col="'+key+'">'+
    items.map(v=>'<div class="tw-item" data-tw-val="'+esc(String(v))+'">'+esc(fmtFn(v))+'</div>').join('')+
  '</div>';
  pop.innerHTML='<div class="tw-band" aria-hidden="true"></div>'+
    '<div class="tw-cols">'+
      buildCol('h',hrs,v=>String(v))+
      buildCol('m',mins,v=>pad(v))+
      buildCol('ap',aps,v=>v)+
    '</div>'+
    '<div class="tw-foot"><button type="button" class="tw-done">Xong</button></div>';
  const getCol=k=>pop.querySelector('[data-tw-col="'+k+'"]');
  const syncVisual=(col,idx)=>{
    const items=col.querySelectorAll('.tw-item');
    items.forEach((el,i)=>el.classList.toggle('active',i===idx));
  };
  const readActive=()=>{
    const hCol=getCol('h'),mCol=getCol('m'),apCol=getCol('ap');
    const hi=Math.max(0,Math.min(11,Math.round(hCol.scrollTop/ITEM_H)));
    const mi=Math.max(0,Math.min(59,Math.round(mCol.scrollTop/ITEM_H)));
    const ai=Math.max(0,Math.min(1,Math.round(apCol.scrollTop/ITEM_H)));
    return {hi,mi,ai,h12:hrs[hi],min:mins[mi],ap:aps[ai]};
  };
  const commit=()=>{
    if(!activeName)return;
    const {hi,mi,ai,h12,min,ap}=readActive();
    syncVisual(getCol('h'),hi);
    syncVisual(getCol('m'),mi);
    syncVisual(getCol('ap'),ai);
    const val=to24h(h12,min,ap);
    const inp=formEl.querySelector('input[name="'+activeName+'"]');
    const disp=wrap.querySelector('[data-tw-display="'+activeName+'"]');
    if(inp)inp.value=val;
    if(disp)disp.textContent=fmt12hLabel(val);
  };
  const openFor=name=>{
    activeName=name;
    wrap.querySelectorAll('.tw-card').forEach(c=>c.classList.toggle('on',c.dataset.twTrigger===name));
    pop.classList.toggle('align-right',name==='end');
    pop.hidden=false;
    const inp=formEl.querySelector('input[name="'+name+'"]');
    const {h12,min,ap}=to12h(inp?.value||'19:00');
    const hIdx=hrs.indexOf(h12),mIdx=min,apIdx=aps.indexOf(ap);
    requestAnimationFrame(()=>{
      getCol('h').scrollTop=hIdx*ITEM_H;
      getCol('m').scrollTop=mIdx*ITEM_H;
      getCol('ap').scrollTop=apIdx*ITEM_H;
      syncVisual(getCol('h'),hIdx);
      syncVisual(getCol('m'),mIdx);
      syncVisual(getCol('ap'),apIdx);
    });
  };
  const closePop=()=>{
    pop.hidden=true;
    activeName='';
    wrap.querySelectorAll('.tw-card').forEach(c=>c.classList.remove('on'));
  };
  wrap.querySelectorAll('.tw-card').forEach(card=>{
    card.onclick=ev=>{
      ev.preventDefault();
      const name=card.dataset.twTrigger;
      if(!pop.hidden&&activeName===name)closePop();
      else openFor(name);
    };
  });
  pop.querySelector('.tw-done').onclick=ev=>{ev.preventDefault();commit();closePop()};
  ['h','m','ap'].forEach(k=>{
    const col=getCol(k);
    col.addEventListener('scroll',()=>{
      clearTimeout(col._twT);
      commit();
      col._twT=setTimeout(()=>{
        const idx=Math.round(col.scrollTop/ITEM_H);
        col.scrollTo({top:idx*ITEM_H,behavior:'smooth'});
      },90);
    },{passive:true});
    col.addEventListener('click',ev=>{
      const it=ev.target.closest('.tw-item');if(!it)return;
      const idx=[...col.querySelectorAll('.tw-item')].indexOf(it);
      if(idx>=0){
        col.scrollTo({top:idx*ITEM_H,behavior:'smooth'});
        setTimeout(commit,120);
      }
    });
  });
  const onOutside=ev=>{
    if(pop.hidden)return;
    if(!wrap.contains(ev.target))closePop();
  };
  const onKey=ev=>{
    if(ev.key==='Escape'&&!pop.hidden){ev.stopPropagation();closePop()}
  };
  clearTimeout(closeTimer);
  document.addEventListener('mousedown',onOutside);
  document.addEventListener('keydown',onKey);
  dlg.addEventListener('close',()=>{
    document.removeEventListener('mousedown',onOutside);
    document.removeEventListener('keydown',onKey);
  },{once:true});
}
function eventForm(e={},d=focus,preset={}){if(!needSub())return;let sid=e.sid||preset.sid||S.subjects[0].id;const initNids=eventNoteIds(e.id?e:preset);const initTids=eventTopicIds(e.id?e:preset);const hasMultiPicker=typeof setupQuizMultiNotePicker==='function';form(e.id?'Chỉnh sửa buổi học':'Thêm lịch học',field('Tên buổi học','name',e.name||preset.name,'text',true)+subjectFields(sid,e.tid||preset.tid)+field('Ngày học','date',e.date||d,'date',true)+'<div class="tw-wrap"><div class="tw-pop" hidden></div><div class="tw-cards">'+timeWheelField('Bắt đầu','start',e.start||'19:00')+timeWheelField('Kết thúc','end',e.end||'21:00')+'</div></div>'+'<div class="two">'+select('Loại hoạt động','type',types.map(t=>[t,t]),e.type)+select('Mức độ ưu tiên','priority',['Bình thường','Cao','Thấp'].map(t=>[t,t]),e.priority)+'</div>'+(hasMultiPicker?'<label>Liên kết nhiều bài học trong Thư viện (giống phần Ôn tập)<div id="eventLinksHost"></div></label>':select('Bài soạn liên kết','nid',[['','Chưa liên kết'],...pairs(S.notes.filter(n=>n.sid===sid))],e.nid||preset.id))+select('Mốc học tập','milestone',[['','Không đánh dấu'],['Hoàn thành môn học','Hoàn thành môn học'],['Bắt đầu học kỳ','Bắt đầu học kỳ']],e.milestone)+field('Ghi chú','memo',e.memo)+'<label>Ảnh nền thẻ buổi học (tùy chọn)<input type="file" name="posterFile" accept="image/png,image/jpeg,image/webp"></label>'+(e.posterImage?'<img class="poster-preview" src="'+esc(e.posterImage)+'" alt="Ảnh nền hiện tại"><label style="display:flex;align-items:center;gap:8px;font-weight:500"><input style="width:auto" type="checkbox" name="removePoster" value="1"> Xóa ảnh nền hiện tại</label>':'')+(!e.id?select('Lặp lại','repeat',[[0,'Một lần'],[1,'Hằng ngày'],[7,'Hằng tuần']],0)+field('Số lần (gồm buổi đầu)','count',4,'number'):'')+'<label>Lịch trình · mỗi dòng gồm giờ và nội dung<textarea name="agenda" placeholder="19:00 Đọc tổng quan">'+esc((e.agenda||[]).map(a=>a.join(' ')).join('\n'))+'</textarea></label>',async (v,f)=>{if(v.end<=v.start)throw Error('Giờ kết thúc phải sau giờ bắt đầu.');let count=Number(v.repeat)?Number(v.count):1;if(!Number.isInteger(count)||count<1||count>365)throw Error('Chọn từ 1 đến 365 lần.');let agenda=v.agenda.split('\n').filter(x=>x.trim()).map(x=>{let m=x.trim().match(/^(\d\d:\d\d(?:[–-]\d\d:\d\d)?)\s+(.+)$/);if(!m)throw Error('Mỗi mục lịch trình cần có giờ và nội dung.');return m.slice(1)});let posterImage=v.removePoster?'':(e.posterImage||'');const pf=f.elements.posterFile?.files?.[0];if(pf)posterImage=await compressImage(pf,900);let {repeat,count:unused,posterFile:unused2,removePoster:unused3,...data}=v;const nids=pickerApi?pickerApi.getSelected():(v.nid?[v.nid]:[]);const tids=pickerApi?pickerApi.getSelectedTopics():(v.tid?[v.tid]:[]);const firstNote=nids[0]?note(nids[0]):null;data.nids=nids;data.nid=nids[0]||'';data.tids=tids;data.tid=v.tid||tids[0]||firstNote?.tid||'';const changedEvs=[];if(e.id){Object.assign(e,data,{agenda,posterImage});changedEvs.push(e)}else for(let i=0;i<count;i++){const ne={...data,id:uid(),date:plus(v.date,i*Number(repeat||0)),agenda,posterImage,status:'Chưa bắt đầu'};S.events.push(ne);changedEvs.push(ne)}if(typeof pushUserEvent==='function')changedEvs.forEach(ev=>pushUserEvent(ev).catch(()=>{}));await saved('Đã lưu thông tin buổi học')});const fEl=dlg.querySelector('form');mountTimeWheelPickers(fEl);let pickerApi=null;if(hasMultiPicker){const host=fEl?.querySelector('#eventLinksHost');if(host){pickerApi=setupQuizMultiNotePicker(host,sid,initNids,initTids);if(fEl.elements.sid){const origChange=fEl.elements.sid.onchange;fEl.elements.sid.onchange=()=>{if(typeof origChange==='function')origChange();pickerApi.setSid(fEl.elements.sid.value)}}}}}

function getGeminiKey(){try{return (localStorage.getItem('co_ba_la_gemini_key')||'').trim()}catch{return ''}}
function geminiConfigForm(){
  form('Cấu hình Gemini AI (Tóm tắt ghi âm)',
    '<p>Nhập <b>Gemini API Key</b> (lấy miễn phí tại Google AI Studio). Key chỉ lưu riêng trên trình duyệt của bạn, không gửi lên GitHub.</p>'+
    field('Gemini API Key','apiKey',getGeminiKey(),'password',false),
    async v=>{
      try{localStorage.setItem('co_ba_la_gemini_key',(v.apiKey||'').trim())}catch{}
      dlg.close();render();toast(v.apiKey?.trim()?'Đã lưu Gemini API Key!':'Đã xóa Gemini API Key.');
    });
}
let recState={active:false,eventId:'',recorder:null,stream:null,chunks:[],recognition:null,timer:null,seconds:0,liveText:''};
function fmtSec(s){return pad(Math.floor(s/60))+':'+pad(s%60)}
function stopRecCleanup(){
  clearInterval(recState.timer);recState.timer=null;
  if(recState.recognition){try{recState.recognition.stop()}catch{}recState.recognition=null}
  if(recState.stream){recState.stream.getTracks().forEach(t=>t.stop());recState.stream=null}
  recState.active=false;
}
let _autoAudioCleanRunning=false;
async function cleanupSummarizedAudioAt22(){
  if(_autoAudioCleanRunning||!Array.isArray(S?.events))return 0;
  const now=new Date();
  const isPast22=now.getHours()>=22;
  const todayStr=today();
  let cleaned=0;
  _autoAudioCleanRunning=true;
  try{
    for(const e of S.events){
      if(!e)continue;
      const hasAudio=Boolean(e.audioData)||(Array.isArray(e.audioSegments)&&e.audioSegments.length>0);
      if(!hasAudio)continue;
      if(!(isPast22||(e.date&&e.date<todayStr)))continue;
      if(recState.active&&recState.eventId===e.id)continue;
      const hasSummary=Array.isArray(e.summaryRows)&&e.summaryRows.length>0;
      if(!hasSummary){
        const ok=await aiSummarizeEvent(e.id,true);
        if(!ok)continue;
      }
      if(Array.isArray(e.summaryRows)&&e.summaryRows.length>0&&String(e.transcript||'').trim()&&!e.transcript.startsWith('Đã lưu file ghi âm.')){
        delete e.audioData;
        delete e.audioMime;
        delete e.audioSegments;
        e.audioCleanedAt=now.toISOString();
        cleaned++;
        if(typeof pushUserEvent==='function')pushUserEvent(e).catch(()=>{});
      }
    }
    if(cleaned>0){
      try{await persist()}catch{}
      toast('Đã tự động tóm tắt và xóa '+cleaned+' file ghi âm sau 22:00.');
      if(!dlg.open&&(page==='cal'||page==='home'))render();
    }
  }finally{
    _autoAudioCleanRunning=false;
  }
  return cleaned;
}
if(typeof window!=='undefined'&&!window._cblAudioCleanBound){
  window._cblAudioCleanBound=true;
  setTimeout(()=>cleanupSummarizedAudioAt22(),1500);
  setInterval(()=>cleanupSummarizedAudioAt22(),5*60*1000);
  document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')cleanupSummarizedAudioAt22()});
}
async function toggleEventRec(id){
  const e=eventBy(id);if(!e)return;
  if(recState.active){
    if(recState.eventId&&recState.eventId!==id){
      toast('Đang ghi âm ở một buổi học khác. Hãy dừng buổi đó trước khi ghi tiếp.');
      return;
    }
    if(recState.recorder&&recState.recorder.state!=='inactive')recState.recorder.stop();
    else stopRecCleanup();
    return;
  }
  if(!navigator.mediaDevices?.getUserMedia)throw new Error('Trình duyệt không hỗ trợ ghi âm microphone.');
  const stream=await navigator.mediaDevices.getUserMedia({audio:true});
  const priorSec=Array.isArray(e.audioSegments)?e.audioSegments.reduce((s,x)=>s+Number(x.seconds||0),0):0;
  recState={active:true,eventId:id,recorder:null,stream,chunks:[],recognition:null,timer:null,seconds:0,priorSeconds:priorSec,liveText:''};
  const mime=['audio/webm;codecs=opus','audio/webm','audio/mp4'].find(m=>window.MediaRecorder?.isTypeSupported?.(m))||'';
  const recorder=mime?new MediaRecorder(stream,{mimeType:mime}):new MediaRecorder(stream);
  recState.recorder=recorder;
  recorder.ondataavailable=ev=>{if(ev.data&&ev.data.size>0)recState.chunks.push(ev.data)};
  recorder.onstop=async()=>{
    const blob=new Blob(recState.chunks,{type:recorder.mimeType||'audio/webm'});
    const live=recState.liveText.trim();
    const segSec=recState.seconds;
    stopRecCleanup();
    try{
      const dataUrl=await readFile(blob);
      const mimeType=blob.type||'audio/webm';
      if(!Array.isArray(e.audioSegments)){
        e.audioSegments=e.audioData?[{data:e.audioData,mime:e.audioMime||'audio/webm',seconds:0}]:[];
      }
      e.audioSegments.push({data:dataUrl,mime:mimeType,seconds:segSec});
      e.audioData=dataUrl;
      e.audioMime=mimeType;
      if(live)e.transcript=e.transcript?(e.transcript.trim()+'\n'+live):live;
      if(live)await syncEventStudy(e);else await persist();
      toast('Đã lưu tạm đoạn ghi âm '+e.audioSegments.length+' ('+fmtSec(segSec)+') — sẽ tự xóa sau 22:00 khi đã tóm tắt.');
    }catch(err){toast('Không lưu được ghi âm: '+err.message)}
    if(dlg.open&&eventBy(id))eventDetail(id);
  };
  const SR=window.SpeechRecognition||window.webkitSpeechRecognition;
  if(SR){
    try{
      const sr=new SR();
      sr.lang='vi-VN';sr.continuous=true;sr.interimResults=true;
      sr.onresult=ev=>{
        let finalTxt='';
        for(let i=0;i<ev.results.length;i++){
          finalTxt+=ev.results[i][0].transcript+(ev.results[i].isFinal?'\n':' ');
        }
        recState.liveText=finalTxt.trim();
        const box=$('#recLiveScript');
        if(box)box.textContent=recState.liveText;
      };
      sr.onerror=()=>{};
      sr.start();
      recState.recognition=sr;
    }catch{}
  }
  recorder.start(1000);
  recState.timer=setInterval(()=>{
    recState.seconds++;
    const tEl=$('#recClock');
    if(tEl)tEl.textContent=fmtSec(recState.seconds);
  },1000);
  eventDetail(id);
}
function buildLocalSummaryRows(text){
  const lines=String(text||'').split(/[\n.!?]+/).map(x=>x.trim()).filter(x=>x.length>8);
  if(!lines.length)return [{topic:'Nội dung chung',keyPoints:'Chưa đủ lời thoại để tóm tắt tự động.',action:'Ghi chú thêm hoặc cấu hình Gemini API Key'}];
  return lines.slice(0,6).map((line,i)=>({
    topic:'Ý chính '+(i+1),
    keyPoints:line,
    action:'Đối chiếu lại với bài giảng / đề cương'
  }));
}
async function aiSummarizeEvent(id,silent=false){
  const e=eventBy(id);if(!e)return false;
  const key=getGeminiKey();
  if(!silent&&$('#eventStudyEditor'))e.studyNote=clean($('#eventStudyEditor').innerHTML);
  const btnEl=!silent?$('#aiSummarizeBtn'):null;
  if(btnEl){btnEl.disabled=true;btnEl.textContent='Đang phân tích bằng AI…'}
  try{
    if(key&&e.audioData){
      const comma=e.audioData.indexOf(',');
      const b64=e.audioData.slice(comma+1);
      const mime=(e.audioMime||e.audioData.slice(5,e.audioData.indexOf(';'))||'audio/webm').split(';')[0];
      const prompt='Bạn là trợ lý y khoa. Hãy nghe đoạn ghi âm buổi học/buổi họp về chủ đề "'+e.name+'" và trả về DUY NHẤT một JSON hợp lệ (không bọc markdown) có cấu trúc: {"transcript":"toàn bộ lời thoại tiếng Việt rõ ràng theo từng đoạn","summaryRows":[{"topic":"Chủ đề/Mục","keyPoints":"Nội dung trọng tâm","action":"Việc cần làm/Cần ôn"}]}.';
      const res=await fetch('https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent?key='+encodeURIComponent(key),{
        method:'POST',
        headers:{'Content-Type':'application/json'},
        body:JSON.stringify({
          contents:[{parts:[{text:prompt},{inline_data:{mime_type:mime,data:b64}}]}],
          generationConfig:{responseMimeType:'application/json'}
        })
      });
      const data=await res.json();
      if(!res.ok)throw new Error(data?.error?.message||'Lỗi gọi Gemini API');
      const rawText=data?.candidates?.[0]?.content?.parts?.[0]?.text||'{}';
      const parsed=JSON.parse(rawText);
      if(parsed.transcript)e.transcript=parsed.transcript;
      if(Array.isArray(parsed.summaryRows)&&parsed.summaryRows.length)e.summaryRows=parsed.summaryRows;
      const {synced}=await syncEventStudy(e);
      if(!silent){toast(synced?'AI đã tạo Script, tóm tắt & đồng bộ Thư viện!':'AI đã tạo Script và tóm tắt, lưu trên thiết bị.');eventDetail(id);}
      return Array.isArray(e.summaryRows)&&e.summaryRows.length>0;
    }
    const baseText=(!silent?$('#eventTranscriptInput')?.value?.trim():'')||e.transcript||String(e.studyNote||'').replace(/<[^>]+>/g,' ').replace(/\s+/g,' ').trim();
    if(!baseText)throw new Error(e.audioData?'Cần Gemini API Key để gỡ băng ghi âm.':'Hãy ghi âm buổi học hoặc nhập nội dung trước.');
    if(key&&baseText){
      const prompt='Hãy chuẩn hóa đoạn ghi chép/script buổi học "' + e.name + '" dưới đây thành JSON hợp lệ: {"transcript":"bản script sạch, rõ ý","summaryRows":[{"topic":"Chủ đề","keyPoints":"Ý chính","action":"Cần ôn tập"}]}. Nội dung: ' + baseText;
      const res=await fetch('https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent?key='+encodeURIComponent(key),{
        method:'POST',
        headers:{'Content-Type':'application/json'},
        body:JSON.stringify({contents:[{parts:[{text:prompt}]}],generationConfig:{responseMimeType:'application/json'}})
      });
      const data=await res.json();
      if(!res.ok)throw new Error(data?.error?.message||'Lỗi gọi Gemini API');
      const parsed=JSON.parse(data?.candidates?.[0]?.content?.parts?.[0]?.text||'{}');
      if(parsed.transcript)e.transcript=parsed.transcript;
      if(Array.isArray(parsed.summaryRows))e.summaryRows=parsed.summaryRows;
    }else{
      if(!e.transcript)e.transcript=baseText;
      e.summaryRows=buildLocalSummaryRows(e.transcript);
    }
    const {synced}=await syncEventStudy(e);
    if(!silent){
      toast(key?'AI đã tạo Script và Bảng tóm tắt!':'Đã tạo bảng tóm tắt nhanh (thêm Gemini API Key để AI tự nghe ghi âm).');
      if(!synced)toast('Đã lưu trên thiết bị; chưa đồng bộ nhóm.');
      eventDetail(id);
    }
    return Array.isArray(e.summaryRows)&&e.summaryRows.length>0;
  }catch(err){
    if(!silent){
      toast('Lỗi tạo tóm tắt: '+(err.message||'thử lại sau'));
      if(btnEl){btnEl.disabled=false;btnEl.textContent='✨ AI tạo Script & Bảng tóm tắt'}
    }
    return false;
  }
}

function studyNoteToHtml(raw){
  let s=String(raw||'');
  if(!s.trim())return '';
  if(/&lt;(?:\/)?(?:p|div|h[1-6]|ul|ol|li|table|img|br|b|strong|i|em|mark|span)\b/i.test(s)){
    const d=document.createElement('textarea');
    d.innerHTML=s;
    const unesc=d.value;
    if(/<(p|div|h[1-6]|ul|ol|li|table|img|br|b|strong|i|em|mark|span)\b/i.test(unesc))s=unesc;
  }
  if(/<(p|div|h[1-6]|ul|ol|li|table|img|br|b|strong|i|em|mark|span)\b/i.test(s))return clean(s);
  return '<p>'+esc(s).replace(/\n/g,'<br>')+'</p>';
}
async function insertEditorImages(editorEl,files){
  if(!editorEl||!files?.length)return;
  let added=0;
  for(const f of files){
    if(!f||!f.type?.startsWith('image/'))continue;
    const dataUrl=await compressImage(f,900);
    editorEl.focus();
    const ok=document.execCommand('insertHTML',false,'<p><img src="'+dataUrl+'"></p><p><br></p>');
    if(!ok){
      const p=document.createElement('p');
      const im=document.createElement('img');
      im.src=dataUrl;
      p.append(im);
      editorEl.append(p);
    }
    added++;
  }
  if(added)toast('Đã chèn '+added+' hình ảnh vào bài soạn');
}
function extractClipboardImages(ev){
  const cd=ev?.clipboardData;
  if(!cd)return [];
  const out=[];
  const seen=new Set();
  const pushFile=f=>{
    if(!f)return;
    const key=(f.name||'')+':'+(f.size||0)+':'+(f.type||'');
    if(seen.has(key))return;
    seen.add(key);
    out.push(f);
  };
  for(const it of [...(cd.items||[])]){
    if(it.kind==='file'&&it.type&&it.type.startsWith('image/'))pushFile(it.getAsFile());
  }
  for(const f of [...(cd.files||[])]){
    if((f.type&&f.type.startsWith('image/'))||/\.(png|jpe?g|gif|webp|bmp)$/i.test(f.name||''))pushFile(f);
  }
  if(!out.length){
    const html=cd.getData('text/html')||'';
    const re=/<img[^>]+src=["'](data:image\/[^"']+)["']/gi;
    let m;
    while((m=re.exec(html))!==null){
      try{
        const parts=m[1].split(',');
        const mime=(parts[0].match(/data:([^;]+)/)||[])[1]||'image/png';
        const bin=atob(parts[1]||'');
        const arr=new Uint8Array(bin.length);
        for(let i=0;i<bin.length;i++)arr[i]=bin.charCodeAt(i);
        const ext=mime.split('/')[1]?.split('+')[0]||'png';
        pushFile(new File([arr],'pasted-'+Date.now()+'-'+out.length+'.'+ext,{type:mime}));
      }catch{}
    }
  }
  return out;
}
function bindRichImagePaste(editorEl){
  if(!editorEl)return;
  editorEl.addEventListener('paste',async ev=>{
    const imgs=extractClipboardImages(ev);
    if(!imgs.length)return;
    ev.preventDefault();
    await insertEditorImages(editorEl,imgs);
  });
}
function eventDetail(id){
  let e=eventBy(id);if(!e)return;
  const linkedNotes=eventNoteIds(e).map(nid=>note(nid)).filter(Boolean);
  const linkedTids=new Set(eventTopicIds(e));
  let n=linkedNotes[0]||null,files=[...sharedFiles,...S.files].filter(f=>f.tid&&linkedTids.has(f.tid));
  const isRec=recState.active&&recState.eventId===id;
  const rowsHtml=(e.summaryRows&&e.summaryRows.length)?'<table class="ai-summary-table"><tr><th>Chủ đề</th><th>Nội dung trọng tâm</th><th>Ghi chú / Cần ôn</th></tr>'+e.summaryRows.map(r=>'<tr><td><b>'+esc(r.topic)+'</b></td><td>'+esc(r.keyPoints)+'</td><td>'+esc(r.action)+'</td></tr>').join('')+'</table>':'';
  const icoSvg=(d)=>'<svg width="14" height="14" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">'+d+'</svg>';
  const studyToolbar='<div class="nb-toolbar wc-ribbon event-editbar" role="toolbar" aria-label="Thanh công cụ soạn thảo Word">'+
    '<div class="nb-tb-group wc-styles-gal">'+
      '<button type="button" data-efmt="p" title="Kiểu Chuẩn (Normal)">Chuẩn</button>'+
      '<button type="button" data-efmt="h1" title="Tiêu đề 1 (Heading 1)"><b>H1</b></button>'+
      '<button type="button" data-efmt="h2" title="Tiêu đề 2 (Heading 2)"><b>H2</b></button>'+
      '<button type="button" data-efmt="h3" title="Tiêu đề 3 (Heading 3)"><b>H3</b></button>'+
      '<button type="button" data-efmt="blockquote" title="Trích dẫn">❝</button>'+
    '</div>'+
    '<span class="nb-tb-sep"></span>'+
    '<div class="nb-tb-group">'+
      '<button type="button" data-efmt="bold" title="In đậm (Ctrl+B)"><b>B</b></button>'+
      '<button type="button" data-efmt="italic" title="In nghiêng (Ctrl+I)"><i>I</i></button>'+
      '<button type="button" data-efmt="underline" title="Gạch dưới (Ctrl+U)"><u>U</u></button>'+
      '<button type="button" data-efmt="strikeThrough" title="Gạch ngang"><s>ab</s></button>'+
      '<button type="button" data-efmt="subscript" title="Chỉ số dưới">x₂</button>'+
      '<button type="button" data-efmt="superscript" title="Chỉ số trên">x²</button>'+
      '<button type="button" data-efmt="mark" title="Tô sáng chữ"><span style="background:#ffeb98;padding:0 4px;border-radius:3px;color:#111">ab</span></button>'+
      '<button type="button" data-efmt="red" title="Màu chữ đỏ"><span style="color:#dc2626;border-bottom:2px solid #dc2626;line-height:1">A</span></button>'+
      '<button type="button" data-efmt="blue" title="Màu chữ xanh"><span style="color:#142c70;border-bottom:2px solid #142c70;line-height:1">A</span></button>'+
      '<button type="button" data-efmt="removeFormat" title="Xóa định dạng">✕<sub>A</sub></button>'+
    '</div>'+
    '<span class="nb-tb-sep"></span>'+
    '<div class="nb-tb-group">'+
      '<button type="button" data-efmt="insertUnorderedList" title="Danh sách gạch đầu dòng">'+icoSvg('<circle cx="2.5" cy="4" r="1.1"/><rect x="5" y="3.2" width="9" height="1.5"/><circle cx="2.5" cy="8" r="1.1"/><rect x="5" y="7.2" width="9" height="1.5"/><circle cx="2.5" cy="12" r="1.1"/><rect x="5" y="11.2" width="9" height="1.5"/>')+'</button>'+
      '<button type="button" data-efmt="insertOrderedList" title="Danh sách đánh số">'+icoSvg('<path d="M1.5 2.5h1.4v3.2h-.9V3.3h-.5zm0 4.8h1.8v.8h-.9v.4h.9v.8H1.5v-.8h.9v-.4h-.9zm0 4.3h1.8v2.4H1.5v-.7h1v-.2h-.7v-.6h.7v-.2h-1zM5 3.2h9v1.5H5zm0 4h9v1.5H5zm0 4h9v1.5H5z"/>')+'</button>'+
      '<button type="button" data-efmt="outdent" title="Giảm thụt lề">'+icoSvg('<path d="M2 3h12v1.5H2zm4 3.5h8V8H6zm0 3.5h8v1.5H6zm-4 3.5h12V15H2zM4.5 6.3L2 8.5l2.5 2.2z"/>')+'</button>'+
      '<button type="button" data-efmt="indent" title="Tăng thụt lề">'+icoSvg('<path d="M2 3h12v1.5H2zm4 3.5h8V8H6zm0 3.5h8v1.5H6zm-4 3.5h12V15H2zM2 6.3l2.5 2.2L2 10.7z"/>')+'</button>'+
      '<button type="button" data-efmt="justifyLeft" title="Căn trái">'+icoSvg('<path d="M2 3h12v1.5H2zm0 3.5h8V8H2zm0 3.5h12v1.5H2zm0 3.5h8V15H2z"/>')+'</button>'+
      '<button type="button" data-efmt="justifyCenter" title="Căn giữa">'+icoSvg('<path d="M2 3h12v1.5H2zm2 3.5h8V8H4zm-2 3.5h12v1.5H2zm2 3.5h8V15H4z"/>')+'</button>'+
      '<button type="button" data-efmt="justifyRight" title="Căn phải">'+icoSvg('<path d="M2 3h12v1.5H2zm4 3.5h8V8H6zm-4 3.5h12v1.5H2zm4 3.5h8V15H6z"/>')+'</button>'+
      '<button type="button" data-efmt="justifyFull" title="Căn đều">'+icoSvg('<path d="M2 3h12v1.5H2zm0 3.5h12V8H2zm0 3.5h12v1.5H2zm0 3.5h12V15H2z"/>')+'</button>'+
    '</div>'+
    '<span class="nb-tb-sep"></span>'+
    '<div class="nb-tb-group">'+
      '<button type="button" class="img-add-btn" data-efmt="image" title="Chèn hình ảnh">'+ic('image')+'<span>Ảnh</span></button>'+
      '<button type="button" data-efmt="undo" title="Hoàn tác (Ctrl+Z)">↶</button>'+
      '<button type="button" data-efmt="redo" title="Làm lại (Ctrl+Y)">↷</button>'+
    '</div>'+
    '</div>';
  const rulerTicks=Array.from({length:17},(_,i)=>'<span style="left:'+(i*6.25)+'%">'+(i||'')+'</span>').join('');
  const studyHtml='<div class="study-pad event-word-pad"><div class="spread"><h3>✦ Tự soạn bằng tay</h3><div class="row">'+(linkedNotes.length?btn('Lưu vào thư viện ('+linkedNotes.length+' bài)','syncEventNoteToLesson',id,'link'):btn('Lưu vào thư viện','syncEventNoteToLesson',id,'link'))+btn('Lưu bài soạn','saveEventNote',id,'primary')+'</div></div>'+
    studyToolbar+
    '<div class="event-word-canvas">'+
      '<div class="wc-ruler event-word-ruler" aria-hidden="true"><div class="wc-ruler-inner">'+rulerTicks+'</div></div>'+
      '<div id="eventStudyEditor" class="study-editor event-word-page" contenteditable="true" role="textbox" aria-label="Tự soạn bằng tay" data-placeholder="Ghi chép kiến thức, chèn ảnh minh họa hoặc dán ảnh chụp (Ctrl+V) trực tiếp tại đây…">'+studyNoteToHtml(e.studyNote||'')+'</div>'+
    '</div>'+
    '<input hidden style="display:none" type="file" id="eventStudyImg" accept="image/*" multiple>'+
    '<small class="muted">Mẹo: Khi bấm <b>Hoàn thành</b> buổi học, bài soạn tại đây sẽ tự động được lưu về <b>Thư viện</b> (mục Bài soạn tại buổi học) cho các bài đã liên kết.</small></div>';
  const audioSegs=Array.isArray(e.audioSegments)&&e.audioSegments.length?e.audioSegments:(e.audioData?[{data:e.audioData,mime:e.audioMime||'audio/webm',seconds:0}]:[]);
  const hasAnyAudio=audioSegs.length>0;
  const audioPlayersHtml=audioSegs.length>1
    ? audioSegs.map((seg,i)=>'<div style="margin-top:8px"><small class="muted">Đoạn '+(i+1)+(seg.seconds?' · '+fmtSec(seg.seconds):'')+'</small><audio class="rec-audio" controls src="'+esc(seg.data)+'"></audio></div>').join('')
    : (hasAnyAudio?'<audio class="rec-audio" controls src="'+esc(audioSegs[0].data)+'"></audio>':'');
  const recHtml='<div class="rec-box"><div class="spread"><h3>🎙 Thu âm &amp; AI Script</h3>'+(!getGeminiKey()?btn('Cài Gemini Key','geminiConfig','','link'):'<small class="muted">Đã sẵn sàng Gemini AI</small>')+'</div>'+
    '<div class="row" style="margin-top:8px">'+btn(isRec?'⏹ Dừng ghi âm':(hasAnyAudio?'🎙 Tiếp tục ghi âm':'🎙 Bắt đầu ghi âm'),'toggleRec',id,isRec?'primary':'')+(isRec?'<span class="rec-status"><i class="rec-dot"></i>Đang ghi <span id="recClock">'+fmtSec(recState.seconds)+'</span></span>':'')+(hasAnyAudio&&!isRec?'<button type="button" id="aiSummarizeBtn" class="primary" data-a="aiSummarize" data-id="'+esc(id)+'">✨ AI tạo Script &amp; Bảng tóm tắt</button>':'')+(!hasAnyAudio&&!isRec&&(e.transcript||e.studyNote)?'<button type="button" id="aiSummarizeBtn" data-a="aiSummarize" data-id="'+esc(id)+'">✨ Tạo bảng tóm tắt</button>':'')+'</div>'+
    (isRec?'<div id="recLiveScript" class="script-box">'+esc(recState.liveText||'Đang lắng nghe giọng nói tiếng Việt…')+'</div>':'')+
    audioPlayersHtml+
    (hasAnyAudio?'<small class="muted" style="display:block;margin-top:6px">Ghi âm chỉ lưu tạm trên máy (không đẩy lên cloud) · <b>22:00</b> tự động chuyển thành bảng tóm tắt rồi xóa ghi âm.</small>':'')+
    (e.audioCleanedAt&&!hasAnyAudio?'<small class="muted" style="display:block;margin-top:6px">Đã tự động xóa file ghi âm sau khi tạo bảng tóm tắt (giữ lại Script &amp; tóm tắt).</small>':'')+
    (e.transcript?'<label style="margin-top:10px">Script buổi học<textarea id="eventTranscriptInput" rows="4">'+esc(e.transcript)+'</textarea></label><div class="row">'+btn('Lưu script','saveTranscript',id)+btn('Đồng bộ vào bài soạn thư viện','appendAiToNote',id,'link')+'</div>':'')+
    rowsHtml+'</div>';
  const linkedChipsHtml=linkedNotes.length?'<div class="event-linked-chips">'+linkedNotes.map(ln=>btn('📘 '+esc(ln.name),'note',ln.id,'chip')).join('')+'</div>':'';
  const savedLibBtn=e.savedLibraryNoteId&&note(e.savedLibraryNoteId)?btn('📂 Mở bài soạn trong Thư viện','note',e.savedLibraryNoteId,'link'):'';
  const eventQHtml=(typeof renderLessonQuestionsPanelHtml==='function')
    ?(linkedNotes.length
      ?linkedNotes.map(ln=>renderLessonQuestionsPanelHtml(ln.id,'💬 Thắc mắc · '+esc(ln.name))).join('')
      :renderLessonQuestionsPanelHtml('event::'+id,'💬 Thắc mắc buổi học'))
    :'';
  const savedEvSize=(()=>{try{return localStorage.getItem('cbl_ev_dlg_size')||'wide'}catch{return 'wide'}})();
  const evSizeBtns='<span class="ev-size-grp" role="group" aria-label="Kích thước cửa sổ">'+[['narrow','Vừa'],['wide','Rộng'],['full','Full']].map(([k,l])=>'<button type="button" class="chip'+(savedEvSize===k?' on':'')+'" data-evsize="'+k+'">'+l+'</button>').join('')+'</span>';
  modal(e.name,'<div class="spread" style="align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:6px"><span class="badge">'+esc(status(e))+'</span><div class="row" style="gap:6px;align-items:center;flex-wrap:wrap">'+evSizeBtns+savedLibBtn+btn('✎ Chỉnh sửa','editEvent',id,'event-edit-top')+'</div></div><p>'+esc(sub(e.sid).name)+' · '+esc(topic(e.tid))+'</p><p>'+fmt(e.date)+' · '+e.start+'–'+e.end+' · '+((new Date(e.date+'T'+e.end)-new Date(e.date+'T'+e.start))/60000)+' phút</p><small>Ưu tiên '+esc(e.priority)+'</small>'+linkedChipsHtml+'<p>'+esc(e.memo)+'</p>'+studyHtml+eventQHtml+recHtml+section('Lịch trình')+'<table><tr><th>Thời gian</th><th>Nội dung</th></tr>'+e.agenda.map(a=>'<tr><td>'+esc(a[0])+'</td><td>'+esc(a[1])+'</td></tr>').join('')+'</table>'+section('Tài liệu liên quan')+linkedNotes.map(ln=>btn('📘 '+esc(ln.name),'note',ln.id)).join('')+files.map(f=>btn(esc(f.name),'file',f.id)).join('')+(!linkedNotes.length&&!files.length?empty('Chưa có tài liệu liên kết.'):'')+(e.result?'<p>Đã học '+e.result.minutes+' phút · Mức hiểu '+e.result.understand+'/5 · '+esc(e.result.memo)+'</p>':'')+'<div class="actions">'+btn('Chỉnh sửa','editEvent',id)+btn('Xóa','delEvent',id)+(e.status!=='Đã hoàn thành'?(e.status!=='Đang học'?btn('Bắt đầu học','startEvent',id):'')+btn('Hoàn thành','finishEvent',id,'primary'):'')+'</div>');
  const applyEvDlgSize=sz=>{
    dlg.classList.remove('ev-dlg-narrow','ev-dlg-wide','ev-dlg-full');
    dlg.classList.add('ev-dlg-'+(sz==='narrow'||sz==='full'?sz:'wide'));
    dlg.style.width='';dlg.style.height='';
    dlg.querySelectorAll('[data-evsize]').forEach(b=>b.classList.toggle('on',b.dataset.evsize===sz));
    try{localStorage.setItem('cbl_ev_dlg_size',sz)}catch{}
  };
  applyEvDlgSize(savedEvSize);
  dlg.querySelectorAll('[data-evsize]').forEach(b=>b.onclick=()=>applyEvDlgSize(b.dataset.evsize));
  const ed=$('#eventStudyEditor'), bar=dlg.querySelector('.event-editbar'), imgIn=$('#eventStudyImg');
  const syncEventFmtState=()=>{
    if(!bar||!ed)return;
    const stateCmds=['bold','italic','underline','strikeThrough','subscript','superscript','insertUnorderedList','insertOrderedList','justifyLeft','justifyCenter','justifyRight','justifyFull'];
    stateCmds.forEach(c=>{
      const btnEl=bar.querySelector('[data-efmt="'+c+'"]');
      if(btnEl){try{btnEl.classList.toggle('on',Boolean(document.queryCommandState(c)))}catch{}}
    });
    let blk='p';
    try{
      const v=String(document.queryCommandValue('formatBlock')||'').replace(/[<>]/g,'').toLowerCase();
      if(['p','h1','h2','h3','blockquote'].includes(v))blk=v;
    }catch{}
    ['p','h1','h2','h3','blockquote'].forEach(t=>{
      const btnEl=bar.querySelector('[data-efmt="'+t+'"]');
      if(btnEl)btnEl.classList.toggle('on',blk===t);
    });
  };
  if(bar){
    bar.onmousedown=ev=>ev.preventDefault();
    bar.onclick=ev=>{
      const b=ev.target.closest('[data-efmt]');if(!b)return;
      const k=b.dataset.efmt;
      if(k==='image'){imgIn?.click();return}
      ed?.focus();
      const cmds={
        p:['formatBlock','p'],h1:['formatBlock','h1'],h2:['formatBlock','h2'],h3:['formatBlock','h3'],blockquote:['formatBlock','blockquote'],
        mark:['hiliteColor','#ffeb98'],red:['foreColor','#dc2626'],blue:['foreColor','#142c70']
      };
      const [cmd,val]=cmds[k]||[k,null];
      document.execCommand(cmd,false,val);
      syncEventFmtState();
    };
  }
  if(ed){
    ed.addEventListener('keyup',syncEventFmtState);
    ed.addEventListener('mouseup',syncEventFmtState);
    ed.addEventListener('focus',syncEventFmtState);
  }
  if(imgIn){
    imgIn.onchange=async ev=>{
      await insertEditorImages(ed,[...ev.target.files]);
      ev.target.value='';
    };
  }
  bindRichImagePaste(ed);
  bindWordEditorShortcuts(ed,()=>dlg.querySelector('[data-a="saveEventNote"]')?.click(),syncEventFmtState);
}
function bindWordEditorShortcuts(el,onSave,onFmtSync){
  if(!el||el.dataset.wordKeysBound==='1')return;
  el.dataset.wordKeysBound='1';
  const selectCurrentLine=()=>{
    const sel=window.getSelection();
    if(!sel||!sel.rangeCount||!sel.isCollapsed)return null;
    try{
      const rng=sel.getRangeAt(0).cloneRange();
      rng.collapse(true);
      if(typeof sel.modify==='function'){
        sel.modify('move','backward','lineboundary');
        sel.modify('extend','forward','lineboundary');
        return sel.toString();
      }
      const node=rng.startContainer.nodeType===3?rng.startContainer.parentElement:rng.startContainer;
      const blk=node?.closest?.('p,div,li,h1,h2,h3,blockquote,td,th');
      if(blk&&el.contains(blk)){
        const r2=document.createRange();
        r2.selectNodeContents(blk);
        sel.removeAllRanges();
        sel.addRange(r2);
        return sel.toString();
      }
    }catch{}
    return null;
  };
  el.addEventListener('keydown',ev=>{
    if(!(ev.ctrlKey||ev.metaKey))return;
    const k=ev.key.toLowerCase();
    if(k==='s'){
      if(typeof onSave==='function'){ev.preventDefault();onSave();}
      return;
    }
    if(ev.altKey){
      const map={'1':'h1','2':'h2','3':'h3','0':'p'};
      if(map[ev.key]){
        ev.preventDefault();
        document.execCommand('formatBlock',false,map[ev.key]);
        onFmtSync?.();
      }
      return;
    }
    if(ev.shiftKey&&k==='l'){
      ev.preventDefault();
      document.execCommand('insertUnorderedList',false,null);
      onFmtSync?.();
      return;
    }
    if(ev.shiftKey&&k==='z'){
      ev.preventDefault();
      document.execCommand('redo',false,null);
      onFmtSync?.();
      return;
    }
    if(!ev.shiftKey){
      const cmds={b:'bold',i:'italic',u:'underline',e:'justifyCenter',l:'justifyLeft',r:'justifyRight',j:'justifyFull',z:'undo',y:'redo'};
      if(cmds[k]){
        ev.preventDefault();
        document.execCommand(cmds[k],false,null);
        onFmtSync?.();
      }
    }
  });
  el.addEventListener('copy',ev=>{
    const sel=window.getSelection();
    if(!sel||!sel.isCollapsed||!ev.clipboardData)return;
    const line=selectCurrentLine();
    if(line){
      ev.preventDefault();
      ev.clipboardData.setData('text/plain',line);
      toast('Đã sao chép dòng hiện tại (Ctrl+C)');
    }
  });
  el.addEventListener('cut',ev=>{
    const sel=window.getSelection();
    if(!sel||!sel.isCollapsed||!ev.clipboardData)return;
    const line=selectCurrentLine();
    if(line){
      ev.preventDefault();
      ev.clipboardData.setData('text/plain',line);
      document.execCommand('delete',false,null);
      toast('Đã cắt dòng hiện tại (Ctrl+X)');
    }
  });
}
function finish(id){let e=eventBy(id);form('Ghi nhận buổi học',field('Thời gian học thực tế (phút)','minutes',60,'number',true)+select('Mức độ hiểu bài','understand',[1,2,3,4,5].map(x=>[x,x+'/5']),3)+field('Kết quả luyện tập (%)','score','','number')+field('Ghi chú sau buổi học','memo'),async v=>{if(+v.minutes<=0||+v.minutes>1440||v.score!==''&&(+v.score<0||+v.score>100))throw Error('Kiểm tra lại số phút và tỷ lệ phần trăm.');e.status='Đã hoàn thành';e.result=v;S.sessions.push({id:uid(),eid:e.id,sid:e.sid,date:today(),minutes:+v.minutes,score:v.score,demo:e.demo});const {sn:savedSn,synced}=await syncEventStudy(e);const linked=eventNoteIds(e).map(nid=>note(nid)).filter(Boolean);linked.forEach(n=>{n.mastery=+v.understand*20;n.learned=true;if(!n.due)n.due=plus(today(),S.intervals[0]);n._progUpdatedAtMs=Date.now()});if(typeof scheduleStudyStateSync==='function')scheduleStudyStateSync();await saved(savedSn?(synced?'Đã hoàn thành & đồng bộ bài soạn về Thư viện!':'Đã hoàn thành, bài soạn lưu trên thiết bị; chưa đồng bộ nhóm'):'Đã cập nhật tiến độ')})}
const allDocs=()=>[...sharedFiles.map(f=>({...f,shared:true})),...S.files,...S.notes.map(n=>({...n,kind:'Bài soạn'}))], normalize=s=>String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/đ/gi,'d').toLowerCase();
function docCard(n){
  let s=sub(n.sid);
  const customCover=n.coverUrl||n.coverData||(n.kind==='Hình ảnh'?(n.data||n.publicUrl):'');
  const autoCover=customCover?'':subjectCoverUrl(n.sid);
  const coverSrc=customCover||autoCover;
  const cm=resolveDocCat(n);
  const code=extractCode(n);
  const linked=n.nid?note(n.nid):null;
  const skipCatNorm=new Set([cm?.label,cm?.shortTag].filter(Boolean).map(normalize));
  const customTags=extractCleanTagList(n.tags).filter(t=>!skipCatNorm.has(normalize(t)));
  const tagsHtml=customTags.slice(0,4).map(t=>'<span class="doc-tag-pill">'+esc(t)+'</span>').join('')+(customTags.length>4?'<span class="doc-tag-pill doc-tag-more">+'+(customTags.length-4)+'</span>':'');
  const coverStyle=coverSrc?'--cover:'+esc(s.color)+';background:linear-gradient(180deg,rgba(16,35,92,.22),rgba(16,35,92,.72)),url(\''+esc(coverSrc)+'\') center/cover no-repeat':'--cover:'+esc(s.color);
  const isNote=n.kind==='Bài soạn';
  const isSysPdf=/^bsnt26-.*-pdf$/.test(String(n.id));
  const canDel=isNote?(!n.syllabusKey||hasWrittenNote(n)):(!isSysPdf&&(!n.shared||canDeleteShared(n)));
  const delAct=isNote?'delNote':(n.shared?'delSharedFile':'delFile');
  return '<div class="card doc" role="button" tabindex="0" data-a="'+(isNote?'note':'file')+'" data-id="'+esc(n.id)+'"><div class="cover '+(n.ext&&!coverSrc?'paper':'')+(coverSrc?' has-img':'')+'" style="'+coverStyle+'">'+(canDel?'<button type="button" class="doc-del-btn" data-a="'+delAct+'" data-id="'+esc(n.id)+'" title="Xóa '+(isNote?'bài soạn':'tệp')+'">🗑</button>':'')+'<small>'+esc(cm?cm.label:n.kind.toUpperCase())+'</small><b>'+esc(n.name.replace(/\.(pdf|docx|pptx)$/i,''))+'</b><small>'+esc(s.name.toUpperCase())+'</small></div><div class="docbody"><b>'+esc(n.name)+'</b><small>'+esc(topic(n.tid))+(linked?' · ↳ '+esc(linked.name):'')+'</small><div class="doc-badges">'+(code?'<span class="code-pill">#'+esc(code)+'</span>':'')+(cm?'<span class="cat-pill '+cm.cls+'">'+docCatSvg(cm.id)+' '+esc(cm.shortTag)+'</span>':'')+tagsHtml+(n.shared?'<span class="shared-badge">Chia sẻ · '+esc(formatUploaderName(n))+'</span>':'')+'</div><small>'+fmt(n.updated)+'</small></div></div>';
}
const QUICK_DOC_TAGS=['TBL 2026-2027','ĐHYD','Slide Bộ môn','Đề cương BSNT','CBL','Sơ đồ','Guideline','Case lâm sàng','Trắc nghiệm','Tóm tắt AI'];
const CAT_NORM_SET=new Set(['tu soan ai','tu soan · ai','khoa truoc','bo mon','tham khao']);
function extractCleanTagList(tagsStr){
  const raw=String(tagsStr||'').replace(/\s*\[?#[A-Za-z0-9_-]{2,24}\]?/g,'');
  return raw.split(/[,;]+/).map(s=>s.trim()).filter(Boolean);
}
function getQuickDocTags(){
  const seen=new Set(['ca','bi','lmd']), out=[];
  const add=t=>{const clean=String(t||'').trim();if(!clean||clean.startsWith('#')||clean.startsWith('[#'))return;const key=normalize(clean);if(CAT_NORM_SET.has(key)||seen.has(key))return;seen.add(key);out.push(clean)};
  QUICK_DOC_TAGS.forEach(add);
  for(const f of [...sharedFiles,...S.files]){
    extractCleanTagList(f.tags).forEach(t=>{if(out.length<18)add(t)});
  }
  return out;
}
function getUsedLibraryTags(){
  const skip=new Set(['de cuong bsnt 2026','de cuong on thi bsnt 2026']);
  const map=new Map();
  for(const d of [...sharedFiles,...S.files,...S.notes]){
    for(const t of extractCleanTagList(d.tags)){
      const key=normalize(t);
      if(!key||key.length<2||skip.has(key))continue;
      if(!map.has(key))map.set(key,{label:t,count:0});
      map.get(key).count++;
    }
  }
  return [...map.entries()]
    .sort((a,b)=>(b[1].count-a[1].count)||a[1].label.localeCompare(b[1].label,'vi'))
    .map(([key,v])=>({key,label:v.label,count:v.count}));
}
function matchesKindFilter(n,k){
  if(!k)return true;
  if(k==='Bài soạn')return n.kind==='Bài soạn'||Boolean(fileNoteRole(n));
  const ext=String(n.ext||'').toLowerCase();
  if(k==='PDF')return n.kind==='PDF'||ext==='pdf';
  if(k==='Slide')return n.kind==='Slide'||ext==='pptx'||ext==='ppt';
  if(k==='Word')return n.kind==='Word'||ext==='docx'||ext==='doc';
  if(k==='Hình ảnh')return n.kind==='Hình ảnh'||['png','jpg','jpeg','webp'].includes(ext);
  const nk=normalize(k);
  if(normalize(n.kind)===nk)return true;
  // Khớp luôn cả trường hợp người dùng gõ phân loại (vd: "Khoá trước") trong ô Tags hoặc theo đuôi #Mã (-KT, -BM, -AI, -GL)
  const tagList=extractCleanTagList(n.tags).map(normalize);
  if(tagList.some(t=>t===nk||t.includes(nk)))return true;
  const code=extractCode(n).toUpperCase();
  const suffixMap={'Tự soạn · AI':'-AI','Khóa trước':'-KT','Bộ môn':'-BM','Tham khảo':'-GL'};
  if(suffixMap[k]&&code.endsWith(suffixMap[k]))return true;
  return false;
}
function toggleTagInList(str,tag){
  const list=String(str||'').split(',').map(s=>s.trim()).filter(Boolean);
  const key=normalize(tag);
  const idx=list.findIndex(x=>normalize(x)===key);
  if(idx>=0)list.splice(idx,1);else list.push(tag);
  return list.join(', ');
}
function hasTagInList(str,tag){
  const key=normalize(tag);
  return String(str||'').split(',').some(x=>normalize(x.trim())===key);
}
function renderDueNotesReviewSection(){
  const queue=due();
  const activeFlash=note(reviewId);
  const isOpen=!libDueCollapsed||Boolean(activeFlash);
  const activeHtml=activeFlash?(()=>{
    const notionBody=typeof renderNoteBodyWithAnchors==='function'?renderNoteBodyWithAnchors(activeFlash):clean(activeFlash.body||'');
    return '<div class="lib-due-active">'+
      '<div class="spread row" style="margin-bottom:8px">'+
        '<div class="row"><span class="badge">'+esc(sub(activeFlash.sid).name)+'</span><small class="muted">'+esc(topic(activeFlash.tid))+'</small></div>'+
        '<div class="row">'+btn('Sửa bài (Word)','editNote',activeFlash.id,'link')+btn('Mở trang bài học','note',activeFlash.id,'link')+btn('✕ Đóng','closeReviewNote','','link')+'</div>'+
      '</div>'+
      '<h3 style="margin:0 0 6px">'+esc(activeFlash.name)+'</h3>'+
      '<p class="muted" style="margin:0 0 10px">Hãy tự nhớ lại các ý chính của bài, rồi mở đối chiếu theo trình soạn thảo Word.</p>'+
      (showAnswer
        ? '<div class="notecontent section lib-notion-review">'+notionBody+'</div>'+
          '<div class="filters" style="margin-top:12px">'+['Chưa nhớ','Khó','Tốt','Rất tốt'].map((x,i)=>btn(x,'rate',i,i>=2?'primary':'')).join('')+'</div>'
        : btn('Xem bài soạn (định dạng Word)','answer','','primary'))+
    '</div>';
  })():'';
  const listHtml=queue.length
    ? queue.map(n=>btn('<span><b>'+esc(n.name)+'</b><small>'+esc(sub(n.sid).name)+' · '+fmt(n.due)+'</small></span>','reviewOne',n.id,'agendaRow'+(reviewId===n.id?' on':''))).join('')
    : empty('Bạn đã hoàn thành tất cả các bài soạn đến hạn.');
  return '<div class="spread section">'+
      '<button type="button" class="lib-toggle-btn" data-a="toggleLibDue">'+
        '<span class="lib-toggle-caret">'+(isOpen?'▾':'▸')+'</span>'+
        '<h2 style="margin:0">Ôn tập bài soạn đến hạn · '+queue.length+'</h2>'+
      '</button>'+
      '<small class="muted">Định dạng Word · giữ nguyên hình ảnh</small>'+
    '</div>'+
    (isOpen?('<div class="card">'+activeHtml+listHtml+'</div>'):'');
}

function renderLessonBarHtml(n){
  const attached=filesForNote(n.id);
  const pWritten=personalNotesForLesson(n.id);
  const pFiles=personalFilesForLesson(n.id);
  const extraLinked=extraNotesForLesson(n.id);
  const sessions=sessionNotesForLesson(n.id).filter(hasWrittenNote);
  const sFiles=sessionFilesForLesson(n.id);
  const totalNotesCount=pWritten.length+pFiles.length+extraLinked.length+sessions.length+sFiles.length;
  const linkedQuizzes=typeof quizzesForNote==='function'?quizzesForNote(n.id):[];
  const qCount=typeof getLessonQuestions==='function'?getLessonQuestions(n.id).length:0;
  const unread=typeof getUnreadQuestionCount==='function'?getUnreadQuestionCount(n.id):0;
  const activeDrawer=(typeof openLessonDrawers!=='undefined'&&openLessonDrawers.get(n.id))||'';
  const caret='<span class="lib-caret" aria-hidden="true">▾</span>';

  const openBtn='<button type="button" class="lib-4btn lib-4btn-open" data-a="note" data-id="'+esc(n.id)+'" title="Mở trang chi tiết bài học">'+
    ic('book')+'<span>Mở bài</span>'+
  '</button>';

  const qBtn='<button type="button" class="lib-4btn lib-4btn-q'+(activeDrawer==='questions'?' is-open':'')+'" data-a="toggleLessonDrawer" data-id="'+esc(n.id+'::questions')+'" data-drawer-tab="questions" title="Thắc mắc &amp; Hỏi đáp nhóm">'+
    ic('help')+'<span>Thắc mắc'+(qCount?' ('+qCount+')':'')+'</span>'+caret+
    '<span class="lib-q-badge" data-q-badge'+(unread>0?'':' hidden')+'>'+(unread>99?'99+':unread)+'</span>'+
  '</button>';

  const noteBtn='<button type="button" class="lib-4btn lib-4btn-main'+(activeDrawer==='personal'||activeDrawer==='session'?' is-open':'')+'" data-a="toggleLessonDrawer" data-id="'+esc(n.id+'::personal')+'" data-drawer-tab="personal" title="Bài soạn (Cá, Bi, LMD &amp; Tại buổi học)">'+
    '<span>✍ Bài soạn'+(totalNotesCount?' ('+totalNotesCount+')':'')+'</span>'+caret+
  '</button>';

  const quizBtn='<button type="button" class="lib-4btn lib-4btn-cnt'+(activeDrawer==='quizzes'?' is-open':'')+'" data-a="toggleLessonDrawer" data-id="'+esc(n.id+'::quizzes')+'" data-drawer-tab="quizzes" title="Đề ôn tập kết nối ('+linkedQuizzes.length+')" aria-label="Đề ôn tập ('+linkedQuizzes.length+')">'+
    ic('quiz')+'<b>'+linkedQuizzes.length+'</b>'+caret+
  '</button>';

  const fileBtn='<button type="button" class="lib-4btn lib-4btn-cnt'+(activeDrawer==='files'?' is-open':'')+'" data-a="toggleLessonDrawer" data-id="'+esc(n.id+'::files')+'" data-drawer-tab="files" title="Tài liệu tham khảo đính kèm ('+attached.length+')" aria-label="Tài liệu đính kèm ('+attached.length+')">'+
    ic('clip')+'<b>'+attached.length+'</b>'+caret+
  '</button>';

  const calBtn='<button type="button" class="lib-4btn lib-4btn-cal" data-a="linkCal" data-id="'+esc(n.id)+'" title="Lên lịch học" aria-label="Lên lịch học">'+ic('cal')+'</button>';

  const delBtn='<button type="button" class="lib-4btn lib-4btn-del" data-a="removeLesson" data-id="'+esc(n.id)+'" title="Bỏ bài học khỏi chương này" aria-label="Bỏ bài học">✕</button>';

  return openBtn+qBtn+noteBtn+quizBtn+fileBtn+calBtn+delBtn;
}

function renderLessonRow(n,showOrder=true){
  const qs=typeof getLessonQuestions==='function'?getLessonQuestions(n.id):[];
  const qCount=qs.length;
  const unresolved=qs.filter(q=>!q.is_resolved).length;
  const unread=typeof getUnreadQuestionCount==='function'?getUnreadQuestionCount(n.id):0;
  const activeDrawer=(typeof openLessonDrawers!=='undefined'&&openLessonDrawers.get(n.id))||'';
  const isBarOpen=(typeof expandedLessonBars!=='undefined'&&expandedLessonBars.has(n.id))||Boolean(activeDrawer);
  const prefix=showOrder&&n.order?(n.order+'. '):'';

  const sn=typeof sessionNoteForLesson==='function'?sessionNoteForLesson(n.id):null;
  const sFiles=typeof sessionFilesForLesson==='function'?sessionFilesForLesson(n.id):[];
  const hasSession=Boolean((sn&&hasWrittenNote(sn))||sFiles.length);
  const linkedQuizzes=typeof quizzesForNote==='function'?quizzesForNote(n.id):[];
  const barHtml=isBarOpen?('<div class="lib-lesson-sub-bar">'+renderLessonBarHtml(n)+'</div>'):'';
  const drawerHtml=(activeDrawer&&typeof renderLessonDrawerHtml==='function')
    ? '<div class="lib-lesson-drawer">'+renderLessonDrawerHtml(n.id,activeDrawer)+'</div>'
    : '';
  const topBubbleTxt=unresolved>0?(unresolved+' thắc mắc'):(qCount+' thắc mắc');

  return '<div class="lib-lesson-item'+(isBarOpen?' is-bar-open':'')+(hasSession?' has-session':'')+(qCount>0?' has-questions':'')+'" data-lesson-id="'+esc(n.id)+'">'+
    '<button type="button" class="lib-q-top-bubble" data-q-top-bubble data-a="toggleLessonDrawer" data-id="'+esc(n.id+'::questions')+'"'+(qCount>0?'':' hidden')+' title="Mở thắc mắc bài học">💬 '+esc(topBubbleTxt)+'</button>'+
    '<div class="lib-lesson-head">'+
      '<button type="button" class="lesson-name lib-lesson-title" data-a="toggleLessonBar" data-id="'+esc(n.id)+'">'+
        '<span class="lib-lesson-title-txt">'+prefix+esc(n.name)+'</span>'+
        '<span class="lib-lesson-title-right">'+
          (linkedQuizzes.length?'<span class="lib-quiz-pill" title="Có '+linkedQuizzes.length+' bộ đề ôn tập">'+ic('quiz')+' '+linkedQuizzes.length+'</span>':'')+
          '<span class="lib-session-pill" data-session-pill'+(hasSession?'':' hidden')+'>✓ Đã học</span>'+
          '<span class="lib-q-badge lib-q-badge-inline" data-q-badge'+(unread>0?'':' hidden')+'>'+(unread>99?'99+':unread)+'</span>'+
          '<span class="lib-row-arrow" aria-hidden="true">▾</span>'+
        '</span>'+
      '</button>'+
    '</div>'+
    barHtml+
    drawerHtml+
  '</div>';
}

function getNoteBodySearchText(n){
  if(!n||!n.body)return '';
  const len=n.body.length;
  if(n._bodySearchLen===len&&typeof n._bodySearchText==='string')return n._bodySearchText;
  const plain=String(n.body).replace(/<img\b[^>]*>/gi,' ').replace(/<[^>]+>/g,' ');
  const norm=normalize(plain);
  n._bodySearchLen=len;
  n._bodySearchText=norm;
  return norm;
}

function renderUnifiedOutlineSection(nq){
  const subjects=libSub?S.subjects.filter(s=>s.id===libSub):S.subjects;
  const allCombinedFiles=[...sharedFiles.map(f=>({...f,shared:true})),...S.files];
  const filesByNid=new Map();
  const filesByTid=new Map();
  const idxCache=getLessonFilesIndex();
  for(const f of allCombinedFiles){
    const resolvedNid=idxCache.resolvedByFileId.has(f.id)?idxCache.resolvedByFileId.get(f.id):resolveLessonIdForFile(f);
    if(resolvedNid){
      if(!filesByNid.has(resolvedNid))filesByNid.set(resolvedNid,[]);
      filesByNid.get(resolvedNid).push(f);
    }else if(f.tid){
      if(!filesByTid.has(f.tid))filesByTid.set(f.tid,[]);
      filesByTid.get(f.tid).push(f);
    }
  }
  const hasSearchOrTag=Boolean(nq||libTag);
  const pByLesson=new Map();
  const sByLesson=new Map();
  const exByLesson=new Map();
  if(hasSearchOrTag){
    for(const x of S.notes){
      if(!x||!hasWrittenNote(x))continue;
      if(isSessionNote(x)){
        const sm=parseSessionNoteId(x.id);
        const targets=new Set([...(sm?[sm]:[]),...(Array.isArray(x.nids)?x.nids:[])].filter(Boolean));
        for(const lid of targets){if(!sByLesson.has(lid))sByLesson.set(lid,[]);sByLesson.get(lid).push(x)}
      }else if(isPersonalNote(x)){
        const pm=parsePersonalNoteId(x.id);
        const ico=pm?pm.iconId:detectAuthorIconFromTags(x.tags);
        const targets=new Set([...(pm?[pm.lessonId]:[]),...(Array.isArray(x.nids)?x.nids:[])].filter(Boolean));
        if(!pm){const tln=resolveTargetLessonFromTopicId(x.tid,x.sid);if(tln)targets.add(tln.id)}
        const iconObj=personalIconMeta(ico);
        for(const lid of targets){
          if(!pByLesson.has(lid))pByLesson.set(lid,[]);
          pByLesson.get(lid).push({icon:iconObj,note:x});
        }
      }else if(Array.isArray(x.nids)&&x.nids.length){
        for(const lid of x.nids){
          if(!lid||lid===x.id)continue;
          if(!exByLesson.has(lid))exByLesson.set(lid,[]);
          exByLesson.get(lid).push(x);
        }
      }
    }
  }
  const allQuizArr=(typeof allQuizzes==='function')?allQuizzes():[];
  const quizByTid=new Map();
  const quizByNid=new Map();
  for(const q of allQuizArr){
    if(typeof quizTopicIds==='function'){
      for(const tid of quizTopicIds(q)){
        if(!quizByTid.has(tid))quizByTid.set(tid,[]);
        quizByTid.get(tid).push(q);
      }
    }
    if(typeof quizNoteIds==='function'){
      for(const nid of quizNoteIds(q)){
        if(!quizByNid.has(nid))quizByNid.set(nid,[]);
        quizByNid.get(nid).push(q);
      }
    }
  }
  const blocks=subjects.map(s=>{
    const subTopics=S.topics.filter(t=>t.sid===s.id&&!String(t.id).includes('-topic-lesson-')&&!String(t.id).startsWith('topic-note-'));
    const subNotes=S.notes.filter(n=>n.sid===s.id&&!isPersonalNote(n)&&!isSessionNote(n)&&!(!n.syllabusKey&&Array.isArray(n.nids)&&n.nids.length>0)).sort((a,b)=>(a.order||999)-(b.order||999));
    const pdf=S.files.find(f=>f.id===s.id+'-pdf');
    const lessonIds=new Set(subNotes.map(n=>n.id));
    const topicSessions=S.notes.filter(n=>n.sid===s.id&&isSessionNote(n)&&hasWrittenNote(n)&&
      !lessonIds.has(parseSessionNoteId(n.id))&&!(n.nids||[]).some(id=>lessonIds.has(id))&&
      (!libTag||extractCleanTagList(n.tags).some(t=>normalize(t)===libTag))&&
      (!nq||normalize([n.name,topic(n.tid),n.tags,s.name].join(' ')).includes(nq)));
    const sessionRows=notes=>notes.map(n=>'<div class="lib-chap-files">'+btn('📝 '+esc(n.name),'note',n.id,'link')+'</div>').join('');

    const matchesNote=n=>{
      if(!hasSearchOrTag)return true;
      const sessions=sByLesson.get(n.id)||[];
      const pList=pByLesson.get(n.id)||[];
      if(libTag){
        const attachedFiles=filesByNid.get(n.id)||[];
        const hasTag=[n,...sessions,...pList.map(x=>x.note),...attachedFiles].filter(Boolean).some(x=>extractCleanTagList(x.tags).some(t=>normalize(t)===libTag));
        if(!hasTag)return false;
      }
      if(!nq)return true;
      const attachedStr=(filesByNid.get(n.id)||[]).map(f=>[f.name,extractCode(f),f.tags].join(' ')).join(' ');
      const pStr=pList.map(x=>[x.icon.label,x.note.name,x.note.updatedBy].join(' ')).join(' ');
      const exStr=(exByLesson.get(n.id)||[]).map(x=>[x.name,x.updatedBy].join(' ')).join(' ');
      const qList=[...(quizByNid.get(n.id)||[]),...(n.tid?(quizByTid.get(n.tid)||[]):[])];
      const qStr=qList.map(q=>q.title).join(' ');
      return normalize([n.name,topic(n.tid),s.name,n.tags,attachedStr,pStr,exStr,sessions.map(x=>x.name).join(' '),qStr].join(' ')).includes(nq);
    };

    const topicBlocks=subTopics.map(t=>{
      const chapNotes=subNotes.filter(n=>n.tid===t.id).filter(matchesNote);
      const chapSessions=topicSessions.filter(n=>n.tid===t.id);
      const chapFiles=(filesByTid.get(t.id)||[]).filter(f=>{
        if(libTag&&!extractCleanTagList(f.tags).some(tg=>normalize(tg)===libTag))return false;
        return !nq||normalize([f.name,extractCode(f),f.tags,t.name].join(' ')).includes(nq);
      });
      const chapQuizzes=(quizByTid.get(t.id)||[]).filter(q=>!libTag&&(!nq||normalize([q.title,q.tags,t.name].join(' ')).includes(nq)));
      if((nq||libTag)&&!chapNotes.length&&!chapFiles.length&&!chapQuizzes.length&&!chapSessions.length&&(!nq||!normalize(t.name).includes(nq)))return '';
      const isChapOpen=Boolean(nq||libTag)||!libCollapsedChaps.has(t.id);
      const chapFilesHtml=chapFiles.length
        ? '<div class="lib-chap-files">'+chapFiles.map(f=>{const canDelF=!/^bsnt26-.*-pdf$/.test(String(f.id))&&(!f.shared||canDeleteShared(f));return '<span class="lib-mini-file-wrap"><button type="button" class="chip lib-chap-file-chip" data-a="file" data-id="'+esc(f.id)+'" title="'+esc(f.name)+'">'+docChipPrefix(f)+'<span>'+esc(f.name)+'</span></button>'+(canDelF?'<button type="button" class="lib-chip-del" data-a="'+(f.shared?'delSharedFile':'delFile')+'" data-id="'+esc(f.id)+'" title="Xóa tệp" aria-label="Xóa tệp">✕</button>':'')+'</span>'}).join('')+'</div>'
        : '';
      const chapQuizzesHtml=chapQuizzes.length
        ? '<div class="lib-chap-files lib-chap-quizzes">'+chapQuizzes.map(qz=>'<button type="button" class="chip lib-chap-quiz-chip" data-a="quizOpen" data-id="'+esc(qz.id)+'" title="Mở bộ đề ôn tập: '+esc(qz.title)+'">'+ic('quiz')+'<span>'+esc(qz.title)+'</span><small class="muted">('+(qz.questions?.length||0)+' câu)</small></button>').join('')+'</div>'
        : '';
      const lessonsHtml=isChapOpen
        ? (sessionRows(chapSessions)+chapNotes.map(n=>renderLessonRow(n,true)).join('')||'<small class="muted" style="padding:4px 0;display:block">Chưa có bài học trong chương này.</small>')
        : '';
      const chapMetaHtml=(chapFiles.length?'<span class="clip-meta">'+ic('clip')+' '+chapFiles.length+' tệp</span>':'')+
        (chapFiles.length&&chapQuizzes.length?' · ':'')+
        (chapQuizzes.length?chapQuizzes.length+' đề ôn tập':'');
      return '<div class="outline-group spread row">'+
          '<button type="button" class="lib-toggle-btn" data-a="toggleLibChap" data-id="'+esc(t.id)+'">'+
            '<span class="lib-toggle-caret">'+(isChapOpen?'▾':'▸')+'</span>'+
            '<h3 style="margin:0">'+esc(t.name)+'</h3>'+
            (chapMetaHtml?'<small class="muted" style="font-weight:400"> · '+chapMetaHtml+'</small>':'')+
            (chapQuizzes.length?'<span class="lib-quiz-pill lib-chap-quiz-badge" title="Chương có '+chapQuizzes.length+' bộ đề ôn tập">'+ic('quiz')+' '+chapQuizzes.length+'</span>':'')+
          '</button>'+
        '</div>'+
        chapQuizzesHtml+
        chapFilesHtml+
        lessonsHtml;
    }).filter(Boolean).join('');

    const validTopicIds=new Set(subTopics.map(t=>t.id));
    const ungrouped=subNotes.filter(n=>!n.tid||!validTopicIds.has(n.tid)).filter(matchesNote);
    const otherSessions=topicSessions.filter(n=>!validTopicIds.has(n.tid));
    if(nq&&!topicBlocks&&!ungrouped.length&&!otherSessions.length&&!normalize(s.name).includes(nq))return '';

    const isSubOpen=Boolean(nq||libTag)||!libCollapsedSubs.has(s.id);
    const ungroupedHtml=ungrouped.length
      ? ungrouped.map(n=>renderLessonRow(n,false)).join('')
      : '';

    return '<section class="card" style="margin-bottom:14px">'+
      '<div class="spread row">'+
        '<button type="button" class="lib-toggle-btn" data-a="toggleLibSub" data-id="'+esc(s.id)+'">'+
          '<span class="lib-toggle-caret">'+(isSubOpen?'▾':'▸')+'</span>'+
          '<h2 style="margin:0">'+esc(s.icon)+' '+esc(s.name)+'</h2>'+
        '</button>'+
        '<div class="row">'+
          (pdf?btn('Mở đề cương PDF','file',pdf.id,'link'):'')+
          btn('+ Bài học','addLessonForSub',s.id,'link')+
          btn('+ Thêm file môn','uploadForSub',s.id,'link')+
        '</div>'+
      '</div>'+
      '<small class="muted">'+subNotes.length+' bài theo thứ tự đề cương</small>'+
      (isSubOpen?(topicBlocks+ungroupedHtml+sessionRows(otherSessions)||empty('Chưa có bài soạn trong môn này.')):'')+
    '</section>';
  }).filter(Boolean).join('');

  const mainCount=S.notes.filter(n=>!isPersonalNote(n)&&!isSessionNote(n)).length;
  return section(
    'Đề cương & Bài soạn ('+mainCount+' bài)',
    '<div class="row">'+btn('▾ Mở tất cả','libExpandAll','','chip')+btn('▸ Thu gọn tất cả','libCollapseAll','','chip')+'</div>'
  )+(blocks||'<div class="card">'+empty('Không có môn hoặc bài soạn khớp từ khóa tìm kiếm.')+'</div>');
}

function recentFileTs(f){
  const raw=f?.uploadedAt||f?.updated||'';
  if(!raw)return 0;
  const parsed=Date.parse(raw);
  return Number.isFinite(parsed)?parsed:0;
}
function formatRecentDateLabel(f){
  const raw=String(f?.updated||'').slice(0,10);
  if(/^\d{4}-\d{2}-\d{2}$/.test(raw)){
    const t=today();
    if(raw===t)return 'Hôm nay';
    if(raw===plus(t,-1))return 'Hôm qua';
    return raw.slice(8,10)+'/'+raw.slice(5,7);
  }
  const ts=recentFileTs(f);
  if(!ts)return '';
  const d=new Date(ts);
  const dk=dateKey(d);
  if(dk===today())return 'Hôm nay';
  if(dk===plus(today(),-1))return 'Hôm qua';
  return String(d.getDate()).padStart(2,'0')+'/'+String(d.getMonth()+1).padStart(2,'0');
}
function renderRecentLibraryUpdatesHtml(){
  const seen=new Set();
  const pool=[];
  for(const f of [...sharedFiles.map(x=>({...x,shared:true})),...S.files]){
    if(!f||!f.id||seen.has(f.id))continue;
    if(/^bsnt26-.*-pdf$/.test(String(f.id)))continue;
    if(onlyShared&&!f.shared)continue;
    if(libSub&&f.sid!==libSub)continue;
    seen.add(f.id);
    pool.push(f);
  }
  if(!pool.length)return '';
  pool.sort((a,b)=>recentFileTs(b)-recentFileTs(a));
  const recentFiles=pool.slice(0,24);
  const idxCache=getLessonFilesIndex();
  const groups=new Map();
  for(const f of recentFiles){
    const rid=idxCache.resolvedByFileId.has(f.id)?idxCache.resolvedByFileId.get(f.id):resolveLessonIdForFile(f);
    const lesson=rid?note(rid):null;
    const subInfo=f.sid?sub(f.sid):null;
    let gKey='other', gTitle='Tài liệu chung khác', gSub='', gAction='', gActionId='', gBadge='Khác';
    if(lesson){
      gKey='lesson:'+lesson.id;
      gTitle=lesson.name;
      gSub=[subInfo?.name||'',topic(lesson.tid)||''].filter(Boolean).join(' · ');
      gAction='note';
      gActionId=lesson.id;
      gBadge=subInfo?.icon||'📘';
    }else if(f.tid&&topic(f.tid)){
      gKey='topic:'+f.tid;
      gTitle='Chủ đề: '+topic(f.tid);
      gSub=subInfo?.name||'';
      gBadge='📂';
    }else if(subInfo?.name){
      gKey='sub:'+f.sid;
      gTitle='Chưa gắn bài · '+subInfo.name;
      gSub='';
      gBadge=subInfo.icon||'📁';
    }
    let g=groups.get(gKey);
    if(!g){g={key:gKey,title:gTitle,sub:gSub,action:gAction,actionId:gActionId,badge:gBadge,latestTs:0,files:[]};groups.set(gKey,g);}
    const ts=recentFileTs(f);
    if(ts>g.latestTs)g.latestTs=ts;
    if(g.files.length<6)g.files.push(f);
  }
  const sortedGroups=[...groups.values()].sort((a,b)=>b.latestTs-a.latestTs).slice(0,8);
  const totalShown=sortedGroups.reduce((sum,g)=>sum+g.files.length,0);
  const isOpen=!libRecentCollapsed;
  const bodyHtml=isOpen?('<div class="lib-recent-grid">'+sortedGroups.map(g=>{
    const headerHtml=g.action
      ?'<button type="button" class="lib-recent-group-title" data-a="'+esc(g.action)+'" data-id="'+esc(g.actionId)+'" title="Mở bài: '+esc(g.title)+'"><span>'+esc(g.badge)+'</span> <strong>'+esc(g.title)+'</strong></button>'
      :'<div class="lib-recent-group-title static"><span>'+esc(g.badge)+'</span> <strong>'+esc(g.title)+'</strong></div>';
    const filesHtml=g.files.map(f=>{
      const ext=(String(f.ext||'').toUpperCase()||(f.kind||'FILE').slice(0,4));
      const dt=formatRecentDateLabel(f);
      const isSharedTag=f.shared?' shared':'';
      return '<button type="button" class="lib-recent-chip'+isSharedTag+'" data-a="file" data-id="'+esc(f.id)+'" title="'+esc(f.name)+(f.uploadedBy||f.userId?' · '+esc(formatUploaderName(f)):'')+(dt?' · '+dt:'')+'">'+
        '<span class="lib-recent-ext">'+esc(ext)+'</span>'+
        '<span class="lib-recent-fname">'+esc(f.name)+'</span>'+
        (dt?'<span class="lib-recent-date">'+esc(dt)+'</span>':'')+
      '</button>';
    }).join('');
    return '<div class="lib-recent-group">'+
      '<div class="lib-recent-group-head">'+headerHtml+'<span class="lib-recent-count">'+g.files.length+' tệp</span></div>'+
      (g.sub?'<div class="lib-recent-group-sub">'+esc(g.sub)+'</div>':'')+
      '<div class="lib-recent-chips">'+filesHtml+'</div>'+
    '</div>';
  }).join('')+'</div>'):'';
  return '<section class="card lib-recent-card">'+
    '<div class="lib-recent-head">'+
      '<div><strong>🆕 Tài liệu mới cập nhật</strong> <small class="muted">· '+totalShown+' tệp mới trong '+sortedGroups.length+' bài (truy cập nhanh)</small></div>'+
      '<button type="button" class="chip" data-a="toggleLibRecent">'+(isOpen?'Thu gọn ▲':'Mở rộng ▼')+'</button>'+
    '</div>'+
    bodyHtml+
  '</section>';
}

function renderLibraryResultsHtml(nq){
  const fileDocsOnly=[...sharedFiles.map(f=>({...f,shared:true})),...S.files];
  const basePool=(kind==='Bài soạn'||Boolean(nq)||Boolean(libTag))?allDocs():fileDocsOnly;
  const fByNid=new Map();
  if(nq){
    for(const f of fileDocsOnly){
      if(f.nid){
        if(!fByNid.has(f.nid))fByNid.set(f.nid,[]);
        fByNid.get(f.nid).push(f);
      }
    }
  }
  let items=basePool.filter(n=>{
    if(onlyShared&&!n.shared)return false;
    if(kind&&!matchesKindFilter(n,kind))return false;
    if(libSub&&n.sid!==libSub)return false;
    if(libTag&&!extractCleanTagList(n.tags).some(t=>normalize(t)===libTag))return false;
    if(!nq)return true;
    const code=extractCode(n);
    const linkedName=n.nid&&note(n.nid)?note(n.nid).name:'';
    if(normalize([n.name,code,'#'+code,sub(n.sid).name,topic(n.tid),linkedName,n.tags,n.kind,n.uploadedBy].join(' ')).includes(nq))return true;
    if(n.kind==='Bài soạn'&&(fByNid.get(n.id)||[]).some(f=>normalize([f.name,extractCode(f),f.tags,f.kind].join(' ')).includes(nq)))return true;
    return Boolean(n.body&&getNoteBodySearchText(n).includes(nq));
  });
  let max=Math.max(1,Math.ceil(items.length/12));pg=Math.min(pg,max-1);let slice=items.slice(pg*12,pg*12+12);
  const recentHtml=(!nq&&!libTag&&!kind)?renderRecentLibraryUpdatesHtml():'';
  return recentHtml+renderUnifiedOutlineSection(nq)+
    '<div class="spread section"><h2>Kho tài liệu ('+items.length+')</h2><div>'+btn('Lưới','grid','','chip '+(!list?'on':''))+btn('Danh sách','list','','chip '+(list?'on':''))+'</div></div>'+
    S.subjects.map(s=>{let a=slice.filter(n=>n.sid===s.id);return a.length?section(esc(s.icon)+' '+esc(s.name),'<small>'+items.filter(x=>x.sid===s.id).length+' mục</small>')+'<div class="shelf '+(list?'listview':'')+'">'+a.map(docCard).join('')+'</div>':''}).join('')+
    (!items.length?'<div class="card empty" style="text-align:center"><p>Không tìm thấy tài liệu phù hợp với bộ lọc hiện tại.</p>'+((onlyShared||kind||libSub||libTag||query)?'<div style="margin-top:10px">'+btn('✕ Xóa tất cả bộ lọc','clearLibFilters','','primary')+'</div>':'')+'</div>':'')+
    (items.length>12?'<div class="row section">'+(pg?btn('Trang trước','pagePrev'):'')+'<small>Trang '+(pg+1)+' / '+max+'</small>'+(pg<max-1?btn('Trang sau','pageNext'):'')+'</div>':'');
}
function library(){
  if(activeNote&&note(activeNote))return noteDetail(note(activeNote));
  const configured=isSbConfigured(getSbConfig());
  const topActions='<div class="lib-top-actions">'+
    btn('+ Bài học','addLesson','','lib-top-btn')+
    btn('+ Bài soạn','newNote','','lib-top-btn')+
    btn('📄 Từ Word','importWordNote','','lib-top-btn')+
    btn(ic('up')+' Tải tài liệu','upload','','primary lib-top-btn')+
  '</div>';
  const nq=normalize(query);
  const statusLabel=!configured?'○ Chưa cấu hình Supabase':(!currentUser?'○ Chưa đăng nhập thành viên':(sharedOnline?'● '+esc(getMemberName())+' · Đã đồng bộ '+sharedFiles.length+' tài liệu nhóm':'○ Đang kết nối Supabase…'));
  const kindButtons=[['','Tất cả'],...DOC_CATS.map(c=>[c.id,c.label]),['Bài soạn','Bài soạn']];
  return head('Thư viện & Bài soạn','Kho tài liệu nhóm, đề cương theo môn/chương và bài soạn Word trong cùng một nơi.',topActions)+
    '<div class="card"><div class="spread row" style="margin-bottom:10px"><span class="sync-pill '+((configured&&currentUser&&sharedOnline)?'':'off')+'">'+statusLabel+'</span><div class="row">'+(!configured?btn('Cấu hình Supabase','sbConfig','','chip'):(!currentUser?btn('Đăng nhập thành viên','openAuth','','chip primary'):btn('Tài khoản: '+esc(getMemberName()),'openAuth','','chip')+(getLocalUnsyncedFiles().length?btn('☁ Đẩy '+getLocalUnsyncedFiles().length+' tệp lên mây','pushLocalFiles','','chip primary'):'')+btn('↻ Đồng bộ','syncShared','','chip')))+'</div></div>'+
    '<input id="libQuery" type="search" aria-label="Tìm tài liệu" placeholder="Tìm tên bài, chương, tệp, #mã tag (vd: #NGOAI-05), người đăng…" value="'+esc(query)+'">'+
    '<div class="filters">'+btn('Tài liệu nhóm ('+sharedFiles.length+')'+(onlyShared?' ×':''),'toggleShared','','chip '+(onlyShared?'on':''))+kindButtons.map(([k,l])=>btn(l+(k&&kind===k?' ×':''),'kind',k,'chip '+((!k&&!kind&&!onlyShared&&!libTag)||(k&&kind===k)?'on':''))).join('')+((onlyShared||kind||libSub||libTag||query)?btn('✕ Bỏ bộ lọc','clearLibFilters','','chip filter-clear-btn'):'')+'</div>'+
    '<div class="filters">'+[['','Tất cả môn'],...pairs(S.subjects)].map(([id,t])=>btn(esc(t)+(id&&libSub===id?' ×':''),'libSub',id,'chip '+(libSub===id?'on':''))).join('')+'</div>'+
    (()=>{const usedTags=getUsedLibraryTags();return usedTags.length?'<div class="filters lib-tag-row"><span class="muted" style="font-size:12px;align-self:center">🏷 Tag:</span>'+usedTags.map(tg=>btn(esc(tg.label)+' ('+tg.count+')'+(libTag===tg.key?' ×':''),'libTag',tg.key,'chip '+(libTag===tg.key?'on':''))).join('')+'</div>':''})()+'</div>'+
    '<div id="libResultsWrap">'+renderLibraryResultsHtml(nq)+'</div>';
}
const readFile=f=>new Promise((ok,no)=>{let r=new FileReader();r.onload=()=>ok(r.result);r.onerror=()=>no(r.error);r.readAsDataURL(f)});
async function compressImage(file,maxW=900){try{const dataUrl=await readFile(file);const img=new Image();await new Promise((ok,no)=>{img.onload=ok;img.onerror=no;img.src=dataUrl});const scale=Math.min(1,maxW/Math.max(1,img.width));const c=document.createElement('canvas');c.width=Math.round(img.width*scale);c.height=Math.round(img.height*scale);c.getContext('2d').drawImage(img,0,0,c.width,c.height);return c.toDataURL('image/jpeg',0.85)}catch{return readFile(file)}}
async function fileObj(f,sid,tid,nid='',category=''){let ext=f.name.split('.').pop().toLowerCase(),k={pdf:'PDF',docx:'Word',pptx:'Slide',jpg:'Hình ảnh',jpeg:'Hình ảnh',png:'Hình ảnh'}[ext];if(!k)throw Error('Định dạng tệp chưa được hỗ trợ.');return {id:uid(),name:f.name,sid,tid,nid,kind:category||k,ext,updated:today(),data:await readFile(f)}}
function matchingDestinations(query) {
  const words=normalize(query).trim().split(/\s+/).filter(Boolean);
  if(!words.length)return [];
  const entries=[
    ...S.subjects.map(s=>({label:s.name,sid:s.id,kind:'Môn học'})),
    ...S.topics.map(t=>({label:t.name,sid:t.sid,tid:t.id,kind:'Chủ đề'})),
    ...S.notes.map(n=>({label:n.name,sid:n.sid,tid:n.tid,nid:n.id,kind:'Bài soạn'}))
  ];
  return entries.filter(x=>words.every(w=>normalize([x.label,sub(x.sid).name,x.tid?topic(x.tid):''].join(' ')).includes(w)))
    .sort((a,b)=>Number(normalize(b.label).includes(words.join(' ')))-Number(normalize(a.label).includes(words.join(' '))));
}

function setupUploadSearch(f) {
  const input=f.querySelector('#uploadSearch'), results=f.querySelector('#uploadMatches');
  let matches=[];
  function syncNotes(selected='') {
    f.nid.innerHTML=opts([['','Chưa liên kết'],...pairs(S.notes.filter(n=>n.sid===f.sid.value&&(n.tid||'')===f.tid.value))],selected);
  }
  syncNotes();
  input.oninput=()=>{
    matches=matchingDestinations(input.value);
    results.innerHTML=!input.value.trim()?'':matches.length?matches.map((entry,i)=>
      '<button type="button" class="agendaRow" data-destination="'+i+'"><span><b>'+esc(entry.label)+'</b><small>'+
      esc([entry.kind,entry.kind==='Môn học'?'':sub(entry.sid).name,entry.nid&&entry.tid?topic(entry.tid):''].filter(Boolean).join(' · '))+'</small></span></button>').join(''):
      '<small>Không tìm thấy môn, chủ đề hoặc bài soạn phù hợp.</small>';
  };
  results.onclick=e=>{
    const button=e.target.closest('[data-destination]');
    if(!button)return;
    const entry=matches[Number(button.dataset.destination)];
    f.sid.value=entry.sid;updateTopics(f);
    if(entry.tid!==undefined)f.tid.value=entry.tid||'';
    syncNotes(entry.nid||'');input.value='';results.innerHTML='';f.sid.focus();
  };
  f.addEventListener('change',e=>{
    if(e.target===f.sid){e.stopPropagation();updateTopics(f);syncNotes()}
    if(e.target===f.tid)syncNotes();
  });
}
function suggestDocCode(sid,nid,cat){
  const subMap={'bsnt26-ngoai':'NGOAI','bsnt26-san':'SAN','bsnt26-gp':'GP','bsnt26-hs':'HS','bsnt26-sl':'SL','bsnt26-dt':'DT'};
  const catMap={'Bộ môn':'BM','Tự soạn · AI':'AI','Khóa trước':'KT','Tham khảo':'GL','Bài soạn · Cá':'CA','Bài soạn · Bi':'BI','Bài soạn · LMD':'LMD','Bài soạn tại buổi học':'BH'};
  const pref=subMap[sid]||normalize(sub(sid).name).replace(/[^a-z0-9]/g,'').slice(0,4).toUpperCase()||'DOC';
  let num='00';
  if(nid){
    const m=String(nid).match(/-lesson-(\d+)$/);
    if(m)num=m[1].length<2?m[1].padStart(2,'0'):m[1];
    else{
      const idx=S.notes.filter(n=>n.sid===sid).findIndex(n=>n.id===nid);
      if(idx>=0)num=String(idx+1).padStart(2,'0');
    }
  }
  const suf=catMap[cat]||'TL';
  return pref+'-'+num+'-'+suf;
}
function bindAutoDocCode(formEl,catField,fillNow=true){
  const codeIn=formEl.elements.docCode, sidEl=formEl.elements.sid, tidEl=formEl.elements.tid, nidEl=formEl.elements.nid, catEl=formEl.elements[catField];
  const autoBtn=formEl.querySelector('#autoCodeBtn');
  if(!codeIn||!sidEl)return;
  let manual=false;
  const apply=(force=false)=>{
    if(!force&&manual&&codeIn.value.trim())return;
    codeIn.value=suggestDocCode(sidEl.value,nidEl?.value||'',catEl?.value||'');
  };
  codeIn.addEventListener('input',()=>{manual=Boolean(codeIn.value.trim())});
  [sidEl,tidEl,nidEl,catEl].forEach(el=>el&&el.addEventListener('change',()=>setTimeout(()=>apply(false),0)));
  if(autoBtn)autoBtn.onclick=()=>{manual=false;apply(true);toast('Đã tạo mã chuẩn: #'+codeIn.value)};
  if(fillNow&&!codeIn.value.trim())apply(true);
}
const UPLOAD_RULES_HTML='<details class="upload-rules-box"><summary>📋 Quy tắc phân loại &amp; gắn #Mã chuẩn (MÔN-STT-LOẠI)</summary><div class="rules-mini">'+
  '<div><b>📌 [Gốc] Bộ môn (BM):</b> Slide / Bài giảng Bộ môn (Ngoại) / TBL (Sản) — mở đối chiếu</div>'+
  '<div><b>🎓 Bài soạn Anh/Chị (KT):</b> Slide/Word bài soạn của anh chị khóa trước</div>'+
  '<div><b>🧭 Guideline · Tham khảo (GL):</b> Guideline (Tokyo, BCLC, ASCCP...), phác đồ, sách ngoại văn</div>'+
  '<div><b>✦ Tự soạn · AI (AI):</b> Bài nhóm tự soạn, ghi chép CBL, script thu âm AI</div>'+
  '<small class="muted">Mẫu tên file: <b>[STT] Tên bài - Nguồn/Năm</b> (vd: 17 Ung thu gan - Slide Bo mon 2026.pdf). Gõ <b>#NGOAI-17</b> trong Thư viện để tìm trọn bộ tài liệu của bài.</small>'+
  '</div></details>';
function upload(preset={}){
  if(typeof openBatchUploadModal==='function')return openBatchUploadModal(preset);
  if(!needSub())return;
  const client=getSbClient();
  if(client&&!currentUser){toast('Hãy đăng nhập tài khoản thành viên để tải tài liệu lên nhóm.');return authModal('login')}
  const initSid=preset.sid||S.subjects[0].id;
  const initTid=preset.tid||'';
  const initNid=preset.nid||'';
  const catOpts=[...DOC_CATS.map(c=>[c.id,c.full]),['','Theo định dạng tệp (PDF/Slide/Word/Ảnh)']];
  form('Tải tài liệu cho cả nhóm',
    '<p class="muted">Đăng bởi: <b>'+esc(getMemberName())+'</b></p>'+
    '<label>Tìm nhanh nơi gắn tài liệu<input type="search" id="uploadSearch" placeholder="Tìm môn học, chủ đề hoặc tên bài học…" autocomplete="off"></label><div id="uploadMatches" aria-live="polite"></div>'+
    subjectFields(initSid,initTid)+
    select('Gắn vào bài học / bài soạn','nid',[['','Chưa gắn bài cụ thể'],...pairs(S.notes.filter(n=>n.sid===initSid&&(!initTid||(n.tid||'')===initTid)))],initNid)+
    select('Phân loại nguồn tài liệu','category',catOpts,'Bộ môn')+
    '<div class="two"><label>Mã tài liệu (Tag mã)<div class="code-input-row"><input name="docCode" type="text" placeholder="NGOAI-17-BM"><button type="button" id="autoCodeBtn" class="chip" title="Tự sinh mã chuẩn">⚡ Tự tạo mã</button></div></label>'+field('Từ khóa / Tags (vd: CBL, Tokyo 2018)','tags')+'</div>'+UPLOAD_RULES_HTML+
    '<label>Ảnh bìa / ảnh nền thẻ tài liệu (tùy chọn)<input type="file" name="coverFile" accept="image/png,image/jpeg,image/webp"></label>'+
    '<label>Chọn tệp PDF, DOCX, PPTX, PNG hoặc JPG<input required multiple type="file" name="files" accept=".pdf,.docx,.pptx,.png,.jpg,.jpeg"></label>',
    async(v,f)=>{
      const who=getMemberName();
      const files=[...f.elements.files.files];
      const cfg=getSbConfig();
      const kindByExt={pdf:'PDF',docx:'Word',pptx:'Slide',jpg:'Hình ảnh',jpeg:'Hình ảnh',png:'Hình ảnh'};
      const cleanCode=String(v.docCode||'').trim().replace(/^#+/,'').toUpperCase();
      const rawTags=String(v.tags||'').trim();
      const mergedTags=cleanCode?(rawTags?(rawTags+' [#'+cleanCode+']'):'[#'+cleanCode+']'):rawTags;
      const cf=f.elements.coverFile?.files?.[0];
      let coverDataUrl=cf?await compressImage(cf,600):'';
      if(client&&currentUser){
        try{
          let coverUrl='';
          if(coverDataUrl){
            const cBlob=await (await fetch(coverDataUrl)).blob();
            const cPath=currentUser.id+'/covers/cover-'+uid()+'.jpg';
            const {error:cErr}=await client.storage.from(cfg.bucket).upload(cPath,cBlob,{contentType:'image/jpeg',upsert:false});
            if(!cErr){coverUrl=client.storage.from(cfg.bucket).getPublicUrl(cPath).data.publicUrl}
          }
          const inserted=[];
          for(const file of files){
            const ext=file.name.split('.').pop().toLowerCase();
            if(!kindByExt[ext])throw new Error('Định dạng tệp chưa được hỗ trợ.');
            const fileId='shared-'+uid();
            const storagePath=currentUser.id+'/'+fileId+'.'+ext;
            const {error:upErr}=await client.storage.from(cfg.bucket).upload(storagePath,file,{contentType:file.type||'application/octet-stream',upsert:false});
            if(upErr)throw upErr;
            const {data:pub}=client.storage.from(cfg.bucket).getPublicUrl(storagePath);
            const fullRow={id:fileId,user_id:currentUser.id,name:file.name.normalize('NFC'),storage_path:storagePath,public_url:pub.publicUrl,cover_url:coverUrl,doc_code:cleanCode,size:file.size,sid:v.sid,tid:v.tid||'',nid:v.nid||'',kind:v.category||kindByExt[ext],ext,tags:mergedTags,uploaded_by:who,updated:today()};
            let {data:dbRow,error:dbErr}=await client.from('shared_files').insert(fullRow).select().single();
            if(dbErr&&/column.*(cover_url|doc_code)/i.test(dbErr.message||'')){
              const {cover_url,doc_code,...fallbackRow}=fullRow;
              const retry=await client.from('shared_files').insert(fallbackRow).select().single();
              dbRow=retry.data;dbErr=retry.error;
            }
            if(dbErr)throw dbErr;
            inserted.push(mapSbRow(dbRow||fullRow));
          }
          for(const item of inserted){if(!sharedFiles.some(x=>x.id===item.id))sharedFiles.unshift(item)}
          sharedOnline=true;dlg.close();render();
          toast('Đã chia sẻ '+inserted.length+' tài liệu'+(v.nid?' vào bài học!':' lên nhóm!'));
          return;
        }catch(err){toast('Lỗi tải lên Supabase: '+(err.message||'thử lại sau'));return}
      }
      let arr=await Promise.all(files.map(file=>fileObj(file,v.sid,v.tid,v.nid,v.category)));
      S.files.push(...arr.map(x=>({...x,docCode:cleanCode,coverData:coverDataUrl,tags:mergedTags,uploadedBy:who})));
      await saved('Chưa cấu hình Supabase — đã lưu tạm trên thiết bị này');
    },'Tải lên');
  const formEl=dlg.querySelector('form');
  setupUploadSearch(formEl);
  if(initNid){formEl.nid.value=initNid}
  bindAutoDocCode(formEl,'category',true);
}
async function fileDetail(id){const sf=sharedFiles.find(x=>x.id===id);if(sf){if(typeof isGDriveStoredFile==='function'&&isGDriveStoredFile(sf)&&typeof openDriveFileViewer==='function')return openDriveFileViewer(sf);if(!sf.data){toast('Đang tải tài liệu từ Supabase…');const res=await fetch(sf.publicUrl);if(!res.ok)throw new Error('Không tải được tệp.');const blob=await res.blob();sf.data=await readFile(blob)}return openStoredFile(sf)}const f=S.files.find(x=>x.id===id);if(!f)return;if(typeof isGDriveStoredFile==='function'&&isGDriveStoredFile(f)&&typeof openDriveFileViewer==='function')return openDriveFileViewer(f);if(!f.data){if(f.pdfUrl){toast('Đang mở đề cương PDF…');const res=await fetch(f.pdfUrl);if(!res.ok)throw new Error('Không tải được tệp PDF.');const blob=await res.blob();return openStoredFile({...f,data:await readFile(blob)})}if(f.hasBlob){const bData=await loadFileBlob(f.id);if(bData)return openStoredFile({...f,data:bData})}}openStoredFile(f)}
function editFileForm(id){
  const isShared=sharedFiles.some(x=>x.id===id);
  const f=isShared?sharedFiles.find(x=>x.id===id):S.files.find(x=>x.id===id);
  if(!f)return;
  const initSid=f.sid||S.subjects[0]?.id||'';
  const initTid=f.tid||'';
  const initNid=f.nid||'';
  const currentCode=extractCode(f);
  const cleanTags=String(f.tags||'').replace(/\s*\[?#[A-Za-z0-9_-]{2,24}\]?/g,'').trim();
  const formatOpts=[
    ...DOC_CATS.map(c=>[c.id,c.full]),
    ...FILE_NOTE_KINDS.map(x=>[x.id,x.full]),
    ['PDF','PDF'],
    ['Slide','Slide (PPTX)'],
    ['Word','Word (DOCX)'],
    ['Hình ảnh','Hình ảnh (PNG/JPG)'],
    ['Tài liệu tham khảo','Tài liệu tham khảo']
  ];
  const curKind=formatOpts.some(([v])=>v===f.kind)?f.kind:'Bộ môn';
  const curCover=f.coverUrl||f.coverData||'';
  const quickTags=getQuickDocTags();
  const noteCatBtns=FILE_NOTE_KINDS.map(x=>'<button type="button" class="chip cat-pick-btn '+(curKind===x.id?'on':'')+'" data-catpick="'+esc(x.id)+'">'+(x.iconId?personalIconSvg(x.iconId)+'<span>'+esc('Bài soạn · '+x.label)+'</span>':esc(x.label))+'</button>').join('');
  const catQuickHtml='<div class="cat-quick-row"><span class="muted" style="font-size:12px;width:100%">Chọn nhanh phân loại nguồn:</span>'+DOC_CATS.map(c=>'<button type="button" class="chip cat-pick-btn '+(curKind===c.id?'on':'')+'" data-catpick="'+esc(c.id)+'">'+esc(c.label)+'</button>').join('')+noteCatBtns+'</div>';
  const personalTagHtml=PERSONAL_ICONS.map(ico=>'<button type="button" class="chip qtag-chip pi-qtag-chip '+ico.cls+' '+(hasTagInList(cleanTags,ico.label)?'on':'')+'" data-qtag="'+esc(ico.label)+'">'+personalIconSvg(ico.id)+'<span>'+esc(ico.label)+'</span></button>').join('');
  const qtagHtml='<div class="qtag-picker"><span class="muted" style="font-size:12px;display:block;margin-bottom:6px">Chạm để chọn / bỏ nhanh tag:</span><div class="filters" id="editQuickTags" style="margin:0">'+quickTags.map(t=>'<button type="button" class="chip qtag-chip '+(hasTagInList(cleanTags,t)?'on':'')+'" data-qtag="'+esc(t)+'">'+esc(t)+'</button>').join('')+'</div><span class="muted" style="font-size:12px;display:block;margin:10px 0 6px">Tag bài soạn cá nhân:</span><div class="filters" id="editPersonalTags" style="margin:0">'+personalTagHtml+'</div></div>';
  form('Cập nhật phân loại & thông tin tệp',
    field('Tên hiển thị','name',f.name,'text',true)+
    catQuickHtml+
    select('Phân loại / Định dạng hiển thị','kind',formatOpts,curKind)+
    '<label>Tìm nhanh môn / chủ đề / bài học để gắn lại<input type="search" id="uploadSearch" placeholder="Tìm môn học, chủ đề hoặc tên bài học…" autocomplete="off"></label><div id="uploadMatches" aria-live="polite"></div>'+
    subjectFields(initSid,initTid)+
    select('Gắn vào bài học / bài soạn','nid',[['','Chưa gắn bài cụ thể'],...pairs(S.notes.filter(n=>n.sid===initSid&&(!initTid||(n.tid||'')===initTid)))],initNid)+
    '<div class="two"><label>Mã tài liệu (Tag mã)<div class="code-input-row"><input name="docCode" type="text" value="'+esc(currentCode)+'" placeholder="NGOAI-17-BM"><button type="button" id="autoCodeBtn" class="chip" title="Tự sinh mã chuẩn">⚡ Tự tạo mã</button></div></label>'+field('Từ khóa / Tags','tags',cleanTags)+'</div>'+
    qtagHtml+UPLOAD_RULES_HTML+
    '<label>Đổi ảnh bìa / ảnh nền thẻ (tùy chọn)<input type="file" name="coverFile" accept="image/png,image/jpeg,image/webp"></label>'+
    (curCover?'<img class="poster-preview" src="'+esc(curCover)+'" alt="Ảnh bìa hiện tại"><label style="display:flex;align-items:center;gap:8px;font-weight:500"><input style="width:auto" type="checkbox" name="removeCover" value="1"> Xóa ảnh bìa hiện tại</label>':'')+
    field('Link Google Drive (dán để cập nhật hoặc chuyển tệp sang Drive, giải phóng Supabase)','driveLink',(typeof isGDriveUrl==='function'&&isGDriveUrl(f.publicUrl))?f.publicUrl:'','url',false),
    async(v,formNode)=>{
      const cleanName=String(v.name||f.name).trim().normalize('NFC');
      const cleanCode=String(v.docCode||'').trim().replace(/^#+/,'').toUpperCase();
      const rawTags=String(v.tags||'').trim();
      const mergedTags=cleanCode?(rawTags?(rawTags+' [#'+cleanCode+']'):'[#'+cleanCode+']'):rawTags;
      let finalNid=v.nid||'';
      let finalTid=v.tid||'';
      if(!finalNid){
        const autoNid=resolveLessonIdForFile({sid:v.sid,tid:finalTid,nid:'',docCode:cleanCode,tags:mergedTags});
        if(autoNid){
          finalNid=autoNid;
          const hitNote=note(autoNid);
          if(hitNote&&!finalTid&&hitNote.tid)finalTid=hitNote.tid;
        }
      }
      const cf=formNode.elements.coverFile?.files?.[0];
      let newCoverData=cf?await compressImage(cf,600):'';
      const newDriveLink=String(v.driveLink||'').trim();
      if(isShared){
        const client=getSbClient();
        const cfg=getSbConfig();
        if(!client||!currentUser)throw new Error('Hãy đăng nhập thành viên để cập nhật tài liệu nhóm.');
        let coverUrl=v.removeCover?'':(f.coverUrl||'');
        if(newCoverData){
          const cBlob=await (await fetch(newCoverData)).blob();
          const cPath=currentUser.id+'/covers/cover-'+uid()+'.jpg';
          const {error:cErr}=await client.storage.from(cfg.bucket).upload(cPath,cBlob,{contentType:'image/jpeg',upsert:false});
          if(!cErr){coverUrl=client.storage.from(cfg.bucket).getPublicUrl(cPath).data.publicUrl}
        }
        const patch={name:cleanName,kind:v.kind,sid:v.sid,tid:finalTid,nid:finalNid,tags:mergedTags,doc_code:cleanCode,cover_url:coverUrl,updated:today()};
        const oldNonDrivePath=(f.storagePath&&!String(f.storagePath).startsWith('gdrive:'))?f.storagePath:'';
        if(newDriveLink&&/^https?:\/\//i.test(newDriveLink)){
          const did=typeof extractGDriveId==='function'?extractGDriveId(newDriveLink):'';
          patch.public_url=(typeof gdriveViewUrl==='function'&&did)?gdriveViewUrl(newDriveLink):newDriveLink;
          patch.storage_path=did?('gdrive:'+did):('gdrive-link:'+f.id);
        }
        let {data:dbRow,error:dbErr}=await client.from('shared_files').update(patch).eq('id',id).select().single();
        if(dbErr&&/column.*(cover_url|doc_code)/i.test(dbErr.message||'')){
          const {cover_url,doc_code,...fallbackPatch}=patch;
          const retry=await client.from('shared_files').update(fallbackPatch).eq('id',id).select().single();
          dbRow=retry.data;dbErr=retry.error;
        }
        if(dbErr)throw dbErr;
        if(!dbRow)throw new Error('Không cập nhật được trên Supabase (hãy chạy lệnh SQL cấp quyền UPDATE cho bảng shared_files).');
        if(newDriveLink&&oldNonDrivePath){
          try{await client.storage.from(cfg.bucket).remove([oldNonDrivePath])}catch{}
        }
        const idx=sharedFiles.findIndex(x=>x.id===id);
        if(idx>=0)sharedFiles[idx]={...mapSbRow(dbRow),data:newDriveLink?null:f.data};
        invalidateLessonFilesIndex();
        const newRole=fileNoteRole({kind:v.kind,tags:mergedTags});
        if(finalNid){
          if(typeof expandedLessonBars!=='undefined')expandedLessonBars.add(finalNid);
          if(newRole){
            if(typeof openLessonDrawers!=='undefined')openLessonDrawers.set(finalNid,'personal');
            if(newRole.type==='personal'&&typeof openPersonalPopdowns!=='undefined')openPersonalPopdowns.add(finalNid+'::'+newRole.iconId);
          }else if(typeof openLessonDrawers!=='undefined'){
            openLessonDrawers.set(finalNid,'files');
          }
        }
        dlg.close();render();askSyncAfterSave('Đã cập nhật phân loại cho "'+cleanName+'".');
        return;
      }
      f.name=cleanName;f.kind=v.kind;f.sid=v.sid;f.tid=finalTid;f.nid=finalNid;f.docCode=cleanCode;f.tags=mergedTags;f.updated=today();
      if(v.removeCover)f.coverData='';
      if(newCoverData)f.coverData=newCoverData;
      invalidateLessonFilesIndex();
      const newRole=fileNoteRole({kind:v.kind,tags:mergedTags});
      if(finalNid){
        if(typeof expandedLessonBars!=='undefined')expandedLessonBars.add(finalNid);
        if(newRole){
          if(typeof openLessonDrawers!=='undefined')openLessonDrawers.set(finalNid,'personal');
          if(newRole.type==='personal'&&typeof openPersonalPopdowns!=='undefined')openPersonalPopdowns.add(finalNid+'::'+newRole.iconId);
        }else if(typeof openLessonDrawers!=='undefined'){
          openLessonDrawers.set(finalNid,'files');
        }
      }
      await saved('Đã cập nhật phân loại tài liệu!');askSyncAfterSave('Đã cập nhật phân loại cho "'+cleanName+'".');
    },'Lưu thay đổi');
  const formEl=dlg.querySelector('form');
  setupUploadSearch(formEl);
  if(initNid)formEl.nid.value=initNid;
  bindAutoDocCode(formEl,'kind',!currentCode);
  const syncCatBtns=()=>formEl.querySelectorAll('[data-catpick]').forEach(b=>b.classList.toggle('on',b.dataset.catpick===formEl.kind.value));
  formEl.querySelectorAll('[data-catpick]').forEach(b=>b.onclick=()=>{formEl.kind.value=b.dataset.catpick;syncCatBtns();formEl.kind.dispatchEvent(new Event('change'))});
  formEl.kind.addEventListener('change',syncCatBtns);
  const syncTagBtns=()=>formEl.querySelectorAll('[data-qtag]').forEach(b=>b.classList.toggle('on',hasTagInList(formEl.tags.value,b.dataset.qtag)));
  formEl.querySelectorAll('[data-qtag]').forEach(b=>b.onclick=()=>{formEl.tags.value=toggleTagInList(formEl.tags.value,b.dataset.qtag);syncTagBtns()});
  formEl.tags.addEventListener('input',syncTagBtns);
}

function subjectForm(id){let s=sub(id);form(id?'Sửa môn học':'Tạo môn học',field('Tên môn','name',id?s.name:'','text',true)+field('Màu nhận diện','color',s.color,'color')+field('Biểu tượng','icon',s.icon,'text',true),async v=>{if(id)Object.assign(s,v);else S.subjects.push({...v,id:uid()});await saved()})}
function topicForm(sid,id){let t=S.topics.find(t=>t.id===id);form(id?'Sửa chủ đề':'Tạo chủ đề',field('Tên chủ đề','name',t?.name,'text',true),async v=>{if(t)t.name=v.name;else S.topics.push({...v,id:uid(),sid});await saved()})}
function notesPage(){if(activeNote&&note(activeNote))return noteDetail(note(activeNote));const heading=head('Bài soạn của tôi','Ôn thi bác sĩ nội trú theo đề cương năm 2026.',btn('+ Viết bài soạn','newNote','','primary'))+'<div class="filters">'+btn('Theo đề cương','notesMode','syllabus','chip '+(notesMode==='syllabus'?'on':''))+btn('Quản lý tất cả bài','notesMode','all','chip '+(notesMode==='all'?'on':''))+'</div>';if(notesMode==='syllabus')return heading+outlineNotesPage();return heading+btn('+ Tạo môn học','newSubject')+S.subjects.map(s=>section(esc(s.icon)+' '+esc(s.name),'<div>'+btn('Chủ đề mới','newTopic',s.id,'link')+btn('Sửa môn','editSubject',s.id,'link')+btn('Xóa môn','delSubject',s.id,'link')+'</div>')+'<div class="card">'+S.topics.filter(t=>t.sid===s.id).map(t=>'<details><summary><b>'+esc(t.name)+'</b> <small> · '+S.notes.filter(n=>n.tid===t.id).length+' bài soạn</small></summary><div class="filters">'+btn('Sửa','editTopic',t.id,'link')+btn('Đưa lên','moveTopic',t.id,'link')+btn('Xóa','delTopic',t.id,'link')+'</div>'+S.notes.filter(n=>n.tid===t.id).map(n=>btn(esc(n.name),'note',n.id,'agendaRow')).join('')+'</details>').join('')+S.notes.filter(n=>n.sid===s.id&&!n.tid).map(n=>btn(esc(n.name),'note',n.id,'agendaRow')).join('')+'</div>').join('')}
function clean(html){let template=document.createElement('template');template.innerHTML=html;let allowed=new Set('P BR DIV B STRONG I EM U MARK SPAN H2 H3 UL OL LI TABLE TBODY TR TD TH INPUT IMG A PRE CODE SUB SUP'.split(' '));for(let el of [...template.content.querySelectorAll('*')]){if(!allowed.has(el.tagName)){el.replaceWith(document.createTextNode(el.textContent));continue}let href=el.getAttribute('href')||'',src=el.getAttribute('src')||'',checked=el.hasAttribute('checked'),style=el.style.backgroundColor;for(let attr of [...el.attributes])el.removeAttribute(attr.name);if(el.tagName==='A'&&/^https?:\/\//i.test(href)){el.href=href;el.target='_blank';el.rel='noopener noreferrer'}if(el.tagName==='IMG'&&/^data:image\/(png|jpeg|gif|webp);base64,/i.test(src))el.src=src;if(el.tagName==='INPUT'){el.type='checkbox';if(checked)el.setAttribute('checked','')}if(el.tagName==='SPAN'&&style)el.style.backgroundColor=style}return template.innerHTML}
function noteForm(n={}){if(typeof openNotionNoteEditor==='function')return openNotionNoteEditor(n);if(!needSub())return;let sid=n.sid||S.subjects[0].id;form(n.id?'Chỉnh sửa bài soạn':'Viết bài soạn','<div class="note-meta-grid">'+field('Tên bài soạn','name',n.name,'text',true)+select('Môn học','sid',pairs(S.subjects),sid)+select('Chủ đề','tid',pairs(S.topics.filter(t=>t.sid===sid)),n.tid)+field('Tags','tags',n.tags)+'</div><div class="editbar note-editbar">'+Object.entries({h:'Tiêu đề',bold:'Đậm',italic:'Nghiêng',underline:'Gạch dưới',mark:'Tô sáng',insertUnorderedList:'Danh sách',table:'Bảng',check:'Checklist',link:'Liên kết',code:'Code',image:'🖼 Thêm ảnh'}).map(([k,l])=>btn(l,'format',k,k==='image'?'img-add-btn':'')).join('')+'</div><div id="editor" contenteditable="true" role="textbox" aria-label="Nội dung bài soạn" data-placeholder="Soạn nội dung bài học, dán ảnh chụp (Ctrl+V) hoặc bấm 🖼 Thêm ảnh…">'+clean(n.body||'')+'</div><input hidden style="display:none" type="file" id="inlineImage" accept="image/*" multiple><label class="note-attach-row"><span>Tệp đính kèm</span><input name="attachments" type="file" multiple accept=".pdf,.docx,.pptx,.png,.jpeg,.jpg"></label>',async(v,f)=>{let id=n.id||uid();let files=await Promise.all([...f.attachments.files].map(file=>fileObj(file,v.sid,v.tid,id)));delete v.attachments;let data={...v,id,body:clean($('#editor').innerHTML),updated:today()};if(n.id)Object.assign(n,data);else{S.notes.push({...data,created:today(),step:0,mastery:0,due:''});if(n._linkEventId){const ev=eventBy(n._linkEventId);if(ev)ev.nid=id}}for(let file of S.files.filter(x=>x.nid===id))Object.assign(file,{sid:v.sid,tid:v.tid});S.files.push(...files);activeNote=id;await saved();go('notes')});dlg.classList.add('fullscreen-dialog');dlg.querySelector('.editbar').onmousedown=e=>e.preventDefault();$('#inlineImage').onchange=async e=>{await insertEditorImages($('#editor'),[...e.target.files]);e.target.value=''};bindRichImagePaste($('#editor'));bindWordEditorShortcuts($('#editor'))}
function format(k){$('#editor').focus();let cmds={h:['formatBlock','h3'],code:['formatBlock','pre'],mark:['hiliteColor','#ffeb98'],table:['insertHTML','<table><tr><th>Tiêu đề</th><th>Nội dung</th></tr><tr><td>…</td><td>…</td></tr></table><p><br></p>'],check:['insertHTML','<p><input type="checkbox"> Mục cần làm</p>']};if(k==='image')return $('#inlineImage').click();if(k==='link'){let url=prompt('Địa chỉ liên kết https://');if(/^https?:\/\//i.test(url||''))document.execCommand('createLink',false,url);return}let [cmd,val]=cmds[k]||[k,null];document.execCommand(cmd,false,val)}
function noteDetail(n){
  const pInfo=parsePersonalNoteId(n.id);
  const sLessonId=parseSessionNoteId(n.id);
  const parentLesson=pInfo?note(pInfo.lessonId):(sLessonId?note(sLessonId):null);
  const targetLessonId=pInfo?pInfo.lessonId:(sLessonId||n.id);
  const attached=filesForNote(targetLessonId);
  const bodyHtml=typeof renderNoteBodyWithAnchors==='function'?renderNoteBodyWithAnchors(n):clean(n.body);
  const headings=typeof extractNoteHeadings==='function'?extractNoteHeadings(n):[];
  const st=typeof getNoteStats==='function'&&Array.isArray(n.blocks)&&n.blocks.length?getNoteStats(n.blocks):null;
  const pct=st&&st.todos?Math.round(st.todosDone*100/st.todos):0;
  const syncBadge=typeof sharedNotesOnline!=='undefined'&&sharedNotesOnline?'<span class="sync-pill">● Đã đồng bộ nhóm'+(n.updatedBy?' · '+esc(n.updatedBy):'')+'</span>':'';
  const pBadge=pInfo?'<span class="pi-chip '+personalIconMeta(pInfo.iconId).cls+'">'+personalIconSvg(pInfo.iconId)+' Bài soạn cá nhân · '+esc(personalIconMeta(pInfo.iconId).label)+'</span>':(sLessonId?'<span class="badge">📝 Bài soạn tại buổi học</span>':'');
  const linkedLessonObjs=(Array.isArray(n.nids)?n.nids:[]).map(id=>note(id)).filter(x=>x&&x.id!==n.id&&x.id!==targetLessonId);
  const linkedLessonsBar=linkedLessonObjs.length?('<div class="filters" style="margin:0 0 10px"><span class="muted" style="font-size:12.5px;align-self:center">🔗 Liên kết với bài:</span>'+linkedLessonObjs.map(ln=>'<button type="button" class="chip" data-a="note" data-id="'+esc(ln.id)+'">'+esc(ln.name)+'</button>').join('')+'</div>'):'';
  const personalBar=(!pInfo&&!sLessonId)?('<div class="filters" style="margin:0 0 12px"><span class="muted" style="font-size:12.5px;align-self:center">✍ Bài soạn cá nhân:</span>'+PERSONAL_ICONS.map(ico=>{const list=personalNotesForLessonByIcon(n.id,ico.id);const fList=personalFilesForLessonByIcon(n.id,ico.id);if(!list.length&&!fList.length)return '<button type="button" class="chip pi-add-pill" data-a="newPersonalNote" data-id="'+esc(n.id+'::'+ico.id)+'">'+personalIconSvg(ico.id)+' + '+esc(ico.label)+'</button>';return '<span class="pi-group-wrap">'+list.map(pn=>'<button type="button" class="pi-chip '+ico.cls+'" data-a="note" data-id="'+esc(pn.id)+'" title="'+esc(pn.name)+'">'+personalIconSvg(ico.id)+' '+esc(list.length+fList.length>1?(ico.label+' · '+pn.name):ico.label)+(list.length===1&&!fList.length&&pn.updatedBy?' · '+esc(pn.updatedBy):'')+'</button>').join('')+fList.map(pf=>'<button type="button" class="pi-chip '+ico.cls+'" data-a="file" data-id="'+esc(pf.id)+'" title="'+esc(pf.name)+'">'+personalIconSvg(ico.id)+' <span class="clip-meta">'+ic('clip')+'</span> '+esc(pf.name)+'</button>').join('')+'<button type="button" class="chip pi-add-extra" data-a="newPersonalNoteExtra" data-id="'+esc(n.id+'::'+ico.id)+'" title="Tạo thêm bài soạn mới cho '+esc(ico.label)+'">+</button></span>'}).join('')+'<button type="button" class="chip" data-a="openSessionNote" data-id="'+esc(n.id)+'">📝 Bài soạn tại buổi học</button>'+sessionFilesForLesson(n.id).map(sf=>'<button type="button" class="chip" data-a="file" data-id="'+esc(sf.id)+'" title="'+esc(sf.name)+'">📝 <span class="clip-meta">'+ic('clip')+'</span> '+esc(sf.name)+'</button>').join('')+'</div>'):(sLessonId?('<div class="filters" style="margin:0 0 12px"><span class="muted" style="font-size:12.5px;align-self:center">Chuyển thành bài cá nhân:</span>'+PERSONAL_ICONS.map(ico=>'<button type="button" class="chip pi-add-pill" data-a="convertSessionToPersonal" data-id="'+esc(n.id+'||'+sLessonId+'||'+ico.id)+'">'+personalIconSvg(ico.id)+' '+esc(ico.label)+'</button>').join('')+'</div>'):'');
  const tocPanel='<aside class="card nb-toc-panel"><div class="nb-toc-head"><span>☰ MỤC LỤC BÀI SOẠN</span><small>'+headings.length+' mục</small></div>'+(typeof renderTocTreeHtml==='function'?renderTocTreeHtml(headings,0,'view'):'')+'<div class="nb-toc-meta"><div>Cập nhật: <b>'+fmt(n.updated)+'</b>'+(n.updatedBy?' · '+esc(n.updatedBy):'')+'</div><div>'+(n.learned?'✓ Đã học':'Đang học')+' · Thành thạo <b>'+n.mastery+'%</b> · <span class="clip-meta">'+ic('clip')+' '+attached.length+' tệp</span></div>'+(st&&st.todos?'<div style="margin-top:6px">Checklist: <b>'+st.todosDone+'/'+st.todos+'</b> ('+pct+'%)'+progress(pct)+'</div>':'')+(n.tags?'<small class="muted" style="display:block;margin-top:4px">'+esc(n.tags)+'</small>':'')+'</div></aside>';
  const attachSection=section('Tài liệu gắn với bài học này ('+attached.length+')',btn(ic('up')+' Tải tài liệu vào bài này','uploadForNote',targetLessonId,'primary'))+
    (attached.length?'<div class="shelf compact">'+attached.map(docCard).join('')+'</div>':'<div class="card">'+empty('Chưa có tài liệu nào được gắn vào bài học này. Bấm “Tải tài liệu vào bài này” để thêm bài tự soạn, tài liệu khóa trước hoặc file bộ môn.')+'</div>');
  return '<div class="row" style="gap:10px">'+btn('‹ Quay lại Thư viện','allNotes','','link')+(parentLesson?btn('‹ Về bài: '+esc(parentLesson.name),'note',parentLesson.id,'link'):'')+'</div>'+
    '<div class="head"><p>'+esc(sub(n.sid).name)+' / '+esc(topic(n.tid))+'</p><div class="spread row"><h1>'+esc(n.name)+'</h1><div class="row">'+pBadge+syncBadge+'</div></div></div>'+
    '<div class="filters" style="margin-bottom:10px">'+btn('✦ Soạn bài (Word)','editNote',n.id,'primary')+btn('Đánh dấu đã học','learn',n.id)+btn('Lên lịch ôn tập','schedule',n.id)+btn(ic('cal')+' Lên lịch học','linkCal',n.id,'primary')+btn('🗑 Xóa bài','delNote',n.id,'danger-btn')+'<span class="nb-fs-ctrl" title="Chỉnh cỡ chữ bài soạn"><button type="button" class="chip" data-a="noteFontDec">A−</button><button type="button" class="chip nb-fs-val nb-fs-pick" data-a="noteFontMenu" title="Chọn cỡ chữ bài soạn"><span data-nb-fontsize-lbl>'+getNoteFontSize()+'px</span> ▾</button><button type="button" class="chip" data-a="noteFontInc">A+</button></span></div>'+
    linkedLessonsBar+personalBar+
    '<div class="note-toc-layout">'+tocPanel+'<article class="card notecontent">'+bodyHtml+(n.sourceFile&&S.files.some(f=>f.id===n.sourceFile)?'<div class="filters">'+btn(ic('book')+' Mở đề cương PDF','file',n.sourceFile)+'</div>':'')+'</article></div>'+
    attachSection+(typeof renderLessonQuestionsPanelHtml==='function'?renderLessonQuestionsPanelHtml(targetLessonId,'💬 Thắc mắc bài học'):'')+(typeof renderNoteQuizzesSection==='function'?renderNoteQuizzesSection(parentLesson||n):'');
}
function reviewPage(){if(typeof renderQuizReviewPage==='function')return renderQuizReviewPage();let queue=due(),n=note(reviewId);return head('Trung tâm ôn tập','Tự nhớ lại nội dung trước khi đối chiếu với bài soạn.')+(n?'<article class="card"><span class="badge">'+esc(sub(n.sid).name)+'</span><h2>'+esc(n.name)+'</h2><p>Hãy trình bày các ý chính của bài bằng lời của bạn.</p>'+(showAnswer?'<div class="notecontent section">'+clean(n.body)+'</div><div class="filters">'+['Chưa nhớ','Khó','Tốt','Rất tốt'].map((x,i)=>btn(x,'rate',i)).join('')+'</div>':btn('Xem bài soạn','answer','','primary'))+'</article>':'')+section('Đến hạn ôn tập · '+queue.length)+'<div class="card">'+(queue.map(n=>btn('<span><b>'+esc(n.name)+'</b><small>'+esc(sub(n.sid).name)+' · '+fmt(n.due)+'</small></span>','reviewOne',n.id,'agendaRow')).join('')||empty('Bạn đã hoàn thành các bài đến hạn.'))+'</div>'+section('Lịch ôn tiếp theo')+'<div class="card">'+(S.notes.filter(n=>n.due>today()).sort((a,b)=>a.due.localeCompare(b.due)).slice(0,10).map(n=>btn(esc(n.name)+' · '+fmt(n.due),'schedule',n.id,'agendaRow')).join('')||empty('Chưa có bài lên lịch.'))+'</div>'}
function rate(i){let n=note(reviewId);let step=i===0?0:i===1?Math.max(0,n.step-1):Math.min(S.intervals.length-1,n.step+(i===3?2:1));n.step=step;n.mastery=[0,35,75,100][i];n.learned=i>=2;n.due=plus(today(),S.intervals[step]);n._progUpdatedAtMs=Date.now();S.reviews.push({id:uid(),nid:n.id,date:today(),rating:i,demo:n.demo});if(typeof scheduleStudyStateSync==='function')scheduleStudyStateSync();reviewId=due()[0]?.id||'';showAnswer=false;return saved('Đã cập nhật lịch ôn')}
function schedule(n){form('Lên lịch ôn tập',field('Ngày ôn tiếp theo','date',n.due||plus(today(),S.intervals[0]),'date',true),async v=>{n.due=v.date;n._progUpdatedAtMs=Date.now();if(typeof scheduleStudyStateSync==='function')scheduleStudyStateSync();await saved()})}
const sum=a=>a.reduce((x,s)=>x+s.minutes,0), progress=n=>'<div class="bar"><i style="width:'+n+'%"></i></div>';
function stats(){let total=sum(S.sessions),days=Array.from({length:30},(_,i)=>plus(today(),i-29)),values=days.map(d=>sum(S.sessions.filter(s=>s.date===d))),max=Math.max(1,...values),master=t=>{let ns=S.notes.filter(n=>n.tid===t.id);return ns.length?Math.round(ns.reduce((a,n)=>a+n.mastery,0)/ns.length):0},week=Array.from({length:7},(_,i)=>sum(S.sessions.filter(s=>s.date===plus(monday(today()),i))));return head('Tiến độ học tập','Theo dõi thời gian học, kết quả theo môn và mức độ thành thạo.')+'<div class="kpis">'+[['Tổng giờ học',minutes(total)],['Chuỗi ngày liên tiếp',streak()],['Bài soạn',S.notes.length],['Chủ đề hoàn thành',S.topics.filter(t=>master(t)===100).length],['Nhiệm vụ còn lại',S.events.filter(e=>e.status!=='Đã hoàn thành').length],['Bài đến hạn ôn',due().length]].map(([l,v])=>'<div class="card"><small>'+l+'</small><strong>'+v+'</strong></div>').join('')+'</div>'+section('Thời gian học')+'<div class="layout"><article class="card"><h3>Xu hướng 30 ngày</h3><small>Phút học mỗi ngày · cao nhất '+max+' phút</small><svg viewBox="0 0 300 100" class="chart" preserveAspectRatio="none" role="img" aria-label="Biểu đồ thời gian học 30 ngày"><polyline fill="none" stroke="#4773bd" stroke-width="2" points="'+values.map((v,i)=>i*300/29+','+(95-85*v/max)).join(' ')+'"/></svg><small>'+fmt(days[0])+' — '+fmt(today())+'</small></article><article class="card"><h3>Phân bố tuần này</h3><div class="hist">'+week.map((v,i)=>'<div><small>'+v+'</small><i style="height:'+v/Math.max(1,...week)*64+'px"></i><small>'+['T2','T3','T4','T5','T6','T7','CN'][i]+'</small></div>').join('')+'</div></article></div>'+section('Nhật ký 30 ngày')+'<div class="card heat">'+days.map((d,i)=>'<i title="'+fmt(d)+' · '+values[i]+' phút" style="background:rgba(45,134,108,'+(.08+.92*values[i]/max)+')"></i>').join('')+'</div>'+section('Kết quả theo môn')+'<div class="detail"><div class="card"><h3>Tiến độ môn học</h3>'+S.subjects.map(s=>{let es=S.events.filter(e=>e.sid===s.id),count=es.filter(e=>e.status==='Đã hoàn thành').length;return '<p>'+esc(s.name)+' · '+count+'/'+es.length+' buổi</p>'+progress(es.length?count*100/es.length:0)}).join('')+'</div><div class="card"><h3>Mức độ thành thạo</h3>'+S.topics.map(t=>'<small>'+esc(t.name)+' · '+master(t)+'%</small>'+progress(master(t))).join('')+'</div></div>'}
function settings(){const cfg=getSbConfig();const gdOn=typeof isGDriveConfigured==='function'&&isGDriveConfigured();const ssTxt=typeof studySyncMissingTables!=='undefined'&&studySyncMissingTables?'Chưa tạo bảng (chạy mục 12 SQL)':(typeof studySyncOnline!=='undefined'&&studySyncOnline?'Đã đồng bộ':'Chờ kết nối');const dispName=getMemberName();const fullName=currentUser?.fullName||getLocalFullName()||'';return head('Cài đặt','Quản lý tài khoản thành viên, họ tên hiển thị, kết nối Supabase, Google Drive nhóm và dữ liệu cá nhân.')+'<div class="card"><h3>Thành viên &amp; Chia sẻ nhóm (Supabase + Google Drive)</h3><p>'+(currentUser?'Đang đăng nhập: <b>'+esc(fullName)+'</b>'+(dispName&&dispName!==fullName?' · Hiện diện trên web: <b>'+esc(dispName)+'</b>':' · Hiện diện: <b>'+esc(dispName)+'</b>')+' ('+esc(currentUser.email)+')':'Chưa đăng nhập · Tên hiện diện cục bộ: <b>'+esc(dispName)+'</b>')+' · Supabase: <b>'+(sharedOnline?'Đã đồng bộ ('+sharedFiles.length+' tài liệu nhóm)':(isSbConfigured(cfg)?'Chưa kết nối hoặc chưa đăng nhập':'Chưa cấu hình'))+'</b> · Lịch &amp; tiến độ: <b>'+ssTxt+'</b> · Google Drive: <b>'+(gdOn?'● Đã kết nối (0 MB Supabase Storage)':'○ Chưa gắn Bridge')+'</b></p><div class="filters">'+btn(currentUser?'Tài khoản / Đăng xuất':'Đăng nhập / Đăng ký','openAuth')+btn('✎ Chỉnh họ tên / tên hiện diện','editDisplayName','','primary')+btn('☁ Cấu hình Google Drive','gdriveConfig','',gdOn?'':'primary')+btn('Cấu hình Supabase','sbConfig')+btn('Cấu hình Gemini AI','geminiConfig')+btn('↻ Đồng bộ ngay','syncShared')+'</div>'+section('Giao diện')+'<div>'+btn(S.dark?'Chuyển sang giao diện sáng':'Chuyển sang giao diện tối','dark')+'</div>'+section('Khoảng cách ôn tập')+'<p>'+S.intervals.join(' · ')+' ngày</p>'+btn('Điều chỉnh','intervals')+section('Dữ liệu cá nhân')+'<p>Bài soạn, lịch học và tiến độ cá nhân lưu trên trình duyệt này. Tài liệu nhóm lưu trên Google Drive / Supabase.</p><div class="filters">'+btn('Xuất bản sao JSON','export')+btn('Nhập bản sao JSON','import')+btn('Xóa dữ liệu mẫu','clearDemo')+'</div></div>'}
function render(){let p=location.hash.slice(1);if(p==='notes'){p='lib';libTab='notes'}page=pages[p]?p:'home';document.body.classList.toggle('dark',S.dark);$('#nav').innerHTML=Object.entries(pages).map(([k,l])=>'<a class="'+(page===k?'on':'')+'" href="#'+k+'">'+ic(k)+l+'</a>').join('');app.innerHTML=({home,cal:calendar,lib:library,review:reviewPage,stats,settings})[page]();if(page==='review'&&typeof bindQuizTakeEditors==='function')bindQuizTakeEditors();if(page==='lib'&&activeNote&&typeof bindNoteViewScrollSpy==='function')bindNoteViewScrollSpy();clearInterval(timer);if(page==='home'){clock();timer=setInterval(()=>{if($('#count')&&!upcoming().length)render();else clock()},1000)}}
function removeItem(key,id){let x=S[key].find(a=>a.id===id);if(!x)return;if(key==='subjects'&&['notes','files','events','topics','sessions'].some(k=>S[k].some(t=>t.sid===id)))return toast('Môn đang chứa dữ liệu. Hãy chuyển hoặc xóa nội dung trước.');if(!confirm('Xóa “'+x.name+'”?'))return;S[key]=S[key].filter(t=>t.id!==id);if(key==='topics')for(let k of ['notes','files','events'])S[k].filter(n=>n.tid===id).forEach(n=>n.tid='');if(key==='notes'){for(let k of ['files','events'])S[k].filter(a=>a.nid===id).forEach(a=>a.nid='');S.reviews=S.reviews.filter(r=>r.nid!==id);activeNote='';if(typeof scheduleStudyStateSync==='function')scheduleStudyStateSync()}if(key==='events'&&typeof deleteUserEvent==='function')deleteUserEvent(id).catch(()=>{});return saved('Đã xóa')}
async function convertSessionNoteToPersonal(noteId,lessonId,iconId){
  const sn=note(noteId);if(!sn)return false;
  const ico=personalIconMeta(iconId);
  const baseId='pnote::'+lessonId+'::'+ico.id;
  const existingWritten=S.notes.find(x=>x.id===baseId&&x!==sn&&hasWrittenNote(x));
  const newId=existingWritten?(baseId+'::'+Math.random().toString(36).slice(2,7)):baseId;
  if(!existingWritten){
    S.notes=S.notes.filter(x=>!(x.id===baseId&&x!==sn));
  }
  const oldId=sn.id;
  sn.id=newId;
  if(String(sn.name||'').endsWith(' · Bài soạn tại buổi học')){
    sn.name=sn.name.replace(/ · Bài soạn tại buổi học$/,' · '+ico.label);
  }
  if(typeof hasTagInList==='function'&&typeof toggleTagInList==='function'&&!hasTagInList(sn.tags||'',ico.label)){
    sn.tags=toggleTagInList(sn.tags||'',ico.label);
  }
  sn.updated=today();
  sn.updatedAtMs=Date.now();
  if(typeof getMemberName==='function')sn.updatedBy=getMemberName();
  if(activeNote===oldId)activeNote=newId;
  for(const k of ['files','events'])S[k].filter(a=>a.nid===oldId).forEach(a=>a.nid=newId);
  S.reviews.filter(r=>r.nid===oldId).forEach(r=>r.nid=newId);
  if(typeof openPersonalPopdowns!=='undefined')openPersonalPopdowns.add(lessonId+'::'+ico.id);
  await persist();
  const client=getSbClient();
  if(client&&currentUser){
    try{await client.from('shared_notes').delete().eq('id',oldId)}catch{}
    if(typeof pushNoteToCloud==='function'){try{await pushNoteToCloud(sn,true)}catch{}}
  }
  if(typeof updateLessonRowDom==='function'&&page==='lib'&&!activeNote)updateLessonRowDom(lessonId);
  else render();
  toast('Đã chuyển sang bài soạn cá nhân ('+ico.label+')');
  return true;
}
function removedSyllabusLessonsForSub(sid){
  const removed=new Set(Array.isArray(S.removedLessonIds)?S.removedLessonIds.filter(Boolean):[]);
  if(!removed.size||typeof syllabi==='undefined')return [];
  const out=[];
  for(const book of syllabi){
    const bSid='bsnt26-'+book.key;
    if(sid&&bSid!==sid)continue;
    book.lessons.forEach((l,i)=>{
      const nid=bSid+'-lesson-'+(i+1);
      if(removed.has(nid))out.push({id:nid,sid:bSid,name:l.name,group:l.group,order:i+1});
    });
  }
  return out;
}
function addLessonForm(presetSid='',presetTid=''){
  if(!needSub())return;
  const sid=presetSid||libSub||S.subjects[0].id;
  const subTopics=S.topics.filter(t=>t.sid===sid&&!String(t.id).includes('-topic-lesson-')&&!String(t.id).startsWith('topic-note-'));
  const renderRestoreHtml=curSid=>{
    const items=removedSyllabusLessonsForSub(curSid);
    if(!items.length)return '';
    return '<div class="lib-removed-restore"><small class="muted" style="display:block;margin-bottom:6px">Bài đề cương đã bỏ (nhấn để thêm lại):</small><div class="filters" style="margin:0;gap:6px">'+
      items.map(it=>'<button type="button" class="chip" data-a="restoreSyllabusLesson" data-id="'+esc(it.id)+'">↺ '+it.order+'. '+esc(it.name)+'</button>').join('')+
    '</div></div>';
  };
  form('Thêm bài học vào Thư viện',
    '<div class="two">'+
      select('Môn học','sid',pairs(S.subjects),sid)+
      select('Chương / Chủ đề','tid',[['__new__','+ Tạo chương mới…'],...pairs(subTopics)],presetTid||(subTopics[0]?.id||'__new__'))+
    '</div>'+
    '<div id="newChapWrap" style="'+(subTopics.length&&presetTid!=='__new__'?'display:none':'')+'">'+
      field('Tên chương mới','newTopicName','','text',false)+
    '</div>'+
    field('Tên bài học','name','','text',true)+
    field('Thẻ (tuỳ chọn, cách nhau dấu phẩy)','tags','','text',false)+
    '<div id="removedRestoreHost">'+renderRestoreHtml(sid)+'</div>',
    async v=>{
      const targetSid=v.sid||sid;
      const name=String(v.name||'').trim();
      if(!name)throw Error('Vui lòng nhập tên bài học.');
      let targetTid=v.tid||'';
      if(targetTid==='__new__'){
        const newChap=String(v.newTopicName||'').trim();
        if(!newChap)throw Error('Vui lòng nhập tên chương mới.');
        targetTid='topic-custom-'+targetSid+'-'+uid();
        S.topics.push({id:targetTid,sid:targetSid,name:newChap});
      }
      const sibs=S.notes.filter(x=>x&&x.sid===targetSid&&!isPersonalNote(x)&&!isSessionNote(x));
      const maxOrder=sibs.reduce((mx,x)=>Math.max(mx,Number(x.order)||0),0);
      const nid='lesson::'+targetSid+'::'+uid();
      const stamp=Date.now();
      const newLesson={
        id:nid,
        sid:targetSid,
        tid:targetTid,
        name,
        tags:String(v.tags||'').trim(),
        body:'',
        blocks:[],
        nids:[],
        customLesson:true,
        order:maxOrder+1,
        created:today(),
        updated:today(),
        updatedAtMs:stamp,
        due:'',
        step:0,
        mastery:0,
        learned:false
      };
      S.notes.push(newLesson);
      libCollapsedSubs.delete(targetSid);
      if(targetTid)libCollapsedChaps.delete(targetTid);
      await persist();
      if(typeof pushNoteToCloud==='function')pushNoteToCloud(newLesson,true).catch(()=>{});
      if(dlg.open)dlg.close();
      render();
      toast('Đã thêm bài học “'+name+'” vào Thư viện');
    },
    'Thêm bài học'
  );
  const fEl=dlg.querySelector('form');
  if(!fEl)return;
  const syncNewChap=()=>{
    const w=fEl.querySelector('#newChapWrap');
    if(w)w.style.display=fEl.tid.value==='__new__'?'':'none';
  };
  fEl.sid.onchange=()=>{
    const curSid=fEl.sid.value;
    const tList=S.topics.filter(t=>t.sid===curSid&&!String(t.id).includes('-topic-lesson-')&&!String(t.id).startsWith('topic-note-'));
    fEl.tid.innerHTML=opts([['__new__','+ Tạo chương mới…'],...pairs(tList)],tList[0]?.id||'__new__');
    syncNewChap();
    const rHost=fEl.querySelector('#removedRestoreHost');
    if(rHost)rHost.innerHTML=renderRestoreHtml(curSid);
  };
  fEl.tid.onchange=syncNewChap;
  syncNewChap();
}
async function restoreSyllabusLesson(lessonId){
  if(!lessonId)return false;
  if(!Array.isArray(S.removedLessonIds))S.removedLessonIds=[];
  S.removedLessonIds=S.removedLessonIds.filter(x=>x!==lessonId);
  S.removedLessonsUpdatedAtMs=Date.now();
  if(typeof ensureAllSyllabusLessons==='function')ensureAllSyllabusLessons(S);
  const restored=note(lessonId);
  if(restored){
    libCollapsedSubs.delete(restored.sid);
    if(restored.tid)libCollapsedChaps.delete(restored.tid);
  }
  await persist();
  if(typeof pushRemovedLessonsToCloud==='function')pushRemovedLessonsToCloud().catch(()=>{});
  if(dlg.open)dlg.close();
  render();
  toast(restored?'Đã khôi phục bài “'+restored.name+'”':'Đã khôi phục bài đề cương');
  return true;
}
async function removeLessonFromLibrary(id){
  const n=note(id);if(!n)return false;
  const isSyl=Boolean(n.syllabusKey);
  const msg=isSyl
    ? 'Bỏ bài đề cương “'+n.name+'” khỏi Thư viện? Các bài soạn cá nhân/buổi học vẫn được giữ lại, và bạn có thể khôi phục trong mục “+ Thêm bài học”.'
    : 'Bỏ bài học “'+n.name+'” khỏi Thư viện? Các liên kết ở lịch học và tệp đính kèm sẽ được gỡ bỏ.';
  if(!confirm(msg))return false;
  if(isSyl){
    if(!Array.isArray(S.removedLessonIds))S.removedLessonIds=[];
    if(!S.removedLessonIds.includes(id))S.removedLessonIds.push(id);
    S.removedLessonsUpdatedAtMs=Date.now();
  }
  S.notes=S.notes.filter(x=>x&&x.id!==id);
  for(const k of ['files','events']){
    (S[k]||[]).filter(a=>a&&a.nid===id).forEach(a=>{a.nid=''});
    if(k==='events')(S[k]||[]).forEach(a=>{if(Array.isArray(a?.nids)&&a.nids.includes(id))a.nids=a.nids.filter(x=>x!==id)});
  }
  for(const other of S.notes){
    if(other&&Array.isArray(other.nids)&&other.nids.includes(id)){
      other.nids=other.nids.filter(x=>x!==id);
    }
  }
  S.reviews=(S.reviews||[]).filter(r=>r&&r.nid!==id);
  if(activeNote===id)activeNote='';
  if(typeof expandedLessonBars!=='undefined')expandedLessonBars.delete(id);
  if(typeof openLessonDrawers!=='undefined')openLessonDrawers.delete(id);
  await persist();
  if(isSyl){
    if(typeof pushRemovedLessonsToCloud==='function')pushRemovedLessonsToCloud().catch(()=>{});
  }else{
    const client=getSbClient();
    if(client&&currentUser){try{await client.from('shared_notes').delete().eq('id',id)}catch{}}
  }
  if(dlg.open)dlg.close();
  render();
  toast('Đã bỏ bài học “'+n.name+'”');
  return true;
}
async function deleteNoteById(id){
  const n=note(id);if(!n)return false;
  const client=getSbClient();
  if(n.syllabusKey){
    if(!hasWrittenNote(n)){toast('Bài đề cương gốc này chưa có nội dung soạn để xóa.');return false}
    if(!confirm('Xóa toàn bộ nội dung đã soạn của bài “'+n.name+'” (đưa về trạng thái chưa soạn)?'))return false;
    n.blocks=[];n.body='';n.learned=false;n.updatedBy='';n.updatedAtMs=Date.now();n.mastery=0;n.step=0;n.due='';
    if(client&&currentUser){try{await client.from('shared_notes').delete().eq('id',id)}catch{}}
    await persist();if(dlg.open)dlg.close();render();toast('Đã xóa nội dung bài soạn');return true;
  }
  if(!confirm('Xóa bài soạn “'+n.name+'”?'))return false;
  S.notes=S.notes.filter(t=>t.id!==id);
  for(let k of ['files','events'])S[k].filter(a=>a.nid===id).forEach(a=>a.nid='');
  S.reviews=S.reviews.filter(r=>r.nid!==id);
  if(activeNote===id)activeNote='';
  if(client&&currentUser){try{await client.from('shared_notes').delete().eq('id',id)}catch{}}
  await persist();if(dlg.open)dlg.close();render();toast('Đã xóa bài soạn');return true;
}
async function deleteLocalFileById(id,keepDialog=false){
  const f=S.files.find(x=>x.id===id);if(!f)return false;
  if(/^bsnt26-.*-pdf$/.test(String(f.id))){toast('Đây là đề cương PDF gốc của hệ thống.');return false}
  if(!confirm('Xóa tệp “'+f.name+'”?'))return false;
  S.files=S.files.filter(x=>x.id!==id);
  await persist();if(!keepDialog&&dlg.open)dlg.close();render();toast('Đã xóa tệp');return true;
}
async function deleteSharedFileById(id,keepDialog=false){
  const f=sharedFiles.find(x=>x.id===id);
  if(!f||!canDeleteShared(f)){toast('Chỉ người đã tải lên mới có quyền xóa tài liệu này.');return false}
  if(!confirm('Xóa tài liệu chung “'+f.name+'” khỏi kho của tất cả thành viên?'))return false;
  const client=getSbClient();const cfg=getSbConfig();
  if(!client)throw new Error('Chưa kết nối Supabase.');
  if(f.storagePath){if(String(f.storagePath).startsWith('gdrive:')){if(typeof deleteGDriveFile==='function')await deleteGDriveFile(f.storagePath)}else{await client.storage.from(cfg.bucket).remove([f.storagePath])}}
  const {error}=await client.from('shared_files').delete().eq('id',id);if(error)throw error;
  sharedFiles=sharedFiles.filter(x=>x.id!==id);
  if(!keepDialog&&dlg.open)dlg.close();render();toast('Đã xóa tài liệu chung');return true;
}
function download(data,filename){let url=URL.createObjectURL(new Blob([data],{type:'application/json'})),a=document.createElement('a');a.href=url;a.download=filename;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)}
function validBackup(v){if(!v||!tableKeys.every(k=>Array.isArray(v[k])&&new Set(v[k].map(x=>x.id)).size===v[k].length&&v[k].every(x=>x&&typeof x.id==='string'))||!Array.isArray(v.intervals)||!v.intervals.length||!v.intervals.every(x=>Number.isInteger(x)&&x>0))return false;let dt=x=>typeof x==='string'&&/^\d{4}-\d\d-\d\d$/.test(x)&&dateKey(local(x))===x,subject=x=>v.subjects.some(s=>s.id===x.sid);return v.subjects.every(x=>typeof x.name==='string'&&/^#[0-9a-f]{6}$/i.test(x.color))&&v.topics.every(subject)&&v.notes.every(x=>subject(x)&&typeof x.body==='string'&&dt(x.created)&&dt(x.updated)&&(!x.due||dt(x.due))&&Number.isFinite(x.mastery))&&v.files.every(x=>subject(x)&&/^data:[\w.+/-]*;base64,[\w+/=]*$/.test(x.data)&&dt(x.updated))&&v.events.every(x=>subject(x)&&dt(x.date)&&[x.start,x.end].every(v=>/^([01]\d|2[0-3]):[0-5]\d$/.test(v))&&x.end>x.start&&types.includes(x.type)&&Array.isArray(x.agenda)&&x.agenda.every(a=>Array.isArray(a)&&a.length===2))&&v.sessions.every(x=>dt(x.date)&&Number.isFinite(x.minutes)&&x.minutes>=0)}
function clearDemo(){if(!confirm('Xóa dữ liệu mẫu? Nội dung bạn tự tạo sẽ được giữ lại.'))return;for(let k of ['notes','events','files','sessions','reviews'])S[k]=S[k].filter(x=>!x.demo);let refs=[...S.notes,...S.events,...S.files];S.topics=S.topics.filter(t=>!t.demo||refs.some(x=>x.tid===t.id));S.subjects=S.subjects.filter(s=>!s.demo||[...refs,...S.topics,...S.sessions].some(x=>x.sid===s.id));for(let x of [...S.files,...S.events])if(x.nid&&!note(x.nid))x.nid='';return saved('Đã xóa dữ liệu mẫu')}
async function action(a,id){if(typeof handleQuizAction==='function'&&await handleQuizAction(a,id))return;let n=note(id),e=eventBy(id);switch(a){
case 'close':return dlg.close();case 'toReview':return go('review');case 'toCal':return go('cal');case 'toLib':return go('lib');case 'newEvent':return eventForm({},id||today());case 'event':return eventDetail(id);case 'editEvent':{const ed=$('#eventStudyEditor');if(e&&ed)e.studyNote=clean(ed.innerHTML||'');return eventForm(e);}case 'quickWriteNote':{if(!e)return;const linked=note(e.nid);if(linked)return noteForm(linked);return noteForm({sid:e.sid,tid:e.tid,name:e.name,_linkEventId:e.id})}case 'delEvent':return removeItem('events',id);case 'startEvent':e.status='Đang học';if(typeof pushUserEvent==='function')pushUserEvent(e).catch(()=>{});return saved();case 'finishEvent':{const ed=$('#eventStudyEditor');if(e&&ed)e.studyNote=clean(ed.innerHTML||'');return finish(id);}case 'day':return selectDay(id);case 'view':view=id;break;case 'today':focus=today();year=fy(focus);semester='';break;case 'prev':case 'next':{let sign=a==='prev'?-1:1;if(view==='Năm học'){year+=sign;focus=year+'-09-01'}else{if(view==='Tháng'){let d=local(focus);focus=dateKey(new Date(d.getFullYear(),d.getMonth()+sign,1,12))}else focus=plus(focus,sign*(view==='Tuần'?7:1));year=fy(focus);semester=''}break}
case 'kind':kind=(id&&kind===id)?'':id;if(!id){onlyShared=false;libTag=''}pg=0;break;case 'libSub':libSub=(id&&libSub===id)?'':id;pg=0;break;case 'libTag':libTag=(id&&libTag===id)?'':id;pg=0;break;case 'clearLibFilters':onlyShared=false;kind='';libSub='';libTag='';query='';pg=0;break;case 'list':case 'grid':list=a==='list';break;case 'pagePrev':pg--;break;case 'pageNext':pg++;break;
case 'upload':return upload();case 'uploadForNote':{const nn=note(id);return upload(nn?{sid:nn.sid,tid:nn.tid,nid:nn.id}:{})}case 'uploadForTopic':{const tt=S.topics.find(x=>x.id===id);return upload(tt?{sid:tt.sid,tid:tt.id,nid:''}:{})}case 'uploadForSub':return upload({sid:id,tid:'',nid:''});case 'toggleLibSub':{if(libCollapsedSubs.has(id))libCollapsedSubs.delete(id);else libCollapsedSubs.add(id);break}case 'toggleLibChap':{if(libCollapsedChaps.has(id))libCollapsedChaps.delete(id);else libCollapsedChaps.add(id);break}case 'libExpandAll':{libCollapsedSubs.clear();libCollapsedChaps.clear();break}case 'libCollapseAll':{const subs=libSub?S.subjects.filter(s=>s.id===libSub):S.subjects;subs.forEach(s=>{libCollapsedSubs.add(s.id);S.topics.filter(t=>t.sid===s.id).forEach(t=>libCollapsedChaps.add(t.id))});break}case 'toggleLibDue':{libDueCollapsed=!libDueCollapsed;break}case 'toggleLibRecent':{libRecentCollapsed=!libRecentCollapsed;break}case 'closeReviewNote':{reviewId='';showAnswer=false;break}case 'libTab':libTab=id;activeNote='';pg=0;break;case 'file':return fileDetail(id);case 'editFile':return editFileForm(id);case 'convertWordToNotion':return typeof convertStoredWordFileToNotion==='function'?convertStoredWordFileToNotion(id):toast('Chức năng đang tải.');case 'importWordNote':return typeof importLocalWordToNewNotionNote==='function'?importLocalWordToNewNotionNote():toast('Chức năng đang tải.');case 'delFile':return deleteLocalFileById(id);case 'delSharedFile':return deleteSharedFileById(id);case 'toggleShared':onlyShared=!onlyShared;pg=0;break;case 'syncShared':await pushLocalFilesToCloud(true);if(typeof syncSharedNotes==='function')await syncSharedNotes(true);if(typeof syncUserEvents==='function'){await syncUserEvents(false);await syncUserStudyState(false)}return syncSharedFiles(false);case 'pushLocalFiles':await pushLocalFilesToCloud(false);return syncSharedFiles(true);case 'openAuth':return authModal('login');case 'authTab':return authModal(id);case 'editDisplayName':return editDisplayNameForm();case 'logout':{const client=getSbClient();if(client)await client.auth.signOut();setUserFromSession(null);sharedFiles=[];sharedOnline=false;dlg.close();render();toast('Đã đăng xuất');return}case 'sbConfig':return sbConfigForm();case 'gdriveConfig':return typeof gdriveConfigForm==='function'?gdriveConfigForm():toast('Chưa tải mô-đun Google Drive.');
case 'geminiConfig':return geminiConfigForm();
case 'toggleRec':return toggleEventRec(id);
case 'aiSummarize':return aiSummarizeEvent(id);
case 'saveEventNote':
case 'syncEventNoteToLesson':
case 'saveTranscript':
case 'appendAiToNote':{
  const e=eventBy(id);if(!e)return;
  const editor=$('#eventStudyEditor');
  const script=$('#eventTranscriptInput');
  if(script)e.transcript=script.value;
  const {sn,synced}=await syncEventStudy(e,editor?.innerHTML??e.studyNote);
  toast(sn?(synced?'Đã lưu & đồng bộ bài soạn vào Thư viện!':'Đã lưu trên thiết bị; chưa đồng bộ nhóm.'):'Chưa có nội dung bài soạn.');
  eventDetail(id);return
}
case 'noteFontDec':setNoteFontSize(getNoteFontSize()-1);return;case 'noteFontInc':setNoteFontSize(getNoteFontSize()+1);return;case 'noteFontReset':setNoteFontSize(17);return;case 'noteFontMenu':toggleNoteFontMenu(document.querySelector('[data-a="noteFontMenu"]'));return;
case 'note':activeNote=id;libTab='notes';dlg.close();return go('lib');case 'allNotes':activeNote='';break;case 'notesMode':notesMode=id;break;case 'notesBook':notesBook=id;break;case 'newNote':return noteForm(notesMode==='syllabus'&&page==='notes'&&S.subjects.some(s=>s.id==='bsnt26-'+notesBook)?{sid:'bsnt26-'+notesBook}:{});case 'addLesson':return addLessonForm();case 'addLessonForSub':return addLessonForm(id);case 'removeLesson':return removeLessonFromLibrary(id);case 'restoreSyllabusLesson':return restoreSyllabusLesson(id);case 'newPersonalNote':{const parts=String(id||'').split('::');const lessonId=parts[0]||'';const iconId=parts[1]||'doraemon';const existingPn=personalNoteFor(lessonId,iconId);if(existingPn)return noteForm(existingPn);const parentLn=note(lessonId);if(!parentLn)return;return noteForm({sid:parentLn.sid,tid:parentLn.tid,tags:personalIconMeta(iconId).label,name:parentLn.name+' · '+personalIconMeta(iconId).label,_personalLessonId:lessonId,_authorIcon:iconId});}
case 'newPersonalNoteExtra':{const parts=String(id||'').split('::');const lessonId=parts[0]||'';const iconId=parts[1]||'doraemon';const parentLn=note(lessonId);if(!parentLn)return;const extraId='pnote::'+lessonId+'::'+iconId+'::'+Math.random().toString(36).slice(2,7);return noteForm({id:extraId,sid:parentLn.sid,tid:parentLn.tid,nids:[lessonId],tags:personalIconMeta(iconId).label,name:'',_personalLessonId:lessonId,_authorIcon:iconId});}
case 'togglePersonalAuthorPopdown':{if(typeof togglePersonalAuthorPopdown==='function'){const idx=String(id||'').lastIndexOf('::');if(idx>0)togglePersonalAuthorPopdown(id.slice(0,idx),id.slice(idx+2))}return}case 'openSessionNote':{const existingSn=sessionNoteForLesson(id);if(existingSn)return noteForm(existingSn);const parentLn=note(id);if(!parentLn)return;return noteForm({id:'snote::'+id,sid:parentLn.sid,tid:parentLn.tid,tags:'Bài soạn tại buổi học',name:parentLn.name+' · Bài soạn tại buổi học'});}case 'convertSessionToPersonal':{const parts=String(id||'').split('||');if(parts.length>=3)return convertSessionNoteToPersonal(parts[0],parts[1],parts[2]);return}case 'toggleLessonBar':{if(typeof toggleLessonBar==='function')toggleLessonBar(id);return}case 'toggleLessonDrawer':{const idx=String(id||'').lastIndexOf('::');if(idx>0&&typeof toggleLessonDrawer==='function'){toggleLessonDrawer(id.slice(0,idx),id.slice(idx+2))}return}case 'sendQItem':{const scope=(dlg?.open&&dlg.querySelector('.lib-q-input[data-q-input="'+CSS.escape(id)+'"]'))||document.querySelector('.lib-q-input[data-q-input="'+CSS.escape(id)+'"]');if(scope&&typeof addLessonQuestion==='function'){const val=scope.value;scope.value='';await addLessonQuestion(id,val)}return}case 'toggleQReply':{const [qId,lid]=String(id||'').split('::');if(!qId||!lid)return;if(openQReplyBoxes.has(qId))openQReplyBoxes.delete(qId);else openQReplyBoxes.add(qId);if(typeof updateLessonRowDom==='function')updateLessonRowDom(lid);if(openQReplyBoxes.has(qId)){setTimeout(()=>document.querySelector('.lib-q-reply-input[data-q-reply-input="'+CSS.escape(qId)+'"]')?.focus(),10)}return}case 'pickQReplyAuthor':{const [qId,icoId]=String(id||'').split('::');if(!qId||!icoId)return;qReplyAuthorMap.set(qId,icoId);const box=document.querySelector('[data-q-reply-box="'+CSS.escape(qId)+'"]');if(box){box.querySelectorAll('.lib-q-author-chip').forEach(b=>b.classList.toggle('on',b.dataset.id===id))}return}case 'sendQAnswer':{const [qId,lid]=String(id||'').split('::');const ta=document.querySelector('.lib-q-reply-input[data-q-reply-input="'+CSS.escape(qId)+'"]');const icoId=qReplyAuthorMap.get(qId)||(typeof defaultQReplyAuthorIcon==='function'?defaultQReplyAuthorIcon():'doraemon');if(typeof addLessonQuestionAnswer==='function'){const val=ta?ta.value:(getQReplyDraft(qId).text||'');await addLessonQuestionAnswer(qId,lid,icoId,val)}return}case 'pickQReplyImg':{const [qId]=String(id||'').split('::');document.querySelector('[data-q-reply-file="'+CSS.escape(qId)+'"]')?.click();return}case 'toggleQReplyLink':{const [qId,lid]=String(id||'').split('::');if(!qId||!lid)return;const d=getQReplyDraft(qId);d.linkFormOpen=!d.linkFormOpen;if(typeof updateLessonRowDom==='function')updateLessonRowDom(lid);if(d.linkFormOpen)setTimeout(()=>document.querySelector('[data-q-link-url="'+CSS.escape(qId)+'"]')?.focus(),10);return}case 'addQReplyLink':{const [qId,lid]=String(id||'').split('::');const urlEl=document.querySelector('[data-q-link-url="'+CSS.escape(qId)+'"]');const lblEl=document.querySelector('[data-q-link-label="'+CSS.escape(qId)+'"]');const rawUrl=(urlEl?.value||'').trim();if(!/^https?:\/\//i.test(rawUrl))return toast('Vui lòng dán đúng link bắt đầu bằng https://');const label=(lblEl?.value||'').trim()||rawUrl.replace(/^https?:\/\//i,'').slice(0,45);const d=getQReplyDraft(qId);d.links.push({url:rawUrl,label});d.linkFormOpen=false;if(typeof updateLessonRowDom==='function')updateLessonRowDom(lid);return}case 'delQReplyDraftLink':{const [qId,idxStr,lid]=String(id||'').split('::');const d=getQReplyDraft(qId);d.links.splice(Number(idxStr),1);if(typeof updateLessonRowDom==='function')updateLessonRowDom(lid);return}case 'delQReplyDraftImg':{const [qId,idxStr,lid]=String(id||'').split('::');const d=getQReplyDraft(qId);d.images.splice(Number(idxStr),1);if(typeof updateLessonRowDom==='function')updateLessonRowDom(lid);return}case 'zoomQImg':{const [qId,ansId,idxStr,lid]=String(id||'').split('::');const q=(typeof getLessonQuestions==='function'?getLessonQuestions(lid):[]).find(x=>x.id===qId);const parsed=q&&typeof parseQuestionContent==='function'?parseQuestionContent(q.content):null;const ans=parsed?.answers?.find(a=>a.id===ansId);const src=ans?.images?.[Number(idxStr)];if(src)modal('Ảnh minh họa giải thích','<img src="'+esc(src)+'" style="max-width:100%;height:auto;border-radius:10px;display:block;margin:0 auto">');return}case 'delQAnswer':{const [qId,ansId,lid]=String(id||'').split('::');if(typeof deleteLessonQuestionAnswer==='function')await deleteLessonQuestionAnswer(qId,ansId,lid);return}case 'toggleQResolved':{const parts=String(id||'').split('::');if(typeof toggleLessonQuestionResolved==='function')await toggleLessonQuestionResolved(parts[0],parts[1]);return}case 'delQItem':{const parts=String(id||'').split('::');if(typeof deleteLessonQuestion==='function')await deleteLessonQuestion(parts[0],parts[1]);return}case 'editNote':return noteForm(n);case 'format':return format(id);case 'delNote':return deleteNoteById(id);case 'schedule':return schedule(n);case 'linkCal':return eventForm({},today(),n);case 'learn':n.learned=true;if(!n.due)n.due=plus(today(),S.intervals[0]);n._progUpdatedAtMs=Date.now();if(typeof scheduleStudyStateSync==='function')scheduleStudyStateSync();return saved();case 'newSubject':return subjectForm();case 'editSubject':return subjectForm(id);case 'delSubject':return removeItem('subjects',id);case 'newTopic':return topicForm(id);case 'editTopic':return topicForm(null,id);case 'delTopic':return removeItem('topics',id);case 'moveTopic':{let i=S.topics.findIndex(t=>t.id===id),j=S.topics.slice(0,i).findLastIndex(t=>t.sid===S.topics[i].sid);if(j<0)return toast('Đây là chủ đề đầu tiên.');[S.topics[j],S.topics[i]]=[S.topics[i],S.topics[j]];return saved()}
case 'reviewOne':reviewId=id;showAnswer=false;libDueCollapsed=false;activeNote='';dlg.close();return go('lib');case 'answer':showAnswer=true;break;case 'rate':return rate(+id);case 'dark':S.dark=!S.dark;return saved();case 'intervals':return form('Khoảng cách ôn tập',field('Các mốc ngày, cách nhau bằng dấu phẩy','days',S.intervals.join(', '),'text',true),async v=>{let arr=v.days.split(',').map(Number);if(!arr.every((n,i)=>Number.isInteger(n)&&n>0&&n<3651&&(!i||n>arr[i-1])))throw Error('Nhập số ngày nguyên dương theo thứ tự tăng dần.');S.intervals=arr;S.notes.forEach(n=>n.step=Math.min(n.step,arr.length-1));if(typeof scheduleStudyStateSync==='function')scheduleStudyStateSync();await saved()});
case 'export':return download(JSON.stringify({version:1,data:S}),'co-ba-la-'+today()+'.json');case 'import':return form('Khôi phục bản sao','<p>Bản sao sẽ thay thế dữ liệu hiện tại trên thiết bị.</p><label>Tệp JSON<input name="backup" type="file" required accept=".json"></label>',async(v,f)=>{let b=JSON.parse(await f.backup.files[0].text());if(b.version!==1||!validBackup(b.data))throw Error('Bản sao không hợp lệ.');installSyllabi(b.data);prepareNoteBodies(b.data);b.data.rev=S.rev;S=b.data;activeNote=reviewId='';await saved('Đã khôi phục')});case 'clearDemo':return clearDemo()}
render()}
document.addEventListener('click',ev=>{let j=ev.target.closest('[data-nb-jump]');if(j){ev.preventDefault();j.closest('.nb-toc-list')?.querySelectorAll('.nb-toc-item').forEach(x=>x.classList.remove('active'));j.classList.add('active');document.getElementById(j.dataset.nbJump)?.scrollIntoView({behavior:'smooth',block:'center'});return}let b=ev.target.closest('[data-a]');if(b)action(b.dataset.a,b.dataset.id).catch(e=>toast(e.message))});
document.addEventListener('change',async ev=>{let el=ev.target;if(el.matches?.('[data-q-reply-file]')){const qId=el.dataset.qReplyFile,lid=el.dataset.qLesson;const files=[...(el.files||[])].filter(f=>f.type.startsWith('image/'));el.value='';if(!files.length||!qId||!lid)return;const d=getQReplyDraft(qId);for(const f of files){try{const dataUrl=await compressImage(f,900);d.images.push(dataUrl)}catch{}}if(typeof updateLessonRowDom==='function')updateLessonRowDom(lid);return}if(el.id==='quizNoteFilterSelect'&&typeof quizState!=='undefined'){quizState.noteFilter=el.value;render();return}if(el.name==='sid'&&el.form?.tid)updateTopics(el.form);if(el.closest('#editor')&&el.type==='checkbox')el.toggleAttribute('checked',el.checked);if(page==='lib'&&el.matches('[data-nb-view-todo]')&&note(activeNote)){let nn=note(activeNote);const bid=el.dataset.nbViewTodo;const blk=(nn.blocks||[]).find(x=>x.id===bid);if(blk){blk.checked=el.checked;nn.body=blocksToHtml(nn.blocks);nn.updated=today();nn.updatedAtMs=Date.now();el.closest('.nb-v-todo')?.classList.toggle('done',el.checked);persist().then(()=>{if(typeof pushNoteToCloud==='function')pushNoteToCloud(nn,true);render()}).catch(e=>toast(e.message));return}}if(page==='lib'&&el.matches('.notecontent input[type=checkbox]')&&note(activeNote)){el.toggleAttribute('checked',el.checked);let copy=el.closest('.notecontent').cloneNode(true);copy.querySelectorAll('button').forEach(b=>b.remove());note(activeNote).body=clean(copy.innerHTML);persist().catch(e=>toast(e.message))}if(el.dataset.filter){let k=el.dataset.filter;if(k==='subject')subFilter=el.value;if(k==='type')typeFilter=el.value;if(k==='semester'){semester=el.value;focus=dateKey(new Date(year,8+(semester==='2'?6:0),1,12))}if(k==='year'){year=+el.value;focus=dateKey(new Date(year,8+(semester==='2'?6:0),1,12))}render()}});
let libSearchTimer=null;
let lastLibRenderedNq=null;
function applyLibQueryLive(val){
  query=val;pg=0;
  clearTimeout(libSearchTimer);
  const run=()=>{
    const nq=normalize(query);
    if(nq===lastLibRenderedNq)return;
    lastLibRenderedNq=nq;
    const wrap=$('#libResultsWrap');
    if(wrap){wrap.innerHTML=renderLibraryResultsHtml(nq)}
    else render();
  };
  if(!String(val||'').trim()){run();return}
  libSearchTimer=setTimeout(run,260);
}
document.addEventListener('compositionend',ev=>{if(ev.target.id==='libQuery')applyLibQueryLive(ev.target.value)});
document.addEventListener('input',ev=>{if(ev.target?.matches?.('.lib-q-reply-input')){const qId=ev.target.dataset.qReplyInput;if(qId&&typeof getQReplyDraft==='function')getQReplyDraft(qId).text=ev.target.value;return}if(ev.target.id==='libQuery'){if(ev.isComposing)return;applyLibQueryLive(ev.target.value);return}if(ev.target.id==='quizListSearch'&&typeof quizState!=='undefined'){quizState.query=ev.target.value;render();let input=$('#quizListSearch');if(input){input.focus();input.setSelectionRange(quizState.query.length,quizState.query.length)}}if(ev.target.id==='quizResSearch'&&typeof quizState!=='undefined'){quizState.resQuery=ev.target.value;render();let input=$('#quizResSearch');if(input){input.focus();input.setSelectionRange(quizState.resQuery.length,quizState.resQuery.length)}}});
$('#nav').addEventListener('click',ev=>{const a=ev.target.closest('a[href^="#"]');if(!a)return;const k=a.getAttribute('href').slice(1);if(k==='lib'){activeNote='';reviewId='';showAnswer=false}if(k==='cal'){focus=today();year=fy(focus);semester=''}if(k==='review'&&typeof quizState!=='undefined'){quizState.mode='list';quizState.activeId=''}if(location.hash==='#'+k){ev.preventDefault();dlg.close();render();scrollTo(0,0)}});
document.addEventListener('paste',async ev=>{const ta=ev.target?.closest?.('.lib-q-reply-input');if(!ta)return;const imgs=[...(ev.clipboardData?.files||[])].filter(f=>f.type.startsWith('image/'));if(!imgs.length)return;ev.preventDefault();const qId=ta.dataset.qReplyInput,lid=ta.dataset.qLesson;if(!qId||!lid)return;const d=getQReplyDraft(qId);for(const f of imgs){try{const dataUrl=await compressImage(f,900);d.images.push(dataUrl)}catch{}}if(typeof updateLessonRowDom==='function')updateLessonRowDom(lid);toast('Đã dán '+imgs.length+' ảnh vào phần giải thích');});
document.addEventListener('keydown',ev=>{if(ev.key==='Enter'&&(ev.ctrlKey||ev.metaKey)&&ev.target?.matches?.('.lib-q-input')){ev.preventDefault();const lid=ev.target.dataset.qInput;const val=ev.target.value;ev.target.value='';if(lid&&typeof addLessonQuestion==='function')addLessonQuestion(lid,val);return}if(ev.key==='Enter'&&!ev.shiftKey&&ev.target?.matches?.('.lib-q-reply-input')){ev.preventDefault();const qId=ev.target.dataset.qReplyInput;const lid=ev.target.dataset.qLesson;const val=ev.target.value;const icoId=qReplyAuthorMap.get(qId)||(typeof defaultQReplyAuthorIcon==='function'?defaultQReplyAuthorIcon():'doraemon');if(qId&&lid&&typeof addLessonQuestionAnswer==='function')addLessonQuestionAnswer(qId,lid,icoId,val);return}if(dlg.open||page!=='lib'||!activeNote||!note(activeNote))return;if(!(ev.ctrlKey||ev.metaKey)||!ev.shiftKey)return;if(ev.code==='Equal'||ev.code==='NumpadAdd'||ev.key==='+'||ev.key==='='){ev.preventDefault();const v=setNoteFontSize(getNoteFontSize()+1);toast('Cỡ chữ bài soạn: '+v+'px')}else if(ev.code==='Minus'||ev.code==='NumpadSubtract'||ev.key==='-'||ev.key==='_'){ev.preventDefault();const v=setNoteFontSize(getNoteFontSize()-1);toast('Cỡ chữ bài soạn: '+v+'px')}else if(ev.code==='Digit0'||ev.code==='Numpad0'||ev.key==='0'||ev.key===')'){ev.preventDefault();setNoteFontSize(17);toast('Cỡ chữ bài soạn: 17px (mặc định)')}});
$('#profile').onclick=()=>authModal('login');$('#theme').onclick=()=>action('dark').catch(e=>toast(e.message));$('#notify').innerHTML=ic('bell');$('#notify').onclick=()=>modal('Thông báo',due().map(n=>btn('Đến hạn ôn · '+esc(n.name),'reviewOne',n.id,'agendaRow')).join('')||empty('Không có bài đến hạn.'));$('#searchHead').innerHTML=ic('search')+' <span>Tìm kiếm</span>';$('#searchHead').onclick=()=>{go('lib');setTimeout(()=>$('#libQuery')?.focus(),30)};dlg.addEventListener('close',()=>{dlg.classList.remove('fullscreen-dialog');if(recState.active&&recState.recorder&&recState.recorder.state!=='inactive')recState.recorder.stop();else stopRecCleanup()});dlg.addEventListener('click',e=>{if(e.target===dlg){let r=dlg.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)dlg.close()}});init().catch(e=>{authGateChecked=true;updateAuthGate(false);app.textContent='Không thể mở dữ liệu học tập. '+e.message});


const currentAppVersion=document.querySelector('meta[name="app-version"]')?.content||'1.0.0';
async function checkAppVersion(){
  try{
    const res=await fetch('version.json?t='+Date.now(),{cache:'no-store'});
    if(!res.ok)return;
    const data=await res.json();
    const banner=$('#updateBanner');
    if(data?.version&&data.version!==currentAppVersion&&banner){
      banner.hidden=false;
      const btnReload=$('#reloadAppBtn');
      if(btnReload)btnReload.onclick=()=>{
        const u=new URL(location.href);
        u.searchParams.set('v',data.version);
        location.replace(u.toString());
      };
    }
  }catch{}
}
setInterval(checkAppVersion,60000);
