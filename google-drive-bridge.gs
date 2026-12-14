/**
 * google-drive-bridge.gs — Cầu nối Google Drive cho web Cỏ Ba Lá (BSNT 2026)
 *
 * CÁCH CÀI ĐẶT (chỉ làm 1 lần trên tài khoản Google Drive của nhóm):
 * 1. Vào https://script.google.com -> bấm "Dự án mới" (New project).
 * 2. Xóa code mẫu, dán toàn bộ file này vào và nhấn Ctrl+S để lưu.
 * 3. (Tùy chọn) Dán ID thư mục Drive chung vào DEFAULT_FOLDER_ID bên dưới.
 * 4. Bấm "Triển khai" (Deploy) -> "Tùy chọn triển khai mới" (New deployment):
 *    - Loại: "Ứng dụng web" (Web app)
 *    - Thực thi dưới dạng (Execute as): "Tôi" (Me)
 *    - Người có quyền truy cập (Who has access): "Bất kỳ ai" (Anyone)
 * 5. Bấm Triển khai -> Cấp quyền truy cập Drive -> Copy "URL ứng dụng web" (.../exec)
 *    rồi dán vào mục Cài đặt -> Cấu hình Google Drive trên web Cỏ Ba Lá
 *    (hoặc lưu vào file supabase-config.js để cả nhóm dùng chung tự động).
 */

const DEFAULT_FOLDER_ID = ''; // Tùy chọn: ID thư mục Google Drive mặc định của nhóm
const BRIDGE_SECRET = '';     // Tùy chọn: mật khẩu chung nếu muốn giới hạn người upload

function jsonOut(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

function getTargetFolder(folderId, subFolderName) {
  let root;
  const fid = String(folderId || DEFAULT_FOLDER_ID || '').trim();
  if (fid) {
    root = DriveApp.getFolderById(fid);
  } else {
    const it = DriveApp.getFoldersByName('CoBaLa-TaiLieu');
    root = it.hasNext() ? it.next() : DriveApp.createFolder('CoBaLa-TaiLieu');
  }
  const sub = String(subFolderName || '').trim().replace(/[\\/:*?"<>|]/g, '-');
  if (!sub) return root;
  const subIt = root.getFoldersByName(sub);
  return subIt.hasNext() ? subIt.next() : root.createFolder(sub);
}

function doGet() {
  return jsonOut({
    ok: true,
    service: 'Co Ba La Google Drive Bridge',
    version: '1.7.0'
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
      const folder = getTargetFolder(data.folderId, '');
      return jsonOut({
        ok: true,
        folderId: folder.getId(),
        folderName: folder.getName()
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
      const folder = getTargetFolder(data.folderId, data.subFolder || '');
      const file = folder.createFile(blob);

      try {
        file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
      } catch (shareErr) {
        // Một số tài khoản Workspace tổ chức khóa ANYONE_WITH_LINK; vẫn giữ file bình thường
      }

      const id = file.getId();
      return jsonOut({
        ok: true,
        fileId: id,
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
