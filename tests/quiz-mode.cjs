const vm=require('node:vm'),fs=require('node:fs'),assert=require('node:assert/strict');
const quiz={id:'quiz',title:'Test',shared:true,personalFirst:true,updatedAt:'2026-01-01T00:00:00Z',questions:[{id:'q',selected:'B',explanationHtml:'group'}]};
const payload={questions:structuredClone(quiz.questions),personalFirst:true,extra:{keep:true}};
let remote=structuredClone(payload),stamp=quiz.updatedAt,submit,writes=0;
const table={
 select:cols=>({eq:()=>cols==='updated_at,payload'?Promise.resolve({data:[{updated_at:stamp,payload:structuredClone(remote)}]}):({eq:async()=>({data:[{payload:structuredClone(remote)}]})})}),
 update:data=>({eq:()=>({eq:(k,v)=>({select:async()=>{
   if(v!==stamp)return {data:[]};
   writes++;stamp=data.updated_at;remote=data.payload;return {data:[{updated_at:stamp}]};
 }})})})
};
const ctx=vm.createContext({console,structuredClone,Blob,getMemberName:()=>"test",AbortController,setTimeout,clearTimeout,setInterval(){},
 window:{addEventListener(){}},document:{addEventListener(){}},S:{quizzes:[quiz]},currentUser:{id:'me'},
 esc:String,toast(){},render(){},persist:async()=>{},markCloudRowDirty(){},
 form:(a,b,f)=>{submit=f;ctx.dlg.open=true},dlg:{close(){this.open=false}},getSbClient:()=>({from:()=>table})});
const run=s=>vm.runInContext(s,ctx);
for(const p of ['quiz-choices','quiz-module','quiz-personal'])run(fs.readFileSync(p+'.js','utf8'));
run(`pqEnsureSessionScope();
const members=PQ_MEMBERS.map((m,i)=>({quiz_id:'quiz',icon_id:m.id,user_id:i?'other'+i:'me',payload:{submittedIds:['q'],drafts:{q:{selected:'A',reason:'note',confidence:'sure',importImages:['pic']}},histories:{q:[{selected:'A'}]},importRevisions:{q:[{reason:'note'}]}}}));
pqRows.set('quiz',members);pqServerRows.set('quiz',structuredClone(members));
const state=()=>JSON.stringify([pqRows.get('quiz'),pqServerRows.get('quiz')]);`);
(async()=>{
 const before=run('state()'),open=()=>ctx.quizModeDialog('quiz');
 open();ctx.dlg.close();assert.equal(writes,0);
 open();await submit();assert.equal(remote.personalFirst,false);assert.equal(quiz.personalFirst,false);
 open();await submit();assert.deepEqual(JSON.parse(JSON.stringify(remote)),payload);
 open();stamp='2099-01-01';await assert.rejects(submit());assert.equal(writes,2);
 assert.equal(quiz.personalFirst,true);assert.equal(run('state()'),before);
 const unchanged=JSON.stringify(remote);
 Object.assign(quiz,{syncPendingUser:'me',syncBaseAt:quiz.updatedAt,updatedAt:'2030-01-01T00:00:00Z'});
 quiz.questions[0].explanationHtml='pending note';
 submit=null;open();assert.equal(typeof submit,'function');
 await assert.rejects(submit(),/thiết bị khác/);
 assert.equal(writes,2);assert.equal(JSON.stringify(remote),unchanged);
 assert.equal(quiz.syncPendingUser,'me');
 stamp=quiz.syncBaseAt;
 open();await submit();
 assert.equal(remote.personalFirst,false);assert.equal(remote.questions[0].explanationHtml,'pending note');
 assert.equal(remote.extra.keep,true);assert.equal(ctx.quizById('quiz').syncPendingUser,undefined);
 assert.equal(run('state()'),before);
 console.log('PASS pending draft resumes and preserves answers; newer remote stays intact');
 console.log('PASS mode switch, cancellation, three personal histories, unchanged group and stale write rejection');
})().catch(e=>{console.error(e);process.exitCode=1});
