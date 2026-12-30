// Single answers retain their original string representation. Sets use "A/C".
'use strict';
function choiceLetters(value){
  const raw=String(value||'').trim().toUpperCase();
  if(!/^[A-F](?:\s*[,;/+&]\s*[A-F])*$/.test(raw))return [];
  return [...new Set(raw.match(/[A-F]/g))].sort();
}
function choiceValid(q,value){
  const keys=choiceLetters(value);
  return keys.length>0&&keys.every(k=>!!q.options?.[k]);
}
function choiceText(q,value){
  return choiceLetters(value).map(k=>q?.options?.[k]).filter(Boolean).join(' / ');
}
function choiceMultiple(q,state){
  if(choiceLetters(state.selected).length>1)return true;
  return state.multiSelect??(q.sourceSelectionMode==='multiple'||choiceLetters(q.refAnswer).length>1||
    /chọn\s+(?:một\s+(?:hay|hoặc)\s+nhiều|nhiều|tất cả các)\s+(?:câu|đáp án|phương án|ý)/iu.test(q.stem||''));
}
function choiceToggleMode(q,state){
  if(choiceLetters(state.selected).length>1){
    toast('Bỏ bớt phương án trước khi chuyển về chọn một.');
    return false;
  }
  state.multiSelect=!choiceMultiple(q,state);
  return true;
}
function choiceNext(q,state,key,stale){
  if(!choiceMultiple(q,state)||stale)return key;
  const selected=new Set(choiceLetters(state.selected));
  if(selected.has(key))selected.delete(key);else selected.add(key);
  return [...selected].sort().join('/');
}
function choiceControl(q,state,action){
  const multi=choiceMultiple(q,state);
  const selected=choiceLetters(state.selected);
  const picks=Object.keys(q.options||{}).filter(k=>/^[A-F]$/.test(k)&&q.options[k]).sort().map(k=>
    '<option value="'+k+'">'+(multi?(selected.includes(k)?'Bỏ ':'Thêm '):'')+k+' · '+esc(String(q.options[k]).slice(0,90))+'</option>').join('');
  return '<div class="choice-mode"><select data-quick-answer aria-label="Chọn nhanh đáp án"><option value="">'+(selected.length?'Đã chọn '+selected.join('/'):'Chọn đáp án')+'</option>'+picks+'</select><button type="button" data-a="'+action+'" aria-pressed="'+multi+'">'+
    (multi?'✓ ':'')+'Chọn nhiều</button><small>'+(multi?'Bấm lại để bỏ chọn · Đã chọn '+choiceLetters(state.selected).length:'Đang chọn một đáp án')+'</small></div>';
}

// Keep presentation state out of saved quizzes and personal payloads.
let quizPanelState={};
function quizPanel(qz,count,personal){
  const key=JSON.stringify([qz.id,personal]);
  if(quizPanelState.key!==key)quizPanelState={key,open:typeof matchMedia==='function'&&matchMedia('(min-width:901px)').matches};
  const active=quizState.qIdx;
  const options=qz.questions.map((q,i)=>'<option value="'+i+'" '+(i===active?'selected':'')+'>Câu '+esc(String(q.num))+'</option>').join('');
  if(typeof requestAnimationFrame==='function')requestAnimationFrame(()=>{
    const grid=document.getElementById('quizPanelGrid');
    const cur=grid?.querySelector('.q-cur');
    if(!cur)return;
    cur.setAttribute('aria-current','step');
    if(grid.clientHeight){
      const dy=cur.getBoundingClientRect().top-grid.getBoundingClientRect().top;
      if(dy<4||dy+cur.offsetHeight>grid.clientHeight-4)grid.scrollTop+=dy-(grid.clientHeight-cur.offsetHeight)/2;
    }
  });
  return '<div class="quiz-panel-head"><button type="button" class="pq-nav-toggle" aria-expanded="'+quizPanelState.open+'" aria-controls="quizPanelBody">Bảng câu hỏi <span>'+count+'/'+qz.questions.length+'</span></button>'+
    '<select aria-label="Chuyển đến câu hỏi" data-quiz-jump>'+options+'</select></div>'+
    '<div id="quizPanelBody"'+(quizPanelState.open?'':' hidden')+'>';
}
