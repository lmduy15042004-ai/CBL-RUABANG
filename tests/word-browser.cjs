// Requires playwright and jszip. Set CBL_TEST_WEBKIT=1 for an additional WebKit run.
const assert=require('node:assert/strict'),fs=require('node:fs'),pw=require('playwright');
async function test(engine){
  const browser=await pw[engine].launch(engine==='chromium'?{executablePath:process.env.CHROMIUM_PATH}:{});
  try{
    const page=await browser.newPage();
    await page.route('https://test.invalid/',route=>route.fulfill({contentType:'text/html',body:'<body></body>'}));
    await page.goto('https://test.invalid/');
    await page.addScriptTag({path:require.resolve('jszip/dist/jszip.min.js')});
    await page.addScriptTag({content:`
      const currentUser={id:'owner'},loadScriptOnce=async()=>{},toast=console.log,quizOptionKeys=q=>Object.keys(q.options);
      ${fs.readFileSync('quiz-personal.js','utf8')}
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
        const option=e.target.closest('[data-a="pqOption"]');
        if(option)pqHandle('pqOption',option.dataset.id);
      });
    });
    const note='Có nhịp giảm bất định hơn 60 giây';
    await page.fill('#pqReason',note);
    for(const letter of ['D','A']){
      await page.click('[data-a="pqOption"][data-id="'+letter+'"]');
      assert.equal(await page.inputValue('#pqReason'),note);
    }
    await page.evaluate(()=>pqCancel(pqKey('note','koi')));
    console.log('PASS',engine,'DOCX roundtrip, hidden identity, stale web draft, changed figures & choices, formatting');
  }finally{await browser.close();}
}
(async()=>{await test('chromium');if(process.env.CBL_TEST_WEBKIT==='1')await test('webkit');})().catch(e=>{console.error(e);process.exitCode=1;});
