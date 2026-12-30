const assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const ctx=vm.createContext({console,structuredClone,window:{addEventListener(){}},document:{addEventListener(){}},setInterval(){},clearTimeout(){},setTimeout(){},currentUser:{id:'owner'},quizOptionKeys:q=>Object.keys(q.options||{}),esc:s=>String(s)});
vm.runInContext(fs.readFileSync('quiz-choices.js','utf8')+'\n'+fs.readFileSync('quiz-attempt-import.js','utf8')+'\n'+fs.readFileSync('quiz-personal.js','utf8'),ctx);
const run=s=>vm.runInContext(s,ctx);
run(`const qs=[{id:'q1',num:1,stem:'Question',options:{A:'one',B:'two'}},{id:'q2',num:2,stem:'Question 2',options:{A:'one',B:'two'}}];
const qz={id:'quiz1',questions:qs};
const row={payload:{drafts:{},histories:{},submittedIds:['q1']}};
const parse=text=>paiPlan(paiParse(text.map(text=>({text}))),qs);
const initial=parse(['Câu 1. Question','A. one','B. two','Đáp án: B','Độ tự tin: chắc chắn','Giải thích: first']);
const noteChange=parse(['Câu 1. Question','A. one','B. two','Đáp án: B','Giải thích: second']);
const duplicate=parse(['Câu 1. Question','A. one','B. two','Đáp án: A','Câu 1. Question','A. one','B. two','Đáp án: B']);
const ambiguous=paiPlan(paiParse([{text:'Câu 2. Question 2'},{text:'A. one',marked:true},{text:'B. two',marked:true}]),qs);
`);
assert.equal(run('initial.items[0].selected'),'B');
assert.equal(run('paiApply(row,qz,initial,{})'),1);
assert.equal(run('row.payload.histories.q1.length'),1);
assert.equal(run('paiApply(row,qz,noteChange,{})'),1);
assert.equal(run('row.payload.histories.q1.length'),2);
assert.equal(run('row.payload.histories.q1[1].reason'),'second');
assert.equal(run('row.payload.histories.q1[0].reason'),'first');
assert.equal(run('paiApply(row,qz,noteChange,{})'),0);
assert.equal(run('row.payload.submittedIds[0]'),'q1');
assert.equal(run('duplicate.items.length'),0);
assert.equal(run('ambiguous.items.length'),0);
assert.equal(run('paiApply(row,qz,ambiguous,{})'),0);
assert.equal(run('paiParse([{text:"Câu 1. Question"},{text:"Giải thích: example"},{text:"1.5 mg"}]).rows.length'),1);
assert.equal(run('paiParse([{text:"Câu 1. Question"},{text:"B. two",marked:true}]).rows[0].selected'),'B');
assert.equal(run('paiParse([{text:"Câu 1. Question"},{text:"A. one",marked:true},{text:"Đáp án: B"}]).rows[0].selected'),'');
run(`const imageItem={items:[{qid:'q1',selected:'B',reason:'second',confidence:'',images:['img']}]};const pool={img:'data:image/png;base64,YQ=='};`);
assert.equal(run('paiApply(row,qz,imageItem,pool)'),1);
assert.equal(run('row.payload.histories.q1.length'),3);
assert.equal(run('paiApply(row,qz,imageItem,pool)'),0);
assert.equal(run('Object.keys(row.payload.importImages).length'),1);
assert.equal(run('paiImageHtml({importImages:{bad:"javascript:alert(1)"}},["bad"])'),'');
console.log('PASS personal attempt import: explicit and marked choices, note-only revisions, duplicate rows, no auto submission, deduplicated images, unsafe image URL rejection');
(async()=>{
  let sent;
  ctx.getSbClient=()=>({functions:{invoke:async(name,args)=>{sent=args.body;return {data:{results:{q2:{selected:'A',reason:'Written note'}}}};}}});
  run(`const visionParsed=paiParse([{text:'Câu 2. Question 2',images:['raster'],ink:true},{text:'A. one'},{text:'B. two'}]); const visionFile={pool:{raster:'data:image/jpeg;base64,YQ=='}};`);
  await run('paiVision(visionParsed,visionFile,qz,"owner")');
  assert.equal(sent.quizId,'quiz1');
  assert.equal(sent.regions.length,1);
  assert.equal(run('visionParsed.rows[0].selected'),'A');
  assert.equal(run('visionParsed.rows[0].reason'),'Written note');
  sent=null;await run('paiVision(visionParsed,visionFile,qz,"owner")');assert.equal(sent,null);
  sent=null;await run('paiVision(visionParsed,visionFile,qz,"other")');assert.equal(sent,null);
  console.log('PASS mock Vision: only unresolved ink regions, never reprocess resolved data, account scope check');
})().catch(e=>{console.error(e);process.exitCode=1;});

assert.equal(run("parse(['Câu 1 : Question','A. one','B. two','Đáp án: B']).items[0].selected"),'B');
assert.equal(run("paiParse(Array.from({length:13},()=>({images:['img']}))).issues.length"),1);

assert.equal(run("parse(['Câu 1. Question','A. one','B. two','Đáp án: B/A']).items[0].selected"),'A/B');
assert.equal(run("parse(['Câu 1. Question','A. one','B. two','Đáp án: A/F']).items.length"),0);

// Reference answers and highlighted personal answers must remain separate.
run(`{
  const cell=(text,highlight)=>({text,runs:[{text,format:{highlight}}],rids:[]});
  const fixture={table:1,sourceRow:2,sourceNum:1,stem:'Question',options:qs[0].options,issues:[],
    headers:['câu hỏi','đáp án tham khảo','tên file','giải thích'],
    cells:[[cell('A. one'),cell('B. two','yellow')],[cell('A')],[cell('Tài liệu A')],[cell('Ghi chú riêng')]]};
  const read=()=>paiPlan(paiParse(paiWorksheet([fixture]).records),qs,qz.id);
  const target={payload:{drafts:{},submittedIds:[]}};
  const work=read();paiPreview(work,target,qz);paiApply(target,qz,work,{});
  globalThis.fourResult=JSON.parse(JSON.stringify(target.payload));
  fixture.cells[0][0]=cell('A. one','green');
  globalThis.conflictingColors=read().conflicts.length;
  fixture.cells[0]=[cell('A. one'),cell('B. two')];
  globalThis.noColor=read().items[0].selected;
}`);
assert.equal(ctx.fourResult.drafts.q1.selected,'B');
assert.equal(ctx.fourResult.drafts.q1.worksheetSource,'Tài liệu A');
assert.equal(ctx.fourResult.drafts.q1.reason,'Ghi chú riêng');
assert.equal(ctx.fourResult.submittedIds.length,0);
assert.equal(ctx.conflictingColors,1);
assert.equal(ctx.noColor,'');
console.log('PASS four-column answer, explanation, source and ambiguous colors');
run(`{
  const cell=(text,highlight)=>({text,runs:[{text,format:{highlight}}],rids:[]});
  const fixture={table:2,sourceRow:1,sourceNum:1,stem:'Question',options:qs[0].options,issues:[],
    headers:['đáp án tham khảo','câu hỏi','đáp án cá nhân'],
    cells:[[cell('A')],[{...cell('A. one'),runs:[cell('A. one\\nB. ').runs[0],cell('two','yellow').runs[0]]}],[cell('B')]]};
  const read=(rows,questions=qs)=>paiPlan(paiParse(paiWorksheet(rows).records),questions,qz.id);
  globalThis.softBreak=read([fixture]).items[0].selected;
  globalThis.collision=read([fixture,{...fixture,table:1}]).conflicts.length;
  globalThis.tie=read([fixture],[qs[0],{...qs[0],id:'other'}]).conflicts.length;
  fixture.cells[2]=[cell('A')];
  globalThis.disagree=read([fixture]).conflicts.length;
}`);
assert.equal(ctx.softBreak,'B');
assert.equal(ctx.collision,2);
assert.equal(ctx.tie,1);
assert.equal(ctx.disagree,1);
console.log('PASS worksheet soft breaks, column order, conflicting evidence and duplicate targets');
run(`{
  const r={worksheet:true,table:1,stem:qs[0].stem,options:qs[0].options};
  const other={...r,table:2,stem:qs[1].stem};
  globalThis.partial=paiWorksheetScope([r,{...r,stem:'edited'},other],qs).blocked;
  globalThis.unique=paiWorksheetScope([r,{...other,table:1},{...r,table:3}],qs).table;
  globalThis.continued=paiWorksheetMarks([{runs:[{text:'A. one\\n',format:{}},{text:'continued',format:{highlight:'yellow'}}]}]).yellow.has('A');
}`);
assert.equal(ctx.partial,true);
assert.equal(ctx.unique,1);
assert.equal(ctx.continued,true);
