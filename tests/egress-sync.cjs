// Offline regression tests. Fake PostgREST + IndexedDB, no credentials or network.
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.join(__dirname, '..');
const source = fs.readFileSync(path.join(root, 'cloud-sync-cache.js'), 'utf8');
const app = fs.readFileSync(path.join(root, 'app.js'), 'utf8');
const coordinator = app.slice(app.indexOf("let lastAutoSyncScope="), app.indexOf("function syncSharedFiles(silent=true)"));
const disk = new Map(), requests = [];
let clock = 100000000, project = 'p1', user = 'u1';
let failure = '', beforeReply = null;
const tables = {
  shared_notes: [{ id: 'a', updated_at: '1', body: 'N'.repeat(2000000), blocks: ['B'.repeat(1000000)] }],
  shared_quizzes: [{ id: 'q', updated_at: '1', payload: { questions: ['Q'.repeat(630000)] } }],
  user_events: [{ id: 'e', updated_at: '1', payload: { date: '2026-12-19', transcript: 'T'.repeat(297000) }, is_deleted: false }]
};
const clone = x => structuredClone(x);
const bytes = x => Buffer.byteLength(JSON.stringify(x));
const fullRequests = () => requests.filter(x => !x.columns.startsWith('id,updated_at'));
const totalBytes = () => requests.reduce((total, req) => total + req.bytes, 0);
class Query {
  constructor(table) { this.table = table; this.columns = '*'; this.ids = null; this.bounds = null; }
  select(cols) { this.columns = cols; return this; }
  order() { return this; }
  range(a, b) { this.bounds = [a, b]; return this; }
  in(col, vals) { assert.equal(col, 'id'); this.ids = vals; return this; }
  then(resolve, reject) {
    return Promise.resolve().then(async () => {
      if (failure === this.table || failure === this.columns) {
        failure = '';
        return { error: new Error('network failed'), data: null };
      }
      let rows = clone(tables[this.table] || []).sort((a,b) => String(b.updated_at).localeCompare(String(a.updated_at)) || a.id.localeCompare(b.id));
      if (this.ids) rows = rows.filter(r => this.ids.includes(r.id));
      if (this.bounds) rows = rows.slice(this.bounds[0], this.bounds[1]+1);
      if (this.columns !== '*') rows = rows.map(r => Object.fromEntries(this.columns.split(',').map(k=>[k,r[k]])));
      requests.push({ table: this.table, columns: this.columns, ids:this.ids, bytes: bytes(rows) });
      if (beforeReply) { const fn=beforeReply; beforeReply=null; await fn(); }
      return { data: rows, error: null };
    }).then(resolve,reject);
  }
}
const client = { from: t => new Query(t) };
function fakeDb() {
  return {
    transaction() {
      const tx = { objectStore: () => ({
        get(key) { const req={}; queueMicrotask(()=>{req.result=clone(disk.get(key));req.onsuccess?.()}); return req },
        put(value,key) { disk.set(key,clone(value));queueMicrotask(()=>tx.oncomplete?.()); }
      }) };
      return tx;
    }
  };
}
function context() {
  const ctx = vm.createContext({ console, Promise, Map, Set, JSON, Array, Error, Infinity,
    structuredClone, Date: class extends Date { static now() { return clock } }, get currentUser() { return user ? { id:user } : null },
    getSbConfig: () => ({url:project}), getSbClient: () => client,
    cblAuthStorage: { isRemember: () => true }, ensureDb: async () => fakeDb(),
    document: { visibilityState:'visible', addEventListener(){} }, window:{addEventListener(){}},
    lastAutoSyncAt:0
  });
  vm.runInContext(source,ctx);
  return ctx;
}
const read=(ctx,t,cols='*',limit=Infinity)=>ctx.fetchVersionedRows(client,t,cols,limit);
const check=(res,msg)=>{assert.equal(res.error,null,msg);return res.data};
async function run() {
  let ctx=context();
  const cold=await Promise.all(Object.keys(tables).map(t=>read(ctx,t)));
  cold.forEach(r=>check(r,'cold fetch'));
  const coldBytes=totalBytes();
  assert.ok(coldBytes>3900000);
  assert.equal(fullRequests().length,3);
  console.log('PASS cold fetch: complete original rows, '+coldBytes+' bytes');
  for (let i=0;i<20;i++) {
    requests.length=0;
    const rows=await Promise.all(Object.keys(tables).map(t=>read(ctx,t)));
    rows.forEach(r=>assert.equal(r.unchanged,true));
    assert.equal(fullRequests().length,0);
    assert.ok(totalBytes()<1000);
  }
  console.log('PASS 20 warm refreshes: metadata only, '+totalBytes()+' bytes per refresh');
  requests.length=0;ctx=context();
  assert.equal(check(await read(ctx,'shared_notes'))[0].body.length,2000000);
  assert.equal(fullRequests().length,0);
  console.log('PASS new document restores account-scoped IndexedDB cache');
  const mutable=check(await read(ctx,'shared_notes'));
  mutable[0].blocks[0]='local-only edit';
  assert.equal(check(await read(ctx,'shared_notes'))[0].blocks[0].length,1000000);
  console.log('PASS UI edits cannot mutate cached server rows');
  tables.shared_notes.push({id:'b',updated_at:'2',body:'new note',blocks:['image']});
  requests.length=0;
  let rows=check(await read(ctx,'shared_notes'));
  assert.equal(rows.length,2);assert.equal(rows[0].id,'b');
  assert.deepEqual(Array.from(fullRequests()[0].ids),['b']);
  console.log('PASS insertion loads only inserted row');
  tables.shared_notes[0].body='edited';tables.shared_notes[0].updated_at='3';
  requests.length=0;
  rows=check(await read(ctx,'shared_notes'));
  assert.equal(rows[0].body,'edited');
  assert.deepEqual(Array.from(fullRequests()[0].ids),['a']);
  console.log('PASS remote edit loads only modified row');
  tables.shared_notes[0].body='same stamp edit';ctx.markCloudRowDirty('shared_notes','a');
  requests.length=0;rows=check(await read(ctx,'shared_notes'));
  assert.equal(rows[0].body,'same stamp edit');assert.deepEqual(Array.from(fullRequests()[0].ids),['a']);
  console.log('PASS Realtime update with unchanged timestamp still loads changed row');
  tables.shared_notes= tables.shared_notes.filter(x=>x.id!=='b');
  requests.length=0;rows=check(await read(ctx,'shared_notes'));
  assert.equal(rows.length,1);assert.equal(fullRequests().length,0);
  console.log('PASS snapshot excludes deleted row, no retransmission');
  tables.user_events[0].is_deleted=true; // Even older writers with an unchanged timestamp must sync a deletion.
  rows=check(await read(ctx,'user_events'));
  assert.equal(rows[0].is_deleted,true);
  console.log('PASS event tombstone retained for original merge logic');
  failure='id,updated_at';assert.ok((await read(ctx,'shared_notes')).error);
  assert.equal(check(await read(ctx,'shared_notes'))[0].body,'same stamp edit');
  console.log('PASS request failure does not destroy cache; retry succeeds');
  user='u2';requests.length=0;check(await read(ctx,'shared_notes'));
  assert.equal(fullRequests().length,1);
  user='u1';requests.length=0;check(await read(ctx,'shared_notes'));
  assert.equal(fullRequests().length,0);
  project='p2';requests.length=0;check(await read(ctx,'shared_notes'));
  assert.equal(fullRequests().length,1);
  project='p1';
  console.log('PASS cache isolated by project and account');
  beforeReply=async()=>{user='u2'};
  const stale=await read(ctx,'shared_notes');assert.ok(stale.error);
  user='u1';
  console.log('PASS account switch during response rejects stale result');
  let calls=0,release;
  const barrier=new Promise(ok=>release=ok);
  const p=ctx.runCloudSync('notes',async()=>{calls++;await barrier;return calls});
  await Promise.resolve();
  const other=ctx.runCloudSync('notes',async()=>{throw Error('unexpected duplicate')});
  assert.equal(p,other);
  ctx.runCloudSync('notes',async()=>{},true);
  release();assert.equal(await p,2);
  console.log('PASS overlapping sync coalesced; Realtime triggers trailing reconciliation');
  tables.large=Array.from({length:251},(_,i)=>({id:String(i).padStart(3,'0'),updated_at:'1',value:i}));
  requests.length=0;rows=check(await read(ctx,'large'));
  assert.equal(rows.length,251);assert.equal(requests.length,3);
  tables.large[220].value=999;tables.large[220].updated_at='5';
  requests.length=0;rows=check(await read(ctx,'large'));
  assert.equal(rows.length,251);assert.equal(rows[0].value,999);assert.equal(fullRequests().length,1);
  console.log('PASS 251 rows across pages, only changed item reloaded');
  clock+=86400001;requests.length=0;check(await read(ctx,'shared_notes'));assert.equal(fullRequests().length,1);
  console.log('PASS periodic full reconciliation');
  // Use the actual production reconciliation functions, not replacements.
  project='integration'; user='u1'; ctx=context();
  tables.shared_notes=[{id:'n1',updated_at:'2026-12-22T00:00:00Z',sid:'san',tid:'t1',name:'Session note',body:'<p>Image + transcript</p>',blocks:[{id:'img',type:'image',src:'data:image/png;base64,abcd'},{type:'meta',nids:['lesson1']}]}];
  tables.shared_quizzes=[{id:'q1',updated_at:'2026-12-22T00:00:00Z',title:'Quiz',payload:{questions:[{id:'q1a',selected:'A',explanationHtml:'reason'}],nids:['lesson1'],personalFirst:true}}];
  tables.user_events=[{id:'e1',user_id:'u1',updated_at:'2026-12-22T00:00:00Z',is_deleted:false,payload:{date:'2026-12-19',studyNote:'manual',transcript:'transcript',summaryRows:[{topic:'AI'}]}}];
  const S={notes:[],events:[],subjects:[{id:'san'}],topics:[],quizzes:[],reviews:[],files:[]};
  const pendingQuizTargets=new Map();let pushes=0;
  Object.assign(ctx,{S,pendingQuizTargets,sharedQuizzes:[],quizState:{activeId:'',mode:'list'},
    quizTableMissingNotified:false,sharedNotesOnline:false,sharedNotesMissingTable:false,
    remoteDeletedNoteIds:new Set(),studySyncMissingTables:false,studySyncOnline:false,
    page:'home',activeNote:'',dlg:{open:false},today:()=> '2026-12-22',
    render:()=>{},persist:async()=>{},toast:()=>{},invalidateQuizCache:()=>{},
    isMissingTableErr:()=>false,pushUserEvent:async()=>{pushes++}
  });
  ctx.document.activeElement=null;
  const noteCode=fs.readFileSync(path.join(root,'note-editor.js'),'utf8');
  const quizCode=fs.readFileSync(path.join(root,'quiz-module.js'),'utf8');
  const eventCode=fs.readFileSync(path.join(root,'study-sync.js'),'utf8');
  const slice=(s,a,b)=>s.slice(s.indexOf(a),s.indexOf(b,s.indexOf(a)+1));
  vm.runInContext(slice(noteCode,'function syncSharedNotes(','async function pushRemovedLessonsToCloud('),ctx);
  vm.runInContext(slice(quizCode,'function mapQuizRow(','function connectQuizStream('),ctx);
  vm.runInContext(slice(eventCode,'function syncUserEvents(','function buildLessonProgressSnapshot(').split('function mergeById(')[0],ctx);
  await Promise.all([ctx.syncSharedNotes(),ctx.syncSharedQuizzes(),ctx.syncUserEvents()]);
  assert.ok(S.notes[0].body.includes('transcript'));assert.equal(S.notes[0].blocks[0].src,'data:image/png;base64,abcd');
  assert.equal(S.notes[0].nids[0],'lesson1');
  assert.equal(ctx.sharedQuizzes[0].questions[0].explanationHtml,'reason');
  assert.equal(ctx.sharedQuizzes[0].personalFirst,true);
  assert.equal(S.events[0].transcript,'transcript');assert.equal(S.events[0].summaryRows[0].topic,'AI');
  console.log('PASS production merge keeps notes, image blocks, lesson links, personal-first quiz and transcript');
  pendingQuizTargets.set('q1',{id:'q1',questions:[{selected:'B',explanationHtml:'local pending'}]});
  S.events[0].audioData='local-audio';
  tables.user_events[0].payload.transcript='updated';tables.user_events[0].updated_at='2026-12-22T00:01:00Z';
  await Promise.all([ctx.syncSharedQuizzes(),ctx.syncUserEvents()]);
  assert.equal(ctx.sharedQuizzes[0].questions[0].selected,'B');
  assert.equal(S.events[0].transcript,'updated');assert.equal(S.events[0].audioData,'local-audio');
  assert.equal(pushes,0);
  console.log('PASS production merge preserves pending quiz edit and local recording');
  tables.user_events[0].is_deleted=true;
  await ctx.syncUserEvents();
  assert.equal(S.events.length,0);assert.equal(pushes,0);
  console.log('PASS production merge applies tombstone without re-uploading deleted event');
  // Replay the actual study-history sync on a large synthetic account row.
  project='study'; user='u1'; ctx=context();
  const study = {sessions:[],reviews:[],notes:[{id:'lesson'}],intervals:[1,3]};
  const studyRows = new Map([['u1',{updated_at:'2026-12-22T00:00:01Z',sessions:[{id:'session',detail:'S'.repeat(100000)}],reviews:[{id:'review',detail:'R'.repeat(100000)}],lesson_progress:{lesson:{learned:true,mastery:2,updatedAtMs:1}},intervals:[1,3,7]}]]);
  const studyReads=[]; let studyFail=false, afterStudyRead=null, writes=0, lastWrite=null;
  const studyClient={from(table){assert.equal(table,'user_study_state');return {
    select(cols){return {eq(column,id){assert.equal(column,'user_id');return {async maybeSingle(){
      if(studyFail){studyFail=false;return {error:Error('offline')};}
      const row=studyRows.get(id);
      const data=row?Object.fromEntries(cols.split(',').map(k=>[k,structuredClone(row[k])])):null;
      studyReads.push({cols,id,bytes:bytes(data)});
      if(afterStudyRead){const f=afterStudyRead;afterStudyRead=null;await f();}
      return {data,error:null};
    }}}};},
    upsert(payload){writes++;lastWrite=structuredClone(payload);return {select:async()=>({data:[{updated_at:'2026-12-22T00:00:01Z'}]})};}
  };}};
  const scheduled=[], studyEvents={};
  ctx.window.addEventListener=(name,fn)=>{studyEvents[name]=fn};
  Object.assign(ctx,{S:study,getSbClient:()=>studyClient,dlg:{open:false},persist:async()=>{},render(){},toast(){},
    setTimeout:fn=>{scheduled.push(fn);return scheduled.length},clearTimeout(){}});
  vm.runInContext(eventCode,ctx);
  assert.equal(await ctx.syncUserStudyState(),true);
  assert.equal(study.sessions[0].id,'session');assert.equal(study.notes[0].learned,true);
  const coldStudy=studyReads[0].bytes;studyReads.length=0;
  for(let i=0;i<5;i++)assert.equal(await ctx.syncUserStudyState(),true);
  console.log('study unchanged 5 refreshes bytes='+studyReads.reduce((a,r)=>a+r.bytes,0)+' cold='+coldStudy);
  assert.equal(studyReads.length,5);assert.ok(studyReads.every(r=>r.cols==='updated_at'));
  // An unchanged read must replay the merge, not simply return success.
  study.sessions.push({id:'local'});
  assert.equal(await ctx.syncUserStudyState(),true);
  assert.ok(scheduled.length>0);assert.equal(study.sessions.length,2);
  study.notes.push({id:'second'});
  studyRows.get('u1').lesson_progress.second={learned:true,mastery:4,updatedAtMs:2};
  studyRows.get('u1').updated_at='2026-12-22T00:00:02Z';
  studyReads.length=0;assert.equal(await ctx.syncUserStudyState(),true);
  assert.ok(studyReads.length>=1 && studyReads.length<=2);assert.equal(study.notes[1].mastery,4);
  assert.ok(study.sessions.some(s=>s.id==='local'));assert.ok(scheduled.length>0);
  // Realtime is authoritative even if the revision timestamp is unchanged.
  studyRows.get('u1').sessions.push({id:'same-stamp'});
  await ctx.syncUserStudyState(true,true);
  assert.ok(study.sessions.some(s=>s.id==='same-stamp'));
  // A realtime invalidation during a metadata request cannot repopulate a stale snapshot.
  let trailingJob;
  afterStudyRead=()=>{studyRows.get('u1').sessions.push({id:'during-probe'});trailingJob=ctx.syncUserStudyState(true,true);};
  await ctx.syncUserStudyState();await trailingJob;
  assert.ok(study.sessions.some(s=>s.id==='during-probe'));
  // A manual read and the bounded five-minute reconciliation still fetch full state.
  studyReads.length=0;await ctx.syncUserStudyState(false);
  assert.equal(studyReads[0].cols,'sessions,reviews,lesson_progress,intervals,updated_at');
  clock+=5*60*1000;
  studyReads.length=0;await ctx.syncUserStudyState();
  assert.equal(studyReads[0].cols,'sessions,reviews,lesson_progress,intervals,updated_at');
  studyReads.length=0;studyFail=true;assert.equal(await ctx.syncUserStudyState(),false);
  assert.equal(study.sessions.length,4);assert.equal(await ctx.syncUserStudyState(),true);
  // A different account must never reuse the previous account's snapshot.
  user='u2';study.sessions=[];study.reviews=[];study.notes=[];
  studyRows.set('u2',{updated_at:'2026-12-22T00:00:02Z',sessions:[{id:'other'}],reviews:[],lesson_progress:{},intervals:[1,3]});
  studyReads.length=0;assert.equal(await ctx.syncUserStudyState(),true);
  assert.equal(studyReads.length,1);assert.equal(study.sessions[0].id,'other');
  // Deletion must not be mistaken for unchanged; never use cached previous state.
  studyRows.delete('u2');study.sessions=[];study.reviews=[];studyReads.length=0;
  assert.equal(await ctx.syncUserStudyState(),true);assert.equal(study.sessions.length,0);
  assert.equal(writes,0);
  studyRows.set('u2',{updated_at:'2026-12-22T00:00:03Z',sessions:[{id:'other'}],reviews:[],lesson_progress:{},intervals:[1,3]});
  await ctx.syncUserStudyState();
  // Late reply from a prior scope is ignored.
  afterStudyRead=()=>{user='u3';};assert.equal(await ctx.syncUserStudyState(),false);
  assert.equal(study.sessions[0].id,'other');
  console.log('PASS study state revision probe, changed rows, local pending, realtime and account isolation');
  // A missed realtime event and identical timestamp must never let a stale cache
  // prepare an outbound whole-row write that removes a remote session.
  user='u4';study.sessions=[];study.reviews=[];study.notes=[];study.intervals=[1,3];
  studyRows.set('u4',{updated_at:'2026-12-22T00:00:04Z',sessions:[{id:'A'}],reviews:[],lesson_progress:{},intervals:[1,3]});
  await ctx.syncUserStudyState();await ctx.syncUserStudyState();
  studyRows.get('u4').sessions.push({id:'B'});
  study.sessions.push({id:'C'});
  assert.equal(await ctx.syncUserStudyState(),true);
  assert.equal(await ctx.pushUserStudyState(),true);
  assert.ok(lastWrite.sessions.some(x=>x.id==='B'),'remote B must be in actual outbound write');
  assert.ok(lastWrite.sessions.some(x=>x.id==='C'),'local C must be in actual outbound write');
  console.log('PASS lost realtime, same revision, actual outbound payload preserves B and C');
  // Direct save after warm read must reconcile, even without an intervening sync.
  user='u5';study.sessions=[];study.reviews=[];study.notes=[];study.intervals=[1,3];
  studyRows.set('u5',{updated_at:'2026-12-22T00:00:05Z',sessions:[{id:'A'},{id:'remove'}],reviews:[{id:'old-review'}],lesson_progress:{},intervals:[1,3]});
  await ctx.syncUserStudyState();await ctx.syncUserStudyState();
  studyRows.get('u5').sessions.push({id:'remote-new'});
  studyRows.get('u5').reviews.push({id:'remote-review'});
  study.sessions=study.sessions.filter(x=>x.id!=='remove');study.sessions.push({id:'direct-local'});
  study.intervals=[1,4,9];
  const writesBefore=writes;studyFail=true;
  assert.equal(await ctx.pushUserStudyState(),false);assert.equal(writes,writesBefore);
  // Failed preflight must not lose the reference used to protect a retry.
  assert.equal(await ctx.pushUserStudyState(),true);
  assert.deepEqual(Array.from(lastWrite.sessions,x=>x.id).sort(),['A','direct-local','remote-new']);
  assert.ok(lastWrite.reviews.some(x=>x.id==='remote-review'));
  assert.deepEqual(Array.from(lastWrite.intervals),[1,4,9]);
  // A row created by this device and subsequently removed before realtime arrives
  // is already known (not an unseen remote addition).
  studyRows.set('u5',{...structuredClone(lastWrite),updated_at:'2026-12-22T00:00:06Z'});
  study.sessions=study.sessions.filter(x=>x.id!=='direct-local');
  assert.equal(await ctx.pushUserStudyState(),true);
  assert.ok(!lastWrite.sessions.some(x=>x.id==='direct-local'),'do not resurrect an acknowledged local record');
  console.log('PASS direct save, failed preflight retry, intentional deletion and intervals');
  // A successful preflight response that belongs to an old account authorizes no write.
  user='u7';study.sessions=[];study.reviews=[];study.notes=[];study.intervals=[1,3];
  studyRows.set('u7',{updated_at:'2026-12-22T00:00:07Z',sessions:[{id:'owner'}],reviews:[],lesson_progress:{},intervals:[1,3]});
  await ctx.syncUserStudyState();
  const beforeScopeWrite=writes;afterStudyRead=()=>{user='u8';};
  assert.equal(await ctx.pushUserStudyState(),false);assert.equal(writes,beforeScopeWrite);
  // Reconnecting forces full reconciliation even if the server revision did not move.
  user='u9';study.sessions=[];study.reviews=[];study.notes=[];study.intervals=[1,3];
  studyRows.set('u9',{updated_at:'2026-12-22T00:00:09Z',sessions:[{id:'before'}],reviews:[],lesson_progress:{},intervals:[1,3]});
  await ctx.syncUserStudyState();await ctx.syncUserStudyState();
  studyRows.get('u9').sessions.push({id:'reconnected'});
  studyEvents.online();await ctx.syncUserStudyState();
  assert.ok(study.sessions.some(x=>x.id==='reconnected'));
  // Data changing during preflight cannot authorize an obsolete write.
  const beforeRace=writes;
  afterStudyRead=()=>{studyEvents.online();};
  assert.equal(await ctx.pushUserStudyState(),false);assert.equal(writes,beforeRace);
  assert.equal(await ctx.pushUserStudyState(),true);
  console.log('PASS scoped preflight, online full reconciliation and invalidation race');

  // A changing account should not pay a second metadata request every time.
  user='u6';study.sessions=[];study.reviews=[];study.notes=[];study.intervals=[1,3];
  studyRows.set('u6',{updated_at:'2026-12-22T00:00:10Z',sessions:[{id:'seed'}],reviews:[],lesson_progress:{},intervals:[1,3]});
  await ctx.syncUserStudyState();studyReads.length=0;
  for(let i=0;i<5;i++){
    const row=studyRows.get('u6');row.updated_at='2026-12-22T00:00:'+String(11+i)+'Z';row.sessions.push({id:'new'+i});
    assert.equal(await ctx.syncUserStudyState(),true);
    assert.ok(study.sessions.some(x=>x.id==='new'+i));
  }
  console.log('study changing 5 refreshes requests='+studyReads.length+' bytes='+studyReads.reduce((n,r)=>n+r.bytes,0));
  assert.ok(studyReads.length<=6);
  await ctx.syncUserStudyState();studyReads.length=0;await ctx.syncUserStudyState();
  assert.equal(studyReads.length,1);assert.equal(studyReads[0].cols,'updated_at');


  project='p1'; user='u1';
  // Exercise the real app coordinator with spy functions and a deterministic clock.
  let groups=0, noteFinished=false, releases=[];
  ctx=context();
  const immediate=async()=>{};
  Object.assign(ctx,{syncSharedFiles:async()=>{groups++;await new Promise(ok=>releases.push(ok));},
    syncSharedQuizzes:immediate,syncSharedNotes:async()=>{noteFinished=true},
    syncQuestionsDelta:immediate,syncUserEvents:immediate,
    syncUserStudyState:async()=>assert.ok(noteFinished,'study state after notes'),
    connectSharedStream:()=>{},connectQuizStream:()=>{},connectNotesStream:()=>{},
    connectQuestionsStream:()=>{},connectStudySyncStreams:()=>{},checkAppVersion:()=>{}
  });
  vm.runInContext(coordinator,ctx);
  const p1=ctx.triggerAutoSyncIfNeeded();const p2=ctx.triggerAutoSyncIfNeeded(true);
  assert.equal(p1,p2);
  await Promise.resolve();releases.shift()();await p1;
  for(let i=0;i<20;i++){clock+=2000;await ctx.triggerAutoSyncIfNeeded()}
  assert.equal(groups,1);
  clock+=60000;const p3=ctx.triggerAutoSyncIfNeeded();await Promise.resolve();releases.shift()();await p3;
  assert.equal(groups,2);
  console.log('PASS 20 quick focus/visibility calls deduplicated; later refresh allowed');
  console.log('ALL EGRESS CHECKS PASSED');
}
run().catch(e=>{console.error(e);process.exitCode=1});
