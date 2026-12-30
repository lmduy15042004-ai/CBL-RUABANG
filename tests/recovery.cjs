const fs=require('node:fs'),assert=require('node:assert/strict'),vm=require('node:vm');
const ctx=vm.createContext({console,crypto,TextEncoder,structuredClone,window:{addEventListener(){}},document:{addEventListener(){}},setInterval(){},clearTimeout(){},setTimeout(){},currentUser:{id:'owner'},quizOptionKeys:q=>Object.keys(q.options||{}),assert,performance});
vm.runInContext(['quiz-choices.js','quiz-attempt-import.js','quiz-personal.js'].map(p=>fs.readFileSync(p,'utf8')).join('\n'),ctx);
vm.runInContext(`(async()=>{
for(const n of [40,137]){
 const qs=Array.from({length:n},(_,i)=>({id:'id'+i,num:i+1,stem:'Ca chung β-hCG SpO₂ 10⁹/L −1,5 '+i,options:{A:'Có',B:'Không',C:'Khác'},stemImages:i%5?[]:['data:image/png;base64,AAAA']}));
 const quiz={id:'quiz',questions:qs},row={user_id:'owner',icon_id:'koi',payload:{drafts:{},histories:{},submittedIds:[]}};
 const doc=typeof paiManifest==='function'?await paiManifest(quiz,row):undefined;
 const again=await paiManifest(quiz,row);
 assert.equal(doc.revision,again.revision);
 assert.notEqual(doc.exportId,again.exportId);
 assert(paiCompatibleManifest({...doc,schema:'2.0.7'},quiz.id));
 assert(!paiCompatibleManifest({...doc,schema:'2.1.0'},quiz.id));
 assert(!paiCompatibleManifest({...doc,schema:'3.0.0'},quiz.id));
 assert(!paiCompatibleManifest(doc,'wrong'));
 const legacy={...doc};delete legacy.quizId;
 assert(paiCompatibleManifest(legacy,quiz.id));
 const tags=await Promise.all(qs.map(q=>paiMetadata(quiz,q,row,doc)));
 if(doc)paiRemember(tags);
 const read=async(note='')=>{
 const parsed=paiParse(qs.flatMap((q,i)=>[{text:'Câu '+q.num+'. '+q.stem,meta:tags[i],images:q.stemImages.length?['pic']:[]},...Object.entries(q.options).map(([k,v])=>({text:k+'. '+v})),{text:'Đáp án: '+(i%2?'A/C':'B')},{text:'Giải thích: '+(i===2?note:'')}]));
 parsed.pool={pic:qs[0].stemImages[0]};
 await paiVerify(parsed,quiz,row);
 const plan=paiPlan(parsed,qs,quiz.id);paiPreview(plan,row,quiz);return plan;
 };
 row.payload.drafts.id0={reason:'web note'};
 row.payload.drafts.id1={selected:'B'};
 const start=performance.now(),plan=await read();
 console.log(n,plan.items.length,plan.conflicts.length,Math.round(performance.now()-start)+'ms');
 if(!doc)continue;
 assert.equal(plan.items.length,n-1);
 assert.equal(paiApply(row,quiz,plan,{}),n-1);
 assert.equal(row.payload.drafts.id0.reason,'web note');
 assert.equal(row.payload.importRevisions.id0[0].revision,doc.revision);
 assert.equal(row.payload.drafts.id1.selected,'B');
 const snap=JSON.stringify(row);assert.equal(paiApply(row,quiz,await read(),{}),0);assert.equal(JSON.stringify(row),snap);
 for(const note of ['first','later','first']){
   const changes=paiApply(row,quiz,await read(note),{});
   assert.equal(changes,note==='first'&&row.payload.drafts.id2.reason==='later'?0:1);
 }
 assert.equal(row.payload.drafts.id2.reason,'later');
 assert.equal(row.payload.importRevisions.id2.at(-1).previousReason,'first');
 assert.equal(row.payload.submittedIds.length,0);
 const saved=qs[3].options;qs[3].options={A:'Có',B:'Khác',C:'Không'};
 const changed=await read();assert(changed.conflicts.includes(4));qs[3].options=saved;
 const original=tags[0];tags[0]={...original,quiz:'foreign'};assert.equal((await read()).items.length,0);tags[0]=original;
 row.icon_id='different';assert.equal((await read()).items.length,0);
}
})()`,ctx).catch(e=>{console.error(e);process.exitCode=1});
