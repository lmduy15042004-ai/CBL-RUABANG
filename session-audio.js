// Audio stays inside local event fields excluded by sanitizeEventPayload.
// Exported Word files contain the merged note only, never recorder data.
'use strict';
const studyAudioJobs=new Set();
function studyScope(){
  return JSON.stringify([getSbConfig().url,currentUser?.id||'']);
}
function studyClips(e){
  const clips=[...(e.audioSegments||[])];
  if(e.audioData&&clips.at(-1)?.data!==e.audioData)clips.push({data:e.audioData,mime:e.audioMime});
  return clips;
}
function guardStudy(e,scope){
  if(scope!==studyScope()||eventBy(e.id)!==e||e._ownerId&&e._ownerId!==currentUser?.id)
    throw Error('Tài khoản hoặc buổi học đã đổi. Mở lại buổi học để tiếp tục.');
}
function validStudyPart(part){
  return typeof part?.transcript==='string'&&part.transcript.trim()&&Array.isArray(part.summaryRows)&&
    part.summaryRows.length&&part.summaryRows.every(r=>typeof r?.keyPoints==='string'&&r.keyPoints.trim());
}
async function mergeStudyClips(e,scope){
  guardStudy(e,scope);
  const clips=studyClips(e),key=getGeminiKey();
  if(!clips.length)return;
  if(!key)throw Error('Cần cài Gemini Key để xử lý ghi âm.');
  const initial=e.transcript,rows=e.summaryRows;
  e.audioSegments=clips;
  for(const clip of clips){
    guardStudy(e,scope);
    if(clip.scope&&clip.scope!==scope)throw Error('Bản ghi thuộc tài khoản khác.');
    if(validStudyPart(clip.analysis))continue;
    const match=/^data:(audio\/[\w.+-]+)(?:;[^,]*)?;base64,([a-z0-9+/]+=*)$/i.exec(clip.data);
    if(!match)throw Error('Không đọc được đoạn ghi âm.');
    const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),180000);
    try{
      const res=await fetch('https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent',{
        method:'POST',signal:controller.signal,headers:{'Content-Type':'application/json','x-goog-api-key':key},
        body:JSON.stringify({contents:[{parts:[
          {text:'Gỡ băng đủ lời giảng tiếng Việt, giữ số liệu và phủ định. Không thêm dữ kiện. Trả JSON {"transcript":"...","summaryRows":[{"topic":"...","keyPoints":"...","action":"..."}]}.'},
          {inline_data:{mime_type:match[1],data:match[2]}}]}],generationConfig:{responseMimeType:'application/json'}})
      });
      if(!res.ok)throw Error('Gemini HTTP '+res.status);
      const answer=(await res.json()).candidates?.[0];
      if(answer?.finishReason!=='STOP')throw Error('Gemini chưa trả đủ nội dung.');
      const part=JSON.parse(answer.content.parts.map(p=>p.text||'').join(''));
      if(!validStudyPart(part))throw Error('Thiếu lời thoại hoặc tóm tắt.');
      guardStudy(e,scope);
      clip.analysis=part;
      await persist(); // A retry need not resend completed clips.
    }finally{clearTimeout(timer)}
  }
  guardStudy(e,scope);
  if(e.audioSegments!==clips||e.transcript!==initial||e.summaryRows!==rows)throw Error('Bài đã thay đổi, hãy thử lại.');
  const texts=[initial||''],merged=[...(rows||[])];
  for(const {analysis} of clips){
    const text=analysis.transcript.trim();
    if(!texts.includes(text)&&!(initial||'').split('\n\n').includes(text))texts.push(text);
    for(const r of analysis.summaryRows){
      const row={topic:String(r.topic||''),keyPoints:r.keyPoints,action:String(r.action||'')};
      if(!merged.some(x=>x.topic===row.topic&&x.keyPoints===row.keyPoints&&x.action===row.action))merged.push(row);
    }
  }
  e.transcript=texts.filter(Boolean).join('\n\n');
  e.summaryRows=merged;
  return clips;
}
function studyWord(sn){
  const html=clean(sn.body);
  if(!hasEventStudyContent(html))throw Error('Bài soạn chưa có nội dung.');
  return new Blob(['\ufeff<!doctype html><html lang="vi"><meta charset="utf-8"><body><h1>',esc(sn.name),'</h1>',html,'</body></html>'],{type:'application/msword'});
}
function downloadStudyWord(blob,name){
  const a=document.createElement('a'),url=URL.createObjectURL(blob);
  try{
    a.href=url;a.download=String(name||'Bài soạn').replace(/[\\/:*?"<>|]/g,'-')+'.doc';
    document.body.appendChild(a);a.click();
  }finally{a.remove();setTimeout(()=>URL.revokeObjectURL(url),60000)}
}
async function studyWordFile(scope,id,blob){
  const db=await ensureDb(),key='study-word:'+JSON.stringify([scope,id]);
  return new Promise((resolve,reject)=>{
    const tx=db.transaction('workspace',blob?'readwrite':'readonly'),store=tx.objectStore('workspace');
    const req=blob?store.put(blob,key):store.get(key);
    tx.oncomplete=()=>resolve(req.result);
    tx.onerror=tx.onabort=()=>reject(tx.error||Error('Không lưu được bản Word.'));
  });
}
async function redownloadStudy(e){
  const scope=studyScope(),blob=await studyWordFile(scope,e.id);
  guardStudy(e,scope);
  const sn=note(e.savedLibraryNoteId);
  if(!blob&&!sn)throw Error('Chưa có bài soạn trên máy này.');
  downloadStudyWord(blob||studyWord(sn),e.name);
}
async function finalizeStudyRecording(e){
  const scope=studyScope();
  guardStudy(e,scope);
  if(studyAudioJobs.has(e.id)||recState.active&&recState.eventId===e.id)throw Error('Đang xử lý ghi âm.');
  studyAudioJobs.add(e.id);
  try{
    const clips=await mergeStudyClips(e,scope);
    if(!clips)return;
    guardStudy(e,scope);
    const script=e.transcript,manual=e.studyNote||'',summary=e.summaryRows;
    const sn=saveEventStudyToLibrary(e,manual);
    if(!sn||!sn.body)throw Error('Chưa ghép được bài soạn.');
    const body=sn.body,word=studyWord(sn);
    const check=()=>{
      guardStudy(e,scope);
      if(e.audioSegments!==clips||e.transcript!==script||e.studyNote!==manual||e.summaryRows!==summary||
         note(sn.id)?.body!==body||clips.some(c=>!validStudyPart(c.analysis)))throw Error('Nội dung đã đổi, hãy thử lại.');
    };
    await persist();
    check();
    await studyWordFile(scope,e.id,word);
    check();
    downloadStudyWord(word,e.name);
    const backup={audioData:e.audioData,audioMime:e.audioMime,audioSegments:clips,audioCleanedAt:e.audioCleanedAt};
    delete e.audioData;delete e.audioMime;delete e.audioSegments;
    e.audioCleanedAt=new Date().toISOString();
    try{await persist()}catch(err){Object.assign(e,backup);throw err}
    return sn;
  }finally{studyAudioJobs.delete(e.id)}
}
