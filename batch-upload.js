// batch-upload.js — Tải lên nhiều tài liệu / cả thư mục cùng lúc, thay thế bản cũ (Update), xem trước tên tệp & sao chép thuộc tính
const BATCH_ALLOWED_EXT = new Set(['pdf', 'docx', 'pptx', 'png', 'jpg', 'jpeg']);
const BATCH_KIND_BY_EXT = { pdf: 'PDF', docx: 'Word', pptx: 'Slide', jpg: 'Hình ảnh', jpeg: 'Hình ảnh', png: 'Hình ảnh' };

function formatFileSize(bytes) {
  if (!bytes) return '0 KB';
  if (bytes >= 1024 * 1024) return (bytes / (1024 * 1024)).toFixed(1) + ' MB';
  return Math.max(1, Math.round(bytes / 1024)) + ' KB';
}

function getExistingLibraryFiles() {
  return [
    ...sharedFiles.map(f => ({ ...f, _isShared: true })),
    ...S.files.map(f => ({ ...f, _isShared: false }))
  ];
}

let _matchHayCache = { len: -1, map: new Map() };
function autoMatchLessonForFile(filename, defaultSid = '', filterTid = '') {
  const cleanName = normalize(filename.replace(/\.(pdf|docx|pptx|png|jpg|jpeg)$/i, '').replace(/[_-]+/g, ' '));
  const stop = new Set(['so', 'do', 'li', 'giai', 'ket', 'qua', 'noi', 'dung', 'tu', 'van', 'cho', 'tai', 'lieu', 'bai', 'giang', 'slide', 'chuong', 'for', 'student', 'version', 'the', 'and', 'cac', 'van', 'de', 'lien', 'quan', 'file', 'pdf', 'pptx', 'docx']);
  const tokens = cleanName.split(/\s+/).filter(w => w.length >= 2 && !stop.has(w));
  if (!tokens.length) return { sid: defaultSid || S.subjects[0]?.id || '', tid: filterTid || '', nid: '' };

  if (_matchHayCache.len !== S.notes.length) {
    _matchHayCache = { len: S.notes.length, map: new Map() };
  }
  let best = null;
  let bestScore = 0;

  for (const n of S.notes) {
    if (typeof isPersonalNote === 'function' && isPersonalNote(n)) continue;
    if (typeof isSessionNote === 'function' && isSessionNote(n)) continue;
    if (filterTid && (n.tid || '') !== filterTid) continue;
    let hay = _matchHayCache.map.get(n.id);
    if (hay === undefined) {
      // Match strictly against the lesson title so chapter-level files stay in the chapter instead of landing on the first lesson
      hay = normalize(n.name);
      _matchHayCache.map.set(n.id, hay);
    }
    let score = 0;
    for (const tk of tokens) {
      if (hay.includes(tk)) score += (tk.length >= 4 ? 3 : 1.5);
    }
    for (let i = 0; i < tokens.length - 1; i++) {
      if (hay.includes(tokens[i] + ' ' + tokens[i + 1])) score += 4;
    }
    if (defaultSid && n.sid === defaultSid) score += 1.5;
    if (score > bestScore) {
      bestScore = score;
      best = n;
    }
  }

  if (best && bestScore >= 4.5) {
    return { sid: best.sid, tid: best.tid || '', nid: best.id };
  }
  return { sid: defaultSid || S.subjects[0]?.id || '', tid: filterTid || '', nid: '' };
}

function autoMatchExistingFile(filename, sid = '') {
  const existing = getExistingLibraryFiles();
  if (!existing.length) return '';
  const clean = normalize(filename.replace(/\.(pdf|docx|pptx|png|jpg|jpeg)$/i, '').replace(/[_-]+/g, ' '));
  const tokens = clean.split(/\s+/).filter(w => w.length >= 2);
  if (!tokens.length) return '';

  let bestId = '';
  let bestScore = 0;
  for (const f of existing) {
    const fName = normalize((f.name || '').replace(/\.(pdf|docx|pptx|png|jpg|jpeg)$/i, '').replace(/[_-]+/g, ' '));
    let score = 0;
    if (fName === clean) score += 20;
    for (const tk of tokens) {
      if (fName.includes(tk)) score += (tk.length >= 4 ? 3 : 1.5);
    }
    for (let i = 0; i < tokens.length - 1; i++) {
      if (fName.includes(tokens[i] + ' ' + tokens[i + 1])) score += 4;
    }
    if (sid && f.sid === sid) score += 2;
    if (score > bestScore) {
      bestScore = score;
      bestId = f.id;
    }
  }
  return bestScore >= 4.5 ? bestId : '';
}

function computeFinalFileName(it) {
  const displayTitle = (it.title || '').trim().normalize('NFC');
  if (it.driveUrl) return displayTitle || 'Tài liệu Google Drive';
  if (!displayTitle) return it.file.name.normalize('NFC');
  return displayTitle.toLowerCase().endsWith('.' + it.ext) ? displayTitle : (displayTitle + '.' + it.ext);
}

function computePathPreview(it) {
  const subName = S.subjects.find(s => s.id === it.sid)?.name || 'Chưa chọn môn';
  const topName = it.tid ? topic(it.tid) : '';
  const noteName = it.nid ? (note(it.nid)?.name || '') : '';
  const parts = [subName, topName, noteName].filter(Boolean);
  const code = String(it.docCode || '').trim().replace(/^#+/, '').toUpperCase();
  return parts.join(' / ') + (code ? ' · #' + code : '');
}

function openBatchUploadModal(preset = {}) {
  if (!needSub()) return;
  const client = getSbClient();
  if (client && !currentUser) {
    toast('Hãy đăng nhập tài khoản thành viên để tải tài liệu lên nhóm.');
    return authModal('login');
  }

  const defaultSid = preset.sid || S.subjects[0]?.id || '';
  const defaultTid = preset.tid || '';
  const defaultNid = preset.nid || '';
  const catOpts = [...DOC_CATS.map(c => [c.id, c.full]), ['', 'Theo định dạng tệp (PDF/Slide/Word/Ảnh)']];
  let queue = []; // [{ uid, file, ext, title, sid, tid, nid, category, docCode, tags, manualCode, mode, replaceId }]
  let uploading = false;

  const gdriveReady = typeof isGDriveConfigured === 'function' && isGDriveConfigured();
  const driveBannerHtml = gdriveReady
    ? '<div class="spread row" style="padding:10px 14px;border-radius:12px;background:var(--pale);margin-bottom:10px"><span class="sync-pill">● Đang lưu tự động lên Google Drive nhóm (0 MB Supabase)</span><button type="button" class="chip" id="batchGDriveCfgBtn">⚙ Cấu hình Drive</button></div>'
    : '<div class="spread row" style="padding:10px 14px;border-radius:12px;background:var(--pale);margin-bottom:10px"><small class="muted">💡 Bật <b>Google Drive nhóm</b> để kéo thả tệp tự đẩy thẳng sang Drive (không tốn 1 GB Supabase), hoặc dán link Drive trực tiếp bên dưới.</small><button type="button" class="chip primary" id="batchGDriveCfgBtn">⚙ Gắn Google Drive</button></div>';

  modal(
    'Tải lên tài liệu & phân loại từng tệp',
    '<div class="batch-wrap">' +
      driveBannerHtml +
      '<div class="batch-drop" id="batchDropZone">' +
        '<div class="batch-drop-title">' + (gdriveReady ? '⬆ Kéo thả tệp để tự đẩy lên Google Drive nhóm, hoặc dán link Drive' : '⬆ Kéo thả nhiều tệp vào đây, chọn thư mục, hoặc dán link Google Drive') + '</div>' +
        '<small class="muted">Hỗ trợ PDF, Word (.docx), Slide (.pptx), Ảnh (PNG/JPG) · Đăng bởi: <b>' + esc(getMemberName()) + '</b></small>' +
        '<div class="row" style="justify-content:center;margin-top:10px;flex-wrap:wrap">' +
          '<button type="button" class="primary" id="batchPickFiles">+ Chọn nhiều tệp</button>' +
          '<button type="button" id="batchPickFolder">📁 Chọn cả thư mục</button>' +
          '<button type="button" id="batchToggleDriveLink">🔗 + Thêm link Google Drive</button>' +
        '</div>' +
        '<div id="batchDriveLinkBox" hidden style="margin-top:12px;text-align:left">' +
          '<label style="margin-bottom:4px">Dán 1 hoặc nhiều link Google Drive (mỗi dòng 1 link, hoặc dạng <code>Tên tài liệu | https://drive.google.com/...</code>)</label>' +
          '<textarea id="batchDriveLinksInput" rows="3" placeholder="Bài giảng Ung thư gan | https://drive.google.com/file/d/...\nhttps://drive.google.com/file/d/..."></textarea>' +
          '<div class="row" style="margin-top:6px;justify-content:flex-end">' +
            '<button type="button" class="chip" id="batchCancelDriveLinks">Đóng</button>' +
            '<button type="button" class="primary" id="batchAddDriveLinksBtn">+ Thêm vào hàng chờ</button>' +
          '</div>' +
        '</div>' +
        '<input hidden style="display:none" type="file" id="batchFilesInput" multiple accept=".pdf,.docx,.pptx,.png,.jpg,.jpeg">' +
        '<input hidden style="display:none" type="file" id="batchFolderInput" webkitdirectory directory multiple>' +
      '</div>' +
      UPLOAD_RULES_HTML +
      '<div class="batch-bar" id="batchSummaryBar" hidden>' +
        '<div class="row"><b id="batchCountText">0 tệp</b><span class="muted" id="batchStatusText"></span></div>' +
        '<div class="row">' +
          '<button type="button" class="chip" id="batchAutoMatchBtn">✨ Tự khớp bài học</button>' +
          '<button type="button" class="chip" id="batchClearBtn">Bỏ tất cả</button>' +
          '<button type="button" class="primary" id="batchStartBtn">⬆ Tải lên tất cả</button>' +
        '</div>' +
      '</div>' +
      '<div id="batchProgressBox" class="batch-progress" hidden></div>' +
      '<div id="batchQueueList" class="batch-queue"></div>' +
    '</div>'
  );
  dlg.classList.add('fullscreen-dialog');

  const dropZone = dlg.querySelector('#batchDropZone');
  const filesInput = dlg.querySelector('#batchFilesInput');
  const folderInput = dlg.querySelector('#batchFolderInput');
  const summaryBar = dlg.querySelector('#batchSummaryBar');
  const countText = dlg.querySelector('#batchCountText');
  const statusText = dlg.querySelector('#batchStatusText');
  const progressBox = dlg.querySelector('#batchProgressBox');
  const queueList = dlg.querySelector('#batchQueueList');
  const startBtn = dlg.querySelector('#batchStartBtn');

  function syncFromReplacedFile(it, oldId) {
    const existing = getExistingLibraryFiles();
    const oldF = existing.find(f => f.id === oldId);
    if (!oldF) return;
    if (oldF.sid) it.sid = oldF.sid;
    if (oldF.tid) it.tid = oldF.tid;
    if (oldF.nid) it.nid = oldF.nid;
    if (DOC_CATS.some(c => c.id === oldF.kind)) it.category = oldF.kind;
    const oldCode = extractCode(oldF);
    if (oldCode) {
      it.docCode = oldCode;
      it.manualCode = true;
    } else if (!it.manualCode) {
      it.docCode = suggestDocCode(it.sid, it.nid, it.category);
    }
    const cleanOldTags = String(oldF.tags || '').replace(/\s*\[?#[A-Za-z0-9_-]{2,24}\]?/g, '').trim();
    if (cleanOldTags && !it.tags.trim()) it.tags = cleanOldTags;
  }

  function addFilesToQueue(fileList) {
    let added = 0;
    let skipped = 0;
    for (const f of [...fileList]) {
      const ext = (f.name.split('.').pop() || '').toLowerCase();
      if (!BATCH_ALLOWED_EXT.has(ext)) {
        skipped++;
        continue;
      }
      if (queue.some(q => q.file.name === f.name && q.file.size === f.size)) continue;
      const cleanName = f.name.normalize('NFC');
      const baseTitle = cleanName.replace(/\.(pdf|docx|pptx|png|jpg|jpeg)$/i, '');
      const matched = defaultNid
        ? { sid: defaultSid, tid: defaultTid, nid: defaultNid }
        : autoMatchLessonForFile(cleanName, defaultSid);
      const initCat = 'Bộ môn';
      const initCode = suggestDocCode(matched.sid, matched.nid, initCat);
      const initMdConvert = ext === 'docx'
        ? ((typeof window !== 'undefined' && window.MarkItDownDocx) ? window.MarkItDownDocx.guessDocxPurpose(cleanName) : 'note')
        : 'none';
      queue.push({
        uid: 'bq-' + uid(),
        file: f,
        ext,
        title: baseTitle,
        sid: matched.sid,
        tid: matched.tid,
        nid: matched.nid,
        category: initCat,
        docCode: initCode,
        tags: '',
        manualCode: false,
        mode: 'new',
        replaceId: '',
        mdConvert: initMdConvert
      });
      added++;
    }
    if (added) toast('Đã thêm ' + added + ' tệp vào hàng chờ' + (skipped ? ' (bỏ qua ' + skipped + ' tệp không hỗ trợ)' : ''));
    else if (skipped) toast('Các tệp chọn không thuộc định dạng PDF, DOCX, PPTX, PNG hoặc JPG.');
    renderQueue();
  }

  function addDriveLinksToQueue(rawText) {
    const lines = String(rawText || '').split(/\r?\n/).map(s => s.trim()).filter(Boolean);
    let added = 0;
    for (const line of lines) {
      let title = '';
      let url = '';
      if (line.includes('|')) {
        const parts = line.split('|');
        title = parts[0].trim();
        url = parts.slice(1).join('|').trim();
      } else {
        const urlM = line.match(/https?:\/\/\S+/i);
        if (!urlM) continue;
        url = urlM[0].trim();
        title = line.replace(url, '').replace(/^[-–—:,\s]+|[-–—:,\s]+$/g, '').trim();
      }
      if (!url || !/^https?:\/\//i.test(url)) continue;
      if (queue.some(q => q.driveUrl === url)) continue;
      const driveId = typeof extractGDriveId === 'function' ? extractGDriveId(url) : '';
      const cleanUrl = typeof gdriveViewUrl === 'function' && driveId ? gdriveViewUrl(url) : url;
      const baseTitle = (title || ('Tài liệu Google Drive ' + (driveId ? driveId.slice(0, 6) : (queue.length + 1)))).normalize('NFC');
      const ext = typeof guessExtFromDriveUrl === 'function' ? guessExtFromDriveUrl(cleanUrl, baseTitle) : 'pdf';
      const matched = defaultNid
        ? { sid: defaultSid, tid: defaultTid, nid: defaultNid }
        : autoMatchLessonForFile(baseTitle, defaultSid);
      const initCat = 'Bộ môn';
      const initCode = suggestDocCode(matched.sid, matched.nid, initCat);
      queue.push({
        uid: 'bq-' + uid(),
        file: null,
        driveUrl: cleanUrl,
        driveId,
        ext,
        title: baseTitle,
        sid: matched.sid,
        tid: matched.tid,
        nid: matched.nid,
        category: initCat,
        docCode: initCode,
        tags: '',
        manualCode: false,
        mode: 'new',
        replaceId: ''
      });
      added++;
    }
    if (added) {
      toast('Đã thêm ' + added + ' link Google Drive vào hàng chờ!');
      renderQueue();
    } else {
      toast('Không tìm thấy link hợp lệ (bắt đầu bằng https://drive.google.com/...).');
    }
    return added;
  }

  function updateSummaryBar() {
    summaryBar.hidden = queue.length === 0;
    const matchedCount = queue.filter(it => it.nid).length;
    const updateCount = queue.filter(it => it.mode === 'update').length;
    countText.textContent = queue.length + ' tệp trong hàng chờ';
    statusText.textContent = matchedCount + '/' + queue.length + ' tệp đã gắn bài' + (updateCount ? ' · ' + updateCount + ' bản Update' : '');
    startBtn.textContent = '⬆ Tải lên tất cả (' + queue.length + ' tệp)';
    startBtn.disabled = uploading || queue.length === 0;
  }

  function buildCardHtml(it, idx, existingFiles, quickTags) {
    const topicsForSub = S.topics.filter(t => t.sid === it.sid);
    const notesForFilter = S.notes.filter(n => n.sid === it.sid && (!it.tid || (n.tid || '') === it.tid));
    let replaceOpts = [];
    if (it.mode === 'update') {
      const sameSubFiles = existingFiles.filter(f => f.sid === it.sid);
      const otherSubFiles = existingFiles.filter(f => f.sid !== it.sid);
      const orderedExisting = [...sameSubFiles, ...otherSubFiles];
      replaceOpts = [
        ['', '— Chọn tài liệu cũ cần thay thế —'],
        ...orderedExisting.map(f => {
          const code = extractCode(f);
          const subTag = S.subjects.find(s => s.id === f.sid)?.name?.split(' ')[0] || '';
          const label = (f.name || 'Không tên') + (code ? ' [#' + code + ']' : '') + (f.updated ? ' · ' + f.updated : '') + (subTag ? ' (' + subTag + ')' : '');
          return [f.id, label];
        })
      ];
    }

    const statusBadge = it.mode === 'update'
      ? (it.replaceId ? '<span class="q-badge q-disputed">↻ Thay thế bản cũ</span>' : '<span class="q-badge q-unsure">⚠ Chọn tệp cũ để Update</span>')
      : (it.nid ? '<span class="q-badge q-sure">✓ Đã gắn bài</span>' : '<span class="q-badge q-unsure">Chưa gắn bài cụ thể</span>');

    const replacedFile = it.mode === 'update' && it.replaceId ? existingFiles.find(f => f.id === it.replaceId) : null;
    const finalNamePreview = computeFinalFileName(it);
    const pathPreview = computePathPreview(it);

    return '<article class="batch-card" data-bidx="' + idx + '">' +
      '<div class="spread row batch-card-head">' +
        '<div class="row">' +
          '<span class="batch-ext">' + esc(it.driveUrl ? 'DRIVE' : it.ext.toUpperCase()) + '</span>' +
          '<div><b>' + esc(it.driveUrl ? it.title : it.file.name.normalize('NFC')) + '</b><small class="muted" style="display:block">' + (it.driveUrl ? ('🔗 Link Google Drive · ' + esc(it.driveUrl.slice(0, 56)) + (it.driveUrl.length > 56 ? '…' : '')) : (formatFileSize(it.file.size) + (gdriveReady ? ' · ☁ Đẩy sang Google Drive' : ''))) + '</small></div>' +
        '</div>' +
        '<div class="row">' +
          statusBadge +
          '<button type="button" class="link" data-bact="remove" data-bidx="' + idx + '" title="Xóa khỏi hàng chờ">✕</button>' +
        '</div>' +
      '</div>' +
      '<div class="batch-grid">' +
        '<label>Tên hiển thị của tài liệu<input type="text" data-bfield="title" data-bidx="' + idx + '" value="' + esc(it.title) + '"></label>' +
        '<label>Phân loại nguồn<select data-bfield="category" data-bidx="' + idx + '">' + opts(catOpts, it.category) + '</select></label>' +
        '<label>Môn học<select data-bfield="sid" data-bidx="' + idx + '">' + opts(pairs(S.subjects), it.sid) + '</select></label>' +
        '<label>Chủ đề / Chương<select data-bfield="tid" data-bidx="' + idx + '">' + opts([['', 'Tất cả chủ đề'], ...pairs(topicsForSub)], it.tid) + '</select></label>' +
        '<label class="batch-span2">Gắn vào bài học / bài soạn<select data-bfield="nid" data-bidx="' + idx + '">' + opts([['', '— Chưa gắn bài cụ thể —'], ...pairs(notesForFilter)], it.nid) + '</select></label>' +
        '<label>Mã tài liệu (#Mã)<div class="code-input-row"><input type="text" data-bfield="docCode" data-bidx="' + idx + '" value="' + esc(it.docCode) + '" placeholder="SAN-75-BM"><button type="button" class="chip" data-bact="regenCode" data-bidx="' + idx + '" title="Tự sinh mã">⚡</button></div></label>' +
        '<label>Từ khóa / Tags bổ sung<input type="text" data-bfield="tags" data-bidx="' + idx + '" value="' + esc(it.tags) + '" placeholder="vd: TBL 2026-2027, ĐHYD"></label>' +
        (it.ext === 'docx' && !it.driveUrl
          ? '<label class="batch-span2">✨ MarkItDown (.md) — tự động chuyển tệp Word sau khi tải lên<select data-bfield="mdConvert" data-bidx="' + idx + '">' +
              opts([
                ['note', '→ Chuyển thành Bài soạn (giữ nguyên định dạng Word)'],
                ['quiz', '→ Chuyển thành Đề ôn tập (giao diện đánh đề trên web)'],
                ['none', 'Chỉ lưu tệp Word trong Thư viện']
              ], it.mdConvert || 'note') +
            '</select></label>'
          : '') +
      '</div>' +
      '<div class="batch-qtags">' +
        '<span class="muted" style="font-size:12px">Tag nhanh:</span>' +
        quickTags.map(t =>
          '<button type="button" class="chip qtag-chip ' + (typeof hasTagInList === 'function' && hasTagInList(it.tags, t) ? 'on' : '') + '" data-bact="toggleQTag" data-bidx="' + idx + '" data-qtag="' + esc(t) + '">' + esc(t) + '</button>'
        ).join('') +
      '</div>' +
      '<div class="batch-mode-box">' +
        '<div class="batch-mode-grid">' +
          '<label>Lần đầu / Update' +
            '<select data-bfield="mode" data-bidx="' + idx + '">' +
              opts([['new', 'Lần đầu (Tải lên tài liệu mới)'], ['update', 'Update (Thay thế bản cũ đã có)']], it.mode) +
            '</select>' +
          '</label>' +
          (it.mode === 'update'
            ? '<label>Chọn tài liệu cũ cần thay thế' +
                '<select data-bfield="replaceId" data-bidx="' + idx + '">' + opts(replaceOpts, it.replaceId) + '</select>' +
              '</label>'
            : '<div class="batch-mode-hint muted">Lần đầu: tạo tài liệu mới trong Thư viện. Chọn <b>Update</b> khi có bản mới (vd: TBL 2027-2028) để ghi đè trực tiếp bản cũ mà không cần xóa thủ công.</div>') +
        '</div>' +
        (it.mode === 'update' && replacedFile
          ? '<div class="batch-replace-note">↻ Khi tải lên, tệp mới này sẽ thay thế trực tiếp <b>' + esc(replacedFile.name) + '</b> (cập nhật ngày ' + esc(replacedFile.updated || '—') + ').</div>'
          : '') +
      '</div>' +
      '<div class="batch-preview-box">' +
        '<div class="spread row" style="margin-bottom:6px">' +
          '<span class="batch-preview-label">📄 TÊN TỆP SẼ LƯU</span>' +
          '<button type="button" class="chip" data-bact="focusTitle" data-bidx="' + idx + '">✏️ Sửa tên</button>' +
        '</div>' +
        '<div class="batch-preview-name" data-bpreview-name="' + idx + '">' + esc(finalNamePreview) + '</div>' +
        '<div class="batch-preview-path" data-bpreview-path="' + idx + '">📁 ' + esc(pathPreview) + '</div>' +
      '</div>' +
      '<div class="spread row batch-card-foot">' +
        '<button type="button" class="chip" data-bact="applyAll" data-bidx="' + idx + '" title="Sao chép Môn học, Chủ đề, Phân loại, Lần đầu/Update và Tags sang tất cả các tệp khác">📋 Dùng thuộc tính này cho các tệp khác</button>' +
        '<small class="muted">Ngày upload được ghi tự động (' + esc(today()) + ')</small>' +
      '</div>' +
    '</article>';
  }

  function renderCard(idx) {
    const it = queue[idx];
    const oldEl = queueList.querySelector('article.batch-card[data-bidx="' + idx + '"]');
    if (!it || !oldEl) return renderQueue();
    const existingFiles = it.mode === 'update' ? getExistingLibraryFiles() : [];
    const quickTags = typeof getQuickDocTags === 'function' ? getQuickDocTags().slice(0, 10) : [];
    const tmp = document.createElement('div');
    tmp.innerHTML = buildCardHtml(it, idx, existingFiles, quickTags);
    if (tmp.firstElementChild) oldEl.replaceWith(tmp.firstElementChild);
    updateSummaryBar();
  }

  function renderQueue() {
    updateSummaryBar();
    if (!queue.length) {
      queueList.innerHTML = '<p class="empty" style="text-align:center">Chưa có tệp nào. Chọn nhiều tệp hoặc cả thư mục ở khung trên để bắt đầu phân loại nhanh.</p>';
      return;
    }
    const existingFiles = queue.some(it => it.mode === 'update') ? getExistingLibraryFiles() : [];
    const quickTags = typeof getQuickDocTags === 'function' ? getQuickDocTags().slice(0, 10) : [];
    queueList.innerHTML = queue.map((it, idx) => buildCardHtml(it, idx, existingFiles, quickTags)).join('');
  }

  // Event delegation for per-card edits
  queueList.addEventListener('change', ev => {
    const el = ev.target.closest('[data-bfield]');
    if (!el) return;
    const idx = Number(el.dataset.bidx);
    const field = el.dataset.bfield;
    const it = queue[idx];
    if (!it) return;
    it[field] = el.value;

    if (field === 'sid') {
      it.tid = '';
      it.nid = '';
      if (!it.manualCode) it.docCode = suggestDocCode(it.sid, it.nid, it.category);
      renderCard(idx);
    } else if (field === 'tid') {
      if (it.nid) {
        const linked = note(it.nid);
        if (!linked || (it.tid && linked.tid !== it.tid)) it.nid = '';
      }
      if (!it.manualCode) it.docCode = suggestDocCode(it.sid, it.nid, it.category);
      renderCard(idx);
    } else if (field === 'nid') {
      const linked = note(it.nid);
      if (linked && linked.tid) it.tid = linked.tid;
      if (!it.manualCode) it.docCode = suggestDocCode(it.sid, it.nid, it.category);
      renderCard(idx);
    } else if (field === 'category') {
      if (!it.manualCode) it.docCode = suggestDocCode(it.sid, it.nid, it.category);
      renderCard(idx);
    } else if (field === 'mode') {
      if (it.mode === 'update') {
        if (!it.replaceId) {
          const bestOld = autoMatchExistingFile(it.title + '.' + it.ext, it.sid);
          if (bestOld) {
            it.replaceId = bestOld;
            syncFromReplacedFile(it, bestOld);
          }
        }
      } else {
        it.replaceId = '';
      }
      renderCard(idx);
    } else if (field === 'replaceId') {
      if (it.replaceId) syncFromReplacedFile(it, it.replaceId);
      renderCard(idx);
    }
  });

  queueList.addEventListener('input', ev => {
    const el = ev.target.closest('[data-bfield]');
    if (!el) return;
    const idx = Number(el.dataset.bidx);
    const field = el.dataset.bfield;
    const it = queue[idx];
    if (!it) return;
    it[field] = el.value;
    if (field === 'docCode') it.manualCode = Boolean(el.value.trim());

    // Live update filename & path preview without re-rendering input focus
    const nameEl = queueList.querySelector('[data-bpreview-name="' + idx + '"]');
    if (nameEl) nameEl.textContent = computeFinalFileName(it);
    const pathEl = queueList.querySelector('[data-bpreview-path="' + idx + '"]');
    if (pathEl) pathEl.textContent = '📁 ' + computePathPreview(it);
  });

  queueList.addEventListener('click', ev => {
    const b = ev.target.closest('[data-bact]');
    if (!b) return;
    const idx = Number(b.dataset.bidx);
    const act = b.dataset.bact;
    const it = queue[idx];
    if (!it) return;

    if (act === 'remove') {
      queue.splice(idx, 1);
      renderQueue();
    } else if (act === 'regenCode') {
      it.manualCode = false;
      it.docCode = suggestDocCode(it.sid, it.nid, it.category);
      renderCard(idx);
    } else if (act === 'focusTitle') {
      const inp = queueList.querySelector('input[data-bfield="title"][data-bidx="' + idx + '"]');
      if (inp) {
        inp.focus();
        inp.select();
      }
    } else if (act === 'toggleQTag') {
      const tag = b.dataset.qtag || '';
      if (tag && typeof toggleTagInList === 'function') {
        it.tags = toggleTagInList(it.tags, tag);
        renderCard(idx);
      }
    } else if (act === 'applyAll') {
      if (queue.length < 2) {
        toast('Hiện chỉ có 1 tệp trong hàng chờ.');
        return;
      }
      for (let i = 0; i < queue.length; i++) {
        if (i === idx) continue;
        const other = queue[i];
        const sidChanged = other.sid !== it.sid;
        const tidChanged = it.tid && other.tid !== it.tid;
        other.sid = it.sid;
        if (it.tid) other.tid = it.tid;

        // Giữ bài học hợp lệ nếu đã khớp đúng môn/chương; nếu không thì tự khớp trong môn/chương đó hoặc dùng bài của tệp nguồn
        const curNote = other.nid ? note(other.nid) : null;
        const curValid = curNote && curNote.sid === other.sid && (!other.tid || (curNote.tid || '') === other.tid);
        if (!curValid || sidChanged || tidChanged) {
          const re = autoMatchLessonForFile(other.title + '.' + other.ext, other.sid, other.tid);
          if (re.nid && re.sid === other.sid) {
            other.nid = re.nid;
            if (re.tid) other.tid = re.tid;
          } else if (it.nid) {
            other.nid = it.nid;
          } else {
            other.nid = '';
          }
        }

        other.category = it.category;
        other.mode = it.mode;
        if (other.mode === 'update') {
          if (!other.replaceId) {
            other.replaceId = autoMatchExistingFile(other.title + '.' + other.ext, other.sid);
          }
        } else {
          other.replaceId = '';
        }
        if (it.tags.trim()) other.tags = it.tags;
        other.manualCode = false;
        other.docCode = suggestDocCode(other.sid, other.nid, other.category);
      }
      renderQueue();
      toast('Đã sao chép thuộc tính cho toàn bộ ' + (queue.length - 1) + ' tệp còn lại!');
    }
  });

  // Pickers, Drive Link Box & Drag-and-Drop
  const gdCfgBtn = dlg.querySelector('#batchGDriveCfgBtn');
  if (gdCfgBtn && typeof gdriveConfigForm === 'function') {
    gdCfgBtn.onclick = () => gdriveConfigForm();
  }
  const driveLinkBox = dlg.querySelector('#batchDriveLinkBox');
  const driveLinksInp = dlg.querySelector('#batchDriveLinksInput');
  const toggleDriveBtn = dlg.querySelector('#batchToggleDriveLink');
  if (toggleDriveBtn && driveLinkBox) {
    toggleDriveBtn.onclick = () => {
      driveLinkBox.hidden = !driveLinkBox.hidden;
      if (!driveLinkBox.hidden) driveLinksInp?.focus();
    };
  }
  const cancelDriveBtn = dlg.querySelector('#batchCancelDriveLinks');
  if (cancelDriveBtn && driveLinkBox) {
    cancelDriveBtn.onclick = () => { driveLinkBox.hidden = true; };
  }
  const addDriveBtn = dlg.querySelector('#batchAddDriveLinksBtn');
  if (addDriveBtn && driveLinksInp) {
    addDriveBtn.onclick = () => {
      if (addDriveLinksToQueue(driveLinksInp.value) > 0) {
        driveLinksInp.value = '';
        if (driveLinkBox) driveLinkBox.hidden = true;
      }
    };
  }

  dlg.querySelector('#batchPickFiles').onclick = () => filesInput.click();
  dlg.querySelector('#batchPickFolder').onclick = () => folderInput.click();
  filesInput.onchange = e => { addFilesToQueue(e.target.files); e.target.value = ''; };
  folderInput.onchange = e => { addFilesToQueue(e.target.files); e.target.value = ''; };

  dropZone.addEventListener('dragover', e => { e.preventDefault(); dropZone.classList.add('dragover'); });
  dropZone.addEventListener('dragleave', () => dropZone.classList.remove('dragover'));
  dropZone.addEventListener('drop', e => {
    e.preventDefault();
    dropZone.classList.remove('dragover');
    if (e.dataTransfer?.files?.length) addFilesToQueue(e.dataTransfer.files);
  });

  dlg.querySelector('#batchAutoMatchBtn').onclick = () => {
    let matched = 0;
    for (const it of queue) {
      const m = autoMatchLessonForFile(it.title + '.' + it.ext, it.sid);
      if (m.nid) {
        it.sid = m.sid;
        it.tid = m.tid;
        it.nid = m.nid;
        it.manualCode = false;
        it.docCode = suggestDocCode(it.sid, it.nid, it.category);
        matched++;
      }
    }
    renderQueue();
    toast('Đã tự động khớp bài học cho ' + matched + '/' + queue.length + ' tệp!');
  };

  dlg.querySelector('#batchClearBtn').onclick = () => {
    queue = [];
    renderQueue();
  };

  // Batch Upload & Update Execution
  startBtn.onclick = async () => {
    if (uploading || !queue.length) return;
    const missingUpdateTarget = queue.find(it => it.mode === 'update' && !it.replaceId);
    if (missingUpdateTarget) {
      toast('Vui lòng chọn tài liệu cũ cần thay thế cho tệp "' + missingUpdateTarget.title + '" (hoặc chuyển về Lần đầu).');
      return;
    }

    uploading = true;
    startBtn.disabled = true;
    progressBox.hidden = false;

    const who = getMemberName();
    const cfg = getSbConfig();
    const useGDrive = typeof isGDriveConfigured === 'function' && isGDriveConfigured();
    const total = queue.length;
    const CONCURRENCY = Math.min(useGDrive ? 3 : 4, total);
    let okNew = 0;
    let okUpd = 0;
    let okMdNotes = 0;
    let okMdQuizzes = 0;
    let lastCreatedQuizId = '';
    let lastCreatedNoteId = '';
    let failList = [];
    const mdTasks = [];
    let nextIdx = 0;
    let doneCount = 0;

    function updateProgress(label, activeName) {
      const pct = Math.min(100, Math.round((doneCount * 100) / Math.max(1, total)));
      progressBox.innerHTML = '<b>' + label + ' (' + doneCount + '/' + total + ' · ' + CONCURRENCY + ' luồng song song):</b> ' + esc(activeName) + progress(pct);
    }

    async function processUploadItem(i) {
      const it = queue[i];
      const finalName = computeFinalFileName(it);
      const cleanCode = String(it.docCode || '').trim().replace(/^#+/, '').toUpperCase();
      const rawTags = String(it.tags || '').trim();
      const mergedTags = cleanCode ? (rawTags ? (rawTags + ' [#' + cleanCode + ']') : '[#' + cleanCode + ']') : rawTags;
      const finalKind = it.category || BATCH_KIND_BY_EXT[it.ext] || 'Tài liệu tham khảo';
      const isUpdate = it.mode === 'update' && Boolean(it.replaceId);
      const subName = S.subjects.find(s => s.id === it.sid)?.name || '';
      const uploadTargetLabel = it.driveUrl ? 'Đang lưu link Drive' : (useGDrive ? 'Đang đẩy lên Google Drive' : (isUpdate ? 'Đang cập nhật' : 'Đang tải lên'));
      updateProgress(uploadTargetLabel, finalName);

      async function resolveStoragePayload(prefix) {
        if (it.driveUrl) {
          const did = it.driveId || (typeof extractGDriveId === 'function' ? extractGDriveId(it.driveUrl) : '');
          return {
            storagePath: did ? ('gdrive:' + did) : ('gdrive-link:' + uid()),
            publicUrl: it.driveUrl,
            size: 0
          };
        }
        if (useGDrive && typeof uploadFileToGDrive === 'function') {
          return await uploadFileToGDrive(it.file, finalName, subName);
        }
        const path = currentUser.id + '/' + prefix + '-' + uid() + '.' + it.ext;
        const { error: upErr } = await client.storage.from(cfg.bucket).upload(path, it.file, {
          contentType: it.file.type || 'application/octet-stream',
          upsert: false
        });
        if (upErr) throw upErr;
        const { data: pub } = client.storage.from(cfg.bucket).getPublicUrl(path);
        return { storagePath: path, publicUrl: pub.publicUrl, size: it.file.size };
      }

      try {
        if (isUpdate) {
          const oldShared = sharedFiles.find(x => x.id === it.replaceId);
          const oldLocalIdx = S.files.findIndex(x => x.id === it.replaceId);

          if (oldShared && client && currentUser) {
            const uploaded = await resolveStoragePayload('upd');
            const patch = {
              name: finalName,
              storage_path: uploaded.storagePath,
              public_url: uploaded.publicUrl,
              doc_code: cleanCode,
              size: uploaded.size,
              sid: it.sid,
              tid: it.tid || '',
              nid: it.nid || '',
              kind: finalKind,
              ext: it.ext,
              tags: mergedTags,
              uploaded_by: who,
              updated: today()
            };
            let { data: dbRow, error: dbErr } = await client.from('shared_files').update(patch).eq('id', oldShared.id).select().single();
            if (dbErr && /column.*(doc_code)/i.test(dbErr.message || '')) {
              const { doc_code, ...fallbackPatch } = patch;
              const retry = await client.from('shared_files').update(fallbackPatch).eq('id', oldShared.id).select().single();
              dbRow = retry.data;
              dbErr = retry.error;
            }
            if (dbErr) throw dbErr;

            if (oldShared.storagePath && oldShared.storagePath !== uploaded.storagePath) {
              if (oldShared.storagePath.startsWith('gdrive:')) {
                if (typeof deleteGDriveFile === 'function') deleteGDriveFile(oldShared.storagePath).catch(() => {});
              } else {
                client.storage.from(cfg.bucket).remove([oldShared.storagePath]).catch(() => {});
              }
            }

            const mapped = mapSbRow(dbRow || { ...oldShared, ...patch });
            const idxInArr = sharedFiles.findIndex(x => x.id === oldShared.id);
            if (idxInArr >= 0) sharedFiles[idxInArr] = mapped;
            else sharedFiles.unshift(mapped);
            sharedOnline = true;
            okUpd++;
          } else if (oldLocalIdx >= 0) {
            if (it.driveUrl) {
              S.files[oldLocalIdx] = {
                ...S.files[oldLocalIdx],
                name: finalName,
                publicUrl: it.driveUrl,
                storagePath: it.driveId ? ('gdrive:' + it.driveId) : 'gdrive-link',
                sid: it.sid,
                tid: it.tid || '',
                nid: it.nid || '',
                kind: finalKind,
                ext: it.ext,
                docCode: cleanCode,
                tags: mergedTags,
                uploadedBy: who,
                updated: today()
              };
            } else {
              const localObj = await fileObj(it.file, it.sid, it.tid, it.nid, it.category);
              S.files[oldLocalIdx] = {
                ...localObj,
                id: S.files[oldLocalIdx].id,
                name: finalName,
                docCode: cleanCode,
                tags: mergedTags,
                uploadedBy: who,
                updated: today()
              };
            }
            okUpd++;
          } else {
            throw new Error('Không tìm thấy tài liệu cũ để thay thế');
          }
        } else {
          if (client && currentUser) {
            const fileId = 'shared-' + uid();
            const uploaded = await resolveStoragePayload(fileId);
            const fullRow = {
              id: fileId,
              user_id: currentUser.id,
              name: finalName,
              storage_path: uploaded.storagePath,
              public_url: uploaded.publicUrl,
              cover_url: '',
              doc_code: cleanCode,
              size: uploaded.size,
              sid: it.sid,
              tid: it.tid || '',
              nid: it.nid || '',
              kind: finalKind,
              ext: it.ext,
              tags: mergedTags,
              uploaded_by: who,
              updated: today()
            };
            let { data: dbRow, error: dbErr } = await client.from('shared_files').insert(fullRow).select().single();
            if (dbErr && /column.*(cover_url|doc_code)/i.test(dbErr.message || '')) {
              const { cover_url, doc_code, ...fallbackRow } = fullRow;
              const retry = await client.from('shared_files').insert(fallbackRow).select().single();
              dbRow = retry.data;
              dbErr = retry.error;
            }
            if (dbErr) throw dbErr;
            const mapped = mapSbRow(dbRow || fullRow);
            if (!sharedFiles.some(x => x.id === mapped.id)) sharedFiles.unshift(mapped);
            sharedOnline = true;
          } else {
            if (it.driveUrl) {
              S.files.push({
                id: uid(),
                name: finalName,
                publicUrl: it.driveUrl,
                storagePath: it.driveId ? ('gdrive:' + it.driveId) : 'gdrive-link',
                sid: it.sid,
                tid: it.tid || '',
                nid: it.nid || '',
                kind: finalKind,
                ext: it.ext,
                docCode: cleanCode,
                tags: mergedTags,
                uploadedBy: who,
                updated: today()
              });
            } else {
              const localObj = await fileObj(it.file, it.sid, it.tid, it.nid, it.category);
              S.files.push({ ...localObj, name: finalName, docCode: cleanCode, tags: mergedTags, uploadedBy: who });
            }
          }
          okNew++;
        }

        if (it.ext === 'docx' && it.file && !it.driveUrl && (it.mdConvert === 'note' || it.mdConvert === 'quiz')) {
          mdTasks.push({ it, finalName, rawTags });
        }
      } catch (err) {
        failList.push(finalName + ' (' + (err?.message || 'lỗi') + ')');
      } finally {
        doneCount++;
        updateProgress(uploadTargetLabel, finalName);
      }
    }

    const workers = Array.from({ length: CONCURRENCY }, async () => {
      while (true) {
        const idx = nextIdx++;
        if (idx >= total) break;
        await processUploadItem(idx);
      }
    });
    await Promise.all(workers);

    // Defer MarkItDown conversions until all Drive/Supabase uploads finish
    for (let m = 0; m < mdTasks.length; m++) {
      const { it, finalName, rawTags } = mdTasks[m];
      try {
        if (it.mdConvert === 'quiz' && typeof autoConvertDocxToQuiz === 'function') {
          progressBox.innerHTML = '<b>✨ MarkItDown đang chuyển thành đề ôn tập (' + (m + 1) + '/' + mdTasks.length + '):</b> ' + esc(finalName);
          const qz = await autoConvertDocxToQuiz(it.file, {
            sid: it.sid,
            tid: it.tid || '',
            nid: it.nid || '',
            title: it.title || finalName.replace(/\.docx$/i, ''),
            tags: rawTags
          });
          if (qz) {
            okMdQuizzes++;
            lastCreatedQuizId = qz.id;
          }
        } else if (typeof window !== 'undefined' && window.MarkItDownDocx) {
          progressBox.innerHTML = '<b>✨ MarkItDown đang chuyển thành bài soạn (' + (m + 1) + '/' + mdTasks.length + '):</b> ' + esc(finalName);
          const ab = await it.file.arrayBuffer();
          const mdRes = await window.MarkItDownDocx.convertDocxToBlocks(ab, {
            uploadImage: typeof uploadNoteImageFile === 'function' ? uploadNoteImageFile : null
          });
          const bodyHtml = typeof blocksToHtml === 'function' ? blocksToHtml(mdRes.blocks) : '';
          const cleanTitle = (it.title || finalName.replace(/\.docx$/i, '')).normalize('NFC');
          const linkedNote = it.nid ? note(it.nid) : null;
          let targetNote = null;
          if (linkedNote && !linkedNote.body) {
            linkedNote.blocks = mdRes.blocks;
            linkedNote.body = bodyHtml;
            if (mdRes.markdown) linkedNote.markdown = mdRes.markdown;
            linkedNote.updated = today();
            linkedNote.updatedBy = who;
            linkedNote.updatedAtMs = Date.now();
            targetNote = linkedNote;
          } else {
            targetNote = {
              id: uid(),
              sid: it.sid || S.subjects[0]?.id || '',
              tid: it.tid || '',
              nids: it.nid ? [it.nid] : [],
              name: cleanTitle,
              tags: [rawTags, 'MarkItDown .md'].filter(Boolean).join(', '),
              body: bodyHtml,
              blocks: mdRes.blocks,
              ...(mdRes.markdown ? { markdown: mdRes.markdown } : {}),
              created: today(),
              updated: today(),
              updatedBy: who,
              updatedAtMs: Date.now(),
              step: 0,
              mastery: 0,
              due: ''
            };
            S.notes.push(targetNote);
          }
          if (client && currentUser && typeof pushNoteToCloud === 'function') {
            await pushNoteToCloud(targetNote, true);
          }
          okMdNotes++;
          lastCreatedNoteId = targetNote.id;
        }
      } catch (mdErr) {
        console.warn('MarkItDown auto-convert skipped:', mdErr);
      }
    }

    if (!client || !currentUser || S.files.length) await persist();
    uploading = false;
    const totalOk = okNew + okUpd;

    if (failList.length) {
      progressBox.innerHTML = '<b>Hoàn tất ' + totalOk + '/' + queue.length + ' tệp.</b> Lỗi: ' + esc(failList.join('; '));
      startBtn.disabled = false;
      toast('Đã xử lý ' + totalOk + ' tệp, có ' + failList.length + ' tệp bị lỗi.');
    } else {
      dlg.close();
      const parts = [];
      if (okNew) parts.push('tải mới ' + okNew + ' tệp');
      if (okUpd) parts.push('cập nhật thay thế ' + okUpd + ' tệp');
      if (okMdNotes) parts.push('chuyển ' + okMdNotes + ' bài soạn MarkItDown');
      if (okMdQuizzes) parts.push('tạo ' + okMdQuizzes + ' đề ôn tập trên web');
      const summaryMsg = 'Đã ' + parts.join(' · ') + '!';
      if (okMdQuizzes === 1 && okMdNotes === 0 && lastCreatedQuizId && typeof quizState !== 'undefined') {
        quizState.activeId = lastCreatedQuizId;
        quizState.mode = 'take';
        quizState.qIdx = 0;
        go('review');
        toast(summaryMsg);
      } else {
        if (okMdNotes === 1 && okMdQuizzes === 0 && lastCreatedNoteId) {
          activeNote = lastCreatedNoteId;
          libTab = 'notes';
        }
        render();
        if (typeof askSyncAfterSave === 'function') askSyncAfterSave(summaryMsg);
        else toast(summaryMsg);
      }
    }
  };

  renderQueue();
}
