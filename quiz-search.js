// Read-only lookup over loaded quiz fields. Never enumerate personal attempts.
'use strict';
const studyFold=value=>String(value??'').normalize('NFD').replace(/\p{M}/gu,'')
  .toLowerCase().replace(/đ/g,'d').replace(/\s+/gu,' ').trim();
function studyTerms(query){
  return [...new Set(Array.from(query.matchAll(/"([^"]+)"|[^\s"]+/gu),m=>studyFold(m[1]||m[0])).filter(Boolean))];
}
function studyAnswer(q,group){
  if(group&&q.groupAnswerNeedsReview)return 'Cần xác nhận lại';
  const value=group?q.selected:q.refAnswer;
  if(!value)return '';
  const options=refLetters(value).map(k=>q.options?.[k]).filter(Boolean);
  return value+(options.length?' · '+options.join(' / '):'');
}
function studyRows(quizzes){
  const rows=[];
  for(const set of quizzes){
    for(const [index,q] of (set.questions||[]).entries()){
      const fields=[];
      const add=(type,label,value,weight)=>{
        if(!value)return;
        const text=String(value).normalize('NFC').replace(/\s+/gu,' ').trim();
        if(text)fields.push({type,label,text,key:studyFold(text),weight});
      };
      add('stem','Câu hỏi',q.stem,5);
      add('answer','Tham khảo',studyAnswer(q,false),4);
      add('answer','Nhóm',studyAnswer(q,true),4);
      for(const letter of quizOptionKeys(q))add('option','Phương án '+letter,q.options?.[letter],3);
      if(q.explanationHtml){
        const t=document.createElement('template');
        t.innerHTML=q.explanationHtml.replace(/<\/?(?:p|div|br|li|tr|td)\b[^>]*>/gi,' ');
        add('reason','Giải thích',t.content.textContent,2);
      }
      rows.push({quiz:set.id,id:q.id,index,num:q.num,source:q.sourceNum,title:set.title,fields});
    }
  }
  return rows;
}
function studyMatches(rows,terms,quiz,field){
  const hits=[];
  if(!terms.length)return hits;
  for(const row of rows){
    if(quiz&&quiz!==row.quiz)continue;
    const found=new Set();let score=0,best=null,offset=0;
    for(const f of row.fields){
      if(field&&f.type!==field)continue;
      let count=0,first=Infinity;
      for(const term of terms){
        let at=f.key.indexOf(term);
        if(/^\d/.test(term))while(at>=0&&(/\d$|\d[.,]$/.test(f.key.slice(Math.max(0,at-2),at))||
          (/\d$/.test(term)&&/^(?:\d|[.,]\d)/.test(f.key.slice(at+term.length)))))at=f.key.indexOf(term,at+1);
        if(at<0)continue;
        found.add(term);count++;first=Math.min(at,first);
      }
      const rank=count?count*10+f.weight+(first===0?3:0):0;
      if(rank>score){score=rank;best=f;offset=first;}
    }
    if(best&&found.size===terms.length)hits.push({row,score,best,offset});
  }
  return hits.sort((a,b)=>b.score-a.score);
}
function openStudySearch(initialQuiz=""){
  const owner=currentUser?.id,project=pqProject();
  invalidateQuizCache();
  const sets=allQuizzes().filter(q=>q.shared||!q.userId||q.userId===owner);
  modal('Tìm câu hỏi và đáp án','<section id="studyLookup">'+
    '<input type="search" aria-label="Từ khóa ôn tập" placeholder="Ví dụ: &quot;nhịp giảm&quot; EFM" maxlength="180">'+
    '<div class="study-filters"><select aria-label="Bộ đề"><option value="">Tất cả bộ đề</option>'+
    sets.map(q=>'<option value="'+esc(q.id)+'">'+esc(q.title)+'</option>').join('')+'</select>'+
    '<select aria-label="Phạm vi tìm"><option value="">Tất cả nội dung</option><option value="stem">Câu hỏi</option><option value="option">Phương án</option><option value="answer">Đáp án</option><option value="reason">Giải thích</option></select></div>'+
    '<small role="status"></small><div class="study-hits"></div><article hidden></article></section>');
  const root=document.getElementById('studyLookup'),input=root.querySelector('input');
  const [setFilter,field]=root.querySelectorAll('select');
  if(initialQuiz)setFilter.value=initialQuiz;
  const list=root.querySelector('.study-hits'),detail=root.querySelector('article'),status=root.querySelector('small');
  let rows=studyRows(sets),hits=[],limit=20,timer;
  const valid=()=>root.isConnected&&dlg.open&&owner===currentUser?.id&&project===pqProject()&&page==='review';
  function close(){clearTimeout(timer);rows=[];hits=[];root.remove();}
  dlg.addEventListener('close',close,{once:true});
  function show(){
    if(!valid()){if(root.isConnected)dlg.close();return;}
    const terms=studyTerms(input.value);
    hits=studyMatches(rows,terms,setFilter.value,field.value);
    detail.hidden=true;list.hidden=false;
    status.textContent=terms.length?hits.length+' câu phù hợp · '+sets.length+' bộ đề đã tải':rows.length+' câu đã tải · Gõ không dấu hoặc dùng ngoặc kép để tìm cụm từ.';
    list.innerHTML=hits.slice(0,limit).map(({row,best,offset},i)=>{
      const start=Math.max(0,offset-55),end=Math.min(best.text.length,offset+115);
      const clip=(start?'…':'')+best.text.slice(start,end)+(end<best.text.length?'…':'');
      return '<button type="button" data-hit="'+i+'"><small>'+esc(row.title)+' · Câu '+esc(String(row.num))+'</small><strong>'+
        esc(row.fields.find(f=>f.type==='stem')?.text.slice(0,130)||'')+'</strong><span>'+esc(best.label)+' · '+esc(clip)+'</span></button>';
    }).join('')+(hits.length>limit?'<button type="button" data-more>Xem thêm</button>':'');
  }
  function refresh(){limit=20;list.scrollTop=0;clearTimeout(timer);show();}
  input.oninput=e=>{clearTimeout(timer);if(!e.isComposing)timer=setTimeout(refresh,120);};
  input.oncompositionend=refresh;
  setFilter.onchange=field.onchange=refresh;
  root.onclick=e=>{
    const b=e.target.closest('button');if(!b)return;
    if(!valid()){dlg.close();return;}
    if(b.hasAttribute('data-more')){limit+=20;show();return;}
    if(b.hasAttribute('data-back')){detail.hidden=true;list.hidden=false;input.focus();return;}
    const row=hits[Number(b.dataset.hit)]?.row;if(!row)return;
    const set=quizById(row.quiz),q=row.id?set?.questions?.find(x=>x.id===row.id):set?.questions?.[row.index];
    if(!q||(!set.shared&&set.userId&&set.userId!==owner)||(!row.id&&studyFold(q.stem)!==row.fields.find(f=>f.type==='stem')?.key)){
      dlg.close();toast('Bộ đề đã thay đổi. Hãy tìm lại.');return;
    }
    list.hidden=true;detail.hidden=false;
    detail.innerHTML='<button type="button" data-back>‹ Kết quả</button><p>'+esc(set.title)+' · Câu '+esc(String(q.num))+quizSourceNumber(q)+'</p>'+
      '<h3>'+esc(q.stem)+'</h3>'+(q.stemImages||[]).filter(src=>/^data:image\/(png|jpeg|webp|gif);base64,/i.test(src)).map(src=>'<img alt="Hình câu hỏi" src="'+esc(src)+'">').join('')+
      quizOptionKeys(q).map(k=>[k,q.options?.[k]]).filter(([,v])=>v).map(([k,v])=>'<p><b>'+esc(k)+'.</b> '+esc(v)+'</p>').join('')+
      '<p><b>Đáp án tham khảo</b> · '+esc(studyAnswer(q,false)||'Chưa có')+'</p><p><b>Đáp án nhóm</b> · '+esc(studyAnswer(q,true)||'Chưa chọn')+'</p>'+
      '<h3>Giải thích</h3>'+(renderExplHtmlForView(q.explanationHtml)||'<p>Chưa có lời giải.</p>');
    detail.scrollTop=0;detail.querySelector('button').focus();
  };
  show();input.focus();
}
document.addEventListener('click',e=>{
  const trigger=e.target.closest?.('[data-study-search]');
  if(page==='review'&&trigger)openStudySearch(trigger.dataset.studySearch);
});
document.addEventListener('keydown',e=>{
  if(page==='review'&&!dlg.open&&(e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='k'){
    e.preventDefault();openStudySearch();
  }
});
