function installSyllabi(state) {
  if (state.syllabusVersion === 4) return false;
  const savedNotes = new Map();
  for (const n of state.notes) {
    if (n.id && !savedNotes.has(n.id)) savedNotes.set(n.id, n);
  }
  state.subjects = state.subjects.filter(s => !String(s.id).startsWith('bsnt26-'));
  state.topics = state.topics.filter(t => !String(t.sid).startsWith('bsnt26-'));
  state.notes = state.notes.filter(n => !String(n.sid).startsWith('bsnt26-'));
  state.files = state.files.filter(f => !/^bsnt26-.*-pdf$/.test(String(f.id)));
  for (const [index, book] of syllabi.entries()) {
    const sid = 'bsnt26-' + book.key;
    const fid = sid + '-pdf';
    state.subjects.push({id:sid, name:book.name, color:palette[index], icon:'✧'});
    const groups = new Map();
    for (const [i, lesson] of book.lessons.entries()) {
      if (!groups.has(lesson.group)) {
        const id = sid + '-group-' + groups.size;
        groups.set(lesson.group,id);
        state.topics.push({id,sid,name:lesson.group});
      }
      const sourcePage = book.key==='san' && i===4 ? '1–2' : book.key==='dt' && i===5 ? '1–2' : lesson.page;
      const body = '<p>Đề cương BSNT 2026 · '+esc(book.name)+' · Trang '+sourcePage+'</p><h3>Nội dung ôn tập</h3><ul>'+
        (lesson.scope.length ? lesson.scope : [lesson.name]).map(item=>'<li>'+esc(item)+'</li>').join('')+'</ul>';
      const nid = sid+'-lesson-'+(i+1);
      const prev = savedNotes.get(nid);
      state.notes.push({id:nid,sid,tid:groups.get(lesson.group),name:lesson.name,
        tags:'Đề cương BSNT 2026',body:prev?.body||body,created:prev?.created||today(),updated:prev?.updated||today(),
        due:prev?.due||'',step:prev?.step||0,mastery:prev?.mastery||0,learned:prev?.learned||false,
        syllabusKey:book.key,sourceFile:fid,order:i+1});
    }
    state.files.push({id:fid,sid,tid:'',nid:'',kind:'PDF',ext:'pdf',name:'Đề cương BSNT 2026 – '+book.name+'.pdf',
      tags:'Đề cương ôn thi BSNT 2026',updated:today(),pdfUrl:book.pdfUrl||('assets/syllabi/'+book.key+'.pdf')});
  }
  state.syllabusVersion = 4;
  return true;
}

function ensureAllSyllabusLessons(state) {
  if (!state || !Array.isArray(state.subjects) || !Array.isArray(state.topics) || !Array.isArray(state.notes)) return false;
  let changed = false;
  const removedSet = new Set(Array.isArray(state.removedLessonIds) ? state.removedLessonIds.filter(Boolean) : []);
  if (removedSet.size) {
    const before = state.notes.length;
    state.notes = state.notes.filter(n => !(n && n.syllabusKey && removedSet.has(n.id)));
    if (state.notes.length !== before) changed = true;
  }
  const noteById = new Map();
  for (const n of state.notes) {
    if (n?.id && !noteById.has(n.id)) noteById.set(n.id, n);
  }
  for (const [index, book] of syllabi.entries()) {
    const sid = 'bsnt26-' + book.key;
    const fid = sid + '-pdf';
    if (!state.subjects.some(s => s.id === sid)) {
      state.subjects.push({ id: sid, name: book.name, color: palette[index], icon: '✧' });
      changed = true;
    }
    const groups = new Map();
    const validGroupIds = new Set();
    for (const [i, lesson] of book.lessons.entries()) {
      if (!groups.has(lesson.group)) {
        const gid = sid + '-group-' + groups.size;
        groups.set(lesson.group, gid);
        validGroupIds.add(gid);
        const existingTopic = state.topics.find(t => t.id === gid);
        if (!existingTopic) {
          state.topics.push({ id: gid, sid, name: lesson.group });
          changed = true;
        } else {
          if (existingTopic.name !== lesson.group) { existingTopic.name = lesson.group; changed = true; }
          if (existingTopic.sid !== sid) { existingTopic.sid = sid; changed = true; }
        }
      }
      const tid = groups.get(lesson.group);
      const nid = sid + '-lesson-' + (i + 1);
      if (removedSet.has(nid)) continue;
      const existing = noteById.get(nid);
      if (!existing) {
        const sourcePage = book.key === 'san' && i === 4 ? '1–2' : book.key === 'dt' && i === 5 ? '1–2' : lesson.page;
        const body = '<p>Đề cương BSNT 2026 · ' + esc(book.name) + ' · Trang ' + sourcePage + '</p><h3>Nội dung ôn tập</h3><ul>' +
          (lesson.scope.length ? lesson.scope : [lesson.name]).map(item => '<li>' + esc(item) + '</li>').join('') + '</ul>';
        const createdNote = {
          id: nid, sid, tid, name: lesson.name, tags: 'Đề cương BSNT 2026', body,
          created: today(), updated: today(), due: '', step: 0, mastery: 0, learned: false,
          syllabusKey: book.key, sourceFile: fid, order: i + 1
        };
        state.notes.push(createdNote);
        noteById.set(nid, createdNote);
        changed = true;
      } else {
        if (existing.sid !== sid) { existing.sid = sid; changed = true; }
        if (existing.tid !== tid) { existing.tid = tid; changed = true; }
        if (existing.syllabusKey !== book.key) { existing.syllabusKey = book.key; changed = true; }
        if (existing.sourceFile !== fid) { existing.sourceFile = fid; changed = true; }
        if (existing.order !== i + 1) { existing.order = i + 1; changed = true; }
        if (!existing.name) { existing.name = lesson.name; changed = true; }
      }
    }
    const stalePrefix = sid + '-group-';
    const staleGroupIds = new Set(
      state.topics
        .filter(t => t && t.sid === sid && String(t.id || '').startsWith(stalePrefix) && !validGroupIds.has(t.id))
        .map(t => t.id)
    );
    if (staleGroupIds.size) {
      for (const arrKey of ['files', 'events', 'reviews']) {
        if (!Array.isArray(state[arrKey])) continue;
        for (const item of state[arrKey]) {
          if (item && staleGroupIds.has(item.tid) && item.nid) {
            const linked = noteById.get(item.nid);
            if (linked?.tid && validGroupIds.has(linked.tid)) {
              item.tid = linked.tid;
              changed = true;
            }
          }
        }
      }
      const usedStale = new Set();
      for (const n of state.notes) {
        if (n && staleGroupIds.has(n.tid)) usedStale.add(n.tid);
      }
      for (const arrKey of ['files', 'events', 'reviews']) {
        if (!Array.isArray(state[arrKey])) continue;
        for (const item of state[arrKey]) {
          if (item && staleGroupIds.has(item.tid)) usedStale.add(item.tid);
        }
      }
      const removable = new Set([...staleGroupIds].filter(id => !usedStale.has(id)));
      if (removable.size) {
        state.topics = state.topics.filter(t => !t || !removable.has(t.id));
        changed = true;
      }
    }
  }
  const canonByKey = new Map();
  if (typeof normalize === 'function') {
    for (const book of syllabi) {
      const sid = 'bsnt26-' + book.key;
      for (const [i, lesson] of book.lessons.entries()) {
        const nid = sid + '-lesson-' + (i + 1);
        canonByKey.set(sid + '||' + normalize(lesson.name), nid);
      }
    }
    const isPers = n => (typeof isPersonalNote === 'function' && isPersonalNote(n)) || /^pnote::/.test(String(n?.id || ''));
    const isSess = n => (typeof isSessionNote === 'function' && isSessionNote(n)) || /^snote::/.test(String(n?.id || ''));
    const toRemove = new Set();
    for (const n of state.notes) {
      if (!n || !n.id || n.syllabusKey || n.customLesson || /^lesson::/.test(String(n.id)) || isPers(n) || isSess(n)) continue;
      if (Array.isArray(n.nids) && n.nids.length > 0) continue;
      const canonId = canonByKey.get((n.sid || '') + '||' + normalize(n.name || ''));
      if (!canonId || canonId === n.id) continue;
      const canon = noteById.get(canonId);
      if (!canon) continue;
      for (const other of state.notes) {
        if (!other) continue;
        if (Array.isArray(other.nids) && other.nids.includes(n.id)) {
          other.nids = [...new Set(other.nids.map(x => x === n.id ? canonId : x))];
          changed = true;
        }
        const pm = String(other.id || '').match(/^pnote::(.+?)::(doraemon|koi|seiryu)(?:::(.+))?$/);
        if (pm && pm[1] === n.id) {
          const curNids = Array.isArray(other.nids) ? other.nids.filter(Boolean) : [];
          if (!curNids.includes(canonId)) {
            other.nids = [...curNids, canonId];
            changed = true;
          }
        }
        if (other.id === ('snote::' + n.id)) {
          const curNids = Array.isArray(other.nids) ? other.nids.filter(Boolean) : [];
          if (!curNids.includes(canonId)) {
            other.nids = [...curNids, canonId];
            changed = true;
          }
        }
      }
      for (const arrKey of ['files', 'events', 'reviews']) {
        if (Array.isArray(state[arrKey])) {
          for (const item of state[arrKey]) {
            if (item && item.nid === n.id) { item.nid = canonId; changed = true; }
          }
        }
      }
      if (n.learned && !canon.learned) { canon.learned = true; changed = true; }
      if ((Number(n.mastery) || 0) > (Number(canon.mastery) || 0)) { canon.mastery = n.mastery; changed = true; }
      const hasBody = typeof hasWrittenNote === 'function' ? hasWrittenNote(n) : Boolean(String(n.body || '').replace(/<[^>]+>/g, '').trim());
      if (hasBody) {
        n.nids = [canonId];
        n.tid = canon.tid || n.tid || '';
        changed = true;
      } else {
        toRemove.add(n.id);
        changed = true;
      }
    }
    if (toRemove.size) {
      state.notes = state.notes.filter(x => x && !toRemove.has(x.id));
    }
  }
  return changed;
}

function curriculumPanel() {
  return '<section class="card curriculum"><h2>Đề cương BSNT 2026</h2>'+
    syllabi.map(book=>{
      const lessons=S.notes.filter(n=>n.syllabusKey===book.key).sort((a,b)=>a.order-b.order);
      const file=S.files.find(f=>f.id==='bsnt26-'+book.key+'-pdf');
      if(!lessons.length&&!file)return '';
      return '<details><summary><strong>'+esc(book.name)+'</strong><small> · '+lessons.length+' bài</small></summary>'+
        (file?btn(ic('book')+' Mở đề cương PDF','file',file.id,'link'):'')+
        lessons.map(n=>'<div class="syllabus-lesson">'+btn(n.order+'. '+esc(n.name),'note',n.id,'lesson-name')+
          btn(ic('cal')+' Lên lịch học','linkCal',n.id,'lesson-plan')+'</div>').join('')+'</details>';
    }).join('')+'</section>';
}

let notesBook = 'ngoai';
let notesMode = 'syllabus';

function writingHeadings(book, lesson) {
  if (lesson.scope.length) return lesson.scope;
  if (book.key === 'gp') return lesson.group === 'Module Tim mạch'
    ? ['Vị trí và các thành phần cần nhận diện', 'Đường đi, liên quan và sơ đồ giải phẫu']
    : ['Vị trí, hình thể và các phần', 'Liên quan giải phẫu trên hình hoặc lát cắt'];
  if (book.key === 'hs') return ['Các chất và phản ứng chính', 'Sơ đồ quá trình và cơ chế điều hòa'];
  if (book.key === 'sl') return ['Chức năng cần giải thích', 'Trình tự cơ chế và các yếu tố điều hòa'];
  return ['Biểu hiện và dữ kiện nhận diện', 'Lập luận chẩn đoán', 'Nguyên tắc xử trí trong bài giảng'];
}

// Only upgrade an untouched outline. A learner’s edited text always takes precedence.
function prepareNoteBodies(state) {
  if (state.noteOutlineVersion === 4) return false;
  for (const book of syllabi) {
    for (const [index, lesson] of book.lessons.entries()) {
      const n = state.notes.find(x => x.syllabusKey === book.key && x.order === index+1);
      if (!n) continue;
      const page = (book.key==='san' && index===4 || book.key==='dt' && index===5) ? '1–2' : lesson.page;
      const title = '<p>Đề cương BSNT 2026 · '+esc(book.name)+' · Trang '+page+'</p>';
      const items = lesson.scope.length ? lesson.scope : [lesson.name];
      const original = title+'<h3>Nội dung ôn tập</h3><ul>'+items.map(t=>'<li>'+esc(t)+'</li>').join('')+'</ul>';
      if (n.body !== original) continue;
      n.body = original + '<h3>Dàn ý tự soạn</h3>' +
        writingHeadings(book, lesson).map(t=>'<p><strong>'+esc(t)+'</strong></p><p><br></p>').join('');
    }
  }
  state.noteOutlineVersion = 4;
  return true;
}

function outlineNotesPage() {
  const book = syllabi.find(b=>b.key===notesBook) || syllabi[0];
  const entries = S.notes.filter(n=>n.syllabusKey===book.key).sort((a,b)=>a.order-b.order);
  let lastGroup;
  const rows = entries.map(n=>{
    const lesson=book.lessons[n.order-1];
    const group = lesson?.group || '';
    const title = lastGroup!==group && group!=='Danh mục ôn tập' ? '<h3 class="outline-group">'+esc(group)+'</h3>' : '';
    lastGroup=group;
    const fc=(typeof filesForNote==='function'?filesForNote(n.id).length:0);return title+'<div class="syllabus-lesson">'+btn(n.order+'. '+esc(n.name)+(fc?'<span class="attach-count clip-meta">'+(typeof ic==='function'?ic('clip'):'')+' '+fc+'</span>':''),'note',n.id,'lesson-name')+
      '<div class="row">'+btn('Soạn bài','editNote',n.id,'link')+btn(ic('cal')+' Lên lịch học','linkCal',n.id,'lesson-plan')+'</div></div>';
  }).join('');
  const pdf=S.files.find(f=>f.id==='bsnt26-'+book.key+'-pdf');
  return '<div class="filters">'+syllabi.map(b=>btn(esc(b.name),'notesBook',b.key,'chip '+(book.key===b.key?'on':''))).join('')+
    '</div><section class="card"><div class="spread row"><h2>'+esc(book.name)+'</h2>'+
    (pdf?btn('Mở đề cương PDF','file',pdf.id,'link'):'')+'</div><small>'+entries.length+' bài theo thứ tự đề cương</small>'+
    (rows||empty('Chưa có bài soạn trong môn này.'))+'</section>';
}
