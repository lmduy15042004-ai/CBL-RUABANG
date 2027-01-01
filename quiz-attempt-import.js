/* Local-first personal attempt import. Never reads the reference answer. */
'use strict';
const PAI_MAX_FILE=25*1024*1024, PAI_MAX_IMAGE_BYTES=512*1024;
const paiEvidence=new Map(),paiJobs=new Map(), paiPrepared=new Map();
const paiText=s=>String(s||'').normalize('NFC').trim();
const paiQuestion=s=>paiText(s).match(/^(?:câu|question)\s*(\d{1,4})\s*(?:[.):\-]\s*([\s\S]*)|$)/iu)||paiText(s).match(/^(\d{1,4})[.):\-](?:\s+([\s\S]*)|$)/u);
const paiOption=s=>paiText(s).match(/^(?:[✓✔☑]\s*)?([A-H])[.):]\s*([\s\S]*)$/i);
const paiNorm=s=>paiText(s).replace(/\s+/gu,' ');
const paiOptions=q=>Object.entries(q.options||{}).filter(([,v])=>v).map(([k,v])=>[k,paiNorm(v)]).sort(([a],[b])=>a.localeCompare(b));
function paiParse(records){
  const rows=new Map(),issues=[];let current=null,note=false,tagged=false;
  for(const record of records){
    if(record.tableRow){rows.set(record.tableRow.num,record.tableRow);continue;}
    const t=paiText(record.text),q=paiQuestion(t);
    if(record.meta)tagged=true;
    if(q){
      const num=Number(q[1]);note=false;
      if(rows.has(num)){rows.get(num).duplicate=true;}
      current={num,stem:paiNorm(q[2]),meta:record.meta,options:{},marks:[],explicit:[],notes:[],images:[],confidence:'',ambiguous:false,ink:false};
      if(rows.has(num)){current.duplicate=true;rows.set(Symbol(),current);}else rows.set(num,current);
    }
    if(!current){if(record.images?.length||record.ink)issues.push('Hình hoặc nét viết chưa xác định được câu.');continue;}
    for(const image of record.images||[])if(!current.images.includes(image))current.images.push(image);
    if(record.ink||(note&&record.images?.length))current.ink=true;
    if(record.unsupported)current.unsupported=true;
    if(record.comment)current.notes.push(paiText(record.comment));
    if(q)continue;
    const choice=t.match(/^(?:(?:đáp\s*án(?:\s*cá\s*nhân)?|trả\s*lời|answer)\s*[:=]\s*|chọn(?:\s*[:=]\s*|\s+))(.*)$/iu);
    if(choice&&note){current.notes.push(t);continue;}
    if(choice){
      note=false;
      const keys=choiceLetters(choice[1]);
      if(keys.length)current.explicit.push(keys.join('/'));
      else if(choice[1])current.ambiguous=true;
      continue;
    }
    const conf=t.match(/^(?:độ\s*tự\s*tin|confidence)\s*:\s*(.*)$/iu);
    if(conf){
      note=false;
      if(conf[1]){
        const value=/^(chắc chắn|sure)$/iu.test(conf[1])?'sure':/^(không chắc|unsure)$/iu.test(conf[1])?'unsure':'';
        if(!value||(current.confidence&&current.confidence!==value))current.ambiguous=true;
        current.confidence=value;
      }
      continue;
    }
    const n=t.match(/^(?:giải\s*thích|chú\s*thích|ghi\s*chú|lý\s*do|note|explanation)\s*:\s*([\s\S]*)$/iu);
    if(n){note=true;if(n[1])current.notes.push(n[1]);continue;}
    const opt=paiOption(t);
    if(opt&&note&&/^[✓✔☑]/u.test(t)){current.ambiguous=true;continue;}
    if(opt&&!note){
      const key=opt[1].toUpperCase();
      if(key in current.options)current.ambiguous=true;
      current.options[key]=paiNorm(opt[2]);
      if(record.marked||/^[✓✔☑]/u.test(t))current.marks.push(key);
      continue;
    }
    if(note&&t)current.notes.push(t);
    else if(t)current.unmatched=true;
  }
  for(const r of rows.values()){
    if(r.table)continue;
    const choices=[...new Set([...r.explicit,...r.marks])];
    r.ambiguous ||= choices.length>1;
    r.selected=!r.ambiguous&&choices.length===1?choices[0]:'';
    r.reason=r.notes.filter(Boolean).join('\n');
  }
  if(issues.length){
    const n=issues.length;
    issues.splice(0,n,n+' đoạn có hình hoặc nét viết chưa gắn được với câu hỏi. Kiểm tra cột STT hoặc dùng mẫu Tải đề Word.');
  }
  return {rows:[...rows.values()],issues,tagged};
}
// Compare multisets, including repeated questions. Never fill gaps in one
// worksheet from a different section merely because one question matches.
// Ignore explicit numbering and typography only. Keep clinical values, signs,
// case, negatives and letter-to-option mappings intact.
const paiWordText=s=>paiNorm(s).replace(/[\u200b\ufeff]/gu,'').replace(/ +([,;:?!])/gu,'$1');
const paiInlineNote=/\n\s*((?:giải thích|ghi chú|chú thích|lời giải|lý do)\s*:[\s\S]*)$/iu;
const paiWordStem=q=>paiWordText(q.stem||'').replace(/^(?:(?:câu|question)\s*\d{1,5}\s*[.):]\s*)+/iu,'');
const paiWordKey=q=>JSON.stringify([paiWordStem(q),paiOptions(q).map(([k,v])=>[k,paiWordText(v)])]);
function paiBlankWorksheetRow(r){
  return r.worksheet&&r.selected===''&&!r.ambiguous&&!r.unsupported&&!r.reason&&!r.images?.length&&!r.confidence;
}
function paiWorksheetScope(rows,questions){
  if(!questions.length||!rows.every(r=>r.worksheet))return null;
  const tables=new Map();
  for(const r of rows){
    if(!tables.has(r.table))tables.set(r.table,[]);
    tables.get(r.table).push(r);
  }
  if(tables.size<2)return null;
  const key=paiWordKey;
  const keys=questions.map(key).sort();
  const covers=group=>group.length===keys.length&&group.map(key).sort().every((k,i)=>k===keys[i]);
  if(covers(rows))return null;
  const complete=[...tables].filter(([,group])=>covers(group));
  if(complete.length>1)return {blocked:true};
  if(complete.length===1)return {table:complete[0][0],skipped:rows.length-keys.length};
  const targets=new Set(keys);
  const candidates=[...tables].filter(([,group])=>group.some(r=>targets.has(key(r))));
  // A repeated but entirely blank question in a different section is not
  // competing evidence. Never import from two partial sections.
  const relevant=candidates.length>1?candidates.filter(([,group])=>
    group.some(r=>!paiBlankWorksheetRow(r))):candidates;
  if(relevant.length===1){
    const [table,group]=relevant[0];
    return {table,skipped:rows.length-group.length};
  }
  return {blocked:true};
}
function paiWordMismatch(r,questions){
  const same=questions.filter(q=>paiWordStem(q)===paiWordStem(r));
  if(same.length>1)return 'nhiều câu trùng nội dung. Chưa xác định được câu duy nhất.';
  if(!same.length)return 'nội dung câu hỏi không khớp. Kiểm tra lại đề hoặc tải mẫu mới.';
  const q=same[0];
  const labels=[...new Set([...Object.keys(r.options),...Object.keys(q.options||{})])];
  const changed=labels.filter(k=>paiWordText(r.options[k])!==paiWordText(q.options?.[k]));
  if(changed.length)return 'khác phương án '+changed.join(', ')+' so với câu '+q.num+' trên web. Chưa chuyển đáp án.';
  return 'hình hoặc mã câu không khớp. Chưa chuyển đáp án.';
}
function paiPlan(parsed,questions,quizId){
  const items=[],issues=[...parsed.issues],conflicts=[],pool=parsed.pool||{};
  const rejected=[];
  const reject=(r,why)=>{rejected.push({...r,why});conflicts.push(r.num);issues.push((r.table?'Bảng '+r.table+', STT '+r.sourceNum:'Câu '+r.num)+': '+why);};
  const wrong=parsed.blocked||parsed.rows.some(r=>r.meta?.quiz&&r.meta.quiz!==quizId);
  const matches=new Map();
  let blank=0;
  const section=!wrong&&!parsed.tagged&&paiWorksheetScope(parsed.rows,questions);
  if(section?.blocked){
    issues.push('Không xác định được một bảng duy nhất. Tách riêng bảng của đề đang mở rồi nhập lại. Chưa lưu thay đổi.');
    return {items,issues,conflicts:parsed.rows.map(r=>r.num),source:parsed.rows,rejected:parsed.rows,requiresOrigin:true};
  }
  const wordIndex=new Map();
  if(!parsed.tagged&&parsed.rows.some(r=>r.worksheet)){
    for(const q of questions){
      const key=paiWordKey(q);
      if(!wordIndex.has(key))wordIndex.set(key,[]);
      wordIndex.get(key).push(q);
    }
  }
  for(const r of parsed.rows){
    if(section&&r.table!==section.table)continue;
    if(wrong){reject(r,parsed.blocked||'tệp thuộc bộ đề khác.');continue;}
    if(r.duplicate){reject(r,'trùng số.');continue;}
    if(parsed.tagged&&(!r.meta||!r.verified)){reject(r,r.problem||'thiếu mã hoặc phiên bản không khớp.');continue;}
    if(r.unsupported){reject(r,'hình, nét viết hoặc thay đổi chưa đọc được. Kiểm tra tệp gốc.');continue;}
    const worksheet=r.worksheet&&!parsed.tagged&&!r.meta;
    if(worksheet&&paiBlankWorksheetRow(r)){
      blank++;continue;
    }
    const options=JSON.stringify(paiOptions(r));
    let found=worksheet?(paiWordStem(r)&&paiOptions(r).length?
      (wordIndex.get(paiWordKey(r))||[]).filter(q=>!q.stemImages?.length):[]):questions.filter(q=>(!r.meta||q.id===r.meta.id)&&r.stem&&r.stem===paiNorm(q.stem)&&
      Object.keys(r.options).length&&options===JSON.stringify(paiOptions(q))&&
      (q.stemImages||[]).every(src=>r.images.some(id=>pool[id]===src)));
    // Repeated questions in different source sections require the original
    // table coordinates as well as matching text, choices and figures.
    if(r.worksheet&&found.length>1&&Number.isInteger(r.sourceNum)&&r.worksheetSource){
      const source=paiNorm(r.worksheetSource.split('\n').map(s=>s.trim()).filter(Boolean).join(' · '));
      found=found.filter(q=>q.sourceNum===r.sourceNum&&paiNorm(q.source)===source);
    }
    if(r.table&&found.length>1&&r.section){
      found=found.filter(q=>q.sourceSection===r.section&&Number(q.sourceNum)===r.sourceNum&&
        q.sourceLocation?.table===r.table&&q.sourceLocation.row===r.sourceRow);
    }
    if(r.unmatched||found.length!==1){reject(r,worksheet?paiWordMismatch(r,questions):'không khớp duy nhất nội dung, hình và các lựa chọn.');continue;}
    const q=found[0];
    if(r.table&&r.figureIds.some(id=>!(q.stemImages||[]).includes(pool[id]))){
      reject(r,'hình trong đề đã thay đổi.');continue;
    }
    if(!matches.has(q))matches.set(q,[]);
    matches.get(q).push(r);
  }
  for(const [q,rows] of matches){
    if(rows.length>1){for(const r of rows)reject(r,'nhiều dòng cùng trỏ đến một câu.');continue;}
    const r=rows[0];
    if(r.ambiguous||r.selected&&!choiceValid(q,r.selected)){reject(r,r.worksheet?'đáp án hoặc màu tô chưa rõ. Hãy kiểm tra thủ công.':r.table?'ghi đáp án như A hoặc A/C, không kèm dấu * hay dấu chọn mâu thuẫn.':'đáp án hoặc độ tự tin không rõ.');continue;}

    const images=r.images.filter(id=>!(q.stemImages||[]).includes(pool[id]));
    if(r.ink)issues.push('Câu '+r.num+': kiểm tra nét viết.');
    items.push({...r,qid:q.id,displayNum:q.num,images});
  }
  return {items,issues,conflicts,blank,section,source:parsed.rows,rejected,info:parsed.info,requiresOrigin:true};
}
async function paiZip(){
  await loadScriptOnce('https://cdn.jsdelivr.net/npm/jszip@3.10.1/dist/jszip.min.js',()=>!!window.JSZip);
  return window.JSZip;
}
const paiNodes=(el,name)=>[...el.getElementsByTagNameNS('*',name)];
const paiAttr=(el,name)=>el?[...el.attributes].find(a=>a.localName===name)?.value||'':'';
function paiXML(xml){const doc=new DOMParser().parseFromString(xml,'application/xml');if(doc.getElementsByTagName('parsererror').length)throw Error('Tài liệu Word không hợp lệ.');return doc;}
const paiSignature=qz=>JSON.stringify(qz.questions.map(q=>[q.id,q.num,q.stem,q.options,q.stemImages]));
const paiState=d=>JSON.stringify([d?.selected||'',d?.confidence||'',d?.reason||'',d?.importImages||[],...(d?.worksheetSource?[d.worksheetSource]:[])]);
const paiBaseline=(row,q)=>paiState(pqData(row).drafts?.[q.id]);
function paiHash(value){return paiDigest(new TextEncoder().encode(JSON.stringify(value)));}
async function paiDigest(bytes){
  const hash=await crypto.subtle.digest('SHA-256',bytes);
  return Array.from(new Uint8Array(hash),b=>b.toString(16).padStart(2,'0')).join('');
}
function paiIdentity(qz,row){
  return [qz.title,'Mã đề '+qz.id,pqMember(row.icon_id)?.name||row.icon_id,qz.questions.length+' câu'].join(' · ');
}
// A digest detects content changes, never chronology or authorship.
const paiOwner=row=>paiHash([pqProject(),row.user_id,row.icon_id]);
async function paiManifest(qz,row){
  return {schema:'2.0.0',quizId:qz.id,exportId:crypto.randomUUID(),exported:new Date().toISOString(),
    owner:await paiOwner(row),revision:await paiHash(paiSignature(qz)),count:qz.questions.length};
}
// Keep low-entropy answer fingerprints outside the worksheet. Missing receipts
// permit manual review of empty destinations only, never replacement of a draft.
const paiReceipts=new Map();
const paiReceiptKey=doc=>'cbl:export:'+doc.owner+':'+doc.exportId;
function paiRemember(tags){
  if(!tags.length)return;
  const key=paiReceiptKey(tags[0].doc);
  paiReceipts.set(key,tags);
  try{sessionStorage.setItem(key,JSON.stringify(tags));}catch{}
}
function paiReceipt(doc){
  const key=paiReceiptKey(doc);
  if(paiReceipts.has(key))return paiReceipts.get(key);
  try{const data=JSON.parse(sessionStorage.getItem(key));return Array.isArray(data)?data:null;}catch{return null;}
}
const paiFields=['selected','confidence','reason'];
async function paiMetadata(qz,q,row,doc){
  const baseline=paiBaseline(row,q);
  const fields=doc?await Promise.all(JSON.parse(baseline).slice(0,3).map(paiHash)):[];
  return {...(doc?{doc,fields}:{}),version:doc?2:1,quiz:qz.id,id:q.id,content:await paiHash([q.stem,q.stemImages||[]]),options:await paiHash(paiOptions(q)),base:await paiHash(baseline)};
}
// Schema 2.0 patch releases share the same required fields. Future minor
// versions must opt in explicitly here after compatibility testing.
function paiCompatibleManifest(doc,quizId){
  return typeof doc.schema==='string'&&/^2\.0\.(0|[1-9]\d*)$/.test(doc.schema)&&
    (!('quizId' in doc)||doc.quizId===quizId)&&typeof doc.exportId==='string'&&!!doc.exportId&&
    Number.isSafeInteger(doc.count)&&doc.count>0&&/^[a-f0-9]{64}$/.test(doc.revision)&&
    typeof doc.exported==='string'&&Number.isFinite(Date.parse(doc.exported));
}
async function paiVerify(parsed,qz,row){
  const tags=parsed.rows.map(r=>r.meta).filter(m=>m?.quiz);
  const doc=tags.find(m=>m.doc)?.doc;
  if(tags.some(m=>m.quiz!==qz.id))parsed.blocked='Sai bộ đề. Mở đúng đề và nhập lại.';
  if(doc){
    if(!paiCompatibleManifest(doc,qz.id)||doc.owner!==await paiOwner(row)||
       tags.some(m=>m.version!==2||JSON.stringify(m.doc)!==JSON.stringify(doc)))
      parsed.blocked='Sai thành viên, khác bản xuất hoặc định dạng chưa hỗ trợ. Kiểm tra tệp gốc.';
    if(!parsed.blocked){
      const ids=new Set(tags.map(m=>m.id));
      parsed.info={date:doc.exported,id:doc.exportId,changed:doc.revision!==await paiHash(paiSignature(qz)),
        added:ids.size===doc.count&&tags.length===doc.count?qz.questions.filter(q=>!ids.has(q.id)).length:null};
    }
  }
  if(parsed.blocked)return;
  const receipt=doc&&paiReceipt(doc);
  if(doc&&!receipt)parsed.issues.push('Không có bản gốc trong phiên này. Chỉ có thể chọn câu trống sau khi tự đối chiếu.');
  await Promise.all(parsed.rows.map(async r=>{
    const m=r.meta,q=m&&qz.questions.find(q=>q.id===m.id);
    if(!q||m.quiz!==qz.id){
      if(m?.id&&m.quiz===qz.id){r.retired=true;r.problem='không còn mã câu này. Giữ bản gốc để đối chiếu.';}
      return;
    }
    if(m.version===2&&doc){
      const expected=await paiMetadata(qz,q,row,doc);
      if(m.content!==expected.content||m.options!==expected.options){
        r.problem='Nội dung hoặc lựa chọn đã đổi. Đối chiếu thủ công, không tự đổi đáp án.';return;
      }
      const original=receipt?.find(t=>t.id===m.id);
      if(receipt&&m.slot!==undefined&&receipt[m.slot]?.id!==m.id){
        r.problem='Mã hàng không khớp câu hỏi. Giữ tệp để kiểm tra.';return;
      }
      if(!original){
        if(receipt||paiBaseline(row,q)!==paiState({})){
          r.problem='Thiếu bản gốc để đối chiếu. Giữ bài trên web và kiểm tra tệp.';return;
        }
        r.verified=true;return;
      }
      if(original.quiz!==m.quiz||original.content!==m.content||original.options!==m.options||
         JSON.stringify(original.doc)!==JSON.stringify(doc)){
        r.problem='Mã tệp hoặc câu bị thay đổi. Kiểm tra bản gốc.';return;
      }
      r.meta={...m,base:original.base};
      const d=pqData(row).drafts?.[q.id]||{};
      const last=pqData(row).importRevisions?.[q.id]?.at(-1);
      r.operation=await paiHash([doc.exportId,m.id,r.selected,r.confidence,r.reason,r.images]);
      if(pqData(row).importRevisions?.[q.id]?.some(v=>v.operation===r.operation)){
        r.replayed=true;
      }
      if(r.confidence&&expected.fields[0]!==original.fields[0]&&r.selected!==d.selected){
        r.problem='Đáp án trên web đã đổi. Kiểm tra độ tự tin theo đáp án mới.';return;
      }
      const correction=last?.exportId===doc.exportId&&last?.base===original.base&&paiState(last)===paiState(d);
      for(const [i,k] of paiFields.entries()){
        if(!r[k]||r[k]===d[k])continue;
        if(await paiHash(r[k])===original.fields[i]){r[k]='';continue;}
        if(!correction&&expected.fields[i]!==original.fields[i]){
          r.problem='Word và web cùng sửa '+['đáp án','độ tự tin','giải thích'][i]+'. So sánh trước khi sửa trên web.';return;
        }
      }
      r.verified=true;return;
    }
    const expected=await paiMetadata(qz,q,row);
    if(['version','content','options'].some(k=>m[k]!==expected[k]))return;
    const last=pqData(row).importRevisions?.[q.id]?.at(-1);
    // A corrected copy is safe only if the previous import still matches the web draft.
    if(m.base!==expected.base&&!(last?.base&&last.base===m.base&&paiBaseline(row,q)===paiState(last))){
      r.problem='bản nháp trên web đã thay đổi sau khi xuất Word.';return;
    }
    r.verified=true;
  }));
}
// Only apply this grammar to personal-answer columns. A second choice line
// is conflicting evidence, never silently reinterpret it as an explanation.
function paiCellAnswer(value){
  const raw=paiText(value).replace(/^(?:đáp án(?: cá nhân)?|chọn|answer)\s*[:=]?\s*/iu,'');
  if(/^(?:giải thích|ghi chú|chú thích|lời giải|lý do)\s*:/iu.test(raw)&&!raw.includes('\n'))
    return {answer:'',note:raw,ambiguous:false};
  const match=raw.match(/^([A-F](?:[ \t]*[,;/+&][ \t]*[A-F])*)(?:[ \t]*(?:\r?\n|[:–—]|-[ \t]+|[ \t]+(?=(?:giải thích|ghi chú|lý do)\s*:))[ \t]*([\s\S]+))?$/iu);
  const note=paiText(match?.[2]);
  const ambiguous=!!raw&&(!match||note.split(/\r?\n/).some(line=>
    choiceLetters(line).length||/[✓✔☑✅Ⓐ-Ⓕⓐ-ⓕ]/u.test(line)||
    /^(?:chọn|đáp án|answer)(?=\s|[:=]|$)|^\(?[A-F](?:\s|[.):–—-])/iu.test(line.trim())));
  return {answer:ambiguous?'':choiceLetters(match?.[1]).join('/'),note:ambiguous?'':note,ambiguous};
}
// STT restarts in each Word table. Keep physical rows together and let the
// quiz parser expand shared case text/figures exactly as it did on upload.
async function paiWordTables(doc,byParagraph,pool){
  const children=(node,name)=>[...node.children].filter(x=>x.localName===name);
  const cell=node=>node?paiNodes(node,'p').map(p=>byParagraph.get(p)).filter(Boolean):[];
  const text=records=>paiNorm(records.map(r=>r.text).join(' '));
  const block=r=>({text:r.text,rids:r.images});
  const blocks=[],answers=new Map(),issues=[],unread=[];
  let table=0,found=false;
  const body=paiNodes(doc,'body')[0];
  if(!body)return null;
  for(const node of body.children){
    if(node.localName==='p'&&byParagraph.has(node)){blocks.push(block(byParagraph.get(node)));continue;}
    if(node.localName!=='tbl')continue;
    table++;
    const [header,...rows]=children(node,'tr');
    if(!header)continue;
    const names=children(header,'tc').map(c=>text(cell(c)).toLowerCase());
    const number=names.findIndex(s=>/^(stt|số câu|câu|no\.?|#)$/u.test(s));
    const question=names.findIndex(s=>/^(câu hỏi|nội dung(?: câu hỏi)?|question)$/u.test(s));
    if(number<0||question<0)continue;
    found=true;
    const answer=names.findIndex(s=>/^(đáp án(?: cá nhân)?|trả lời|answer)$/u.test(s));
    const note=names.findIndex(s=>/^(giải thích|ghi chú|chú thích|explanation)$/u.test(s));
    if(answer<0){issues.push('Bảng '+table+' không có cột đáp án cá nhân.');continue;}
    const seen=new Map();
    for(const [i,tr] of rows.entries()){
      const cells=children(tr,'tc').map(cell);
      const stt=text(cells[number]||[]);
      if(cells.length===1||(!stt&&!text(cells[answer]||[]))){
        for(const r of cells.flat())blocks.push({...block(r),kind:'context'});
        continue;
      }
      const parts=cells[question],ans=cells[answer],notes=cells[note]||[];
      if(!/^\d{1,4}$/.test(stt)||!parts?.length||!ans||cells.length!==names.length){
        unread.push({table,num:stt||'?',parts:cells.flat(),ans:[],notes:[]});
        issues.push('Bảng '+table+', hàng '+(i+2)+' không đủ cột hoặc thiếu STT.');continue;
      }
      const location={table,row:i+1},num=Number(stt),marks=[];
      const data={num,table,marks,parts,ans,notes};
      if(seen.has(num))seen.get(num).duplicate=data.duplicate=true;
      seen.set(num,data);answers.set(location,data);
      parts.forEach((r,j)=>{
        const opt=paiOption(r.text);
        if(opt&&/^[✓✔☑]/u.test(paiText(r.text)))marks.push(opt[1].toUpperCase());
        blocks.push({...block(r),text:opt?paiText(r.text).replace(/^[✓✔☑]\s*/u,''):r.text,
          number:j===0?num:undefined,location});
      });
    }
  }
  if(!found)return null;
  const questions=await parseDocxParagraphQuiz(blocks,id=>pool[id],'');
  const records=[];
  for(const q of questions){
    const data=answers.get(q.sourceLocation);
    if(!data)continue;
    answers.delete(q.sourceLocation);
    const {num,table,marks,parts,ans,notes,duplicate}=data;
    const raw=ans.map(p=>p.text).join('\n');
    const {answer,note:answerNote,ambiguous}=paiCellAnswer(raw);
    const choices=[...new Set([...marks,...(answer?[answer]:[])])];
    const extra=[...ans,...notes];
    const images=[...new Set([...q.sourceImageRefs,...extra.flatMap(r=>r.images)])];
    const reason=[answerNote,...notes.map(r=>r.text),...[...parts,...extra].map(r=>r.comment)].map(paiText).filter(Boolean).join('\n');
    records.push({tableRow:{num:records.length+1,table,sourceNum:num,sourceRow:q.sourceLocation.row,section:q.sourceSection,duplicate,
      stem:paiNorm(q.stem),options:q.options,images,figureIds:q.sourceImageRefs,reason,confidence:'',
      selected:choices[0]||'',ambiguous:choices.length>1||ambiguous,
      unsupported:[...parts,...extra].some(r=>r.unsupported)||q.importIssues.some(s=>s.includes('Trùng nhãn')),
      ink:extra.some(r=>r.images.length||r.ink)}});
  }
  if(answers.size)issues.push(answers.size+' hàng chưa tách được câu hỏi. Hãy kiểm tra lại bảng Word.');
  for(const data of [...unread,...answers.values()]){
    const parts=[...data.parts,...data.ans,...data.notes];
    records.push({tableRow:{table:data.table,num:records.length+1,sourceNum:data.num,stem:text(parts),
      options:{},images:parts.flatMap(r=>r.images||[]),unsupported:true,unmatched:true}});
  }
  return {records,issues,pool};
}
// Legacy four-column worksheets have reference keys, never personal choices in column two.
function paiWorksheetColumns(headers){
  const roles=headers.map(h=>({
    'câu hỏi':'question','nội dung câu hỏi':'question','nội dung':'question',
    'đáp án tham khảo':'reference','đáp án':'reference','đáp án cá nhân':'personal','trả lời':'personal',
    'tên file':'source','nguồn':'source','giải thích':'note','chú thích':'note','ghi chú':'note','lời giải':'note','lời giải thích':'note','giải thích đáp án':'note','nguồn tài liệu':'source','đáp án của tôi':'personal','bài làm':'personal'
  })[paiNorm(h).toLowerCase()]);
  if(!roles.includes('question')||!roles.some(k=>['reference','personal','note'].includes(k))||
     roles.includes(undefined)||new Set(roles).size!==roles.length)return null;
  return Object.fromEntries(roles.map((role,i)=>[role,i]));
}
// Word may split one option across runs or separate options with soft breaks.
function paiWorksheetMarks(paragraphs){
  const yellow=new Set(),other=new Set();
  for(const p of paragraphs){
    let line='',current='',colors=new Set();
    const finish=()=>{
      const option=line.trim().match(/^\(?([A-F])\s*[.):\-]/i);
      if(option)current=option[1].toUpperCase();
      else if(current==='D'||/^(\[|TH\d|Câu này|Diagnosis|On MRI)/i.test(line.trim()))current='';
      if(current)for(const color of colors)(color==='yellow'?yellow:other).add(current);
      line='';colors=new Set();
    };
    for(const run of p.runs){
      const color=run.format.highlight;
      run.text.split('\n').forEach((part,i)=>{
        if(i)finish();
        line+=part;
        if(part.trim()&&color&&color!=='none')colors.add(color);
      });
    }
    finish();
  }
  return {yellow,other};
}
function paiWorksheet(rows){
  const records=[],issues=['Đề xuất từ phần tô vàng hoặc cột trả lời cá nhân. Mã đáp án tham khảo không được tính là bài làm. Lời giải và độ tự tin là tùy chọn.'];
  for(const r of rows){
    const {table,sourceRow,sourceNum,options,cells,headers}=r;
    const text=i=>(cells[i]||[]).map(p=>p.text).join('\n').trim();
    const cols=paiWorksheetColumns(headers);
    const {yellow,other}=paiWorksheetMarks(cells[cols?.question]||[]);
    const source=text(cols?.source),ref=text(cols?.reference),notes=[text(cols?.note)];
    // Only text physically after the options can be a detachable note.
    const inline=('\n'+(r.afterOptions||'')).match(paiInlineNote);
    if(inline)notes.push(inline[1]);
    if(ref&&!choiceLetters(ref).length)notes.push('Ghi trong cột tham khảo: '+ref);
    const personal=text(cols?.personal),choice=paiCellAnswer(personal),explicit=choice.answer;
    if(choice.note)notes.push(choice.note);
    const marked=[...yellow].sort().join('/');
    const selected=explicit||marked;
    const reason=[...new Set(notes.filter(Boolean))].join('\n');
    const unsupported=r.unsupported||r.issues.length>0||!cols||cells.length!==headers.length||
      cells.flat().some(p=>p.rids.length);
    const ambiguous=other.size>0||(!explicit&&yellow.size>1)||choice.ambiguous||Boolean(explicit&&marked&&explicit!==marked);
    records.push({tableRow:{num:records.length+1,table,sourceRow,sourceNum:sourceNum||('hàng '+sourceRow),
      stem:paiNorm(inline&&r.stem.endsWith(inline[0])?r.stem.slice(0,-inline[0].length):r.stem),options,images:[],figureIds:[],confidence:'',ambiguous,unsupported,
      selected,reason,personal,marked,worksheetSource:source,marks:[...other],worksheet:true}});
  }
  return {records,issues,pool:{}};
}
// Optional redundant identity in OPC custom properties. Older CBL files
// carry row tags only. Office can change property order and namespace prefixes.
const paiPropertyNames=['quizId','schema','revision','exportId'];
async function paiCheckProperties(zip,records,doc){
  const raw=await zip.file('docProps/custom.xml')?.async('string');
  const props=new Map();
  if(raw)for(const p of paiNodes(paiXML(raw),'property')){
    const name=paiAttr(p,'name');
    if(!name.startsWith('CBL.'))continue;
    if(props.has(name))throw Error('Trùng thuộc tính định danh Cỏ Ba Lá.');
    props.set(name,p.textContent.trim());
  }
  const controls=paiNodes(doc,'tag').some(t=>/^cbl\d+:/i.test(paiAttr(t,'val')));
  const tags=records.filter(r=>r.meta).map(r=>r.meta);
  if(!tags.length&&(controls||props.size))throw Error('Thiếu mã câu trong tệp Cỏ Ba Lá. Tải lại mẫu Word để đối chiếu.');
  if(!props.size)return;
  for(const tag of tags){
    const identity={...tag.doc,quizId:tag.quiz};
    if(paiPropertyNames.some(k=>!props.has('CBL.'+k)||props.get('CBL.'+k)!==identity[k])){
      throw Error('Thông tin bản xuất không khớp với mã câu. Hãy kiểm tra tệp Word gốc.');
    }
  }
}
async function paiDocx(file){
  const Zip=await paiZip(),zip=await Zip.loadAsync(await file.arrayBuffer());
  const xml=await zip.file('word/document.xml')?.async('string');
  if(!xml)throw Error('Không tìm thấy nội dung Word.');
  const doc=paiXML(xml),rels=await zip.file('word/_rels/document.xml.rels')?.async('string');
  const inkPool={},relationship=new Map(),cache=new Map(),records=[];
  if(rels)for(const el of paiNodes(paiXML(rels),'Relationship')){
    const target=paiAttr(el,'Target').replace(/^\.\//,'').replace(/^\/word\//,'');
    if(paiAttr(el,'TargetMode')!=='External'&&/^(?:media|ink)\/[\w.\-]+$/u.test(target))relationship.set(paiAttr(el,'Id'),'word/'+target);
  }
  const commentsXml=await zip.file('word/comments.xml')?.async('string'),comments=new Map();
  if(commentsXml)for(const c of paiNodes(paiXML(commentsXml),'comment'))comments.set(paiAttr(c,'id'),paiNodes(c,'t').map(n=>n.textContent).join(''));
  const seenComments=new Set(),byParagraph=new Map();
  let currentTag=null;
  for(const p of paiNodes(doc,'p')){
    // Nested text boxes are separately read, rather than duplicated inside their parent.
    const runs=paiNodes(p,'r').filter(r=>{let n=r.parentElement;while(n&&n.localName!=='p')n=n.parentElement;return n===p;});
    const runText=r=>[...r.children].map(n=>n.localName==='t'?n.textContent:['tab','br','cr'].includes(n.localName)?' ':'').join('');
    const hidden=r=>paiNodes(r,'vanish').some(n=>!['0','false','off'].includes(paiAttr(n,'val')));
    const text=runs.filter(r=>!hidden(r)).map(r=>{
      const value=runText(r),align=paiAttr(paiNodes(r,'vertAlign')[0],'val');
      const symbols=align==='subscript'?'₀₁₂₃₄₅₆₇₈₉₊₋₌₍₎':align==='superscript'?'⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻⁼⁽⁾':'';
      return symbols?value.replace(/[0-9+=()\-]/g,c=>symbols['0123456789+-=()'.indexOf(c)]):value;
    }).join('');
    const tag=runs.filter(hidden).map(runText).join('');
    let meta=null;
    if(/CBL(?!1:)\d+:/.test(tag))throw Error('Phiên bản mã Word chưa được hỗ trợ. Hãy cập nhật Cỏ Ba Lá.');
    if(tag.includes('CBL1:')){
      try{meta=JSON.parse(decodeURIComponent(tag.split('CBL1:')[1]))||{};}catch{meta={};}
    }
    // Formatting can be part of a printed question. Only literal check marks count.
    const images=[];
    let ink=false,unsupported=['ins','del','moveFrom','moveTo'].some(k=>paiNodes(p,k).length);
    for(const node of paiNodes(p,'contentPart').concat(paiNodes(p,'ink'))){
      const path=relationship.get(paiAttr(node,'id'));
      const source=path?.startsWith('word/ink/')?await zip.file(path)?.async('string'):null;
      const id=source&&await paiInk(source,inkPool);
      if(id){images.push(id);ink=true;}else unsupported=true;
    }
    if(paiNodes(p,'shape').length&&!ink)unsupported=true;
    for(const b of paiNodes(p,'blip')){
      const path=relationship.get(paiAttr(b,'embed'));if(!path){unsupported=true;continue;}
      if(!cache.has(path)){
        const bytes=await zip.file(path)?.async('uint8array'),ext=path.split('.').pop().toLowerCase();
        const mime={png:'image/png',jpg:'image/jpeg',jpeg:'image/jpeg',webp:'image/webp',gif:'image/gif'}[ext];
        if(!bytes||!mime||bytes.length>PAI_MAX_IMAGE_BYTES){cache.set(path,null);unsupported=true;continue;}
        const id=await paiDigest(bytes);
        const b64=await zip.file(path).async('base64');cache.set(path,{id,src:'data:'+mime+';base64,'+b64});
      }
      const image=cache.get(path);if(image)images.push(image.id);else unsupported=true;
    }
    let comment='';
    for(const c of paiNodes(p,'commentReference')){const id=paiAttr(c,'id');if(!seenComments.has(id)&&comments.has(id)){seenComments.add(id);comment+=comments.get(id)+'\n';}}
    if(meta)currentTag=meta;
    for(let parent=p.parentElement;parent;parent=parent.parentElement){
      if(['ins','del','moveFrom','moveTo'].includes(parent.localName))unsupported=true;
      if(parent.localName==='sdt'){
        const tag=paiAttr(paiNodes(parent,'tag')[0],'val');
        if(tag.startsWith('cbl2:')){
          const [,slot,field]=tag.split(':');
          if(!currentTag||slot!=='r'+currentTag.slot||!['answer','confidence','note'].includes(field))unsupported=true;
          const label=field==='answer'?'Đáp án:':field==='confidence'?'Độ tự tin:':'Giải thích:';
          if(paiNodes(parent,'p')[0]===p&&!text.trim().startsWith(label))unsupported=true;
        }
      }
    }
    const record={text,meta,images,comment,ink,unsupported};
    byParagraph.set(p,record);records.push(record);
  }
  const pool={...inkPool,...Object.fromEntries([...cache.values()].filter(Boolean).map(x=>[x.id,x.src]))};
  await paiCheckProperties(zip,records,doc);
  if(!records.some(r=>r.meta)){
    const table=await paiWordTables(doc,byParagraph,pool);
    if(table)return table;
    const body=paiNodes(doc,'body')[0];
    if(body&&[...body.children].some(t=>t.localName==='tbl'&&
      paiWorksheetColumns([...(paiNodes(t,'tr')[0]?.children||[])].filter(c=>c.localName==='tc').map(c=>c.textContent)))){
      const rows=[];
      await parseDocxTableQuiz(file,null,rows,paiWorksheetColumns);
      if(!rows.length)throw Error('Không tách được hàng trong bảng. Kiểm tra tệp Word.');
      return paiWorksheet(rows);
    }
  }
  return {records,pool};
}
async function paiOCR(){
  await loadScriptOnce('https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js',()=>!!window.Tesseract);
  return window.Tesseract.createWorker('vie+eng',1,{workerPath:'https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.worker.min.js'});
}
// Conservative preview for plain absolute InkML X/Y strokes. Reject delta encodings.
async function paiInk(xml,pool){
  if(!xml||xml.length>2000000)return null;
  try{
    const doc=paiXML(xml),channels=paiNodes(doc,'channel');
    if(channels.length&&(paiAttr(channels[0],'name')!=='X'||paiAttr(channels[1],'name')!=='Y'))return null;
    const strokes=[];
    let left=Infinity,right=-Infinity,top=Infinity,bottom=-Infinity,count=0;
    for(const trace of paiNodes(doc,'trace')){
      const stroke=[];
      for(const point of trace.textContent.trim().split(',')){
        const values=point.trim().split(/\s+/);
        if(++count>100000||values.length<2||!values.every(v=>/^[+-]?\d+(?:\.\d+)?$/.test(v)&&Math.abs(Number(v))<1e9))return null;
        const [x,y]=values.map(Number);
        left=Math.min(left,x);right=Math.max(right,x);top=Math.min(top,y);bottom=Math.max(bottom,y);
        stroke.push([x,y]);
      }
      strokes.push(stroke);
    }
    if(count<2||!(right>left||bottom>top))return null;
    const canvas=document.createElement('canvas'),scale=1200/Math.max(right-left,bottom-top);
    canvas.width=Math.ceil((right-left)*scale)+40;canvas.height=Math.ceil((bottom-top)*scale)+40;
    const ctx=canvas.getContext('2d');
    ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);
    ctx.lineWidth=4;ctx.lineCap=ctx.lineJoin='round';
    for(const stroke of strokes){
      ctx.beginPath();
      ctx.moveTo((stroke[0][0]-left)*scale+20,(stroke[0][1]-top)*scale+20);
      for(const [x,y] of stroke)ctx.lineTo((x-left)*scale+20,(y-top)*scale+20);
      ctx.stroke();
    }
    return await paiImagePool(canvas,0,canvas.height,pool);
  }catch{return null;}
}
async function paiImagePool(canvas,y0,y1,pool){
  const crop=document.createElement('canvas'),h=Math.max(1,y1-y0);
  const scale=Math.min(1,1600/canvas.width,2200/h);
  crop.width=Math.max(1,Math.round(canvas.width*scale));crop.height=Math.max(1,Math.round(h*scale));
  crop.getContext('2d').drawImage(canvas,0,y0,canvas.width,h,0,0,crop.width,crop.height);
  let src=crop.toDataURL('image/jpeg',0.88);
  if(src.length>PAI_MAX_IMAGE_BYTES*1.33)src=crop.toDataURL('image/jpeg',0.67);
  if(src.length>PAI_MAX_IMAGE_BYTES*1.33)return null;
  const id=await paiDigest(Uint8Array.from(atob(src.split(',')[1]),c=>c.charCodeAt(0)));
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
    if(headings.length>1&&(!box||(next!==undefined&&!lines[next]?.bbox))){records[i].unsupported=true;issues.push('Chưa xác định được vị trí hình câu '+paiQuestion(records[i].text)[1]+'.');continue;}
    const y0=Math.max(0,Math.floor(box?.y0||0)-8),y1=Math.min(canvas.height,Math.ceil(lines[next]?.bbox?.y0||canvas.height));
    let id;
    try{if(y1>y0)id=await paiImagePool(canvas,y0,y1,pool);}catch{}
    if(id)records[i].images=[id];
    else{records[i].unsupported=true;issues.push('Không lưu được vùng ảnh câu '+paiQuestion(records[i].text)[1]+'.');}
    records[i].ink=true;
  }
  if(!headings.length)issues.push('OCR chưa xác định được số câu trong ảnh.');
  return {records,issues};
}
async function paiPdf(file){
  await loadScriptOnce('https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.min.js',()=>!!window.pdfjsLib);
  window.pdfjsLib.GlobalWorkerOptions.workerSrc='https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.worker.min.js';
  const pdf=await window.pdfjsLib.getDocument({data:await file.arrayBuffer()}).promise;
  const records=[],issues=[],pool={},stats={ocr:0,vision:0};
  let worker=null;
  try{
    for(let n=1;n<=pdf.numPages;n++){
      let canvas,lines='';
      try{
        const p=await pdf.getPage(n),tc=await p.getTextContent();
        lines=pdfItemsToMarkdownLines(tc.items);
        const ann=await p.getAnnotations(),hasInk=ann.some(a=>['Ink','Highlight','Circle','FreeText','Text','Underline','StrikeOut'].includes(a.subtype));
        if(lines&&!hasInk){records.push(...lines.split('\n').map(text=>({text})));continue;}
        worker||=await paiOCR();
        const base=p.getViewport({scale:1}),view=p.getViewport({scale:Math.min(2,1800/base.width,3200/base.height)});
        canvas=document.createElement('canvas');
        canvas.width=Math.ceil(view.width);canvas.height=Math.ceil(view.height);
        await p.render({canvasContext:canvas.getContext('2d'),viewport:view}).promise;
        stats.ocr++;
        const result=await paiRaster(canvas,worker,pool);
        issues.push(...result.issues.map(x=>'Trang '+n+': '+x));
        if(!result.records.some(r=>paiQuestion(r.text)))throw Error();
        records.push(...result.records);
      }catch{
        issues.push('Trang '+n+': không đọc được phần hình. Kiểm tra tệp gốc.');
        if(lines)records.push(...lines.split('\n').map(text=>({text,unsupported:true})));
      }finally{if(canvas)canvas.width=canvas.height=0;}
    }
  }finally{
    try{await worker?.terminate();}catch{}
    try{await pdf.destroy();}catch{}
  }
  return {records,pool,issues,stats};
}
async function paiPhoto(file){
  const url=URL.createObjectURL(file);let worker;
  try{
    const im=new Image();im.src=url;await im.decode();
    const scale=Math.min(1,1800/im.naturalWidth,3200/im.naturalHeight);
    const canvas=document.createElement('canvas');canvas.width=Math.max(1,Math.round(im.naturalWidth*scale));canvas.height=Math.max(1,Math.round(im.naturalHeight*scale));
    canvas.getContext('2d').drawImage(im,0,0,canvas.width,canvas.height);
    worker=await paiOCR();const pool={},result=await paiRaster(canvas,worker,pool);return {...result,pool,stats:{ocr:1,vision:0}};
  }finally{try{await worker?.terminate();}catch{}URL.revokeObjectURL(url);}
}
async function paiRead(file){
  if(file.size>PAI_MAX_FILE)throw Error('Tệp vượt quá 25 MB. Vui lòng chia thành phần nhỏ hơn.');
  if(/\.docx$/i.test(file.name))return {...await paiDocx(file),word:true};
  if(/\.pdf$/i.test(file.name))return paiPdf(file);
  if(/\.(png|jpe?g|webp)$/i.test(file.name))return paiPhoto(file);
  if(/\.(txt|md)$/i.test(file.name))return {records:(await file.text()).split(/\r?\n/).map(text=>({text})),pool:{}};
  throw Error('Chỉ hỗ trợ Word, PDF, PNG, JPEG, WebP và TXT.');
}
function paiMergeReading(raw,q,out){
  if(raw.ambiguous||!out)return;
  const choice=out.selected;
  if(typeof choice==='string'&&/^[A-H]$/.test(choice)&&q.options?.[choice]){
    if(raw.selected&&raw.selected!==choice){raw.ambiguous=true;raw.selected='';return;}
    raw.selected=choice;
  }
  if(!raw.reason&&typeof out.reason==='string'&&out.reason.length<=1500)raw.reason=out.reason.trim();
}
// Scans were already processed in paiRaster. Only attempt local OCR on matched Word notes.
let paiGeneration=0;
function paiScope(owner){
  const project=()=>typeof getSbConfig==='function'?getSbConfig()?.url||'':'';
  const url=project(),generation=paiGeneration;
  return {prefix:JSON.stringify([url,owner])+':',generation,
    active:()=>!!owner&&currentUser?.id===owner&&project()===url&&generation===paiGeneration};
}
async function paiNoteOCR(candidates,result,scope){
  let worker;
  try{
    for(const {image,raw,q} of candidates){
      if(!scope.active())return;
      worker||=await paiOCR();
      try{
        result.stats.ocr++;
        const {data}=await worker.recognize(image);
        if(!(data.confidence>=90))continue;
        const lines=(data.lines?.length?data.lines.map(l=>l.text):String(data.text||'').split(/\r?\n/)).map(paiText).filter(Boolean);
        const marked=lines.map(t=>paiText(t)).filter(t=>/^(?:đáp án|trả lời|answer|chọn)\s*[:=]/iu.test(t));
        if(marked.length>1||marked.some(t=>!/[:=]\s*[A-H]$/i.test(t))){raw.ambiguous=true;continue;}
        const note=lines.length===1&&paiText(lines[0]).match(/^(?:ghi chú|giải thích|note)\s*:\s*(.+)$/iu);
        if(note||marked.length===1)raw.ocrImage=image;
        paiMergeReading(raw,q,{selected:marked[0]?.slice(-1).toUpperCase(),reason:note?.[1]});
      }catch{ /* Keep the source region available for review. */ }
    }
  }catch{result.issues||=[];result.issues.push('Không chạy được OCR cho ghi chú Word.');}
  finally{if(worker)await worker.terminate().catch(()=>{});}
}
async function paiVision(parsed,result,qz,owner,scope=paiScope(owner)){
  if(!scope.active())return;
  result.stats||={ocr:0,vision:0};
  if(parsed.blocked||!parsed.rows.some(r=>r.ink))return;
  const plan=paiPlan(parsed,qz.questions,qz.id),candidates=[],seen=new Set();
  for(const item of plan.items){
    if(!item.ink||item.ambiguous||(item.selected&&item.reason))continue;
    const q=qz.questions.find(q=>q.id===item.qid),raw=parsed.rows.find(r=>r.num===item.num);
    if(!q||!raw||item.images.length!==1){
      parsed.issues.push('Câu '+item.num+': cần kiểm tra riêng từng hình.');
      continue;
    }
    const image=result.pool[item.images[0]];
    if(raw.ocrImage===image||!image||image.length>700000||!/^data:image\/(jpeg|png);base64,/.test(image)||(q.stemImages||[]).includes(image)||seen.has(image))continue;
    seen.add(image);candidates.push({raw,q,image});
  }
  if(result.word&&candidates.length){
    const start=result.issues?.length||0;
    await paiNoteOCR(candidates,result,scope);
    parsed.issues.push(...(result.issues||[]).slice(start));
  }
  if(result.localOnly||!scope.active()||!getSbClient()?.functions)return;
  const unresolved=candidates.filter(({raw,image})=>raw.ocrImage!==image&&!raw.ambiguous&&!(raw.selected&&(result.word||raw.reason)));
  if(unresolved.length>4)parsed.issues.push('Chỉ gửi tối đa 4 vùng ảnh. Kiểm tra các vùng còn lại.');
  const batch=unresolved.slice(0,4),regions=batch.map(({q,image})=>({id:q.id,image}));
  if(!regions.length)return;
  try{
    result.stats.vision+=regions.length;
    const {data,error}=await getSbClient().functions.invoke('smart-import-vision',{body:{action:'extract',quizId:qz.id,regions}});
    if(!scope.active())return;
    if(error||!data?.results){parsed.issues.push('AI Vision chưa khả dụng. Kiểm tra phần nét viết trên ảnh gốc.');return;}
    for(const {raw,q} of batch)paiMergeReading(raw,q,data.results[q.id]);
    if(data.limited||data.failed)parsed.issues.push('AI Vision đạt giới hạn hoặc chưa xử lý được hết. Kiểm tra ảnh gốc.');
  }catch{if(scope.active())parsed.issues.push('AI Vision chưa khả dụng. Kết quả cục bộ vẫn được giữ.');}
}
async function paiUsage(){
  const owner=currentUser?.id,scope=paiScope(owner);if(currentUser?.app_metadata?.smart_import_admin!==true)return;
  modal('AI Usage','<p>Đang tải thống kê hôm nay (UTC)…</p>');
  try{
    const {data,error}=await getSbClient().functions.invoke('smart-import-vision',{body:{action:'usage'}});
    if(!scope.active())return;
    if(error||!data)throw Error('Chưa cấu hình dịch vụ Vision hoặc migration thống kê.');
    const label=(name,val)=>'<p><b>'+esc(name)+'</b>: '+esc(String(val??'—'))+'</p>';
    modal('AI Usage · hôm nay (UTC)',label('Vision',data.enabled?'Đã bật':'Đang tắt')+label('Model',data.model)+label('Lượt gọi',data.calls+' / '+data.teamLimit)+label('Vùng gửi AI',data.regions)+label('Token đầu vào đã báo',data.input)+label('Token đầu ra đã báo',data.output)+label('Lượt chưa có số token',data.unknown)+label('Lượt lỗi',data.errors)+'<p class="muted">Số token thiếu không được xem là 0 usage; không ước tính chi phí khi chưa có đơn giá.</p>');
  }catch(e){if(scope.active())modal('AI Usage','<p>'+esc(e.message)+'</p>');}
}
const paiUrls=new Map();
function paiClearSession(){
  paiGeneration++;paiPrepared.clear();paiEvidence.clear();paiReceipts.clear();
  for(const url of paiUrls.values())URL.revokeObjectURL(url);
  paiUrls.clear();
}
function paiValidPath(path){return typeof path==='string'&&/^[a-zA-Z0-9_-]{1,100}\/[a-zA-Z0-9_-]{1,100}\/[a-f0-9]{64}\.(png|jpg|webp|gif)$/.test(path);}
// The immutable storage path includes quiz, owner and digest. Retries never edit drafts.
function paiPending(mode,operation){
  return new Promise((resolve,reject)=>{
    const req=indexedDB.open('cbl-attempt-images-v1',1);
    req.onupgradeneeded=()=>req.result.createObjectStore('pending');
    req.onblocked=req.onerror=()=>reject(Error('IndexedDB'));
    req.onsuccess=()=>{
      const db=req.result;
      try{
        const tx=db.transaction('pending',mode),request=operation(tx.objectStore('pending'));
        tx.oncomplete=()=>resolve(request.result);
        tx.onabort=()=>reject(tx.error);
      }catch(e){reject(e);}finally{db.close();}
    };
  });
}
let paiRetrying=false;
async function paiRetryImages(){
  const owner=currentUser?.id,scope=paiScope(owner);
  if(!owner||paiRetrying||globalThis.navigator?.onLine===false)return;
  paiRetrying=true;
  try{
    const keys=await paiPending('readonly',store=>store.getAllKeys());
    for(const key of keys){
      if(typeof key!=='string'||!key.startsWith(scope.prefix))continue;
      const path=key.slice(scope.prefix.length);
      if(!scope.active())return;
      if(!paiValidPath(path)||path.split('/')[1]!==owner)continue;
      const blob=await paiPending('readonly',store=>store.get(scope.prefix+path));
      if(blob&&scope.active()&&await paiUpload(path,blob)){
        await paiPending('readwrite',store=>store.delete(key));
      }
    }
  }catch{/* Storage unavailable. Never fall back to putting image bytes in drafts. */}
  finally{paiRetrying=false;}
}
window.addEventListener('online',paiRetryImages);
setInterval(paiRetryImages,60000);
async function paiUpload(path,blob){
  let timer;
  try{
    const task=getSbClient().storage.from('quiz-attempt-images').upload(path,blob,{upsert:false,contentType:blob.type,cacheControl:'3600'});
    const {error}=await Promise.race([task,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('Timeout')),15000);})]);
    return !error||['409','Duplicate'].includes(String(error.statusCode||error.code))||/already exists|duplicate/i.test(error.message||'');
  }catch{return false;}finally{clearTimeout(timer);}
}
async function paiStoreImages(row,qz,plan,pool,owner,scope=paiScope(owner)){
  const refs={},existing=pqData(row).importImages||{},seen=new Set();
  plan.pendingImages=plan.failedImages=0;
  for(const item of plan.items){
    const q=qz.questions.find(q=>q.id===item.qid);
    for(const id of item.images){
      if(!scope.active())throw Error('Phiên đăng nhập đã thay đổi.');
      const src=pool[id];
      if(seen.has(id)||(q?.stemImages||[]).includes(src))continue;
      seen.add(id);
      const prefix=qz.id+'/'+owner+'/'+id+'.';
      if(paiValidPath(existing[id])&&existing[id].startsWith(prefix)){refs[id]=existing[id];continue;}
      try{
        const m=src?.match(/^data:image\/(png|jpeg|webp|gif);base64,([A-Za-z0-9+/=]+)$/);
        if(!m||m[2].length>4*Math.ceil(PAI_MAX_IMAGE_BYTES/3))throw Error();
        const path=prefix+(m[1]==='jpeg'?'jpg':m[1]);
        if(!paiValidPath(path))throw Error();
        const bytes=Uint8Array.from(atob(m[2]),c=>c.charCodeAt(0));
        if(!bytes.length||bytes.length>PAI_MAX_IMAGE_BYTES)throw Error();
        const blob=new Blob([bytes],{type:'image/'+m[1]});
        if(!await paiUpload(path,blob)){
          if(!scope.active())throw Error();
          await paiPending('readwrite',store=>store.put(blob,scope.prefix+path));
          plan.pendingImages++;
          plan.issues.push('Câu '+item.num+': ảnh đang chờ đồng bộ trên thiết bị này.');
        }
        refs[id]=path;
      }catch{
        plan.failedImages++;
        plan.issues.push('Câu '+item.num+': chưa lưu được hình. Giữ tệp gốc để thử lại.');
      }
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
  const host=el.querySelector('.pai-image-body'),owner=currentUser?.id,scope=paiScope(owner);
  if(!host||host.dataset.loading||host.querySelector('img')||!owner)return;
  host.dataset.loading='1';host.textContent='Đang tải hình…';
  try{
    const cacheKey=scope.prefix+path;let url=paiUrls.get(cacheKey);
    if(!url){
      const local=path.split('/')[1]===owner&&await paiPending('readonly',store=>store.get(scope.prefix+path)).catch(()=>null);
      if(!scope.active())return;
      const {data,error}=local?{data:local}:await getSbClient().storage.from('quiz-attempt-images').download(path);
      if(error||!data)throw Error('download failed');
      if(!scope.active())return;
      url=URL.createObjectURL(data);paiUrls.set(cacheKey,url);
      while(paiUrls.size>20){const k=paiUrls.keys().next().value;if(k===cacheKey)break;URL.revokeObjectURL(paiUrls.get(k));paiUrls.delete(k);}
    }
    if(!scope.active()||!host.isConnected)return;
    const img=document.createElement('img');img.alt='Ghi chú gốc';img.style.cssText='max-width:100%;max-height:420px;object-fit:contain';img.src=url;host.replaceChildren(img);
  }catch{host.textContent='Chưa tải được hình. Đóng và mở lại để thử.';}finally{delete host.dataset.loading;}
},true);
function paiNext(d,item){
  const selected=item.selected||d.selected||'',same=selected===(d.selected||'');
  const worksheetSource=item.worksheetSource||d.worksheetSource;
  return {...(worksheetSource?{worksheetSource}:{}),selected,reason:item.reason||d.reason||'',confidence:item.confidence||(same&&d.confidence)||'',
    importImages:[...new Set([...(d.importImages||[]),...item.images])]};
}
function paiPreview(plan,row,qz,baselines){
  plan.items=plan.items.filter(item=>{
    const q=qz.questions.find(q=>q.id===item.qid),d=pqData(row).drafts?.[q.id]||{};
    item.before=paiState(d);
    if(item.replayed){plan.replayed=(plan.replayed||0)+1;return false;}
    if(pqDraftNeedsReview(d,q)||(baselines&&baselines.get(q.id)!==item.before)){
      plan.rejected?.push({...item,why:'Bản nháp đã thay đổi. Đọc lại tệp.'});
      plan.conflicts.push(item.num);plan.issues.push('Câu '+item.num+': bản nháp đã thay đổi hoặc cần xem lại.');return false;
    }
    if(!item.selected&&!item.reason&&!item.confidence&&!item.images.length){plan.blank=(plan.blank||0)+1;return false;}
    item.next=paiNext(d,item);
    item.old={worksheetSource:d.worksheetSource,selected:d.selected,reason:d.reason,confidence:d.confidence,importImages:d.importImages};
    item.changed=item.before!==paiState(item.next);
    return true;
  });
}
function paiApply(row,qz,plan,pool){
  let changed=0;const p=pqData(row);
  for(const item of plan.items){
    const q=qz.questions.find(q=>q.id===item.qid);if(!q)continue;
    const old=p.drafts?.[q.id]||{};
    if(item.ambiguous||pqDraftNeedsReview(old,q)||item.before&&item.before!==paiState(old)||
       item.images.some(id=>!pool[id]&&!p.importImages?.[id])){
      plan.skipped=(plan.skipped||0)+1;continue;
    }
    if(item.operation&&p.importRevisions?.[q.id]?.some(v=>v.operation===item.operation))continue;
    const next=paiNext(old,item);
    if(paiState(old)===paiState(next))continue;
    const d=pqDraft(row,q);
    pqRecord(row,q);
    p.importImages||={};p.importRevisions||={};
    for(const id of item.images)p.importImages[id]||=pool[id];
    const previous=old.reason&&old.reason!==next.reason?{previousReason:old.reason}:{};
    if(old.worksheetSource&&old.worksheetSource!==next.worksheetSource)previous.previousSource=old.worksheetSource;
    Object.assign(d,next);
    if(choiceLetters(item.selected).length>1)d.multiSelect=true;
    if(item.selected)d.question=pqSnapshot(q);
    const origin=item.meta?.doc?{schema:item.meta.doc.schema,revision:item.meta.doc.revision}:
      item.worksheet?{table:item.table,row:item.sourceRow}:{};
    (p.importRevisions[q.id]||=[]).push({...next,...previous,...origin,images:next.importImages,base:item.meta?.base,exportId:item.meta?.doc?.exportId,operation:item.operation,at:new Date().toISOString()});
    pqRecord(row,q);changed++;
  }
  return changed;
}
async function paiExport(qz){
  const row=pqOwnAny(qz);
  const scope=paiScope(currentUser.id);
  qz=structuredClone(qz);
  const doc=await paiManifest(qz,row);
  const metadata=qz.questions.map(q=>paiMetadata(qz,q,row,doc));
  return paiZip().then(async Zip=>{
    const x=s=>String(s??'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
    const originals=await Promise.all(metadata);
    const tags=originals.map(({fields,base,...tag},slot)=>({...tag,slot}));
    const para=(s,tag)=>'<w:p>'+(tag?'<w:r><w:rPr><w:vanish/></w:rPr><w:t>CBL1:'+encodeURIComponent(JSON.stringify(tag))+'</w:t></w:r>':'')+'<w:r><w:t xml:space="preserve">'+x(s)+'</w:t></w:r></w:p>';
    const control=(i,field,label)=>'<w:sdt><w:sdtPr><w:tag w:val="cbl2:r'+i+':'+field+'"/></w:sdtPr><w:sdtContent>'+para(label)+'</w:sdtContent></w:sdt>';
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
    const properties=paiPropertyNames.map((k,i)=>'<property fmtid="{D5CDD505-2E9C-101B-9397-08002B2CF9AE}" pid="'+(i+2)+'" name="CBL.'+k+'"><vt:lpwstr>'+x(doc[k])+'</vt:lpwstr></property>').join('');
    z.file('docProps/custom.xml','<?xml version="1.0" encoding="UTF-8"?><Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/custom-properties" xmlns:vt="http://schemas.openxmlformats.org/officeDocument/2006/docPropsVTypes">'+properties+'</Properties>');
    z.file('[Content_Types].xml','<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Default Extension="jpg" ContentType="image/jpeg"/><Default Extension="gif" ContentType="image/gif"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/docProps/custom.xml" ContentType="application/vnd.openxmlformats-officedocument.custom-properties+xml"/></Types>');
    z.file('_rels/.rels','<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/custom-properties" Target="docProps/custom.xml"/></Relationships>');
    z.file('word/document.xml','<?xml version="1.0"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><w:body>'+para(qz.title)+para('Mã đề '+qz.id+' · '+doc.exported+' · '+doc.exportId)+qz.questions.map((q,i)=>para('Câu '+q.num+'. '+q.stem,tags[i])+(q.stemImages||[]).map(src=>fig(src,q.num)).join('')+Object.entries(q.options||{}).filter(([,v])=>v).map(([k,v])=>para(k+'. '+v)).join('')+control(i,'answer','Đáp án: ')+control(i,'confidence','Độ tự tin: ')+control(i,'note','Giải thích: ')).join('')+'</w:body></w:document>');
    z.file('word/_rels/document.xml.rels','<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'+rels.join('')+'</Relationships>');
    if(missing.length)toast('Một số hình không thể nhúng. Xem hình gốc trên web: '+[...new Set(missing)].join(', '));
    const blob=await z.generateAsync({type:'blob',compression:'DEFLATE',mimeType:'application/vnd.openxmlformats-officedocument.wordprocessingml.document'}),url=URL.createObjectURL(blob),a=document.createElement('a');
    if(!scope.active()){URL.revokeObjectURL(url);return;}
    paiRemember(originals);
    a.href=url;a.download='Bai-lam-'+String(qz.title).replace(/[^\p{L}\p{N} -]/gu,'')+'.docx';a.click();setTimeout(()=>URL.revokeObjectURL(url),1500);
  });
}
function paiReviewRows(rows,pool){
  if(!rows.length)return '';
  return '<details><summary>Kiểm tra '+rows.length+' câu trong tệp</summary>'+
    rows.map(r=>'<p><b>'+esc((r.table?'Bảng '+r.table+' · ':'')+'Câu '+(r.sourceNum||r.num))+'</b> · '+
      esc(r.why||'Kiểm tra lại trên web')+'</p><p>'+esc([r.stem,...Object.entries(r.options||{}).map(([k,v])=>k+'. '+v),
        r.worksheet?[r.personal&&'Cá nhân: '+r.personal,r.marked&&'Tô vàng: '+r.marked].filter(Boolean).join(' · '):
        r.selected||[...(r.explicit||[]),...(r.marks||[])].join(' / '),r.worksheet&&r.marks?.length?'Màu khác: '+r.marks.join('/'):null,r.reason,r.worksheetSource].filter(Boolean).join(' · '))+'</p>'+
      paiImageHtml({importImages:pool},r.images||[])).join('')+'</details>';
}
function paiShow(qz,row,prepared){
  const {scope,owner,key,signature,plan,result}=prepared;
  if(!scope.active()||quizState.activeId!==qz.id||page!=='review')return;
  const count=plan.items.filter(x=>x.changed).length;
  const describe=d=>esc([d.selected||'—',d.confidence==='sure'?'chắc chắn':d.confidence==='unsure'?'không chắc':'',d.reason||'',...(d.worksheetSource?['Nguồn: '+d.worksheetSource]:[]),d.importImages?.length?d.importImages.length+' ảnh':''].filter(Boolean).join(' · '));
  const retired=plan.rejected.filter(x=>x.retired).length;
  const unreadable=plan.rejected.filter(x=>!x.retired&&(x.unsupported||x.ambiguous||x.duplicate)).length;
  const info=plan.info;
  const summary='<p>'+esc(paiIdentity(qz,row))+'</p>'+
    (info?'<p>Xuất lúc '+esc(String(info.date))+' · '+esc(String(info.id))+
      (info.added===null?' · Chưa xác định số câu mới':' · '+info.added+' câu mới')+'</p>':'')+
    (plan.section?'<p>Đối chiếu bảng '+plan.section.table+' · '+plan.section.skipped+' câu ở các bảng khác không nhập.</p>':'')+
    '<p>Đã đọc '+(plan.source.length-(plan.section?.skipped||0))+' câu · '+count+' thay đổi · '+(plan.items.length-count)+' giữ nguyên · '+
    (plan.blank||0)+' trống · '+(plan.replayed||0)+' đã nhập · '+unreadable+' khó đọc · '+retired+
    ' không còn trong đề · '+(plan.conflicts.length-retired-unreadable)+' cần đối chiếu.</p>'+
    '<p role="status" id="paiFeedback">Chưa lưu thay đổi. Chỉ chọn câu bạn tự làm.</p>';
  const evidence=paiReviewRows(plan.rejected,result.pool);
  const issues=plan.issues.length?'<details><summary>'+plan.issues.length+' lưu ý</summary><ul>'+plan.issues.map(x=>'<li>'+esc(x)+'</li>').join('')+'</ul></details>':'';
  const choices=plan.items.map((x,i)=>{
    const label='Câu '+esc(String(x.displayNum))+(x.table?' (bảng '+esc(String(x.table))+', STT '+esc(String(x.sourceNum))+')':x.num!==Number(x.displayNum)?' (trong tệp: '+esc(String(x.num))+')':'');
    const content='<span class="pai-choice-text"><b>'+label+'</b><span class="pai-previous">'+describe(x.old)+'</span>'+
      (x.changed?'<span class="pai-next">→ '+describe(x.next)+'</span>':'<small>Giữ nguyên</small>')+'</span>';
    return '<div class="pai-choice">'+(x.changed?'<label><input type="checkbox" id="paiPick'+i+'">'+content+'</label>':content)+paiImageHtml({importImages:result.pool},x.images)+'</div>';
  }).join('');
  const stats=result.stats?'<p class="muted">OCR: '+Number(result.stats.ocr||0)+' · Vision: '+Number(result.stats.vision||0)+'</p>':'';
  modal(info?.changed?'Tệp khác phiên bản đề hiện tại':'Kiểm tra bài nhập','<section class="pai-review"><div class="pai-summary">'+summary+stats+
    (plan.items.some(x=>x.table)?'<p class="pai-origin">Bảng Word có thể chứa đáp án tham khảo. Chỉ chọn các hàng do bạn tự làm.</p>':'')+'</div>'+
    '<div class="pai-bulk"><button type="button" id="paiSelectAll">Chọn tất cả</button><button type="button" id="paiClearAll">Bỏ chọn tất cả</button><span id="paiCount" role="status" aria-atomic="true"></span></div>'+
    '<div class="pai-list" role="region" aria-label="Danh sách đối chiếu câu hỏi" tabindex="0">'+evidence+issues+choices+'</div>'+
    '<div class="pai-actions"><button type="button" class="primary" id="paiApply" disabled>Nhập 0 câu vào bản nháp</button><button type="button" id="paiDiscard">Bỏ kết quả nhập</button><button type="button" id="paiLatest">Tải mẫu Word hiện tại</button></div></section>');
  const review=dlg.querySelector('.pai-review');
  const checks=[...review.querySelectorAll('input[id^="paiPick"]')];
  const all=review.querySelector('#paiSelectAll'),none=review.querySelector('#paiClearAll'),apply=review.querySelector('#paiApply');
  let busy=false;
  const updateCount=()=>{
    const n=checks.filter(el=>el.checked).length;
    review.querySelector('#paiCount').textContent=n+'/'+checks.length+' câu có thay đổi được chọn';
    apply.textContent='Nhập '+n+' câu vào bản nháp';
    apply.disabled=busy||!n;
    all.disabled=busy||n===checks.length;
    none.disabled=busy||!n;
  };
  const setBusy=value=>{
    busy=value;for(const el of checks)el.disabled=value;
    updateCount();
  };
  const select=value=>{
    if(busy)return;
    for(const el of checks)if(!el.disabled)el.checked=value;
    updateCount();
  };
  all.onclick=()=>select(true);none.onclick=()=>select(false);
  checks.forEach(el=>el.onchange=updateCount);
  updateCount();
  document.getElementById('paiLatest').onclick=()=>{
    const latest=quizById(qz.id);
    if(scope.active()&&latest&&pqOwnAny(latest)?.icon_id===row.icon_id)paiExport(latest).catch(e=>toast(e.message));
  };
  document.getElementById('paiDiscard').onclick=()=>{
    if(!confirm('Đã giữ tệp gốc để đối chiếu? Chọn Hủy để xem lại trước khi bỏ kết quả.'))return;
    paiPrepared.delete(key);dlg.close();
  };
  document.getElementById('paiApply').onclick=async()=>{
    if(busy||!scope.active()||quizState.activeId!==qz.id||paiPrepared.get(key)!==prepared)return;
    const now=quizById(qz.id),target=now&&pqOwnAny(now);
    if(!now?.personalFirst||!target||target.icon_id!==row.icon_id||signature!==paiSignature(now))return toast('Bộ đề đã đổi. Nhập lại file.');
    const picked={...plan,items:plan.items.filter((item,i)=>item.changed&&document.getElementById('paiPick'+i)?.checked)};
    if(!picked.items.length)return toast('Hãy chọn câu muốn nhập.');
    if(plan.requiresOrigin&&!confirm('Tệp có thể chứa đáp án tham khảo. Bạn xác nhận các câu đã chọn là bài làm của chính bạn?'))return;
    const button=apply;setBusy(true);
    const feedback=document.getElementById('paiFeedback');
    feedback.textContent='Đang lưu bản nháp…';
    let refs;try{refs=await paiStoreImages(target,now,picked,result.pool,owner,scope);}catch(e){if(scope.active()&&button.isConnected){feedback.textContent=e.message;setBusy(false);}return;}
    if(!scope.active()||quizState.activeId!==qz.id)return;
    if(paiPrepared.get(key)!==prepared||!button.isConnected||page!=='review')return;
    const latest=quizById(qz.id),active=latest&&pqOwnAny(latest);
    if(!latest?.personalFirst||!active||active.icon_id!==row.icon_id||signature!==paiSignature(latest)){feedback.textContent='Bộ đề đã thay đổi. Bỏ kết quả và nhập lại tệp.';return;}
    const remaining=[...plan.rejected,...plan.items.filter(i=>i.changed&&!picked.items.includes(i))];
    if(picked.items.some(item=>item.before!==paiState(pqData(active).drafts?.[item.qid]))){
      feedback.textContent='Bản nháp vừa thay đổi. Chưa nhập câu nào. Bỏ kết quả và mở lại tệp để đối chiếu.';return;
    }
    const changed=paiApply(active,latest,picked,refs);
    if(picked.skipped)remaining.push(...picked.items);
    if(remaining.length&&scope.active())paiEvidence.set(key,paiReviewRows(remaining,result.pool));
    const synced=changed?await pqTouch(active,true):true;
    if(paiPrepared.get(key)!==prepared)return;
    paiPrepared.delete(key);
    if(!scope.active()||quizState.activeId!==qz.id||page!=='review'||!button.isConnected)return;
    dlg.close();pqIcon=active.icon_id;quizState.mode='personal';render();
    const detail=(picked.skipped?' Bỏ qua '+picked.skipped+' câu đã đổi hoặc thiếu ảnh.':'')+
      (picked.pendingImages?' '+picked.pendingImages+' ảnh sẽ đồng bộ khi có mạng.':'')+
      (picked.failedImages?' '+picked.failedImages+' ảnh chưa lưu được. Hãy nhập lại.':'');
    toast((changed?(synced?'Đã nhập '+changed+' câu vào bản nháp.':'Máy chủ chưa xác nhận. Giữ trang mở và kiểm tra trạng thái đồng bộ.'):'Không có thay đổi mới.')+detail);
  };
}
function paiOpen(qz,row){
  const owner=currentUser?.id,scope=paiScope(owner),key=scope.prefix+scope.generation+':'+qz.id+':'+row.icon_id;
  if(paiJobs.has(key)){toast('Bài làm đang được phân tích.');return;}
  if(paiPrepared.has(key)){paiShow(qz,row,paiPrepared.get(key));return;}
  const signature=paiSignature(qz);
  modal('Nhập bài làm',(paiEvidence.has(key)?'<p>Đối chiếu lần nhập trước trong phiên này. Hãy giữ tệp gốc.</p>'+paiEvidence.get(key):'')+'<p>'+esc(paiIdentity(qz,row))+'</p><p>Chọn Word, PDF hoặc ảnh bài làm. Với mẫu Câu hỏi / Đáp án tham khảo / Tên file / Giải thích, tô vàng lựa chọn của bạn. Với bảng có STT, giữ cột STT, Câu hỏi, Đáp án và ghi A hoặc A/C vào ô đáp án cá nhân. Giữ nguyên câu hỏi, hình và các lựa chọn. Ghi “Đáp án: B”, “Chọn B” hoặc đặt ✓ trước lựa chọn. In đậm và đổi màu không được tính là đáp án. Bài chỉ lưu dưới dạng nháp.</p><input type="file" id="paiFile" accept=".docx,.pdf,.txt,.md,.png,.jpg,.jpeg,.webp"><p class="muted">Ảnh và PDF scan được thử OCR trên thiết bị. Nếu quản trị viên đã bật Vision, tối đa 4 vùng ghi chú khó nhận diện có thể được gửi đến dịch vụ AI; không gửi cả file. Kiểm tra lại trước khi lưu.</p><label><input type="checkbox" id="paiLocal"> Chỉ phân tích trên thiết bị, không gửi ảnh cho AI</label><p id="paiStatus" role="status"></p>');
  document.getElementById('paiFile').onchange=async ev=>{
    const file=ev.target.files[0];if(!scope.active()||!file||paiJobs.has(key))return;
    const localOnly=document.getElementById('paiLocal').checked;
    const baselines=new Map(qz.questions.map(q=>[q.id,paiBaseline(row,q)]));
    paiJobs.set(key,true);ev.target.disabled=true;
    const status=document.getElementById('paiStatus');if(status)status.textContent='Đang phân tích bài làm…';
    try{
      const result=await paiRead(file),parsed=paiParse(result.records);parsed.issues.push(...(result.issues||[]));
      if(!scope.active())return;
      const fresh=quizById(qz.id),own=fresh&&pqOwnAny(fresh);
      if(!own||own.icon_id!==row.icon_id||signature!==paiSignature(fresh))throw Error('Bộ đề đã thay đổi. Vui lòng nhập lại.');
      result.localOnly=localOnly;parsed.pool=result.pool;
      await paiVerify(parsed,fresh,own);
      if(!scope.active()||!fresh.personalFirst||quizState.activeId!==qz.id)return;
      await paiVision(parsed,result,fresh,owner,scope);
      if(!scope.active())return;
      const latest=quizById(qz.id),active=latest&&pqOwnAny(latest);
      if(!latest?.personalFirst||!active||active.icon_id!==row.icon_id||signature!==paiSignature(latest))throw Error('Bộ đề đã thay đổi. Vui lòng nhập lại.');
      const plan=paiPlan(parsed,latest.questions,latest.id);
      paiPreview(plan,active,latest,baselines);
      if(!plan.items.length&&!plan.issues.length&&!plan.replayed&&!plan.info)throw Error(parsed.rows.length?'Đã đọc '+parsed.rows.length+' câu nhưng chưa thấy đáp án hay ghi chú. Điền A hoặc A/C vào cột Đáp án hoặc ghi “Đáp án: B”.':'Chưa nhận diện được câu nào. Hãy kiểm tra định dạng hoặc nhập trực tiếp.');
      const prepared={scope,owner,key,signature,plan,result};paiPrepared.set(key,prepared);
      if(quizState.activeId!==qz.id||page!=='review'||!status?.isConnected){toast('Đã phân tích. Bấm Nhập bài làm để kiểm tra và xác nhận.');return;}
      paiShow(latest,active,prepared);
    }catch(e){if(scope.active()){if(status?.isConnected)status.textContent=e.message;else toast(e.message);}}finally{paiJobs.delete(key);if(ev.target.isConnected)ev.target.disabled=false;}
  };
}
