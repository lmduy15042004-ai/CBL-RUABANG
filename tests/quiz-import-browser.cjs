// Integration fixtures: real browser XML/ZIP/canvas + import review UI; no live Supabase.
const {chromium,webkit,devices} = require('playwright');
const JSZip = require('jszip');
const path = require('node:path');
const fs = require('node:fs');
const assert = require('node:assert/strict');
const root = path.join(__dirname,'..');
const w='http://schemas.openxmlformats.org/wordprocessingml/2006/main';
const a='http://schemas.openxmlformats.org/drawingml/2006/main';
const r='http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const p=t=>'<w:p><w:r><w:t>'+t+'</w:t></w:r></w:p>';
const cell=paragraphs=>'<w:tc>'+paragraphs+'</w:tc>';
const row=cells=>'<w:tr>'+cells.map(cell).join('')+'</w:tr>';
const header=row(['Câu hỏi','Đáp án tham khảo','Tên file','Giải thích'].map(p));
const image='<w:p><w:r><w:drawing><a:blip r:embed="rId1"/></w:drawing></w:r></w:p>';
const question=(n, media='')=>row([
  p('Câu '+n+': '+(media?'Dựa vào biểu đồ trên, chọn đáp án đúng.':'Chọn kết quả đúng.'))+media+
  ['A. Một','B. Hai','C. Ba','D. Bốn'].map(p).join(''),
  p('B'),p('Synthetic test'),p('Giải thích mẫu')
]);
async function fixture(plain=false) {
  const zip = new JSZip();
  zip.file('word/document.xml','<?xml version="1.0" encoding="UTF-8"?><w:document xmlns:w="'+w+'" xmlns:a="'+a+'" xmlns:r="'+r+'"><w:body><w:tbl>'+header+question(15,image)+'</w:tbl><w:p/><w:tbl>'+header+question(16)+'</w:tbl></w:body></w:document>');
  if(plain==='numbered-table') {
    const opts=['A. Một','B. Hai','C. Ba','D. Bốn','E. Năm'].map(p).join('');
    const hdr=row(['STT','Câu hỏi','Đáp án','Giải thích'].map(p));
    const q=(n,ans)=>row([p(String(n)),p('CTG này có gì?')+opts,p(ans),p('Ghi chú')]);
    const merged='<w:tr><w:tc><w:tcPr><w:gridSpan w:val="4"/></w:tcPr>'+p('Tình huống cho câu 1 đến 2')+p('Bệnh cảnh 34 tuần')+image+'</w:tc></w:tr>';
    zip.file('word/document.xml','<w:document xmlns:w="'+w+'" xmlns:a="'+a+'" xmlns:r="'+r+'"><w:body>'+p('A*: lựa chọn chưa chấm, cần kiểm tra')+p('Đề 1. Test')+'<w:tbl>'+hdr+merged+q(1,'A*')+q(2,'B')+q(3,'')+'</w:tbl>'+p('Đề 2. Test')+'<w:tbl>'+hdr+q(1,'C')+'</w:tbl></w:body></w:document>');
  } else if(plain) {
    const opts=['A. Một','B. Hai','C. Ba','D. Bốn'].map(p).join('');
    zip.file('word/document.xml','<w:document xmlns:w="'+w+'" xmlns:a="'+a+'" xmlns:r="'+r+'"><w:body>'+
      p('Tình huống cho câu 1 đến 2: Đọc CTG')+image+p('Câu 1: CTG này có gì?')+opts+
      p('Câu 2: Chọn kết quả')+opts+p('Câu 3: Chọn kết quả')+opts+'</w:body></w:document>');
  }
  zip.file('word/_rels/document.xml.rels','<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Target="media/chart.png" Type="'+r+'/image"/></Relationships>');
  // A 3 × 3 valid PNG, not a source exam image.
  zip.file('word/media/chart.png',Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAMAAAADCAIAAADZSiLoAAAAF0lEQVR4nGP8//8/AwMDAwMDEwMMIFgAVCQDAyJaISoAAAAASUVORK5CYII=','base64'));
  return zip.generateAsync({type:'nodebuffer'});
}
async function testPicker(browser, mobile) {
  const ctx = await browser.newContext(mobile ? {...devices['iPhone 13']} : {});
  try {
    const page=await ctx.newPage();
    // Match index.html's standards mode and mobile viewport. Without the viewport
    // meta tag WebKit lays out a 980px virtual page on iPhone, so touch hit-testing
    // on the fixed modal can resolve to the backdrop instead of the button.
    await page.route('http://quiz-picker.test/**', route=>route.fulfill({
      contentType:'text/html',
      body:'<!doctype html><html lang="vi"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><dialog id="dialog"></dialog></body></html>'
    }));
    await page.goto('http://quiz-picker.test/');
    if(mobile) assert.equal(await page.evaluate(()=>window.innerWidth),devices['iPhone 13'].viewport.width);
    await page.addStyleTag({path:path.join(root,'style.css')});
    await page.evaluate(()=>{
      window.dlg=document.querySelector('dialog');
      window.S={subjects:[{id:'s',name:'Sản'},{id:'n',name:'Ngoại'}],topics:[{id:'t1',sid:'s',name:'Chủ đề một'},{id:'t2',sid:'s',name:'Chủ đề hai'},{id:'t3',sid:'n',name:'Chủ đề ba'}],notes:Array.from({length:30},(_,i)=>({id:'note'+i,sid:'s',tid:i<10?'t1':'t2',order:i+1,name:'Bài '+i})).concat({id:'other',sid:'n',tid:'t3',name:'Bài ngoại'})};
      window.esc=x=>String(x??'');window.normalize=x=>String(x).toLowerCase();
      window.topic=id=>S.topics.find(t=>t.id===id)?.name||'';window.note=id=>S.notes.find(n=>n.id===id);window.sub=id=>S.subjects.find(s=>s.id===id)||{};
      window.needSub=()=>true;window.today=()=> '2026-12-23';window.pairs=xs=>xs.map(x=>[x.id,x.name]);
      window.field=(l,n,v,t)=>'<label>'+l+'<input name="'+n+'" type="'+t+'" value="'+v+'"></label>';
      window.select=(l,n,opts,v)=>'<label>'+l+'<select name="'+n+'">'+opts.map(([id,title])=>'<option value="'+id+'" '+(id===v?'selected':'')+'>'+title+'</option>').join('')+'</select></label>';
      window.form=(title,body)=>{dlg.innerHTML='<form>'+body+'</form>';dlg.showModal();};
    });
    await page.addScriptTag({path:path.join(root,'quiz-choices.js')});
    await page.addScriptTag({path:path.join(root,'quiz-module.js')});
    await page.evaluate(()=>openCreateQuizModal());
    const host=page.locator('#quizCreateLinksHost');
    assert.equal(await host.locator('label label').count(),0);
    assert.equal(await host.evaluate(e=>Boolean(e.closest('label'))),false);
    const touch=async loc=>mobile?loc.tap():loc.click();
    await touch(host.locator('[data-qz-pick-topic="t1"]'));
    assert.equal(await host.locator('[data-qz-pick="note0"]').isChecked(),true);
    await touch(host.locator('[data-qz-unpick-topic="t1"]'));
    await touch(host.locator('.qz-pick-item').nth(2).locator('span'));
    assert.equal(await host.locator('[data-qz-pick="note2"]').isChecked(),true);
    await touch(host.locator('[data-qz-pick="note2"]'));
    assert.equal(await host.locator('[data-qz-pick="note2"]').isChecked(),false);
    await host.locator('.qz-pick-list').evaluate(e=>e.scrollTop=400);
    await touch(host.locator('.qz-pick-item').nth(10).locator('span'));
    assert.ok(await host.locator('.qz-pick-list').evaluate(e=>e.scrollTop)>0);
    await page.locator('select[name="sid"]').selectOption('n');
    assert.equal(await host.locator('[data-qz-pick="other"]').count(),1);
    await touch(host.locator('[data-qz-pick="other"]'));
    assert.equal(await host.locator('[data-qz-pick="other"]').isChecked(),true);
    console.log('PASS '+(mobile?'iPhone WebKit touch':'desktop Chromium')+' quiz subject, topic, lesson and scroll selection');
  } finally {await ctx.close();}
}
(async () => {
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium',args:['--no-sandbox']});
  try {
    await testPicker(browser,false);
    if(process.env.CBL_TEST_WEBKIT==='1'){const wk=await webkit.launch();try{await testPicker(wk,true);}finally{await wk.close();}}
    const page=await browser.newPage();
    await page.route('https://quiz-fixture.test/**', route=>route.fulfill({contentType:'text/html',body:'<input type="file" id="fixture-file">'}));
    await page.goto('https://quiz-fixture.test/');
    const screenshotDir=process.env.CBL_TEST_SCREENSHOTS;
    const capture=async name=>{if(screenshotDir){fs.mkdirSync(screenshotDir,{recursive:true});await page.screenshot({path:path.join(screenshotDir,name)});}};
    await page.addStyleTag({path:path.join(root,'style.css')});
    await page.evaluate(()=>{window.currentUser={id:'fixture-user'};window.esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));});
    await page.addScriptTag({path:require.resolve('jszip/dist/jszip.min.js')});
    await page.addScriptTag({path:path.join(root,'quiz-choices.js')});
    await page.addScriptTag({path:path.join(root,'quiz-module.js')});
    const fileInput=page.locator('#fixture-file');
    await fileInput.setInputFiles({name:'synthetic.docx',mimeType:'application/vnd.openxmlformats-officedocument.wordprocessingml.document',buffer:await fixture()});
    const parsed = await page.evaluate(async()=>{
      const {questions}=await parseDocxTableQuiz(document.querySelector('#fixture-file').files[0]);
      window.fixtureQuestions=questions;
      return await Promise.all(questions.map(async q=>{
        const decoded=await Promise.all(q.stemImages.map(async src=>{const image=new Image(); image.src=src; await image.decode(); return image.naturalWidth>0;}));
        return {num:q.num,sourceNum:q.sourceNum,options:q.options,images:q.stemImages.length,decoded,issues:quizImportIssues(q)};
      }));
    });
    assert.deepEqual(parsed.map(q=>[q.num,q.sourceNum]),[[1,15],[2,16]]);
    assert.deepEqual(parsed[0].options,{A:'Một',B:'Hai',C:'Ba',D:'Bốn'});
    assert.equal(parsed[0].images,1);
    assert.deepEqual(parsed[0].decoded,[true]);
    assert.equal(parsed[0].issues.length,0);
    console.log('PASS actual DOCX ZIP/XML parser reads multiple tables, preserves source numbers and embedded figure');

    await page.evaluate(()=>{window.reviewResult=reviewQuizImport(fixtureQuestions,'synthetic.docx')});
    const d=page.locator('dialog.quiz-import-review');
    assert.equal(await d.isVisible(),true);
    const publish=d.locator('[data-qi="publish"]'), ack=d.locator('[data-qi="ack"]');
    assert.equal(await publish.isDisabled(),false);
    await d.locator('[data-qopt="A"]').fill('Một đã chỉnh');
    assert.equal(await publish.isDisabled(),false);
    await d.locator('[data-qi="question"]').selectOption('1');
    await d.locator('[data-qi="question"]').selectOption('0');
    assert.equal(await d.locator('[data-qopt="A"]').inputValue(),'Một đã chỉnh');
    await d.locator('[data-qi="from"]').fill('2');
    await d.locator('[data-qi="to"]').fill('2');
    await d.locator('[data-qi="range"]').click();
    assert.equal(await publish.isDisabled(),false);
    await publish.click();
    const result=await page.evaluate(()=>window.reviewResult);
    assert.equal(result.length,1);
    assert.equal(result[0].num,1);
    assert.equal(result[0].sourceNum,16);
    assert.equal(await page.evaluate(()=>fixtureQuestions[0].options.A),'Một');
    console.log('PASS review edits are isolated, clean import needs no acknowledgement, range retains original number');

    await page.evaluate(()=>{window.reviewResult=reviewQuizImport([{...fixtureQuestions[0],stemImages:[]}],'missing-image.docx')});
    assert.match(await d.locator('[data-qi="summary"]').innerText(),/1 câu có cảnh báo/);
    assert.equal(await publish.isDisabled(),true);
    await ack.check();
    await d.locator('[data-qopt="A"]').fill('Một chỉnh lại');
    assert.equal(await publish.isDisabled(),true);
    await ack.check(); await publish.click();
    const allowed=await page.evaluate(()=>window.reviewResult);
    assert.equal(allowed.length,1);
    assert.equal(allowed[0].stemImages.length,0);
    console.log('PASS explicit acknowledgement allows flagged question as requested');

    await page.evaluate(()=>{window.reviewResult=reviewQuizImport(fixtureQuestions,'cancel.docx')});
    await d.locator('[data-qi="cancel"]').click();
    assert.equal(await page.evaluate(()=>window.reviewResult),null);
    console.log('PASS cancel returns null without publishing');

    await fileInput.setInputFiles({name:'paragraphs.docx',mimeType:'application/vnd.openxmlformats-officedocument.wordprocessingml.document',buffer:await fixture(true)});
    const paragraphResult=await page.evaluate(async()=>{
      const {questions}=await parseDocxTableQuiz(document.querySelector('#fixture-file').files[0]);
      return Promise.all(questions.map(async q=>{
        for(const src of q.stemImages){const img=new Image();img.src=src;await img.decode();}
        return {images:q.stemImages.length,issues:quizImportIssues(q)};
      }));
    });
    assert.deepEqual(paragraphResult,[{images:1,issues:[]},{images:1,issues:[]},{images:0,issues:[]}]);
    console.log('PASS plain DOCX shared figure decodes in browser without global flags');

    await fileInput.setInputFiles({name:'numbered.docx',mimeType:'application/vnd.openxmlformats-officedocument.wordprocessingml.document',buffer:await fixture('numbered-table')});
    const numbered=await page.evaluate(async()=>{
      const {questions}=await parseDocxTableQuiz(document.querySelector('#fixture-file').files[0]);
      window.numberedFixture=questions;
      const restored=JSON.parse(JSON.stringify(questions));
      return Promise.all(restored.map(async q=>{
        for(const src of q.stemImages){const img=new Image();img.src=src;await img.decode();}
        return {number:q.sourceNum,section:q.sourceSection,images:q.stemImages.length,stem:q.stem,optionE:q.options.E,answer:q.refAnswer,raw:q.sourceAnswerRaw,status:q.sourceAnswerStatus};
      }));
    });
    assert.deepEqual(numbered.map(q=>q.number),[1,2,3,1]);
    assert.deepEqual(numbered.map(q=>q.images),[1,1,0,0]);
    assert.deepEqual(numbered.map(q=>q.section),['Đề 1. Test','Đề 1. Test','Đề 1. Test','Đề 2. Test']);
    assert.ok(numbered[0].stem.includes('Bệnh cảnh 34 tuần'));
    assert.ok(!numbered[2].stem.includes('Bệnh cảnh 34 tuần'));
    assert.deepEqual(numbered.map(q=>q.optionE),['Năm','Năm','Năm','Năm']);
    assert.deepEqual(numbered.map(q=>q.answer),['','B','','C']);
    assert.deepEqual(numbered.map(q=>q.raw),['A*','B','','C']);
    assert.deepEqual(numbered.map(q=>q.status),['UNVERIFIED','CONFIRMED','MISSING','CONFIRMED']);
    await page.addScriptTag({path:path.join(root,'quiz-attempt-import.js')});
    const attempt=await page.evaluate(async()=>{
      const file=document.querySelector('#fixture-file').files[0];
      const result=await paiRead(file),parsed=paiParse(result.records);
      parsed.pool=result.pool;
      const plan=paiPlan(parsed,numberedFixture);
      const withoutOrigin=paiPlan(parsed,numberedFixture.map(q=>({...q,sourceLocation:null})));
      const changed=paiPlan(parsed,numberedFixture.map(q=>({...q,stemImages:[]})));
      return {warnings:parsed.issues,rows:parsed.rows.length,conflicts:plan.conflicts,
        items:plan.items.map(x=>[x.displayNum,x.selected,x.reason,x.images.length]),
        ambiguous:withoutOrigin.items.length,changed:changed.items.map(x=>x.displayNum)};
    });
    assert.deepEqual(attempt,{warnings:[],rows:4,conflicts:[1],
      items:[[2,'B','Ghi chú',0],[3,'','Ghi chú',0],[4,'C','Ghi chú',0]],ambiguous:0,changed:[3,4]});
    console.log('PASS Word attempt tables with merged figures, repeated STT, duplicate content, ambiguous keys and notes');
    console.log('PASS numbered merged-table context, answer confidence, and serialized image reload');
    await page.evaluate(()=>{window.reviewResult=reviewQuizImport(numberedFixture,'numbered-fixture.docx')});
    await capture('01-preview-shared-context.png');
    await d.locator('[data-qi="filter"]').selectOption('unverified');
    assert.equal(await d.locator('[data-qi="question"] option').count(),1);
    assert.match(await d.locator('[data-qi="editor"]').innerText(),/A\*/);
    await capture('02-unverified-answer.png');
    await d.locator('[data-qi="filter"]').selectOption('image');
    assert.equal(await d.locator('[data-qi="question"] option').count(),2);
    await d.locator('[data-qi="question"]').selectOption('1');
    await capture('03-second-question-same-image.png');
    // Filtering does not remove unresolved questions from the selected import range.
    assert.match(await d.locator('[data-qi="summary"]').innerText(),/2 câu có cảnh báo/);
    assert.equal(await publish.isDisabled(),true);
    await ack.check();
    await publish.click();
    const persisted=await page.evaluate(async()=>{
      window.S={quizzes:[]};
      window.getSbClient=()=>({from:()=>({upsert:async row=>{localStorage.setItem('fixture-remote',JSON.stringify(row));return {error:null};}})});
      window.persist=async()=>localStorage.setItem('fixture-local',JSON.stringify(S));
      const qz={id:'fixture-quiz',title:'Synthetic',date:'2026-12-23',userId:currentUser.id,createdBy:'Fixture',questions:await window.reviewResult,shared:false};
      await saveQuizSet(qz,true);
      return {shared:qz.shared,local:JSON.parse(localStorage.getItem('fixture-local')).quizzes[0].questions.length,remote:JSON.parse(localStorage.getItem('fixture-remote')).payload.questions.length};
    });
    assert.deepEqual(persisted,{shared:true,local:4,remote:4});
    await page.reload();
    await page.addStyleTag({path:path.join(root,'style.css')});
    await page.evaluate(()=>{window.currentUser={id:'fixture-user'};window.esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));window.S=JSON.parse(localStorage.getItem('fixture-local'));});
    await page.addScriptTag({path:require.resolve('jszip/dist/jszip.min.js')});
    await page.addScriptTag({path:path.join(root,'quiz-choices.js')});
    await page.addScriptTag({path:path.join(root,'quiz-module.js')});
    const recovered=await page.evaluate(async()=>{
      const q=quizById('fixture-quiz').questions;
      for(const i of [0,1]){const img=new Image();img.src=q[i].stemImages[0];await img.decode();}
      window.reviewResult=reviewQuizImport(q,'Restored synthetic fixture');
      return {count:q.length,first:q[0].stemImages[0]===q[1].stemImages[0],raw:q[0].sourceAnswerRaw};
    });
    assert.deepEqual(recovered,{count:4,first:true,raw:'A*'});
    await capture('04-restored-after-reload.png');
    await d.locator('[data-qi="cancel"]').click();
    console.log('PASS saveQuizSet writes original data URLs and answer metadata to local and mock remote payload, then reloads');


    // Private fixture is optional, never bundled in repository or logged as raw content.
    if (process.env.CBL_TEST_DOCX) {
      await fileInput.setInputFiles(process.env.CBL_TEST_DOCX);
      const result=await page.evaluate(async()=>{
        const parsed=await parseDocxTableQuiz(document.querySelector('#fixture-file').files[0]);
        return {count:parsed?.questions.length, flagged:parsed?.questions.filter(q=>quizImportIssues(q).length).length};
      });
      assert.equal(result.count,Number(process.env.CBL_TEST_DOCX_COUNT||199));
      assert.ok(result.flagged>0);
      console.log('PASS private fixture imports all '+result.count+' questions, '+result.flagged+' flagged for review');
    }
  } finally {await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
