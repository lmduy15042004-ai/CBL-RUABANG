#!/usr/bin/env python3
"""
backend/markitdown_server.py
Zero-extra-framework HTTP backend for converting Word (.docx) files
to UTF-8 Markdown using Microsoft MarkItDown (convert_stream, enable_plugins=False).

Usage:
  pip install -r backend/requirements.txt
  python backend/markitdown_server.py
"""
from __future__ import annotations

import base64
import io
import json
import os
import zipfile
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Tuple

MAX_FILE_BYTES = 25 * 1024 * 1024  # 25 MB
HOST = os.environ.get("MARKITDOWN_HOST", "0.0.0.0")
PORT = int(os.environ.get("PORT", os.environ.get("MARKITDOWN_PORT", "8765")))

try:
    from markitdown import MarkItDown, StreamInfo

    _MD_VERSION = getattr(__import__("markitdown"), "__version__", "unknown")
    _MD_IMPORT_ERROR = ""
except Exception as exc:
    MarkItDown = None  # type: ignore[assignment]
    StreamInfo = None  # type: ignore[assignment]
    _MD_VERSION = ""
    _MD_IMPORT_ERROR = str(exc)


def validate_docx_bytes(data: bytes, filename: str = "") -> Tuple[bool, str]:
    if not data:
        return False, "File rỗng, không có dữ liệu."
    if len(data) > MAX_FILE_BYTES:
        return False, f"File vượt quá giới hạn {MAX_FILE_BYTES // (1024 * 1024)} MB."
    if filename:
        ext = Path(filename).suffix.lower()
        if ext and ext != ".docx":
            return False, "Chỉ hỗ trợ định dạng Word (.docx). Vui lòng lưu lại dưới dạng .docx."
    if len(data) < 4 or data[:2] != b"PK":
        return False, "File không phải định dạng .docx hợp lệ (không phải gói OOXML/ZIP)."
    try:
        with zipfile.ZipFile(io.BytesIO(data), "r") as zf:
            names = set(zf.namelist())
            if "word/document.xml" not in names:
                return False, "File .docx thiếu word/document.xml hoặc bị lỗi cấu trúc."
    except zipfile.BadZipFile:
        return False, "File .docx bị hỏng hoặc không giải nén được."
    return True, ""


def convert_docx_bytes_to_markdown(data: bytes, filename: str = "document.docx") -> str:
    if MarkItDown is None:
        raise RuntimeError(
            'Thiếu dependency markitdown[docx]. Hãy chạy: pip install "markitdown[docx]"'
            + (f" ({_MD_IMPORT_ERROR})" if _MD_IMPORT_ERROR else "")
        )
    safe_name = Path(filename or "document.docx").name
    md = MarkItDown(enable_plugins=False)
    stream = io.BytesIO(data)
    if StreamInfo is not None:
        info = StreamInfo(extension=".docx", filename=safe_name)
        result = md.convert_stream(stream, stream_info=info)
    else:
        result = md.convert_stream(stream, file_extension=".docx")
    markdown = getattr(result, "markdown", None)
    if markdown is None:
        markdown = getattr(result, "text_content", "") or ""
    return str(markdown).replace("\r\n", "\n").replace("\r", "\n").strip()


class MarkItDownHandler(BaseHTTPRequestHandler):
    def _send_cors(self) -> None:
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type, X-Filename")

    def _send_json(self, status: int, payload: dict) -> None:
        body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self._send_cors()
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_OPTIONS(self) -> None:
        self.send_response(204)
        self._send_cors()
        self.end_headers()

    def do_GET(self) -> None:
        if self.path.rstrip("/") in ("", "/api/health"):
            self._send_json(
                200,
                {
                    "ok": True,
                    "service": "markitdown-docx-backend",
                    "markitdownAvailable": MarkItDown is not None,
                    "markitdownVersion": _MD_VERSION,
                    "error": _MD_IMPORT_ERROR if MarkItDown is None else "",
                },
            )
            return
        self._send_json(404, {"ok": False, "error": "Không tìm thấy endpoint."})

    def do_POST(self) -> None:
        if self.path.rstrip("/") != "/api/convert-docx":
            self._send_json(404, {"ok": False, "error": "Không tìm thấy endpoint."})
            return

        if MarkItDown is None:
            self._send_json(
                503,
                {
                    "ok": False,
                    "error": 'Thiếu dependency markitdown[docx]. Hãy chạy: pip install "markitdown[docx]"',
                },
            )
            return

        try:
            length = int(self.headers.get("Content-Length", "0"))
        except ValueError:
            length = 0

        if length <= 0 or length > int(MAX_FILE_BYTES * 1.45):
            self._send_json(400, {"ok": False, "error": "Kích thước dữ liệu gửi lên không hợp lệ."})
            return

        raw_body = self.rfile.read(length)
        content_type = (self.headers.get("Content-Type") or "").lower()
        filename = self.headers.get("X-Filename") or "document.docx"

        if "application/json" in content_type:
            try:
                body_obj = json.loads(raw_body.decode("utf-8"))
                filename = str(body_obj.get("filename") or filename)
                b64 = str(body_obj.get("base64") or "")
                if "," in b64 and b64.lstrip().startswith("data:"):
                    b64 = b64.split(",", 1)[1]
                data = base64.b64decode(b64, validate=True)
            except Exception:
                self._send_json(400, {"ok": False, "error": "Payload JSON/base64 không hợp lệ."})
                return
        else:
            data = raw_body

        ok, err_msg = validate_docx_bytes(data, filename)
        if not ok:
            self._send_json(400, {"ok": False, "error": err_msg})
            return

        try:
            markdown = convert_docx_bytes_to_markdown(data, filename)
        except Exception as exc:
            self._send_json(
                500,
                {
                    "ok": False,
                    "error": f"Lỗi khi chuyển đổi .docx bằng MarkItDown: {exc}",
                },
            )
            return

        self._send_json(
            200,
            {
                "ok": True,
                "engine": "microsoft-markitdown",
                "filename": Path(filename).name,
                "markdown": markdown,
            },
        )

    def log_message(self, fmt: str, *args) -> None:
        print(f"[markitdown-server] {self.address_string()} - {fmt % args}", flush=True)


def main() -> None:
    server = ThreadingHTTPServer((HOST, PORT), MarkItDownHandler)
    print(f"MarkItDown DOCX backend listening on http://{HOST}:{PORT}", flush=True)
    if MarkItDown is None:
        print('WARNING: markitdown[docx] is NOT installed. Run: pip install "markitdown[docx]"', flush=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()


if __name__ == "__main__":
    main()
