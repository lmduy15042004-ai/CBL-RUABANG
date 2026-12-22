// questions-module.js — Realtime Thắc mắc theo bài học, Lazy-Render Drawer & Unread Red Badge (v2.1.0)
'use strict';

const lessonQuestionsMap = new Map();
const userLessonReadsMap = new Map();
const openLessonDrawers = new Map(); // lessonId -> 'questions' | 'personal' | 'session' | 'quizzes' | 'files'
const expandedLessonBars = new Set(); // lessonIds whose action bar is expanded
const openPersonalPopdowns = new Set(); // 'lessonId::iconId' expanded author popdowns
const openQReplyBoxes = new Set(); // questionIds whose reply composer is open
const qReplyAuthorMap = new Map(); // questionId -> 'koi' | 'doraemon' | 'seiryu'
const qReplyDraftMap = new Map(); // questionId -> { text, links: [], images: [], linkFormOpen: false }

function getQReplyDraft(qId) {
  if (!qReplyDraftMap.has(qId)) {
    qReplyDraftMap.set(qId, { text: '', links: [], images: [], linkFormOpen: false });
  }
  return qReplyDraftMap.get(qId);
}
let questionsRealtimeChannel = null;
let questionsMissingTables = false;
let lastQuestionsSyncAt = '';

function readsStorageKey() {
  return 'co_ba_la_lesson_reads_' + (currentUser?.id || 'guest');
}

function loadLocalLessonReads() {
  userLessonReadsMap.clear();
  try {
    const raw = JSON.parse(localStorage.getItem(readsStorageKey()) || '{}');
    if (raw && typeof raw === 'object') {
      for (const [lid, ts] of Object.entries(raw)) {
        if (lid && ts) userLessonReadsMap.set(lid, String(ts));
      }
    }
  } catch {}
}

function saveLocalLessonReads() {
  try {
    const obj = {};
    for (const [lid, ts] of userLessonReadsMap.entries()) obj[lid] = ts;
    localStorage.setItem(readsStorageKey(), JSON.stringify(obj));
  } catch {}
}

function getLessonQuestions(lessonId) {
  return lessonQuestionsMap.get(lessonId) || [];
}

function getUnreadQuestionCount(lessonId) {
  const qs = getLessonQuestions(lessonId);
  if (!qs.length) return 0;
  const seenAt = userLessonReadsMap.get(lessonId) || '';
  const myId = currentUser?.id || '';
  let count = 0;
  for (const q of qs) {
    if (myId && q.author_id === myId) continue;
    if (!seenAt || (q.created_at && q.created_at > seenAt)) count++;
  }
  return count;
}

function upsertQuestionInMemory(q) {
  if (!q || !q.id || !q.lesson_id) return false;
  const list = lessonQuestionsMap.get(q.lesson_id) || [];
  const idx = list.findIndex(x => x.id === q.id);
  if (idx >= 0) {
    list[idx] = { ...list[idx], ...q };
  } else {
    list.push(q);
    list.sort((a, b) => String(a.created_at || '').localeCompare(String(b.created_at || '')));
  }
  lessonQuestionsMap.set(q.lesson_id, list);
  const ts = q.updated_at || q.created_at || '';
  if (ts && (!lastQuestionsSyncAt || ts > lastQuestionsSyncAt)) {
    lastQuestionsSyncAt = ts;
  }
  return idx < 0;
}

function removeQuestionFromMemory(id) {
  for (const [lid, list] of lessonQuestionsMap.entries()) {
    const idx = list.findIndex(x => x.id === id);
    if (idx >= 0) {
      list.splice(idx, 1);
      lessonQuestionsMap.set(lid, list);
      return lid;
    }
  }
  return '';
}

async function markLessonQuestionsRead(lessonId) {
  if (!lessonId) return;
  const nowIso = new Date().toISOString();
  userLessonReadsMap.set(lessonId, nowIso);
  saveLocalLessonReads();
  updateLessonBadgeOnly(lessonId);

  const client = getSbClient();
  if (!client || !currentUser || questionsMissingTables) return;
  try {
    await client
      .from('user_lesson_reads')
      .upsert({ user_id: currentUser.id, lesson_id: lessonId, last_seen_at: nowIso }, { onConflict: 'user_id,lesson_id' });
  } catch {}
}

async function syncQuestionsInitial() {
  loadLocalLessonReads();
  const client = getSbClient();
  if (!client || !currentUser) return;
  const scope = cloudSyncScope();
  try {
    const [qRes, rRes] = await Promise.all([
      client.from('lesson_questions').select('*').order('created_at', { ascending: true }).limit(2000),
      client.from('user_lesson_reads').select('lesson_id,last_seen_at').eq('user_id', currentUser.id)
    ]);
    if (cloudSyncScope() !== scope) return;
    if (qRes.error) {
      if (/relation.*lesson_questions|does not exist|schema cache|42P01/i.test(qRes.error.message || '')) {
        questionsMissingTables = true;
      }
      return;
    }
    questionsMissingTables = false;
    lessonQuestionsMap.clear();
    lastQuestionsSyncAt = '';
    for (const q of (qRes.data || [])) upsertQuestionInMemory(q);

    if (!rRes.error && Array.isArray(rRes.data)) {
      for (const r of rRes.data) {
        const localTs = userLessonReadsMap.get(r.lesson_id) || '';
        if (!localTs || (r.last_seen_at && r.last_seen_at > localTs)) {
          userLessonReadsMap.set(r.lesson_id, r.last_seen_at);
        }
      }
      saveLocalLessonReads();
    }
    refreshAllVisibleLessonBadges();
  } catch {}
}

async function syncQuestionsDelta() {
  const client = getSbClient();
  if (!client || !currentUser || questionsMissingTables) return;
  if (!lastQuestionsSyncAt) return syncQuestionsInitial();
  const scope = cloudSyncScope();
  try {
    const { data, error } = await client
      .from('lesson_questions')
      .select('*')
      .gt('updated_at', lastQuestionsSyncAt)
      .order('updated_at', { ascending: true });
    if (cloudSyncScope() !== scope) return;
    if (error) {
      if (/column.*updated_at|42703/i.test(error.message || '')) {
        return syncQuestionsInitial();
      }
      return;
    }
    if (!data || !data.length) return;
    const touchedLessons = new Set();
    for (const q of data) {
      upsertQuestionInMemory(q);
      touchedLessons.add(q.lesson_id);
    }
    for (const lid of touchedLessons) {
      if (openLessonDrawers.get(lid) === 'questions') {
        await markLessonQuestionsRead(lid);
      }
      updateLessonRowDom(lid);
    }
  } catch {}
}

function connectQuestionsStream(force = false) {
  const client = getSbClient();
  if (!client || !currentUser) return;
  if (!force && questionsRealtimeChannel && ['joined', 'joining'].includes(questionsRealtimeChannel.state)) return;
  if (questionsRealtimeChannel) {
    try { client.removeChannel(questionsRealtimeChannel); } catch {}
    questionsRealtimeChannel = null;
  }
  try {
    questionsRealtimeChannel = client
      .channel('cobala-lesson-questions')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'lesson_questions' }, payload => {
        const evType = payload.eventType;
        if (evType === 'INSERT' && payload.new) {
          const q = payload.new;
          upsertQuestionInMemory(q);
          const isMe = currentUser && q.author_id === currentUser.id;
          if (!isMe && openLessonDrawers.get(q.lesson_id) === 'questions') {
            markLessonQuestionsRead(q.lesson_id);
          }
          updateLessonRowDom(q.lesson_id);
        } else if (evType === 'UPDATE' && payload.new) {
          upsertQuestionInMemory(payload.new);
          updateLessonRowDom(payload.new.lesson_id);
        } else if (evType === 'DELETE' && payload.old) {
          const lid = payload.old.lesson_id || removeQuestionFromMemory(payload.old.id);
          if (payload.old.lesson_id) removeQuestionFromMemory(payload.old.id);
          if (lid) updateLessonRowDom(lid);
        }
      })
      .subscribe();
  } catch {}
}

async function addLessonQuestion(lessonId, content) {
  const txt = String(content || '').trim();
  if (!txt) return toast('Hãy nhập nội dung thắc mắc.');
  const client = getSbClient();
  if (!client || !currentUser) return toast('Hãy đăng nhập để gửi thắc mắc cho nhóm.');
  const q = {
    id: 'lq-' + uid(),
    lesson_id: lessonId,
    author_id: currentUser.id,
    author_name: getMemberName(),
    content: txt,
    is_resolved: false,
    created_at: new Date().toISOString()
  };
  upsertQuestionInMemory(q);
  await markLessonQuestionsRead(lessonId);
  updateLessonRowDom(lessonId);
  try {
    const { error } = await client.from('lesson_questions').insert(q);
    if (error) throw error;
    toast('Đã gửi thắc mắc!');
  } catch (err) {
    toast('Chưa lưu được lên Supabase: ' + (err?.message || 'kiểm tra đã chạy SQL mới chưa'));
  }
}

async function toggleLessonQuestionResolved(qId, lessonId) {
  const list = getLessonQuestions(lessonId);
  const q = list.find(x => x.id === qId);
  if (!q) return;
  q.is_resolved = !q.is_resolved;
  updateLessonRowDom(lessonId);
  const client = getSbClient();
  if (!client || !currentUser) return;
  try {
    await client.from('lesson_questions').update({ is_resolved: q.is_resolved }).eq('id', qId);
  } catch {}
}

function parseQuestionContent(raw) {
  const s = String(raw || '');
  const m = s.match(/\n?<!--CBL_ANSWERS:(\[[\s\S]*?\])-->\s*$/);
  if (!m) return { text: s, answers: [] };
  let answers = [];
  try {
    const arr = JSON.parse(m[1]);
    if (Array.isArray(arr)) {
      answers = arr.filter(x => x && (x.text || (Array.isArray(x.links) && x.links.length) || (Array.isArray(x.images) && x.images.length)));
    }
  } catch {}
  return { text: s.slice(0, m.index).trimEnd(), answers };
}

function serializeQuestionContent(text, answers) {
  const cleanText = String(text || '').trimEnd();
  const list = Array.isArray(answers)
    ? answers.filter(x => x && (x.text || (Array.isArray(x.links) && x.links.length) || (Array.isArray(x.images) && x.images.length)))
    : [];
  if (!list.length) return cleanText;
  return cleanText + '\n<!--CBL_ANSWERS:' + JSON.stringify(list) + '-->';
}

function formatAnswerTextWithLinks(text) {
  const safe = esc(text || '');
  return safe
    .replace(/(https?:\/\/[^\s<]+)/gi, '<a href="$1" target="_blank" rel="noopener">$1</a>')
    .replace(/\n/g, '<br>');
}

function defaultQReplyAuthorIcon() {
  try {
    const codeIco = localStorage.getItem('co_ba_la_member_icon');
    if (codeIco && ['koi', 'doraemon', 'seiryu'].includes(codeIco)) return codeIco;
  } catch {}
  const nm = typeof normalize === 'function' ? normalize(getMemberName()) : '';
  if (nm.includes('ca')) return 'koi';
  if (nm.includes('bi')) return 'doraemon';
  if (nm.includes('duy') || nm.includes('lmd')) return 'seiryu';
  return 'doraemon';
}

async function addLessonQuestionAnswer(qId, lessonId, iconId, answerText) {
  const draft = getQReplyDraft(qId);
  const txt = String(answerText != null ? answerText : (draft.text || '')).trim();
  const links = Array.isArray(draft.links) ? draft.links.filter(l => l && l.url) : [];
  const images = Array.isArray(draft.images) ? draft.images.filter(Boolean) : [];
  if (!txt && !links.length && !images.length) {
    return toast('Hãy nhập nội dung giải thích, gắn link phác đồ hoặc thêm hình ảnh.');
  }
  const list = getLessonQuestions(lessonId);
  const q = list.find(x => x.id === qId);
  if (!q) return;
  const meta = typeof personalIconMeta === 'function' ? personalIconMeta(iconId) : { id: iconId, label: iconId };
  const parsed = parseQuestionContent(q.content);
  const ansObj = {
    id: 'qa-' + uid(),
    iconId: meta.id,
    label: meta.label,
    text: txt,
    at: new Date().toISOString()
  };
  if (links.length) ansObj.links = links;
  if (images.length) ansObj.images = images;
  const nextAnswers = [...parsed.answers, ansObj];
  q.content = serializeQuestionContent(parsed.text, nextAnswers);
  q.is_resolved = true;
  qReplyDraftMap.delete(qId);
  openQReplyBoxes.delete(qId);
  updateLessonRowDom(lessonId);
  const client = getSbClient();
  if (!client || !currentUser) return toast('Đã lưu câu trả lời trên máy');
  try {
    const { error } = await client
      .from('lesson_questions')
      .update({ content: q.content, is_resolved: true })
      .eq('id', qId);
    if (error) throw error;
    toast('Đã gửi giải thích (' + meta.label + ')!');
  } catch (err) {
    toast('Chưa đồng bộ được lên nhóm: ' + (err?.message || 'lỗi mạng'));
  }
}

async function deleteLessonQuestionAnswer(qId, ansId, lessonId) {
  const list = getLessonQuestions(lessonId);
  const q = list.find(x => x.id === qId);
  if (!q) return;
  if (!confirm('Xóa câu trả lời giải thích này?')) return;
  const parsed = parseQuestionContent(q.content);
  const nextAnswers = parsed.answers.filter(a => a.id !== ansId);
  q.content = serializeQuestionContent(parsed.text, nextAnswers);
  updateLessonRowDom(lessonId);
  const client = getSbClient();
  if (!client || !currentUser) return;
  try {
    await client.from('lesson_questions').update({ content: q.content }).eq('id', qId);
    toast('Đã xóa câu trả lời');
  } catch {}
}

async function deleteLessonQuestion(qId, lessonId) {
  if (!confirm('Xóa thắc mắc này?')) return;
  removeQuestionFromMemory(qId);
  updateLessonRowDom(lessonId);
  const client = getSbClient();
  if (!client || !currentUser) return;
  try {
    await client.from('lesson_questions').delete().eq('id', qId);
    toast('Đã xóa thắc mắc');
  } catch {}
}

function fmtQuestionTime(iso) {
  if (!iso) return '';
  try {
    const d = new Date(iso);
    const dd = pad(d.getDate()) + '/' + pad(d.getMonth() + 1);
    const hm = pad(d.getHours()) + ':' + pad(d.getMinutes());
    return hm + ' · ' + dd;
  } catch { return ''; }
}

function renderLessonDrawerHtml(lessonId, tab) {
  const isEventQ = tab === 'questions' && String(lessonId || '').startsWith('event::');
  const n = isEventQ ? { id: lessonId } : note(lessonId);
  if (!n) return '';

  if (tab === 'questions') {
    const qs = getLessonQuestions(lessonId);
    const icons = typeof PERSONAL_ICONS !== 'undefined' ? PERSONAL_ICONS : [
      { id: 'koi', label: 'Cá' },
      { id: 'doraemon', label: 'Bi' },
      { id: 'seiryu', label: 'LMD' }
    ];
    const listHtml = qs.length
      ? '<div class="lib-q-list">' + qs.map(q => {
          const canDel = currentUser && q.author_id === currentUser.id;
          const parsed = parseQuestionContent(q.content);
          const isReplyOpen = openQReplyBoxes.has(q.id);
          const curIcon = qReplyAuthorMap.get(q.id) || defaultQReplyAuthorIcon();
          const ansHtml = parsed.answers.length
            ? '<div class="lib-q-answers">' + parsed.answers.map(ans => {
                const icoHtml = typeof personalIconSvg === 'function' ? personalIconSvg(ans.iconId) : '';
                const ansLinksHtml = Array.isArray(ans.links) && ans.links.length
                  ? '<div class="lib-q-ans-links">' + ans.links.map(lk =>
                      '<a class="lib-q-link-pill" href="' + esc(lk.url) + '" target="_blank" rel="noopener">🔗 ' + esc(lk.label || lk.url) + '</a>'
                    ).join('') + '</div>'
                  : '';
                const ansImgsHtml = Array.isArray(ans.images) && ans.images.length
                  ? '<div class="lib-q-ans-imgs">' + ans.images.map((src, idx) =>
                      '<img class="lib-q-ans-img" src="' + esc(src) + '" alt="Ảnh giải thích ' + (idx + 1) + '" data-a="zoomQImg" data-id="' + esc(q.id + '::' + ans.id + '::' + idx + '::' + lessonId) + '" title="Bấm để xem ảnh lớn">'
                    ).join('') + '</div>'
                  : '';
                return '<div class="lib-q-ans-item">' +
                  '<div class="lib-q-ans-head">' +
                    '<span class="lib-q-ans-author">' + icoHtml + '<b>' + esc(ans.label || 'Thành viên') + '</b></span>' +
                    '<small>' + fmtQuestionTime(ans.at) + '</small>' +
                    '<button type="button" class="lib-chip-del" data-a="delQAnswer" data-id="' + esc(q.id + '::' + ans.id + '::' + lessonId) + '" title="Xóa câu trả lời">✕</button>' +
                  '</div>' +
                  (ans.text ? '<p class="lib-q-ans-body">' + formatAnswerTextWithLinks(ans.text) + '</p>' : '') +
                  ansLinksHtml +
                  ansImgsHtml +
                '</div>';
              }).join('') + '</div>'
            : '';
          const draft = isReplyOpen ? getQReplyDraft(q.id) : null;
          const draftLinksHtml = draft && draft.links.length
            ? '<div class="lib-q-draft-links">' + draft.links.map((lk, idx) =>
                '<span class="qz-sel-chip"><span>🔗 ' + esc(lk.label || lk.url) + '</span><button type="button" data-a="delQReplyDraftLink" data-id="' + esc(q.id + '::' + idx + '::' + lessonId) + '" title="Bỏ link">×</button></span>'
              ).join('') + '</div>'
            : '';
          const draftImgsHtml = draft && draft.images.length
            ? '<div class="lib-q-draft-imgs">' + draft.images.map((src, idx) =>
                '<div class="lib-q-draft-thumb"><img src="' + esc(src) + '" alt="Ảnh đính kèm"><button type="button" data-a="delQReplyDraftImg" data-id="' + esc(q.id + '::' + idx + '::' + lessonId) + '" title="Bỏ ảnh">✕</button></div>'
              ).join('') + '</div>'
            : '';
          const draftLinkFormHtml = draft && draft.linkFormOpen
            ? '<div class="lib-q-link-form">' +
                '<input type="url" class="lib-q-link-url" data-q-link-url="' + esc(q.id) + '" placeholder="Dán link phác đồ / tài liệu (https://…)">' +
                '<input type="text" class="lib-q-link-label" data-q-link-label="' + esc(q.id) + '" placeholder="Tên hiển thị (vd: Phác đồ Từ Dũ)">' +
                '<button type="button" class="chip on" data-a="addQReplyLink" data-id="' + esc(q.id + '::' + lessonId) + '">Gắn link</button>' +
              '</div>'
            : '';
          const replyBoxHtml = isReplyOpen
            ? '<div class="lib-q-reply-box" data-q-reply-box="' + esc(q.id) + '">' +
                '<div class="lib-q-reply-authors">' +
                  '<small class="muted">Người trả lời:</small>' +
                  icons.map(ico => {
                    const disp = ico.id === 'doraemon' ? 'Bi (Doraemon)' : ico.label;
                    const icoHtml = typeof personalIconSvg === 'function' ? personalIconSvg(ico.id) : '';
                    return '<button type="button" class="chip lib-q-author-chip' + (curIcon === ico.id ? ' on' : '') + '" data-a="pickQReplyAuthor" data-id="' + esc(q.id + '::' + ico.id) + '">' +
                      icoHtml + '<span>' + esc(disp) + '</span>' +
                    '</button>';
                  }).join('') +
                  '<div class="lib-q-reply-tools">' +
                    '<button type="button" class="chip img-add-btn lib-q-tool-btn" data-a="pickQReplyImg" data-id="' + esc(q.id + '::' + lessonId) + '" title="Thêm hình minh họa / chụp phác đồ">' + ic('image') + '<span>Thêm ảnh</span></button>' +
                    '<button type="button" class="chip lib-q-tool-btn' + (draft?.linkFormOpen ? ' on' : '') + '" data-a="toggleQReplyLink" data-id="' + esc(q.id + '::' + lessonId) + '" title="Gắn link phác đồ / tài liệu">' + ic('link') + '<span>Link phác đồ</span></button>' +
                    '<input hidden style="display:none" type="file" accept="image/*" multiple data-q-reply-file="' + esc(q.id) + '" data-q-lesson="' + esc(lessonId) + '">' +
                  '</div>' +
                '</div>' +
                draftLinkFormHtml +
                draftLinksHtml +
                draftImgsHtml +
                '<div class="lib-q-reply-row">' +
                  '<textarea class="lib-q-reply-input" data-q-reply-input="' + esc(q.id) + '" data-q-lesson="' + esc(lessonId) + '" rows="2" placeholder="Nhập giải thích thắc mắc, dán link hoặc dán ảnh (Ctrl+V)…">' + esc(draft?.text || '') + '</textarea>' +
                  '<button type="button" class="primary lib-q-reply-send" data-a="sendQAnswer" data-id="' + esc(q.id + '::' + lessonId) + '">Gửi giải thích</button>' +
                '</div>' +
              '</div>'
            : '';
          return '<div class="lib-q-item' + (q.is_resolved ? ' is-resolved' : '') + '">' +
            '<div class="lib-q-head">' +
              '<b>' + esc(q.author_name || 'Thành viên') + '</b>' +
              '<small>' + fmtQuestionTime(q.created_at) + '</small>' +
              '<div class="lib-q-acts">' +
                '<button type="button" class="chip lib-q-reply-btn' + (isReplyOpen ? ' on' : '') + '" data-a="toggleQReply" data-id="' + esc(q.id + '::' + lessonId) + '" title="Trả lời / Giải thích thắc mắc">💬 Trả lời' + (parsed.answers.length ? ' (' + parsed.answers.length + ')' : '') + '</button>' +
                '<button type="button" class="chip lib-q-res-btn' + (q.is_resolved ? ' on' : '') + '" data-a="toggleQResolved" data-id="' + esc(q.id + '::' + lessonId) + '" title="Đánh dấu đã giải đáp">' + (q.is_resolved ? '✓ Đã giải đáp' : '○ Chưa giải đáp') + '</button>' +
                (canDel ? '<button type="button" class="lib-chip-del" data-a="delQItem" data-id="' + esc(q.id + '::' + lessonId) + '" title="Xóa thắc mắc">✕</button>' : '') +
              '</div>' +
            '</div>' +
            '<p class="lib-q-body">' + esc(parsed.text) + '</p>' +
            ansHtml +
            replyBoxHtml +
          '</div>';
        }).join('') + '</div>'
      : '<small class="muted" style="display:block;margin-bottom:8px">Chưa có thắc mắc nào cho bài này. Nhập câu hỏi bên dưới để cả nhóm cùng trao đổi.</small>';

    return '<div class="lib-drawer-inner">' +
      listHtml +
      '<div class="lib-q-compose">' +
        '<textarea rows="2" class="lib-q-input" data-q-input="' + esc(lessonId) + '" placeholder="Nhập thắc mắc (nhấn Enter để xuống dòng, Ctrl+Enter hoặc nút Gửi để đăng)…"></textarea>' +
        '<button type="button" class="primary lib-q-send" data-a="sendQItem" data-id="' + esc(lessonId) + '">Gửi</button>' +
      '</div>' +
    '</div>';
  }

  if (tab === 'personal' || tab === 'session') {
    const personalIds = new Set(
      (typeof personalNotesForLesson === 'function' ? personalNotesForLesson(lessonId) : []).map(x => x.note.id)
    );
    const extraLinked = (typeof extraNotesForLesson === 'function' ? extraNotesForLesson(lessonId) : [])
      .filter(en => !personalIds.has(en.id));
    const extraHtml = extraLinked.map(en =>
      '<div class="lib-drawer-row">' +
        '<button type="button" class="pi-chip" data-a="note" data-id="' + esc(en.id) + '">' +
          '<span>📄 ' + esc(en.name) + '</span>' +
        '</button>' +
        '<span class="badge">Liên kết</span>' +
        '<small class="muted">' + (en.updatedBy ? esc(en.updatedBy) + ' · ' : '') + fmt(en.updated) + '</small>' +
        '<div class="row" style="margin-left:auto;gap:4px">' +
          '<button type="button" class="icon-only-btn lib-mini-edit" data-a="editNote" data-id="' + esc(en.id) + '" title="Sửa bài soạn">' + ic('edit') + '</button>' +
        '</div>' +
      '</div>'
    ).join('');
    const slots = PERSONAL_ICONS.map(ico => {
      const list = typeof personalNotesForLessonByIcon === 'function'
        ? personalNotesForLessonByIcon(lessonId, ico.id)
        : (() => { const p = personalNoteFor(lessonId, ico.id); return p && hasWrittenNote(p) ? [p] : []; })();
      const fileList = typeof personalFilesForLessonByIcon === 'function'
        ? personalFilesForLessonByIcon(lessonId, ico.id)
        : [];
      const totalCount = list.length + fileList.length;
      if (!totalCount) {
        return '<button type="button" class="chip pi-add-pill" data-a="newPersonalNote" data-id="' + esc(lessonId + '::' + ico.id) + '">' +
          personalIconSvg(ico.id) + '<span>+ Viết bài (' + esc(ico.label) + ')</span>' +
        '</button>';
      }
      const popKey = lessonId + '::' + ico.id;
      const isPopOpen = openPersonalPopdowns.has(popKey);
      const latestDate = list[0]?.updated || fileList[0]?.updated || today();
      const listHtml = isPopOpen
        ? '<div class="lib-pi-popdown">' +
            list.map(pn =>
              '<div class="lib-pi-poprow">' +
                '<button type="button" class="lib-pi-poplink" data-a="note" data-id="' + esc(pn.id) + '" title="' + esc(pn.name) + '">' +
                  '<span>📄 ' + esc(pn.name) + '</span>' +
                  '<small class="muted">' + (pn.updatedBy ? esc(pn.updatedBy) + ' · ' : '') + fmt(pn.updated) + '</small>' +
                '</button>' +
                '<div class="row" style="gap:4px;flex-shrink:0">' +
                  '<button type="button" class="icon-only-btn lib-mini-edit" data-a="editNote" data-id="' + esc(pn.id) + '" title="Sửa bài">' + ic('edit') + '</button>' +
                  '<button type="button" class="icon-only-btn lib-mini-del" data-a="delNote" data-id="' + esc(pn.id) + '" title="Xóa bài">' + ic('trash') + '</button>' +
                '</div>' +
              '</div>'
            ).join('') +
            fileList.map(pf => {
              const canDelF = !pf.shared || canDeleteShared(pf);
              return '<div class="lib-pi-poprow">' +
                '<button type="button" class="lib-pi-poplink" data-a="file" data-id="' + esc(pf.id) + '" title="' + esc(pf.name) + '">' +
                  '<span class="clip-meta">' + ic('clip') + ' ' + esc(pf.name) + '</span>' +
                  '<small class="muted">' + (pf.uploadedBy ? esc(pf.uploadedBy) + ' · ' : '') + fmt(pf.updated) + '</small>' +
                '</button>' +
                '<div class="row" style="gap:4px;flex-shrink:0">' +
                  '<button type="button" class="icon-only-btn lib-mini-edit" data-a="editFile" data-id="' + esc(pf.id) + '" title="Phân loại / Sửa tệp">' + ic('edit') + '</button>' +
                  (canDelF ? '<button type="button" class="icon-only-btn lib-mini-del" data-a="' + (pf.shared ? 'delSharedFile' : 'delFile') + '" data-id="' + esc(pf.id) + '" title="Xóa tệp">' + ic('trash') + '</button>' : '') +
                '</div>' +
              '</div>';
            }).join('') +
          '</div>'
        : '';
      return '<div class="lib-pi-slot">' +
        '<div class="lib-drawer-row">' +
          '<button type="button" class="pi-chip ' + ico.cls + (isPopOpen ? ' is-open' : '') + '" data-a="togglePersonalAuthorPopdown" data-id="' + esc(popKey) + '" title="Bấm để mở danh sách bài soạn của ' + esc(ico.label) + '">' +
            personalIconSvg(ico.id) +
            '<span>' + esc(ico.label) + '</span>' +
            '<span class="pi-count-pill">' + totalCount + '</span>' +
            '<span class="lib-caret" aria-hidden="true">' + (isPopOpen ? '▴' : '▾') + '</span>' +
          '</button>' +
          '<button type="button" class="chip pi-add-extra" data-a="newPersonalNoteExtra" data-id="' + esc(popKey) + '" title="Tạo thêm bài soạn mới của ' + esc(ico.label) + '">+ Tạo thêm</button>' +
          '<small class="muted">' + totalCount + ' bài · mới nhất ' + fmt(latestDate) + '</small>' +
        '</div>' +
        listHtml +
      '</div>';
    }).join('');

    const snList = (typeof sessionNotesForLesson === 'function'
      ? sessionNotesForLesson(lessonId)
      : (typeof sessionNoteForLesson === 'function' && sessionNoteForLesson(lessonId) ? [sessionNoteForLesson(lessonId)] : [])
    ).filter(x => x && hasWrittenNote(x));
    const sFiles = typeof sessionFilesForLesson === 'function' ? sessionFilesForLesson(lessonId) : [];
    let sessionSlotHtml = '';
    if (snList.length || sFiles.length) {
      sessionSlotHtml = snList.map(sn => {
        const preview = String(sn.body || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 160);
        const convBtns = PERSONAL_ICONS.map(ico =>
          '<button type="button" class="chip pi-conv-btn ' + ico.cls + '" data-a="convertSessionToPersonal" data-id="' + esc(sn.id + '||' + lessonId + '||' + ico.id) + '" title="Chuyển thành bài soạn cá nhân của ' + esc(ico.label) + '">' +
            personalIconSvg(ico.id) + '<span>' + esc(ico.label) + '</span>' +
          '</button>'
        ).join('');
        return '<div class="lib-pi-slot lib-session-slot">' +
          '<div class="lib-drawer-row">' +
            '<span class="pi-chip pi-session-badge">📝 Tại buổi học</span>' +
            (sn.name && !String(sn.name).startsWith('Bài soạn buổi học ·') ? '<strong style="font-size:12.5px">' + esc(sn.name) + '</strong>' : '') +
            '<small class="muted">' + (sn.updatedBy ? esc(sn.updatedBy) + ' · ' : '') + fmt(sn.updated) + '</small>' +
            '<div class="row" style="margin-left:auto;gap:4px">' +
              '<button type="button" class="chip" data-a="note" data-id="' + esc(sn.id) + '">👁 Xem bài</button>' +
              '<button type="button" class="icon-only-btn lib-mini-edit" data-a="editNote" data-id="' + esc(sn.id) + '" title="Chỉnh sửa bài soạn tại buổi học">' + ic('edit') + '</button>' +
              '<button type="button" class="icon-only-btn lib-mini-del" data-a="delNote" data-id="' + esc(sn.id) + '" title="Xóa bài soạn tại buổi học">' + ic('trash') + '</button>' +
            '</div>' +
          '</div>' +
          (preview ? '<p class="muted lib-session-preview">' + esc(preview) + (preview.length >= 160 ? '…' : '') + '</p>' : '') +
          '<div class="lib-session-convert">' +
            '<small class="muted">Chuyển thành bài cá nhân:</small>' +
            convBtns +
          '</div>' +
        '</div>';
      }).join('') + sFiles.map(sf => {
        const canDelF = !sf.shared || canDeleteShared(sf);
        return '<div class="lib-pi-slot lib-session-slot">' +
          '<div class="lib-drawer-row">' +
            '<span class="pi-chip pi-session-badge">📝 Tại buổi học</span>' +
            '<strong class="clip-meta" style="font-size:12.5px">' + ic('clip') + ' ' + esc(sf.name) + '</strong>' +
            '<small class="muted">' + (sf.uploadedBy ? esc(sf.uploadedBy) + ' · ' : '') + fmt(sf.updated) + '</small>' +
            '<div class="row" style="margin-left:auto;gap:4px">' +
              '<button type="button" class="chip" data-a="file" data-id="' + esc(sf.id) + '">👁 Xem tệp</button>' +
              '<button type="button" class="icon-only-btn lib-mini-edit" data-a="editFile" data-id="' + esc(sf.id) + '" title="Phân loại / Sửa tệp">' + ic('edit') + '</button>' +
              (canDelF ? '<button type="button" class="icon-only-btn lib-mini-del" data-a="' + (sf.shared ? 'delSharedFile' : 'delFile') + '" data-id="' + esc(sf.id) + '" title="Xóa tệp">' + ic('trash') + '</button>' : '') +
            '</div>' +
          '</div>' +
        '</div>';
      }).join('');
    } else {
      sessionSlotHtml = '<button type="button" class="chip pi-add-pill" data-a="openSessionNote" data-id="' + esc(lessonId) + '">' +
        '<span>📝 + Viết bài (Tại buổi học)</span>' +
      '</button>';
    }

    return '<div class="lib-drawer-inner"><div class="lib-drawer-col">' + extraHtml + slots + sessionSlotHtml + '</div></div>';
  }

  if (tab === 'quizzes') {
    const linkedQuizzes = typeof quizzesForNote === 'function' ? quizzesForNote(lessonId) : [];
    const chips = linkedQuizzes.map(qz =>
      '<button type="button" class="lib-mini-file is-quiz-chip" data-a="quizOpen" data-id="' + esc(qz.id) + '" title="Mở làm bài: ' + esc(qz.title) + '">' +
        '<span>' + esc(qz.title) + '</span><small class="muted">(' + (qz.questions?.length || 0) + ' câu)</small>' +
      '</button>'
    ).join('');
    return '<div class="lib-drawer-inner">' +
      '<div class="lib-subpill-chips">' +
        (chips || '<small class="muted">Chưa có đề ôn tập gắn với bài này.</small>') +
        '<button type="button" class="chip" data-a="quizCreateForNote" data-id="' + esc(lessonId) + '">+ Tạo đề ôn tập</button>' +
      '</div>' +
    '</div>';
  }

  if (tab === 'files') {
    const attached = filesForNote(lessonId);
    const chips = attached.map(f => {
      const canDelF = !/^bsnt26-.*-pdf$/.test(String(f.id)) && (!f.shared || canDeleteShared(f));
      return '<span class="lib-mini-file-wrap">' +
        '<button type="button" class="lib-mini-file" data-a="file" data-id="' + esc(f.id) + '" title="' + esc(f.name) + '">' +
          docChipPrefix(f) + '<span>' + esc(f.name) + '</span>' +
        '</button>' +
        (canDelF ? '<button type="button" class="lib-chip-del" data-a="' + (f.shared ? 'delSharedFile' : 'delFile') + '" data-id="' + esc(f.id) + '" title="Xóa tệp">✕</button>' : '') +
      '</span>';
    }).join('');
    return '<div class="lib-drawer-inner">' +
      '<div class="lib-subpill-chips">' +
        (chips || '<small class="muted">Chưa có tài liệu tham khảo đính kèm.</small>') +
        '<button type="button" class="chip" data-a="uploadForNote" data-id="' + esc(lessonId) + '">+ Thêm tài liệu</button>' +
      '</div>' +
    '</div>';
  }

  return '';
}

function updateLessonBadgeOnly(lessonId) {
  const row = document.querySelector('.lib-lesson-item[data-lesson-id="' + CSS.escape(lessonId) + '"]');
  if (!row) return;
  const qs = getLessonQuestions(lessonId);
  const qCount = qs.length;
  const unresolved = qs.filter(q => !q.is_resolved).length;
  const unread = getUnreadQuestionCount(lessonId);
  const sn = typeof sessionNoteForLesson === 'function' ? sessionNoteForLesson(lessonId) : null;
  const hasSession = Boolean(sn && typeof hasWrittenNote === 'function' && hasWrittenNote(sn));
  row.classList.toggle('has-session', hasSession);
  row.classList.toggle('has-questions', qCount > 0);
  const sessPill = row.querySelector('[data-session-pill]');
  if (sessPill) sessPill.hidden = !hasSession;
  const topBubble = row.querySelector('[data-q-top-bubble]');
  if (topBubble) {
    topBubble.hidden = qCount <= 0;
    if (qCount > 0) {
      topBubble.textContent = '💬 ' + (unresolved > 0 ? (unresolved + ' thắc mắc') : (qCount + ' thắc mắc'));
    }
  }
  const qTabBtn = row.querySelector('[data-drawer-tab="questions"] > span:first-of-type');
  if (qTabBtn) {
    qTabBtn.textContent = 'Thắc mắc' + (qCount ? ' (' + qCount + ')' : '');
  }
  row.querySelectorAll('[data-q-badge]').forEach(badge => {
    badge.textContent = unread > 99 ? '99+' : String(unread);
    badge.hidden = unread <= 0;
  });
}

function refreshAllVisibleLessonBadges() {
  document.querySelectorAll('.lib-lesson-item[data-lesson-id]').forEach(row => {
    updateLessonBadgeOnly(row.dataset.lessonId);
  });
}

function renderLessonQuestionsPanelHtml(lessonId, titleText) {
  if (!lessonId) return '';
  const qs = getLessonQuestions(lessonId);
  const qCount = qs.length;
  const unresolved = qs.filter(q => !q.is_resolved).length;
  const heading = titleText || '💬 Thắc mắc bài học';
  const badge = qCount
    ? '<span class="badge">' + (unresolved > 0 ? unresolved + ' chưa giải đáp · ' : '') + qCount + ' câu</span>'
    : '<span class="badge">0 câu</span>';
  return '<div class="card lib-q-panel" data-q-panel="' + esc(lessonId) + '">' +
    '<div class="spread" style="align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:10px">' +
      '<h3 style="margin:0">' + heading + '</h3>' +
      badge +
    '</div>' +
    '<div class="lib-q-panel-body">' + renderLessonDrawerHtml(lessonId, 'questions') + '</div>' +
  '</div>';
}

function updateLessonRowDom(lessonId) {
  document.querySelectorAll('.lib-q-panel[data-q-panel="' + CSS.escape(lessonId) + '"]').forEach(panel => {
    const body = panel.querySelector('.lib-q-panel-body');
    if (body) body.innerHTML = renderLessonDrawerHtml(lessonId, 'questions');
    const qs = getLessonQuestions(lessonId);
    const qCount = qs.length;
    const unresolved = qs.filter(q => !q.is_resolved).length;
    const badge = panel.querySelector('.spread .badge');
    if (badge) {
      badge.textContent = qCount ? ((unresolved > 0 ? unresolved + ' chưa giải đáp · ' : '') + qCount + ' câu') : '0 câu';
    }
  });
  const row = document.querySelector('.lib-lesson-item[data-lesson-id="' + CSS.escape(lessonId) + '"]');
  if (!row) return;
  const activeTab = openLessonDrawers.get(lessonId) || '';
  if (activeTab) expandedLessonBars.add(lessonId);
  const isBarOpen = expandedLessonBars.has(lessonId);
  row.classList.toggle('is-bar-open', isBarOpen);

  let bar = row.querySelector('.lib-lesson-sub-bar');
  if (!isBarOpen) {
    if (bar) bar.remove();
  } else {
    if (!bar && typeof renderLessonBarHtml === 'function') {
      const nObj = typeof note === 'function' ? note(lessonId) : null;
      if (nObj) {
        bar = document.createElement('div');
        bar.className = 'lib-lesson-sub-bar';
        bar.innerHTML = renderLessonBarHtml(nObj);
        const drawerRef = row.querySelector('.lib-lesson-drawer');
        if (drawerRef) row.insertBefore(bar, drawerRef);
        else row.appendChild(bar);
      }
    }
    row.querySelectorAll('[data-drawer-tab]').forEach(btnEl => {
      btnEl.classList.toggle('is-open', btnEl.dataset.drawerTab === activeTab);
    });
  }

  updateLessonBadgeOnly(lessonId);

  let drawer = row.querySelector('.lib-lesson-drawer');
  if (!activeTab) {
    if (drawer) drawer.remove();
    return;
  }
  if (!drawer) {
    drawer = document.createElement('div');
    drawer.className = 'lib-lesson-drawer';
    row.appendChild(drawer);
  }
  drawer.innerHTML = renderLessonDrawerHtml(lessonId, activeTab);
}

function toggleLessonBar(lessonId) {
  if (!lessonId) return;
  if (expandedLessonBars.has(lessonId)) {
    expandedLessonBars.delete(lessonId);
    openLessonDrawers.delete(lessonId);
  } else {
    expandedLessonBars.add(lessonId);
  }
  updateLessonRowDom(lessonId);
}

function toggleLessonDrawer(lessonId, tab) {
  if (tab === 'session') tab = 'personal';
  const cur = openLessonDrawers.get(lessonId) || '';
  if (cur === tab) {
    openLessonDrawers.delete(lessonId);
  } else {
    expandedLessonBars.add(lessonId);
    openLessonDrawers.set(lessonId, tab);
    if (tab === 'questions') {
      markLessonQuestionsRead(lessonId);
    }
  }
  updateLessonRowDom(lessonId);
}

function togglePersonalAuthorPopdown(lessonId, iconId) {
  if (!lessonId || !iconId) return;
  const key = lessonId + '::' + iconId;
  if (openPersonalPopdowns.has(key)) openPersonalPopdowns.delete(key);
  else openPersonalPopdowns.add(key);
  updateLessonRowDom(lessonId);
}
