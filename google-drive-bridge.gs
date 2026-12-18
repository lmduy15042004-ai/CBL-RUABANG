/**
 * google-drive-bridge.gs — Cầu nối Google Drive cho web Cỏ Ba Lá (BSNT 2026) — v1.8.0
 *
 * Cải tiến tốc độ v1.8.0:
 * - Cache folderId theo CacheService (6 giờ) -> bỏ getFoldersByName() lặp lại mỗi file.
 * - Share ANYONE_WITH_LINK 1 lần trên thư mục -> file con tự kế thừa, giảm 1–2 lời gọi Drive API mỗi file.
 * - Nhận subFolderId từ client và trả về folderId để trình duyệt cache theo phiên.
 */

const DEFAULT_FOLDER_ID = '';
const BRIDGE_SECRET = '';

function jsonOut(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

function ensureFolderSharedOnce(folder, cache, cacheKey) {
  const shareKey = 'shr_' + cacheKey;
  if (cache && cache.get(shareKey) === '1') return true;
  try {
    folder.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
    if (cache) cache.put(shareKey, '1', 21600);
    return true;
  } catch (err) {
    return false;
  }
}

function getTargetFolder(folderId, subFolderName, subFolderId) {
  const directSubId = String(subFolderId || '').trim();
  if (directSubId) {
    try {
      return { folder: DriveApp.getFolderById(directSubId), shared: true };
    } catch (e) {}
  }
  const cache = CacheService.getScriptCache();
  const fid = String(folderId || DEFAULT_FOLDER_ID || '').trim();
  const sub = String(subFolderName || '').trim().replace(/[\\/:*?"<>|]/g, '-');
  const fullKey = 'fld_' + (fid || 'default') + '|' + sub;
  const cachedId = cache ? cache.get(fullKey) : null;
  if (cachedId) {
    try {
      const f = DriveApp.getFolderById(cachedId);
      const shared = cache.get('shr_' + cachedId) === '1';
      return { folder: f, shared: shared };
    } catch (e) {}
  }

  let root;
  if (fid) {
    root = DriveApp.getFolderById(fid);
  } else {
    const it = DriveApp.getFoldersByName('CoBaLa-TaiLieu');
    root = it.hasNext() ? it.next() : DriveApp.createFolder('CoBaLa-TaiLieu');
  }
  const target = sub
    ? (() => {
        const subIt = root.getFoldersByName(sub);
        return subIt.hasNext() ? subIt.next() : root.createFolder(sub);
      })()
    : root;

  const tid = target.getId();
  const shared = ensureFolderSharedOnce(target, cache, tid);
  if (cache) cache.put(fullKey, tid, 21600);
  return { folder: target, shared: shared };
}

function doGet() {
  return jsonOut({
    ok: true,
    service: 'Co Ba La Google Drive Bridge',
    version: '1.8.0'
  });
}

function doPost(e) {
  try {
    const raw = (e && e.postData && e.postData.contents) ? e.postData.contents : '{}';
    const data = JSON.parse(raw);

    if (BRIDGE_SECRET && String(data.secret || '') !== BRIDGE_SECRET) {
      return jsonOut({ ok: false, error: 'Sai mã bảo mật Google Drive Bridge.' });
    }

    const action = String(data.action || 'upload');

    if (action === 'ping') {
      const target = getTargetFolder(data.folderId, '', '');
      return jsonOut({
        ok: true,
        folderId: target.folder.getId(),
        folderName: target.folder.getName()
      });
    }

    if (action === 'delete') {
      const fileId = String(data.fileId || '').trim();
      if (!fileId) return jsonOut({ ok: false, error: 'Thiếu fileId.' });
      try {
        DriveApp.getFileById(fileId).setTrashed(true);
      } catch (err) {
        return jsonOut({ ok: false, error: 'Không xóa được trên Drive: ' + err.message });
      }
      return jsonOut({ ok: true, deleted: fileId });
    }

    if (action === 'upload') {
      const b64 = String(data.base64 || '');
      const fileName = String(data.fileName || ('tai-lieu-' + Date.now()));
      const mimeType = String(data.mimeType || 'application/octet-stream');
      if (!b64) return jsonOut({ ok: false, error: 'Không nhận được dữ liệu tệp.' });

      const bytes = Utilities.base64Decode(b64);
      const blob = Utilities.newBlob(bytes, mimeType, fileName);
      const target = getTargetFolder(data.folderId, data.subFolder || '', data.subFolderId || '');
      const folder = target.folder;
      const file = folder.createFile(blob);

      if (!target.shared || data.shareFile) {
        try {
          file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
        } catch (shareErr) {}
      }

      const id = file.getId();
      return jsonOut({
        ok: true,
        fileId: id,
        folderId: folder.getId(),
        name: file.getName(),
        size: file.getSize(),
        viewUrl: 'https://drive.google.com/file/d/' + id + '/view',
        previewUrl: 'https://drive.google.com/file/d/' + id + '/preview',
        downloadUrl: 'https://drive.google.com/uc?export=download&id=' + id
      });
    }

    return jsonOut({ ok: false, error: 'Hành động không hợp lệ: ' + action });
  } catch (err) {
    return jsonOut({ ok: false, error: err && err.message ? err.message : String(err) });
  }
}
