const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const source = fs.readFileSync(path.join(__dirname, '../quiz-module.js'), 'utf8');
const env = vm.createContext({console, window: {addEventListener(){}}, document: {addEventListener(){}}, setInterval(){}, setTimeout, clearTimeout, AbortController, Blob, File, structuredClone});
vm.runInContext(fs.readFileSync(path.join(__dirname,'../quiz-choices.js'),'utf8'),env);
vm.runInContext(source, env);
vm.runInContext(fs.readFileSync(path.join(__dirname, '../quiz-personal.js'), 'utf8'), env);
const call = (name, ...args) => env[name](...args);
const clone = x => JSON.parse(JSON.stringify(x));
const cleanText = [
  'Câu 15: Chọn kết quả phù hợp', 'A. AFI 4 cm', 'B. 3.500 g',
  'C. 34 tuần', 'D. HbA1c 6,5%', 'Đáp án: B',
  'Câu 16: Chọn xét nghiệm tiếp theo', 'A. Doppler', 'B. MRI', 'C. CT', 'D. X-quang'
].join('\n');
const makeItem = (str, x, y) => ({str, transform: [10,0,0,10,x,y], height: 10});
const contaminatedItems = [
  makeItem('Câu 15: Dựa vào biểu đồ trên, kết luận nào đúng?', 20, 700),
  makeItem('~> Error', 460, 700),
  makeItem('A. Kết quả 1', 20, 680), makeItem('IIIIIIIHM/IÍI| . . M z 3500 / á', 460, 680),
  makeItem('B. Kết quả 2', 20, 660), makeItem('II 3000 77 4', 460, 660),
  makeItem('C. Kết quả 3', 20, 640), makeItem('mm II "II', 460, 640),
  makeItem('D. Kết quả 4', 20, 620), makeItem('2000 / „1 //.ịi JJJ1//!', 460, 620),
  makeItem('18 18 20 22 24 26 28 30 32 34 36 38 40 42', 460, 600)
];
let failures = 0;
async function check(name, fn) {
  try { await fn(); console.log('PASS ' + name); }
  catch (e) { failures++; console.error('FAIL ' + name + ': ' + e.message); }
}
(async () => {
  let questions;
  await check('cloud timeout aborts a stalled request and reports backend error codes', async () => {
    let aborted=false;
    await assert.rejects(env.quizCloudRequest({abortSignal(signal){signal.addEventListener('abort',()=>aborted=true);return new Promise(()=>{});}},10), {name:'AbortError'});
    assert.equal(aborted,true);
    assert.match(env.quizCloudError({code:'23503'}),/23503/);
    assert.match(env.quizCloudError({code:'42501'}),/quyền/);
  });
  await check('new quiz saves locally before remote response and retry reuses same ID', async () => {
    let response, rows=[], release, localSaved=false;
    const qz={id:'sync-fixture',userId:'sync-user',title:'Fixture',date:'2026-12-23',questions:[],shared:false};
    Object.assign(env,{S:{quizzes:[]},currentUser:{id:'sync-user'},persist:async()=>{},toast:()=>{},getMemberName:()=> 'Fixture',
      getSbClient:()=>({from:()=>({upsert:row=>{rows.push(clone(row));return response;},select:()=>({eq:async()=>({data:[],error:null})})})})});
    response=new Promise(r=>release=r);
    const job=env.saveQuizSet(qz,true,()=>localSaved=true);
    await new Promise(r=>setTimeout(r,0));
    assert.equal(localSaved,true);assert.equal(rows.length,1);
    release({error:{code:'413'}});
    assert.equal(await job,false);
    assert.equal(env.quizById(qz.id).syncPendingUser,'sync-user');
    assert.match(env.quizById(qz.id).syncError,/413/);
    response=Promise.resolve({error:null});
    assert.equal(await env.retryQuizUpload(env.quizById(qz.id)),true);
    assert.equal(rows.length,2);assert.equal(rows[0].id,rows[1].id);
    assert.equal(env.S.quizzes.length,1);assert.equal(env.S.quizzes[0].shared,true);
    assert.equal(env.S.quizzes[0].syncPendingUser,undefined);
  });
  await check('large quiz upload fits a 25-second modelled 1Mbps link without altering images or question IDs',async()=>{
    const figs=Array.from({length:11},(_,i)=>'data:image/png;base64,'+String.fromCharCode(65+i).repeat(136000));
    const questions=Array.from({length:135},(_,i)=>({id:'q'+i,stem:'Fixture '+i,options:{A:'one',B:'two'},stemImages:i<35?[figs[i%11]]:[],sourceNum:i+1}));
    questions[1].stemImages.push('https://example.invalid/figure.png');
    const qz={id:'large-quiz',userId:'sync-user',title:'Large fixture',date:'2026-12-23',questions,shared:false};
    let remote=null,wireBytes=0,fullCalls=0;
    const limit=25*1000000/8;
    const receive=(row,bytes)=>{wireBytes=bytes;if(bytes>limit)return {error:{code:'408'}};remote=clone(row);return {error:null};};
    const client={from:()=>({upsert:async row=>{fullCalls++;return receive(row,Buffer.byteLength(JSON.stringify(row)));}}),
      rpc:async(name,args)=>{assert.equal(name,'quiz_upload_compact_v1');if(args.p_row===null)return {error:null};
        const row=clone(args.p_row);for(const q of row.payload.questions)if(Array.isArray(q.stemImages))q.stemImages=q.stemImages.map(x=>typeof x==='number'?args.p_images[x]:x);
        return receive(row,Buffer.byteLength(JSON.stringify(args)));}};
    Object.assign(env,{S:{quizzes:[]},currentUser:{id:'sync-user'},getSbClient:()=>client,persist:async()=>{},toast:()=>{},getMemberName:()=> 'Fixture'});
    assert.equal(await env.saveQuizSet(qz,true),true,'modelled upload deadline exceeded');
    assert.equal(fullCalls,0);assert.ok(wireBytes<limit);
    assert.deepEqual(remote.payload.questions,questions);
    assert.deepEqual(qz.questions,questions);
    console.log('  fixture upload bytes:',wireBytes);
  });
  await check('old backend falls back to full payload with a size-aware deadline; no fallback on server rejection',async()=>{
    const img='data:image/png;base64,'+'A'.repeat(80000);
    const row={payload:{questions:[{stemImages:[img,img,img]}]}};
    const owner='sync-user';let probe=0,full=0,uploaded=null;
    const client={rpc:async(name,args)=>{probe++;assert.equal(args.p_row,null);return {error:{code:'PGRST202'}};},
      from:()=>({upsert:async r=>{full++;uploaded=clone(r);return {error:null};}})};
    assert.equal((await env.quizUploadRow(client,row,owner)).error,null);
    assert.equal((await env.quizUploadRow(client,row,owner)).error,null);
    assert.equal(probe,1);assert.equal(full,2);assert.deepEqual(uploaded,row);
    assert.ok(env.quizUploadTimeout({str:'A'.repeat(6200000)})>25000);
    const deny={rpc:async()=>({error:{code:'42501'}}),from:()=>{throw Error('must not fallback on permission error')}};
    assert.equal((await env.quizUploadRow(deny,row,owner)).error.code,'42501');
    assert.equal(env.packQuizUpload({payload:{questions:[{stemImages:[img,42]}]}}),null);
  });
  await check('personal sync restores account-local draft on offline or missing quiz, without creating an attempt', async () => {
    const qz={id:'offline-q',userId:'sync-user',shared:false,questions:[]};
    const row={quiz_id:qz.id,icon_id:'seiryu',user_id:'sync-user',payload:{drafts:{q1:{selected:'B',reason:'kept'}},histories:{},submittedIds:[]},updated_at:'2026-12-23T00:00:00Z'};
    env.localStorage={getItem:key=>key===env.pqLocalKey(qz.id,'seiryu','sync-user')?JSON.stringify(row):null};
    env.getSbClient=()=>{throw Error('must not contact server for local-only quiz')};
    assert.equal(await env.pqFetch(qz),false);
    assert.equal(vm.runInContext('pqOwnAny({id:"offline-q"}).payload.drafts.q1.reason',env),'kept');
    assert.equal(env.pqCanReview(qz),false);
  });
  await check('plain text keeps valid medical numbers, all A–D, original source numbers', () => {
    questions = call('parseQuestionsLocally', cleanText, 'clean.txt');
    assert.equal(questions.length, 2);
    assert.deepEqual(clone(questions.map(q => q.sourceNum)), [15,16]);
    assert.deepEqual(clone(questions.map(q => q.num)), [1,2]);
    assert.deepEqual(clone(questions[0].options), {A:'AFI 4 cm',B:'3.500 g',C:'34 tuần',D:'HbA1c 6,5%'});
    assert.equal(questions[0].refAnswer, 'B');
    assert.equal(call('quizImportIssues', questions[0]).length, 0);
  });

  await check('chart noise in adjacent PDF column is not silently accepted as a clean question', () => {
    const md = call('pdfItemsToMarkdownLines', contaminatedItems);
    const parsed = call('parseQuestionsLocally', md, 'chart.pdf');
    assert.equal(parsed.length, 1);
    const q = parsed[0], issues = call('quizImportIssues', q);
    assert.ok(issues.length > 0, 'graph corruption or missing illustration must be visible to review');
    // Retaining questionable text for inspection is safer than arbitrarily deleting medical data.
    assert.ok(q.stem.includes('biểu đồ'));
  });

  await check('missing referenced figure is flagged independently of OCR noise', () => {
    const q = {stem:'Dựa vào biểu đồ trên, chọn đáp án đúng', options:{A:'Một',B:'Hai',C:'Ba',D:'Bốn'},stemImages:[]};
    assert.ok(call('quizImportIssues', q).length > 0);
  });

  await check('partial choices are kept for review and flagged, not silently treated as valid', () => {
    const qs = call('parseQuestionsLocally', 'Câu 20: Câu thiếu lựa chọn\nA. Một\nB. Hai', 'partial.txt');
    assert.equal(qs.length, 1);
    assert.equal(qs[0].sourceNum, 20);
    assert.ok(call('quizImportIssues', qs[0]).length > 0);
  });

  await check('repeated option marker is flagged without silently accepting last occurrence', () => {
    const qs = call('parseQuestionsLocally', 'Câu 21: Câu trùng lựa chọn\nA. Một\nA. Khác\nB. Hai\nC. Ba\nD. Bốn', 'duplicate.txt');
    assert.equal(qs.length, 1);
    assert.ok(call('quizImportIssues', qs[0]).length > 0);
  });

  await check('PDF extracts page 61 (no hidden 60-page cutoff)', async () => {
    let actual = [];
    env.window.pdfjsLib = {
      GlobalWorkerOptions: {},
      getDocument: () => ({promise: Promise.resolve({
        numPages: 61,
        getPage: async i => { actual.push(i); return {getTextContent: async () => ({items:[makeItem('Page ' + i,10,100)]})}; }
      })})
    };
    const md = await call('convertFileToMarkdown',{name:'long.pdf',arrayBuffer:async()=>new ArrayBuffer(0)});
    assert.equal(actual.length,61);
    assert.ok(md.includes('Page 61'));
  });

  await check('range selection preserves source labels and question identity without mutating input', () => {
    const input = [
      {id:'a',num:1,sourceNum:14,stem:'Một',options:{A:'a'}},
      {id:'b',num:2,sourceNum:15,stem:'Hai',options:{A:'b'}},
      {id:'c',num:3,sourceNum:16,stem:'Ba',options:{A:'c'}}
    ];
    const result = call('selectQuizImportRange', input, 2, 3);
    assert.deepEqual(clone(result.map(q=>[q.id,q.num,q.sourceNum])), [['b',1,15],['c',2,16]]);
    assert.deepEqual(input.map(q=>q.num),[1,2,3]);
    assert.notEqual(result[0],input[1]);
  });

  await check('auto import cancellation does not create or sync any quiz', async () => {
    const orig = {review:env.reviewQuizImport,save:env.saveQuizSet,parser:env.parseDocxTableQuiz};
    let calls=0, reviewed=0;
    try {
      env.parseDocxTableQuiz = async()=>null;
      env.reviewQuizImport = async()=>{reviewed++;return null};
      env.saveQuizSet = async()=>{calls++};
      const result = await call('autoConvertDocxToQuiz',{name:'clean.txt',text:async()=>cleanText},{});
      assert.equal(reviewed,1);
      assert.equal(calls,0);
      assert.equal(result,null);
    } finally {env.reviewQuizImport=orig.review;env.saveQuizSet=orig.save;env.parseDocxTableQuiz=orig.parser;}
  });

  await check('auto import saves only reviewed range, in order, after review', async () => {
    const orig={review:env.reviewQuizImport,save:env.saveQuizSet,parser:env.parseDocxTableQuiz};
    const calls=[];
    Object.assign(env,{S:{subjects:[{id:'san'}]},currentUser:{id:'test'},getSbClient:()=>null,uid:()=> 'test-id',today:()=> '2026-12-23',getMemberName:()=> 'Test'});
    try {
      env.parseDocxTableQuiz=async()=>null;
      env.reviewQuizImport=async qs=>{calls.push('review');return call('selectQuizImportRange',qs,2,2)};
      env.saveQuizSet=async qz=>{calls.push('save');assert.equal(qz.questions.length,1);assert.equal(qz.questions[0].sourceNum,16);assert.equal(qz.questions[0].num,1)};
      const result=await call('autoConvertDocxToQuiz',{name:'clean.txt',text:async()=>cleanText},{sid:'san'});
      assert.deepEqual(calls,['review','save']);
      assert.equal(result.questions.length,1);
    } finally {env.reviewQuizImport=orig.review;env.saveQuizSet=orig.save;env.parseDocxTableQuiz=orig.parser;}
  });

  await check('content repair preserves question ID, answer key, source number and previous fields', () => {
    const q={id:'qz-q15',num:5,sourceNum:15,stem:'Dựa vào biểu đồ trên ~> Error',options:{A:'Một IIIIII',B:'Hai',C:'Ba',D:'Bốn'},
      stemImages:[],refAnswer:'B',explanationHtml:'<p>Existing reference</p>',selected:'B',confidence:'sure',source:'original.docx',importIssues:['OCR']};
    const previous=clone(q);
    call('applyQuizQuestionContentRepair',q,{stem:'Dựa vào biểu đồ trên, chọn đáp án',options:{A:'Một',B:'Hai',C:'Ba',D:'Bốn'},stemImages:['data:image/png;base64,AA'],reviewed:true});
    for (const key of ['id','num','sourceNum','refAnswer','explanationHtml','selected','confidence','source']) assert.equal(q[key],previous[key],key);
    assert.equal(q.importIssues.length,0);
    assert.equal(call('quizQuestionIssues',q).length,0);
    assert.ok(q.importReviewedAt);
    assert.equal(q.groupAnswerNeedsReview,true);
    assert.equal(q.groupAnswerBeforeRepair.selected,'B');
    assert.equal(q.groupAnswerBeforeRepair.optionText,'Hai');
    assert.equal(call('quizStats',{questions:[q]}).answered,0);
    assert.equal(call('quizStats',{questions:[q]}).correct,0);
    assert.throws(()=>call('applyQuizQuestionContentRepair',q,{stem:'  ',options:{},stemImages:[]}),/nội dung/i);
  });

  await check('a repaired question requires draft reselection and preserves old attempt snapshot', () => {
    const original={id:'stable-q',num:5,sourceNum:15,stem:'Nội dung cũ',options:{A:'Một',B:'Hai',C:'Ba',D:'Bốn'},stemImages:[],source:'file.docx'};
    const edited=clone(original);
    const snapshot=call('pqSnapshot',original);
    const row={payload:{drafts:{'stable-q':{selected:'B',confidence:'sure',reason:'Giải thích cũ',question:snapshot}},histories:{},submittedIds:['stable-q']}};
    assert.equal(call('pqRecord',row,original),true);
    const before=clone(row.payload.histories['stable-q']);
    assert.equal(call('pqDraftNeedsReview',row.payload.drafts['stable-q'],original),false);
    call('applyQuizQuestionContentRepair',edited,{stem:edited.stem,options:{...edited.options,B:'Hai đã sửa'},stemImages:[],reviewed:true});
    assert.equal(call('pqDraftNeedsReview',row.payload.drafts['stable-q'],edited),true);
    assert.equal(call('pqRecord',row,edited),false,'unchanged stale draft must not be recorded as revised content');
    assert.deepEqual(clone(row.payload.histories['stable-q']),before);
    assert.deepEqual(row.payload.submittedIds,['stable-q']);
    const reselection=row.payload.drafts['stable-q'];
    reselection.question=call('pqSnapshot',edited);
    reselection.reason='Giải thích sau sửa';
    assert.equal(call('pqDraftNeedsReview',reselection,edited),false);
    assert.equal(call('pqRecord',row,edited),true);
    assert.deepEqual(clone(row.payload.histories['stable-q'][0]),before[0]);
    assert.equal(row.payload.histories['stable-q'][1].question.options.B,'Hai đã sửa');
  });

  await check('native DOCX paragraphs preserve shared images, section numbering and variable choices', async () => {
    const p=(text,rids=[])=>({text,rids});
    const choices=[p('A. Một'),p('B. Hai'),p('C. Ba'),p('D. Bốn')];
    const qs=await call('parseDocxParagraphQuiz',[
      p('Đề 1: Test'),p('Vấn đề 1: Đọc CTG', ['r1']),
      p('Câu 1: CTG này có gì?'),...choices,p('Câu 2: Chọn kết quả'),...choices,
      p('Tình huống cho câu 3 đến 4: Xem biểu đồ'),p('', ['r2']),p('Câu 3: Nhận xét'),...choices,
      p('Câu 4: Chọn đáp án'),...choices,p('E. Năm'),p('F. Sáu'),
      p('Câu 5: Chọn kết quả'),p('A. Có'),p('B. Không'),
      p('Đề 2: Test'),p('Câu 1: CTG này có gì?'),...choices
    ],async rid=>'data:image/png;base64,'+rid,'source.docx');
    assert.equal(qs.length,6);
    assert.deepEqual(clone(qs.map(q=>q.sourceNum)),[1,2,3,4,5,1]);
    assert.deepEqual(clone(qs.map(q=>q.stemImages)),[
      ['data:image/png;base64,r1'],['data:image/png;base64,r1'],
      ['data:image/png;base64,r2'],['data:image/png;base64,r2'],[],[]
    ]);
    assert.equal(qs[3].options.F,'Sáu');
    assert.equal(qs[4].expectedOptionCount,2);
    assert.deepEqual(clone(qs.map(q=>call('quizImportIssues',q).length>0)),[false,false,false,false,false,true]);
  });

  await check('restore source refuses mismatches and preserves IDs and existing answers', () => {
    const original={id:'deck',questions:[{id:'stable',num:1,sourceNum:1,stem:'Câu hỏi',options:{A:'A',B:'B',C:'C',D:'D'},stemImages:[],refAnswer:'B',importIssues:['Word được đọc ở chế độ văn bản dự phòng; hình ảnh có thể không được giữ lại.']}]};
    const parsed=[{sourceNum:1,sourceStem:'Câu hỏi',stem:'Tình huống\n\nCâu hỏi',options:original.questions[0].options,stemImages:['data:image/png;base64,AA'],expectedOptionCount:4,importIssues:[]}];
    const result=call('buildQuizSourceRepairPlan',original,parsed);
    assert.equal(result.quiz.questions[0].id,'stable');
    assert.equal(result.quiz.questions[0].refAnswer,'B');
    assert.equal(result.imageCount,1);
    assert.equal(result.flagged,0);
    assert.equal(original.questions[0].stemImages.length,0);
    assert.throws(()=>call('buildQuizSourceRepairPlan',original,[{...parsed[0],sourceStem:'Khác'}]),/Không khớp/);
    assert.throws(()=>call('buildQuizSourceRepairPlan',original,[]),/Số câu không khớp/);
  });

  await check('DOCX records preserve numbered table context, answer status and source positions', async () => {
    const rec=(text,extra={})=>({text,rids:[],...extra});
    const records=[
      rec('Đề 1. Test'),rec('Tình huống cho câu 1 đến 2',{kind:'context'}),
      rec('Thai 34 tuần, AFI 4',{kind:'context',rids:['r1'],location:{table:1,row:1,cell:0,paragraph:1}}),
      rec('Nhận xét?',{number:1}),rec('A. Một'),rec('B. Hai'),rec('C. Ba'),rec('D. Bốn'),rec('E. Năm'),rec('A*',{kind:'answer'}),
      rec('Nhận xét?',{number:2}),rec('A. Có'),rec('B. Không'),rec('B',{kind:'answer'}),
      rec('Độc lập',{number:3}),rec('A. Có'),rec('B. Không'),rec('',{kind:'answer'})
    ];
    const qs=await call('parseDocxParagraphQuiz',records,async()=> 'data:image/png;base64,AA','numbered.docx');
    assert.deepEqual(clone(qs.map(q=>q.sourceNum)),[1,2,3]);
    assert.deepEqual(clone(qs.map(q=>q.sourceAnswerStatus)),['UNVERIFIED','CONFIRMED','MISSING']);
    assert.deepEqual(clone(qs.map(q=>q.refAnswer)),['','B','']);
    assert.equal(qs[0].sourceAnswerRaw,'A*');
    assert.equal(qs[0].options.E,'Năm');
    assert.ok(qs[1].stem.includes('Thai 34 tuần'));
    assert.ok(!qs[2].stem.includes('Thai 34 tuần'));
    assert.equal(qs[0].sourceImagePositions[0].location.paragraph,1);
    assert.deepEqual(clone(qs.map(q=>q.stemImages.length)),[1,1,0]);
  });

  await check('native DOCX handles labeled and inline choices without splitting decimal clinical data', async () => {
    const qs=await call('parseDocxParagraphQuiz',[
      {text:'Câu số 1: HbA1c 6.5%, 35 tuần',rids:[]},
      {text:'A. Một B) Hai C: Ba D - Bốn',rids:[]},
      {text:'2) Câu tiếp theo',rids:[]},
      {text:'A. Phương án\nB. Lựa chọn',rids:[]}
    ],async()=>null,'variant.docx');
    assert.equal(qs.length,2);
    assert.deepEqual(clone(qs[0].options),{A:'Một',B:'Hai',C:'Ba',D:'Bốn'});
    assert.deepEqual(clone(qs[1].options),{A:'Phương án',B:'Lựa chọn'});
    assert.ok(qs[0].stem.includes('6.5%'));
  });

  if (failures) process.exitCode=1; else console.log('ALL QUIZ IMPORT UNIT CHECKS PASSED');
})().catch(e=>{console.error(e);process.exitCode=1});
