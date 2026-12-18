// gdrive-bridge.js — Tích hợp đẩy tệp tự động lên Google Drive nhóm & xem trước trực tiếp (Cách 3)
const GDRIVE_MAX_DIRECT_BYTES = 35 * 1024 * 1024; // ~35 MB (giới hạn payload 50 MB của Apps Script sau khi mã hóa Base64)

function extractGDriveFolderId(input) {
  const s = String(input || '').trim();
  if (!s || s.includes('@')) return '';
  const m = s.match(/\/folders\/([a-zA-Z0-9_-]{10,})/) || s.match(/[?&]id=([a-zA-Z0-9_-]{10,})/);
  if (m) return m[1];
  return /^[a-zA-Z0-9_-]{15,80}$/.test(s) ? s : '';
}

function extractGDriveId(url) {
  const s = String(url || '').trim();
  if (!s) return '';
  const patterns = [
    /\/file\/d\/([a-zA-Z0-9_-]{10,})/,
    /\/document\/d\/([a-zA-Z0-9_-]{10,})/,
    /\/presentation\/d\/([a-zA-Z0-9_-]{10,})/,
    /\/spreadsheets\/d\/([a-zA-Z0-9_-]{10,})/,
    /\/folders\/([a-zA-Z0-9_-]{10,})/,
    /[?&]id=([a-zA-Z0-9_-]{10,})/
  ];
  for (const re of patterns) {
    const m = s.match(re);
    if (m) return m[1];
  }
  return '';
}

function isGDriveUrl(url) {
  return /^https?:\/\/(drive|docs)\.google\.com\//i.test(String(url || '').trim());
}

function isGDriveStoredFile(f) {
  if (!f) return false;
  return String(f.storagePath || '').startsWith('gdrive:') || isGDriveUrl(f.publicUrl);
}

function gdrivePreviewUrl(url) {
  const s = String(url || '').trim();
  const id = extractGDriveId(s);
  if (!id) return s;
  if (/\/folders\//i.test(s)) return 'https://drive.google.com/embeddedfolderview?id=' + id + '#list';
  if (/docs\.google\.com\/document\//i.test(s)) return 'https://docs.google.com/document/d/' + id + '/preview';
  if (/docs\.google\.com\/presentation\//i.test(s)) return 'https://docs.google.com/presentation/d/' + id + '/preview';
  if (/docs\.google\.com\/spreadsheets\//i.test(s)) return 'https://docs.google.com/spreadsheets/d/' + id + '/preview';
  return 'https://drive.google.com/file/d/' + id + '/preview';
}

function gdriveViewUrl(url) {
  const s = String(url || '').trim();
  const id = extractGDriveId(s);
  if (!id) return s;
  if (/\/folders\//i.test(s)) return 'https://drive.google.com/drive/folders/' + id;
  if (/docs\.google\.com\/(document|presentation|spreadsheets)\//i.test(s)) return s;
  return 'https://drive.google.com/file/d/' + id + '/view';
}

function gdriveDownloadUrl(url) {
  const s = String(url || '').trim();
  const id = extractGDriveId(s);
  if (!id || /\/folders\//i.test(s)) return s;
  if (/docs\.google\.com\/document\//i.test(s)) return 'https://docs.google.com/document/d/' + id + '/export?format=pdf';
  if (/docs\.google\.com\/presentation\//i.test(s)) return 'https://docs.google.com/presentation/d/' + id + '/export/pdf';
  if (/docs\.google\.com\/spreadsheets\//i.test(s)) return 'https://docs.google.com/spreadsheets/d/' + id + '/export?format=xlsx';
  return 'https://drive.google.com/uc?export=download&id=' + id;
}

function guessExtFromDriveUrl(url, fallbackName = '') {
  const nameExt = String(fallbackName || '').split('.').pop().toLowerCase();
  if (['pdf', 'docx', 'pptx', 'png', 'jpg', 'jpeg', 'xlsx'].includes(nameExt)) return nameExt;
  const s = String(url || '');
  if (/\/folders\//i.test(s)) return 'drive';
  if (/docs\.google\.com\/document\//i.test(s)) return 'docx';
  if (/docs\.google\.com\/presentation\//i.test(s)) return 'pptx';
  if (/docs\.google\.com\/spreadsheets\//i.test(s)) return 'xlsx';
  return 'pdf';
}

function getGDriveConfig() {
  let localCfg = null;
  try { localCfg = JSON.parse(localStorage.getItem('co_ba_la_gdrive_cfg') || 'null'); } catch {}
  const base = window.CO_BA_LA_GDRIVE || {};
  return {
    scriptUrl: String(localCfg?.scriptUrl || base.scriptUrl || '').trim(),
    folderId: extractGDriveFolderId(localCfg?.folderId || base.folderId || ''),
    secret: String(localCfg?.secret || base.secret || '').trim()
  };
}

function isGDriveConfigured(cfg = getGDriveConfig()) {
  return Boolean(cfg.scriptUrl && /^https:\/\/script\.google\.com\/macros\/s\/.+\/exec/i.test(cfg.scriptUrl));
}

function fileToBase64Raw(file) {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => {
      const res = String(r.result || '');
      const idx = res.indexOf(',');
      resolve(idx >= 0 ? res.slice(idx + 1) : res);
    };
    r.onerror = () => reject(r.error || new Error('Không đọc được tệp'));
    r.readAsDataURL(file);
  });
}

async function callGDriveBridge(payload, customCfg = null) {
  const cfg = customCfg || getGDriveConfig();
  if (!isGDriveConfigured(cfg)) {
    throw new Error('Chưa cấu hình Google Drive Web App URL (https://script.google.com/macros/s/.../exec).');
  }
  const body = JSON.stringify({
    ...payload,
    folderId: payload.folderId !== undefined ? payload.folderId : cfg.folderId,
    secret: payload.secret !== undefined ? payload.secret : cfg.secret
  });
  // Dùng text/plain để tránh CORS preflight (OPTIONS) trên Google Apps Script Web App
  const res = await fetch(cfg.scriptUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body,
    redirect: 'follow'
  });
  const text = await res.text();
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error('Google Apps Script không trả về JSON (hãy kiểm tra quyền triển khai "Anyone / Bất kỳ ai").');
  }
  if (!data || !data.ok) {
    throw new Error(data?.error || 'Lỗi không xác định từ Google Drive Bridge.');
  }
  return data;
}

const gdriveSubFolderCache = new Map();

async function uploadFileToGDrive(file, finalName, subFolderName = '') {
  if (file.size > GDRIVE_MAX_DIRECT_BYTES) {
    throw new Error('Tệp lớn hơn 35 MB. Hãy tải tệp lên Google Drive rồi dùng nút "🔗 + Thêm link Google Drive" ngay trong cửa sổ này.');
  }
  const base64 = await fileToBase64Raw(file);
  const subKey = String(subFolderName || '').trim();
  const cachedFolderId = subKey ? (gdriveSubFolderCache.get(subKey) || '') : '';
  const res = await callGDriveBridge({
    action: 'upload',
    fileName: finalName || file.name.normalize('NFC'),
    mimeType: file.type || 'application/octet-stream',
    subFolder: subKey,
    ...(cachedFolderId ? { subFolderId: cachedFolderId } : {}),
    base64
  });
  if (subKey && res.folderId) gdriveSubFolderCache.set(subKey, res.folderId);
  return {
    fileId: res.fileId,
    folderId: res.folderId || cachedFolderId,
    storagePath: 'gdrive:' + res.fileId,
    publicUrl: res.viewUrl || ('https://drive.google.com/file/d/' + res.fileId + '/view'),
    size: res.size || file.size
  };
}

async function deleteGDriveFile(storagePath) {
  const sp = String(storagePath || '');
  if (!sp.startsWith('gdrive:')) return;
  const fileId = sp.slice('gdrive:'.length).trim();
  if (!fileId || !isGDriveConfigured()) return;
  try {
    await callGDriveBridge({ action: 'delete', fileId });
  } catch {}
}

function gdriveConfigForm() {
  const cfg = getGDriveConfig();
  form(
    'Cấu hình Google Drive nhóm (Cách 3)',
    '<p class="muted" style="margin-bottom:10px">Khi kết nối xong, mọi tệp PDF/Slide/Word bạn kéo thả trên web sẽ <b>tự đẩy thẳng lên Google Drive của nhóm</b> (0 MB Supabase Storage) và tự động lưu link + xem trước trực tiếp ngay trong Thư viện.</p>' +
    field('1. Web App URL (Google Apps Script)', 'scriptUrl', cfg.scriptUrl, 'url', false) +
    field('2. Link hoặc ID thư mục Google Drive chung (tùy chọn)', 'folderId', cfg.folderId, 'text', false) +
    field('3. Mã bảo mật (để trống nếu không đặt trong Apps Script)', 'secret', cfg.secret, 'password', false) +
    '<div class="row" style="margin:8px 0 12px">' +
      '<button type="button" class="chip" id="gdTestBtn">🧪 Kiểm tra kết nối Drive</button>' +
      '<button type="button" class="chip" id="gdCopyCodeBtn">📋 Copy mã Google Apps Script</button>' +
      '<span id="gdTestMsg" class="muted" style="font-size:12px"></span>' +
    '</div>' +
    '<details class="upload-rules-box"><summary>📖 Hướng dẫn cài đặt 1 lần duy nhất (3 phút)</summary><div class="rules-mini">' +
      '<div><b>Bước 1:</b> Mở <a href="https://script.google.com" target="_blank" rel="noopener">script.google.com</a> bằng Gmail lưu tài liệu của nhóm → bấm <b>Dự án mới</b>.</div>' +
      '<div><b>Bước 2:</b> Bấm nút <b>📋 Copy mã Google Apps Script</b> ở trên, xóa code mẫu rồi dán vào → bấm <b>Ctrl+S</b>.</div>' +
      '<div><b>Bước 3:</b> Bấm <b>Triển khai (Deploy)</b> → <b>Tùy chọn triển khai mới</b> → Loại: <b>Ứng dụng web</b> → Thực thi dưới dạng: <b>Tôi</b> → Người có quyền truy cập: <b>Bất kỳ ai (Anyone)</b> → Triển khai & cấp quyền.</div>' +
      '<div><b>Bước 4:</b> Copy <b>URL ứng dụng web</b> (đuôi <code>/exec</code>) dán vào ô số 1 ở trên và bấm <b>Lưu</b>. (Muốn cả nhóm tự có sẵn không cần dán lại: dán URL đó vào <code>window.CO_BA_LA_GDRIVE</code> trong file <code>supabase-config.js</code>).</div>' +
    '</div></details>',
    async v => {
      const nextCfg = {
        scriptUrl: String(v.scriptUrl || '').trim(),
        folderId: extractGDriveFolderId(v.folderId || ''),
        secret: String(v.secret || '').trim()
      };
      if (nextCfg.scriptUrl && !/^https:\/\/script\.google\.com\/macros\/s\/.+\/exec/i.test(nextCfg.scriptUrl)) {
        throw new Error('URL chưa đúng định dạng Google Apps Script Web App (phải bắt đầu bằng https://script.google.com/macros/s/... và kết thúc bằng /exec).');
      }
      try { localStorage.setItem('co_ba_la_gdrive_cfg', JSON.stringify(nextCfg)); } catch {}
      dlg.close();
      render();
      toast(nextCfg.scriptUrl ? 'Đã lưu cấu hình Google Drive nhóm!' : 'Đã tắt Google Drive Bridge (quay về mặc định).');
    },
    'Lưu cấu hình Drive'
  );

  const f = dlg.querySelector('form');
  const testBtn = f?.querySelector('#gdTestBtn');
  const copyBtn = f?.querySelector('#gdCopyCodeBtn');
  const msgEl = f?.querySelector('#gdTestMsg');

  if (testBtn) {
    testBtn.onclick = async () => {
      const testCfg = {
        scriptUrl: String(f.elements.scriptUrl?.value || '').trim(),
        folderId: extractGDriveFolderId(f.elements.folderId?.value || ''),
        secret: String(f.elements.secret?.value || '').trim()
      };
      if (msgEl) msgEl.textContent = 'Đang kiểm tra kết nối…';
      testBtn.disabled = true;
      try {
        const res = await callGDriveBridge({ action: 'ping' }, testCfg);
        if (msgEl) msgEl.textContent = '✓ Kết nối thành công! Thư mục: ' + (res.folderName || res.folderId);
        toast('Kết nối Google Drive thành công: ' + (res.folderName || 'OK'));
      } catch (err) {
        if (msgEl) msgEl.textContent = '✕ ' + (err?.message || 'Lỗi kết nối');
        toast(err?.message || 'Không kết nối được Google Drive');
      } finally {
        testBtn.disabled = false;
      }
    };
  }

  if (copyBtn) {
    copyBtn.onclick = async () => {
      try {
        const res = await fetch('google-drive-bridge.gs?t=' + Date.now());
        if (!res.ok) throw new Error('Không tải được file mẫu google-drive-bridge.gs');
        const code = await res.text();
        await navigator.clipboard.writeText(code);
        toast('Đã copy toàn bộ mã Google Apps Script! Hãy dán vào script.google.com.');
      } catch (err) {
        toast(err?.message || 'Không copy được mã — bạn có thể mở file google-drive-bridge.gs trong kho GitHub.');
      }
    };
  }
}
