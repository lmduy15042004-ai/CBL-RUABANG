const assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const uploaded=[],ctx=vm.createContext({console,atob,Blob,TextEncoder,crypto:require('node:crypto').webcrypto,
  currentUser:{id:'owner'},window:{addEventListener(){}},document:{addEventListener(){}},pqData:r=>r.payload,
  setTimeout,clearTimeout,setInterval(){},getSbClient:()=>({storage:{from:()=>({upload:async path=>{
    uploaded.push(path);return path.includes('aaaa')?{error:{statusCode:500}}:{};
  }})}})});
vm.runInContext(fs.readFileSync('quiz-choices.js','utf8'),ctx);
vm.runInContext(fs.readFileSync('quiz-attempt-import.js','utf8'),ctx);
const a='a'.repeat(64),b='b'.repeat(64),pool={[a]:'data:image/png;base64,YQ==',[b]:'data:image/png;base64,Yg=='};
const qz={id:'quiz',questions:Array.from({length:7},(_,i)=>({num:i+1,id:'q'+i,stem:'Stem',options:{A:'Alice',B:'Bob'}}))};
(async()=>{
  const row={payload:{}},plan={issues:[],items:[{num:1,qid:'q0',images:[a]},{num:2,qid:'q1',images:[a,b]}]};
  const refs=await ctx.paiStoreImages(row,qz,plan,pool,'owner');
  assert.equal(refs[a],undefined);
  assert.equal(refs[b],'quiz/owner/'+b+'.png');
  assert.equal(uploaded.length,2);
  assert.equal(plan.failedImages,1);
  assert.equal(JSON.stringify(row).includes('base64'),false);
  console.log('PASS isolated upload failure, no duplicate uploads or inline images');
  // Browser storage adapter. Dispatch completion on a separate turn as IndexedDB does.
  const db=new Map();
  ctx.indexedDB={open(){
    const req={result:{close(){},transaction(){
      const tx={objectStore:()=>({
        put:(v,k)=>db.set(k,v),get:k=>({result:db.get(k)}),delete:k=>db.delete(k),
        getAllKeys:()=>({result:[...db.keys()]})
      })};
      queueMicrotask(()=>tx.oncomplete());return tx;
    }}};
    queueMicrotask(()=>req.onsuccess());return req;
  }};
  let project='first';ctx.getSbConfig=()=>({url:project});
  const pending=await ctx.paiStoreImages(row,qz,plan,pool,'owner');
  assert.equal(pending[a],'quiz/owner/'+a+'.png');
  assert.equal(plan.pendingImages,1);
  const retries=[];
  ctx.getSbClient=()=>({storage:{from:()=>({upload:async(path,blob)=>{retries.push([path,await blob.text()]);return {};}})}});
  ctx.currentUser.id='other';await ctx.paiRetryImages();
  assert.equal(retries.length,0);
  ctx.currentUser.id='owner';project='second';await ctx.paiRetryImages();
  assert.equal(retries.length,0);
  project='first';await ctx.paiRetryImages();await ctx.paiRetryImages();
  assert.deepEqual(retries,[[pending[a],'a']]);
  console.log('PASS durable queue retries only for original owner, clears on success');
  const records=[],file={pool:{},stats:{vision:0,ocr:0}};
  for(const q of qz.questions){
    q.stem='Stem '+q.num;
    records.push({text:'Câu '+q.num+'. '+q.stem,images:[q.id],ink:true},{text:'A. Alice'},{text:'B. Bob'});
    if(q.num===1)records.push({text:'Answer: B'});
    if(q.num===7)records.push({text:'Answer: A'},{text:'Answer: B'});
    file.pool[q.id]='data:image/png;base64,'+Buffer.from(String(Math.max(q.num,2))).toString('base64');
  }
  const parsed=ctx.paiParse(records);
  let regions;
  ctx.getSbClient=()=>({functions:{invoke:async(_,args)=>{
    regions=args.body.regions;
    return {data:{results:{q0:{selected:'A'},q2:{selected:'B'},q3:{selected:'toString'}}}};
  }}});
  await ctx.paiVision(parsed,file,qz,'owner');
  assert.equal(regions.length,4);
  assert.equal(new Set(regions.map(r=>r.image)).size,4);
  assert.equal(parsed.rows[0].ambiguous,true);
  assert.equal(parsed.rows[2].selected,'B');
  assert.equal(parsed.rows[3].selected,'');
  assert.equal(file.stats.vision,4);
  console.log('PASS bounded unique regions, distinct local/AI conflicts, valid options only');
  ctx.loadScriptOnce=async()=>{};
  for(const text of ['Answer: B','Giải thích: ghi chú','session reset']){
    regions=null;
    ctx.window.Tesseract={createWorker:async()=>({terminate:async()=>{},recognize:async()=>{
      if(text==='session reset')ctx.paiClearSession();
      return {data:{confidence:95,text:text+'\n'}};
    }})};
    const single=ctx.paiParse(records.slice(0,3));
    await ctx.paiVision(single,{pool:file.pool,word:true},qz,'owner');
    assert.equal(regions,null);
    if(text==='Answer: B')assert.equal(single.rows[0].selected,'B');
    if(text.startsWith('Giải'))assert.equal(single.rows[0].reason,'ghi chú');
  }
  let trace='';
  ctx.DOMParser=class{parseFromString(){return {getElementsByTagName:()=>[],getElementsByTagNameNS:(_,name)=>name==='trace'?[{textContent:trace}]:[]};}};
  ctx.document.createElement=()=>({getContext:()=>({fillRect(){},beginPath(){},moveTo(){},lineTo(){},stroke(){},drawImage(){}}),toDataURL:()=>pool[b]});
  trace='0 1 10, 1 2 15, 3 3 13';
  const ink={};
  assert.equal(ink[await ctx.paiInk('<ink/>',ink)],pool[b]);
  trace="0 1, '3 4";
  assert.equal(await ctx.paiInk('<ink/>',ink),null);
  console.log('PASS simple InkML rendering, reject unsupported delta traces');
  ctx.loadScriptOnce=async()=>{};
  ctx.pdfItemsToMarkdownLines=()=>'';
  let pages=0;
  ctx.window.pdfjsLib={GlobalWorkerOptions:{},getDocument:()=>({promise:Promise.resolve({numPages:2,destroy(){},getPage:async()=>({
    getTextContent:()=>({items:[]}),getAnnotations:()=>[],getViewport:()=>({width:100,height:100}),render:()=>({promise:Promise.resolve()})
  })})})};
  ctx.window.Tesseract={createWorker:async()=>({terminate:async()=>{},recognize:async()=>{
    if(++pages===1)throw Error('page error');
    return {data:{text:'Câu 2. Stem 2\nA. Alice\nB. Bob\nAnswer: A'}};
  }})};
  const read=await ctx.paiRead({name:'quiz.pdf',size:1,arrayBuffer:async()=>new ArrayBuffer(1)});
  assert.equal(read.records.some(r=>r.text==='Answer: A'),true);
  assert.equal(read.stats.ocr,2);
  assert.match(read.issues[0],/Trang 1/);
  console.log('PASS OCR failure on one PDF page preserves later pages');
})().catch(e=>{console.error(e);process.exitCode=1;});
