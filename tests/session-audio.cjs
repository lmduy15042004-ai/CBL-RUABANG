const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const read=f=>fs.readFileSync(f,'utf8'),app=read('app.js'),sync=read('study-sync.js');
function fixture(){
  const clips=['YQ==','Yg=='].map(b=>({data:'data:audio/webm;base64,'+b}));
  const e={id:'s',name:'Study',studyNote:'manual',transcript:'old',audioSegments:clips,audioData:clips[1].data,summaryRows:[{keyPoints:'old'}]};
  const calls=[],steps=[],notes={},ctx=vm.createContext({e,Blob,AbortController,console,clearTimeout,setTimeout,
    eventBy:()=>e,currentUser:{id:'A'},getSbConfig:()=>({url:'test'}),getGeminiKey:()=>'fixture',
    clean:s=>s,esc:String,hasEventStudyContent:Boolean,note:id=>notes[id],ensureDb:async()=>({}),$(){},
    navigator:{mediaDevices:{getUserMedia:async()=>({getTracks:()=>[]})}},window:{},dlg:{open:false},toast(){},eventDetail(){},
    setInterval(){},clearInterval(){},readFile:async()=>{await new Promise(setImmediate);return 'data:audio/webm;base64,Yw=='},
    MediaRecorder:class{start(){this.state='recording'}stop(){this.state='inactive';setImmediate(()=>{this.ondataavailable({data:new Blob(['c'])});this.onstop()})}},
    persist:async()=>steps.push(e.audioData?'save':'removed'),
    saveEventStudyToLibrary:ev=>notes.n={id:'n',name:'name',body:[ev.studyNote,ev.transcript,...ev.summaryRows.map(r=>r.keyPoints)].join(' ')},
    fetch:async(_,opts)=>{
      const b=JSON.parse(opts.body).contents[0].parts[1].inline_data.data;calls.push(b);
      if(ctx.fail===b)return {ok:false,status:429};
      const text=JSON.stringify({transcript:'part'+calls.length,summaryRows:[{keyPoints:'topic'+calls.length}]});
      return {ok:true,json:async()=>({candidates:[{finishReason:ctx.truncated?'MAX_TOKENS':'STOP',content:{parts:[{text}]}}]})};
    }});
  vm.runInContext(read('session-audio.js')+'\n'+app.slice(app.indexOf('let recState='),app.indexOf('function buildLocalSummaryRows'))+
    sync.slice(sync.indexOf('function sanitizeEventPayload'),sync.indexOf('async function pushUserEvent')),ctx);
  ctx.studyWordFile=async(_,id,blob)=>{steps.push('file');ctx.file=await blob.text()};
  ctx.downloadStudyWord=()=>steps.push('download');
  return {ctx,e,calls,steps,run:()=>ctx.finalizeStudyRecording(e)};
}
test('stop waits for final data, merge in order, no audio in cloud or Word, erase last',async()=>{
  const {ctx,e,calls,steps,run}=fixture();
  await ctx.toggleEventRec('s');await ctx.stopStudyRecording('s');
  assert.equal(e.audioSegments.length,3);
  const payload=JSON.stringify(ctx.sanitizeEventPayload(e));
  assert.doesNotMatch(payload,/audio|base64|YQ==|Yg==|Yw==/);
  await run();
  assert.deepEqual(calls,['YQ==','Yg==','Yw==']);
  assert.match(ctx.file,/manual old\s+part1\s+part2\s+part3 old topic1 topic2 topic3/);
  assert.doesNotMatch(ctx.file,/audio|base64/);
  assert.deepEqual(steps.slice(-4),['save','file','download','removed']);
  assert.ok(!e.audioData&&!e.audioSegments);
  await run();assert.equal(calls.length,3);
});
test('incomplete API reply or stale summary cannot trigger cleanup, retry skips completed parts',async()=>{
  const {ctx,e,calls,run}=fixture();ctx.fail='Yg==';
  await assert.rejects(run(),/429/);assert.equal(e.transcript,'old');assert.equal(e.audioSegments.length,2);
  ctx.fail='';await run();assert.deepEqual(calls,['YQ==','Yg==','Yg==']);
});
for(const mode of ['truncated','key','account','stale','archive','download','cleanup'])test('preserve audio on '+mode,async()=>{
  const {ctx,e,run}=fixture(),fail=()=>{throw Error('test failure')};
  if(mode==='truncated')ctx.truncated=true;
  if(mode==='key')ctx.getGeminiKey=()=>'';
  if(mode==='account')ctx.persist=async()=>{ctx.currentUser.id='B'};
  if(mode==='stale')ctx.persist=async()=>{e.transcript='newer'};
  if(mode==='archive')ctx.studyWordFile=fail;
  if(mode==='download')ctx.downloadStudyWord=fail;
  if(mode==='cleanup')ctx.persist=async()=>{if(!e.audioData)fail()};
  await assert.rejects(run());assert.equal(e.audioSegments.length,2);assert.ok(e.audioData&&!e.audioCleanedAt);
});
test('legacy single recording and retry without double insertion',async()=>{
  const {ctx,e,calls,run}=fixture();delete e.audioSegments;
  const save=ctx.studyWordFile;ctx.studyWordFile=()=>{throw Error('quota')};
  await assert.rejects(run());ctx.studyWordFile=save;await run();
  assert.deepEqual(calls,['Yg==']);assert.equal(e.transcript,'old\n\npart1');
});
