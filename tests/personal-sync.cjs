const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const code=fs.readFileSync('quiz-choices.js','utf8')+'\n'+fs.readFileSync('quiz-personal.js','utf8');
function app(storage=new Map()){
  const timers=new Map(), intervals=new Map(), documentEvents=new Map(), events={}, writes=[], messages=[], reads=[];
  const emitDocument=(name,event={})=>Promise.all((documentEvents.get(name)||[]).map(fn=>fn(event)));
  let now=Date.now();const advance=ms=>{now+=ms;};
  const qz={id:'quiz',shared:true,personalFirst:true,questions:[{id:'q',num:1,options:{A:'alpha'}}]};
  const row={quiz_id:'quiz',icon_id:'koi',user_id:'u',updated_at:'2026-01-01T00:00:00Z',payload:{drafts:{q:{selected:'A',reason:'first',confidence:'sure'}},histories:{},submittedIds:[],cursor:0}};
  const cloud={rows:[structuredClone(row)],send:async()=>({data:'2026-01-02T00:00:00Z'})};
  const sb={
    from:()=>({select:cols=>({eq:async()=>{reads.push(cols);return {data:structuredClone(cloud.rows)};}})}),
    rpc:(name,args)=>{
      if(name==='quiz_personal_progress')return {data:[]};
      assert.equal(name,'quiz_personal_patch');writes.push(args);return cloud.send(args);
    }
  };
  const ctx=vm.createContext({qz,row,crypto,IDBKeyRange:{bound(){}},structuredClone,console,currentUser:{id:'u'},getSbClient:()=>sb,
    quizCloudRequest:async r=>r,quizCloudError:e=>e.message,quizById:()=>qz,quizOptionKeys:q=>Object.keys(q.options),
    Date:class extends Date{static now(){return now;}},quizState:{activeId:'quiz',mode:'personal',qIdx:0},page:'review',render(){},toast:s=>messages.push(s),
    window:{addEventListener:(name,f)=>events[name]=f},document:{addEventListener(name,fn){const list=documentEvents.get(name)||[];list.push(fn);documentEvents.set(name,list);},getElementById(){},querySelector(){}},
    setTimeout:(f,d)=>{timers.set(f,d);return f;},clearTimeout:f=>timers.delete(f),setInterval:(f,delay)=>intervals.set(delay,f),navigator:{onLine:true},
    localStorage:{get length(){return storage.size;},key:i=>[...storage.keys()][i],removeItem:k=>storage.delete(k),getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v)}});
  const run=src=>vm.runInContext(src,ctx);
  run(code);
  const tick=async delay=>{const [[f,d]]=timers;assert.equal(d,delay);timers.delete(f);await f();await new Promise(setImmediate);};
  return {run,row,cloud,writes,reads,messages,timers,storage,tick,events,ctx,sb,advance,intervals,emitDocument};
}
test('draft is durable immediately, retried after reload, never opens review without server confirmation',async()=>{
  const a=app();await a.run('pqFetch(qz)');
  a.run("pqIcon='koi';pqDraft(pqOwn(qz),qz.questions[0]).reason='typed';pqTouch(pqOwn(qz))");
  assert.equal(JSON.parse([...a.storage.values()][0]).payload.drafts.q.reason,'typed');
  assert.deepEqual([...a.timers.values()],[1500]);
  const b=app(a.storage);await b.run('pqFetch(qz)');
  assert.equal(b.run('pqOwnAny(qz).payload.drafts.q.reason'),'typed');
  assert.equal(b.run('pqCanReview(qz)'),false);
  await b.run('pqFlushAll()');
  assert.equal(b.writes.length,1);
});
test('failed saves back off, coalesce while in flight and await final submission',async()=>{
  const a=app();await a.run("pqFetch(qz)");a.run("pqIcon='koi'");
  a.cloud.send=async()=>({error:new Error('timeout')});
  await a.run("pqHandle('pqSubmit')");
  assert.equal(a.run('pqCanReview(qz)'),false);
  assert.equal(a.ctx.quizState.mode,'personal');
  for(const d of [3000,10000,30000,60000])await a.tick(d);
  assert.equal(a.writes.length,5);
  const hold=Promise.withResolvers();
  a.cloud.send=()=>hold.promise;
  const retry=a.run("pqFlushAll()");
  await new Promise(setImmediate);
  for(let i=0;i<25;i++)a.run("pqOwn(qz).payload.cursor="+i+";pqTouch(pqOwn(qz))");
  assert.equal(a.writes.length,6);
  a.cloud.send=async()=>({data:'2026-01-03T00:00:00Z'});
  hold.resolve({data:'2026-01-02T00:00:00Z'});
  await retry;
  assert.equal(a.writes.length,7);
  assert.equal(a.writes.at(-1).p_base,'2026-01-02T00:00:00Z');
  assert.equal(a.run("pqCanReview(qz)"),true);
  assert.equal(a.timers.size,0);
});
test('one edit omits unchanged pictures, old history and unrelated questions; conflict keeps local draft',async()=>{
  const a=app(), p=a.cloud.rows[0].payload;
  p.drafts.q.question={stemImages:['x'.repeat(100000)]};
  p.histories.q=[{reason:'old',question:p.drafts.q.question}];
  p.drafts.other={reason:'other'};
  p.importImages={a:'big'};
  await a.run('pqFetch(qz)');
  a.cloud.send=async()=>({error:{code:'40001'}});
  a.run("pqIcon='koi';pqOwn(qz).payload.drafts.q.reason='changed';pqTouch(pqOwn(qz))");
  await a.tick(1500);
  const req=JSON.stringify(a.writes[0]);
  assert.ok(req.length<500);
  assert.doesNotMatch(req,/other|old|big/);
  assert.match(req,/changed/);
  console.log('mock bytes full / delta',Buffer.byteLength(JSON.stringify(a.cloud.rows[0])),Buffer.byteLength(req));
  assert.match(a.run('pqSyncStatus(qz)'),/chưa ghi đè/);
  await a.run('pqFetch(qz)');
  assert.equal(a.run('pqOwnAny(qz).payload.drafts.q.reason'),'changed');
  assert.equal(a.timers.size,0);
});
test('20 simultaneous warm polls share one manifest, new peer version fetches only that row, deletion removes stale data',async()=>{
  const a=app();a.ctx.quizState.mode='personalHub';
  const calls=[];
  a.sb.from=()=>({select:cols=>({eq:()=>{
    const metadata=cols!=='*';
    const reply=rows=>{
      const data=structuredClone(rows.map(({payload,...row})=>metadata?row:{...row,payload}));
      calls.push([cols,Buffer.byteLength(JSON.stringify(data))]);return {data};
    };
    return {in:(_,ids)=>reply(a.cloud.rows.filter(r=>ids.includes(r.icon_id))),then:f=>f(reply(a.cloud.rows))};
  }})});
  a.cloud.rows[0].payload.submittedIds=['q'];
  a.cloud.rows[0].payload.importImages={pic:'x'.repeat(10000)};
  a.cloud.rows.push({...a.row,user_id:'v',icon_id:'seiryu'});
  await a.run('pqFetch(qz)');
  await Promise.all(Array.from({length:20},()=>a.intervals.get(12000)()));
  assert.equal(calls.length,2);
  assert.ok(calls[1][1]<300);
  a.cloud.rows[1].updated_at='2026-01-03T00:00:00Z';a.advance(60000);await a.intervals.get(12000)();
  assert.equal(calls.length,4);
  assert.ok(calls[3][1]<500);
  a.cloud.rows.pop();a.advance(12000);await a.intervals.get(12000)();
  assert.equal(a.run('pqRows.get(qz.id).length'),1);
  console.log('mock cold, 20 warm, changed metadata + row, delete bytes',calls);
});
test('quota failure restores draft from workspace IndexedDB; a late ACK cannot affect another account',async()=>{
  const db=new Map();
  function setup(){
    const a=app();
    a.ctx.localStorage.setItem=()=>{throw Error('quota');};
    a.ctx.ensureDb=async()=>({transaction:()=>{
      const tx={objectStore:()=>({
        delete:k=>db.delete(k),getAllKeys:()=>{const req={result:[...db.keys()]};queueMicrotask(()=>req.onsuccess());return req;},
        put:(v,k)=>{db.set(k,structuredClone(v));queueMicrotask(()=>tx.oncomplete());},
        get:k=>{const req={result:structuredClone(db.get(k))};queueMicrotask(()=>req.onsuccess());return req;}
      })};return tx;
    }});
    return a;
  }
  const a=setup();await a.run('pqFetch(qz)');
  a.run("pqOwnAny(qz).payload.drafts.q.reason='protected';pqTouch(pqOwnAny(qz))");
  await new Promise(setImmediate);
  const b=setup();await b.run('pqFetch(qz)');
  assert.equal(b.run('pqOwnAny(qz).payload.drafts.q.reason'),'protected');
  const hold=Promise.withResolvers();b.cloud.send=()=>hold.promise;
  const job=b.run('pqFlushAll()');await new Promise(setImmediate);
  b.run("currentUser={id:'second'};pqEnsureSessionScope()");
  hold.resolve({data:'2026-01-02T00:00:00Z'});await job;
  assert.equal(b.run('pqSyncStatus(qz)'),'');
  assert.equal(b.run('pqCanReview(qz)'),false);
});
test('legacy draft survives a newer local timestamp, never replayed into another project',async()=>{
  // The original member explicitly adopts the unscoped draft for project one.
  const a=app();a.ctx.confirm=()=>true;a.ctx.getSbConfig=()=>({url:'https://one.invalid'});
  a.row.updated_at='2026-02-01T00:00:00Z';a.row.payload.drafts.q.reason='legacy';
  a.storage.set('cbl-personal-quiz-v1:u:quiz:koi',JSON.stringify(a.row));
  await a.run('pqFetch(qz)');
  assert.equal(a.run('pqOwnAny(qz).payload.drafts.q.reason'),'legacy');
  assert.match(a.run('pqSyncStatus(qz)'),/chưa ghi đè/);
  a.ctx.getSbConfig=()=>({url:'https://two.invalid'});
  await a.run('pqFetch(qz)');
  assert.equal(a.run('pqOwnAny(qz).payload.drafts.q.reason'),'first');
  assert.equal(a.writes.length,0);
});
test('reply lost after commit, refresh reconciles the exact acknowledged operation without appending twice',async()=>{
  const a=app();await a.run('pqFetch(qz)');
  a.cloud.send=async()=>({error:Error('timeout')});
  await a.run("pqIcon='koi';pqHandle('pqSubmit')");
  const b=app(a.storage);
  b.cloud.rows[0].payload=JSON.parse([...a.storage.values()][0]).payload;
  b.cloud.rows[0].payload._syncId=a.writes[0].p_patch.meta._syncId;
  b.cloud.rows[0].updated_at='2026-02-01T00:00:00Z';
  await b.run('pqFetch(qz)');
  assert.equal(b.writes.length,0);
  assert.equal(b.timers.size,0);
  assert.equal(b.run('pqCanReview(qz)'),true);
  assert.equal(b.run('pqOwnAny(qz).payload.histories.q.length'),1);
});
test('only absent RPC permits legacy CAS; zero affected rows never reports success',async()=>{
  const a=app();await a.run('pqFetch(qz)');
  const filters={};
  a.cloud.send=async()=>({error:{code:'PGRST202'}});
  a.sb.from=()=>({update:()=>({eq(k,v){filters[k]=v;return this;},select:()=>({data:[]})})});
  assert.equal(await a.run('pqTouch(pqOwnAny(qz),true)'),false);
  assert.deepEqual(filters,{quiz_id:'quiz',icon_id:'koi',user_id:'u',updated_at:a.row.updated_at});
  assert.match(a.run('pqSyncStatus(qz)'),/chưa ghi đè/);
});
test('lost ACK recovery keeps confirmed baseline independent of later edits and submission',async()=>{
  const a=app();await a.run('pqFetch(qz)');
  a.cloud.send=async()=>({error:Error('timeout')});
  await a.run('pqTouch(pqOwnAny(qz),true)');
  a.cloud.rows[0].payload._syncId=a.writes[0].p_patch.meta._syncId;
  await a.run('pqFetch(qz)');
  await a.run("pqOwnAny(qz).payload.drafts.q.reason='revised';pqHandle('pqSubmit')");
  assert.equal(a.run('pqCanReview(qz)'),false);
  assert.equal(a.writes[1].p_patch.drafts.q.reason,'revised');
  assert.deepEqual(Array.from(a.writes[1].p_patch.meta.submittedIds),['q']);
});
test('a late missing RPC response must not trigger a legacy update in another project',async()=>{
  const a=app();await a.run('pqFetch(qz)');
  const hold=Promise.withResolvers();a.cloud.send=()=>hold.promise;
  let updates=0;a.sb.from=()=>{updates++;throw Error('unexpected fallback');};
  const job=a.run('pqTouch(pqOwnAny(qz),true)');await new Promise(setImmediate);
  a.ctx.getSbConfig=()=>({url:'other'});a.run('pqEnsureSessionScope()');
  hold.resolve({error:{code:'PGRST202'}});await job;
  assert.equal(updates,0);
});
test('a stale tab cannot replace a pending edit with a fetch or a conflicting ACK',async()=>{
  const a=app(),b=app(a.storage);
  await a.run('pqFetch(qz)');await b.run('pqFetch(qz)');
  a.run("pqOwnAny(qz).payload.drafts.q.reason='private A';pqTouch(pqOwnAny(qz))");
  await b.run('pqFetch(qz)');
  await b.run("pqOwnAny(qz).payload.drafts.q.reason='other B';pqTouch(pqOwnAny(qz),true)");
  const reopened=app(a.storage);reopened.cloud.rows[0].updated_at='2026-01-02T00:00:00Z';
  await reopened.run('pqFetch(qz)');
  assert.equal(reopened.run('pqOwnAny(qz).payload.drafts.q.reason'),'private A');
  assert.match(reopened.run('pqSyncStatus(qz)'),/chưa ghi đè/);
});
test('unknown project requires adoption, even older divergent drafts survive quota exhaustion',async()=>{
  const a=app();a.ctx.getSbConfig=()=>({url:'other'});a.ctx.confirm=()=>false;
  const key='cbl-personal-quiz-v1:u:quiz:koi';
  a.row.payload.drafts.q.reason='legacy';a.storage.set(key,JSON.stringify(a.row));
  a.cloud.rows=[];await a.run('pqFetch(qz)');await a.run('pqFlushAll()');
  assert.equal(a.writes.length,0);assert.equal(a.storage.has(key+':project'),false);
  const b=app(a.storage);b.ctx.getSbConfig=a.ctx.getSbConfig;b.ctx.confirm=()=>true;
  b.ctx.localStorage.setItem=()=>{throw Error('quota');};
  b.cloud.rows[0].updated_at='2026-01-03T00:00:00Z';
  await b.run('pqFetch(qz)');
  assert.equal(b.run('pqOwnAny(qz).payload.drafts.q.reason'),'legacy');
  assert.match(b.run('pqSyncStatus(qz)'),/chưa ghi đè/);
});
test('offline confirmed icon restores draft, fetches base before sending edits',async()=>{
  const a=app();await a.run('pqFetch(qz)');await a.run('pqTouch(pqOwnAny(qz),true)');
  const b=app(a.storage);b.ctx.dlg={close(){}};b.ctx.quizState.mode='personalHub';
  const from=b.sb.from;b.sb.from=()=>{throw Error('offline');};
  await b.run("pqHandle('pqConfirm','koi')");
  assert.equal(b.ctx.quizState.mode,'personal');
  b.run("pqOwnAny(qz).payload.drafts.q.reason='offline';pqTouch(pqOwnAny(qz))");
  await b.run('pqFlushAll()');assert.equal(b.writes.length,0);
  b.sb.from=from;b.cloud.rows[0].updated_at='2026-01-02T00:00:00Z';
  await b.run('pqFlushAll()');await b.run('pqFlushAll()');
  assert.equal(b.writes[0].p_base,b.cloud.rows[0].updated_at);
  assert.equal(b.writes[0].p_patch.drafts.q.reason,'offline');
});
test('scoped pending data takes priority over an unrelated unscoped legacy draft',async()=>{
  const a=app();a.ctx.getSbConfig=()=>({url:'first'});await a.run('pqFetch(qz)');
  a.run("pqTouch(pqOwnAny(qz))");
  const b=app(a.storage);b.ctx.getSbConfig=a.ctx.getSbConfig;
  b.storage.set('cbl-personal-quiz-v1:u:quiz:koi',JSON.stringify(a.row));
  let asked=0;b.ctx.confirm=()=>{asked++;return false;};
  await b.run('pqFetch(qz)');assert.equal(asked,0);
});
test('answer editor hides routine saves without hiding errors or changing the progress page',async()=>{
  const a=app(),el={dataset:{quiet:'1'},textContent:'',hidden:true};
  a.ctx.esc=s=>s;
  a.ctx.document.getElementById=id=>id==='pqSync'?el:null;
  await a.run('pqFetch(qz)');
  assert.match(a.run('pqSyncHtml(qz,true)'),/ hidden/);
  assert.match(a.run('pqSyncHtml(qz)'),/Đã đồng bộ/);
  const hold=Promise.withResolvers();
  a.cloud.send=()=>hold.promise;
  const saving=a.run('pqTouch(pqOwnAny(qz),true)');
  assert.equal(el.hidden,true);
  assert.equal(el.textContent,'');
  assert.match(a.run('pqSyncHtml(qz,true)'),/ hidden/);
  hold.resolve({error:new Error('timeout')});
  await saving;
  assert.equal(el.hidden,false);
  assert.match(el.textContent,/timeout/);
  a.cloud.send=async()=>({data:'2026-01-02T00:00:00Z'});
  await a.tick(3000);
  assert.equal(el.hidden,true);
  assert.equal(el.textContent,'');
  assert.equal(a.writes.length,2);
});
test('legacy question supports multi-select without losing history or notes',async()=>{
  const storage=new Map(),a=app(storage);
  a.ctx.qz.questions[0].options.D='delta';
  await a.run("pqFetch(qz)");
  a.run("pqIcon='koi'");
  await a.run("pqHandle('pqMulti','')");
  await a.run("pqHandle('pqOption','D')");
  const d=a.run('pqOwn(qz).payload.drafts.q');
  assert.equal(d.selected,'A/D');
  assert.equal(d.reason,'first');
  assert.equal(a.run('pqOwn(qz).payload.histories.q[0].selected'),'A');
  a.run('pqLeave(qz,pqOwn(qz))');
  const b=app(storage);
  assert.equal((await b.run("pqRestore(qz.id,'koi')")).payload.drafts.q.selected,'A/D');
});
test('notes before the first choice survive selection, revision, navigation and reload',async()=>{
  const storage=new Map(),a=app(storage);
  a.cloud.rows[0].payload.drafts={};
  a.ctx.qz.questions[0].options.D='delta';
  await a.run("pqFetch(qz)");
  const note='Có nhịp giảm bất định hơn 60 giây';
  a.ctx.document.getElementById=id=>id==='pqReason'?{value:note}:null;
  a.run("pqIcon='koi';pqReasonInput()");
  await a.run("pqHandle('pqOption','D')");
  assert.equal(a.run("pqOwn(qz).payload.drafts.q.reason"),note);
  await a.run("pqHandle('pqConfidence','sure')");
  await a.run("pqHandle('pqOption','A')");
  assert.equal(a.run("pqOwn(qz).payload.drafts.q.reason"),note);
  assert.equal(a.run("pqOwn(qz).payload.histories.q[0].reason"),note);
  assert.equal(a.run("pqOwn(qz).payload.histories.q[0].selected"),'D');
  assert.equal(a.run("pqOwn(qz).payload.drafts.q.confidence"),'');
  a.run('pqLeave(qz,pqOwn(qz))');
  const b=app(storage);
  assert.equal((await b.run("pqRestore(qz.id,'koi')")).payload.drafts.q.reason,note);
});
test('phone follows confirmed desktop changes, defers while typing and never overwrites a pending draft',async()=>{
  const pc=app(),phone=app();
  await pc.run('pqFetch(qz)');await phone.run('pqFetch(qz)');
  pc.run("pqIcon='koi'");phone.run("pqIcon='koi'");
  let renders=0,reads=0;
  phone.ctx.render=()=>renders++;
  phone.sb.from=()=>({select:cols=>({eq:()=>{
    reads++;
    const reply=()=>({data:[structuredClone(phone.cloud.rows[0])]});
    return {in:reply,then:f=>f(reply())};
  }})});
  await pc.run("pqOwn(qz).payload.drafts.q.reason='desktop';pqTouch(pqOwn(qz),true)");
  phone.cloud.rows[0]=structuredClone(pc.run("pqServer(pqOwn(qz))"));
  phone.ctx.document.activeElement={id:'pqReason'};
  await phone.run('pqFollow()');assert.equal(reads,0);
  phone.ctx.document.activeElement=null;
  await phone.events.focus();
  assert.equal(phone.run('pqOwn(qz).payload.drafts.q.reason'),'desktop');
  assert.equal(renders,1);
  await phone.run('pqFollow()');assert.equal(renders,1);
  phone.run("pqOwn(qz).payload.drafts.q.reason='phone';pqTouch(pqOwn(qz))");
  const before=reads;await phone.run('pqFollow()');assert.equal(reads,before);
  assert.equal(phone.run('pqOwn(qz).payload.drafts.q.reason'),'phone');
});
test('first confirmation on a second device caches the server draft offline',async()=>{
  const a=app();a.ctx.dlg={close(){}};a.ctx.quizState.mode='personalHub';
  await a.run("pqHandle('pqConfirm','koi')");
  const b=app(a.storage);
  assert.equal((await b.run("pqRestore(qz.id,'koi')")).payload.drafts.q.reason,'first');
});
test('Vietnamese typing journals only text, recovers before idle and checkpoints once',async()=>{
  const a=app(),q=a.ctx.qz.questions[0];
  q.stemImages=['x'.repeat(1500000)];
  const payload=a.cloud.rows[0].payload;
  payload.drafts.q.question=a.ctx.pqSnapshot(q);
  payload.histories.q=[{...payload.drafts.q}];
  await a.run("pqFetch(qz)");a.run("pqIcon='koi'");
  a.run('pqWriteLocal(pqOwn(qz))');
  const el={value:''};
  a.ctx.document.getElementById=id=>id==='pqReason'?el:null;
  let bytes=0,full=0;
  const set=a.ctx.localStorage.setItem;
  a.ctx.localStorage.setItem=(k,v)=>{if(!k.includes(':note:'))full++;bytes+=Buffer.byteLength(v);set(k,v)};
  for(let i=0;i<30;i++){
    el.value+='x';
    a.ctx.pqReasonInput({target:el,isComposing:true});
  }
  console.log('30 inputs, journal bytes',bytes,'full checkpoints',full);
  assert.ok(bytes<10000);assert.equal(full,0);
  el.value='Nhịp giảm bất định';
  a.ctx.pqReasonInput({target:el,type:'compositionend'});
  const b=app(a.storage);
  assert.equal((await b.run("pqRestore('quiz','koi')")).payload.drafts.q.reason,el.value);
  assert.equal(a.writes.length,0);
  await a.tick(650);
  assert.equal(full,1);
  assert.equal([...a.storage.keys()].some(k=>k.includes(':note:')),false);
  await a.tick(1500);
  assert.equal(a.writes.length,1);
  assert.equal(a.writes[0].p_patch.drafts.q.reason,el.value);
  assert.ok(JSON.stringify(a.writes[0]).length<1000);
});
test('pagehide flushes a composing draft and readonly fields cannot change it',async()=>{
  const a=app();await a.run('pqFetch(qz)');a.run("pqIcon='koi'");
  const el={value:'Tử cung'};
  a.ctx.document.getElementById=id=>id==='pqReason'?el:null;
  a.ctx.pqReasonInput({target:el,isComposing:true});
  el.readOnly=true;el.value='other';a.ctx.pqReasonInput();
  await a.events.pagehide();
  assert.equal(a.writes[0].p_patch.drafts.q.reason,'Tử cung');
  assert.equal(a.timers.size,0);
});
test('repeated interrupted edits recover, switching projects cannot move a pending note',async()=>{
  const storage=new Map();
  for(const text of ['Một','Hai','Ba']){
    const a=app(storage);a.ctx.getSbConfig=()=>({url:'A'});
    await a.run('pqFetch(qz)');a.run("pqIcon='koi'");
    if(text==='Một')a.run('pqWriteLocal(pqOwn(qz))');
    const el={value:text};
    a.ctx.document.getElementById=id=>id==='pqReason'?el:null;
    a.ctx.pqReasonInput();
    if(text==='Ba'){
      a.ctx.getSbConfig=()=>({url:'B'});
      a.run('pqEnsureSessionScope()');
      assert.equal([...storage.keys()].some(k=>k.includes(':B:')),false);
    }
    const b=app(storage);b.ctx.getSbConfig=()=>({url:'A'});
    assert.equal((await b.run("pqRestore('quiz','koi')")).payload.drafts.q.reason,text);
  }
});
test('remote reorder while focused cannot move the explanation to another question',async()=>{
  const a=app();await a.run('pqFetch(qz)');
  a.run("pqIcon='koi';pqRenderedQuestion=qz.questions[0];qz.questions.unshift({id:'other'})");
  const el={value:'new'};
  a.ctx.document.getElementById=id=>id==='pqReason'?el:null;
  a.ctx.pqReasonInput();
  assert.equal(el.readOnly,true);
  assert.equal(a.run('pqOwn(qz).payload.drafts.other.reason'),'');
  assert.equal(a.writes.length,0);
});
test('an ACK for text recovered by another tab cannot retire newer typing',async()=>{
  const a=app();await a.run('pqFetch(qz)');
  a.run("pqIcon='koi';pqWriteLocal(pqOwn(qz))");
  const el={value:'first edit'};
  a.ctx.document.getElementById=id=>id==='pqReason'?el:null;
  a.ctx.pqReasonInput();
  const b=app(a.storage);
  const old=await b.run("pqRestore('quiz','koi')");
  el.value='second edit';a.ctx.pqReasonInput();
  a.cloud.rows[0].payload=old.payload;
  a.cloud.rows[0].payload._syncId=old._pending.id;
  a.cloud.rows[0].updated_at='2026-01-03T00:00:00Z';
  await a.run('pqFetch(qz)');
  assert.equal(a.run('pqOwn(qz).payload.drafts.q.reason'),'second edit');
  assert.ok(a.run('pqOwn(qz)._pending'));
  assert.equal(a.run("pqConflicts.has(pqKey('quiz','koi'))"),true);
});
test('answer alone submits without invented confidence, remains private until acknowledged',async()=>{
 const a=app();
 a.cloud.rows[0].payload.drafts.q={selected:'A'};
 a.ctx.esc=String;a.ctx.btn=()=>"";
 a.ctx.modal=()=>assert.fail('optional fields blocked submission');
 await a.run("pqFetch(qz)");
 a.cloud.send=async()=>({error:Error('offline')});
 await a.run("pqIcon='koi';pqHandle('pqSubmit')");
 assert.equal(a.writes.length,1);
 const patch=a.writes[0].p_patch;
 assert.deepEqual([...patch.meta.submittedIds],['q']);
 assert.equal(patch.histories.q[0].selected,'A');
 assert.ok(!patch.histories.q[0].confidence&&!patch.histories.q[0].reason);
 assert.equal(a.run('pqCanReview(qz)'),false);
 const b=app(a.storage);
 b.cloud.rows[0].payload=JSON.parse([...a.storage.values()][0]).payload;
 b.cloud.rows[0].payload._syncId=patch.meta._syncId;
 b.cloud.rows[0].updated_at='2026-02-02T00:00:00Z';
 await b.run('pqFetch(qz)');
 assert.equal(b.run('pqCanReview(qz)'),true);
 assert.equal(b.run('pqGroupReady(qz)'),false);
 assert.equal(b.run('pqOwnAny(qz).payload.histories.q.length'),1);
});
test('unexplained changes preserve the original answer across devices and block changed options',async()=>{
 const a=app();
 a.ctx.qz.questions[0].options.B='beta';
 a.cloud.rows[0].payload.drafts.q={selected:'A',marks:[{text:'alpha'}]};
 await a.run("pqFetch(qz)");
 await a.run("pqIcon='koi';pqHandle('pqOption','B')");
 a.run('pqLeave(qz,pqOwn(qz))');
 const b=app(a.storage);
 const saved=await b.run("pqRestore(qz.id,'koi')");
 assert.deepEqual(Array.from(saved.payload.histories.q,x=>x.selected),['A','B']);
 assert.equal(saved.payload.drafts.q.marks[0].text,'alpha');
 a.ctx.qz.questions[0].options.B='different';
 let blocked=false;
 Object.assign(a.ctx,{esc:String,btn:()=>'',modal:()=>{blocked=true;}});
 await a.run("pqHandle('pqSubmit')");
 assert.equal(blocked,true);
 assert.equal(a.writes.length,0);
 assert.equal(a.run('pqCanReview(qz)'),false);
});
test('repeated choices keep every image revision without duplicating local snapshots',async()=>{
 const a=app(),q=a.ctx.qz.questions[0];
 q.stemImages=['data:image/png;base64,'+'A'.repeat(262144)];
 q.options.D='delta';a.cloud.rows[0].payload.drafts={};
 await a.run('pqFetch(qz)');a.run("pqIcon='koi'");
 for(let i=0;i<21;i++)await a.run("pqHandle('pqOption','"+(i%2?'D':'A')+"')");
 assert.ok([...a.storage.values()].reduce((n,s)=>n+Buffer.byteLength(s),0)<300000);
 const b=app(a.storage),saved=await b.run("pqRestore(qz.id,'koi')");
 assert.deepEqual(JSON.parse(JSON.stringify(saved.payload)),JSON.parse(JSON.stringify(a.run('pqOwn(qz).payload'))));
 assert.equal(saved.payload.histories.q.length,20);
 assert.notEqual(saved.payload.histories.q[0].question,saved.payload.drafts.q.question);
});

// Count actual REST/RPC calls from the real polling callback against unchanged fixtures.
function pollFixture(){
  const a=app();a.ctx.quizState.mode='personalHub';const calls=[];let failure=false;
  a.sb.from=()=>({select:cols=>({eq:async()=>{const data=a.cloud.rows.map(({payload,...row})=>cols==='*'?{...row,payload}:row);calls.push(['attempts',cols,Buffer.byteLength(JSON.stringify(data))]);return failure?{error:Error('timeout')}:{data:structuredClone(data)};}})});
  a.sb.rpc=(name)=>{assert.equal(name,'quiz_personal_progress');const data=[];calls.push(['progress','rpc',Buffer.byteLength(JSON.stringify(data))]);return {data};};
  return {a,calls,fail:value=>failure=value};
}
test('unchanged visible hub uses at most four API requests per 120 seconds, no writes',async()=>{
  const {a,calls}=pollFixture();await a.run('pqFetch(qz)');calls.length=0;
  for(let i=0;i<10;i++){a.advance(12000);await a.intervals.get(12000)();}
  console.log('120s idle hub requests / synthetic response bytes:',calls.length,calls.reduce((s,x)=>s+x[2],0));
  assert.ok(calls.length<=4,`expected <=4, received ${calls.length}`);assert.ok(calls.length>=2);assert.equal(a.writes.length,0);assert.ok(calls.every(x=>x[1]!=='*'));
});
test('automatic timeout reads back off but manual refresh bypasses cooldown',async()=>{
  const {a,calls,fail}=pollFixture();await a.run('pqFetch(qz)');calls.length=0;fail(true);
  for(let i=0;i<10;i++){a.advance(12000);await a.intervals.get(12000)();}
  assert.equal(calls.length,4);fail(false);await a.run('pqFetch(qz)');assert.equal(calls.length,6);assert.equal(a.run('pqOwnAny(qz).payload.drafts.q.reason'),'first');
});
test('focus bursts coalesce, hidden/offline tabs stay quiet and account switch does not inherit cooldown',async()=>{
  const {a,calls}=pollFixture();await a.run('pqFetch(qz)');calls.length=0;
  await a.intervals.get(12000)();assert.equal(calls.length,2);
  await Promise.all(Array.from({length:20},()=>a.events.focus()));assert.equal(calls.length,2);
  a.advance(12000);await a.events.focus();assert.equal(calls.length,4);
  a.ctx.document.hidden=true;a.advance(120000);await a.intervals.get(12000)();await a.events.focus();assert.equal(calls.length,4);
  a.ctx.document.hidden=false;a.ctx.navigator.onLine=false;await a.intervals.get(12000)();await a.events.focus();assert.equal(calls.length,4);
  a.ctx.navigator.onLine=true;await a.events.focus();assert.equal(calls.length,6);
  a.ctx.currentUser={id:'v'};a.cloud.rows=[{...structuredClone(a.row),user_id:'v',payload:{drafts:{q:{reason:'different account'}},histories:{},submittedIds:[]}}];
  await a.intervals.get(12000)();assert.equal(calls.length,8);assert.equal(a.run('pqOwnAny(qz).payload.drafts.q.reason'),'different account');
});

function scenario(mode='personalHub'){
 const a=app();a.ctx.quizState.mode=mode;a.ctx.quizPendingLocal=()=>false;let fail=false,hold=null;
 const calls=[];let progress=[{icon_id:'seiryu',completed_count:1,total_count:1},{icon_id:'doraemon',completed_count:0,total_count:1}];
 a.cloud.rows[0].payload.submittedIds=['q'];
 a.sb.from=()=>({select:cols=>({eq:()=>{ const answer=ids=>{const rows=a.cloud.rows.filter(r=>!ids||ids.includes(r.icon_id)).map(({payload,...row})=>cols==='*'?{...row,payload}:row);calls.push(cols);return fail?{error:Error('timeout')}:{data:structuredClone(rows)};};return {in:(_,ids)=>Promise.resolve(answer(ids)),then:async resolve=>{if(hold){const h=hold;hold=null;await h;}return resolve(answer());}};}})});
 a.sb.rpc=()=>({data:structuredClone(progress)});
 return {a,calls,fail:v=>fail=v,finishPeer:()=>{progress[1].completed_count=1;},hold:p=>hold=p};
}
test('F01 recovered explicit refresh restores normal polling and group readiness within 60 seconds',async()=>{
 const {a,calls,fail,finishPeer}=scenario();await a.run('pqFetch(qz)');
 fail(true);await a.intervals.get(12000)();a.advance(60000);await a.intervals.get(12000)();a.advance(120000);await a.intervals.get(12000)();
 fail(false);await a.run("pqHandle('pqRefresh')");assert.equal(a.run('pqError'),'');assert.equal(a.run('pqGroupReady(qz)'),false);
 finishPeer();let before=calls.length;a.advance(60000);await a.intervals.get(12000)();
 console.log('F01 post-recovery requests:',calls.length-before,'group ready:',a.run('pqGroupReady(qz)'));
 assert.equal(a.run('pqGroupReady(qz)'),true,'peer completed after successful manual recovery; status must not remain stale beyond idle interval');
});

test('F02 no network error: an interrupted poll while typing does not impose error cooldown',async()=>{
 const {a,calls,hold}=scenario('personal');await a.run('pqFetch(qz)');a.run("pqIcon='koi'");
 a.cloud.rows[0].updated_at='2026-01-03T00:00:00Z';a.cloud.rows[0].payload.drafts.q.reason='remote edit';
 let release;hold(new Promise(ok=>release=ok));const poll=a.intervals.get(6000)();await Promise.resolve();a.ctx.document.activeElement={id:'pqReason'};release();await poll;
 assert.equal(a.run('pqOwnAny(qz).payload.drafts.q.reason'),'first');assert.equal(a.run('pqError'),'');
 a.ctx.document.activeElement=null;a.advance(12000);const before=calls.length;await a.events.focus();
 console.log('F02 after editing focus requests:',calls.length-before,'visible reason:',a.run('pqOwnAny(qz).payload.drafts.q.reason'));
 assert.equal(a.run('pqOwnAny(qz).payload.drafts.q.reason'),'remote edit','focus after safe deferral must reconcile without failure cooldown');
});

test('F03 both real interval callbacks preserve the personal read budget and skip group RPCs',async()=>{
 const {a,calls}=pollFixture();a.ctx.quizState.mode='personal';await a.run('pqFetch(qz)');a.run("pqIcon='koi'");calls.length=0;
 for(let i=1;i<=20;i++){a.advance(6000);await a.intervals.get(6000)();if(i%2===0)await a.intervals.get(12000)();}
 assert.equal(calls.length,2);assert.ok(calls.every(x=>x[0]==='attempts'&&x[1]!=='*'));assert.equal(a.writes.length,0);
});
test('F03 visibilitychange and editor focusout trigger safe personal reconciliation',async()=>{
 const {a,calls}=scenario('personal');await a.run('pqFetch(qz)');a.run("pqIcon='koi'");
 await a.intervals.get(6000)();const before=calls.length;
 a.ctx.document.hidden=true;a.advance(12000);await a.emitDocument('visibilitychange');assert.equal(calls.length,before);
 a.cloud.rows[0].updated_at='2026-01-03T00:00:00Z';a.cloud.rows[0].payload.drafts.q.reason='visible edit';
 a.ctx.document.hidden=false;await a.emitDocument('visibilitychange');assert.equal(a.run('pqOwnAny(qz).payload.drafts.q.reason'),'visible edit');
 a.advance(12000);a.cloud.rows[0].updated_at='2026-01-04T00:00:00Z';a.cloud.rows[0].payload.drafts.q.reason='blur edit';
 await a.emitDocument('focusout',{target:{id:'pqReason'}});await a.tick(250);
 assert.equal(a.run('pqOwnAny(qz).payload.drafts.q.reason'),'blur edit');assert.equal(a.writes.length,0);
});
test('F01 reconnect after timeout restores automatic group synchronization',async()=>{
 const {a,fail,finishPeer}=scenario();await a.run('pqFetch(qz)');
 fail(true);await a.intervals.get(12000)();a.advance(60000);await a.intervals.get(12000)();a.advance(120000);await a.intervals.get(12000)();
 fail(false);a.events.online();await new Promise(setImmediate);assert.equal(a.run('pqError'),'');
 finishPeer();a.advance(60000);await a.intervals.get(12000)();assert.equal(a.run('pqGroupReady(qz)'),true);
});

// Models a timed-out reply after a committed patch; the next CAS receives 40001.
// Read only the operation id and revision for this exact owner/quiz/member.
function lostAckFixture(a){
 const probes=[], original=a.sb.from;
 a.sb.from=table=>({select:cols=>{
   if(cols!=='updated_at,sync_id:payload->>_syncId')return original(table).select(cols);
   const filters={};
   return {eq(k,v){filters[k]=v;return this;},then(resolve){
     const data=a.cloud.rows.filter(r=>Object.entries(filters).every(([k,v])=>r[k]===v)).map(r=>({updated_at:r.updated_at,sync_id:r.payload._syncId}));
     probes.push({cols,filters,bytes:Buffer.byteLength(JSON.stringify(data))});
     return resolve({data});
   }};
 }});
 return probes;
}
test('timeout then serialization conflict recovers the exact committed operation without user refresh',async()=>{
 const a=app();a.cloud.rows[0].payload.importImages={fixture:'x'.repeat(100000)};await a.run('pqFetch(qz)');const probes=lostAckFixture(a);
 a.cloud.send=async args=>{
   if(a.writes.length===1){
     a.cloud.rows[0].updated_at='2026-01-02T00:00:00Z';
     a.cloud.rows[0].payload._syncId=args.p_patch.meta._syncId;
     a.cloud.rows[0].payload.drafts.q.reason='saved once';
     return {error:Error('timeout')};
   }
   return {error:{code:'40001'}};
 };
 a.run("pqOwnAny(qz).payload.drafts.q.reason='saved once';pqTouch(pqOwnAny(qz))");
 await a.tick(1500);await a.tick(3000);
 assert.equal(a.run('!!pqOwnAny(qz)._pending'),false);
 assert.equal(a.run('pqOwnAny(qz).payload.drafts.q.reason'),'saved once');
 assert.equal(a.run('pqOwnAny(qz).updated_at'),'2026-01-02T00:00:00Z');
 assert.equal(a.writes.length,2);
 assert.equal(probes.length,1);
 assert.deepEqual(probes[0].filters,{quiz_id:'quiz',icon_id:'koi',user_id:'u'});
 assert.equal(a.timers.size,0);
 const fullBytes=Buffer.byteLength(JSON.stringify(a.cloud.rows));
 console.log('lost ACK recovery full row versus projected response bytes:',fullBytes,probes[0].bytes);
 assert.ok(probes[0].bytes<200&&fullBytes>100000);
});
test('timeout then unrelated serialization conflict preserves the pending local draft',async()=>{
 const a=app();await a.run('pqFetch(qz)');const probes=lostAckFixture(a);
 a.cloud.send=async()=>{
   if(a.writes.length===1){
     a.cloud.rows[0].updated_at='2026-01-02T00:00:00Z';
     a.cloud.rows[0].payload._syncId='other-device';
     a.cloud.rows[0].payload.drafts.q.reason='other device';
     return {error:Error('timeout')};
   }
   return {error:{code:'40001'}};
 };
 a.run("pqOwnAny(qz).payload.drafts.q.reason='keep mine';pqTouch(pqOwnAny(qz))");
 await a.tick(1500);await a.tick(3000);
 assert.equal(a.run('!!pqOwnAny(qz)._pending'),true);
 assert.equal(a.run('pqOwnAny(qz).payload.drafts.q.reason'),'keep mine');
 assert.equal(a.cloud.rows[0].payload.drafts.q.reason,'other device');
 assert.match(a.run('pqSyncStatus(qz)'),/chưa ghi đè/);
 assert.equal(probes.length,1);assert.equal(a.writes.length,2);
});
test('a late lost-ACK probe cannot confirm an attempt in a different account',async()=>{
 const a=app();await a.run('pqFetch(qz)');
 a.cloud.send=async()=>a.writes.length===1?{error:Error('timeout')}:{error:{code:'40001'}};
 const hold=Promise.withResolvers(),entered=Promise.withResolvers(),original=a.sb.from;
 a.sb.from=table=>({select:cols=>{
   if(cols!=='updated_at,sync_id:payload->>_syncId')return original(table).select(cols);
   return {eq(){return this;},then(resolve){entered.resolve();return hold.promise.then(resolve);}};
 }});
 a.run("pqOwnAny(qz).payload.drafts.q.reason='local';pqTouch(pqOwnAny(qz))");
 await a.tick(1500);const retry=a.tick(3000);await entered.promise;
 const sync_id=a.writes[0].p_patch.meta._syncId;
 a.run("currentUser={id:'new'};pqEnsureSessionScope()");
 hold.resolve({data:[{updated_at:'2026-01-02T00:00:00Z',sync_id}]});await retry;
 assert.equal(a.run('pqOwnAny(qz)'),undefined);
 assert.equal(a.writes.length,2);
});
test('unavailable lost-ACK probe remains a conflict and never retries a stale write',async()=>{
 const a=app();await a.run('pqFetch(qz)');
 a.cloud.send=async()=>a.writes.length===1?{error:Error('timeout')}:{error:{code:'40001'}};
 const original=a.sb.from;a.sb.from=table=>({select:cols=>{
   if(cols!=='updated_at,sync_id:payload->>_syncId')return original(table).select(cols);
   return {eq(){return this;},then(resolve){return resolve({error:Error('timeout')});}};
 }});
 a.run("pqOwnAny(qz).payload.drafts.q.reason='local';pqTouch(pqOwnAny(qz))");
 await a.tick(1500);await a.tick(3000);
 assert.equal(a.run('!!pqOwnAny(qz)._pending'),true);
 assert.match(a.run('pqSyncStatus(qz)'),/chưa ghi đè/);
 assert.equal(a.writes.length,2);assert.equal(a.timers.size,0);
});

test('new local edit after commit-with-lost-ACK must recover previous operation baseline',async()=>{
 const a=app();await a.run('pqFetch(qz)');const probes=lostAckFixture(a);
 a.cloud.send=async args=>{
  if(a.writes.length===1){
   a.cloud.rows[0].updated_at='2026-01-02T00:00:00Z';
   a.cloud.rows[0].payload._syncId=args.p_patch.meta._syncId;
   a.cloud.rows[0].payload.drafts.q.reason='saved first';
   return {error:Error('timeout')};
  }
  if(args.p_base!==a.cloud.rows[0].updated_at)return {error:{code:'40001'}};
  a.cloud.rows[0].updated_at='2026-01-03T00:00:00Z';
  a.cloud.rows[0].payload._syncId=args.p_patch.meta._syncId;
  a.cloud.rows[0].payload.drafts.q.reason=args.p_patch.drafts.q.reason;
  return {data:'2026-01-03T00:00:00Z'};
 };
 a.run("pqOwnAny(qz).payload.drafts.q.reason='saved first';pqTouch(pqOwnAny(qz))");
 await a.tick(1500);
 a.run("pqOwnAny(qz).payload.drafts.q.reason='newer local';pqTouch(pqOwnAny(qz))");
 await a.tick(1500);
 assert.equal(a.cloud.rows[0].payload.drafts.q.reason,'newer local');
 assert.equal(a.run('!!pqOwnAny(qz)._pending'),false);
});

test('manual refresh after lost ACK and newer edit preserves newest draft and resumes CAS',async()=>{
 const a=app();await a.run('pqFetch(qz)');
 a.cloud.send=async args=>{
  if(a.writes.length===1){
   a.cloud.rows[0].updated_at='2026-01-02T00:00:00Z';
   a.cloud.rows[0].payload._syncId=args.p_patch.meta._syncId;
   a.cloud.rows[0].payload.drafts.q.reason='first saved';
   return {error:Error('timeout')};
  }
  if(args.p_base!==a.cloud.rows[0].updated_at)return {error:{code:'40001'}};
  a.cloud.rows[0].updated_at='2026-01-03T00:00:00Z';
  a.cloud.rows[0].payload._syncId=args.p_patch.meta._syncId;
  a.cloud.rows[0].payload.drafts.q.reason=args.p_patch.drafts.q.reason;
  return {data:a.cloud.rows[0].updated_at};
 };
 a.run("pqOwnAny(qz).payload.drafts.q.reason='first saved';pqTouch(pqOwnAny(qz))");await a.tick(1500);
 a.run("pqOwnAny(qz).payload.drafts.q.reason='edited again';pqTouch(pqOwnAny(qz))");
 await a.run('pqFetch(qz)');await a.run('pqFlushAll()');
 assert.equal(a.cloud.rows[0].payload.drafts.q.reason,'edited again');
 assert.equal(a.run('!!pqOwnAny(qz)._pending'),false);
 assert.equal(a.writes.length,2);
});

test('slow ACK probe ends within five seconds and keeps the local draft',async()=>{
 const a=app();await a.run('pqFetch(qz)');
 const entered=Promise.withResolvers(),original=a.sb.from;
 a.ctx.AbortController=AbortController;
 // Exercise the shipped timeout implementation, not a fake immediate rejection.
 const source=fs.readFileSync('quiz-module.js','utf8').split('async function quizCloudRequest(')[1].split('// Wire-only')[0].trim();
 const request=a.run('(async function quizCloudRequest('+source+')');
 a.ctx.quizCloudRequest=(query,ms)=>query?.ackProbe?request(query,ms):query;
 let aborted=false;
 a.sb.from=table=>({select:cols=>{
   if(cols!=='updated_at,sync_id:payload->>_syncId')return original(table).select(cols);
   return {ackProbe:true,eq(){return this;},abortSignal(signal){
    entered.resolve();
    return new Promise((resolve,reject)=>signal.addEventListener('abort',()=>{aborted=true;reject(Error('aborted'));},{once:true}));
   }};
 }});
 a.cloud.send=async()=>a.writes.length===1?{error:Error('timeout')}:{error:{code:'40001'}};
 a.run("pqOwnAny(qz).payload.drafts.q.reason='keep draft';pqTouch(pqOwnAny(qz))");await a.tick(1500);
 const retry=a.tick(3000);await entered.promise;
 assert.deepEqual([...a.timers.values()],[5000]);
 assert.match(a.run('pqSyncStatus(qz)'),/xác minh/i);
 await a.tick(5000);await retry;
 assert.equal(aborted,true);
 assert.equal(a.run('pqOwnAny(qz).payload.drafts.q.reason'),'keep draft');
 assert.equal(a.run('!!pqOwnAny(qz)._pending'),true);
 assert.match(a.run('pqSyncStatus(qz)'),/chưa ghi đè/);
 assert.equal(a.writes.length,2);assert.equal(a.timers.size,0);
});

test('newer concurrent full read during old ACK probe remains conflict',async()=>{
 const a=app();await a.run('pqFetch(qz)');
 const hold=Promise.withResolvers(),entered=Promise.withResolvers(),original=a.sb.from;
 a.sb.from=table=>({select:cols=>{
  if(cols!=='updated_at,sync_id:payload->>_syncId')return original(table).select(cols);
  return {eq(){return this;},then(resolve){entered.resolve();return hold.promise.then(resolve);}};
 }});
 a.cloud.send=async args=>{
  if(a.writes.length===1){a.cloud.rows[0].payload._syncId=args.p_patch.meta._syncId;a.cloud.rows[0].updated_at='2026-01-02T00:00:00Z';return {error:Error('timeout')};}
  return {error:{code:'40001'}};
 };
 a.run("pqOwnAny(qz).payload.drafts.q.reason='first local';pqTouch(pqOwnAny(qz))");await a.tick(1500);
 const retry=a.tick(3000);await entered.promise;
 const sync_id=a.writes[0].p_patch.meta._syncId;
 a.cloud.rows[0].payload._syncId='other-device';a.cloud.rows[0].payload.drafts.q.reason='remote newer';a.cloud.rows[0].updated_at='2026-01-03T00:00:00Z';
 await a.run('pqFetch(qz)');
 hold.resolve({data:[{updated_at:'2026-01-02T00:00:00Z',sync_id}]});await retry;
 assert.equal(a.run('pqServer(pqOwnAny(qz)).payload.drafts.q.reason'),'remote newer');
 assert.match(a.run('pqSyncStatus(qz)'),/chưa ghi đè/);
});
test('new edit during probe survives and sends correct next CAS',async()=>{
 const a=app();await a.run('pqFetch(qz)');
 const hold=Promise.withResolvers(),entered=Promise.withResolvers(),original=a.sb.from;
 a.sb.from=table=>({select:cols=>{
  if(cols!=='updated_at,sync_id:payload->>_syncId')return original(table).select(cols);
  return {eq(){return this;},then(resolve){entered.resolve();return hold.promise.then(resolve);}};
 }});
 a.cloud.send=async args=>{
  if(a.writes.length===1){a.cloud.rows[0].payload._syncId=args.p_patch.meta._syncId;a.cloud.rows[0].updated_at='2026-01-02T00:00:00Z';return {error:Error('timeout')};}
  if(a.writes.length===2)return {error:{code:'40001'}};
  assert.equal(args.p_base,'2026-01-02T00:00:00Z');assert.equal(args.p_patch.drafts.q.reason,'latest');
  return {data:'2026-01-03T00:00:00Z'};
 };
 a.run("pqOwnAny(qz).payload.drafts.q.reason='first local';pqTouch(pqOwnAny(qz))");await a.tick(1500);
 const retry=a.tick(3000);await entered.promise;
 const sync_id=a.writes[0].p_patch.meta._syncId;
 a.run("pqOwnAny(qz).payload.drafts.q.reason='latest';pqTouch(pqOwnAny(qz))");
 hold.resolve({data:[{updated_at:'2026-01-02T00:00:00Z',sync_id}]});await retry;
 assert.equal(a.writes.length,3);assert.equal(a.run('pqOwnAny(qz).payload.drafts.q.reason'),'latest');
 assert.equal(a.run('!!pqOwnAny(qz)._pending'),false);
});

test('newer full read while RPC retry returns its old successful ACK is not overwritten',async()=>{
 const a=app();await a.run('pqFetch(qz)');
 const hold=Promise.withResolvers(),entered=Promise.withResolvers();
 a.cloud.send=async args=>{
  if(a.writes.length===1){a.cloud.rows[0].payload._syncId=args.p_patch.meta._syncId;a.cloud.rows[0].updated_at='2026-01-02T00:00:00Z';return {error:Error('timeout')};}
  entered.resolve();return hold.promise;
 };
 a.run("pqOwnAny(qz).payload.drafts.q.reason='local edit';pqTouch(pqOwnAny(qz))");await a.tick(1500);
 const retry=a.tick(3000);await entered.promise;
 a.cloud.rows[0].payload._syncId='other-device';a.cloud.rows[0].payload.drafts.q.reason='remote newer';a.cloud.rows[0].updated_at='2026-01-03T00:00:00Z';
 await a.run('pqFetch(qz)');
 hold.resolve({data:'2026-01-02T00:00:00Z'});await retry;
 assert.equal(a.run('pqServer(pqOwnAny(qz)).payload.drafts.q.reason'),'remote newer');
 assert.match(a.run('pqSyncStatus(qz)'),/chưa ghi đè/);
 assert.equal(a.run('!!pqOwnAny(qz)._pending'),true);
});
