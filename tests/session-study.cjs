const { chromium } = require('playwright');
const fs=require('node:fs');
const path=require('node:path');
const app=fs.readFileSync(path.join(__dirname,'../app.js'),'utf8');
const editor=fs.readFileSync(path.join(__dirname,'../note-editor.js'),'utf8');
const between=(s,a,b)=>s.slice(s.indexOf(a),s.indexOf(b,s.indexOf(a)+1));
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium',args:['--no-sandbox']});
 try{
  const page=await browser.newPage();
  await page.route('https://study.invalid/',r=>r.fulfill({contentType:'text/html',body:'<!doctype html><body></body>'}));
  await page.goto('https://study.invalid/');
  const results=await page.evaluate(async ({appCode,editorCode})=>{
   const tests=[];
   const assert=(v,label)=>{if(!v)throw Error(label);tests.push(label)};
   let S={notes:[],subjects:[{id:'san',name:'Sản',icon:'S'}],topics:[{id:'t3',sid:'san',name:'Chủ đề 3'}],files:[]};
   const note=id=>S.notes.find(n=>n.id===id), fmt=d=>d, today=()=> '2026-12-22';
   const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
   const normalize=x=>String(x||'').normalize('NFD').replace(/\p{M}/gu,'').toLowerCase();
   const hasTagInList=(s,t)=>String(s).split(',').some(x=>normalize(x.trim())===normalize(t));
   const isPersonalNote=()=>false,parsePersonalNoteId=()=>null,detectAuthorIconFromTags=()=>null;
   const topic=id=>S.topics.find(t=>t.id===id)?.name||'';
   const btn=(label,action,id)=>'<button data-a="'+action+'" data-id="'+id+'">'+label+'</button>';
   const section=t=>'<h2>'+t+'</h2>', empty=t=>t, ic=()=>'', renderLessonRow=n=>n.name;
   const sharedFiles=[],libCollapsedChaps=new Set(),libCollapsedSubs=new Set();
   let libSub='',libTag='';
   const getLessonFilesIndex=()=>({resolvedByFileId:new Map()});
   const extractCleanTagList=x=>String(x||'').split(',').map(x=>x.trim());
   let noteCalls=0,eventCalls=0,online=true;
   const pushNoteToCloud=async()=>{noteCalls++;return online},pushUserEvent=async()=>{eventCalls++;return online},persist=async()=>{};
   return await eval('(async()=>{'+editorCode+'\n'+appCode+`
   const e={id:'dec19',sid:'san',tid:'t3',date:'2026-12-19',name:'BUỔI 2. CHỦ ĐỀ 3',status:'Chưa bắt đầu',studyNote:'<p>Ghi tay <img src="data:image/png;base64,AAAA"> còn chữ</p>',transcript:'Transcript cũ',summaryRows:[{topic:'Ối',keyPoints:'Ý chính',action:'Ôn'}]};
   const old={id:'snote::event::dec19',name:e.name,sid:'san',tid:'t3',tags:'Bài soạn tại buổi học',body:clean('<h3>📝 '+e.name+' ('+e.date+')</h3>'+e.studyNote)};
   S.notes.push(old);e.savedLibraryNoteId=old.id;
   assert(renderUnifiedOutlineSection('buổi 2'.normalize('NFD').replace(/\\p{M}/gu,'')).includes(old.id),'legacy topic-only note appears in outline search before resync');
   let saved=await syncEventStudy(e);
   assert(saved.sn.id===old.id&&S.notes.length===1&&saved.synced,'legacy note synced without creating duplicate');
   assert(saved.sn.body.includes('Ghi tay')&&saved.sn.body.includes('còn chữ')&&saved.sn.body.includes('data:image/png;base64,AAAA'),'manual text and image preserved');
   assert(saved.sn.body.includes('Transcript cũ')&&saved.sn.body.includes('Bảng tóm tắt AI'),'transcript and summary included');
   let body=saved.sn.body;
   saved=await syncEventStudy(e);
   assert(saved.sn.body===body&&S.notes.length===1,'repeat save is idempotent');
   saved.sn.blocks.push(nbDefaultBlock('p',{html:'Ghi chú sửa riêng trong thư viện'}));
   e.transcript='Transcript mới';
   saved=await syncEventStudy(e);
   assert(saved.sn.body.includes('Transcript mới')&&!saved.sn.body.includes('Transcript cũ')&&saved.sn.body.includes('Ghi chú sửa riêng trong thư viện'),'AI update replaces old source but keeps library edits');
   e.studyNote='<p>Ghi tay cập nhật</p>';
   saved=await syncEventStudy(e);
   assert(saved.sn.body.includes('Ghi tay cập nhật')&&saved.sn.body.includes('Ghi chú sửa riêng trong thư viện')&&!saved.sn.body.includes('còn chữ'),'manual update replaces original source and preserves library edits');
   S.notes.push({id:'lesson',sid:'san',tid:'t3',name:'Bài học',syllabusKey:'san'});
   e.nids=['lesson'];
   saved=await syncEventStudy(e);
   assert(saved.sn.id===old.id&&saved.sn.nids.includes('lesson')&&sessionNotesForLesson('lesson').includes(saved.sn),'later lesson linking keeps the same note');
   const other={...e,id:'other',savedLibraryNoteId:undefined,libraryManualSource:undefined,studyNote:'',transcript:'Chỉ có script',summaryRows:[]};
   const second=await syncEventStudy(other);
   assert(second.sn.id!==saved.sn.id&&second.sn.body.includes('Chỉ có script')&&sessionNotesForLesson('lesson').length===2,'transcript-only second event remains separate under same lesson');
   assert(renderUnifiedOutlineSection(normalize('buổi 2')).includes('Bài học'),'outline search runs for multiple session notes');
   online=false;
   const offline=await syncEventStudy(other);
   assert(!offline.synced&&offline.sn.body.includes('Chỉ có script')&&noteCalls===eventCalls,'offline reports unsynced without losing local note');
   const currentUser={id:'owner'},getSbConfig=()=>({url:'fixture'}),getGeminiKey=()=>'mock';
   const eventBy=id=>id===e.id?e:null,recState={active:false};
   const db=await new Promise((ok,no)=>{
     const req=indexedDB.open('session-audio-test',1);
     req.onupgradeneeded=()=>req.result.createObjectStore('workspace');
     req.onsuccess=()=>ok(req.result);req.onerror=()=>no(req.error);
   });
   const ensureDb=async()=>db;
   let requests=0;
   const fetch=async()=>{
     const text=JSON.stringify({transcript:'Đoạn ghi âm '+(++requests),summaryRows:[{topic:'Bài',keyPoints:'Ý số '+requests}]});
     return {ok:true,json:async()=>({candidates:[{finishReason:'STOP',content:{parts:[{text}]}}]})};
   };
   e.audioSegments=['YQ==','Yg=='].map(s=>({data:'data:audio/webm;base64,'+s}));
   e.audioData=e.audioSegments[1].data;
   await finalizeStudyRecording(e);
   const file=await studyWordFile(studyScope(),e.id);
   const word=await file.text();
   assert(requests===2&&!e.audioSegments&&!e.audioData&&word.includes('Đoạn ghi âm 1')&&word.includes('Đoạn ghi âm 2')&&
     word.includes('Ý số 2')&&!word.includes('data:audio')&&word.includes('Ghi tay'),'export includes manual note and all clips, no audio');
   assert(!await studyWordFile('another-owner',e.id),'Word archive is account scoped');
   db.close();
   return tests;
   `+'})()');
  },{appCode:[fs.readFileSync(path.join(__dirname,"../session-audio.js"),"utf8"),between(app,'function eventNoteIds(','function to12h('),between(app,'function parseSessionNoteId(','function sessionNoteForLesson('),between(app,'function hasWrittenNote(','\n'),between(app,'function clean(html)','\n'),between(app,'function renderUnifiedOutlineSection(','\nfunction ')].join('\n'),editorCode:between(editor,'function nbUid(','function formatLegacyFrameHtml(')});
  console.log(results.map((t,i)=>'PASS '+(i+1)+' '+t).join('\n'));
 }finally{await browser.close()}
})().catch(err=>{console.error(err);process.exitCode=1});
