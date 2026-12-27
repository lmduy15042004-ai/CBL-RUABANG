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
  return '<div class="choice-mode"><button type="button" data-a="'+action+'" aria-pressed="'+multi+'">'+
    (multi?'✓ ':'')+'Chọn nhiều</button><small>'+(multi?'Bấm lại để bỏ chọn · Đã chọn '+choiceLetters(state.selected).length:'Đang chọn một đáp án')+'</small></div>';
}
