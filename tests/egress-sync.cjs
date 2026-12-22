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
  shared_notes: [{ id: 'a', updated_at: '1', body: 'N'.repeat(16339) + '🦔Tiếng Việt' + 'N'.repeat(1983649), blocks: ['B'.repeat(1000000)] }],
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
// Model the recorded DataError for large individual values. Transaction writes
// stage until commit; abort rolls back the complete transaction.
let writeFailure = 0, readFailure = 0, failAfter = 0, remember = true, onWriteFailure = null;
function fakeDb() {
  return {
    transaction() {
      const staged = new Map();
      let pending = 0, aborted = false, puts = 0;
      const deleted = Symbol('deleted');
      const tx = {
        error: null,
        abort() {
          if (aborted) return;
          aborted = true;
          queueMicrotask(() => tx.onabort?.());
        },
        objectStore: () => ({
          get(key) {
            const req = {};
            enqueue(() => {
              if (readFailure > 0) {
                readFailure--;
                tx.error = new Error('Temporary read error');
                tx.error.name = 'DataError';
                tx.onerror?.();
                tx.abort();
                return;
              }
              const value = staged.has(key) ? staged.get(key) : disk.get(key);
              req.result = value === deleted ? undefined : clone(value);
              req.onsuccess?.();
            });
            return req;
          },
          put(value, key) {
            enqueue(() => {
              if (bytes(value) > 65536 || writeFailure > 0 || (failAfter && ++puts === failAfter)) {
                if (writeFailure > 0) writeFailure--;
                tx.error = new Error('Failed to write blobs (IOError)');
                tx.error.name = 'DataError';
                if (onWriteFailure) { const fn=onWriteFailure; onWriteFailure=null; fn(); }
                tx.onerror?.();
                tx.abort();
                return;
              }
              staged.set(key, clone(value));
            });
          },
          delete(key) { enqueue(() => staged.set(key, deleted)); }
        })
      };
      function enqueue(fn) {
        pending++;
        queueMicrotask(() => {
          if (aborted) return;
          fn();
          if (--pending === 0 && !aborted) {
            for (const [k,v] of staged) {
              if (v === deleted) disk.delete(k); else disk.set(k,v);
            }
            tx.oncomplete?.();
          }
        });
      }
      return tx;
    }
  };
}
function context() {
  const ctx = vm.createContext({ console, Promise, Map, Set, JSON, Array, Error, Infinity,
    structuredClone, Date: class extends Date { static now() { return clock } }, get currentUser() { return user ? { id:user } : null },
    getSbConfig: () => ({url:project}), getSbClient: () => client,
    cblAuthStorage: { isRemember: () => remember }, ensureDb: async () => fakeDb(),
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
  assert.equal(check(await read(ctx,'shared_notes'))[0].body,tables.shared_notes[0].body);
  assert.equal(fullRequests().length,0);
  console.log('PASS new document restores account-scoped IndexedDB cache');
  for (let i=0;i<3;i++) {
    requests.length=0;ctx=context();
    const loaded = await Promise.all(Object.keys(tables).map(t=>read(ctx,t)));
    loaded.forEach((r,j)=>assert.deepEqual(check(r),tables[Object.keys(tables)[j]]));
    assert.equal(fullRequests().length,0);
  }
  console.log('PASS 3 reloads preserve large notes, unicode, quizzes and events without full downloads');
  const initialUser=user;
  readFailure=1;requests.length=0;ctx=context();check(await read(ctx,'shared_notes'));
  assert.equal(fullRequests().length,0);
  console.log('PASS transient read error retries without full download');
  const closed={transaction(){const e=new Error('Connection is closing');e.name='InvalidStateError';throw e;}};
  let connection=closed,reopens=0;
  ctx=context();ctx.ensureDb=async(force=false)=>{if(force){connection=fakeDb();reopens++;}return connection;};
  requests.length=0;check(await read(ctx,'shared_notes'));assert.equal(reopens,1);assert.equal(fullRequests().length,0);
  console.log('PASS closed IndexedDB connection reopens and restores cache');
  user='switch-during-write';ctx=context();writeFailure=1;
  onWriteFailure=()=>{remember=false;user='different-account';};
  assert.ok((await read(ctx,'shared_notes')).error);
  assert.equal([...disk.keys()].some(k=>k.includes('switch-during-write')),false);
  remember=true;user=initialUser;
  console.log('PASS account switch and remember opt-out cancel persistent retry');
  user='retry';ctx=context();writeFailure=1;
  check(await read(ctx,'shared_notes'));
  requests.length=0;ctx=context();check(await read(ctx,'shared_notes'));
  assert.equal(fullRequests().length,0);
  console.log('PASS transient DataError retries atomically and persists cache');
  user='pending';ctx=context();failAfter=3;
  check(await read(ctx,'shared_notes')); // Both writes fail partway, UI still receives rows.
  failAfter=0;requests.length=0;check(await read(ctx,'shared_notes'));
  assert.equal(fullRequests().length,0);
  requests.length=0;ctx=context();check(await read(ctx,'shared_notes'));
  assert.equal(fullRequests().length,0);
  console.log('PASS failed persistent write retried on unchanged refresh, no extra full download');
  user='atomic';ctx=context();check(await read(ctx,'shared_notes'));
  const original = clone(tables.shared_notes[0]);
  tables.shared_notes[0].updated_at='2';tables.shared_notes[0].body='changed';
  failAfter=3;check(await read(ctx,'shared_notes'));failAfter=0;
  requests.length=0;ctx=context();
  assert.equal(check(await read(ctx,'shared_notes'))[0].body,'changed');
  assert.deepEqual(Array.from(fullRequests()[0].ids),['a']);
  console.log('PASS aborted partial write preserves prior snapshot; reload fetches only modified row');
  tables.shared_notes[0]=original;
  // A legacy small object is read without a full download; incomplete chunks are a cache miss.
  user='legacy';ctx=context();
  disk.set('cloud-snapshot-v1:["p1","legacy"]:shared_quizzes',{rows:clone(tables.shared_quizzes),fullAt:clock});
  requests.length=0;check(await read(ctx,'shared_quizzes'));assert.equal(fullRequests().length,0);
  console.log('PASS legacy snapshot remains readable without unnecessary full fetch');
  user='corrupt';ctx=context();check(await read(ctx,'shared_notes'));
  disk.delete('cloud-snapshot-v1:["p1","corrupt"]:shared_notes:part:1');
  requests.length=0;ctx=context();assert.deepEqual(check(await read(ctx,'shared_notes')),tables.shared_notes);
  assert.equal(fullRequests().length,1);
  console.log('PASS missing cache part refetches complete data, never returns partial rows');
  user='private';remember=false;ctx=context();check(await read(ctx,'shared_notes'));
  requests.length=0;check(await read(ctx,'shared_notes'));assert.equal(fullRequests().length,0);
  requests.length=0;ctx=context();check(await read(ctx,'shared_notes'));assert.equal(fullRequests().length,1);
  assert.equal([...disk.keys()].some(k=>k.includes('"private"')),false);
  remember=true;user=initialUser;ctx=context();check(await read(ctx,'shared_notes'));
  console.log('PASS remember-off keeps memory cache only');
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
