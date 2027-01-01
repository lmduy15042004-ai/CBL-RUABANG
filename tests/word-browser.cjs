// Requires playwright and jszip. Set CBL_TEST_WEBKIT=1 for an additional WebKit run.
const assert=require('node:assert/strict'),fs=require('node:fs'),pw=require('playwright');
async function testGroup(browser,engine){
  const page=await browser.newPage({viewport:{width:engine==='webkit'?375:1300,height:812}});
  await page.route('https://study.invalid/',route=>route.fulfill({contentType:'text/html',body:'<!doctype html><main></main><dialog></dialog>'}));
  await page.goto('https://study.invalid/');
  await page.clock.install();
  await page.addStyleTag({path:'quiz-personal.css'});
  await page.evaluate(()=>{
    const quiz={id:'group',title:'Sản',shared:true,updatedAt:'2026-01-01T00:00:00Z',questions:[
      {id:'q',num:1,stem:'Theo dõi thai',options:{A:'EFM',B:'MRI',C:'Khác',D:'X',E:'Điện tim'},refAnswer:'A,E',explanationHtml:''}]};
    Object.assign(window,{S:{quizzes:[quiz]},currentUser:{id:'a'},page:'review',esc:String,clean:String,
      btn:()=>'',ic:()=>'',fmt:()=>'',sub:()=>({name:'Sản'}),note:()=>null,$:s=>document.querySelector(s),
      getMemberName:()=> 'Tester',bindRichImagePaste(){},toast:console.log,persist:async()=>{},
      dlg:document.querySelector('dialog'),modal:(_,html)=>{dlg.innerHTML=html;dlg.showModal()},
      sent:[],getSbClient:()=>({from:()=>({update:row=>({eq(){return this},select:async()=>{
        sent.push(structuredClone(row));return {data:[{updated_at:row.updated_at}]};
      }})})})});
  });
  for(const path of ['quiz-choices.js','quiz-module.js','quiz-personal.js','quiz-personal-tools.js','quiz-search.js'])await page.addScriptTag({path});
  await page.evaluate(()=>{
    Object.assign(quizState,{mode:'take',activeId:'group',qIdx:0});
    window.draw=()=>{document.querySelector('main').innerHTML=renderQuizTakeScreen(quizById('group'));bindQuizTakeEditors()};
    draw();
    const range=document.createRange();
    range.selectNodeContents(document.querySelector('.q-stem'));
    getSelection().removeAllRanges();getSelection().addRange(range);
    document.querySelector('[data-pq-mark=add]').click();
  });
  assert.equal(await page.textContent('.q-stem mark'),'Theo dõi thai');
  await page.fill('#quizExplEditor','Nhịp giảm bất định');
  await page.clock.runFor(10000);
  await page.waitForFunction(()=>sent.length===1);
  await page.evaluate(()=>draw());
  assert.equal(await page.textContent('#quizExplEditor'),'Nhịp giảm bất định');
  assert.equal(await page.evaluate(()=>sent[0].payload.questions[0].groupHighlight.marks[0].text),'Theo dõi thai');
  await page.evaluate(()=>{quizById('group').personalFirst=true;openStudySearch()});
  await page.fill('#studyLookup input','"nhip giam"');
  await page.clock.runFor(200);
  await page.click('[data-hit="0"]',{timeout:4000});
  assert.match(await page.innerText('#studyLookup article'),/Điện tim/);
  assert.equal(await page.evaluate(()=>sent.length),1);
  assert.equal(await page.evaluate(()=>quizById('group').questions[0].selected),undefined);
  await page.evaluate(async()=>{
    dlg.close();quizById('group').personalFirst=false;window.render=draw;
    await handleQuizAction('quizSelectOpt','E');
    await handleQuizAction('quizSelectOpt','A');
  });
  assert.equal(await page.locator('.q-opt.on').count(),2);
  assert.equal(await page.evaluate(()=>quizStats(quizById('group')).correct),1);
  await page.evaluate(()=>handleQuizAction('quizSelectOpt','E'));
  assert.equal(await page.evaluate(()=>quizStats(quizById('group')).correct),0);
  console.log('PASS',engine,'group highlights, 10s idle autosave, read-only accent-free lookup and multiple answers');
  await page.addStyleTag({path:'style.css'});
  await page.addStyleTag({path:'quiz-personal.css'});
  await page.evaluate(()=>{
    const set=quizById('group'),seed=set.questions[0];
    set.questions=Array.from({length:135},(_,i)=>({...seed,id:'q'+i,num:i+1}));
    quizPanelState={};
    document.addEventListener('click',e=>{
      const el=e.target.closest('[data-a="quizJump"],[data-a="quizSelectOpt"]');
      if(el)handleQuizAction(el.dataset.a,el.dataset.id);
    });
  });
  for(const width of [320,375,768,1280]){
    await page.setViewportSize({width,height:812});
    await page.evaluate(()=>{quizPanelState={};draw()});
    if(width<=900){
      assert.equal(await page.isVisible('#quizPanelGrid'),false);
      await page.click('.pq-nav-toggle');
    }
    assert.equal(await page.locator('#quizPanelGrid .q-pill').count(),135);
    assert.ok(await page.locator('#quizPanelGrid').evaluate(el=>el.scrollHeight>el.clientHeight&&el.clientHeight<=450));
    await page.locator('[data-quiz-jump]').selectOption('134');
    await page.waitForFunction(()=>quizState.qIdx===134);
    await page.locator('[data-quiz-jump]').selectOption('0');
    await page.waitForFunction(()=>quizState.qIdx===0);
  }
  await page.locator('[data-quick-answer]').selectOption('E');
  await page.waitForFunction(()=>quizById('group').questions[0].selected==='A/E');
  await page.evaluate(()=>{
    window.btn=(label,a,id,cls='')=>'<button class="'+cls+'" data-a="'+a+'">'+label+'</button>';
    const set={id:'sample',shared:true,createdBy:'Tên thành viên hiển thị dài',syncPendingUser:'a'};
    document.querySelector('main').innerHTML='<article class="card quiz-set-card">'+quizCardActions(set,{answered:10})+'</article>';
  });
  for(const width of [320,375,768,1280]){
    await page.setViewportSize({width,height:812});
    assert.ok(await page.locator('.quiz-actions').evaluate(e=>e.scrollWidth<=e.clientWidth+1));
    const toggle=page.getByRole('button',{name:'Tùy chọn',exact:true});
    const pair=page.locator('.quiz-secondary button');
    assert.equal(await pair.count(),2);
    const sizes=await pair.evaluateAll(nodes=>nodes.map(n=>{
      const {y,width,height}=n.getBoundingClientRect(),css=getComputedStyle(n);
      return {y,width,height,border:parseFloat(css.borderTopWidth),background:css.backgroundColor};
    }));
    const [left,right]=sizes;
    assert.ok(left.y===right.y&&left.height===right.height&&left.height>=44&&Math.abs(left.width-right.width)<1,JSON.stringify({width,sizes}));
    assert.ok(sizes.every(s=>s.border>=1&&s.background!=='rgba(0, 0, 0, 0)'));
    await toggle.click();
    assert.equal(await toggle.getAttribute('aria-expanded'),'true');
    assert.ok(await page.isVisible('.quiz-option-panel [data-a="quizEditLinks"]'));
    await page.locator('.quiz-option-panel [data-a="quizEditLinks"]').press('Escape');
    assert.equal(await toggle.getAttribute('aria-expanded'),'false');
    assert.ok(await toggle.evaluate(n=>n===document.activeElement));
    assert.equal(await page.isVisible('.quiz-option-panel'),false);
  }
  assert.equal(await page.locator('.quiz-actions [data-a="quizManageQs"]').count(),0);
  assert.equal(await page.locator('.quiz-actions [data-a="quizResult"]').count(),1);
  assert.equal(await page.locator('.quiz-actions [data-a="quizChangeMode"]').count(),1);
  assert.equal(await page.locator('.quiz-actions [data-a="quizRetryUpload"]').count(),1);
  console.log('PASS',engine,'135 questions, 4 viewports, scrolling, jump and multi-answer dropdown');
  await page.addScriptTag({path:require.resolve('jszip/dist/jszip.min.js')});
  await page.addScriptTag({path:'quiz-attempt-import.js'});
  const worksheet=await page.evaluate(async()=>{
    const para=(text,mark=false)=>'<w:p><w:r>'+(mark?'<w:rPr><w:highlight w:val="yellow"/></w:rPr>':'')+'<w:t>'+text+'</w:t></w:r></w:p>';
    const line=(a,b)=>'<w:tr><w:tc>'+a+'</w:tc><w:tc>'+b+'</w:tc></w:tr>';
    const table=(count,section)=>'<w:tbl>'+line(para('Câu hỏi'),para('Đáp án tham khảo'))+
      Array.from({length:count},(_,i)=>{
        const n=i+1,stem='Section '+section+' item '+(n===22?16:n);
        return line(para('Câu '+n+'. '+stem)+para('A. one')+para('B. two',n<=8)+para('C. three')+para('D. four'),
          para(n===6?'Ghi chú trang 12':'A'));
      }).join('')+'</w:tbl>';
    const zip=new JSZip();
    zip.file('word/document.xml','<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>'+
      [9,30,60,40].map(table).join('')+'</w:body></w:document>');
    const file=new File([await zip.generateAsync({type:'blob'})],'sections.docx');
    const questions=(await parseDocxTableQuiz(file)).questions.slice(9,39).reverse();
    const result=await paiRead(file),plan=paiPlan(paiParse(result.records),questions,'quiz');
    const row={payload:{drafts:{},histories:{},submittedIds:[]}},quiz={id:'quiz',questions};
    paiPreview(plan,row,quiz);
    const before=Object.keys(row.payload.drafts).length;
    const changed=paiApply(row,quiz,plan,{});
    const variant=structuredClone(questions);
    for(const q of variant){
      if(q.sourceNum===3)q.stem='Câu 19. '+q.stem;
      if(q.sourceNum===10)q.options.D='changed blank';
    }
    const stale=paiPlan(paiParse(result.records),variant,'quiz');
    paiPreview(stale,row,{id:'quiz',questions:variant});
    if(stale.rejected.length!==1||stale.rejected[0].sourceNum!==3||!stale.rejected[0].why.includes('Bản nháp đã thay đổi'))throw Error('Stale web draft was not protected');
    const copy=structuredClone(result.records);
    for(const {tableRow:r} of copy){
      if(r.table!==2)continue;
      if(r.sourceNum===3)r.stem='Câu 19. '+r.stem;
      if(r.sourceNum===10)r.options.D='changed blank';
    }
    const safe=paiPlan(paiParse(copy),questions,'quiz');
    paiPreview(safe,row,quiz);
    if(safe.conflicts.length||safe.blank!==22||safe.items.length!==8||safe.items.some(i=>i.changed))throw Error('Repeat, number prefix or empty row regression');
    if(Object.keys(row.payload.histories).length!==8)throw Error('Missing answer-only history');
    const personalXml=table(1,4).replace('Đáp án tham khảo','Trả lời').replace('>A<','>B<');
    zip.file('word/document.xml','<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>'+personalXml+'</w:body></w:document>');
    const other=await paiRead(new File([await zip.generateAsync({type:'blob'})],'other.docx'));
    zip.file('word/document.xml',(await zip.file('word/document.xml').async('string')).replace('>B<','>B — vì phù hợp<'));
    const combined=await paiRead(new File([await zip.generateAsync({type:'blob'})],'combined.docx'));
    const answer=combined.records[0].tableRow;
    if(answer.selected!=='B'||answer.reason!=='vì phù hợp'||answer.ambiguous)throw Error('Combined answer and note');
    const probe=async xml=>{
      zip.file('word/document.xml','<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>'+xml+'</w:body></w:document>');
      return (await paiRead(new File([await zip.generateAsync({type:'blob'})],'probe.docx'))).records[0].tableRow;
    };
    const clinical=await probe(personalXml.replace(para('A. one'),para('Ghi chú: không dị ứng')+para('A. one')));
    if(!clinical.stem.includes('không dị ứng')||clinical.reason)throw Error('Clinical qualifier lost');
    const note=await probe(personalXml.replace(para('D. four'),para('D. four')+para('Ghi chú: trang 2')));
    if(note.stem.includes('trang 2')||!note.reason.includes('trang 2'))throw Error('Post-option note lost');
    const clash=await probe(personalXml.replace(para('B'),para('B')+para('✓ A')));
    if(!clash.ambiguous)throw Error('Conflicting checkmark accepted');
    return [other.records[0].tableRow.personal,plan.source.length,plan.section?.table,plan.section?.skipped,plan.blank,plan.conflicts.length,before,changed,
      questions.every(q=>q.sourceNum<=8?row.payload.drafts[q.id]?.selected==='B':!row.payload.drafts[q.id]),
      row.payload.drafts[questions.find(q=>q.sourceNum===6).id]?.reason.includes('trang 12'),row.payload.submittedIds.length];
  });
  assert.deepEqual(worksheet,['B',139,2,109,22,0,0,8,true,true,0]);
  console.log('PASS',engine,'139 worksheet rows, reordered target, repeated numbers, no reference key import');
  // Drain the preceding quiz before replacing the mock client and toast recorder.
  await page.evaluate(()=>flushAllPendingQuizSaves());
  await page.waitForFunction(()=>!pendingQuizTargets.size&&!quizUploadJobs.size&&!pendingQuizTimers.size);
  const app=fs.readFileSync('app.js','utf8');
  await page.addScriptTag({content:app.slice(app.indexOf('function form('),app.indexOf('function go(p)'))});
  await page.setViewportSize({width:375,height:812});
  await page.evaluate(()=>{
    if(dlg.open)dlg.close();
    const target={id:'pending',title:'Example',shared:true,syncPendingUser:'a',syncBaseAt:'2026-01-01',
      updatedAt:'2026-01-02',questions:[{id:'q',num:1,selected:'A'}]};
    S.quizzes.push(target);
    window.notices=[];window.toast=t=>notices.push(t);
    window.getSbClient=()=>({from:()=>({select:()=>({eq:async()=>({data:[{title:'Example',updated_at:'2026-01-03',
      payload:{questions:[{id:'q',num:1,selected:'B'}]}}]})})})});
    quizModeDialog('pending');
    dlg.querySelector('form').requestSubmit();
  });
  await page.waitForSelector('#formError[role="alert"]');
  assert.match(await page.textContent('#modeDifferences'),/máy này A, nhóm B/);
  assert.equal(await page.textContent('#modeProgress'),'');
  assert.deepEqual(await page.evaluate(()=>notices),[]);
  assert.equal(await page.isEnabled('dialog button.primary'),true);
  console.log('PASS',engine,'mode conflict details, no overlay or stale saving message');
  await page.evaluate(()=>{
    dlg.close();
    const target=quizById('pending');
    target.questions=[1,2].map(num=>({id:'q'+num,num,options:{A:'a',D:'d'},selected:'A/D',multiSelect:true,explanationHtml:'note',groupHighlight:{marks:[num]}}));
    window.server97={title:'Example',updated_at:'2026-01-04',payload:{extra:42,questions:target.questions.map(q=>({...q,selected:'D',multiSelect:false}))}};
    window.writes97=0;window.markCloudRowDirty=()=>{};window.render=()=>{};
    window.getSbClient=()=>({from:()=>({
      select:()=>({eq:async()=>({data:[structuredClone(server97)]})}),
      update:data=>({eq:()=>({eq:(key,value)=>({select:async()=>{
        if(key!=='updated_at'||value!==server97.updated_at)return {data:[]};
        writes97++;Object.assign(server97,data);return {data:[{updated_at:data.updated_at}]};
      }})})})
    })});
    quizModeDialog('pending');dlg.querySelector('form').requestSubmit();
  });
  await page.waitForSelector('#modeDifferences input');
  assert.equal(await page.locator('#modeDifferences input:checked').count(),0);
  assert.equal(await page.locator('#modeDifferences fieldset').count(),2);
  await page.locator('[name="keep0"][value="local"]').check();
  await page.evaluate(()=>dlg.querySelector('form').requestSubmit());
  assert.equal(await page.evaluate(()=>writes97),0);
  await page.locator('[name="keep1"][value="group"]').check();
  await page.evaluate(()=>dlg.querySelector('form').requestSubmit());
  await page.waitForFunction(()=>!dlg.open);
  assert.deepEqual(await page.evaluate(()=>{
    const p=server97.payload;
    return [writes97,p.personalFirst,p.extra,p.questions.map(q=>q.selected),p.questions[1].answerResolutions[0].local.selected,
      p.questions[1].explanationHtml,p.questions[1].groupHighlight.marks,quizById('pending').questions[1].selected];
  }),[1,true,42,['A/D','D'],'A/D','note',[2],'D']);
  console.log('PASS',engine,'375px per-question answer choices and atomic mode update');
  await page.evaluate(()=>{
    const target=S.quizzes.find(q=>q.id==='pending');
    Object.assign(target,{syncPendingUser:'a',syncBaseAt:target.updatedAt,updatedAt:'2035-01-01'});
    target.questions[0].groupHighlight={marks:[{field:'A',start:0,text:'alpha'}]};
    server97.updated_at='2036-01-01';
    server97.payload.questions[0].groupHighlight={marks:[]};
    server97.payload.questions[0].explanationHtml='<p>Explanation</p>';
    server97.payload.questions[0].source='Book 12';
    quizModeDialog('pending');dlg.querySelector('form').requestSubmit();
  });
  await page.waitForSelector('#modeDifferences input');
  assert.equal(await page.locator('#modeDifferences input:checked').count(),0);
  assert.equal(await page.locator('#modeDifferences fieldset').count(),2);
  assert.match(await page.textContent('#modeDifferences'),/alpha/);
  assert.match(await page.textContent('#modeDifferences'),/Book 12/);
  await page.locator('[name="highlight0"][value="local"]').check();
  await page.locator('[name="note0"][value="group"]').check();
  await page.evaluate(()=>dlg.querySelector('form').requestSubmit());
  await page.waitForFunction(()=>!dlg.open);
  assert.deepEqual(await page.evaluate(()=>{
    const q=server97.payload.questions[0];
    return [writes97,server97.payload.personalFirst,q.selected,q.source,q.explanationHtml,q.groupHighlight.marks[0].text,q.answerResolutions.length];
  }),[2,false,'A/D','Book 12','<p>Explanation</p>','alpha',3]);
  console.log('PASS',engine,'same answer with conflicting highlight and explanation, independent 375px choices');
  await page.close();
}

async function testImportSelection(browser,engine){
  const page=await browser.newPage({viewport:{width:320,height:700}});
  await page.route('https://selection.invalid/',r=>r.fulfill({contentType:'text/html',body:'<!doctype html><dialog></dialog>'}));
  await page.goto('https://selection.invalid/');
  await page.addStyleTag({path:'style.css'});
  await page.addStyleTag({path:'quiz-personal.css'});
  for(const path of ['quiz-choices.js','quiz-personal.js','quiz-attempt-import.js'])await page.addScriptTag({path});
  await page.evaluate(()=>{
    const qz={id:'quiz',title:'Đề thử nghiệm — '+('Chủ đề '.repeat(20)),personalFirst:true,
      questions:Array.from({length:135},(_,i)=>({id:'q'+i,num:i+1,stem:'Câu '+i,options:{A:'one',B:'two'}}))};
    const row={quiz_id:qz.id,user_id:'owner',icon_id:'koi',payload:{drafts:{},histories:{},submittedIds:[]}};
    for(let i=85;i<98;i++)row.payload.drafts['q'+i]={selected:'B'};
    Object.assign(window,{currentUser:{id:'owner'},quizOptionKeys:q=>Object.keys(q.options),esc:String,quizState:{activeId:qz.id},page:'review',dlg:document.querySelector('dialog'),quizById:()=>qz,render(){},toast(){},writes:0,originChecks:0,allowOrigin:false,failImages:false,
      modal:(title,html)=>{dlg.innerHTML='<div class="spread"><h2>'+title+'</h2></div>'+html;if(!dlg.open)dlg.showModal()},
      confirm:()=>{originChecks++;return allowOrigin}});
    pqRows.set(qz.id,[row]);pqTouch=async()=>{writes++;return true};
    paiStoreImages=async()=>{if(failImages)throw Error('Ảnh chưa lưu');return {}};
    const plan={items:qz.questions.slice(0,98).map((q,i)=>({qid:q.id,num:i+1,displayNum:i+1,table:1,sourceNum:i+1,selected:'B',images:[],reason:i===5?'Giải thích '+('dài '.repeat(40)):'',worksheetSource:i===5?'Sách 12':''})),source:qz.questions,rejected:qz.questions.slice(113).map(q=>({...q,unsupported:true,why:'khó đọc',images:[]})),conflicts:Array(22).fill(1),issues:['Đối chiếu nguồn'],blank:15,requiresOrigin:true};
    paiPreview(plan,row,qz);
    const prepared={scope:{active:()=>true},owner:'owner',key:'key',signature:paiSignature(qz),plan,result:{pool:{},stats:{ocr:0,vision:0}}};
    paiPrepared.set('key',prepared);paiShow(qz,row,prepared);
    window.testRow=row;
  });
  const apply=page.locator('#paiApply'),all=page.locator('#paiSelectAll'),none=page.locator('#paiClearAll');
  assert.ok(await apply.isDisabled());
  assert.equal(await page.locator('input[id^=paiPick]').count(),85);
  await all.click();
  assert.equal(await page.locator('input[id^=paiPick]:checked').count(),85);
  assert.match(await apply.textContent(),/85/);
  assert.equal(await page.evaluate(()=>writes),0);
  await page.locator('#paiPick0').uncheck();assert.match(await apply.textContent(),/84/);
  await all.click();await none.click();assert.ok(await apply.isDisabled());
  await all.focus();await page.keyboard.press('Space');assert.match(await apply.textContent(),/85/);
  for(const width of [320,375,768,1280]){
    await page.setViewportSize({width,height:700});
    assert.ok(await page.locator('dialog').evaluate(d=>d.scrollWidth<=d.clientWidth+1));
    assert.ok(await apply.evaluate(b=>{const r=b.getBoundingClientRect();return r.top>=0&&r.bottom<=innerHeight+1&&r.width>0}));
  }
  await apply.click();assert.equal(await page.evaluate(()=>writes),0);
  await page.evaluate(()=>{allowOrigin=true;failImages=true});
  await apply.click();await page.waitForFunction(()=>document.querySelector('#paiFeedback').textContent.includes('Ảnh chưa lưu'));
  assert.match(await apply.textContent(),/85/);
  await page.locator('#paiPick0').uncheck();await page.evaluate(()=>failImages=false);
  await apply.click();await page.waitForFunction(()=>writes===1);
  assert.deepEqual(await page.evaluate(()=>[Object.keys(testRow.payload.drafts).length,!!testRow.payload.drafts.q0,testRow.payload.drafts.q5.reason.startsWith('Giải thích'),testRow.payload.drafts.q5.worksheetSource,testRow.payload.submittedIds.length,originChecks]),[97,false,true,'Sách 12',0,3]);
  console.log('PASS',engine,'bulk selection 85/135, 4 widths, origin, failure retry and notes');
  await page.close();
}

async function testQuestionPalette(browser,engine){
  const page=await browser.newPage({viewport:{width:375,height:812}});
  try{
    await page.route('https://palette.invalid/',r=>r.fulfill({contentType:'text/html',body:'<!doctype html><main></main>'}));
    await page.goto('https://palette.invalid/');
    await page.addStyleTag({path:'style.css'});
    await page.addStyleTag({path:'quiz-personal.css'});
    const luminance=rgb=>rgb.map(v=>v/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4).reduce((s,v,i)=>s+v*[.2126,.7152,.0722][i],0);
    const contrast=(a,b)=>{const x=luminance(a),y=luminance(b);return (Math.max(x,y)+.05)/(Math.min(x,y)+.05)};
    for(const mode of ['personal','group']){
      await page.evaluate(mode=>{
        const classes=['q-sure','q-unsure','q-disputed','q-picked','','q-sure q-cur','q-unsure q-import-flagged'];
        document.querySelector('main').innerHTML='<div class="quiz-layout '+(mode==='personal'?'pq-layout':'')+'"><aside class="quiz-nav-card"><div id="quizPanelGrid">'+classes.map((c,i)=>'<button class="q-pill '+c+'">'+(i+1)+' · '+(i===4?'–':'A')+(i===6?' ⚠':'')+'</button>').join('')+'</div><button class="q-pill q-sure" id="outside">Ngoài bảng</button></aside></div>';
      },mode);
      for(const dark of [false,true]){
        await page.evaluate(dark=>document.body.classList.toggle('dark',dark),dark);
        for(const width of [320,375,1280]){
          await page.setViewportSize({width,height:812});
          const cells=await page.locator('#quizPanelGrid .q-pill').evaluateAll(nodes=>nodes.map(n=>{
            const s=getComputedStyle(n),rgb=v=>v.match(/\d+/g).slice(0,3).map(Number);
            return {bg:rgb(s.backgroundColor),edge:rgb(s.borderTopColor),fg:rgb(s.color),ring:s.boxShadow,outline:s.outlineStyle,h:n.getBoundingClientRect().height,text:n.textContent};
          }));
          const [sure,unsure,disputed,picked,blank,current,flag]=cells;
          assert.ok(cells.every(c=>contrast(c.fg,c.bg)>=4.5&&c.h>=42),JSON.stringify({check:'readable text and touch target',mode,dark,width,cells}));
          for(const s of [sure,unsure,disputed,picked]){
            assert.ok(contrast(s.edge,s.bg)>=3,JSON.stringify({check:'status edge contrast',mode,dark,width,cell:s}));
            assert.ok(dark?Math.max(...s.bg)<100:Math.min(...s.bg)>220,'soft surface, not solid status fill');
          }
          assert.equal(new Set([sure,unsure,disputed,picked,blank].map(c=>c.edge.join(','))).size,5);
          assert.deepEqual(current.edge,sure.edge,'current ring must preserve status');
          assert.deepEqual(current.bg,sure.bg);
          assert.notEqual(current.ring,'none');
          assert.equal(flag.outline,'dashed');
          assert.match(flag.text,/⚠/);
          assert.deepEqual(flag.edge,unsure.edge);
          assert.equal(await page.locator('#outside').evaluate(n=>getComputedStyle(n).backgroundColor),'rgb(18, 154, 107)','unrelated pills unchanged');
          assert.ok(await page.locator('#quizPanelGrid').evaluate(n=>n.scrollWidth<=n.clientWidth+1));
        }
        await page.locator('#quizPanelGrid button').first().focus();
        await page.keyboard.press('Tab');
        assert.ok(await page.locator('#quizPanelGrid button').nth(1).evaluate(n=>n===document.activeElement&&getComputedStyle(n).outlineStyle!=='none'));
      }
    }
    console.log('PASS',engine,'soft outline: light/dark, personal/group, contrast, focus, active ring, warning, 3 widths');
  }finally{await page.close()}
}

async function test(engine){
  const browser=await pw[engine].launch(engine==='chromium'?{executablePath:process.env.CHROMIUM_PATH}:{});
  try{
    await testQuestionPalette(browser,engine);
    await testGroup(browser,engine);
    await testImportSelection(browser,engine);
    const page=await browser.newPage();
    await page.route('https://test.invalid/',route=>route.fulfill({contentType:'text/html',body:'<body></body>'}));
    await page.goto('https://test.invalid/');
    await page.addScriptTag({path:require.resolve('jszip/dist/jszip.min.js')});
    await page.addScriptTag({content:`
      const currentUser={id:'owner'},loadScriptOnce=async()=>{},toast=console.log,quizOptionKeys=q=>Object.keys(q.options);
      ${fs.readFileSync('quiz-choices.js','utf8')}
      ${fs.readFileSync('quiz-personal.js','utf8')}
      ${fs.readFileSync('quiz-personal-tools.js','utf8')}
      ${fs.readFileSync('quiz-attempt-import.js','utf8')}`});
    const result=await page.evaluate(async()=>{
      const row={user_id:'owner',icon_id:PQ_MEMBERS[0].id,payload:{drafts:{}}};
      const canvas=document.createElement('canvas'),q={id:'uuid',num:6,stem:'Na+?',stemImages:[canvas.toDataURL()],options:{A:'High',B:'Low'},answer:'SECRET'};
      const qz={id:'quiz',title:'X',questions:[q]};
      pqRows.set(qz.id,[row]);
      let blob;
      HTMLAnchorElement.prototype.click=function(){blob=fetch(this.href).then(r=>r.blob());};
      await paiExport(qz);
      const zip=await JSZip.loadAsync(await blob),xml=await zip.file('word/document.xml').async('string');
      async function read(text,quiz=qz){
        zip.file('word/document.xml',text);
        const file=await zip.generateAsync({type:'blob'}),result=await paiDocx(file);
        const parsed=paiParse(result.records);parsed.pool=result.pool;
        await paiVerify(parsed,quiz,row);
        return paiPlan(parsed,quiz.questions,quiz.id);
      }
      q.num=21;
      const filled=xml.replace('Đáp án: ','Đáp án: B').replace('Giải thích: ','Giải thích: sample');
      const props=await zip.file('docProps/custom.xml').async('string');
      const rels=await zip.file('_rels/.rels').async('string');
      const types=await zip.file('[Content_Types].xml').async('string');
      if(!rels.includes('docProps/custom.xml')||!types.includes('/docProps/custom.xml')||props.includes('SECRET'))throw Error('Invalid custom properties');
      zip.file('docProps/custom.xml',props.replace('>quiz<','>different<'));
      let blocked=false;
      try{await read(filled);}catch(e){blocked=e.message.includes('bản xuất');}
      if(!blocked)throw Error('Mixed identity accepted');
      zip.remove('docProps/custom.xml');
      if((await read(filled)).items[0]?.selected!=='B')throw Error('Legacy row-only identity failed');
      zip.file('docProps/custom.xml',props);
      const good=await read(filled),wrong=await read(filled,{...qz,id:'other'});
      const styled=await read(xml.replace('<w:t xml:space="preserve">A.','<w:rPr><w:b/><w:color w:val="FF0000"/><w:u w:val="single"/></w:rPr><w:t xml:space="preserve">A.'));
      const tampered=await read(filled.replace('B. Low','B. High'));
      row.payload.drafts.uuid={selected:'A',reason:'web'};
      const stale=await read(filled);
      delete row.payload.drafts.uuid;
      q.stemImages=[];
      const figure=await read(filled);
      return [xml.includes('w:vanish'),!xml.includes('SECRET'),good.items[0]?.selected,good.items[0]?.displayNum,good.items[0]?.images.length,wrong.items.length,styled.items[0]?.selected,tampered.items.length,stale.items.length,figure.items.length];
    });
    assert.deepEqual(result,[true,true,'B',21,0,0,'',0,0,0]);
    await page.evaluate(async()=>{
      const qz={id:'note',personalFirst:true,shared:true,questions:[{id:'q7',num:22,stem:'EFM',options:{A:'A',D:'D'}}]};
      Object.assign(window,{quizById:()=>qz,quizState:{activeId:qz.id,qIdx:0,mode:'personal'},page:'review',
        esc:String,btn:()=>'',quizQuestionIssues:()=>[],quizSourceNumber:()=>'',quizQuestionIssueNotice:()=>'',CONF_META:{sure:{},unsure:{}},
        render:()=>{document.body.innerHTML=pqPersonal(qz)}});
      pqEnsureSessionScope();pqIcon='koi';
      pqSetRow({quiz_id:qz.id,user_id:currentUser.id,icon_id:pqIcon,payload:{drafts:{},histories:{}}});
      render();
      document.addEventListener('click',e=>{
        const option=e.target.closest('[data-a="pqOption"],[data-a="pqMulti"]');
        if(option)pqHandle(option.dataset.a,option.dataset.id);
      });
    });
    await page.setViewportSize({width:375,height:812});
    await page.addStyleTag({path:'style.css'});
    await page.addStyleTag({path:'quiz-personal.css'});
    assert.equal(await page.isVisible('.q-grid'),false);
    await page.click('.pq-nav-toggle');
    assert.equal(await page.isVisible('.q-grid'),true);
    await page.click('.pq-nav-toggle');
    await page.evaluate(()=>{
      window.getSbClient=()=>({storage:{from:()=>({upload:async()=>({error:null})})}});
      const range=document.createRange();
      range.selectNodeContents(document.querySelector('.q-stem'));
      getSelection().removeAllRanges();getSelection().addRange(range);
      document.querySelector('[data-pq-mark=add]').click();
    });
    assert.equal(await page.textContent('.q-stem mark'),'EFM');
    const note='Có nhịp giảm bất định hơn 60 giây';
    for(const width of [1366,375]){
      await page.setViewportSize({width,height:812});
      await page.fill('#pqReason','');
      await page.focus('#pqReason');
      const before=await page.evaluate(()=>window.scrollY);
      await page.keyboard.type('EFM '.repeat(10));
      await page.keyboard.insertText(note);
      await page.waitForTimeout(750);
      assert.deepEqual(await page.evaluate(()=>[document.activeElement.id,document.activeElement.selectionStart,window.scrollY]),['pqReason',40+note.length,before]);
      assert.equal(await page.inputValue('#pqReason'),'EFM '.repeat(10)+note);
    }
    await page.fill('#pqReason',note);
    for(const letter of ['D','A']){
      await page.click('[data-a="pqOption"][data-id="'+letter+'"]');
      assert.equal(await page.inputValue('#pqReason'),note);
    }
    assert.equal(await page.textContent('.q-stem mark'),'EFM');
    await page.click('[data-a="pqMulti"]');
    await page.click('[data-a="pqOption"][data-id="D"]');
    assert.equal(await page.locator('.q-opt[aria-pressed=true]').count(),2);
    assert.equal(await page.inputValue('#pqReason'),note);
    await page.click('[data-a="pqOption"][data-id="D"]');
    assert.equal(await page.locator('.q-opt.on').count(),1);
    await page.click('[data-a="pqMulti"]');
    const png=await page.evaluate(()=>document.createElement('canvas').toDataURL());
    await page.setInputFiles('#pqNoteFiles',{name:'test.png',mimeType:'image/png',buffer:Buffer.from(png.split(',')[1],'base64')});
    await page.waitForSelector('.pq-attachment');
    await page.evaluate(async()=>{
      const canvas=document.createElement('canvas');canvas.width=23;
      const blob=await new Promise(resolve=>canvas.toBlob(resolve));
      const paste=new Event('paste',{bubbles:true,cancelable:true});
      Object.defineProperty(paste,'clipboardData',{value:{files:[new File([blob],'clip.png',{type:'image/png'})]}});
      document.querySelector('#pqReason').dispatchEvent(paste);
    });
    await page.waitForFunction(()=>document.querySelectorAll('.pq-attachment').length===2);
    await page.click('[data-a="pqOption"][data-id="D"]');
    assert.equal(await page.locator('.pq-attachment').count(),2);
    assert.equal(await page.inputValue('#pqReason'),note);
    await page.click('[data-pq-remove]');
    assert.equal(await page.locator('.pq-attachment').count(),1);
    await page.evaluate(src=>{
      window.dlg=document.createElement('dialog');document.body.append(dlg);
      window.modal=(_,html)=>{dlg.innerHTML=html;dlg.showModal()};
      pqZoom(src,22);
    },png);
    await page.click('[data-step="1"]');
    assert.equal(await page.textContent('[data-step="0"]'),'125%');
    const box=await page.locator('.pq-grip').boundingBox();
    await page.mouse.move(box.x+15,box.y+15);await page.mouse.down();
    await page.mouse.move(box.x-25,box.y-25);await page.mouse.up();
    assert.ok(parseInt(await page.textContent('[data-step="0"]'))<125);
    await page.evaluate(()=>pqCancel(pqKey('note','koi')));
    console.log('PASS',engine,'DOCX roundtrip, hidden identity, stale web draft, changed figures & choices, formatting');
  }finally{await browser.close();}
}
(async()=>{await test('chromium');if(process.env.CBL_TEST_WEBKIT==='1')await test('webkit');})().catch(e=>{console.error(e);process.exitCode=1;});
