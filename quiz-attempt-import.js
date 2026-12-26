/* Local-first personal attempt import. Never reads the reference answer. */
'use strict';
const PAI_MAX_FILE=25*1024*1024, PAI_MAX_IMAGE_BYTES=512*1024;
const paiJobs=new Map(), paiPrepared=new Map();
const paiText=s=>String(s||'').normalize('NFC').trim();
const paiQuestion=s=>paiText(s).match(/^(?:câu|question)\s*(\d{1,4})(?:[.):\-]\s*(.*)|$)/iu)||paiText(s).match(/^(\d{1,4})[.):\-](?:\s+(.*)|$)/u);
const paiOption=s=>paiText(s).match(/^(?:[✓✔☑]\s*)?([A-H])[.):]\s*(.*)$/i);
function paiParse(records){
  const rows=new Map(), issues=[]; let current=null, note=false;
  for(const record of records){
    const t=paiText(record.text), q=paiQuestion(t);
    if(q){
      const num=Number(q[1]); note=false;
      if(rows.has(num)){issues.push('Câu '+num+': số câu lặp.');rows.get(num).duplicate=true;current=null;continue;}
      current={num,marks:[],explicit:[],notes:[],images:[],confidence:'',ambiguous:false,ink:false};rows.set(num,current);
    }
    if(!current){if(record.images?.length||record.ink)issues.push('Hình hoặc nét viết chưa xác định được câu.');continue;}
    for(const image of record.images||[])if(!current.images.includes(image))current.images.push(image);
    if(record.ink||(note&&record.images?.length))current.ink=true;
    if(record.comment)current.notes.push(paiText(record.comment));
    if(q)continue;
    const choice=t.match(/^(?:đáp\s*án(?:\s*cá\s*nhân)?|trả\s*lời|answer)\s*[:=]\s*([A-H])\s*$/iu);
    if(choice){current.explicit.push(choice[1].toUpperCase());note=false;continue;}
    if(/^(?:đáp\s*án(?:\s*cá\s*nhân)?|answer)\s*[:=]/iu.test(t)&&t.replace(/^.*?[:=]/,'').trim()){current.ambiguous=true;continue;}
    const conf=t.match(/^(?:độ\s*tự\s*tin|confidence)\s*:\s*(chắc chắn|không chắc|sure|unsure)\s*$/iu);
    if(conf){current.confidence=/^(chắc chắn|sure)$/iu.test(conf[1])?'sure':'unsure';note=false;continue;}
    const n=t.match(/^(?:giải\s*thích|chú\s*thích|ghi\s*chú|lý\s*do|note|explanation)\s*:\s*(.*)$/iu);
    if(n){note=true;if(n[1])current.notes.push(n[1]);continue;}
    const opt=paiOption(t);
    if(opt&&!note){if(record.marked||/^[✓✔☑]/u.test(t))current.marks.push(opt[1].toUpperCase());continue;}
    if(note&&t)current.notes.push(t);
  }
  for(const r of rows.values()){
    const choices=[...new Set([...r.explicit,...r.marks])];
    r.ambiguous ||= choices.length>1;
    r.selected=!r.ambiguous&&choices.length===1?choices[0]:'';
    r.reason=r.notes.filter(Boolean).join('\n');
  }
  return {rows:[...rows.values()],issues};
}
function paiPlan(parsed,questions){
  const counts=new Map();for(const q of questions)counts.set(Number(q.num),(counts.get(Number(q.num))||0)+1);
  const items=[],issues=[...parsed.issues];
  for(const r of parsed.rows){
    const q=questions.find(q=>Number(q.num)===r.num);
    if(r.duplicate){issues.push('Câu '+r.num+': trùng số, không tự nhập.');continue;}
    if(!q||counts.get(r.num)!==1){issues.push('Câu '+r.num+': không khớp số câu duy nhất.');continue;}
    const selected=q.options?.[r.selected]?r.selected:'';
    if(r.ambiguous||r.ink||!selected)issues.push('Câu '+r.num+': kiểm tra đáp án / nét viết.');
    items.push({...r,qid:q.id,selected});
  }
  return {items,issues};
}
async function paiZip(){
  await loadScriptOnce('https://cdn.jsdelivr.net/npm/jszip@3.10.1/dist/jszip.min.js',()=>!!window.JSZip);
  return window.JSZip;
}
const paiNodes=(el,name)=>[...el.getElementsByTagNameNS('*',name)];
const paiAttr=(el,name)=>el?[...el.attributes].find(a=>a.localName===name)?.value||'':'';
function paiXML(xml){const doc=new DOMParser().parseFromString(xml,'application/xml');if(doc.getElementsByTagName('parsererror').length)throw Error('Tài liệu Word không hợp lệ.');return doc;}
async function paiDocx(file){
  const Zip=await paiZip(),zip=await Zip.loadAsync(await file.arrayBuffer());
  const xml=await zip.file('word/document.xml')?.async('string');
  if(!xml)throw Error('Không tìm thấy nội dung Word.');
  const doc=paiXML(xml),rels=await zip.file('word/_rels/document.xml.rels')?.async('string');
  const relationship=new Map(),cache=new Map(),records=[];
  if(rels)for(const el of paiNodes(paiXML(rels),'Relationship')){
    const target=paiAttr(el,'Target').replace(/^\.\//,'').replace(/^\/word\//,'');
    if(paiAttr(el,'TargetMode')!=='External'&&/^media\/[\w.\-]+$/u.test(target))relationship.set(paiAttr(el,'Id'),'word/'+target);
  }
  const commentsXml=await zip.file('word/comments.xml')?.async('string'),comments=new Map();
  if(commentsXml)for(const c of paiNodes(paiXML(commentsXml),'comment'))comments.set(paiAttr(c,'id'),paiNodes(c,'t').map(n=>n.textContent).join(''));
  const seenComments=new Set();
  for(const p of paiNodes(doc,'p')){
    // Nested text boxes are separately read, rather than duplicated inside their parent.
    const runs=paiNodes(p,'r').filter(r=>{let n=r.parentElement;while(n&&n.localName!=='p')n=n.parentElement;return n===p;});
    const text=runs.map(r=>paiNodes(r,'t').map(t=>t.textContent).join('')).join('');
    const marked=runs.some(r=>{
      const pr=[...r.children].find(x=>x.localName==='rPr');if(!pr)return false;
      const on=n=>{const x=paiNodes(pr,n)[0];return x&&!['0','false','none'].includes(paiAttr(x,'val').toLowerCase());};
      const color=paiAttr(paiNodes(pr,'color')[0],'val');
      return on('highlight')||on('b')||on('u')||(/^[a-f\d]{6}$/i.test(color)&&!/^(000000|111111|222222)$/i.test(color));
    });
    const images=[];
    for(const b of paiNodes(p,'blip')){
      const path=relationship.get(paiAttr(b,'embed'));if(!path)continue;
      if(!cache.has(path)){
        const bytes=await zip.file(path)?.async('uint8array'),ext=path.split('.').pop().toLowerCase();
        const mime={png:'image/png',jpg:'image/jpeg',jpeg:'image/jpeg',webp:'image/webp',gif:'image/gif'}[ext];
        if(!bytes||!mime||bytes.length>PAI_MAX_IMAGE_BYTES){cache.set(path,null);continue;}
        const hash=await crypto.subtle.digest('SHA-256',bytes);const id=Array.from(new Uint8Array(hash),b=>b.toString(16).padStart(2,'0')).join('');
        const b64=await zip.file(path).async('base64');cache.set(path,{id,src:'data:'+mime+';base64,'+b64});
      }
      const image=cache.get(path);if(image)images.push(image.id);
    }
    let comment='';
    for(const c of paiNodes(p,'commentReference')){const id=paiAttr(c,'id');if(!seenComments.has(id)&&comments.has(id)){seenComments.add(id);comment+=comments.get(id)+'\n';}}
    records.push({text,marked,images,comment,ink:paiNodes(p,'ink').length>0||paiNodes(p,'shape').length>0||paiNodes(p,'blip').length>images.length});
  }
  return {records,pool:Object.fromEntries([...cache.values()].filter(Boolean).map(x=>[x.id,x.src]))};
}
async function paiOCR(){
  await loadScriptOnce('https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js',()=>!!window.Tesseract);
  return window.Tesseract.createWorker('vie+eng',1,{workerPath:'https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.worker.min.js'});
}
async function paiImagePool(canvas,y0,y1,pool){
  const crop=document.createElement('canvas'),h=Math.max(1,y1-y0);
  const scale=Math.min(1,1600/canvas.width,2200/h);
  crop.width=Math.max(1,Math.round(canvas.width*scale));crop.height=Math.max(1,Math.round(h*scale));
  crop.getContext('2d').drawImage(canvas,0,y0,canvas.width,h,0,0,crop.width,crop.height);
  let src=crop.toDataURL('image/jpeg',0.88);
  if(src.length>PAI_MAX_IMAGE_BYTES*1.33)src=crop.toDataURL('image/jpeg',0.67);
  if(src.length>PAI_MAX_IMAGE_BYTES*1.33)return null;
  const hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(src));
  const id=Array.from(new Uint8Array(hash),b=>b.toString(16).padStart(2,'0')).join('');
  pool[id]=src;crop.width=0;crop.height=0;return id;
}
async function paiRaster(canvas,worker,pool){
  const {data}=await worker.recognize(canvas);
  const lines=(data.lines||[]).filter(l=>paiText(l.text));
  const records=lines.length?lines.map(l=>({text:l.text})):String(data.text||'').split(/\r?\n/).map(text=>({text}));
  const headings=records.map((r,i)=>paiQuestion(r.text)?i:-1).filter(i=>i>=0);
  const issues=[];
  for(let k=0;k<headings.length;k++){
    const i=headings[k],next=headings[k+1],box=lines[i]?.bbox;
    if(!box&&headings.length>1){issues.push('Chưa xác định được vị trí hình câu '+paiQuestion(records[i].text)[1]+'.');continue;}
    const y0=Math.max(0,Math.floor(box?.y0||0)-8),y1=Math.min(canvas.height,Math.ceil(lines[next]?.bbox?.y0||canvas.height));
    if(y1<=y0)continue;
    const id=await paiImagePool(canvas,y0,y1,pool);
    if(id)records[i].images=[id];else issues.push('Vùng ảnh vượt giới hạn lưu.');
    records[i].ink=true;
  }
  if(!headings.length)issues.push('OCR chưa xác định được số câu trong ảnh.');
  return {records,issues};
}
async function paiPdf(file){
  await loadScriptOnce('https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.min.js',()=>!!window.pdfjsLib);
  window.pdfjsLib.GlobalWorkerOptions.workerSrc='https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.worker.min.js';
  const pdf=await window.pdfjsLib.getDocument({data:await file.arrayBuffer()}).promise,records=[],issues=[],pool={};let worker=null,ocrFailed=false;
  try{for(let n=1;n<=pdf.numPages;n++){
    const p=await pdf.getPage(n),tc=await p.getTextContent();
    const lines=pdfItemsToMarkdownLines(tc.items);
    const ann=await p.getAnnotations(),hasInk=ann.some(a=>['Ink','Highlight','Circle','FreeText','Text','Underline','StrikeOut'].includes(a.subtype));
    if(lines&&!hasInk){records.push(...lines.split('\n').map(text=>({text})));continue;}
    if(!ocrFailed){
      try{
        worker||=await paiOCR();
        const base=p.getViewport({scale:1}),view=p.getViewport({scale:Math.min(2,1800/base.width)}),canvas=document.createElement('canvas');
        canvas.width=Math.ceil(view.width);canvas.height=Math.ceil(view.height);
        await p.render({canvasContext:canvas.getContext('2d'),viewport:view}).promise;
        const result=await paiRaster(canvas,worker,pool);
        // Use OCR's location-based source for scans; preserve precise native text as a fallback.
        if(result.records.some(r=>paiQuestion(r.text)))records.push(...result.records);
        else if(lines)records.push(...lines.split('\n').map(text=>({text})));
        issues.push(...result.issues.map(x=>'Trang '+n+': '+x));
        canvas.width=0;canvas.height=0;
      }catch{ocrFailed=true;issues.push('Trang '+n+': không chạy được OCR cục bộ; cần kiểm tra phần hình.');if(lines)records.push(...lines.split('\n').map(text=>({text})));}
    }else{issues.push('Trang '+n+': chưa nhận diện phần hình.');if(lines)records.push(...lines.split('\n').map(text=>({text}))); }
  }}finally{if(worker)await worker.terminate();await pdf.destroy();}
  return {records,pool,issues};
}
async function paiPhoto(file){
  const url=URL.createObjectURL(file);let worker;
  try{
    const im=new Image();im.src=url;await im.decode();
    const scale=Math.min(1,1800/im.naturalWidth,3200/im.naturalHeight);
    const canvas=document.createElement('canvas');canvas.width=Math.max(1,Math.round(im.naturalWidth*scale));canvas.height=Math.max(1,Math.round(im.naturalHeight*scale));
    canvas.getContext('2d').drawImage(im,0,0,canvas.width,canvas.height);
    worker=await paiOCR();const pool={},result=await paiRaster(canvas,worker,pool);return {...result,pool};
  }finally{if(worker)await worker.terminate();URL.revokeObjectURL(url);}
}
async function paiRead(file){
  if(file.size>PAI_MAX_FILE)throw Error('Tệp vượt quá 25 MB. Vui lòng chia thành phần nhỏ hơn.');
  if(/\.docx$/i.test(file.name))return paiDocx(file);
  if(/\.pdf$/i.test(file.name))return paiPdf(file);
  if(/\.(png|jpe?g|webp)$/i.test(file.name))return paiPhoto(file);
  if(/\.(txt|md)$/i.test(file.name))return {records:(await file.text()).split(/\r?\n/).map(text=>({text})),pool:{}};
  throw Error('Chỉ hỗ trợ Word, PDF, PNG, JPEG, WebP và TXT.');
}
// Only call the configured server for a bounded batch of unresolved annotated regions.
async function paiVision(parsed,result,qz,owner){
  if(currentUser?.id!==owner||!getSbClient()?.functions)return;
  const plan=paiPlan(parsed,qz.questions),regions=[],seen=new Set();
  for(const item of plan.items){
    if(!item.ink||(item.selected&&item.reason))continue;
    const q=qz.questions.find(q=>q.id===item.qid);
    for(const imageId of item.images){
      const image=result.pool[imageId];
      if(!image||!/^data:image\/(jpeg|png);base64,/.test(image)||(q.stemImages||[]).includes(image)||seen.has(item.qid))continue;
      regions.push({id:item.qid,image});seen.add(item.qid);break;
    }
    if(regions.length===4)break;
  }
  if(!regions.length)return;
  try{
    const {data,error}=await getSbClient().functions.invoke('smart-import-vision',{body:{action:'extract',quizId:qz.id,regions}});
    if(currentUser?.id!==owner)return;
    if(error||!data?.results){parsed.issues.push('AI Vision chưa khả dụng; giữ ảnh gốc và kiểm tra phần nét viết.');return;}
    for(const region of regions){
      const item=plan.items.find(r=>r.qid===region.id),q=qz.questions.find(q=>q.id===region.id);
      const raw=parsed.rows.find(r=>r.num===item.num),out=data.results[region.id];
      if(!raw||!out)continue;
      if(!raw.selected&&typeof out.selected==='string'&&q.options?.[out.selected]){raw.selected=out.selected;raw.ambiguous=false;}
      if(!raw.reason&&typeof out.reason==='string'&&out.reason.length<=1500)raw.reason=out.reason;
    }
    if(data.limited||data.failed)parsed.issues.push('AI Vision đạt giới hạn hoặc chưa xử lý được hết; kết quả cục bộ và ảnh gốc vẫn được giữ.');
  }catch{if(currentUser?.id===owner)parsed.issues.push('AI Vision chưa khả dụng; kết quả cục bộ vẫn được giữ.');}
}
async function paiUsage(){
  const owner=currentUser?.id;if(currentUser?.app_metadata?.smart_import_admin!==true)return;
  modal('AI Usage','<p>Đang tải thống kê hôm nay (UTC)…</p>');
  try{
    const {data,error}=await getSbClient().functions.invoke('smart-import-vision',{body:{action:'usage'}});
    if(currentUser?.id!==owner)return;
    if(error||!data)throw Error('Chưa cấu hình dịch vụ Vision hoặc migration thống kê.');
    const label=(name,val)=>'<p><b>'+esc(name)+'</b>: '+esc(String(val??'—'))+'</p>';
    modal('AI Usage · hôm nay (UTC)',label('Vision',data.enabled?'Đã bật':'Đang tắt')+label('Model',data.model)+label('Lượt gọi',data.calls+' / '+data.teamLimit)+label('Vùng gửi AI',data.regions)+label('Token đầu vào đã báo',data.input)+label('Token đầu ra đã báo',data.output)+label('Lượt chưa có số token',data.unknown)+label('Lượt lỗi',data.errors)+'<p class="muted">Số token thiếu không được xem là 0 usage; không ước tính chi phí khi chưa có đơn giá.</p>');
  }catch(e){if(currentUser?.id===owner)modal('AI Usage','<p>'+esc(e.message)+'</p>');}
}
const paiUrls=new Map();
function paiClearSession(){
  paiPrepared.clear();
  for(const url of paiUrls.values())URL.revokeObjectURL(url);
  paiUrls.clear();
}
function paiValidPath(path){return typeof path==='string'&&/^[a-zA-Z0-9_-]{1,100}\/[a-zA-Z0-9_-]{1,100}\/[a-f0-9]{64}\.(png|jpg|webp|gif)$/.test(path);}
async function paiStoreImages(row,qz,plan,pool,owner){
  const refs={},existing=pqData(row).importImages||{};
  for(const item of plan.items){
    const q=qz.questions.find(q=>q.id===item.qid);
    for(const id of item.images){
      if(existing[id]){refs[id]=existing[id];continue;}
      const src=pool[id];
      if(!src||refs[id]||(q?.stemImages||[]).includes(src))continue;
      if(currentUser?.id!==owner)throw Error('Phiên đăng nhập đã thay đổi.');
      const m=src.match(/^data:image\/(png|jpeg|webp|gif);base64,([A-Za-z0-9+/=]+)$/);
      if(!m||!/^[a-f0-9]{64}$/.test(id))continue;
      const path=qz.id+'/'+owner+'/'+id+'.'+(m[1]==='jpeg'?'jpg':m[1]);
      if(!paiValidPath(path))throw Error('Mã hình ảnh không hợp lệ.');
      const bytes=Uint8Array.from(atob(m[2]),c=>c.charCodeAt(0));
      const {error}=await getSbClient().storage.from('quiz-attempt-images').upload(path,new Blob([bytes],{type:'image/'+m[1]}),{upsert:false,contentType:'image/'+m[1],cacheControl:'3600'});
      if(error&&!['409','Duplicate'].includes(String(error.statusCode||error.code))&&!/already exists|duplicate/i.test(error.message||''))throw Error('Chưa lưu được ảnh gốc. Bài làm chưa bị thay đổi; hãy thử lại sau khi cấu hình kho ảnh.');
      refs[id]=path;
    }
  }
  return refs;
}
function paiImageHtml(payload,ids){
  return (ids||[]).map(id=>payload?.importImages?.[id]).filter(Boolean).map(src=>paiValidPath(src)?'<details data-pai-path="'+esc(src)+'"><summary>Hình ghi chú gốc</summary><div class="pai-image-body"></div></details>':typeof src==='string'&&/^data:image\/(png|jpeg|webp|gif);base64,[A-Za-z0-9+/=]+$/.test(src)?'<img loading="lazy" style="max-width:100%;max-height:420px;object-fit:contain" alt="Ghi chú gốc" src="'+src+'">':'').join('');
}
document.addEventListener('toggle',async ev=>{
  const el=ev.target,path=el?.dataset?.paiPath;
  if(!el?.open||!paiValidPath(path))return;
  const host=el.querySelector('.pai-image-body'),owner=currentUser?.id;
  if(!host||host.dataset.loading||host.querySelector('img')||!owner)return;
  host.dataset.loading='1';host.textContent='Đang tải hình…';
  try{
    const cacheKey=owner+':'+path;let url=paiUrls.get(cacheKey);
    if(!url){
      const {data,error}=await getSbClient().storage.from('quiz-attempt-images').download(path);
      if(error||!data)throw Error('download failed');
      if(currentUser?.id!==owner)return;
      url=URL.createObjectURL(data);paiUrls.set(cacheKey,url);
      while(paiUrls.size>20){const k=paiUrls.keys().next().value;if(k===cacheKey)break;URL.revokeObjectURL(paiUrls.get(k));paiUrls.delete(k);}
    }
    if(currentUser?.id!==owner||!host.isConnected)return;
    const img=document.createElement('img');img.alt='Ghi chú gốc';img.style.cssText='max-width:100%;max-height:420px;object-fit:contain';img.src=url;host.replaceChildren(img);
  }catch{host.textContent='Chưa tải được hình. Đóng và mở lại để thử.';}finally{delete host.dataset.loading;}
},true);
function paiApply(row,qz,plan,pool){
  let changed=0;const p=pqData(row);p.importImages||={};p.importRevisions||={};
  for(const item of plan.items){
    const q=qz.questions.find(q=>q.id===item.qid);if(!q)continue;
    const d=pqDraft(row,q),selected=item.selected||d.selected,reason=item.reason||(selected===d.selected?d.reason:''),confidence=item.confidence||(selected===d.selected?d.confidence:''),images=[...new Set([...(d.importImages||[]),...item.images.filter(id=>(pool[id]||p.importImages[id])&&!(q.stemImages||[]).includes(pool[id]))])];
    if(!selected&&!reason&&!images.length)continue;
    if(d.selected===selected&&d.reason===reason&&d.confidence===confidence&&JSON.stringify(d.importImages||[])===JSON.stringify(images))continue;
    pqRecord(row,q);
    // Store only new content once across revisions. Do not copy existing question figures.
    for(const id of item.images)if(pool[id]&&!p.importImages[id]&&!(q.stemImages||[]).includes(pool[id]))p.importImages[id]=pool[id];
    const validImages=images.filter(id=>p.importImages[id]);
    Object.assign(d,{selected,reason,confidence,importImages:validImages});
    if(selected&&item.selected)d.question=pqSnapshot(q);
    (p.importRevisions[q.id]||=[]).push({selected,reason,confidence,images:validImages,at:new Date().toISOString()});
    pqRecord(row,q);changed++;
  }
  return changed;
}
function paiExport(qz){
  return paiZip().then(async Zip=>{
    const x=s=>String(s??'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
    const para=s=>'<w:p><w:r><w:t xml:space="preserve">'+x(s)+'</w:t></w:r></w:p>';
    const z=new Zip(),rels=[],missing=[],dimensions=new Map();
    for(const src of new Set(qz.questions.flatMap(q=>q.stemImages||[]))){
      if(!/^data:image\/(png|jpeg|gif);base64,/i.test(src))continue;
      try{const im=new Image();im.src=src;await im.decode();if(im.naturalWidth&&im.naturalHeight){const scale=Math.min(4200000/im.naturalWidth,5500000/im.naturalHeight);dimensions.set(src,[Math.round(im.naturalWidth*scale),Math.round(im.naturalHeight*scale)]);}}catch{}
    }
    const fig=(src,num)=>{
      const m=String(src||'').match(/^data:image\/(png|jpeg|gif);base64,([A-Za-z0-9+/=]+)$/);
      if(!m||!dimensions.has(src)){missing.push(num);return para('[Hình: xem câu '+num+' trên web]');}
      const [cx,cy]=dimensions.get(src);const n=rels.length+1,ext=m[1]==='jpeg'?'jpg':m[1],name='image'+n+'.'+ext;
      z.file('word/media/'+name,m[2],{base64:true});
      rels.push('<Relationship Id="rId'+n+'" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/'+name+'"/>');
      return '<w:p><w:r><w:drawing><wp:inline><wp:extent cx="'+cx+'" cy="'+cy+'"/><wp:docPr id="'+n+'" name="Image '+n+'"/><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic><pic:nvPicPr><pic:cNvPr id="'+n+'" name="'+name+'"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="rId'+n+'"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="'+cx+'" cy="'+cy+'"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p>';
    };
    z.file('[Content_Types].xml','<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Default Extension="jpg" ContentType="image/jpeg"/><Default Extension="gif" ContentType="image/gif"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>');
    z.file('_rels/.rels','<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>');
    z.file('word/document.xml','<?xml version="1.0"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><w:body>'+para(qz.title)+qz.questions.map(q=>para('Câu '+q.num+'. '+q.stem)+(q.stemImages||[]).map(src=>fig(src,q.num)).join('')+Object.entries(q.options||{}).filter(([,v])=>v).map(([k,v])=>para(k+'. '+v)).join('')+para('Đáp án: ')+para('Độ tự tin: ')+para('Giải thích: ')).join('')+'</w:body></w:document>');
    z.file('word/_rels/document.xml.rels','<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'+rels.join('')+'</Relationships>');
    if(missing.length)toast('Một số hình không thể nhúng. Xem hình gốc trên web: '+[...new Set(missing)].join(', '));
    const blob=await z.generateAsync({type:'blob',mimeType:'application/vnd.openxmlformats-officedocument.wordprocessingml.document'}),url=URL.createObjectURL(blob),a=document.createElement('a');
    a.href=url;a.download='Bai-lam-'+String(qz.title).replace(/[^\p{L}\p{N} -]/gu,'')+'.docx';a.click();setTimeout(()=>URL.revokeObjectURL(url),1500);
  });
}
function paiShow(qz,row,prepared){
  const {owner,key,signature,plan,result}=prepared;
  if(currentUser?.id!==owner||quizState.activeId!==qz.id||page!=='review')return;
  const count=plan.items.filter(x=>x.selected||x.reason||x.images.length).length;
  modal('Kiểm tra bài nhập','<p>Nhận diện '+count+'/'+qz.questions.length+' câu có nội dung. Các câu thiếu vẫn được giữ nguyên.</p>'+ (plan.issues.length?'<details open><summary>'+plan.issues.length+' lưu ý cần kiểm tra</summary><ul>'+plan.issues.map(x=>'<li>'+esc(x)+'</li>').join('')+'</ul></details>':'')+'<div style="max-height:45vh;overflow:auto">'+plan.items.filter(x=>x.selected||x.reason||x.images.length).map(x=>'<p><b>Câu '+x.num+' · '+esc(x.selected||'—')+'</b><br>'+esc(x.reason||'Chưa có giải thích')+(x.images.length?' · '+x.images.length+' ảnh':'')+'</p>'+paiImageHtml({importImages:result.pool},x.images)).join('')+'</div><button type="button" class="primary" id="paiApply">Xác nhận nhập bản nháp</button> <button type="button" id="paiDiscard">Bỏ kết quả nhập</button>');
  document.getElementById('paiDiscard').onclick=()=>{paiPrepared.delete(key);dlg.close();};
  document.getElementById('paiApply').onclick=async()=>{
    if(currentUser?.id!==owner||quizState.activeId!==qz.id)return;
    const now=quizById(qz.id),target=now&&pqOwnAny(now);
    if(!target||target.icon_id!==row.icon_id||signature!==JSON.stringify(now.questions.map(q=>[q.id,q.num,q.stem,q.options])))return toast('Bộ đề đã đổi. Nhập lại file.');
    const button=document.getElementById('paiApply');button.disabled=true;
    let refs;try{refs=await paiStoreImages(target,now,plan,result.pool,owner);}catch(e){button.disabled=false;toast(e.message);return;}
    if(currentUser?.id!==owner||quizState.activeId!==qz.id)return;
    const latest=quizById(qz.id),active=latest&&pqOwnAny(latest);
    if(!active||active.icon_id!==row.icon_id||signature!==JSON.stringify(latest.questions.map(q=>[q.id,q.num,q.stem,q.options]))){button.disabled=false;toast('Bộ đề đã thay đổi, hãy nhập lại.');return;}
    const changed=paiApply(active,latest,plan,refs);
    const synced=changed?await pqTouch(active,true):true;
    paiPrepared.delete(key);
    if(currentUser?.id!==owner||quizState.activeId!==qz.id)return;
    dlg.close();pqIcon=active.icon_id;quizState.mode='personal';render();
    toast(changed?(synced?'Đã nhập '+changed+' câu vào bản nháp.':'Đã lưu bản nháp trên máy; hãy đồng bộ lại.'):'Không có thay đổi mới.');
  };
}
function paiOpen(qz,row){
  const owner=currentUser?.id,key=owner+':'+qz.id;
  if(paiJobs.has(key)){toast('Bài làm đang được phân tích.');return;}
  if(paiPrepared.has(key)){paiShow(qz,row,paiPrepared.get(key));return;}
  const signature=JSON.stringify(qz.questions.map(q=>[q.id,q.num,q.stem,q.options]));
  modal('Nhập bài làm','<p>Chọn Word, PDF hoặc ảnh bài làm. Cỏ Ba Lá tự nhận diện đáp án và ghi chú; không tự nộp bài.</p><input type="file" id="paiFile" accept=".docx,.pdf,.txt,.md,.png,.jpg,.jpeg,.webp"><p class="muted">Ảnh và PDF scan được thử OCR trên thiết bị. Nếu quản trị viên đã bật Vision, tối đa 4 vùng ghi chú khó nhận diện có thể được gửi đến dịch vụ AI; không gửi cả file. Kiểm tra lại trước khi lưu.</p><p id="paiStatus" role="status"></p>');
  document.getElementById('paiFile').onchange=async ev=>{
    const file=ev.target.files[0];if(!file||paiJobs.has(key))return;
    paiJobs.set(key,true);ev.target.disabled=true;
    const status=document.getElementById('paiStatus');if(status)status.textContent='Đang phân tích bài làm…';
    try{
      const result=await paiRead(file),parsed=paiParse(result.records);parsed.issues.push(...(result.issues||[]));
      if(currentUser?.id!==owner)return;
      const fresh=quizById(qz.id),own=fresh&&pqOwnAny(fresh);
      if(!own||own.icon_id!==row.icon_id||signature!==JSON.stringify(fresh.questions.map(q=>[q.id,q.num,q.stem,q.options])))throw Error('Bộ đề đã thay đổi. Vui lòng nhập lại.');
      await paiVision(parsed,result,fresh,owner);
      if(currentUser?.id!==owner)return;
      const plan=paiPlan(parsed,fresh.questions);
      const count=plan.items.filter(x=>x.selected||x.reason||x.images.length).length;
      if(!count)throw Error('Chưa nhận diện được câu nào. Hãy kiểm tra định dạng hoặc nhập trực tiếp.');
      const prepared={owner,key,signature,plan,result};paiPrepared.set(key,prepared);
      if(quizState.activeId!==qz.id||page!=='review'||!status?.isConnected){toast('Đã phân tích. Bấm Nhập bài làm để kiểm tra và xác nhận.');return;}
      paiShow(fresh,own,prepared);
    }catch(e){if(currentUser?.id===owner){if(status?.isConnected)status.textContent=e.message;else toast(e.message);}}finally{paiJobs.delete(key);if(ev.target.isConnected)ev.target.disabled=false;}
  };
}
