// Real browser IndexedDB, synthetic PostgREST responses, no production access.
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');
const source = fs.readFileSync(path.join(__dirname, '..', 'cloud-sync-cache.js'), 'utf8');

async function init(page) {
  await page.evaluate(() => {
    const fixtures = {
      shared_notes: [{id:'note',updated_at:'1',body:'A'.repeat(16336)+'🦔Tiếng Việt'+'B'.repeat(2000000),
        blocks:[{src:'data:image/png;base64,'+'C'.repeat(1000000)}]}],
      shared_quizzes: [{id:'quiz',updated_at:'1',payload:{questions:['D'.repeat(630000)]}}],
      user_events: [{id:'event',updated_at:'1',is_deleted:false,payload:{transcript:'E'.repeat(297000)}}]
    };
    const calls = [];
    let opening;
    Object.assign(window, {
      currentUser:{id:'fixture-user'},
      getSbConfig:()=>({url:'fixture-project'}),
      cblAuthStorage:{isRemember:()=>true},
      ensureDb:()=>opening ||= new Promise((resolve,reject)=>{
        const req = indexedDB.open('fixture-cache',1);
        req.onupgradeneeded=()=>req.result.createObjectStore('workspace');
        req.onsuccess=()=>resolve(req.result);
        req.onerror=()=>reject(req.error);
      }),
      runFixture:async()=>{
        const client={from(table){
          let columns='*';
          const query={
            select(c){columns=c;return query},
            order(){return query},
            range(){return query},
            then(resolve,reject){
              calls.push(columns);
              const rows = columns==='*' ? fixtures[table] : fixtures[table].map(r=>
                Object.fromEntries(columns.split(',').map(k=>[k,r[k]])));
              return Promise.resolve({data:rows,error:null}).then(resolve,reject);
            }
          };
          return query;
        }};
        const results=await Promise.all(Object.keys(fixtures).map(table=>fetchVersionedRows(client,table)));
        return {
          exact:results.every((r,i)=>!r.error&&JSON.stringify(r.data)===JSON.stringify(fixtures[Object.keys(fixtures)[i]])),
          full:calls.filter(c=>c==='*').length,
          calls:calls.length
        };
      }
    });
  });
  await page.addScriptTag({content:source});
}

(async()=>{
  const browser=await chromium.launch({
    executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium',
    args:['--no-sandbox']
  });
  try {
    const page=await browser.newPage();
    await page.route('**/*',route=>route.fulfill({contentType:'text/html',body:'<!doctype html><title>Cache fixture</title>'}));
    await page.goto('https://cbl-cache.test/');
    await init(page);
    assert.deepEqual(await page.evaluate(()=>runFixture()),{exact:true,full:3,calls:3});
    for(let i=0;i<3;i++){
      await page.reload();
      await init(page);
      assert.deepEqual(await page.evaluate(()=>runFixture()),{exact:true,full:0,calls:3});
    }
    console.log('PASS real IndexedDB: large Unicode notes, quiz and events survive 3 page reloads');
  }finally{await browser.close()}
})().catch(error=>{console.error(error);process.exitCode=1});
