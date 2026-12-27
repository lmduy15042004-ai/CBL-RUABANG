const assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const ctx=vm.createContext({console,structuredClone,window:{addEventListener(){}},document:{addEventListener(){}},setInterval(){},clearTimeout(){},setTimeout(){},currentUser:{id:'owner'},quizOptionKeys:q=>Object.keys(q.options||{}),esc:s=>String(s)});
vm.runInContext(fs.readFileSync('quiz-choices.js','utf8')+'\n'+fs.readFileSync('quiz-attempt-import.js','utf8')+'\n'+fs.readFileSync('quiz-personal.js','utf8'),ctx);
const run=s=>vm.runInContext(s,ctx);
run(`const q={id:'stable',num:21,stem:'Na+?',options:{A:'High',B:'Low'}}, qz={id:'quiz',questions:[q]};
const row={payload:{drafts:{stable:{selected:'A',reason:'old',confidence:'sure',question:pqSnapshot(q)}}}};
const lines=['Câu 6. Na+?', 'A. High', 'B. Low'];
const plan=lines=>paiPlan(paiParse(lines.map(text=>({text}))),[q],qz.id);
`);
assert.equal(run("plan(['Câu 21. Na+?', 'Đáp án: B']).items.length"),0);
assert.equal(run("plan(['Câu 21. K+?', 'A. High','B. Low','Đáp án: B']).items.length"),0);
assert.equal(run("plan(['Câu 21. Na+?', 'A. Low','B. High','Đáp án: B']).items.length"),0);
assert.equal(run("plan([...lines,'Chọn B']).items[0].qid"),'stable');
assert.equal(run("plan([...lines,'Chọn B']).items[0].selected"),'B');
assert.equal(run("paiApply(row,qz,plan([...lines,'Đáp án: A','Chọn B','Ghi chú: wrong']),{})"),0);
assert.equal(run("row.payload.drafts.stable.reason"),'old');
assert.equal(run("paiApply(row,qz,plan([...lines,'Ghi chú: new']),{})"),1);
assert.equal(run("row.payload.drafts.stable.reason"),'new');
run(`const pending=plan([...lines,'Chọn B']);
paiPreview(pending,row,qz);
row.payload.drafts.stable.reason='during preview';`);
assert.equal(run("paiApply(row,qz,pending,{})"),0);
assert.equal(run("row.payload.drafts.stable.reason"),'during preview');
assert.equal(run("paiApply(row,qz,{items:[{qid:q.id,selected:'B',images:['failed']}]},{})"),0);
console.log('PASS external matching, ambiguous answers, concurrent drafts, image failure');
Object.assign(ctx,{crypto:require('node:crypto').webcrypto,TextEncoder});
(async()=>{
  const state=await run(`(async()=>{
    const meta=await paiMetadata(qz,q,row);
    const read=async reason=>{
      const parsed=paiParse([{text:lines[0],meta},...lines.slice(1).map(text=>({text})),{text:'Chọn A'},{text:'Ghi chú: '+reason}]);
      await paiVerify(parsed,qz,row);
      return paiPlan(parsed,[q],qz.id);
    };
    const changes=[];
    for(const reason of ['Word first','Word second','Word second'])changes.push(paiApply(row,qz,await read(reason),{}));
    row.payload.drafts.stable.reason='Web correction';
    changes.push((await read('Word third')).conflicts.length);
    return changes;
  })()`);
  assert.deepEqual([...state],[1,1,0,1]);
  console.log('PASS corrected Word copy, unchanged duplicate, web edit after import');
})().catch(e=>{console.error(e);process.exitCode=1;});
assert.equal(run("plan([...lines,'Giải thích: cân nhắc','Chọn B']).items[0].selected"),'');
assert.equal(run("plan([...lines,'Đáp án: A']).requiresOrigin"),true);
for(const selected of ['', 'A']){
  const next=run(`paiNext({selected:'${selected}',reason:'ghi chú',importImages:['first']},{selected:'B',images:['second']})`);
  assert.equal(next.reason,'ghi chú');
  assert.deepEqual([...next.importImages],['first','second']);
}
