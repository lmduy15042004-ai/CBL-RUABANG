// note-editor.js — Trình soạn bài theo khối kiểu Notion / AppFlowy (kéo thả, ảnh, căn dọc/ngang, mục lục & tự động đồng bộ đa tài khoản)
let sharedNotesOnline = false;
let sharedNotesMissingTable = false;
let sbNotesChannel = null;

const NB_BLOCK_TYPES = [
  { type: 'p', icon: '¶', label: 'Đoạn văn bản', desc: 'Văn bản thường có định dạng đậm/nghiêng/màu' },
  { type: 'h1', icon: 'H1', label: 'Tiêu đề lớn', desc: 'Mục lớn (tự thêm vào Mục lục)' },
  { type: 'h2', icon: 'H2', label: 'Tiêu đề vừa', desc: 'Mục chính (tự thêm vào Mục lục)' },
  { type: 'h3', icon: 'H3', label: 'Tiêu đề nhỏ', desc: 'Mục con (tự thêm vào Mục lục)' },
  { type: 'bullet', icon: '•', label: 'Danh sách gạch đầu dòng', desc: 'Ý liệt kê (hỗ trợ thụt lề đa cấp)' },
  { type: 'numbered', icon: '1.', label: 'Danh sách đánh số', desc: 'Đánh số 1. 2. 3. tự động & thụt lề nhiều cấp' },
  { type: 'todo', icon: '☑', label: 'Checklist / To-do', desc: 'Ô tích theo dõi tiến độ ôn tập' },
  { type: 'toggle', icon: '▸', label: 'Mục thu gọn (Toggle)', desc: 'Ẩn/hiện chi tiết dài, tiêu chuẩn hoặc đáp án' },
  { type: 'callout', icon: '💡', label: 'Hộp nhấn mạnh (Callout)', desc: 'Lưu ý lâm sàng, bẫy đề thi, chẩn đoán' },
  { type: 'quote', icon: '❝', label: 'Trích dẫn (Quote)', desc: 'Trích dẫn guideline hoặc nguyên tắc' },
  { type: 'math', icon: '∑', label: 'Công thức (LaTeX / Y khoa)', desc: 'Hiển thị công thức đẹp (vd: \\beta-hCG, eGFR, Na^+)' },
  { type: 'image', icon: '🖼', label: 'Hình ảnh', desc: 'Tải lên, kéo thả hoặc dán Ctrl+V + chỉnh cỡ/căn' },
  { type: 'cols', icon: '◫', label: '2 cột (Chữ + Hình)', desc: 'Đặt chữ & hình song song, căn dọc & ngang' },
  { type: 'table', icon: '▦', label: 'Bảng so sánh', desc: 'Bảng nhiều dòng/cột để so sánh bệnh học' },
  { type: 'divider', icon: '―', label: 'Đường kẻ phân cách', desc: 'Ngăn cách rõ giữa các phần' }
];

const WC_ICONS = {
  undo: '<svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M3.5 6.5H10a3.5 3.5 0 1 1 0 7H7"/><path d="M6 4 3.5 6.5 6 9"/></svg>',
  redo: '<svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M12.5 6.5H6a3.5 3.5 0 1 0 0 7h3"/><path d="M10 4l2.5 2.5L10 9"/></svg>',
  painter: '<svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"><path d="M3 2.5h8v3.5H3z"/><path d="M11 4.2h1.8v3.3L8 9.2v1.3"/><rect x="6.6" y="10.5" width="2.8" height="3.5" rx=".8"/></svg>',
  clearFmt: '<svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12 6.2 3h1.6L11 12M4.1 9h5.8"/><path d="m10.5 10.5 3 3m0-3-3 3" stroke="#d32f45"/></svg>',
  link: '<svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"><path d="M6.5 9.5a3 3 0 0 0 4.2 0l2-2a3 3 0 0 0-4.2-4.2l-1 1"/><path d="M9.5 6.5a3 3 0 0 0-4.2 0l-2 2a3 3 0 0 0 4.2 4.2l1-1"/></svg>',
  bullet: '<svg width="15" height="15" viewBox="0 0 16 16" fill="currentColor"><circle cx="2.5" cy="4" r="1.2"/><circle cx="2.5" cy="8" r="1.2"/><circle cx="2.5" cy="12" r="1.2"/><rect x="5.5" y="3.2" width="8.5" height="1.5" rx=".5"/><rect x="5.5" y="7.2" width="8.5" height="1.5" rx=".5"/><rect x="5.5" y="11.2" width="8.5" height="1.5" rx=".5"/></svg>',
  numbered: '<svg width="15" height="15" viewBox="0 0 16 16" fill="currentColor"><text x="1" y="5.2" font-size="5" font-weight="700">1</text><text x="1" y="9.2" font-size="5" font-weight="700">2</text><text x="1" y="13.2" font-size="5" font-weight="700">3</text><rect x="5.5" y="3.2" width="8.5" height="1.5" rx=".5"/><rect x="5.5" y="7.2" width="8.5" height="1.5" rx=".5"/><rect x="5.5" y="11.2" width="8.5" height="1.5" rx=".5"/></svg>',
  todo: '<svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="2.5" width="12" height="11" rx="2"/><path d="m5 8 2 2 4-4"/></svg>',
  outdent: '<svg width="15" height="15" viewBox="0 0 16 16" fill="currentColor"><rect x="2" y="2.5" width="12" height="1.5" rx=".5"/><rect x="6.5" y="5.7" width="7.5" height="1.5" rx=".5"/><rect x="6.5" y="8.8" width="7.5" height="1.5" rx=".5"/><rect x="2" y="12" width="12" height="1.5" rx=".5"/><path d="M5 6 2 8l3 2z"/></svg>',
  indent: '<svg width="15" height="15" viewBox="0 0 16 16" fill="currentColor"><rect x="2" y="2.5" width="12" height="1.5" rx=".5"/><rect x="6.5" y="5.7" width="7.5" height="1.5" rx=".5"/><rect x="6.5" y="8.8" width="7.5" height="1.5" rx=".5"/><rect x="2" y="12" width="12" height="1.5" rx=".5"/><path d="M2 6l3 2-3 2z"/></svg>',
  image: '<svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="2.5" width="12" height="11" rx="1.8"/><circle cx="5.5" cy="6" r="1.1"/><path d="m2.5 11.5 3.3-3.2 2.4 2.3 2.1-2 3.2 2.9"/></svg>',
  table: '<svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.3"><rect x="2" y="2.5" width="12" height="11" rx="1.5"/><path d="M2 6h12M2 9.8h12M6 2.5v11M10 2.5v11"/></svg>',
  cols: '<svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.3"><rect x="2" y="2.5" width="12" height="11" rx="1.5"/><path d="M8 2.5v11"/></svg>',
  math: '<svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3.5H4.5L9 8l-4.5 4.5H12"/></svg>',
  toggle: '<svg width="15" height="15" viewBox="0 0 16 16" fill="currentColor"><path d="M5 3.5 11 8l-6 4.5z"/></svg>',
  callout: '<svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"><path d="M6 12.5h4M6.5 14h3M5.3 10.5c-.9-.8-1.5-1.9-1.5-3.2a4.2 4.2 0 1 1 8.4 0c0 1.3-.6 2.4-1.5 3.2-.4.4-.7.9-.7 1.5H6c0-.6-.3-1.1-.7-1.5z"/></svg>',
  divider: '<svg width="15" height="15" viewBox="0 0 16 16" fill="currentColor"><rect x="2" y="7.2" width="12" height="1.6" rx=".8"/></svg>',
  page: '<svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"><path d="M4 2h5.5L13 5.5V14H4z"/><path d="M9.5 2v3.5H13"/></svg>',
  ruler: '<svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.3"><rect x="1.8" y="5" width="12.4" height="6" rx="1"/><path d="M4.5 5v2.5M7 5v1.8M9.5 5v2.5M12 5v1.8"/></svg>',
  exportDoc: '<svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"><path d="M8 2.5v7.5m-3-2.5L8 10.5l3-3M3 13h10"/></svg>',
  print: '<svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"><path d="M4.5 5.5V2.5h7v3M4.5 11.5H2.5V7a1.5 1.5 0 0 1 1.5-1.5h8A1.5 1.5 0 0 1 13.5 7v4.5h-2"/><rect x="4.5" y="9.5" width="7" height="4"/></svg>',
  find: '<svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><circle cx="7" cy="7" r="4.5"/><path d="m10.5 10.5 3.2 3.2"/></svg>',
  tblRowAbove: '<svg width="18" height="18" viewBox="0 0 20 20" fill="none"><rect x="2.5" y="9" width="15" height="8.5" rx="1.2" stroke="currentColor" stroke-width="1.3" opacity=".55"/><path d="M2.5 13.2h15M7.5 9v8.5M12.5 9v8.5" stroke="currentColor" stroke-width="1.1" opacity=".45"/><rect x="2.5" y="3.5" width="15" height="4" rx="1" fill="#dbeafe" stroke="#2563eb" stroke-width="1.3"/><path d="M10 7V1.8m0 0-2 2m2-2 2 2" stroke="#2563eb" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  tblRowBelow: '<svg width="18" height="18" viewBox="0 0 20 20" fill="none"><rect x="2.5" y="2.5" width="15" height="8.5" rx="1.2" stroke="currentColor" stroke-width="1.3" opacity=".55"/><path d="M2.5 6.8h15M7.5 2.5V11M12.5 2.5V11" stroke="currentColor" stroke-width="1.1" opacity=".45"/><rect x="2.5" y="12.5" width="15" height="4" rx="1" fill="#dbeafe" stroke="#2563eb" stroke-width="1.3"/><path d="M10 13v5.2m0 0-2-2m2 2 2-2" stroke="#2563eb" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  tblDelRow: '<svg width="18" height="18" viewBox="0 0 20 20" fill="none"><rect x="2.5" y="3" width="15" height="14" rx="1.2" stroke="currentColor" stroke-width="1.2" opacity=".5"/><rect x="2.5" y="7.8" width="15" height="4.4" fill="#fee2e2" stroke="#d32f45" stroke-width="1.2"/><path d="M7.5 3v4.8M12.5 3v4.8M7.5 12.2V17M12.5 12.2V17" stroke="currentColor" stroke-width="1.1" opacity=".4"/><path d="m14.2 8.4 3.4 3.4m0-3.4-3.4 3.4" stroke="#d32f45" stroke-width="1.6" stroke-linecap="round"/></svg>',
  tblColLeft: '<svg width="18" height="18" viewBox="0 0 20 20" fill="none"><rect x="9" y="2.5" width="8.5" height="15" rx="1.2" stroke="currentColor" stroke-width="1.3" opacity=".55"/><path d="M13.2 2.5v15M9 7.5h8.5M9 12.5h8.5" stroke="currentColor" stroke-width="1.1" opacity=".45"/><rect x="3.5" y="2.5" width="4" height="15" rx="1" fill="#dbeafe" stroke="#2563eb" stroke-width="1.3"/><path d="M7 10H1.8m0 0 2-2m-2 2 2 2" stroke="#2563eb" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  tblColRight: '<svg width="18" height="18" viewBox="0 0 20 20" fill="none"><rect x="2.5" y="2.5" width="8.5" height="15" rx="1.2" stroke="currentColor" stroke-width="1.3" opacity=".55"/><path d="M6.8 2.5v15M2.5 7.5H11M2.5 12.5H11" stroke="currentColor" stroke-width="1.1" opacity=".45"/><rect x="12.5" y="2.5" width="4" height="15" rx="1" fill="#dbeafe" stroke="#2563eb" stroke-width="1.3"/><path d="M13 10h5.2m0 0-2-2m2 2-2 2" stroke="#2563eb" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  tblDelCol: '<svg width="18" height="18" viewBox="0 0 20 20" fill="none"><rect x="3" y="2.5" width="14" height="15" rx="1.2" stroke="currentColor" stroke-width="1.2" opacity=".5"/><rect x="7.8" y="2.5" width="4.4" height="15" fill="#fee2e2" stroke="#d32f45" stroke-width="1.2"/><path d="M3 7.5h4.8M3 12.5h4.8M12.2 7.5H17M12.2 12.5H17" stroke="currentColor" stroke-width="1.1" opacity=".4"/><path d="m8.3 14.2 3.4 3.4m0-3.4-3.4 3.4" stroke="#d32f45" stroke-width="1.6" stroke-linecap="round"/></svg>'
};

function nbUid() {
  return 'blk-' + Math.random().toString(36).slice(2, 9);
}

function nbDefaultBlock(type = 'p', extra = {}) {
  const base = { id: nbUid(), type, align: 'left' };
  if (type === 'bullet') return { ...base, html: '', level: 0, ...extra };
  if (type === 'numbered') return { ...base, html: '', level: 0, ...extra };
  if (type === 'todo') return { ...base, html: '', checked: false, level: 0, ...extra };
  if (type === 'toggle') return { ...base, html: '', bodyHtml: '', open: true, ...extra };
  if (type === 'math') return { ...base, formula: '', ...extra };
  if (type === 'callout') return { ...base, icon: '💡', tone: 'blue', html: '', ...extra };
  if (type === 'image') return { ...base, src: '', caption: '', align: 'center', width: 80, ...extra };
  if (type === 'cols') {
    return {
      ...base,
      valign: 'center',
      ratio: '50-50',
      left: { kind: 'text', html: '', src: '', caption: '', align: 'left' },
      right: { kind: 'image', html: '', src: '', caption: '', align: 'center' },
      ...extra
    };
  }
  if (type === 'table') {
    return { ...base, rows: [['Tiêu chí', 'Đặc điểm'], ['', '']], ...extra };
  }
  if (type === 'divider') return { id: nbUid(), type: 'divider' };
  return { ...base, html: '', ...extra };
}


function getNumberedLabel(blocks, idx) {
  const b = blocks[idx];
  const lvl = Math.max(0, Math.min(3, Number(b?.level) || 0));
  let count = 1;
  for (let i = idx - 1; i >= 0; i--) {
    const prev = blocks[i];
    if (prev.type !== 'numbered') break;
    const pl = Math.max(0, Math.min(3, Number(prev.level) || 0));
    if (pl < lvl) break;
    if (pl === lvl) count++;
  }
  if (lvl === 1) return String.fromCharCode(96 + ((count - 1) % 26) + 1) + '.';
  if (lvl === 2) {
    const rom = ['i','ii','iii','iv','v','vi','vii','viii','ix','x','xi','xii'];
    return (rom[count - 1] || count) + '.';
  }
  return count + '.';
}

function renderMathPretty(raw) {
  let s = esc(String(raw || '').trim());
  if (!s) return '<span class="muted">Nhập công thức (vd: \\beta-hCG, eGFR = 142 \\times (Scr/\\kappa)^\\alpha, CO_2)…</span>';
  const sym = [
    [/\\alpha\b/g, 'α'], [/\\beta\b/g, 'β'], [/\\gamma\b/g, 'γ'], [/\\delta\b/g, 'δ'],
    [/\\Delta\b/g, 'Δ'], [/\\mu\b/g, 'μ'], [/\\kappa\b/g, 'κ'], [/\\lambda\b/g, 'λ'],
    [/\\sigma\b/g, 'σ'], [/\\pi\b/g, 'π'], [/\\Omega\b/g, 'Ω'], [/\\times\b/g, '×'],
    [/\\div\b/g, '÷'], [/\\pm\b/g, '±'], [/\\le\b/g, '≤'], [/\\ge\b/g, '≥'],
    [/\\neq\b/g, '≠'], [/\\approx\b/g, '≈'], [/\\rightarrow\b|\\to\b/g, '→'],
    [/\\leftarrow\b/g, '←'], [/\\leftrightarrow\b/g, '↔'], [/\\infty\b/g, '∞'], [/\\cdot\b/g, '·']
  ];
  for (const [reSym, rep] of sym) s = s.replace(reSym, rep);
  s = s.replace(/\\frac\{([^}]+)\}\{([^}]+)\}/g, '<span class="nb-frac"><span class="nb-frac-num">$1</span><span class="nb-frac-den">$2</span></span>');
  s = s.replace(/\^\{([^}]+)\}/g, '<sup>$1</sup>').replace(/\^([A-Za-z0-9+\-αβγδ]+)/g, '<sup>$1</sup>');
  s = s.replace(/_\{([^}]+)\}/g, '<sub>$1</sub>').replace(/_([A-Za-z0-9+\-]+)/g, '<sub>$1</sub>');
  return s;
}

function htmlToBlocks(htmlStr) {
  const raw = String(htmlStr || '').trim();
  if (!raw) return [nbDefaultBlock('p')];
  const tpl = document.createElement('template');
  tpl.innerHTML = raw;
  const out = [];

  function walkNode(node) {
    if (node.nodeType === 3) {
      const txt = node.textContent.trim();
      if (txt) out.push(nbDefaultBlock('p', { html: esc(txt) }));
      return;
    }
    if (node.nodeType !== 1) return;
    const tag = node.tagName.toUpperCase();

    if (tag === 'H1' || tag === 'H2' || tag === 'H3') {
      const t = tag.toLowerCase();
      out.push(nbDefaultBlock(t, { html: node.innerHTML.trim(), align: node.style?.textAlign || 'left' }));
    } else if (tag === 'DETAILS') {
      const sum = node.querySelector(':scope > summary');
      const titleH = sum ? sum.innerHTML.trim() : '';
      const clone = node.cloneNode(true);
      clone.querySelector(':scope > summary')?.remove();
      out.push(nbDefaultBlock('toggle', { html: titleH, bodyHtml: clone.innerHTML.trim(), open: node.hasAttribute('open') }));
    } else if (tag === 'HR') {
      out.push(nbDefaultBlock('divider'));
    } else if (tag === 'BLOCKQUOTE') {
      out.push(nbDefaultBlock('quote', { html: node.innerHTML.trim(), align: node.style?.textAlign || 'left' }));
    } else if (tag === 'IMG') {
      const src = node.getAttribute('src') || '';
      if (src) out.push(nbDefaultBlock('image', { src, caption: node.getAttribute('alt') || '' }));
    } else if (tag === 'UL' || tag === 'OL') {
      for (const li of node.querySelectorAll(':scope > li')) {
        const cb = li.querySelector('input[type="checkbox"]');
        if (cb) {
          const clone = li.cloneNode(true);
          clone.querySelectorAll('input[type="checkbox"]').forEach(c => c.remove());
          out.push(nbDefaultBlock('todo', { html: clone.innerHTML.trim(), checked: cb.hasAttribute('checked') || cb.checked }));
        } else {
          out.push(nbDefaultBlock(tag === 'OL' ? 'numbered' : 'bullet', { html: li.innerHTML.trim() }));
        }
      }
    } else if (tag === 'TABLE') {
      const rows = [];
      for (const tr of node.querySelectorAll('tr')) {
        const cells = [...tr.querySelectorAll('th,td')].map(c => c.innerHTML.trim());
        if (cells.length) rows.push(cells);
      }
      if (rows.length) out.push(nbDefaultBlock('table', { rows }));
    } else if (tag === 'P' || tag === 'DIV') {
      const imgs = [...node.querySelectorAll(':scope > img')];
      if (imgs.length && !node.textContent.trim()) {
        imgs.forEach(img => out.push(nbDefaultBlock('image', { src: img.getAttribute('src') || '', caption: img.getAttribute('alt') || '' })));
        return;
      }
      const cb = node.querySelector(':scope > input[type="checkbox"]');
      if (cb) {
        const clone = node.cloneNode(true);
        clone.querySelectorAll('input[type="checkbox"]').forEach(c => c.remove());
        out.push(nbDefaultBlock('todo', { html: clone.innerHTML.trim(), checked: cb.hasAttribute('checked') || cb.checked }));
        return;
      }
      if (node.querySelector('h1,h2,h3,ul,ol,table,hr')) {
        for (const ch of node.childNodes) walkNode(ch);
        return;
      }
      const inner = node.innerHTML.trim();
      if (inner && inner !== '<br>') {
        out.push(nbDefaultBlock('p', { html: inner, align: node.style?.textAlign || 'left' }));
      }
    } else {
      const inner = node.innerHTML?.trim();
      if (inner) out.push(nbDefaultBlock('p', { html: inner }));
    }
  }

  for (const ch of tpl.content.childNodes) walkNode(ch);
  return out.length ? out : [nbDefaultBlock('p')];
}

function buildTableColMeta(b) {
  const rows = Array.isArray(b?.rows) && b.rows.length ? b.rows : [['Tiêu đề 1', 'Tiêu đề 2'], ['', '']];
  const cols = rows[0]?.length || 1;
  const hasHdr = b?.hasHeader !== false;
  const widths = Array.isArray(b?.colWidths) && b.colWidths.length === cols ? b.colWidths : null;
  const colgroup = widths
    ? '<colgroup>' + widths.map(w => '<col style="width:' + Math.max(8, Math.min(90, Number(w) || (100 / cols))).toFixed(1) + '%">').join('') + '</colgroup>'
    : '';
  const tblStyle = widths ? ' style="table-layout:fixed;width:100%"' : '';
  const cellBg = b?.cellBg || {};
  return { rows, cols, hasHdr, colgroup, tblStyle, cellBg };
}

function reindexCellBg(cellBg, axis, at, delta) {
  if (!cellBg) return undefined;
  const next = {};
  for (const [k, v] of Object.entries(cellBg)) {
    const [rr, cc] = k.split(',').map(Number);
    if (axis === 'row') {
      if (delta < 0 && rr === at) continue;
      next[(rr >= at ? rr + delta : rr) + ',' + cc] = v;
    } else {
      if (delta < 0 && cc === at) continue;
      next[rr + ',' + (cc >= at ? cc + delta : cc)] = v;
    }
  }
  return next;
}

function nbCleanInline(html) {
  const tpl = document.createElement('template');
  tpl.innerHTML = String(html || '');
  const allowed = new Set(['B', 'STRONG', 'I', 'EM', 'U', 'S', 'STRIKE', 'MARK', 'SPAN', 'A', 'CODE', 'BR', 'SUB', 'SUP']);
  for (const el of [...tpl.content.querySelectorAll('*')]) {
    if (!allowed.has(el.tagName)) {
      el.replaceWith(...el.childNodes);
      continue;
    }
    const href = el.getAttribute('href') || '';
    const color = el.style?.color || '';
    const bg = el.style?.backgroundColor || '';
    for (const a of [...el.attributes]) el.removeAttribute(a.name);
    if (el.tagName === 'A' && /^https?:\/\//i.test(href)) {
      el.href = href;
      el.target = '_blank';
      el.rel = 'noopener noreferrer';
    }
    if (color) el.style.color = color;
    if (bg) el.style.backgroundColor = bg;
  }
  return tpl.innerHTML;
}

function blocksToHtml(blocks) {
  const list = Array.isArray(blocks) ? blocks.filter(b => b && b.type !== 'meta') : [];
  if (!list.length) return '';
  return list.map(b => {
    const alignStyle = b.align && b.align !== 'left' ? ' style="text-align:' + esc(b.align) + '"' : '';
    if (b.type === 'h1') return '<h2' + alignStyle + '>' + nbCleanInline(b.html) + '</h2>';
    if (b.type === 'h2') return '<h3' + alignStyle + '>' + nbCleanInline(b.html) + '</h3>';
    if (b.type === 'h3') return '<h3' + alignStyle + '>' + nbCleanInline(b.html) + '</h3>';
    if (b.type === 'bullet') return '<ul><li' + alignStyle + '>' + nbCleanInline(b.html) + '</li></ul>';
    if (b.type === 'numbered') return '<ol><li' + alignStyle + '>' + nbCleanInline(b.html) + '</li></ol>';
    if (b.type === 'toggle') return '<details open><summary>' + nbCleanInline(b.html) + '</summary><div>' + nbCleanInline(b.bodyHtml || '') + '</div></details>';
    if (b.type === 'math') return '<p class="nb-v-math">' + renderMathPretty(b.formula || '') + '</p>';
    if (b.type === 'todo') return '<p' + alignStyle + '><input type="checkbox"' + (b.checked ? ' checked' : '') + '> ' + nbCleanInline(b.html) + '</p>';
    if (b.type === 'callout') return '<p' + alignStyle + '><b>' + esc(b.icon || '💡') + '</b> ' + nbCleanInline(b.html) + '</p>';
    if (b.type === 'quote') return '<p' + alignStyle + '><em>“' + nbCleanInline(b.html) + '”</em></p>';
    if (b.type === 'image') return b.src ? '<p><img src="' + esc(b.src) + '" alt="' + esc(b.caption || 'Hình minh họa') + '"></p>' : '';
    if (b.type === 'cols') {
      const renderSide = side => side?.kind === 'image'
        ? (side.src ? '<p><img src="' + esc(side.src) + '" alt="' + esc(side.caption || '') + '"></p>' : '')
        : '<p>' + nbCleanInline(side?.html || '') + '</p>';
      return '<div>' + renderSide(b.left) + renderSide(b.right) + '</div>';
    }
    if (b.type === 'table') {
      const { rows, hasHdr, colgroup, tblStyle, cellBg } = buildTableColMeta(b);
      return '<table' + tblStyle + '>' + colgroup + rows.map((r, ri) => '<tr>' + r.map((c, ci) => {
        const tag = (ri === 0 && hasHdr) ? 'th' : 'td';
        const bg = cellBg[ri + ',' + ci];
        const st = bg ? ' style="background-color:' + esc(bg) + '"' : '';
        return '<' + tag + st + '>' + nbCleanInline(c) + '</' + tag + '>';
      }).join('') + '</tr>').join('') + '</table>';
    }
    if (b.type === 'divider') return '<p>———</p>';
    return '<p' + alignStyle + '>' + nbCleanInline(b.html) + '</p>';
  }).join('');
}

function formatLegacyFrameHtml(html) {
  let s = String(html || '').trim();
  if (!s) return '';
  s = s.replace(/^((?:<b>|<strong>)[^<]{2,90}(?:<\/b>|<\/strong>))\s+(?=\S)/i, '$1<br>');
  s = s.replace(/([:.!?;)…]|\u2026)\s+((?:<(?:b|strong)>)?\d+[.)](?:<\/(?:b|strong)>)?\s+)/g, '$1<br>$2');
  s = s.replace(/(\s)((?:<(?:b|strong)>)?[2-9]\d*[.)](?:<\/(?:b|strong)>)?\s+)/g, '<br>$2');
  return s;
}

function repairLegacyPipeFrames(blocks) {
  if (!Array.isArray(blocks) || blocks.length < 3) return blocks;
  const plain = b => String(b?.html || '').replace(/<[^>]+>/g, '').replace(/&nbsp;/gi, ' ').trim();
  const isEmptyPipeHeader = s => /^\|[\s|]*\|$/.test(s);
  const isPipeSep = s => s.includes('|') && /^\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?$/.test(s);
  const splitPipeHtml = h => {
    let t = String(h || '').trim();
    t = t.replace(/^\|\s*/, '').replace(/\s*\|$/, '');
    return t.split(/(?<!\\)\|/).map(c => c.replace(/\\\|/g, '|').trim());
  };

  let out = null;
  let i = 0;
  while (i < blocks.length) {
    const b0 = blocks[i];
    if (
      b0 && b0.type === 'p' &&
      i + 2 < blocks.length &&
      blocks[i + 1]?.type === 'p' &&
      blocks[i + 2]?.type === 'p' &&
      isEmptyPipeHeader(plain(b0)) &&
      isPipeSep(plain(blocks[i + 1])) &&
      plain(blocks[i + 2]).includes('|')
    ) {
      if (!out) out = blocks.slice(0, i);
      const bodyRows = [];
      let j = i + 2;
      while (j < blocks.length && blocks[j]?.type === 'p') {
        const pt = plain(blocks[j]);
        if (!pt.includes('|') || pt.length <= 1) break;
        bodyRows.push(splitPipeHtml(blocks[j].html));
        j++;
      }
      if (bodyRows.length && bodyRows.every(r => r.length === 1)) {
        const innerHtml = bodyRows.map(r => formatLegacyFrameHtml(r[0])).filter(Boolean).join('<br>');
        out.push({
          id: b0.id || ('b-frame-' + i),
          type: 'callout',
          icon: '📘',
          tone: 'blue',
          align: 'left',
          html: innerHtml
        });
      } else if (bodyRows.length) {
        out.push({
          id: b0.id || ('b-tbl-' + i),
          type: 'table',
          headerRow: false,
          rows: bodyRows
        });
      }
      i = j;
      continue;
    }
    if (out) out.push(blocks[i]);
    i++;
  }
  return out || blocks;
}

function renderNoteBlocksView(n) {
  const rawBlocks = Array.isArray(n.blocks) ? n.blocks.filter(b => b && b.type !== 'meta') : null;
  if (!rawBlocks || !rawBlocks.length) return clean(n.body || '');
  const blocks = repairLegacyPipeFrames(rawBlocks);

  return '<div class="nb-view">' + blocks.map((b, idx) => {
    const al = 'text-align:' + (b.align || 'left');
    if (b.type === 'h1') return '<h1 class="nb-v-h1" id="nb-hd-' + idx + '" style="' + al + '">' + nbCleanInline(b.html) + '</h1>';
    if (b.type === 'h2') return '<h2 class="nb-v-h2" id="nb-hd-' + idx + '" style="' + al + '">' + nbCleanInline(b.html) + '</h2>';
    if (b.type === 'h3') return '<h3 class="nb-v-h3" id="nb-hd-' + idx + '" style="' + al + '">' + nbCleanInline(b.html) + '</h3>';
    const ind = Math.max(0, Math.min(3, Number(b.level) || 0));
    const indStyle = ind ? ';margin-left:' + (ind * 24) + 'px' : '';
    if (b.type === 'bullet') return '<div class="nb-v-bullet" style="' + al + indStyle + '"><span class="nb-dot">' + (ind === 1 ? '◦' : (ind >= 2 ? '▪' : '•')) + '</span><div>' + nbCleanInline(b.html) + '</div></div>';
    if (b.type === 'numbered') return '<div class="nb-v-bullet nb-v-num" style="' + al + indStyle + '"><span class="nb-num-lbl">' + esc(getNumberedLabel(blocks, idx)) + '</span><div>' + nbCleanInline(b.html) + '</div></div>';
    if (b.type === 'toggle') {
      return '<details class="nb-v-toggle" ' + (b.open !== false ? 'open' : '') + '><summary>' + nbCleanInline(b.html || 'Mục thu gọn') + '</summary><div class="nb-v-toggle-body">' + nbCleanInline(b.bodyHtml || '') + '</div></details>';
    }
    if (b.type === 'math') {
      return '<div class="nb-v-math">' + renderMathPretty(b.formula || '') + '</div>';
    }
    if (b.type === 'todo') {
      return '<label class="nb-v-todo ' + (b.checked ? 'done' : '') + '" style="' + al + indStyle + '"><input type="checkbox" data-nb-view-todo="' + esc(b.id) + '" ' + (b.checked ? 'checked' : '') + '><span>' + nbCleanInline(b.html) + '</span></label>';
    }
    if (b.type === 'callout') {
      return '<div class="nb-v-callout nb-tone-' + esc(b.tone || 'blue') + '" style="' + al + '"><span class="nb-v-ico">' + esc(b.icon || '💡') + '</span><div class="nb-v-body">' + nbCleanInline(b.html) + '</div></div>';
    }
    if (b.type === 'quote') return '<blockquote class="nb-v-quote" style="' + al + '">' + nbCleanInline(b.html) + '</blockquote>';
    if (b.type === 'divider') return '<hr class="nb-v-hr">';
    if (b.type === 'image') {
      if (!b.src) return '';
      const jc = b.align === 'left' ? 'flex-start' : (b.align === 'right' ? 'flex-end' : 'center');
      const w = Math.max(25, Math.min(100, Number(b.width) || 80));
      return '<figure class="nb-v-fig" style="justify-content:' + jc + '"><div style="width:' + w + '%"><img src="' + esc(b.src) + '" alt="' + esc(b.caption || '') + '" onclick="window.open(this.src,\'_blank\')">' + (b.caption ? '<figcaption>' + esc(b.caption) + '</figcaption>' : '') + '</div></figure>';
    }
    if (b.type === 'cols') {
      const va = b.valign === 'top' ? 'flex-start' : (b.valign === 'bottom' ? 'flex-end' : 'center');
      const colsCss = b.ratio === '60-40' ? '1.5fr 1fr' : (b.ratio === '40-60' ? '1fr 1.5fr' : '1fr 1fr');
      const sideHtml = side => {
        if (!side) return '<div></div>';
        if (side.kind === 'image') {
          return '<div class="nb-v-col-img" style="text-align:' + esc(side.align || 'center') + '">' +
            (side.src ? '<img src="' + esc(side.src) + '" alt="' + esc(side.caption || '') + '" onclick="window.open(this.src,\'_blank\')">' : '<small class="muted">(Chưa có ảnh)</small>') +
            (side.caption ? '<small class="muted" style="display:block;margin-top:4px">' + esc(side.caption) + '</small>' : '') +
          '</div>';
        }
        return '<div class="nb-v-col-txt" style="text-align:' + esc(side.align || 'left') + '">' + nbCleanInline(side.html || '') + '</div>';
      };
      return '<div class="nb-v-cols" style="grid-template-columns:' + colsCss + ';align-items:' + va + '">' + sideHtml(b.left) + sideHtml(b.right) + '</div>';
    }
    if (b.type === 'table') {
      const { rows, hasHdr, colgroup, tblStyle, cellBg } = buildTableColMeta(b);
      return '<div class="nb-v-table-wrap"><table' + tblStyle + '>' + colgroup + rows.map((r, ri) => '<tr>' + r.map((c, ci) => {
        const tag = (ri === 0 && hasHdr) ? 'th' : 'td';
        const bg = cellBg[ri + ',' + ci];
        const st = bg ? ' style="background-color:' + esc(bg) + '"' : '';
        return '<' + tag + st + '>' + nbCleanInline(c) + '</' + tag + '>';
      }).join('') + '</tr>').join('') + '</table></div>';
    }
    return '<p class="nb-v-p" style="' + al + indStyle + '">' + nbCleanInline(b.html) + '</p>';
  }).join('') + '</div>';
}


function extractNoteHeadings(n) {
  if (Array.isArray(n?.blocks) && n.blocks.length) {
    return getNoteStats(n.blocks).headings;
  }
  const tpl = document.createElement('template');
  tpl.innerHTML = clean(n?.body || '');
  const out = [];
  let i = 0;
  tpl.content.querySelectorAll('h1,h2,h3').forEach(el => {
    const txt = (el.textContent || '').trim();
    if (txt) out.push({ idx: i++, level: el.tagName.toLowerCase(), text: txt });
  });
  return out;
}

function renderNoteBodyWithAnchors(n) {
  if (Array.isArray(n?.blocks) && n.blocks.length) {
    return renderNoteBlocksView(n);
  }
  const tpl = document.createElement('template');
  tpl.innerHTML = clean(n?.body || '');
  let i = 0;
  tpl.content.querySelectorAll('h1,h2,h3').forEach(el => {
    if ((el.textContent || '').trim()) {
      el.id = 'nb-hd-' + i++;
      el.classList.add('nb-toc-target');
    }
  });
  return tpl.innerHTML;
}

function renderTocTreeHtml(headings, activeIdx = 0, mode = 'view') {
  if (!headings.length) {
    return '<div class="nb-toc-empty muted">Thêm tiêu đề H1, H2 hoặc H3 để tự động tạo mục lục bài soạn.</div>';
  }
  const minLvl = Math.min(...headings.map(h => h.level === 'h1' ? 1 : (h.level === 'h2' ? 2 : 3)));
  return '<div class="nb-toc-list">' + headings.map((h, i) => {
    const lvlNum = h.level === 'h1' ? 1 : (h.level === 'h2' ? 2 : 3);
    const depth = Math.max(0, lvlNum - minLvl);
    const isAct = i === activeIdx;
    const cls = 'nb-toc-item nb-toc-d' + depth + (isAct ? ' active' : '');
    if (mode === 'edit') {
      return '<button type="button" class="' + cls + '" data-jump-idx="' + h.idx + '" title="' + esc(h.text) + '">' + esc(h.text) + '</button>';
    }
    return '<a class="' + cls + '" href="javascript:void(0)" data-nb-jump="nb-hd-' + h.idx + '" title="' + esc(h.text) + '">' + esc(h.text) + '</a>';
  }).join('') + '</div>';
}

function bindNoteViewScrollSpy() {
  const tocLinks = [...document.querySelectorAll('.nb-toc-panel [data-nb-jump]')];
  if (!tocLinks.length) return;
  const targets = tocLinks.map(a => document.getElementById(a.dataset.nbJump)).filter(Boolean);
  if (!targets.length) return;
  const setActive = id => {
    tocLinks.forEach(a => a.classList.toggle('active', a.dataset.nbJump === id));
  };
  if (window._nbSpyCleanup) window._nbSpyCleanup();
  const onScroll = () => {
    let cur = targets[0].id;
    for (const el of targets) {
      if (el.getBoundingClientRect().top <= 160) cur = el.id;
    }
    setActive(cur);
  };
  window.addEventListener('scroll', onScroll, { passive: true });
  window._nbSpyCleanup = () => window.removeEventListener('scroll', onScroll);
  onScroll();
}

function getNoteStats(blocks) {
  const arr = Array.isArray(blocks) ? blocks.filter(b => b && b.type !== 'meta') : [];
  let todos = 0, todosDone = 0, images = 0, words = 0;
  const headings = [];
  arr.forEach((b, idx) => {
    if (b.type === 'h1' || b.type === 'h2' || b.type === 'h3') {
      const txt = String(b.html || '').replace(/<[^>]+>/g, '').trim();
      if (txt) headings.push({ idx, id: b.id, level: b.type, text: txt });
    }
    if (b.type === 'todo') {
      todos++;
      if (b.checked) todosDone++;
    }
    if (b.type === 'image' && b.src) images++;
    if (b.type === 'cols') {
      if (b.left?.kind === 'image' && b.left.src) images++;
      if (b.right?.kind === 'image' && b.right.src) images++;
    }
    const rawTxt = [b.html, b.caption, b.left?.html, b.right?.html, ...(b.rows || []).flat()].filter(Boolean).join(' ').replace(/<[^>]+>/g, ' ');
    words += rawTxt.trim().split(/\s+/).filter(Boolean).length;
  });
  return { count: arr.length, todos, todosDone, images, words, headings };
}

async function uploadNoteImageFile(file) {
  const compressedDataUrl = await compressImage(file, 1100);
  const client = getSbClient();
  if (client && currentUser) {
    try {
      const cfg = getSbConfig();
      const blob = await (await fetch(compressedDataUrl)).blob();
      const path = currentUser.id + '/note-imgs/nimg-' + uid() + '.jpg';
      const { error } = await client.storage.from(cfg.bucket).upload(path, blob, {
        contentType: 'image/jpeg',
        upsert: false
      });
      if (!error) {
        return client.storage.from(cfg.bucket).getPublicUrl(path).data.publicUrl;
      }
    } catch {}
  }
  return compressedDataUrl;
}

// === Supabase Multi-Account Real-Time Note Sync ===
async function syncSharedNotes(silent = true) {
  const client = getSbClient();
  if (!client || !currentUser) {
    sharedNotesOnline = false;
    return;
  }
  try {
    const { data, error } = await client.from('shared_notes').select('*').order('updated_at', { ascending: false });
    if (error) {
      if (/relation.*shared_notes|does not exist|schema cache/i.test(error.message || '')) {
        sharedNotesMissingTable = true;
        sharedNotesOnline = false;
        return;
      }
      throw error;
    }
    sharedNotesMissingTable = false;
    sharedNotesOnline = true;
    let changed = false;
    const REMOVED_LESSONS_SYNC_ID = '__cbl_removed_lessons__';
    if (!Array.isArray(S.removedLessonIds)) S.removedLessonIds = [];
    const removedRow = (data || []).find(r => r && r.id === REMOVED_LESSONS_SYNC_ID);
    if (removedRow) {
      const rCloudTs = removedRow.updated_at ? Date.parse(removedRow.updated_at) : 0;
      const rMeta = Array.isArray(removedRow.blocks) ? removedRow.blocks.find(b => b && b.type === 'meta') : null;
      const cloudRemoved = Array.isArray(rMeta?.removedLessonIds) ? rMeta.removedLessonIds.filter(Boolean) : [];
      if (rCloudTs >= (Number(S.removedLessonsUpdatedAtMs) || 0)) {
        const merged = [...new Set(cloudRemoved)];
        if (JSON.stringify(merged) !== JSON.stringify(S.removedLessonIds)) {
          S.removedLessonIds = merged;
          changed = true;
        }
        S.removedLessonsUpdatedAtMs = rCloudTs || Date.now();
      }
    }
    const removedSet = new Set(S.removedLessonIds);
    if (removedSet.size) {
      const beforeLen = S.notes.length;
      S.notes = S.notes.filter(n => !(n && n.syllabusKey && removedSet.has(n.id)));
      if (S.notes.length !== beforeLen) changed = true;
    }
    for (const row of (data || [])) {
      if (!row || !row.id || row.id === REMOVED_LESSONS_SYNC_ID) continue;
      const sylMatch = String(row.id || '').match(/^bsnt26-([a-z0-9]+)-lesson-(\d+)$/);
      if (sylMatch && removedSet.has(row.id)) continue;
      const existing = S.notes.find(x => x.id === row.id);
      const cloudTs = row.updated_at ? Date.parse(row.updated_at) : 0;
      const rawBlocks = Array.isArray(row.blocks) ? row.blocks : null;
      const metaBlk = rawBlocks ? rawBlocks.find(b => b && b.type === 'meta') : null;
      const cleanBlocks = rawBlocks ? rawBlocks.filter(b => b && b.type !== 'meta') : null;
      const nids = Array.isArray(row.nids)
        ? row.nids
        : (Array.isArray(metaBlk?.nids) ? metaBlk.nids : (existing?.nids || []));
      const isCustom = Boolean(metaBlk?.customLesson || /^lesson::/.test(String(row.id || '')) || existing?.customLesson);
      const incomingTid = (sylMatch && existing?.tid) ? existing.tid : (row.tid || existing?.tid || '');
      const incomingSid = row.sid || (existing?.sid || S.subjects[0]?.id || '');
      if (incomingTid && metaBlk?.topicName && Array.isArray(S.topics) && !S.topics.some(t => t && t.id === incomingTid)) {
        S.topics.push({ id: incomingTid, sid: incomingSid, name: String(metaBlk.topicName) });
        changed = true;
      }
      const incoming = {
        id: row.id,
        sid: incomingSid,
        tid: incomingTid,
        nids: [...new Set((nids || []).filter(Boolean))],
        name: row.name || (existing?.name || 'Bài soạn'),
        tags: row.tags || '',
        body: row.body || '',
        blocks: cleanBlocks && cleanBlocks.length ? cleanBlocks : (existing?.blocks || null),
        updatedBy: row.updated_by || 'Thành viên',
        updated: row.updated || today(),
        updatedAtMs: cloudTs || Date.now(),
        ...(sylMatch ? {
          syllabusKey: existing?.syllabusKey || sylMatch[1],
          sourceFile: existing?.sourceFile || ('bsnt26-' + sylMatch[1] + '-pdf'),
          order: existing?.order || Number(sylMatch[2])
        } : {}),
        ...(isCustom ? {
          customLesson: true,
          ...(Number.isFinite(Number(metaBlk?.order)) ? { order: Number(metaBlk.order) } : (existing?.order ? { order: existing.order } : {}))
        } : {})
      };
      if (existing) {
        if (!existing.updatedAtMs || cloudTs >= existing.updatedAtMs) {
          Object.assign(existing, incoming);
          changed = true;
        }
      } else {
        S.notes.push({
          ...incoming,
          created: row.updated || today(),
          step: 0,
          mastery: 0,
          due: ''
        });
        changed = true;
      }
    }
    if (typeof ensureAllSyllabusLessons === 'function' && ensureAllSyllabusLessons(S)) changed = true;
    if (typeof repairTaggedAndCblNotes === 'function' && repairTaggedAndCblNotes(S)) changed = true;
    if (changed) {
      await persist();
      if (!dlg.open) render();
    }
    if (!silent) toast('Đã đồng bộ bài soạn nhóm (' + (data || []).length + ' bài).');
  } catch (err) {
    sharedNotesOnline = false;
    if (!silent) toast('Lỗi đồng bộ bài soạn: ' + (err.message || 'Kiểm tra kết nối Supabase'));
  }
}

async function pushRemovedLessonsToCloud() {
  const client = getSbClient();
  if (!client || !currentUser) return false;
  const list = [...new Set(Array.isArray(S.removedLessonIds) ? S.removedLessonIds.filter(Boolean) : [])];
  try {
    const payload = {
      sid: '__meta__',
      tid: '',
      name: 'Danh sách bài đề cương đã bỏ',
      tags: '',
      body: '',
      blocks: [{ id: '__meta_removed__', type: 'meta', removedLessonIds: list }],
      updated_by: getMemberName(),
      updated: today(),
      updated_at: new Date().toISOString()
    };
    const updRes = await client
      .from('shared_notes')
      .update(payload)
      .eq('id', '__cbl_removed_lessons__')
      .select('id,updated_at');
    let serverRow = Array.isArray(updRes.data) ? updRes.data[0] : null;
    let error = updRes.error;
    if (!error && !serverRow) {
      const insRes = await client
        .from('shared_notes')
        .insert({ ...payload, id: '__cbl_removed_lessons__', user_id: currentUser.id })
        .select('id,updated_at');
      error = insRes.error;
      serverRow = Array.isArray(insRes.data) ? insRes.data[0] : null;
    }
    if (error) return false;
    S.removedLessonsUpdatedAtMs = serverRow?.updated_at ? Date.parse(serverRow.updated_at) : Date.now();
    return true;
  } catch {
    return false;
  }
}

async function pushNoteToCloud(noteObj, silent = true) {
  const client = getSbClient();
  if (!client || !currentUser || !noteObj) return false;
  try {
    const cleanBlocks = Array.isArray(noteObj.blocks) ? noteObj.blocks.filter(b => b && b.type !== 'meta') : [];
    const linkedIds = Array.isArray(noteObj.nids) ? [...new Set(noteObj.nids.filter(Boolean))] : [];
    const isCustom = Boolean(noteObj.customLesson || /^lesson::/.test(String(noteObj.id || '')));
    const customTopicName = (noteObj.tid && !/-group-\d+$/.test(String(noteObj.tid)) && Array.isArray(S.topics))
      ? (S.topics.find(t => t && t.id === noteObj.tid)?.name || '')
      : '';
    const needsMeta = linkedIds.length > 0 || isCustom || Boolean(customTopicName);
    const metaObj = { id: '__meta_nids__', type: 'meta', nids: linkedIds };
    if (isCustom) {
      metaObj.customLesson = true;
      if (Number.isFinite(Number(noteObj.order))) metaObj.order = Number(noteObj.order);
    }
    if (customTopicName) metaObj.topicName = customTopicName;
    const blocksPayload = needsMeta ? [...cleanBlocks, metaObj] : cleanBlocks;
    const updatePayload = {
      sid: noteObj.sid || '',
      tid: noteObj.tid || '',
      name: noteObj.name || 'Bài soạn',
      tags: noteObj.tags || '',
      body: noteObj.body || '',
      blocks: blocksPayload,
      updated_by: getMemberName(),
      updated: noteObj.updated || today(),
      updated_at: new Date().toISOString()
    };
    const updRes = await client
      .from('shared_notes')
      .update(updatePayload)
      .eq('id', noteObj.id)
      .select('id,updated_at');
    let serverRow = Array.isArray(updRes.data) ? updRes.data[0] : null;
    let error = updRes.error;
    if (!error && !serverRow) {
      const insRes = await client
        .from('shared_notes')
        .insert({ ...updatePayload, id: noteObj.id, user_id: currentUser.id })
        .select('id,updated_at');
      error = insRes.error;
      serverRow = Array.isArray(insRes.data) ? insRes.data[0] : null;
    }
    if (error) {
      if (/relation.*shared_notes|does not exist|schema cache/i.test(error.message || '')) {
        sharedNotesMissingTable = true;
        sharedNotesOnline = false;
        return false;
      }
      throw error;
    }
    sharedNotesMissingTable = false;
    sharedNotesOnline = true;
    noteObj.updatedBy = updatePayload.updated_by;
    const serverTs = serverRow?.updated_at ? Date.parse(serverRow.updated_at) : 0;
    noteObj.updatedAtMs = serverTs || Date.now();
    return true;
  } catch (err) {
    if (!silent) toast('Chưa đồng bộ được lên đám mây: ' + (err.message || 'lỗi mạng'));
    return false;
  }
}

function handleRemoteNoteDelete(deletedId) {
  if (!deletedId) return;
  const idx = S.notes.findIndex(x => x && x.id === deletedId);
  if (idx < 0) return;
  const target = S.notes[idx];
  if (target.syllabusKey) {
    target.blocks = [];
    target.body = '';
    target.learned = false;
    target.updatedBy = '';
    target.updatedAtMs = Date.now();
  } else {
    S.notes.splice(idx, 1);
    for (const k of ['files', 'events']) {
      S[k].filter(a => a && a.nid === deletedId).forEach(a => { a.nid = ''; });
    }
    S.reviews = S.reviews.filter(r => r && r.nid !== deletedId);
    if (activeNote === deletedId) activeNote = '';
  }
  persist().then(() => { if (!dlg.open) render(); }).catch(() => {});
}

function connectNotesStream(force = false) {
  const client = getSbClient();
  if (!client || !currentUser) return;
  if (!force && sbNotesChannel && sbNotesChannel.state === 'joined') return;
  if (sbNotesChannel) {
    try { client.removeChannel(sbNotesChannel); } catch {}
    sbNotesChannel = null;
  }
  try {
    sbNotesChannel = client.channel('cobala-shared-notes')
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'shared_notes' }, () => {
        syncSharedNotes(true);
      })
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'shared_notes' }, () => {
        syncSharedNotes(true);
      })
      .on('postgres_changes', { event: 'DELETE', schema: 'public', table: 'shared_notes' }, payload => {
        const oldId = payload?.old?.id;
        if (oldId) handleRemoteNoteDelete(oldId);
        else syncSharedNotes(true);
      })
      .subscribe(status => {
        if (status === 'SUBSCRIBED') sharedNotesOnline = true;
      });
  } catch {}
}


// === Chuyển đổi tệp Word (.docx) sang các khối bài soạn kiểu Notion / AppFlowy ===
async function ensureNoteJsZip() {
  if (window.JSZip) return window.JSZip;
  await new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = 'https://cdn.jsdelivr.net/npm/jszip@3.10.1/dist/jszip.min.js';
    s.onload = resolve;
    s.onerror = () => reject(new Error('Không tải được thư viện đọc tệp Word (JSZip). Kiểm tra kết nối mạng.'));
    document.head.appendChild(s);
  });
  return window.JSZip;
}

async function parseDocxToNotionBlocks(arrayBuffer) {
  const JSZipLib = await ensureNoteJsZip();
  const zip = await JSZipLib.loadAsync(arrayBuffer);
  const docFile = zip.file('word/document.xml');
  if (!docFile) throw new Error('Tệp .docx không hợp lệ hoặc không có nội dung văn bản.');
  const xmlText = await docFile.async('text');
  const parser = new DOMParser();
  const doc = parser.parseFromString(xmlText, 'application/xml');

  // Map rId -> image data URL / uploaded URL
  const relMap = {};
  const relsFile = zip.file('word/_rels/document.xml.rels');
  if (relsFile) {
    const relsDoc = parser.parseFromString(await relsFile.async('text'), 'application/xml');
    for (const rel of relsDoc.getElementsByTagName('Relationship')) {
      const rId = rel.getAttribute('Id');
      const target = rel.getAttribute('Target') || '';
      if (rId && /media\//i.test(target)) {
        relMap[rId] = target.startsWith('/') ? target.slice(1) : ('word/' + target.replace(/^\.\//, ''));
      }
    }
  }

  const uploadedCache = {};
  async function resolveRelImg(rId) {
    if (!rId || !relMap[rId]) return '';
    if (uploadedCache[rId]) return uploadedCache[rId];
    const zf = zip.file(relMap[rId]);
    if (!zf) return '';
    try {
      const blob = await zf.async('blob');
      const ext = (relMap[rId].split('.').pop() || 'png').toLowerCase();
      const mime = ext === 'jpg' || ext === 'jpeg' ? 'image/jpeg' : (ext === 'gif' ? 'image/gif' : 'image/png');
      const f = new File([blob], 'word-img.' + ext, { type: mime });
      const url = await uploadNoteImageFile(f);
      uploadedCache[rId] = url;
      return url;
    } catch {
      return '';
    }
  }

  function extractParaInlineHtml(pNode) {
    let html = '';
    const runs = pNode.getElementsByTagNameNS('*', 'r');
    for (const r of runs) {
      let txt = '';
      for (const ch of r.childNodes) {
        const ln = ch.localName;
        if (ln === 't') txt += ch.textContent || '';
        else if (ln === 'tab') txt += ' ';
        else if (ln === 'br') txt += '\n';
      }
      if (!txt) continue;
      let piece = esc(txt).replace(/\n/g, '<br>');
      const rPr = r.getElementsByTagNameNS('*', 'rPr')[0];
      if (rPr) {
        const hasTag = name => {
          const el = rPr.getElementsByTagNameNS('*', name)[0];
          if (!el) return false;
          const val = el.getAttribute('w:val') || el.getAttribute('val');
          return val !== '0' && val !== 'false' && val !== 'none';
        };
        if (hasTag('b')) piece = '<b>' + piece + '</b>';
        if (hasTag('i')) piece = '<i>' + piece + '</i>';
        if (hasTag('u')) piece = '<u>' + piece + '</u>';
        if (hasTag('highlight')) piece = '<mark>' + piece + '</mark>';
      }
      html += piece;
    }
    return html.trim();
  }

  function extractParaEmbedIds(pNode) {
    const ids = [];
    for (const blip of pNode.getElementsByTagNameNS('*', 'blip')) {
      const rId = blip.getAttribute('r:embed') || blip.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'embed');
      if (rId && !ids.includes(rId)) ids.push(rId);
    }
    return ids;
  }

  function detectBlockType(pNode, plainText, html) {
    const pPr = pNode.getElementsByTagNameNS('*', 'pPr')[0];
    let styleVal = '';
    let isList = false;
    let align = 'left';
    if (pPr) {
      const pStyle = pPr.getElementsByTagNameNS('*', 'pStyle')[0];
      styleVal = (pStyle?.getAttribute('w:val') || pStyle?.getAttribute('val') || '').toLowerCase();
      if (pPr.getElementsByTagNameNS('*', 'numPr').length) isList = true;
      const jc = pPr.getElementsByTagNameNS('*', 'jc')[0];
      const jv = (jc?.getAttribute('w:val') || jc?.getAttribute('val') || '').toLowerCase();
      if (jv === 'center') align = 'center';
      else if (jv === 'right') align = 'right';
      else if (jv === 'both') align = 'justify';
    }

    if (/^(title|heading1|heading 1|toc1)$/.test(styleVal)) return { type: 'h1', align };
    if (/^(subtitle|heading2|heading 2|toc2)$/.test(styleVal)) return { type: 'h2', align };
    if (/^(heading3|heading 3|heading4|heading 4)$/.test(styleVal)) return { type: 'h3', align };

    const t = plainText.trim();
    if (/^(☐|☑|\[ \]|\[x\]|\[X\])/.test(t)) return { type: 'todo', align, checked: /^(☑|\[x\]|\[X\])/.test(t) };
    if (/^(Lưu ý|Chú ý|Ghi nhớ|Bẫy đề|Bẫy thi|Quan trọng|Tiêu chuẩn vàng)\s*[:\-–]/i.test(t)) return { type: 'callout', align };
    if (isList || /^[•\-–+▪▫●○]\s+/.test(t)) return { type: 'bullet', align };

    // Heuristic heading detection for Word docs without Heading styles
    const isAllBold = html.startsWith('<b>') && html.endsWith('</b>') && t.length <= 115;
    if (t.length <= 105 && /^(PHẦN\s+[IVX0-9]+|CHƯƠNG\s+[IVX0-9]+|[IVX]+\.\s+\S)/i.test(t)) return { type: 'h1', align };
    if (t.length <= 100 && /^\d+\.\d+\.\d+\.?\s+\S/.test(t)) return { type: 'h3', align };
    if (t.length <= 100 && /^\d+\.\d+\.?\s+\S/.test(t)) return { type: 'h2', align };
    if (t.length <= 95 && /^\d+\.\s+[A-ZÀ-Ỹ]/.test(t) && (isAllBold || !t.endsWith('.'))) return { type: 'h1', align };
    if (isAllBold && t.length >= 4 && t.length <= 85 && !t.endsWith('.')) return { type: 'h2', align };

    return { type: 'p', align };
  }

  const body = doc.getElementsByTagNameNS('*', 'body')[0];
  if (!body) return [nbDefaultBlock('p')];
  const blocks = [];

  for (const child of body.childNodes) {
    const ln = child.localName;
    if (ln === 'p') {
      const embedIds = extractParaEmbedIds(child);
      const html = extractParaInlineHtml(child);
      const plain = html.replace(/<[^>]+>/g, '').trim();

      if (plain) {
        const meta = detectBlockType(child, plain, html);
        let cleanHtml = html;
        if (meta.type === 'bullet') cleanHtml = cleanHtml.replace(/^(\s*<b>)?[•\-–+▪▫●○]\s+/, '$1');
        if (meta.type === 'todo') cleanHtml = cleanHtml.replace(/^(☐|☑|\[ \]|\[x\]|\[X\])\s*/, '');
        blocks.push(nbDefaultBlock(meta.type, {
          html: cleanHtml,
          align: meta.align,
          ...(meta.type === 'todo' ? { checked: Boolean(meta.checked) } : {}),
          ...(meta.type === 'callout' ? { icon: '🩺', tone: 'green' } : {})
        }));
      }
      for (const rId of embedIds) {
        const src = await resolveRelImg(rId);
        if (src) blocks.push(nbDefaultBlock('image', { src, align: 'center', width: 80 }));
      }
    } else if (ln === 'tbl') {
      const rows = [];
      for (const tr of child.getElementsByTagNameNS('*', 'tr')) {
        const rowCells = [];
        for (const tc of tr.getElementsByTagNameNS('*', 'tc')) {
          const ps = [...tc.getElementsByTagNameNS('*', 'p')];
          const cellHtml = ps.map(p => extractParaInlineHtml(p)).filter(Boolean).join('<br>');
          rowCells.push(cellHtml);
        }
        if (rowCells.length) rows.push(rowCells);
      }
      if (rows.length) blocks.push(nbDefaultBlock('table', { rows }));
    }
  }

  return blocks.length ? blocks : [nbDefaultBlock('p')];
}

async function convertStoredWordFileToNotion(fileId) {
  const f = sharedFiles.find(x => x.id === fileId) || S.files.find(x => x.id === fileId);
  if (!f) return toast('Không tìm thấy tệp Word.');
  toast('Đang chuyển đổi tệp Word sang trình soạn thảo…');
  try {
    let ab;
    if (f.data) {
      const b64 = f.data.slice(f.data.indexOf(',') + 1);
      const bin = atob(b64);
      const u8 = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
      ab = u8.buffer;
    } else if (f.publicUrl) {
      const res = await fetch(f.publicUrl);
      if (!res.ok) throw new Error('Không tải được tệp Word từ Supabase.');
      ab = await res.arrayBuffer();
    } else {
      throw new Error('Không có dữ liệu tệp Word để chuyển đổi.');
    }

    const mdRes = (typeof window !== 'undefined' && window.MarkItDownDocx)
      ? await window.MarkItDownDocx.convertDocxToBlocks(ab, { uploadImage: uploadNoteImageFile })
      : { blocks: await parseDocxToNotionBlocks(ab), markdown: '' };
    const blocks = mdRes.blocks;
    const bodyHtml = blocksToHtml(blocks);
    const cleanTitle = String(f.name || 'Bài soạn từ Word').replace(/\.docx$/i, '').normalize('NFC');
    const linked = f.nid ? note(f.nid) : null;
    let targetNote = null;

    if (linked && confirm('Tệp này đang gắn với bài "' + linked.name + '". Bấm OK để cập nhật trực tiếp vào bài đó (bấm Cancel để tạo bài soạn mới riêng biệt).')) {
      linked.blocks = blocks;
      linked.body = bodyHtml;
      if (mdRes.markdown) linked.markdown = mdRes.markdown;
      linked.updated = today();
      linked.updatedBy = getMemberName();
      linked.updatedAtMs = Date.now();
      targetNote = linked;
    } else {
      const newId = uid();
      targetNote = {
        id: newId,
        sid: f.sid || S.subjects[0]?.id || '',
        tid: f.tid || '',
        name: cleanTitle,
        tags: (f.tags || '').replace(/\s*\[?#[A-Za-z0-9_-]{2,24}\]?/g, '').trim(),
        body: bodyHtml,
        blocks,
        ...(mdRes.markdown ? { markdown: mdRes.markdown } : {}),
        created: today(),
        updated: today(),
        updatedBy: getMemberName(),
        updatedAtMs: Date.now(),
        step: 0,
        mastery: 0,
        due: ''
      };
      S.notes.push(targetNote);
      if (!f.nid) f.nid = newId;
    }

    await persist();
    if (getSbClient() && currentUser) await pushNoteToCloud(targetNote, true);
    activeNote = targetNote.id;
    libTab = 'notes';
    dlg.close();
    render();
    openNotionNoteEditor(targetNote);
    toast('Đã chuyển đổi Word thành ' + blocks.length + ' đoạn bài soạn!');
  } catch (err) {
    toast('Lỗi chuyển đổi Word: ' + (err?.message || 'Vui lòng thử lại.'));
  }
}

function defaultAuthorTagName() {
  try {
    const icId = localStorage.getItem('co_ba_la_member_icon') || '';
    if (icId === 'koi') return 'Cá';
    if (icId === 'seiryu') return 'LMD';
    if (icId === 'doraemon') return 'Bi';
  } catch {}
  return typeof getMemberName === 'function' ? getMemberName() : 'LMD';
}

function mergeNoteTags(...parts) {
  const seen = new Set();
  const out = [];
  for (const p of parts) {
    for (const raw of String(p || '').split(/[,;]+/)) {
      const t = raw.trim();
      if (!t) continue;
      const k = typeof normalize === 'function' ? normalize(t) : t.toLowerCase();
      if (!seen.has(k)) {
        seen.add(k);
        out.push(t);
      }
    }
  }
  return out.join(', ');
}

function importLocalWordToNewNotionNote() {
  if (!needSub()) return;
  const defAuthor = defaultAuthorTagName();
  const presets = [
    { name: 'Cá', icon: 'koi' },
    { name: 'Bi', icon: 'doraemon' },
    { name: 'LMD', icon: 'seiryu' },
    { name: 'Bài soạn tại buổi học', icon: '' }
  ];
  const presetHtml = presets.map(p => {
    const on = (typeof normalize === 'function' ? normalize(defAuthor) === normalize(p.name) : defAuthor === p.name);
    const ico = p.icon && typeof personalIconSvg === 'function' ? personalIconSvg(p.icon) : '📝';
    return '<button type="button" class="chip' + (on ? ' on' : '') + '" data-word-author="' + esc(p.name) + '">' + ico + ' ' + esc(p.name) + '</button>';
  }).join('');

  form('Tạo bài soạn từ tệp Word (.docx)',
    '<label>Chọn tệp Word (.docx)<input type="file" name="docxFile" required accept=".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document"></label>' +
    '<div style="margin:8px 0 4px"><small class="muted" style="display:block;margin-bottom:6px">Chọn nhanh loại bài / người soạn (tự gắn vào Tag):</small>' +
      '<div class="filters" id="wordAuthorPresets" style="margin:0">' + presetHtml + '</div>' +
    '</div>' +
    field('Loại bài / Tên người soạn (Tag)', 'authorTag', defAuthor, 'text', true) +
    field('Tag bổ sung (tùy chọn, vd: #SAN-77, Bài 77)', 'extraTags', '', 'text', false),
    async (v, f) => {
      const file = f.elements.docxFile?.files?.[0];
      if (!file) throw new Error('Vui lòng chọn tệp .docx');
      const authorTagVal = String(v.authorTag || '').trim() || getMemberName();
      const authorName = (typeof normalize === 'function' && normalize(authorTagVal) === 'bai soan tai buoi hoc') ? getMemberName() : authorTagVal;
      toast('Đang chuyển Word (.docx) → Markdown chuẩn MarkItDown…');
      const ab = await file.arrayBuffer();
      const mdRes = (typeof window !== 'undefined' && window.MarkItDownDocx)
        ? await window.MarkItDownDocx.convertDocxToBlocks(ab, { uploadImage: uploadNoteImageFile })
        : { blocks: await parseDocxToNotionBlocks(ab), markdown: '' };
      const blocks = mdRes.blocks;
      const bodyHtml = blocksToHtml(blocks);
      const cleanTitle = file.name.replace(/\.docx$/i, '').normalize('NFC');
      const tagHit = typeof resolveLessonFromTagsOrName === 'function'
        ? resolveLessonFromTagsOrName(mergeNoteTags(authorTagVal, v.extraTags), '', S.subjects[0]?.id || '')
        : null;
      const matched = tagHit
        ? { sid: tagHit.sid, tid: tagHit.tid || '', nid: tagHit.id }
        : (typeof autoMatchLessonForFile === 'function' ? autoMatchLessonForFile(file.name, S.subjects[0]?.id || '') : { sid: S.subjects[0]?.id || '', tid: '', nid: '' });
      const matchedLesson = matched.nid && typeof note === 'function' ? note(matched.nid) : null;
      const newNote = {
        id: uid(),
        sid: matched.sid || S.subjects[0]?.id || '',
        tid: matchedLesson ? (matchedLesson.tid || '') : (matched.tid || ''),
        nids: matched.nid ? [matched.nid] : [],
        name: cleanTitle,
        tags: mergeNoteTags('Nhập từ Word', authorTagVal, v.extraTags),
        body: bodyHtml,
        blocks,
        ...(mdRes.markdown ? { markdown: mdRes.markdown } : {}),
        created: today(),
        updated: today(),
        updatedBy: authorName,
        updatedAtMs: Date.now(),
        step: 0,
        mastery: 0,
        due: ''
      };
      S.notes.push(newNote);
      await persist();
      if (getSbClient() && currentUser) await pushNoteToCloud(newNote, true);
      activeNote = newNote.id;
      libTab = 'notes';
      dlg.close();
      render();
      openNotionNoteEditor(newNote);
      toast('Đã tạo bài soạn (' + blocks.length + ' đoạn) · Người soạn: ' + authorName);
    }, 'Tạo bài từ Word');

  const formEl = dlg.querySelector('form');
  const authorIn = formEl?.elements?.authorTag;
  const presetsWrap = formEl?.querySelector('#wordAuthorPresets');
  if (presetsWrap && authorIn) {
    const syncAuthorBtns = () => {
      const cur = typeof normalize === 'function' ? normalize(authorIn.value.trim()) : authorIn.value.trim().toLowerCase();
      presetsWrap.querySelectorAll('[data-word-author]').forEach(b => {
        const val = typeof normalize === 'function' ? normalize(b.dataset.wordAuthor) : b.dataset.wordAuthor.toLowerCase();
        b.classList.toggle('on', cur === val);
      });
    };
    presetsWrap.addEventListener('click', ev => {
      const b = ev.target.closest('[data-word-author]');
      if (!b) return;
      authorIn.value = b.dataset.wordAuthor;
      syncAuthorBtns();
    });
    authorIn.addEventListener('input', syncAuthorBtns);
  }
}

// === Notion / AppFlowy Block Editor Modal ===
function openNotionNoteEditor(n = {}) {
  if (!needSub()) return;
  const pInfo = typeof parsePersonalNoteId === 'function' ? parsePersonalNoteId(n.id) : null;
  const sLessonId = typeof parseSessionNoteId === 'function' ? parseSessionNoteId(n.id) : '';
  let personalLessonId = n._personalLessonId || pInfo?.lessonId || '';
  let sessionLessonId = sLessonId || '';
  const linkedLessonId = personalLessonId || sessionLessonId;
  let personalIconId = n._authorIcon || pInfo?.iconId || (personalLessonId ? 'doraemon' : (sessionLessonId ? 'session' : ''));
  const pendingDeletedCloudIds = new Set();
  const isNew = !n.id;
  const noteId = n.id || (personalLessonId ? ('pnote::' + personalLessonId + '::' + personalIconId) : uid());
  let state = {
    id: noteId,
    name: n.name || '',
    sid: n.sid || S.subjects[0]?.id || '',
    tid: n.tid || '',
    nids: Array.isArray(n.nids) ? [...new Set(n.nids.filter(Boolean))] : [],
    tags: n.tags || '',
    blocks: (() => {
      const contentBlocks = Array.isArray(n.blocks) ? n.blocks.filter(b => b && b.type !== 'meta') : [];
      const base = contentBlocks.length ? JSON.parse(JSON.stringify(contentBlocks)) : htmlToBlocks(n.body || '');
      return repairLegacyPipeFrames(base);
    })(),
    _linkEventId: n._linkEventId || ''
  };

  let activeBlockId = state.blocks[0]?.id || '';
  let activeColSide = null; // 'left' | 'right' | null
  let selectedImgIdx = -1;
  let activeTblCell = { idx: -1, r: 0, c: 0 };
  let wcLastTextColor = '#d32f45';
  let wcLastHiliteColor = '#fef08a';
  let wcRecentTextColors = [];
  try {
    const savedTc = localStorage.getItem('co_ba_la_wc_text_color');
    const savedHc = localStorage.getItem('co_ba_la_wc_hilite_color');
    const savedRec = JSON.parse(localStorage.getItem('co_ba_la_wc_recent_colors') || '[]');
    if (savedTc) wcLastTextColor = savedTc;
    if (savedHc) wcLastHiliteColor = savedHc;
    if (Array.isArray(savedRec)) wcRecentTextColors = savedRec.slice(0, 8);
  } catch {}
  let dragIdx = -1;
  let slashTargetIdx = -1;
  let slashQuery = '';
  let sidebarOpen = window.innerWidth > 900;
  let wcRibbonTab = 'home';
  let wcPageMode = true;
  let wcShowRuler = true;
  let wcShowMarks = false;
  let wcPageMargin = 48;
  let topicSearchQuery = '';
  let formatPainter = null;
  let lastRepeatAction = null;
  let autoSaveTimer = null;
  let syncStatusText = sharedNotesOnline
    ? '● Sẵn sàng tự động đồng bộ · ' + getMemberName()
    : (sharedNotesMissingTable ? '○ Lưu cục bộ (chạy SQL bảng shared_notes để đồng bộ nhóm)' : '○ Đang kết nối đồng bộ…');

  modal(
    personalLessonId
      ? ('✍ Bài soạn cá nhân · ' + (typeof personalIconMeta === 'function' ? personalIconMeta(personalIconId).label : personalIconId))
      : (isNew ? 'Viết bài soạn · Trình soạn thảo Word' : 'Soạn bài · Trình soạn thảo Word'),
    '<div class="nb-shell wc-shell">' +
      '<div class="nb-topbar">' +
        '<div class="row">' +
          '<button type="button" class="chip" id="nbToggleSide" title="Ẩn/hiện Điều hướng & Mục lục">☰ Điều hướng</button>' +
          '<div class="wc-tabs" id="wcRibbonTabs" role="tablist">' +
            '<button type="button" class="wc-tab on" data-wc-tab="home">Trang đầu</button>' +
            '<button type="button" class="wc-tab" data-wc-tab="insert">Chèn</button>' +
            '<button type="button" class="wc-tab" data-wc-tab="view">Xem &amp; Xuất</button>' +
          '</div>' +
          '<span class="nb-sync-pill" id="nbSyncPill">' + esc(syncStatusText) + '</span>' +
        '</div>' +
        '<div class="row">' +
          '<div class="nb-dlg-size-grp" id="nbDlgSizeGrp" title="Chỉnh kích thước cửa sổ bài soạn">' +
            '<button type="button" data-dlg-sz="compact">Vừa</button>' +
            '<button type="button" data-dlg-sz="wide">Rộng</button>' +
            '<button type="button" data-dlg-sz="full">Full</button>' +
          '</div>' +
          '<button type="button" class="chip" id="nbFindToggleBtn" title="Tìm &amp; Thay thế (Ctrl+F)">' + WC_ICONS.find + ' Tìm</button>' +
          '<button type="button" class="chip" id="nbImportDocxBtn" title="Nhập nội dung từ tệp Word (.docx)">' + WC_ICONS.page + ' Nhập Word</button>' +
          '<button type="button" class="chip" id="nbSyncNowBtn">↻ Đồng bộ</button>' +
          '<button type="button" class="chip nb-del-note-btn" id="nbDeleteNoteBtn" title="Xóa bài soạn này">🗑 Xóa bài</button>' +
          '<button type="button" class="primary" id="nbSaveCloseBtn">✓ Lưu &amp; Đóng</button>' +
        '</div>' +
      '</div>' +

      '<div class="nb-toolbar wc-ribbon" id="nbToolbar">' +
        '<div class="wc-pane on" data-wc-pane="home">' +
          '<div class="nb-tb-group wc-styles-gal">' +
            '<button type="button" data-turn="p" title="Kiểu Chuẩn (Normal)">Chuẩn</button>' +
            '<button type="button" data-turn="h1" title="Tiêu đề 1 (Heading 1)"><b>H1</b></button>' +
            '<button type="button" data-turn="h2" title="Tiêu đề 2 (Heading 2)"><b>H2</b></button>' +
            '<button type="button" data-turn="h3" title="Tiêu đề 3 (Heading 3)"><b>H3</b></button>' +
            '<button type="button" data-turn="quote" title="Trích dẫn (gõ > )">❝</button>' +
            '<button type="button" data-turn="callout" title="Hộp nhấn mạnh Callout">' + WC_ICONS.callout + '</button>' +
          '</div>' +
          '<span class="nb-tb-sep"></span>' +
          '<div class="nb-tb-group">' +
            '<button type="button" data-fmt="bold" title="In đậm từ/đoạn (Ctrl+B)"><b>B</b></button>' +
            '<button type="button" data-fmt="italic" title="In nghiêng (Ctrl+I)"><i>I</i></button>' +
            '<button type="button" data-fmt="underline" title="Gạch dưới (Ctrl+U)"><u>U</u></button>' +
            '<button type="button" data-fmt="strikeThrough" title="Gạch ngang"><s>ab</s></button>' +
            '<button type="button" data-fmt="subscript" title="Chỉ số dưới (vd: CO₂, O₂)">x₂</button>' +
            '<button type="button" data-fmt="superscript" title="Chỉ số trên (vd: Ca²⁺, m²)">x²</button>' +
            '<button type="button" data-fmt="changeCase" title="Đổi kiểu chữ: thường / HOA / Đầu Từ">Aa</button>' +
            '<span class="wc-split-btn" id="wcHiliteSplit">' +
              '<button type="button" class="wc-split-main" data-fmt="hilite" title="Tô sáng bằng màu hiện tại (Highlight)"><svg width="16" height="15" viewBox="0 0 16 16" fill="none"><text x="2.5" y="10.5" font-size="9.5" font-weight="700" fill="currentColor" font-family="serif">ab</text><rect id="wcHiliteSwatch" x="2" y="12.2" width="12" height="2.4" rx=".8" fill="#fef08a" stroke="rgba(0,0,0,.18)" stroke-width=".4"/></svg></button>' +
              '<button type="button" class="wc-split-caret" data-color-pop="hilite" title="Chọn màu tô sáng (Highlight)">▾</button>' +
            '</span>' +
            '<span class="wc-split-btn" id="wcColorSplit">' +
              '<button type="button" class="wc-split-main" data-fmt="textColor" title="Màu chữ hiện tại (Font Color)"><svg width="15" height="15" viewBox="0 0 16 16" fill="none"><text x="4" y="10.8" font-size="10.5" font-weight="800" fill="currentColor" font-family="sans-serif">A</text><rect id="wcColorSwatch" x="2.5" y="12.4" width="11" height="2.2" rx=".7" fill="#d32f45"/></svg></button>' +
              '<button type="button" class="wc-split-caret" data-color-pop="text" title="Chọn màu chữ (Font Color)">▾</button>' +
            '</span>' +
            '<button type="button" id="nbFormatPainterBtn" title="Sao chép định dạng (Format Painter)">' + WC_ICONS.painter + '</button>' +
            '<button type="button" data-fmt="clear" title="Xóa tất cả định dạng (Clear Formatting)">' + WC_ICONS.clearFmt + '</button>' +
          '</div>' +
          '<span class="nb-tb-sep"></span>' +
          '<div class="nb-tb-group">' +
            '<button type="button" data-turn="bullet" title="Gạch đầu dòng (gõ - hoặc * )">' + WC_ICONS.bullet + '</button>' +
            '<button type="button" data-turn="numbered" title="Danh sách số (gõ 1. )">' + WC_ICONS.numbered + '</button>' +
            '<button type="button" data-turn="todo" title="Checklist (gõ [] )">' + WC_ICONS.todo + '</button>' +
            '<button type="button" data-turn="toggle" title="Mục thu gọn Toggle (gõ >> )">' + WC_ICONS.toggle + '</button>' +
            '<button type="button" id="nbOutdentBtn" title="Giảm thụt lề (Shift+Tab)">' + WC_ICONS.outdent + '</button>' +
            '<button type="button" id="nbIndentBtn" title="Tăng thụt lề (Tab)">' + WC_ICONS.indent + '</button>' +
            '<button type="button" data-align="left" title="Căn trái"><svg width="14" height="14" viewBox="0 0 16 16" fill="currentColor"><path d="M2 3h12v1.5H2zm0 3.5h8V8H2zm0 3.5h12v1.5H2zm0 3.5h8V15H2z"/></svg></button>' +
            '<button type="button" data-align="center" title="Căn giữa"><svg width="14" height="14" viewBox="0 0 16 16" fill="currentColor"><path d="M2 3h12v1.5H2zm2 3.5h8V8H4zm-2 3.5h12v1.5H2zm2 3.5h8V15H4z"/></svg></button>' +
            '<button type="button" data-align="right" title="Căn phải"><svg width="14" height="14" viewBox="0 0 16 16" fill="currentColor"><path d="M2 3h12v1.5H2zm4 3.5h8V8H6zm-4 3.5h12v1.5H2zm4 3.5h8V15H6z"/></svg></button>' +
            '<button type="button" data-align="justify" title="Căn đều"><svg width="14" height="14" viewBox="0 0 16 16" fill="currentColor"><path d="M2 3h12v1.5H2zm0 3.5h12V8H2zm0 3.5h12v1.5H2zm0 3.5h12V15H2z"/></svg></button>' +
            '<button type="button" id="nbMarksBtn" title="Hiện/ẩn ký tự định dạng đoạn (¶)">¶</button>' +
          '</div>' +
        '</div>' +

        '<div class="wc-pane" data-wc-pane="insert">' +
          '<div class="nb-tb-group">' +
            '<button type="button" data-ins="image" class="img-add-btn" title="Chèn hình ảnh (kéo thả / Ctrl+V)">' + WC_ICONS.image + ' Hình ảnh</button>' +
            '<button type="button" data-ins="table" title="Chèn bảng so sánh">' + WC_ICONS.table + ' Bảng</button>' +
            '<button type="button" data-ins="cols" title="Chèn khối 2 cột Chữ &amp; Hình">' + WC_ICONS.cols + ' 2 cột</button>' +
            '<button type="button" data-ins="math" title="Chèn công thức Y khoa / LaTeX">' + WC_ICONS.math + ' Công thức</button>' +
            '<button type="button" data-ins="toggle" title="Chèn mục thu gọn">' + WC_ICONS.toggle + ' Toggle</button>' +
            '<button type="button" data-ins="callout" title="Chèn hộp nhấn mạnh">' + WC_ICONS.callout + ' Callout</button>' +
            '<button type="button" data-fmt="link" title="Chèn liên kết (Ctrl+K)">' + WC_ICONS.link + ' Liên kết</button>' +
            '<button type="button" data-ins="divider" title="Đường kẻ phân cách">' + WC_ICONS.divider + ' Đường kẻ</button>' +
          '</div>' +
        '</div>' +

        '<div class="wc-pane" data-wc-pane="view">' +
          '<div class="nb-tb-group">' +
            '<button type="button" id="wcPageModeBtn" class="on" title="Chế độ trang giấy Word (A4)">' + WC_ICONS.page + ' Trang giấy</button>' +
            '<button type="button" id="wcRulerBtn" class="on" title="Hiện/ẩn thước kẻ ngang">' + WC_ICONS.ruler + ' Thước kẻ</button>' +
            '<button type="button" id="wcMarksViewBtn" title="Hiện/ẩn ký tự đoạn ¶">¶ Ký tự ẩn</button>' +
            '<button type="button" id="wcExportDocBtn" title="Tải về tệp Word (.doc)">' + WC_ICONS.exportDoc + ' Xuất Word (.doc)</button>' +
            '<button type="button" id="wcPrintPdfBtn" title="In hoặc xuất PDF">' + WC_ICONS.print + ' In / PDF</button>' +
          '</div>' +
        '</div>' +

        '<div class="wc-quick-right">' +
          '<div class="nb-tb-group">' +
            '<button type="button" id="nbUndoBtn" title="Hoàn tác (Ctrl+Z)" disabled>' + WC_ICONS.undo + '</button>' +
            '<button type="button" id="nbRedoBtn" title="Làm lại (Ctrl+Y)" disabled>' + WC_ICONS.redo + '</button>' +
          '</div>' +
          '<span class="nb-tb-sep"></span>' +
          '<div class="nb-tb-group">' +
            '<button type="button" id="nbFontDecBtn" title="Giảm cỡ chữ (Ctrl+Shift+-)">A−</button>' +
            '<button type="button" id="nbFontSizeBtn" class="nb-fs-pick" title="Chọn cỡ chữ bài soạn"><span data-nb-fontsize-lbl>' + (typeof getNoteFontSize === 'function' ? getNoteFontSize() : 17) + 'px</span> ▾</button>' +
            '<button type="button" id="nbFontIncBtn" title="Tăng cỡ chữ (Ctrl+Shift++)">A+</button>' +
          '</div>' +
        '</div>' +
      '</div>' +

      '<div class="wc-find-bar" id="wcFindBar" hidden>' +
        '<input type="text" id="wcFindInp" placeholder="Tìm trong bài (Ctrl+F)…">' +
        '<span class="wc-find-cnt" id="wcFindCnt">0/0</span>' +
        '<button type="button" class="chip" id="wcFindPrevBtn" title="Kết quả trước">↑</button>' +
        '<button type="button" class="chip" id="wcFindNextBtn" title="Kết quả tiếp">↓</button>' +
        '<input type="text" id="wcReplaceInp" placeholder="Thay bằng…">' +
        '<button type="button" class="chip" id="wcReplaceOneBtn">Thay</button>' +
        '<button type="button" class="chip" id="wcReplaceAllBtn">Thay tất cả</button>' +
        '<button type="button" class="chip" id="wcFindCloseBtn" title="Đóng (Esc)">✕</button>' +
      '</div>' +

      '<div class="nb-workspace" id="nbWorkspace">' +
        '<aside class="nb-sidebar" id="nbSidebar"></aside>' +
        '<div class="nb-sidebar-resizer" id="nbSidebarResizer" title="Kéo thả để chỉnh độ rộng thanh bên trái"></div>' +
        '<div class="nb-canvas-wrap wc-page-mode" id="nbCanvasWrap">' +
          '<div class="wc-ruler" id="wcRuler"><div class="wc-ruler-inner" id="wcRulerInner"></div></div>' +
          '<div class="nb-drop-overlay" id="nbDropOverlay">🖼 Thả hình ảnh vào đây để chèn ngay vào bài soạn</div>' +
          '<div class="nb-page">' +
            '<input type="text" class="nb-title-input" id="nbTitleInput" value="' + esc(state.name) + '" placeholder="Tiêu đề bài soạn (vd: Ung thư gan nguyên phát)…">' +
            '<input hidden style="display:none" type="file" id="nbAttachFilePicker" multiple accept=".pdf,.docx,.pptx,.png,.jpg,.jpeg">' +
            '<div class="nb-blocks" id="nbBlocks"></div>' +
          '</div>' +
        '</div>' +
      '</div>' +

      '<div class="wc-statusbar" id="wcStatusBar">' +
        '<span id="wcStatusInfo">0 khối · 0 từ · Tiếng Việt</span>' +
        '<span class="wc-status-hint">F4: Lặp lại · Ctrl+B/I/U: Định dạng từ · Ctrl+F: Tìm &amp; Thay thế · gõ -> / >= / +- tự đổi ký hiệu</span>' +
      '</div>' +

      '<div class="nb-slash-menu" id="nbSlashMenu" hidden></div>' +
      '<div class="wc-color-pop" id="wcColorPop" hidden></div>' +
      '<div class="nb-float-bar" id="nbFloatBar" hidden>' +
        '<select id="nbFloatTurnInto" title="Đổi loại khối (Turn Into)">' +
          '<option value="p">¶ Đoạn văn</option>' +
          '<option value="h1">H1 Tiêu đề lớn</option>' +
          '<option value="h2">H2 Tiêu đề vừa</option>' +
          '<option value="h3">H3 Tiêu đề nhỏ</option>' +
          '<option value="bullet">• Gạch đầu dòng</option>' +
          '<option value="numbered">1. Đánh số</option>' +
          '<option value="todo">☑ Checklist</option>' +
          '<option value="toggle">▸ Toggle</option>' +
          '<option value="callout">💡 Callout</option>' +
          '<option value="quote">❝ Trích dẫn</option>' +
        '</select>' +
        '<button type="button" data-fmt="bold" title="In đậm"><b>B</b></button>' +
        '<button type="button" data-fmt="italic" title="In nghiêng"><i>I</i></button>' +
        '<button type="button" data-fmt="underline" title="Gạch dưới"><u>U</u></button>' +
        '<button type="button" data-fmt="strikeThrough" title="Gạch ngang"><s>ab</s></button>' +
        '<span class="wc-split-btn wc-split-mini">' +
          '<button type="button" class="wc-split-main" data-fmt="hilite" title="Tô sáng"><svg width="15" height="14" viewBox="0 0 16 16" fill="none"><text x="2.5" y="10.5" font-size="9.5" font-weight="700" fill="currentColor" font-family="serif">ab</text><rect class="wc-hilite-swatch" x="2" y="12.2" width="12" height="2.4" rx=".8" fill="#fef08a" stroke="rgba(0,0,0,.18)" stroke-width=".4"/></svg></button>' +
          '<button type="button" class="wc-split-caret" data-color-pop="hilite" title="Chọn màu tô sáng">▾</button>' +
        '</span>' +
        '<span class="wc-split-btn wc-split-mini">' +
          '<button type="button" class="wc-split-main" data-fmt="textColor" title="Màu chữ"><svg width="15" height="14" viewBox="0 0 16 16" fill="none"><text x="4" y="10.8" font-size="10.5" font-weight="800" fill="currentColor" font-family="sans-serif">A</text><rect class="wc-color-swatch" x="2.5" y="12.4" width="11" height="2.2" rx=".7" fill="#d32f45"/></svg></button>' +
          '<button type="button" class="wc-split-caret" data-color-pop="text" title="Chọn màu chữ">▾</button>' +
        '</span>' +
        '<button type="button" data-fmt="link" title="Chèn liên kết (Ctrl+K)">' + WC_ICONS.link + '</button>' +
        '<button type="button" data-fmt="clear" title="Xóa định dạng">' + WC_ICONS.clearFmt + '</button>' +
      '</div>' +
      '<input hidden style="display:none" type="file" id="nbImgPicker" accept="image/*" multiple>' +
      '<input hidden style="display:none" type="file" id="nbDocxPicker" accept=".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document">' +
    '</div>'
  );
  dlg.classList.add('fullscreen-dialog');
  dlg.querySelector('#nbDlgResizer')?.remove();
  const dlgResizer = document.createElement('div');
  dlgResizer.className = 'nb-dlg-resizer';
  dlgResizer.id = 'nbDlgResizer';
  dlgResizer.title = 'Kéo thả góc dưới bên phải để chỉnh kích thước cửa sổ';
  dlg.appendChild(dlgResizer);

  const syncPill = dlg.querySelector('#nbSyncPill');
  const sidebarEl = dlg.querySelector('#nbSidebar');
  const workspaceEl = dlg.querySelector('#nbWorkspace');
  const canvasWrap = dlg.querySelector('#nbCanvasWrap');
  const dropOverlay = dlg.querySelector('#nbDropOverlay');
  const titleInput = dlg.querySelector('#nbTitleInput');
  const attachFilePicker = dlg.querySelector('#nbAttachFilePicker');
  const blocksEl = dlg.querySelector('#nbBlocks');
  const slashMenu = dlg.querySelector('#nbSlashMenu');
  const imgPicker = dlg.querySelector('#nbImgPicker');

  let pendingImgTarget = null; // { idx, side: null|'left'|'right' }
  let attachLinkOpen = false;
  let attachKindPick = 'Bộ môn';

  async function saveAttachedFileRecord(rec) {
    const client = getSbClient();
    if (client && currentUser) {
      const fullRow = {
        id: rec.id,
        user_id: currentUser.id,
        name: rec.name,
        storage_path: rec.storagePath || '',
        public_url: rec.publicUrl || '',
        cover_url: '',
        doc_code: '',
        size: rec.size || 0,
        sid: state.sid || '',
        tid: state.tid || '',
        nid: state.id,
        kind: rec.kind || 'Tham khảo',
        ext: rec.ext || 'pdf',
        tags: rec.tags || '',
        uploaded_by: getMemberName(),
        updated: today()
      };
      let { data: dbRow, error: dbErr } = await client.from('shared_files').insert(fullRow).select().single();
      if (dbErr && /column.*(cover_url|doc_code)/i.test(dbErr.message || '')) {
        const { cover_url, doc_code, ...fb } = fullRow;
        const retry = await client.from('shared_files').insert(fb).select().single();
        dbRow = retry.data; dbErr = retry.error;
      }
      if (dbErr) throw dbErr;
      const mapped = mapSbRow(dbRow || fullRow);
      if (!sharedFiles.some(x => x.id === mapped.id)) sharedFiles.unshift(mapped);
      sharedOnline = true;
      return mapped;
    }
    S.files.push({ ...rec, sid: state.sid || '', tid: state.tid || '', nid: state.id, updated: today(), uploadedBy: getMemberName() });
    await persist();
    return rec;
  }

  function renderAttachStrip() {
    const attachStrip = sidebarEl?.querySelector('#nbAttachStrip');
    if (!attachStrip) return;
    const attached = typeof filesForNote === 'function' ? filesForNote(state.id) : [];
    const chipsHtml = attached.length
      ? attached.map(f => {
          const canDel = !/^bsnt26-.*-pdf$/.test(String(f.id)) && (!f.shared || (typeof canDeleteShared === 'function' && canDeleteShared(f)));
          const prefix = typeof docChipPrefix === 'function' ? docChipPrefix(f) : '📄 ';
          return '<div class="nb-attach-item">' +
            '<button type="button" class="nb-attach-chip" data-nb-open-file="' + esc(f.id) + '" title="' + esc(f.name) + '">' + prefix + '<span>' + esc(f.name) + '</span></button>' +
            (canDel ? '<button type="button" class="nb-attach-del" data-nb-del-file="' + esc(f.id) + '" title="Xóa tệp đính kèm">✕</button>' : '') +
          '</div>';
        }).join('')
      : '<small class="muted">Chưa có tài liệu đính kèm</small>';
    const catSelectOpts = (typeof DOC_CATS !== 'undefined' ? DOC_CATS : []).map(c => '<option value="' + esc(c.id) + '"' + (attachKindPick === c.id ? ' selected' : '') + '>' + esc(c.label) + '</option>').join('');
    const linkFormHtml = attachLinkOpen
      ? '<div class="nb-attach-link-form">' +
          '<input type="url" id="nbAttachLinkUrl" placeholder="Dán link Google Drive / URL (https://…)">' +
          '<input type="text" id="nbAttachLinkName" placeholder="Tên hiển thị (tùy chọn)">' +
          '<div class="row" style="gap:6px"><button type="button" class="primary" id="nbAttachLinkSave">Gắn link</button>' +
          '<button type="button" class="chip" id="nbAttachLinkCancel">Hủy</button></div>' +
        '</div>'
      : '';
    attachStrip.innerHTML =
      '<div class="nb-attach-head"><h4 class="clip-meta">' + (typeof ic === 'function' ? ic('clip') : '') + ' Tài liệu đính kèm (' + attached.length + ')</h4></div>' +
      '<div class="nb-attach-chips">' + chipsHtml + '</div>' +
      (catSelectOpts ? '<select id="nbAttachKindSel" class="nb-attach-kind-sel" title="Phân loại tài liệu khi tải lên hoặc gắn link">' + catSelectOpts + '</select>' : '') +
      '<div class="nb-attach-actions">' +
        '<button type="button" class="chip" id="nbAttachLinkToggle">🔗 + Link tài liệu</button>' +
        '<button type="button" class="chip" id="nbAttachUploadBtn">⬆ Tải tệp lên</button>' +
      '</div>' +
      linkFormHtml;
    const kindSel = attachStrip.querySelector('#nbAttachKindSel');
    if (kindSel) kindSel.onchange = () => { attachKindPick = kindSel.value || 'Bộ môn'; };

    attachStrip.querySelectorAll('[data-nb-open-file]').forEach(b => {
      b.onclick = async () => {
        const fid = b.dataset.nbOpenFile;
        const f = attached.find(x => x.id === fid);
        if (f?.publicUrl && /^https?:\/\//i.test(f.publicUrl)) {
          window.open(f.publicUrl, '_blank', 'noopener');
        } else {
          await saveAndSync(true);
          if (typeof fileDetail === 'function') fileDetail(fid);
        }
      };
    });
    attachStrip.querySelectorAll('[data-nb-del-file]').forEach(b => {
      b.onclick = async ev => {
        ev.stopPropagation();
        const fid = b.dataset.nbDelFile;
        const f = attached.find(x => x.id === fid);
        if (!f) return;
        let ok = false;
        if (f.shared && typeof deleteSharedFileById === 'function') {
          ok = await deleteSharedFileById(fid, true);
        } else if (typeof deleteLocalFileById === 'function') {
          ok = await deleteLocalFileById(fid, true);
        }
        if (ok) renderAttachStrip();
      };
    });
    const linkToggle = attachStrip.querySelector('#nbAttachLinkToggle');
    if (linkToggle) linkToggle.onclick = () => { attachLinkOpen = !attachLinkOpen; renderAttachStrip(); attachStrip.querySelector('#nbAttachLinkUrl')?.focus(); };
    const linkCancel = attachStrip.querySelector('#nbAttachLinkCancel');
    if (linkCancel) linkCancel.onclick = () => { attachLinkOpen = false; renderAttachStrip(); };
    const linkSave = attachStrip.querySelector('#nbAttachLinkSave');
    if (linkSave) {
      linkSave.onclick = async () => {
        const rawUrl = (attachStrip.querySelector('#nbAttachLinkUrl')?.value || '').trim();
        if (!/^https?:\/\//i.test(rawUrl)) return toast('Vui lòng dán đúng đường dẫn bắt đầu bằng https://');
        const customName = (attachStrip.querySelector('#nbAttachLinkName')?.value || '').trim();
        const isGd = typeof isGDriveUrl === 'function' && isGDriveUrl(rawUrl);
        const did = isGd && typeof extractGDriveId === 'function' ? extractGDriveId(rawUrl) : '';
        const viewUrl = did && typeof gdriveViewUrl === 'function' ? gdriveViewUrl(rawUrl) : rawUrl;
        const ext = typeof guessExtFromDriveUrl === 'function' ? guessExtFromDriveUrl(rawUrl, customName) : 'pdf';
        const kind = attachKindPick || 'Tham khảo';
        const name = (customName || ('Tài liệu ' + (state.name || 'đính kèm'))).normalize('NFC');
        linkSave.disabled = true;
        linkSave.textContent = 'Đang gắn…';
        try {
          await saveAndSync(true);
          await saveAttachedFileRecord({
            id: 'shared-' + uid(),
            name,
            storagePath: did ? ('gdrive:' + did) : ('link:' + uid()),
            publicUrl: viewUrl,
            size: 0,
            kind,
            ext
          });
          if (typeof syncSharedFiles === 'function') await syncSharedFiles(true);
          attachLinkOpen = false;
          renderAttachStrip();
          setSyncPill('● Đã gắn & đồng bộ tài liệu · ' + getMemberName(), true);
          toast('Đã gắn link và đồng bộ tài liệu cho cả nhóm!');
        } catch (err) {
          toast('Lỗi gắn link: ' + (err?.message || 'thử lại sau'));
          linkSave.disabled = false;
          linkSave.textContent = 'Gắn link';
        }
      };
    }
    const upBtn = attachStrip.querySelector('#nbAttachUploadBtn');
    if (upBtn) upBtn.onclick = () => attachFilePicker?.click();
  }

  if (attachFilePicker) {
    attachFilePicker.onchange = async e => {
      const files = [...(e.target.files || [])];
      e.target.value = '';
      if (!files.length) return;
      setSyncPill('○ Đang tải tài liệu đính kèm…', false);
      try {
        await saveAndSync(true);
        const client = getSbClient();
        const cfg = getSbConfig();
        const gdOn = typeof isGDriveConfigured === 'function' && isGDriveConfigured();
        for (const file of files) {
          const ext = (file.name.split('.').pop() || 'pdf').toLowerCase();
          const kind = attachKindPick || ({ pdf: 'PDF', docx: 'Word', doc: 'Word', pptx: 'Slide', ppt: 'Slide', jpg: 'Hình ảnh', jpeg: 'Hình ảnh', png: 'Hình ảnh' }[ext] || 'Tham khảo');
          if (gdOn && typeof uploadFileToGDrive === 'function') {
            const subFolder = typeof sub === 'function' ? (sub(state.sid).name || 'CoBaLa') : 'CoBaLa';
            const gdRes = await uploadFileToGDrive(file, file.name.normalize('NFC'), subFolder);
            const publicUrl = gdRes.viewUrl || gdRes.webViewLink || gdRes.url || '';
            const did = gdRes.fileId || (typeof extractGDriveId === 'function' ? extractGDriveId(publicUrl) : '');
            await saveAttachedFileRecord({
              id: 'shared-' + uid(),
              name: file.name.normalize('NFC'),
              storagePath: did ? ('gdrive:' + did) : ('gdrive-link:' + uid()),
              publicUrl,
              size: file.size || 0,
              kind,
              ext
            });
          } else if (client && currentUser) {
            const fileId = 'shared-' + uid();
            const storagePath = currentUser.id + '/' + fileId + '.' + ext;
            const { error: upErr } = await client.storage.from(cfg.bucket).upload(storagePath, file, { contentType: file.type || 'application/octet-stream', upsert: false });
            if (upErr) throw upErr;
            const { data: pub } = client.storage.from(cfg.bucket).getPublicUrl(storagePath);
            await saveAttachedFileRecord({
              id: fileId,
              name: file.name.normalize('NFC'),
              storagePath,
              publicUrl: pub.publicUrl,
              size: file.size || 0,
              kind,
              ext
            });
          } else {
            const dataUrl = await readFile(file);
            await saveAttachedFileRecord({
              id: uid(),
              name: file.name.normalize('NFC'),
              data: dataUrl,
              size: file.size || 0,
              kind,
              ext
            });
          }
        }
        if (typeof syncSharedFiles === 'function') await syncSharedFiles(true);
        renderAttachStrip();
        setSyncPill('● Đã gắn & đồng bộ ' + files.length + ' tài liệu', true);
        toast('Đã đính kèm & đồng bộ ' + files.length + ' tài liệu vào bài!');
      } catch (err) {
        toast('Lỗi tải tài liệu: ' + (err?.message || 'thử lại sau'));
        setSyncPill('○ Lỗi tải tài liệu', false);
      }
    };
  }

  function setSyncPill(text, isOk = false) {
    if (!syncPill) return;
    syncPill.textContent = text;
    syncPill.classList.toggle('ok', isOk);
  }

  function persistStateToMemory() {
    const renderedHtml = blocksToHtml(state.blocks);
    const existing = S.notes.find(x => x.id === state.id);
    const data = {
      id: state.id,
      name: (state.name || '').trim() || 'Bài soạn chưa đặt tên',
      sid: state.sid,
      tid: state.tid || '',
      nids: Array.isArray(state.nids) ? [...new Set(state.nids.filter(Boolean))] : [],
      tags: state.tags || '',
      body: renderedHtml,
      blocks: JSON.parse(JSON.stringify(state.blocks.filter(b => b && b.type !== 'meta'))),
      updated: today(),
      updatedBy: getMemberName(),
      updatedAtMs: Date.now()
    };
    if (existing) {
      Object.assign(existing, data);
      return existing;
    } else {
      const created = { ...data, created: today(), step: 0, mastery: 0, due: '' };
      S.notes.push(created);
      if (state._linkEventId) {
        const ev = eventBy(state._linkEventId);
        if (ev) ev.nid = state.id;
      }
      return created;
    }
  }

  async function saveAndSync(forceCloud = true) {
    setSyncPill('○ Đang lưu & đồng bộ…', false);
    const noteObj = persistStateToMemory();
    await persist();
    if (forceCloud && getSbClient() && currentUser) {
      if (pendingDeletedCloudIds.size) {
        for (const oldId of [...pendingDeletedCloudIds]) {
          try { await getSbClient().from('shared_notes').delete().eq('id', oldId); } catch {}
        }
        pendingDeletedCloudIds.clear();
      }
      const ok = await pushNoteToCloud(noteObj, true);
      if (ok) {
        const hm = new Date().toTimeString().slice(0, 5);
        setSyncPill('● Đã tự động đồng bộ · ' + hm + ' · ' + getMemberName(), true);
      } else if (sharedNotesMissingTable) {
        setSyncPill('● Đã lưu cục bộ (chạy SQL shared_notes để đồng bộ nhóm)', false);
      } else {
        setSyncPill('● Đã lưu trên máy (chưa có mạng)', false);
      }
    } else {
      setSyncPill('● Đã lưu trên máy (đăng nhập để đồng bộ nhóm)', false);
    }
  }

  let sidebarTimer = null;
  function scheduleSidebarRefresh() {
    clearTimeout(sidebarTimer);
    sidebarTimer = setTimeout(() => renderSidebar(), 240);
  }
  function scheduleAutoSave() {
    setSyncPill('○ Đang chỉnh sửa…', false);
    clearTimeout(autoSaveTimer);
    autoSaveTimer = setTimeout(() => { saveAndSync(true); }, 1400);
  }

  function getTopicGroupsForSub(sid) {
    const groupTopics = S.topics.filter(t => t.sid === sid && !String(t.id).includes('-topic-lesson-') && !String(t.id).startsWith('topic-note-'));
    const groupNames = new Set(groupTopics.map(t => normalize(t.name)));
    const lessonTopics = [];
    const seen = new Set();
    const m = String(sid || '').match(/^bsnt26-(.+)$/);
    if (m && typeof syllabi !== 'undefined') {
      const bk = syllabi.find(b => b.key === m[1]);
      if (bk && Array.isArray(bk.lessons)) {
        bk.lessons.forEach((ls, i) => {
          const nm = String(ls.name || '').trim();
          const k = normalize(nm);
          if (nm && !seen.has(k)) {
            seen.add(k);
            lessonTopics.push({ id: sid + '-topic-lesson-' + (i + 1), name: nm });
          }
        });
      }
    }
    S.notes.filter(x => x.sid === sid && x.name).forEach(x => {
      const nm = String(x.name || '').trim();
      const k = normalize(nm);
      if (nm && !seen.has(k) && !groupNames.has(k)) {
        seen.add(k);
        lessonTopics.push({ id: 'topic-note-' + x.id, name: nm });
      }
    });
    return { groupTopics, lessonTopics };
  }

  function buildTopicOptsHtml(sid, qStr = '') {
    const { groupTopics, lessonTopics } = getTopicGroupsForSub(sid);
    const q = normalize(String(qStr || '').trim());
    const matchTopic = t => !q || normalize(t.name).includes(q);
    const fGroups = groupTopics.filter(matchTopic);
    const fLessons = lessonTopics.filter(matchTopic);
    const curSelected = state.tid && ![...fGroups, ...fLessons].some(t => t.id === state.tid)
      ? [...groupTopics, ...lessonTopics].find(t => t.id === state.tid)
      : null;
    let html = '<option value=""' + (!state.tid ? ' selected' : '') + '>Không chọn</option>';
    if (curSelected) html += '<option value="' + esc(curSelected.id) + '" selected>' + esc(curSelected.name) + ' (đang chọn)</option>';
    if (fGroups.length) html += '<optgroup label="Nhóm / Chương (' + fGroups.length + ')">' + opts(pairs(fGroups), state.tid) + '</optgroup>';
    if (fLessons.length) html += '<optgroup label="Chủ đề theo tên bài (' + fLessons.length + ' bài)">' + opts(pairs(fLessons), state.tid) + '</optgroup>';
    if (q && !fGroups.length && !fLessons.length) html += '<option value="" disabled>Không tìm thấy chủ đề khớp “' + esc(qStr) + '”</option>';
    return html;
  }

  function updateStatusAndRuler() {
    const st = getNoteStats(state.blocks);
    const infoEl = dlg.querySelector('#wcStatusInfo');
    if (infoEl) {
      const charCount = state.blocks.reduce((acc, b) => acc + String(b.html || '').replace(/<[^>]+>/g, '').length, 0);
      infoEl.textContent = (wcPageMode ? 'Trang giấy A4' : 'Toàn màn hình') + ' · Lề ' + wcPageMargin + 'px · ' + st.count + ' khối · ' + st.words + ' từ · ' + charCount + ' ký tự';
    }
    const pageEl = dlg.querySelector('.nb-page');
    if (pageEl) pageEl.style.setProperty('--wc-page-pad', wcPageMargin + 'px');
    const rulerInner = dlg.querySelector('#wcRulerInner');
    if (rulerInner) {
      const cur = state.blocks.find(b => b.id === activeBlockId);
      const ind = Math.max(0, Math.min(3, Number(cur?.level) || 0));
      const markerLeft = wcPageMargin + 44 + ind * 24;
      if (!rulerInner.dataset.built) {
        let ticks = '';
        for (let cm = 0; cm <= 20; cm++) {
          ticks += '<span class="wc-r-cm" style="left:' + (cm * 38) + 'px"><i>' + cm + '</i></span>';
          if (cm < 20) ticks += '<span class="wc-r-half" style="left:' + (cm * 38 + 19) + 'px"></span>';
        }
        rulerInner.innerHTML =
          '<div class="wc-r-margin-l" id="wcRMarginL"></div>' +
          '<div class="wc-r-margin-r" id="wcRMarginR"></div>' +
          ticks +
          '<button type="button" class="wc-r-handle-m" id="wcRulerMarginBtn" title="Kéo để chỉnh lề trái/phải trang giấy"></button>' +
          '<button type="button" class="wc-r-indent" id="wcRulerIndent" title="Kéo hoặc bấm lên thước để thụt lề đoạn (0–3 cấp)">▼</button>';
        rulerInner.dataset.built = '1';
      }
      const mL = rulerInner.querySelector('#wcRMarginL');
      const mR = rulerInner.querySelector('#wcRMarginR');
      const mBtn = rulerInner.querySelector('#wcRulerMarginBtn');
      const indEl = rulerInner.querySelector('#wcRulerIndent');
      if (mL) mL.style.width = wcPageMargin + 'px';
      if (mR) mR.style.width = wcPageMargin + 'px';
      if (mBtn) mBtn.style.left = wcPageMargin + 'px';
      if (indEl) indEl.style.left = markerLeft + 'px';
    }
  }

  function renderSidebar() {
    workspaceEl.classList.toggle('no-sidebar', !sidebarOpen);
    const st = getNoteStats(state.blocks);
    const tidOptsHtml = buildTopicOptsHtml(state.sid, topicSearchQuery);
    const pct = st.todos ? Math.round(st.todosDone * 100 / st.todos) : 0;

    const pPickerHtml = (linkedLessonId && typeof PERSONAL_ICONS !== 'undefined')
      ? '<div class="nb-side-sec">' +
          '<h4>Loại bài soạn (4 loại)</h4>' +
          '<div class="nb-pi-picker">' +
            PERSONAL_ICONS.map(ico =>
              '<button type="button" class="nb-pi-opt ' + ico.cls + (personalIconId === ico.id ? ' on' : '') + '" data-nb-pi="' + ico.id + '" title="' + esc(ico.title) + '">' +
                personalIconSvg(ico.id) + '<span>' + esc(ico.label) + '</span>' +
              '</button>'
            ).join('') +
            '<button type="button" class="nb-pi-opt pi-session' + (personalIconId === 'session' ? ' on' : '') + '" data-nb-pi="session" title="Bài soạn tại buổi học">' +
              '<span style="font-size:16px;line-height:1">📝</span><span>Buổi học</span>' +
            '</button>' +
          '</div>' +
        '</div>'
      : '';

    sidebarEl.innerHTML =
      pPickerHtml +
      '<div class="nb-side-sec nb-toc-sec">' +
        '<div class="nb-toc-head"><span>☰ MỤC LỤC BÀI SOẠN</span><small>' + st.headings.length + ' mục</small></div>' +
        (() => {
          const curIdx = state.blocks.findIndex(x => x.id === activeBlockId);
          let actH = 0;
          st.headings.forEach((h, i) => { if (h.idx <= curIdx) actH = i; });
          return renderTocTreeHtml(st.headings, actH, 'edit');
        })() +
      '</div>' +
      '<div class="nb-side-sec">' +
        '<h4>Theo dõi bài soạn</h4>' +
        '<div class="nb-stat-grid">' +
          '<div><b>' + st.count + '</b><small>Khối</small></div>' +
          '<div><b>' + st.images + '</b><small>Hình ảnh</small></div>' +
          '<div><b>' + st.words + '</b><small>Từ</small></div>' +
        '</div>' +
        (st.todos
          ? '<div style="margin-top:8px"><small>Checklist: <b>' + st.todosDone + '/' + st.todos + '</b> (' + pct + '%)</small>' + progress(pct) + '</div>'
          : '') +
      '</div>' +
      '<div class="nb-side-sec">' +
        '<h4>Phân loại bài</h4>' +
        '<label>Môn học<select id="nbSidSel">' + opts(pairs(S.subjects), state.sid) + '</select></label>' +
        '<label>Chủ đề' +
          '<input type="search" id="nbTidSearch" class="nb-tid-search" value="' + esc(topicSearchQuery) + '" placeholder="🔍 Tìm chủ đề / tên bài…">' +
          '<select id="nbTidSel">' + tidOptsHtml + '</select>' +
        '</label>' +
        '<label>Tags<input type="text" id="nbTagsInp" value="' + esc(state.tags) + '" placeholder="vd: Cá, Bi, LMD, Đề cương BSNT"></label>' +
        '<div class="filters" id="nbQuickAuthorTags" style="margin:6px 0 0;gap:4px">' +
          ['Cá', 'Bi', 'LMD', 'Bài soạn tại buổi học'].map(nm => {
            const on = typeof hasTagInList === 'function' && hasTagInList(state.tags, nm);
            return '<button type="button" class="chip' + (on ? ' on' : '') + '" data-nb-qtag="' + esc(nm) + '" style="padding:3px 8px;font-size:11.5px">+ ' + esc(nm) + '</button>';
          }).join('') +
        '</div>' +
      '</div>' +
      '<div class="nb-side-sec">' +
        '<h4>Liên kết nhiều bài học</h4>' +
        '<div id="nbMultiLessonsHost"></div>' +
      '</div>' +
      '<div class="nb-side-sec nb-attach-strip" id="nbAttachStrip"></div>';

    sidebarEl.querySelectorAll('[data-nb-pi]').forEach(b => {
      b.onclick = () => {
        const nextIco = b.dataset.nbPi;
        if (!nextIco || nextIco === personalIconId) return;
        const oldId = state.id;
        const curNote = S.notes.find(x => x.id === oldId);
        let targetId = '';
        if (nextIco === 'session') {
          targetId = 'snote::' + linkedLessonId;
          const existingTarget = S.notes.find(x => x.id === targetId && x !== curNote);
          if (existingTarget && hasWrittenNote(existingTarget)) {
            if (!confirm('Đã có bài soạn tại buổi học cho bài này. Ghi đè bằng nội dung hiện tại?')) return;
          }
          if (existingTarget) S.notes = S.notes.filter(x => x !== existingTarget);
          personalLessonId = '';
          sessionLessonId = linkedLessonId;
          if (String(state.name || '').match(/ · (Cá|Bi|LMD)$/)) {
            state.name = state.name.replace(/ · (Cá|Bi|LMD)$/, ' · Bài soạn tại buổi học');
            if (titleInput) titleInput.value = state.name;
          }
          if (typeof hasTagInList === 'function' && typeof toggleTagInList === 'function' && !hasTagInList(state.tags, 'Bài soạn tại buổi học')) {
            state.tags = toggleTagInList(state.tags, 'Bài soạn tại buổi học');
          }
        } else {
          const baseId = 'pnote::' + linkedLessonId + '::' + nextIco;
          const existingTarget = S.notes.find(x => x.id === baseId && x !== curNote);
          if (existingTarget && hasWrittenNote(existingTarget)) {
            if (!confirm('Đã có bài soạn cá nhân của ' + personalIconMeta(nextIco).label + ' cho bài này. Bấm OK để tạo thành bài mới (giữ nguyên bài cũ), hoặc Hủy?')) return;
            targetId = baseId + '::' + Math.random().toString(36).slice(2, 7);
          } else {
            if (existingTarget) S.notes = S.notes.filter(x => x !== existingTarget);
            targetId = baseId;
          }
          personalLessonId = linkedLessonId;
          sessionLessonId = '';
          if (String(state.name || '').endsWith(' · Bài soạn tại buổi học')) {
            state.name = state.name.replace(/ · Bài soạn tại buổi học$/, ' · ' + personalIconMeta(nextIco).label);
            if (titleInput) titleInput.value = state.name;
          }
          if (typeof hasTagInList === 'function' && typeof toggleTagInList === 'function' && !hasTagInList(state.tags, personalIconMeta(nextIco).label)) {
            state.tags = toggleTagInList(state.tags, personalIconMeta(nextIco).label);
          }
        }
        if (curNote && oldId !== targetId) {
          curNote.id = targetId;
          pendingDeletedCloudIds.add(oldId);
          if (typeof activeNote !== 'undefined' && activeNote === oldId) activeNote = targetId;
        }
        personalIconId = nextIco;
        state.id = targetId;
        renderSidebar();
        scheduleAutoSave();
      };
    });

    sidebarEl.querySelector('#nbSidSel').onchange = e => {
      state.sid = e.target.value;
      state.tid = '';
      topicSearchQuery = '';
      renderSidebar();
      scheduleAutoSave();
    };
    const tidSearchInp = sidebarEl.querySelector('#nbTidSearch');
    const tidSel = sidebarEl.querySelector('#nbTidSel');
    if (tidSearchInp && tidSel) {
      tidSearchInp.oninput = e => {
        topicSearchQuery = e.target.value;
        tidSel.innerHTML = buildTopicOptsHtml(state.sid, topicSearchQuery);
      };
    }
    tidSel.onchange = e => {
      const val = e.target.value;
      if (val && (String(val).includes('-topic-lesson-') || String(val).startsWith('topic-note-'))) {
        const targetLesson = typeof resolveTargetLessonFromTopicId === 'function'
          ? resolveTargetLessonFromTopicId(val, state.sid)
          : null;
        if (targetLesson) {
          const cur = new Set(state.nids || []);
          cur.add(targetLesson.id);
          state.nids = [...cur];
          state.tid = targetLesson.tid || '';
          renderSidebar();
          scheduleAutoSave();
          toast('Đã gắn vào bài "' + targetLesson.name + '"' + (typeof detectAuthorIconFromTags === 'function' && detectAuthorIconFromTags(state.tags) ? ' (mục bài soạn cá nhân)' : ''));
          return;
        }
      }
      state.tid = val;
      scheduleAutoSave();
    };
    const tagsInpEl = sidebarEl.querySelector('#nbTagsInp');
    const qTagsEl = sidebarEl.querySelector('#nbQuickAuthorTags');
    let renderMultiPickerRef = null;
    const syncLessonLinkFromTags = (allowNameFallback = false) => {
      if (state.syllabusKey || typeof resolveLessonFromTagsOrName !== 'function') return;
      const hit = resolveLessonFromTagsOrName(state.tags, allowNameFallback && (!state.nids || !state.nids.length) ? state.name : '', state.sid);
      if (!hit || hit.id === state.id) return;
      const cur = new Set(state.nids || []);
      let changed = false;
      if (!cur.has(hit.id)) {
        cur.add(hit.id);
        state.nids = [...cur];
        changed = true;
      }
      if (hit.sid && state.sid !== hit.sid && state.nids.length <= 1) {
        state.sid = hit.sid;
        const sidSel = sidebarEl.querySelector('#nbSidSel');
        if (sidSel) sidSel.value = hit.sid;
        changed = true;
      }
      if (hit.tid && state.tid !== hit.tid && state.nids.length <= 1) {
        state.tid = hit.tid;
        if (typeof fillTopics === 'function') fillTopics(hit.tid);
        changed = true;
      }
      if (changed && typeof renderMultiPickerRef === 'function') renderMultiPickerRef();
    };
    tagsInpEl.oninput = e => {
      state.tags = e.target.value;
      qTagsEl?.querySelectorAll('[data-nb-qtag]').forEach(b => {
        b.classList.toggle('on', typeof hasTagInList === 'function' && hasTagInList(state.tags, b.dataset.nbQtag));
      });
      syncLessonLinkFromTags(false);
      scheduleAutoSave();
    };
    qTagsEl?.addEventListener('click', ev => {
      const b = ev.target.closest('[data-nb-qtag]');
      if (!b || typeof toggleTagInList !== 'function') return;
      state.tags = toggleTagInList(state.tags, b.dataset.nbQtag);
      tagsInpEl.value = state.tags;
      qTagsEl.querySelectorAll('[data-nb-qtag]').forEach(x => x.classList.toggle('on', hasTagInList(state.tags, x.dataset.nbQtag)));
      syncLessonLinkFromTags(true);
      scheduleAutoSave();
    });
    const multiHost = sidebarEl.querySelector('#nbMultiLessonsHost');
    if (multiHost) {
      let multiQ = '';
      const allMainLessons = S.notes
        .filter(x => x && x.id !== state.id && !isPersonalNote(x) && !isSessionNote(x))
        .sort((a, b) => ((a.sid === state.sid ? 0 : 1) - (b.sid === state.sid ? 0 : 1)) || ((a.order || 999) - (b.order || 999)));
      const renderMultiPicker = () => {
        const selected = new Set(state.nids || []);
        const chipsHtml = [...selected].map(nid => {
          const ln = note(nid);
          if (!ln) return '';
          return '<span class="qz-sel-chip">' + esc(ln.name) + '<button type="button" data-nb-unpick="' + esc(nid) + '" title="Bỏ liên kết">×</button></span>';
        }).join('') || '<small class="muted">Chưa liên kết thêm bài nào</small>';
        const nq = normalize(multiQ);
        const filtered = allMainLessons.filter(ln => {
          if (!nq) return ln.sid === state.sid || selected.has(ln.id);
          return normalize([ln.name, sub(ln.sid).name, topic(ln.tid)].join(' ')).includes(nq);
        }).slice(0, 60);
        const listHtml = filtered.map(ln => {
          const on = selected.has(ln.id);
          return '<label class="qz-pick-item' + (on ? ' on' : '') + '">' +
            '<input type="checkbox" data-nb-pick="' + esc(ln.id) + '" ' + (on ? 'checked' : '') + '>' +
            '<span><b>' + esc(ln.name) + '</b><small>' + esc(sub(ln.sid).name) + (ln.tid ? ' · ' + esc(topic(ln.tid)) : '') + '</small></span>' +
          '</label>';
        }).join('') || '<small class="muted" style="padding:4px 2px;display:block">Không có bài học phù hợp.</small>';
        multiHost.innerHTML =
          '<div class="qz-multi-picker">' +
            '<div class="qz-sel-chips">' + chipsHtml + '</div>' +
            '<input type="search" class="qz-pick-search" id="nbMultiLessonSearch" value="' + esc(multiQ) + '" placeholder="🔍 Tìm bài học để gắn cùng…">' +
            '<div class="qz-pick-list">' + listHtml + '</div>' +
          '</div>';
        const sInp = multiHost.querySelector('#nbMultiLessonSearch');
        if (sInp) {
          sInp.oninput = ev => {
            multiQ = ev.target.value;
            renderMultiPicker();
            const again = multiHost.querySelector('#nbMultiLessonSearch');
            if (again) { again.focus(); again.setSelectionRange(multiQ.length, multiQ.length); }
          };
        }
        multiHost.querySelectorAll('[data-nb-unpick]').forEach(btnEl => {
          btnEl.onclick = () => {
            state.nids = (state.nids || []).filter(id => id !== btnEl.dataset.nbUnpick);
            renderMultiPicker();
            scheduleAutoSave();
          };
        });
        multiHost.querySelectorAll('[data-nb-pick]').forEach(cb => {
          cb.onchange = () => {
            const lid = cb.dataset.nbPick;
            const cur = new Set(state.nids || []);
            if (cb.checked) cur.add(lid); else cur.delete(lid);
            state.nids = [...cur];
            renderMultiPicker();
            scheduleAutoSave();
          };
        });
      };
      renderMultiPickerRef = renderMultiPicker;
      renderMultiPicker();
    }
    sidebarEl.querySelectorAll('[data-jump-idx]').forEach(btnEl => {
      btnEl.onclick = () => {
        const target = blocksEl.querySelector('[data-nb-idx="' + btnEl.dataset.jumpIdx + '"]');
        if (target) target.scrollIntoView({ behavior: 'smooth', block: 'center' });
        if (window.innerWidth <= 900) {
          sidebarOpen = false;
          workspaceEl.classList.add('no-sidebar');
        }
      };
    });
    renderAttachStrip();
    updateStatusAndRuler();
  }

  function renderBlockInner(b, idx) {
    const al = 'text-align:' + (b.align || 'left');
    if (b.type === 'divider') {
      return '<hr class="nb-hr">';
    }
    if (b.type === 'image') {
      const jc = b.align === 'left' ? 'flex-start' : (b.align === 'right' ? 'flex-end' : 'center');
      const w = Math.max(15, Math.min(100, Number(b.width) || 80));
      const isSel = selectedImgIdx === idx;
      return '<div class="nb-img-block' + (isSel ? ' is-img-sel' : '') + '" data-img-block="' + idx + '">' +
        (b.src
          ? '<div class="nb-img-stage" style="justify-content:' + jc + '">' +
              '<div class="nb-img-frame' + (isSel ? ' is-selected' : '') + '" style="width:' + w + '%" data-img-frame="' + idx + '">' +
                '<img src="' + esc(b.src) + '" alt="' + esc(b.caption || '') + '" draggable="false" data-nb-act="selectImg" data-nb-idx="' + idx + '">' +
                '<span class="nb-img-size-badge" data-img-badge="' + idx + '">' + Math.round(w) + '%</span>' +
                '<span class="nb-img-handle h-nw" data-img-resize="nw" data-nb-idx="' + idx + '" title="Kéo để chỉnh kích thước ảnh"></span>' +
                '<span class="nb-img-handle h-ne" data-img-resize="ne" data-nb-idx="' + idx + '" title="Kéo để chỉnh kích thước ảnh"></span>' +
                '<span class="nb-img-handle h-sw" data-img-resize="sw" data-nb-idx="' + idx + '" title="Kéo để chỉnh kích thước ảnh"></span>' +
                '<span class="nb-img-handle h-se" data-img-resize="se" data-nb-idx="' + idx + '" title="Kéo để chỉnh kích thước ảnh"></span>' +
                '<span class="nb-img-handle h-w" data-img-resize="w" data-nb-idx="' + idx + '" title="Kéo để chỉnh độ rộng ảnh"></span>' +
                '<span class="nb-img-handle h-e" data-img-resize="e" data-nb-idx="' + idx + '" title="Kéo để chỉnh độ rộng ảnh"></span>' +
                '<div class="nb-img-ctx-bar">' +
                  [40, 60, 80, 100].map(pct => '<button type="button" class="' + (Math.round(w) === pct ? 'on' : '') + '" data-nb-act="imgW" data-nb-val="' + pct + '" data-nb-idx="' + idx + '">' + pct + '%</button>').join('') +
                  '<span class="nb-ctx-sep"></span>' +
                  [['left', '◧'], ['center', '▣'], ['right', '◨']].map(([v, l]) => '<button type="button" class="' + ((b.align || 'center') === v ? 'on' : '') + '" data-nb-act="imgAlign" data-nb-val="' + v + '" data-nb-idx="' + idx + '" title="Căn ' + (v === 'left' ? 'trái' : v === 'right' ? 'phải' : 'giữa') + '">' + l + '</button>').join('') +
                  '<span class="nb-ctx-sep"></span>' +
                  '<button type="button" data-nb-act="pickImg" data-nb-idx="' + idx + '" title="Đổi ảnh">⇄</button>' +
                  '<button type="button" data-nb-act="splitImg2Cols" data-nb-idx="' + idx + '" title="Đặt 2 ảnh cạnh nhau">◫</button>' +
                  '<button type="button" data-nb-act="typeBelowImg" data-nb-idx="' + idx + '" title="Gõ tiếp bên dưới">↵</button>' +
                  '<button type="button" data-nb-act="del" data-nb-idx="' + idx + '" title="Xóa ảnh (Delete)">🗑</button>' +
                '</div>' +
              '</div>' +
            '</div>'
          : '<div class="nb-img-empty" data-nb-act="pickImg" data-nb-idx="' + idx + '">🖼 Bấm để chọn ảnh, kéo thả tệp ảnh vào đây, hoặc dán Ctrl+V</div>') +
        '<input type="text" class="nb-caption-inp' + ((b.caption || '').trim() ? ' has-cap' : '') + '" data-nb-caption="' + idx + '" value="' + esc(b.caption || '') + '" placeholder="Thêm chú thích hình ảnh (nhấn Enter để gõ tiếp)…">' +
      '</div>';
    }
    if (b.type === 'cols') {
      const va = b.valign === 'top' ? 'flex-start' : (b.valign === 'bottom' ? 'flex-end' : 'center');
      const colsCss = b.ratio === '60-40' ? '1.5fr 1fr' : (b.ratio === '40-60' ? '1fr 1.5fr' : '1fr 1fr');
      const renderSide = (sideName, sideObj) => {
        const s = sideObj || { kind: 'text', html: '', src: '', caption: '', align: 'left' };
        if (s.kind === 'image') {
          return '<div class="nb-col-pane" data-col-side="' + sideName + '" data-nb-idx="' + idx + '">' +
            '<div class="nb-col-head"><span>Cột ' + (sideName === 'left' ? 'trái' : 'phải') + ' · Ảnh</span><div class="row" style="gap:4px">' +
              '<button type="button" class="chip" data-nb-act="pickColImg" data-col-side="' + sideName + '" data-nb-idx="' + idx + '">Chọn ảnh</button>' +
              '<button type="button" class="chip" data-nb-act="toggleColKind" data-col-side="' + sideName + '" data-nb-idx="' + idx + '">Đổi sang Chữ</button>' +
            '</div></div>' +
            (s.src
              ? '<div style="text-align:' + esc(s.align || 'center') + '"><img class="nb-col-img" src="' + esc(s.src) + '" alt="' + esc(s.caption || '') + '"></div>'
              : '<div class="nb-img-empty" data-nb-act="pickColImg" data-col-side="' + sideName + '" data-nb-idx="' + idx + '">🖼 Bấm chọn ảnh hoặc dán Ctrl+V</div>') +
            '<input type="text" class="nb-caption-inp" data-col-caption="' + sideName + '" data-nb-idx="' + idx + '" value="' + esc(s.caption || '') + '" placeholder="Chú thích ảnh…">' +
          '</div>';
        }
        return '<div class="nb-col-pane" data-col-side="' + sideName + '" data-nb-idx="' + idx + '">' +
          '<div class="nb-col-head"><span>Cột ' + (sideName === 'left' ? 'trái' : 'phải') + ' · Chữ</span>' +
            '<button type="button" class="chip" data-nb-act="toggleColKind" data-col-side="' + sideName + '" data-nb-idx="' + idx + '">Đổi sang Ảnh</button>' +
          '</div>' +
          '<div class="nb-edit nb-col-edit" contenteditable="true" data-col-edit="' + sideName + '" data-nb-idx="' + idx + '" style="text-align:' + esc(s.align || 'left') + '" data-placeholder="Nhập nội dung cột…">' + nbCleanInline(s.html || '') + '</div>' +
        '</div>';
      };
      return '<div class="nb-cols-wrap">' +
        '<div class="nb-img-bar">' +
          '<span class="muted">Căn dọc:</span>' +
          [['top', '⬆ Trên'], ['center', '⬌ Giữa'], ['bottom', '⬇ Dưới']].map(([v, l]) => '<button type="button" class="chip ' + ((b.valign || 'center') === v ? 'on' : '') + '" data-nb-act="colValign" data-nb-val="' + v + '" data-nb-idx="' + idx + '">' + l + '</button>').join('') +
          '<span class="muted">Tỉ lệ:</span>' +
          [['50-50', '50/50'], ['60-40', '60/40'], ['40-60', '40/60']].map(([v, l]) => '<button type="button" class="chip ' + ((b.ratio || '50-50') === v ? 'on' : '') + '" data-nb-act="colRatio" data-nb-val="' + v + '" data-nb-idx="' + idx + '">' + l + '</button>').join('') +
          '<button type="button" class="chip" data-nb-act="swapCols" data-nb-idx="' + idx + '">⇄ Đổi 2 bên</button>' +
          '<button type="button" class="chip" data-nb-act="typeBelowImg" data-nb-idx="' + idx + '">↵ Gõ tiếp bên dưới</button>' +
        '</div>' +
        '<div class="nb-cols-grid" style="grid-template-columns:' + colsCss + ';align-items:' + va + '">' +
          renderSide('left', b.left) + renderSide('right', b.right) +
        '</div>' +
      '</div>';
    }
    if (b.type === 'table') {
      const { rows, cols, hasHdr, colgroup, tblStyle, cellBg } = buildTableColMeta(b);
      const shadePalette = [
        ['', 'Không màu'],
        ['#eef4ff', 'Xanh nhạt'],
        ['#fef9c3', 'Vàng nhạt'],
        ['#dcfce7', 'Xanh lá nhạt'],
        ['#fee2e2', 'Đỏ nhạt']
      ];
      return '<div class="nb-table-block" data-tbl-block="' + idx + '">' +
        '<div class="nb-tbl-ctx-bar">' +
          '<button type="button" class="nb-tbl-ico-btn" data-nb-act="tblInsRowAbove" data-nb-idx="' + idx + '" title="Chèn hàng ở trên" aria-label="Chèn hàng ở trên">' + WC_ICONS.tblRowAbove + '</button>' +
          '<button type="button" class="nb-tbl-ico-btn" data-nb-act="tblInsRowBelow" data-nb-idx="' + idx + '" title="Chèn hàng ở dưới" aria-label="Chèn hàng ở dưới">' + WC_ICONS.tblRowBelow + '</button>' +
          '<button type="button" class="nb-tbl-ico-btn nb-tbl-ico-del" data-nb-act="tblDelCurRow" data-nb-idx="' + idx + '" title="Xóa hàng đang chọn" aria-label="Xóa hàng đang chọn">' + WC_ICONS.tblDelRow + '</button>' +
          '<span class="nb-ctx-sep"></span>' +
          '<button type="button" class="nb-tbl-ico-btn" data-nb-act="tblInsColLeft" data-nb-idx="' + idx + '" title="Chèn cột bên trái" aria-label="Chèn cột bên trái">' + WC_ICONS.tblColLeft + '</button>' +
          '<button type="button" class="nb-tbl-ico-btn" data-nb-act="tblInsColRight" data-nb-idx="' + idx + '" title="Chèn cột bên phải" aria-label="Chèn cột bên phải">' + WC_ICONS.tblColRight + '</button>' +
          '<button type="button" class="nb-tbl-ico-btn nb-tbl-ico-del" data-nb-act="tblDelCurCol" data-nb-idx="' + idx + '" title="Xóa cột đang chọn" aria-label="Xóa cột đang chọn">' + WC_ICONS.tblDelCol + '</button>' +
          '<span class="nb-ctx-sep"></span>' +
          '<button type="button" class="' + (hasHdr ? 'on' : '') + '" data-nb-act="tblToggleHdr" data-nb-idx="' + idx + '" title="Bật/tắt hàng tiêu đề">Tiêu đề</button>' +
          '<span class="nb-ctx-sep"></span>' +
          '<span class="nb-tbl-shades" title="Tô màu nền ô đang chọn">' +
            shadePalette.map(([c, lbl]) => '<button type="button" class="nb-shade-dot' + (!c ? ' is-none' : '') + '" data-nb-act="tblShadeCell" data-nb-val="' + c + '" data-nb-idx="' + idx + '" title="Nền ô: ' + lbl + '"' + (c ? ' style="background:' + c + '"' : '') + '></button>').join('') +
          '</span>' +
        '</div>' +
        '<div class="nb-v-table-wrap nb-tbl-edit-wrap">' +
          '<table class="nb-edit-table"' + tblStyle + ' data-nb-table="' + idx + '">' +
            colgroup +
            rows.map((r, ri) => '<tr>' + r.map((c, ci) => {
              const isHdr = ri === 0 && hasHdr;
              const tag = isHdr ? 'th' : 'td';
              const bg = cellBg[ri + ',' + ci];
              const st = bg ? ' style="background-color:' + esc(bg) + '"' : '';
              const resizer = ci < cols - 1 ? '<span class="nb-col-resize-handle" data-tbl-col-resize="' + ci + '" data-nb-idx="' + idx + '" title="Kéo để chỉnh độ rộng cột (nhấp đúp để chia đều)"></span>' : '';
              return '<' + tag + st + '>' +
                '<div class="nb-tbl-cell" contenteditable="true" data-tbl-r="' + ri + '" data-tbl-c="' + ci + '" data-nb-idx="' + idx + '">' + nbCleanInline(c) + '</div>' +
                resizer +
              '</' + tag + '>';
            }).join('') + '</tr>').join('') +
          '</table>' +
          '<button type="button" class="nb-tbl-edge-add-col" data-nb-act="tblAddCol" data-nb-idx="' + idx + '" title="Thêm cột bên phải">+</button>' +
        '</div>' +
        '<button type="button" class="nb-tbl-edge-add-row" data-nb-act="tblAddRow" data-nb-idx="' + idx + '" title="Thêm hàng bên dưới">+ Hàng mới</button>' +
      '</div>';
    }
    const ind = Math.max(0, Math.min(3, Number(b.level) || 0));
    const indPx = ind ? 'margin-left:' + (ind * 24) + 'px;' : '';
    if (b.type === 'todo') {
      return '<div class="nb-todo-row ' + (b.checked ? 'done' : '') + '" style="' + indPx + '">' +
        '<input type="checkbox" class="nb-todo-cb" data-nb-todo="' + idx + '" ' + (b.checked ? 'checked' : '') + '>' +
        '<div class="nb-edit" contenteditable="true" data-nb-edit="' + idx + '" style="' + al + '" data-placeholder="Mục cần làm / cần ôn…">' + nbCleanInline(b.html) + '</div>' +
      '</div>';
    }
    if (b.type === 'bullet') {
      const dotChar = ind === 1 ? '◦' : (ind >= 2 ? '▪' : '•');
      return '<div class="nb-bullet-row" style="' + indPx + '"><span class="nb-dot">' + dotChar + '</span>' +
        '<div class="nb-edit" contenteditable="true" data-nb-edit="' + idx + '" style="' + al + '" data-placeholder="Nội dung gạch đầu dòng…">' + nbCleanInline(b.html) + '</div>' +
      '</div>';
    }
    if (b.type === 'numbered') {
      return '<div class="nb-bullet-row nb-num-row" style="' + indPx + '"><span class="nb-num-lbl">' + esc(getNumberedLabel(state.blocks, idx)) + '</span>' +
        '<div class="nb-edit" contenteditable="true" data-nb-edit="' + idx + '" style="' + al + '" data-placeholder="Mục đánh số…">' + nbCleanInline(b.html) + '</div>' +
      '</div>';
    }
    if (b.type === 'toggle') {
      const isOpen = b.open !== false;
      return '<div class="nb-toggle-edit ' + (isOpen ? 'is-open' : '') + '">' +
        '<div class="nb-toggle-head">' +
          '<button type="button" class="nb-toggle-arrow" data-nb-act="toggleOpen" data-nb-idx="' + idx + '" title="Đóng / mở nội dung">' + (isOpen ? '▾' : '▸') + '</button>' +
          '<div class="nb-edit nb-toggle-title" contenteditable="true" data-nb-edit="' + idx + '" style="' + al + '" data-placeholder="Tiêu đề mục thu gọn…">' + nbCleanInline(b.html) + '</div>' +
        '</div>' +
        (isOpen
          ? '<div class="nb-edit nb-toggle-body" contenteditable="true" data-toggle-body="' + idx + '" data-placeholder="Nhập nội dung ẩn bên trong (tiêu chuẩn, đáp án, giải thích)…">' + nbCleanInline(b.bodyHtml || '') + '</div>'
          : '') +
      '</div>';
    }
    if (b.type === 'math') {
      return '<div class="nb-math-edit">' +
        '<div class="nb-math-preview" data-math-prev="' + idx + '">' + renderMathPretty(b.formula || '') + '</div>' +
        '<input type="text" class="nb-math-inp" data-nb-math="' + idx + '" value="' + esc(b.formula || '') + '" placeholder="Gõ công thức: vd \\beta-hCG, eGFR = 142 \\times (Scr/\\kappa)^\\alpha, \\frac{a}{b}, CO_2…">' +
      '</div>';
    }
    if (b.type === 'callout') {
      return '<div class="nb-callout-edit nb-tone-' + esc(b.tone || 'blue') + '">' +
        '<button type="button" class="nb-callout-ico" data-nb-act="cycleCallout" data-nb-idx="' + idx + '" title="Đổi biểu tượng & màu hộp">' + esc(b.icon || '💡') + '</button>' +
        '<div class="nb-edit" contenteditable="true" data-nb-edit="' + idx + '" style="' + al + '" data-placeholder="Ghi chú lâm sàng quan trọng…">' + nbCleanInline(b.html) + '</div>' +
      '</div>';
    }
    if (b.type === 'quote') {
      return '<div class="nb-quote-edit"><div class="nb-edit" contenteditable="true" data-nb-edit="' + idx + '" style="' + al + '" data-placeholder="Trích dẫn guideline / nguyên tắc…">' + nbCleanInline(b.html) + '</div></div>';
    }
    const cls = b.type === 'h1' ? 'nb-h1' : (b.type === 'h2' ? 'nb-h2' : (b.type === 'h3' ? 'nb-h3' : 'nb-p'));
    const ph = b.type.startsWith('h') ? 'Tiêu đề mục…' : 'Gõ nội dung (Tab để thụt vào dưới mục trên, hoặc "/" chèn khối)…';
    const pInd = b.type === 'p' && indPx ? indPx : '';
    return '<div class="nb-edit ' + cls + '" contenteditable="true" data-nb-edit="' + idx + '" style="' + pInd + al + '" data-placeholder="' + ph + '">' + nbCleanInline(b.html) + '</div>';
  }

  function focusEditableEl(el, pos = 'end') {
    if (!el) return;
    el.focus();
    const sel = window.getSelection();
    if (!sel) return;
    const range = document.createRange();
    if (pos === 'start') {
      range.selectNodeContents(el);
      range.collapse(true);
    } else if (typeof pos === 'number') {
      let rem = Math.max(0, pos);
      const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT, null);
      let node, placed = false;
      while ((node = walker.nextNode())) {
        if (rem <= node.nodeValue.length) {
          range.setStart(node, rem);
          range.collapse(true);
          placed = true;
          break;
        }
        rem -= node.nodeValue.length;
      }
      if (!placed) {
        range.selectNodeContents(el);
        range.collapse(false);
      }
    } else {
      range.selectNodeContents(el);
      range.collapse(false);
    }
    sel.removeAllRanges();
    sel.addRange(range);
  }

  function focusBlockAt(idx, pos = 'end') {
    if (idx < 0 || idx >= state.blocks.length) return false;
    activeBlockId = state.blocks[idx].id;
    blocksEl.querySelectorAll('.nb-block').forEach((el, i) => el.classList.toggle('is-active', i === idx));
    const target = blocksEl.querySelector('[data-nb-edit="' + idx + '"], [data-col-edit="left"][data-nb-idx="' + idx + '"], [data-tbl-r="0"][data-tbl-c="0"][data-nb-idx="' + idx + '"]');
    if (target) {
      focusEditableEl(target, pos);
      target.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      return true;
    }
    return false;
  }

  function getCaretOffsetInfo(el) {
    const sel = window.getSelection();
    if (!sel || !sel.rangeCount || !el.contains(sel.anchorNode)) {
      return { atStart: false, atEnd: false, collapsed: true, offset: 0, total: (el.textContent || '').length };
    }
    const r = sel.getRangeAt(0);
    const pre = r.cloneRange();
    pre.selectNodeContents(el);
    pre.setEnd(r.startContainer, r.startOffset);
    const offset = pre.toString().length;
    const total = (el.textContent || '').length;
    return {
      collapsed: r.collapsed,
      offset,
      total,
      atStart: r.collapsed && offset === 0,
      atEnd: r.collapsed && offset >= total
    };
  }

  function splitHtmlAtCaret(el) {
    const sel = window.getSelection();
    if (!sel || !sel.rangeCount || !el.contains(sel.anchorNode)) {
      return { before: el.innerHTML, after: '' };
    }
    const r = sel.getRangeAt(0);
    const beforeR = document.createRange();
    beforeR.selectNodeContents(el);
    beforeR.setEnd(r.startContainer, r.startOffset);
    const afterR = document.createRange();
    afterR.selectNodeContents(el);
    afterR.setStart(r.endContainer, r.endOffset);
    const d1 = document.createElement('div');
    d1.appendChild(beforeR.cloneContents());
    const d2 = document.createElement('div');
    d2.appendChild(afterR.cloneContents());
    return { before: d1.innerHTML, after: d2.innerHTML };
  }

  let slashSelIdx = 0;
  let multiSel = null; // { anchor: number, focus: number } | null
  let dragSelectAnchor = -1;

  function getMultiSelRange() {
    if (!multiSel) return null;
    const a = Math.max(0, Math.min(state.blocks.length - 1, multiSel.anchor));
    const b = Math.max(0, Math.min(state.blocks.length - 1, multiSel.focus));
    return { start: Math.min(a, b), end: Math.max(a, b) };
  }
  function syncMultiSelClasses() {
    const rng = getMultiSelRange();
    blocksEl.querySelectorAll('.nb-block').forEach((el, i) => {
      el.classList.toggle('is-multi-sel', Boolean(rng && i >= rng.start && i <= rng.end));
    });
  }
  function clearMultiSel() {
    if (!multiSel) return;
    multiSel = null;
    syncMultiSelClasses();
  }
  function setMultiSel(anchorIdx, focusIdx) {
    multiSel = { anchor: anchorIdx, focus: focusIdx };
    syncMultiSelClasses();
  }
  function getSelectedBlocksPlainAndHtml() {
    const rng = getMultiSelRange();
    if (!rng) return { text: '', html: '' };
    const slice = state.blocks.slice(rng.start, rng.end + 1);
    const html = blocksToHtml(slice);
    const tmp = document.createElement('div');
    tmp.innerHTML = html;
    const text = slice.map(b => {
      if (b.type === 'math') return b.formula || '';
      if (b.type === 'divider') return '---';
      if (b.type === 'table') return (b.rows || []).map(r => r.map(c => String(c).replace(/<[^>]+>/g, '')).join('\t')).join('\n');
      const d = document.createElement('div');
      d.innerHTML = b.html || '';
      const body = b.bodyHtml ? ('\n' + b.bodyHtml.replace(/<[^>]+>/g, '')) : '';
      return (d.textContent || '') + body;
    }).join('\n');
    return { text, html };
  }
  function deleteMultiSelectedBlocks(replaceChar = '') {
    const rng = getMultiSelRange();
    if (!rng) return false;
    pushUndoSnapshot();
    const count = rng.end - rng.start + 1;
    const rep = nbDefaultBlock('p', { html: replaceChar ? esc(replaceChar) : '' });
    state.blocks.splice(rng.start, count, rep);
    activeBlockId = rep.id;
    multiSel = null;
    renderBlocks(rng.start, replaceChar ? 'end' : 'start');
    scheduleSidebarRefresh();
    scheduleAutoSave();
    return true;
  }
  const undoStack = [];
  const redoStack = [];
  let lastSnapJson = JSON.stringify(state.blocks);
  let snapTimer = null;
  const undoBtn = dlg.querySelector('#nbUndoBtn');
  const redoBtn = dlg.querySelector('#nbRedoBtn');
  const floatBar = dlg.querySelector('#nbFloatBar');
  const floatTurnInto = dlg.querySelector('#nbFloatTurnInto');

  function updateUndoButtons() {
    const hasPending = JSON.stringify(state.blocks) !== lastSnapJson;
    if (undoBtn) undoBtn.disabled = undoStack.length === 0 && !hasPending;
    if (redoBtn) redoBtn.disabled = redoStack.length === 0;
  }
  function pushUndoSnapshot() {
    const curJson = JSON.stringify(state.blocks);
    if (curJson === lastSnapJson) return;
    undoStack.push(lastSnapJson);
    if (undoStack.length > 50) undoStack.shift();
    redoStack.length = 0;
    lastSnapJson = curJson;
    updateUndoButtons();
  }
  function scheduleTypingSnapshot() {
    clearTimeout(snapTimer);
    updateUndoButtons();
    snapTimer = setTimeout(pushUndoSnapshot, 400);
  }
  function performUndo() {
    clearTimeout(snapTimer);
    const curJson = JSON.stringify(state.blocks);
    if (curJson !== lastSnapJson) {
      undoStack.push(lastSnapJson);
      lastSnapJson = curJson;
    }
    if (!undoStack.length) return;
    redoStack.push(JSON.stringify(state.blocks));
    const prev = undoStack.pop();
    state.blocks = JSON.parse(prev);
    lastSnapJson = prev;
    let actIdx = state.blocks.findIndex(b => b.id === activeBlockId);
    if (actIdx < 0 && state.blocks.length) {
      actIdx = 0;
      activeBlockId = state.blocks[0].id;
    }
    updateUndoButtons();
    selectedImgIdx = -1;
    renderBlocks(actIdx, 'end');
    scheduleAutoSave();
  }
  function performRedo() {
    if (!redoStack.length) return;
    undoStack.push(JSON.stringify(state.blocks));
    const next = redoStack.pop();
    state.blocks = JSON.parse(next);
    lastSnapJson = next;
    let actIdx = state.blocks.findIndex(b => b.id === activeBlockId);
    if (actIdx < 0 && state.blocks.length) {
      actIdx = 0;
      activeBlockId = state.blocks[0].id;
    }
    updateUndoButtons();
    selectedImgIdx = -1;
    renderBlocks(actIdx, 'end');
    scheduleAutoSave();
  }
  function convertActiveBlockType(newType, toggleBackToP = true) {
    const rng = getMultiSelRange();
    if (rng) {
      pushUndoSnapshot();
      for (let i = rng.start; i <= rng.end; i++) {
        const cur = state.blocks[i];
        if (!cur || ['image', 'cols', 'table', 'divider', 'math'].includes(cur.type)) continue;
        const nb = nbDefaultBlock(newType);
        nb.id = cur.id;
        nb.html = cur.html || '';
        nb.align = cur.align || 'left';
        if (cur.level && ['p', 'bullet', 'numbered', 'todo'].includes(newType)) nb.level = cur.level;
        state.blocks[i] = nb;
      }
      renderBlocks();
      syncMultiSelClasses();
      scheduleSidebarRefresh();
      scheduleAutoSave();
      return;
    }
    const idx = state.blocks.findIndex(b => b.id === activeBlockId);
    if (idx < 0) return;
    const cur = state.blocks[idx];
    if (['image', 'cols', 'table', 'divider', 'math'].includes(cur.type)) {
      insertOrConvertBlock(idx, newType, false);
      return;
    }
    const targetType = (toggleBackToP && cur.type === newType && newType !== 'p') ? 'p' : newType;
    if (cur.type === targetType) return;
    pushUndoSnapshot();
    const activeEd = blocksEl.querySelector('[data-nb-edit="' + idx + '"]');
    const curHtml = activeEd ? activeEd.innerHTML : (cur.html || '');
    const nb = nbDefaultBlock(targetType);
    nb.id = cur.id;
    nb.html = curHtml;
    nb.align = cur.align || 'left';
    if (cur.level && ['p', 'bullet', 'numbered', 'todo'].includes(targetType)) nb.level = cur.level;
    state.blocks[idx] = nb;
    renderBlocks(idx, 'end');
    if (targetType.startsWith('h') || cur.type.startsWith('h')) scheduleSidebarRefresh();
    scheduleAutoSave();
  }

  function updateToolbarActiveState() {
    const tb = dlg.querySelector('#nbToolbar');
    if (!tb) return;
    const cur = state.blocks.find(b => b.id === activeBlockId);
    tb.querySelectorAll('[data-turn]').forEach(btn => {
      btn.classList.toggle('on', Boolean(cur && cur.type === btn.dataset.turn));
    });
    tb.querySelectorAll('[data-align]').forEach(btn => {
      const a = cur?.align || 'left';
      btn.classList.toggle('on', Boolean(cur && a === btn.dataset.align));
    });
    tb.querySelectorAll('[data-fmt]').forEach(btn => {
      const cmd = btn.dataset.fmt;
      if (['bold', 'italic', 'underline', 'strikeThrough'].includes(cmd)) {
        try { btn.classList.toggle('on', document.queryCommandState(cmd)); } catch {}
      }
    });
  }

  function adjustBlockIndent(delta, preserveOffset = null) {
    const rng = getMultiSelRange();
    if (rng) {
      pushUndoSnapshot();
      let any = false;
      for (let i = rng.start; i <= rng.end; i++) {
        const b = state.blocks[i];
        if (b && ['p', 'bullet', 'numbered', 'todo'].includes(b.type)) {
          b.level = Math.max(0, Math.min(3, (Number(b.level) || 0) + delta));
          any = true;
        }
      }
      if (any) {
        renderBlocks();
        syncMultiSelClasses();
        scheduleAutoSave();
      }
      return any;
    }
    const idx = state.blocks.findIndex(b => b.id === activeBlockId);
    if (idx < 0) return false;
    const b = state.blocks[idx];
    // If pressing Tab on a plain paragraph directly below a Toggle block, nest it inside that Toggle's body!
    if (delta > 0 && b.type === 'p' && idx > 0 && state.blocks[idx - 1].type === 'toggle') {
      const tg = state.blocks[idx - 1];
      const activeEd = blocksEl.querySelector('[data-nb-edit="' + idx + '"]');
      const curHtml = (activeEd ? activeEd.innerHTML : (b.html || '')).trim();
      pushUndoSnapshot();
      tg.open = true;
      tg.bodyHtml = tg.bodyHtml && tg.bodyHtml.trim()
        ? (tg.bodyHtml + (curHtml ? '<br>' + curHtml : ''))
        : curHtml;
      state.blocks.splice(idx, 1);
      activeBlockId = tg.id;
      renderBlocks();
      const bodyEl = blocksEl.querySelector('[data-toggle-body="' + (idx - 1) + '"]');
      if (bodyEl) focusEditableEl(bodyEl, 'end');
      scheduleAutoSave();
      return true;
    }
    if (!['p', 'bullet', 'numbered', 'todo'].includes(b.type)) return false;
    const nextLvl = Math.max(0, Math.min(3, (Number(b.level) || 0) + delta));
    if (nextLvl === (Number(b.level) || 0)) return false;
    pushUndoSnapshot();
    b.level = nextLvl;
    renderBlocks(idx, preserveOffset !== null ? preserveOffset : 'end');
    scheduleAutoSave();
    return true;
  }
  function selectWordAtCaretIfCollapsed(sel) {
    if (!sel || !sel.isCollapsed || !sel.rangeCount) return false;
    const r = sel.getRangeAt(0);
    const node = r.startContainer;
    if (node.nodeType !== 3) return false;
    const txt = node.nodeValue || '';
    const pos = r.startOffset;
    const isWordCh = ch => /[\p{L}\p{N}_-]/u.test(ch);
    let s = pos, e = pos;
    while (s > 0 && isWordCh(txt[s - 1])) s--;
    while (e < txt.length && isWordCh(txt[e])) e++;
    if (e <= s) return false;
    const wr = document.createRange();
    wr.setStart(node, s);
    wr.setEnd(node, e);
    sel.removeAllRanges();
    sel.addRange(wr);
    return true;
  }

  const colorPopEl = dlg.querySelector('#wcColorPop');
  const WC_TEXT_PALETTE = [
    '#0f172a', '#475569', '#d32f45', '#ea580c', '#ca8a04', '#15803d', '#1d4ed8', '#142c70',
    '#64748b', '#94a3b8', '#ef4444', '#f97316', '#eab308', '#16a34a', '#2563eb', '#7c3aed',
    '#991b1b', '#9a3412', '#854d0e', '#166534', '#1e40af', '#6b21a8', '#be185d', '#0f766e'
  ];
  const WC_HILITE_PALETTE = [
    ['#fef08a', 'Vàng'], ['#bbf7d0', 'Xanh lá'], ['#a5f3fc', 'Xanh ngọc'], ['#bfdbfe', 'Xanh dương'], ['#fbcfe8', 'Hồng'],
    ['#e9d5ff', 'Tím'], ['#fed7aa', 'Cam'], ['#fecaca', 'Đỏ nhạt'], ['#99f6e4', 'Mint'], ['#e2e8f0', 'Xám']
  ];
  function syncColorSwatches() {
    const cRect = dlg.querySelector('#wcColorSwatch');
    if (cRect) cRect.setAttribute('fill', wcLastTextColor || '#d32f45');
    dlg.querySelectorAll('.wc-color-swatch').forEach(r => r.setAttribute('fill', wcLastTextColor || '#d32f45'));
    const hRect = dlg.querySelector('#wcHiliteSwatch');
    if (hRect) hRect.setAttribute('fill', wcLastHiliteColor || '#fef08a');
    dlg.querySelectorAll('.wc-hilite-swatch').forEach(r => r.setAttribute('fill', wcLastHiliteColor || '#fef08a'));
  }
  function pushRecentTextColor(hex) {
    const h = String(hex || '').trim().toLowerCase();
    if (!/^#[0-9a-f]{6}$/.test(h)) return;
    wcRecentTextColors = [h, ...wcRecentTextColors.filter(x => x !== h)].slice(0, 8);
    try { localStorage.setItem('co_ba_la_wc_recent_colors', JSON.stringify(wcRecentTextColors)); } catch {}
  }
  function closeColorPop() {
    if (colorPopEl) colorPopEl.hidden = true;
  }
  function openColorPop(kind, anchorBtn) {
    if (!colorPopEl || !anchorBtn) return;
    if (!colorPopEl.hidden && colorPopEl.dataset.kind === kind) {
      closeColorPop();
      return;
    }
    colorPopEl.dataset.kind = kind;
    if (kind === 'text') {
      const recHtml = wcRecentTextColors.length
        ? '<div class="wc-cp-label">Gần đây</div><div class="wc-cp-grid">' +
            wcRecentTextColors.map(c => '<button type="button" class="wc-cp-swatch' + (wcLastTextColor.toLowerCase() === c ? ' is-cur' : '') + '" data-cp-kind="text" data-cp-val="' + c + '" style="background:' + c + '" title="' + c + '"></button>').join('') +
          '</div>'
        : '';
      colorPopEl.innerHTML =
        '<button type="button" class="wc-cp-auto" data-cp-kind="text" data-cp-val="auto"><span class="wc-cp-auto-box" style="background:#0f172a"></span>Tự động (mặc định)</button>' +
        '<div class="wc-cp-label">Màu chữ chuẩn</div>' +
        '<div class="wc-cp-grid">' +
          WC_TEXT_PALETTE.map(c => '<button type="button" class="wc-cp-swatch' + (wcLastTextColor.toLowerCase() === c ? ' is-cur' : '') + '" data-cp-kind="text" data-cp-val="' + c + '" style="background:' + c + '" title="' + c + '"></button>').join('') +
        '</div>' +
        recHtml +
        '<label class="wc-cp-custom">🎨 Màu tùy chỉnh…<input type="color" id="wcCustomTextColor" value="' + esc(/^#[0-9a-f]{6}$/i.test(wcLastTextColor) ? wcLastTextColor : '#d32f45') + '"></label>';
    } else {
      colorPopEl.innerHTML =
        '<div class="wc-cp-label">Màu tô sáng (Highlight)</div>' +
        '<div class="wc-cp-grid wc-cp-grid-hilite">' +
          WC_HILITE_PALETTE.map(([c, lbl]) => '<button type="button" class="wc-cp-swatch wc-cp-hswatch' + (wcLastHiliteColor.toLowerCase() === c ? ' is-cur' : '') + '" data-cp-kind="hilite" data-cp-val="' + c + '" style="background:' + c + '" title="' + lbl + '"></button>').join('') +
        '</div>' +
        '<button type="button" class="wc-cp-auto" data-cp-kind="hilite" data-cp-val="none"><span class="wc-cp-auto-box is-none"></span>Không màu (xóa highlight)</button>';
    }
    colorPopEl.hidden = false;
    const baseRect = (colorPopEl.offsetParent || dlg).getBoundingClientRect();
    const aRect = anchorBtn.getBoundingClientRect();
    const popW = colorPopEl.offsetWidth || 226;
    const popH = colorPopEl.offsetHeight || 180;
    let topPos = aRect.bottom - baseRect.top + 6;
    if (topPos + popH > baseRect.height - 8) topPos = Math.max(8, aRect.top - baseRect.top - popH - 6);
    const leftPos = Math.max(8, Math.min(baseRect.width - popW - 8, aRect.left - baseRect.left - popW + 24));
    colorPopEl.style.top = topPos + 'px';
    colorPopEl.style.left = leftPos + 'px';
  }
  if (colorPopEl) {
    colorPopEl.onmousedown = e => { if (e.target.tagName !== 'INPUT') e.preventDefault(); };
    colorPopEl.addEventListener('click', ev => {
      const sw = ev.target.closest('[data-cp-val]');
      if (!sw) return;
      const k = sw.dataset.cpKind;
      const val = sw.dataset.cpVal;
      if (k === 'text') {
        if (val === 'auto') {
          applyInlineFormat('textColor:auto');
        } else {
          wcLastTextColor = val;
          try { localStorage.setItem('co_ba_la_wc_text_color', val); } catch {}
          pushRecentTextColor(val);
          syncColorSwatches();
          applyInlineFormat('textColor:' + val);
        }
      } else if (k === 'hilite') {
        if (val === 'none') {
          applyInlineFormat('hilite:none');
        } else {
          wcLastHiliteColor = val;
          try { localStorage.setItem('co_ba_la_wc_hilite_color', val); } catch {}
          syncColorSwatches();
          applyInlineFormat('hilite:' + val);
        }
      }
      closeColorPop();
      updateToolbarActiveState();
    });
    colorPopEl.addEventListener('input', ev => {
      if (ev.target.id === 'wcCustomTextColor') {
        const val = ev.target.value;
        wcLastTextColor = val;
        try { localStorage.setItem('co_ba_la_wc_text_color', val); } catch {}
        pushRecentTextColor(val);
        syncColorSwatches();
        applyInlineFormat('textColor:' + val);
      }
    });
  }
  syncColorSwatches();

  function applyInlineFormat(f) {
    lastRepeatAction = { kind: 'fmt', val: f };
    const isTextColor = f === 'textColor' || f === 'red' || f === 'blue' || f.startsWith('textColor:');
    const isHilite = f === 'hilite' || f.startsWith('hilite:');
    const targetTextColor = f === 'red' ? '#d32f45' : (f === 'blue' ? '#1d4ed8' : (f.startsWith('textColor:') ? f.slice(10) : wcLastTextColor));
    const targetHiliteColor = f.startsWith('hilite:') ? f.slice(7) : wcLastHiliteColor;

    const rng = getMultiSelRange();
    if (rng) {
      pushUndoSnapshot();
      const wrapMap = { bold: 'b', italic: 'i', underline: 'u', strikeThrough: 's', subscript: 'sub', superscript: 'sup' };
      for (let i = rng.start; i <= rng.end; i++) {
        const b = state.blocks[i];
        if (!b || typeof b.html !== 'string') continue;
        if (f === 'clear') {
          const tmp = document.createElement('div');
          tmp.innerHTML = b.html;
          b.html = esc(tmp.textContent || '');
        } else if (f === 'changeCase') {
          const tmp = document.createElement('div');
          tmp.innerHTML = b.html;
          const plain = tmp.textContent || '';
          const next = plain === plain.toUpperCase()
            ? plain.toLowerCase()
            : (plain === plain.toLowerCase() ? plain.replace(/\b\p{L}/gu, m => m.toUpperCase()) : plain.toUpperCase());
          b.html = esc(next);
        } else if (wrapMap[f]) {
          const tag = wrapMap[f];
          b.html = '<' + tag + '>' + b.html + '</' + tag + '>';
        } else if (isHilite) {
          if (targetHiliteColor === 'none') {
            const tmp = document.createElement('div');
            tmp.innerHTML = b.html;
            tmp.querySelectorAll('mark').forEach(el => el.replaceWith(...el.childNodes));
            tmp.querySelectorAll('[style*="background"]').forEach(el => { el.style.backgroundColor = ''; el.style.background = ''; });
            b.html = tmp.innerHTML;
          } else {
            b.html = '<span style="background-color:' + esc(targetHiliteColor) + '">' + b.html + '</span>';
          }
        } else if (isTextColor) {
          if (targetTextColor === 'auto') {
            const tmp = document.createElement('div');
            tmp.innerHTML = b.html;
            tmp.querySelectorAll('[style*="color"]').forEach(el => { el.style.color = ''; });
            b.html = tmp.innerHTML;
          } else {
            b.html = '<span style="color:' + esc(targetTextColor) + '">' + b.html + '</span>';
          }
        }
      }
      renderBlocks();
      syncMultiSelClasses();
      scheduleAutoSave();
      return;
    }
    if (savedSelectionRange) {
      const sc = savedSelectionRange.startContainer;
      const host = (sc.nodeType === 1 ? sc : sc.parentElement)?.closest?.('[contenteditable="true"]');
      if (host) host.focus({ preventScroll: true });
      const sel = window.getSelection();
      if (sel) {
        sel.removeAllRanges();
        sel.addRange(savedSelectionRange);
      }
    }
    const selNow = window.getSelection();
    if (selNow && selNow.isCollapsed && (['bold', 'italic', 'underline', 'strikeThrough', 'changeCase'].includes(f) || isHilite || isTextColor)) {
      selectWordAtCaretIfCollapsed(selNow);
    }
    const preEd = blocksEl.querySelector('[data-nb-edit].is-focused, [contenteditable="true"]:focus');
    if (preEd && preEd.matches('[data-nb-edit]')) {
      const pi = Number(preEd.dataset.nbEdit);
      if (state.blocks[pi]) state.blocks[pi].html = preEd.innerHTML;
    }
    pushUndoSnapshot();
    clearTimeout(snapTimer);
    try { document.execCommand('styleWithCSS', false, true); } catch {}
    if (f === 'link') {
      const url = prompt('Nhập đường dẫn liên kết (https://…):', 'https://');
      if (url && /^https?:\/\//i.test(url.trim())) {
        document.execCommand('createLink', false, url.trim());
      }
    } else if (f === 'changeCase') {
      const txt = window.getSelection()?.toString() || '';
      if (txt) {
        const next = txt === txt.toUpperCase()
          ? txt.toLowerCase()
          : (txt === txt.toLowerCase() ? txt.replace(/\b\p{L}/gu, m => m.toUpperCase()) : txt.toUpperCase());
        document.execCommand('insertText', false, next);
      }
    } else if (isHilite) {
      if (targetHiliteColor === 'none') {
        document.execCommand('hiliteColor', false, 'transparent');
        // Unwrap any <mark> tags inside current selection
        const sel = window.getSelection();
        if (sel && sel.rangeCount) {
          const r = sel.getRangeAt(0);
          const root = (r.commonAncestorContainer.nodeType === 1 ? r.commonAncestorContainer : r.commonAncestorContainer.parentElement)?.closest?.('[contenteditable="true"]');
          if (root) {
            root.querySelectorAll('mark').forEach(mk => {
              if (r.intersectsNode(mk)) mk.replaceWith(...mk.childNodes);
            });
          }
        }
      } else {
        document.execCommand('hiliteColor', false, targetHiliteColor);
      }
    } else if (isTextColor) {
      if (targetTextColor === 'auto') {
        document.execCommand('foreColor', false, '#172044');
        const sel = window.getSelection();
        if (sel && sel.rangeCount) {
          const r = sel.getRangeAt(0);
          const root = (r.commonAncestorContainer.nodeType === 1 ? r.commonAncestorContainer : r.commonAncestorContainer.parentElement)?.closest?.('[contenteditable="true"]');
          if (root) {
            root.querySelectorAll('[style*="color"]').forEach(el => {
              if (r.intersectsNode(el)) el.style.color = '';
            });
          }
        }
      } else {
        document.execCommand('foreColor', false, targetTextColor);
      }
    } else if (f === 'clear') {
      document.execCommand('removeFormat', false, null);
      const sel = window.getSelection();
      if (sel && sel.rangeCount) {
        const r = sel.getRangeAt(0);
        const root = (r.commonAncestorContainer.nodeType === 1 ? r.commonAncestorContainer : r.commonAncestorContainer.parentElement)?.closest?.('[contenteditable="true"]');
        if (root) {
          root.querySelectorAll('mark').forEach(mk => {
            if (r.intersectsNode(mk)) mk.replaceWith(...mk.childNodes);
          });
        }
      }
    } else {
      document.execCommand(f, false, null);
    }
    // Sync innerHTML of active block immediately
    const activeEd = blocksEl.querySelector('[data-nb-edit].is-focused, [contenteditable="true"]:focus');
    if (activeEd && activeEd.matches('[data-nb-edit]')) {
      const i = Number(activeEd.dataset.nbEdit);
      if (state.blocks[i]) state.blocks[i].html = activeEd.innerHTML;
    } else if (activeEd && activeEd.matches('[data-toggle-body]')) {
      const i = Number(activeEd.dataset.toggleBody);
      if (state.blocks[i]) state.blocks[i].bodyHtml = activeEd.innerHTML;
    } else if (activeEd && activeEd.matches('[data-tbl-r]')) {
      const i = Number(activeEd.dataset.nbIdx);
      const r = Number(activeEd.dataset.tblR);
      const c = Number(activeEd.dataset.tblC);
      if (state.blocks[i]?.rows?.[r]) state.blocks[i].rows[r][c] = activeEd.innerHTML;
    } else if (activeEd && activeEd.matches('[data-col-edit]')) {
      const i = Number(activeEd.dataset.nbIdx);
      const side = activeEd.dataset.colEdit;
      if (state.blocks[i]?.[side]) state.blocks[i][side].html = activeEd.innerHTML;
    }
    updateUndoButtons();
    scheduleAutoSave();
  }
  function updateFloatBar() {
    if (!floatBar) return;
    const sel = window.getSelection();
    if (!sel || sel.isCollapsed || !sel.rangeCount || !blocksEl.contains(sel.anchorNode) || !sel.toString().trim()) {
      floatBar.hidden = true;
      return;
    }
    const r = sel.getRangeAt(0);
    const rect = r.getBoundingClientRect();
    const dlgRect = dlg.getBoundingClientRect();
    if (!rect.width && !rect.height) { floatBar.hidden = true; return; }
    // Sync Turn Into dropdown to active block type
    const curBlk = state.blocks.find(b => b.id === activeBlockId);
    if (floatTurnInto && curBlk && [...floatTurnInto.options].some(o => o.value === curBlk.type)) {
      floatTurnInto.value = curBlk.type;
    }
    floatBar.hidden = false;
    const baseRect = (floatBar.offsetParent || dlg).getBoundingClientRect();
    const barW = floatBar.offsetWidth || 340;
    const barH = floatBar.offsetHeight || 42;
    const minTop = canvasWrap ? (canvasWrap.getBoundingClientRect().top - baseRect.top + 8) : 54;
    let topPos = rect.top - baseRect.top - barH - 10;
    if (topPos < minTop) {
      const belowPos = rect.bottom - baseRect.top + 10;
      topPos = (belowPos + barH <= baseRect.height - 8) ? belowPos : Math.max(8, minTop);
    }
    const leftPos = Math.max(12, Math.min(baseRect.width - barW - 12, rect.left - baseRect.left + rect.width / 2 - barW / 2));
    floatBar.style.top = topPos + 'px';
    floatBar.style.left = leftPos + 'px';
  }

  function renderBlocks(focusIdx = -1, focusPos = 'end') {
    const mediaToolsTypes = new Set(['image', 'cols', 'table', 'math', 'divider', 'toggle', 'callout']);
    blocksEl.innerHTML = state.blocks.map((b, idx) => {
      const showTools = mediaToolsTypes.has(b.type);
      return '<div class="nb-block ' + (b.id === activeBlockId ? 'is-active' : '') + '" data-nb-idx="' + idx + '" data-nb-id="' + esc(b.id) + '">' +
        '<div class="nb-content">' + renderBlockInner(b, idx) + '</div>' +
        (showTools
          ? '<div class="nb-btools">' +
              '<button type="button" data-nb-act="moveUp" data-nb-idx="' + idx + '" title="Đưa lên">↑</button>' +
              '<button type="button" data-nb-act="moveDown" data-nb-idx="' + idx + '" title="Đưa xuống">↓</button>' +
              '<button type="button" data-nb-act="dup" data-nb-idx="' + idx + '" title="Nhân bản">⧉</button>' +
              '<button type="button" data-nb-act="del" data-nb-idx="' + idx + '" title="Xóa khối">✕</button>' +
            '</div>'
          : '') +
      '</div>';
    }).join('');

    renderSidebar();
    updateToolbarActiveState();

    if (focusIdx >= 0) {
      focusBlockAt(focusIdx, focusPos);
    }
  }

  function openSlashMenu(idx, anchorEl, filterText = '') {
    slashTargetIdx = idx;
    slashQuery = filterText;
    const q = normalize(filterText);
    const list = NB_BLOCK_TYPES.filter(t => !q || normalize(t.label + ' ' + t.type + ' ' + t.desc).includes(q));
    slashSelIdx = 0;
    slashMenu.innerHTML = '<div class="nb-slash-head">Chèn hoặc đổi loại khối (↑/↓ chọn · Enter chèn)</div>' +
      (list.length ? list.map((t, i) =>
        '<button type="button" class="nb-slash-item ' + (i === 0 ? 'is-sel' : '') + '" data-slash-type="' + t.type + '">' +
          '<span class="nb-slash-ico">' + t.icon + '</span>' +
          '<div><b>' + esc(t.label) + '</b><small>' + esc(t.desc) + '</small></div>' +
        '</button>'
      ).join('') : '<div class="muted" style="padding:10px">Không tìm thấy khối phù hợp</div>');
    slashMenu.hidden = false;

    const dlgRect = dlg.getBoundingClientRect();
    const aRect = anchorEl ? anchorEl.getBoundingClientRect() : { left: dlgRect.left + 80, bottom: dlgRect.top + 160 };
    const topPos = Math.min(dlgRect.height - 320, Math.max(60, aRect.bottom - dlgRect.top + 6));
    const leftPos = Math.min(dlgRect.width - 290, Math.max(20, aRect.left - dlgRect.left));
    slashMenu.style.top = topPos + 'px';
    slashMenu.style.left = leftPos + 'px';
  }

  function closeSlashMenu() {
    slashMenu.hidden = true;
    slashTargetIdx = -1;
    slashQuery = '';
  }

  function insertOrConvertBlock(idx, type, replaceEmpty = false) {
    pushUndoSnapshot();
    const cur = state.blocks[idx];
    const isCurrentEmpty = replaceEmpty && cur && (cur.type === 'p' || cur.type === 'bullet') && !String(cur.html || '').replace(/<[^>]+>/g, '').replace(/^\/.*$/, '').trim();
    const nb = nbDefaultBlock(type);
    let newIdx = idx + 1;
    if (isCurrentEmpty) {
      state.blocks[idx] = nb;
      newIdx = idx;
    } else {
      state.blocks.splice(newIdx, 0, nb);
    }
    activeBlockId = nb.id;
    closeSlashMenu();
    renderBlocks(newIdx);
    scheduleAutoSave();
    if (type === 'image') {
      pendingImgTarget = { idx: newIdx, side: null };
      imgPicker.click();
    }
  }

  // Slash menu selection
  slashMenu.addEventListener('click', ev => {
    const item = ev.target.closest('[data-slash-type]');
    if (!item) return;
    const targetIdx = slashTargetIdx >= 0 ? slashTargetIdx : Math.max(0, state.blocks.length - 1);
    insertOrConvertBlock(targetIdx, item.dataset.slashType, true);
  });

  // Top bar & toolbar controls
  dlg.querySelector('#nbToggleSide').onclick = () => {
    sidebarOpen = !sidebarOpen;
    workspaceEl.classList.toggle('no-sidebar', !sidebarOpen);
  };

  // Popup size presets + corner drag resize + left sidebar drag resize
  const dlgSizeGrp = dlg.querySelector('#nbDlgSizeGrp');
  const applyDlgSizeMode = (mode, customW = null, customH = null) => {
    dlg.classList.toggle('nb-dlg-full', mode === 'full');
    if (mode === 'compact') {
      dlg.style.setProperty('--nb-dlg-w', 'min(1060px, 90vw)');
      dlg.style.setProperty('--nb-dlg-h', '86dvh');
    } else if (mode === 'wide') {
      dlg.style.setProperty('--nb-dlg-w', 'min(1360px, 95vw)');
      dlg.style.setProperty('--nb-dlg-h', '92dvh');
    } else if (mode === 'custom' && customW && customH) {
      dlg.style.setProperty('--nb-dlg-w', customW + 'px');
      dlg.style.setProperty('--nb-dlg-h', customH + 'px');
    } else if (mode === 'full') {
      dlg.style.removeProperty('--nb-dlg-w');
      dlg.style.removeProperty('--nb-dlg-h');
    }
    dlgSizeGrp?.querySelectorAll('[data-dlg-sz]').forEach(b => b.classList.toggle('on', b.dataset.dlgSz === mode));
    try {
      localStorage.setItem('co_ba_la_nb_dlg_mode', mode);
      if (mode === 'custom' && customW && customH) {
        localStorage.setItem('co_ba_la_nb_dlg_size', JSON.stringify({ w: customW, h: customH }));
      }
    } catch {}
  };
  try {
    const savedMode = localStorage.getItem('co_ba_la_nb_dlg_mode') || 'wide';
    if (savedMode === 'custom') {
      const sz = JSON.parse(localStorage.getItem('co_ba_la_nb_dlg_size') || 'null');
      if (sz?.w && sz?.h) applyDlgSizeMode('custom', sz.w, sz.h);
      else applyDlgSizeMode('wide');
    } else {
      applyDlgSizeMode(savedMode);
    }
    const savedSideW = Number(localStorage.getItem('co_ba_la_nb_sidebar_w'));
    if (savedSideW >= 190 && savedSideW <= 540) {
      workspaceEl.style.setProperty('--nb-sidebar-w', savedSideW + 'px');
    }
  } catch { applyDlgSizeMode('wide'); }

  dlgSizeGrp?.addEventListener('click', ev => {
    const b = ev.target.closest('[data-dlg-sz]');
    if (!b) return;
    applyDlgSizeMode(b.dataset.dlgSz);
  });

  const sideResizer = dlg.querySelector('#nbSidebarResizer');
  if (sideResizer) {
    sideResizer.addEventListener('pointerdown', ev => {
      if (ev.button !== 0 && ev.pointerType === 'mouse') return;
      ev.preventDefault();
      sideResizer.classList.add('dragging');
      const wsRect = workspaceEl.getBoundingClientRect();
      const onMove = mv => {
        const w = Math.max(190, Math.min(540, Math.round(mv.clientX - wsRect.left)));
        workspaceEl.style.setProperty('--nb-sidebar-w', w + 'px');
        try { localStorage.setItem('co_ba_la_nb_sidebar_w', String(w)); } catch {}
      };
      const onUp = () => {
        sideResizer.classList.remove('dragging');
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
      };
      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
    });
  }

  if (dlgResizer) {
    dlgResizer.addEventListener('pointerdown', ev => {
      if (ev.button !== 0 && ev.pointerType === 'mouse') return;
      ev.preventDefault();
      dlgResizer.classList.add('dragging');
      try { dlgResizer.setPointerCapture(ev.pointerId); } catch {}
      const startX = ev.clientX, startY = ev.clientY;
      const rect = dlg.getBoundingClientRect();
      const startW = rect.width, startH = rect.height;
      dlg.classList.remove('nb-dlg-full');
      const onMove = mv => {
        const nextW = Math.max(640, Math.min(window.innerWidth - 16, Math.round(startW + (mv.clientX - startX) * 2)));
        const nextH = Math.max(420, Math.min(window.innerHeight - 16, Math.round(startH + (mv.clientY - startY) * 2)));
        applyDlgSizeMode('custom', nextW, nextH);
      };
      const onUp = () => {
        dlgResizer.classList.remove('dragging');
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
      };
      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
    });
  }

  dlg.addEventListener('close', () => {
    dlg.classList.remove('nb-dlg-full');
    dlg.style.removeProperty('--nb-dlg-w');
    dlg.style.removeProperty('--nb-dlg-h');
  }, { once: true });
  dlg.querySelector('#nbSyncNowBtn').onclick = async () => {
    await saveAndSync(true);
    if (typeof syncSharedFiles === 'function') await syncSharedFiles(true);
    await syncSharedNotes(false);
    renderAttachStrip();
  };
  const delNoteBtn = dlg.querySelector('#nbDeleteNoteBtn');
  if (delNoteBtn) {
    delNoteBtn.onclick = async () => {
      clearTimeout(autoSaveTimer);
      const exists = S.notes.some(x => x.id === state.id);
      if (!exists) {
        if (confirm('Hủy bài soạn mới chưa lưu này?')) dlg.close();
        return;
      }
      if (typeof deleteNoteById === 'function') {
        await deleteNoteById(state.id);
      }
    };
  }
  dlg.querySelector('#nbSaveCloseBtn').onclick = async () => {
    clearTimeout(autoSaveTimer);
    await saveAndSync(true);
    activeNote = state.id;
    dlg.close();
    go('lib');
  };

  titleInput.oninput = e => {
    state.name = e.target.value;
    scheduleAutoSave();
  };
  titleInput.addEventListener('keydown', ev => {
    if (ev.key === 'Enter' || (ev.key === 'Tab' && !ev.shiftKey) || ev.key === 'ArrowDown') {
      ev.preventDefault();
      if (!state.blocks.length) {
        state.blocks.push(nbDefaultBlock('p'));
        renderBlocks(0, 'start');
      } else {
        focusBlockAt(0, 'start');
      }
    }
  });

  // Click empty white space on paper below blocks -> focus last empty paragraph or append new one (Word feel)
  canvasWrap.addEventListener('click', ev => {
    if (ev.target === canvasWrap || ev.target.classList.contains('nb-paper')) {
      const lastIdx = state.blocks.length - 1;
      const last = state.blocks[lastIdx];
      if (last && last.type === 'p' && !String(last.html || '').replace(/<[^>]+>/g, '').trim()) {
        focusBlockAt(lastIdx, 'end');
      } else {
        insertOrConvertBlock(Math.max(0, lastIdx), 'p', false);
      }
    }
  });

  // Import Word (.docx) directly into current Word editor
  const docxPicker = dlg.querySelector('#nbDocxPicker');
  dlg.querySelector('#nbImportDocxBtn').onclick = () => docxPicker.click();
  docxPicker.onchange = async e => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setSyncPill('○ Đang chuyển đổi tệp Word…', false);
    try {
      const ab = await file.arrayBuffer();
      const mdRes = (typeof window !== 'undefined' && window.MarkItDownDocx)
        ? await window.MarkItDownDocx.convertDocxToBlocks(ab, { uploadImage: uploadNoteImageFile })
        : { blocks: await parseDocxToNotionBlocks(ab), markdown: '' };
      const imported = mdRes.blocks;
      const hasContent = state.blocks.some(b => (b.html && b.html.replace(/<[^>]+>/g, '').trim()) || b.src);
      if (hasContent && confirm('Bài đang có sẵn nội dung. Bấm OK để chèn thêm vào cuối bài (Cancel để thay thế toàn bộ bằng tệp Word).')) {
        state.blocks.push(...imported);
        if (mdRes.markdown) state.markdown = (state.markdown ? state.markdown + '\n\n' : '') + mdRes.markdown;
      } else {
        state.blocks = imported;
        if (mdRes.markdown) state.markdown = mdRes.markdown;
      }
      if (!state.name.trim()) {
        state.name = file.name.replace(/\.docx$/i, '').normalize('NFC');
        titleInput.value = state.name;
      }
      activeBlockId = state.blocks[0]?.id || '';
      renderBlocks();
      await saveAndSync(true);
      toast('Đã chuyển đổi Word → Markdown (' + imported.length + ' khối, giữ nguyên định dạng)!');
    } catch (err) {
      toast('Lỗi nhập Word: ' + (err?.message || 'Chỉ hỗ trợ tệp .docx'));
      setSyncPill('○ Lỗi nhập tệp Word', false);
    }
  };

  // Preserve text selection for mobile iOS Safari toolbar taps
  let savedSelectionRange = null;
  const captureSelection = () => {
    const sel = window.getSelection();
    if (sel && sel.rangeCount > 0 && blocksEl.contains(sel.anchorNode)) {
      savedSelectionRange = sel.getRangeAt(0).cloneRange();
    }
  };
  blocksEl.addEventListener('keyup', captureSelection);
  blocksEl.addEventListener('mouseup', captureSelection);
  blocksEl.addEventListener('touchend', captureSelection, { passive: true });
  document.addEventListener('selectionchange', captureSelection);
  dlg.addEventListener('close', () => document.removeEventListener('selectionchange', captureSelection), { once: true });

  if (undoBtn) undoBtn.onclick = performUndo;
  if (redoBtn) redoBtn.onclick = performRedo;
  const fontDecBtn = dlg.querySelector('#nbFontDecBtn');
  const fontIncBtn = dlg.querySelector('#nbFontIncBtn');
  const fontSizeBtn = dlg.querySelector('#nbFontSizeBtn');
  if (fontDecBtn && typeof setNoteFontSize === 'function') fontDecBtn.onclick = () => setNoteFontSize(getNoteFontSize() - 1);
  if (fontIncBtn && typeof setNoteFontSize === 'function') fontIncBtn.onclick = () => setNoteFontSize(getNoteFontSize() + 1);
  if (fontSizeBtn && typeof toggleNoteFontMenu === 'function') fontSizeBtn.onclick = ev => { ev.stopPropagation(); toggleNoteFontMenu(fontSizeBtn); };
  const indentBtn = dlg.querySelector('#nbIndentBtn');
  const outdentBtn = dlg.querySelector('#nbOutdentBtn');
  if (indentBtn) indentBtn.onclick = () => adjustBlockIndent(1);
  if (outdentBtn) outdentBtn.onclick = () => adjustBlockIndent(-1);

  if (floatBar) {
    floatBar.onmousedown = e => { if (e.target.tagName !== 'SELECT') e.preventDefault(); };
    floatBar.addEventListener('click', ev => {
      const cpBtn = ev.target.closest('[data-color-pop]');
      if (cpBtn) {
        ev.stopPropagation();
        openColorPop(cpBtn.dataset.colorPop, cpBtn);
        return;
      }
      const btnFmt = ev.target.closest('[data-fmt]');
      if (btnFmt) {
        applyInlineFormat(btnFmt.dataset.fmt);
        return;
      }
    });
  }
  if (floatTurnInto) {
    floatTurnInto.onchange = () => {
      const idx = state.blocks.findIndex(b => b.id === activeBlockId);
      if (idx < 0) return;
      const cur = state.blocks[idx];
      const newType = floatTurnInto.value;
      if (cur.type === newType) return;
      pushUndoSnapshot();
      const nb = nbDefaultBlock(newType);
      nb.id = cur.id;
      nb.html = cur.html || '';
      nb.align = cur.align || 'left';
      if (cur.level) nb.level = cur.level;
      state.blocks[idx] = nb;
      floatBar.hidden = true;
      renderBlocks(idx, 'end');
      scheduleAutoSave();
    };
  }
  const onSelUpdate = () => { updateFloatBar(); updateToolbarActiveState(); };
  document.addEventListener('selectionchange', onSelUpdate);
  dlg.addEventListener('close', () => document.removeEventListener('selectionchange', onSelUpdate), { once: true });
  canvasWrap.addEventListener('scroll', () => { if (floatBar) floatBar.hidden = true; }, { passive: true });

  // Ribbon tab switching & WordCraft view controls
  const ribbonTabsEl = dlg.querySelector('#wcRibbonTabs');
  if (ribbonTabsEl) {
    ribbonTabsEl.addEventListener('click', ev => {
      const tb = ev.target.closest('[data-wc-tab]');
      if (!tb) return;
      wcRibbonTab = tb.dataset.wcTab;
      ribbonTabsEl.querySelectorAll('.wc-tab').forEach(x => x.classList.toggle('on', x === tb));
      dlg.querySelectorAll('[data-wc-pane]').forEach(p => p.classList.toggle('on', p.dataset.wcPane === wcRibbonTab));
    });
  }
  const pageModeBtn = dlg.querySelector('#wcPageModeBtn');
  const rulerBtn = dlg.querySelector('#wcRulerBtn');
  const rulerEl = dlg.querySelector('#wcRuler');
  const marksBtn = dlg.querySelector('#nbMarksBtn');
  const marksViewBtn = dlg.querySelector('#wcMarksViewBtn');
  const toggleMarks = () => {
    wcShowMarks = !wcShowMarks;
    blocksEl.classList.toggle('wc-show-marks', wcShowMarks);
    marksBtn?.classList.toggle('on', wcShowMarks);
    marksViewBtn?.classList.toggle('on', wcShowMarks);
  };
  if (marksBtn) marksBtn.onclick = toggleMarks;
  if (marksViewBtn) marksViewBtn.onclick = toggleMarks;
  if (pageModeBtn) {
    pageModeBtn.onclick = () => {
      wcPageMode = !wcPageMode;
      canvasWrap.classList.toggle('wc-page-mode', wcPageMode);
      pageModeBtn.classList.toggle('on', wcPageMode);
      updateStatusAndRuler();
    };
  }
  if (rulerBtn && rulerEl) {
    rulerBtn.onclick = () => {
      wcShowRuler = !wcShowRuler;
      rulerEl.hidden = !wcShowRuler;
      rulerBtn.classList.toggle('on', wcShowRuler);
    };
  }
  if (rulerEl) {
    let rulerDrag = null;
    rulerEl.addEventListener('mousedown', ev => {
      const inner = rulerEl.querySelector('#wcRulerInner');
      if (!inner) return;
      if (ev.target.closest('#wcRulerMarginBtn')) {
        ev.preventDefault();
        rulerDrag = 'margin';
        return;
      }
      if (ev.target.closest('#wcRulerIndent')) {
        ev.preventDefault();
        rulerDrag = 'indent';
        return;
      }
      const rect = inner.getBoundingClientRect();
      const x = ev.clientX - rect.left;
      const curIdx = state.blocks.findIndex(b => b.id === activeBlockId);
      const cur = curIdx >= 0 ? state.blocks[curIdx] : null;
      if (!cur || !['p', 'bullet', 'numbered', 'todo'].includes(cur.type)) return;
      const nextLvl = Math.max(0, Math.min(3, Math.round((x - wcPageMargin - 44) / 24)));
      if ((Number(cur.level) || 0) !== nextLvl) {
        pushUndoSnapshot();
        cur.level = nextLvl;
        renderBlocks(curIdx, 'end');
        scheduleAutoSave();
      }
    });
    const onRulerMove = ev => {
      if (!rulerDrag) return;
      const inner = rulerEl.querySelector('#wcRulerInner');
      if (!inner) return;
      const rect = inner.getBoundingClientRect();
      const x = ev.clientX - rect.left;
      if (rulerDrag === 'margin') {
        wcPageMargin = Math.max(20, Math.min(96, Math.round(x)));
        updateStatusAndRuler();
      } else if (rulerDrag === 'indent') {
        const curIdx = state.blocks.findIndex(b => b.id === activeBlockId);
        const cur = curIdx >= 0 ? state.blocks[curIdx] : null;
        if (cur && ['p', 'bullet', 'numbered', 'todo'].includes(cur.type)) {
          const nextLvl = Math.max(0, Math.min(3, Math.round((x - wcPageMargin - 44) / 24)));
          if ((Number(cur.level) || 0) !== nextLvl) {
            pushUndoSnapshot();
            cur.level = nextLvl;
            renderBlocks(curIdx, 'end');
            scheduleAutoSave();
          }
        }
      }
    };
    const onRulerUp = () => { rulerDrag = null; };
    window.addEventListener('mousemove', onRulerMove);
    window.addEventListener('mouseup', onRulerUp);
    dlg.addEventListener('close', () => {
      window.removeEventListener('mousemove', onRulerMove);
      window.removeEventListener('mouseup', onRulerUp);
    }, { once: true });
  }
  const fpBtn = dlg.querySelector('#nbFormatPainterBtn');
  if (fpBtn) {
    fpBtn.onclick = () => {
      if (formatPainter) {
        formatPainter = null;
        fpBtn.classList.remove('on');
        blocksEl.classList.remove('wc-fp-active');
        return;
      }
      const cur = state.blocks.find(b => b.id === activeBlockId);
      if (!cur) return;
      formatPainter = {
        type: ['p', 'h1', 'h2', 'h3', 'bullet', 'numbered', 'todo', 'quote', 'callout'].includes(cur.type) ? cur.type : 'p',
        align: cur.align || 'left',
        bold: document.queryCommandState('bold'),
        italic: document.queryCommandState('italic'),
        underline: document.queryCommandState('underline')
      };
      fpBtn.classList.add('on');
      blocksEl.classList.add('wc-fp-active');
      toast('Đã sao chép định dạng — bấm vào khối hoặc đoạn khác để áp dụng (Esc để hủy)');
    };
  }
  const exportDocBtn = dlg.querySelector('#wcExportDocBtn');
  if (exportDocBtn) {
    exportDocBtn.onclick = () => {
      const title = (state.name || 'Bai-soan').trim();
      const bodyHtml = renderNoteBlocksView({ blocks: state.blocks, body: '' });
      const docHtml = '<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word" xmlns="http://www.w3.org/TR/REC-html40"><head><meta charset="utf-8"><title>' + esc(title) + '</title><style>body{font-family:"Calibri","Be Vietnam Pro",Arial,sans-serif;font-size:12pt;line-height:1.6;color:#111}h1{font-size:20pt}h2{font-size:16pt}h3{font-size:13pt}table{border-collapse:collapse;width:100%}td,th{border:1px solid #888;padding:6px 8px}img{max-width:100%}</style></head><body><h1>' + esc(title) + '</h1>' + bodyHtml + '</body></html>';
      const blob = new Blob(['\ufeff' + docHtml], { type: 'application/msword' });
      const u = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = u;
      a.download = title.replace(/[\\/:*?"<>|]+/g, '-') + '.doc';
      a.click();
      setTimeout(() => URL.revokeObjectURL(u), 1500);
      toast('Đã xuất tệp Word (.doc)!');
    };
  }
  const printPdfBtn = dlg.querySelector('#wcPrintPdfBtn');
  if (printPdfBtn) {
    printPdfBtn.onclick = () => {
      const title = (state.name || 'Bài soạn').trim();
      const bodyHtml = renderNoteBlocksView({ blocks: state.blocks, body: '' });
      const w = window.open('', '_blank', 'width=920,height=760');
      if (!w) return toast('Trình duyệt đang chặn cửa sổ in.');
      w.document.write('<!doctype html><html lang="vi"><head><meta charset="utf-8"><title>' + esc(title) + '</title><style>body{font-family:"Be Vietnam Pro",Inter,system-ui,sans-serif;max-width:780px;margin:28px auto;padding:0 20px;line-height:1.68;color:#111}h1.doc-t{font-size:26px;border-bottom:2px solid #142c70;padding-bottom:8px}table{border-collapse:collapse;width:100%;margin:10px 0}td,th{border:1px solid #cbd5e1;padding:7px}img{max-width:100%;height:auto;border-radius:8px}@media print{body{margin:0}}</style></head><body><h1 class="doc-t">' + esc(title) + '</h1>' + bodyHtml + '</body></html>');
      w.document.close();
      w.focus();
      setTimeout(() => w.print(), 300);
    };
  }

  // Find & Replace Bar (WordCraft Ctrl+F / Ctrl+H)
  const findBar = dlg.querySelector('#wcFindBar');
  const findInp = dlg.querySelector('#wcFindInp');
  const replaceInp = dlg.querySelector('#wcReplaceInp');
  const findCnt = dlg.querySelector('#wcFindCnt');
  let findMatches = [];
  let findCursor = -1;
  function refreshFindMatches(jump = false) {
    const q = (findInp?.value || '').trim().toLowerCase();
    findMatches = [];
    if (q) {
      state.blocks.forEach((b, idx) => {
        const tmp = document.createElement('div');
        tmp.innerHTML = b.html || '';
        const txt = (tmp.textContent || '').toLowerCase();
        let pos = 0;
        while ((pos = txt.indexOf(q, pos)) !== -1) {
          findMatches.push({ idx, pos, len: q.length });
          pos += q.length;
        }
      });
    }
    if (!findMatches.length) {
      findCursor = -1;
      if (findCnt) findCnt.textContent = '0/0';
      return;
    }
    if (findCursor < 0 || findCursor >= findMatches.length) findCursor = 0;
    if (findCnt) findCnt.textContent = (findCursor + 1) + '/' + findMatches.length;
    if (jump) jumpToFindMatch(findCursor);
  }
  function jumpToFindMatch(i) {
    const m = findMatches[i];
    if (!m) return;
    const ed = blocksEl.querySelector('[data-nb-edit="' + m.idx + '"]');
    if (!ed) return;
    ed.scrollIntoView({ behavior: 'smooth', block: 'center' });
    const walker = document.createTreeWalker(ed, NodeFilter.SHOW_TEXT, null);
    let rem = m.pos, node;
    while ((node = walker.nextNode())) {
      const len = node.nodeValue.length;
      if (rem < len) {
        const r = document.createRange();
        r.setStart(node, rem);
        r.setEnd(node, Math.min(len, rem + m.len));
        const sel = window.getSelection();
        sel.removeAllRanges();
        sel.addRange(r);
        break;
      }
      rem -= len;
    }
  }
  function openFindBar(focusReplace = false) {
    if (!findBar) return;
    findBar.hidden = false;
    (focusReplace ? replaceInp : findInp)?.focus();
    findInp?.select();
    refreshFindMatches(false);
  }
  dlg.querySelector('#nbFindToggleBtn')?.addEventListener('click', () => {
    if (findBar && !findBar.hidden) findBar.hidden = true;
    else openFindBar(false);
  });
  dlg.querySelector('#wcFindCloseBtn')?.addEventListener('click', () => { if (findBar) findBar.hidden = true; });
  findInp?.addEventListener('input', () => { findCursor = 0; refreshFindMatches(true); });
  findInp?.addEventListener('keydown', ev => {
    if (ev.key === 'Enter') {
      ev.preventDefault();
      if (!findMatches.length) return;
      findCursor = (findCursor + (ev.shiftKey ? -1 : 1) + findMatches.length) % findMatches.length;
      if (findCnt) findCnt.textContent = (findCursor + 1) + '/' + findMatches.length;
      jumpToFindMatch(findCursor);
    } else if (ev.key === 'Escape') {
      findBar.hidden = true;
    }
  });
  dlg.querySelector('#wcFindNextBtn')?.addEventListener('click', () => {
    if (!findMatches.length) return;
    findCursor = (findCursor + 1) % findMatches.length;
    if (findCnt) findCnt.textContent = (findCursor + 1) + '/' + findMatches.length;
    jumpToFindMatch(findCursor);
  });
  dlg.querySelector('#wcFindPrevBtn')?.addEventListener('click', () => {
    if (!findMatches.length) return;
    findCursor = (findCursor - 1 + findMatches.length) % findMatches.length;
    if (findCnt) findCnt.textContent = (findCursor + 1) + '/' + findMatches.length;
    jumpToFindMatch(findCursor);
  });
  dlg.querySelector('#wcReplaceOneBtn')?.addEventListener('click', () => {
    const q = findInp?.value || '';
    const rep = replaceInp?.value || '';
    if (!q || !findMatches.length || findCursor < 0) return;
    const m = findMatches[findCursor];
    const b = state.blocks[m.idx];
    if (!b || typeof b.html !== 'string') return;
    pushUndoSnapshot();
    const re = new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    b.html = b.html.replace(re, esc(rep));
    renderBlocks(m.idx, 'end');
    scheduleAutoSave();
    refreshFindMatches(true);
  });
  dlg.querySelector('#wcReplaceAllBtn')?.addEventListener('click', () => {
    const q = findInp?.value || '';
    const rep = replaceInp?.value || '';
    if (!q) return;
    const re = new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi');
    let count = 0;
    pushUndoSnapshot();
    state.blocks.forEach(b => {
      if (typeof b.html === 'string' && re.test(b.html)) {
        const tmp = document.createElement('div');
        tmp.innerHTML = b.html;
        const walker = document.createTreeWalker(tmp, NodeFilter.SHOW_TEXT, null);
        let tn;
        while ((tn = walker.nextNode())) {
          const hits = tn.nodeValue.match(re);
          if (hits) {
            count += hits.length;
            tn.nodeValue = tn.nodeValue.replace(re, rep);
          }
        }
        b.html = tmp.innerHTML;
      }
    });
    renderBlocks();
    scheduleAutoSave();
    refreshFindMatches(false);
    toast(count ? ('Đã thay thế ' + count + ' vị trí!') : 'Không tìm thấy nội dung cần thay thế.');
  });

  // Global editor keyboard shortcuts: Ctrl+A (all blocks), Ctrl+Z / Ctrl+Y / Ctrl+K / Ctrl+F / Ctrl+H / Ctrl+] / Ctrl+[, F4 repeat, Delete/Backspace on multi-selection
  dlg.addEventListener('keydown', ev => {
    const activeTag = document.activeElement?.tagName;
    const isPlainInput = activeTag === 'INPUT' || activeTag === 'TEXTAREA' || activeTag === 'SELECT';
    const rng = getMultiSelRange();

    if (ev.key === 'Escape' && colorPopEl && !colorPopEl.hidden) {
      ev.preventDefault();
      closeColorPop();
      return;
    }
    if (ev.key === 'Escape' && selectedImgIdx >= 0) {
      selectedImgIdx = -1;
      blocksEl.querySelectorAll('.is-img-sel, .is-selected').forEach(x => x.classList.remove('is-img-sel', 'is-selected'));
      return;
    }
    if ((ev.key === 'Backspace' || ev.key === 'Delete') && selectedImgIdx >= 0 && !isPlainInput && !document.activeElement?.isContentEditable) {
      ev.preventDefault();
      pushUndoSnapshot();
      const delIdx = selectedImgIdx;
      selectedImgIdx = -1;
      if (state.blocks.length <= 1) state.blocks[0] = nbDefaultBlock('p');
      else state.blocks.splice(delIdx, 1);
      activeBlockId = state.blocks[Math.max(0, delIdx - 1)].id;
      renderBlocks(Math.max(0, delIdx - 1), 'end');
      scheduleAutoSave();
      return;
    }
    if (ev.key === 'Escape' && formatPainter) {
      formatPainter = null;
      fpBtn?.classList.remove('on');
      blocksEl.classList.remove('wc-fp-active');
      return;
    }
    if (ev.key === 'F4' && lastRepeatAction && !isPlainInput) {
      ev.preventDefault();
      if (lastRepeatAction.kind === 'fmt') applyInlineFormat(lastRepeatAction.val);
      else if (lastRepeatAction.kind === 'turn') convertActiveBlockType(lastRepeatAction.val, false);
      return;
    }

    if (rng && !isPlainInput) {
      if (ev.key === 'Escape') {
        ev.preventDefault();
        clearMultiSel();
        return;
      }
      if (ev.key === 'Backspace' || ev.key === 'Delete') {
        ev.preventDefault();
        deleteMultiSelectedBlocks();
        return;
      }
      if (ev.key === 'Tab') {
        ev.preventDefault();
        adjustBlockIndent(ev.shiftKey ? -1 : 1);
        return;
      }
      if (ev.shiftKey && (ev.key === 'ArrowDown' || ev.key === 'ArrowUp')) {
        ev.preventDefault();
        const nextFocus = Math.max(0, Math.min(state.blocks.length - 1, multiSel.focus + (ev.key === 'ArrowDown' ? 1 : -1)));
        setMultiSel(multiSel.anchor, nextFocus);
        blocksEl.querySelector('[data-nb-idx="' + nextFocus + '"]')?.scrollIntoView({ block: 'nearest' });
        return;
      }
      if (!ev.ctrlKey && !ev.metaKey && !ev.altKey && ev.key.length === 1) {
        ev.preventDefault();
        deleteMultiSelectedBlocks(ev.key);
        return;
      }
    }

    if (!(ev.ctrlKey || ev.metaKey)) return;
    if (ev.shiftKey && typeof setNoteFontSize === 'function') {
      if (ev.code === 'Equal' || ev.code === 'NumpadAdd' || ev.key === '+' || ev.key === '=') {
        ev.preventDefault();
        const v = setNoteFontSize(getNoteFontSize() + 1);
        toast('Cỡ chữ bài soạn: ' + v + 'px');
        return;
      }
      if (ev.code === 'Minus' || ev.code === 'NumpadSubtract' || ev.key === '-' || ev.key === '_') {
        ev.preventDefault();
        const v = setNoteFontSize(getNoteFontSize() - 1);
        toast('Cỡ chữ bài soạn: ' + v + 'px');
        return;
      }
      if (ev.code === 'Digit0' || ev.code === 'Numpad0' || ev.key === '0' || ev.key === ')') {
        ev.preventDefault();
        setNoteFontSize(17);
        toast('Cỡ chữ bài soạn: 17px (mặc định)');
        return;
      }
    }
    const k = ev.key.toLowerCase();
    if (k === 's') {
      ev.preventDefault();
      if (typeof saveAndSync === 'function') {
        saveAndSync(true).then(() => toast('Đã lưu bài soạn!')).catch(() => toast('Không thể lưu ngay, đang giữ bản nháp.'));
      }
      return;
    }
    if (k === 'f') {
      ev.preventDefault();
      openFindBar(false);
      return;
    }
    if (k === 'h') {
      ev.preventDefault();
      openFindBar(true);
      return;
    }
    if (ev.altKey && !isPlainInput) {
      const headingMap = { '1': 'h1', '2': 'h2', '3': 'h3', '0': 'p' };
      const ht = headingMap[ev.key];
      if (ht) {
        ev.preventDefault();
        convertActiveBlockType(ht, false);
        updateToolbarActiveState();
        return;
      }
    }
    if (ev.shiftKey && k === 'l' && !isPlainInput) {
      ev.preventDefault();
      convertActiveBlockType('bullet', true);
      updateToolbarActiveState();
      return;
    }
    if ((k === 'e' || k === 'l' || k === 'r' || k === 'j') && !ev.shiftKey && !ev.altKey && !isPlainInput) {
      const alignMap = { e: 'center', l: 'left', r: 'right', j: 'justify' };
      const alignBtn = toolbar?.querySelector('[data-align="' + alignMap[k] + '"]');
      if (alignBtn) {
        ev.preventDefault();
        alignBtn.click();
        return;
      }
    }
    if ((k === 'b' || k === 'i' || k === 'u') && !isPlainInput) {
      const sel = window.getSelection();
      if (sel && blocksEl.contains(sel.anchorNode)) {
        ev.preventDefault();
        applyInlineFormat(k === 'b' ? 'bold' : (k === 'i' ? 'italic' : 'underline'));
        updateToolbarActiveState();
        return;
      }
    }
    if (k === 'a' && !isPlainInput) {
      ev.preventDefault();
      const sel = window.getSelection();
      if (sel) sel.removeAllRanges();
      setMultiSel(0, state.blocks.length - 1);
      toast('Đã chọn tất cả ' + state.blocks.length + ' khối (Ctrl+C sao chép, Backspace xóa, hoặc bấm H1/H2/B/I/Tab)');
      return;
    }
    if (k === 'z' && !ev.shiftKey) {
      if (undoStack.length || JSON.stringify(state.blocks) !== lastSnapJson) {
        ev.preventDefault();
        clearMultiSel();
        performUndo();
      }
    } else if (k === 'y' || (k === 'z' && ev.shiftKey)) {
      if (redoStack.length) { ev.preventDefault(); clearMultiSel(); performRedo(); }
    } else if (k === 'k') {
      ev.preventDefault();
      applyInlineFormat('link');
    } else if (ev.key === ']') {
      ev.preventDefault();
      adjustBlockIndent(1);
    } else if (ev.key === '[') {
      ev.preventDefault();
      adjustBlockIndent(-1);
    }
  });

  // Mouse drag across multiple blocks & Clipboard copy/cut for multi-selected blocks
  blocksEl.addEventListener('mousedown', ev => {
    if (ev.button !== 0 || ev.target.closest('.nb-drag, .nb-btools, .nb-gbtn, button, input, select')) return;
    const blk = ev.target.closest('.nb-block');
    if (!blk) return;
    const idx = Number(blk.dataset.nbIdx);
    if (ev.shiftKey) {
      const anchor = Math.max(0, state.blocks.findIndex(b => b.id === activeBlockId));
      if (idx !== anchor) {
        ev.preventDefault();
        window.getSelection()?.removeAllRanges();
        setMultiSel(anchor, idx);
        return;
      }
    }
    clearMultiSel();
    dragSelectAnchor = idx;
  });
  blocksEl.addEventListener('mousemove', ev => {
    if (dragSelectAnchor < 0 || (ev.buttons & 1) === 0) return;
    const blk = ev.target.closest('.nb-block');
    if (!blk) return;
    const idx = Number(blk.dataset.nbIdx);
    if (idx !== dragSelectAnchor) {
      window.getSelection()?.removeAllRanges();
      setMultiSel(dragSelectAnchor, idx);
    } else if (multiSel) {
      clearMultiSel();
    }
  });
  const onDragSelUp = () => { dragSelectAnchor = -1; };
  window.addEventListener('mouseup', onDragSelUp);
  dlg.addEventListener('close', () => window.removeEventListener('mouseup', onDragSelUp), { once: true });

  function getSingleBlockPlainAndHtml(blk) {
    if (!blk) return { text: '', html: '' };
    const html = blocksToHtml([blk]);
    let text = '';
    if (blk.type === 'math') text = blk.formula || '';
    else if (blk.type === 'divider') text = '---';
    else if (blk.type === 'table') text = (blk.rows || []).map(r => r.map(c => String(c).replace(/<[^>]+>/g, '')).join('\t')).join('\n');
    else {
      const d = document.createElement('div');
      d.innerHTML = blk.html || '';
      const body = blk.bodyHtml ? ('\n' + blk.bodyHtml.replace(/<[^>]+>/g, '')) : '';
      text = (d.textContent || '') + body;
    }
    return { text, html };
  }
  function getWordCopyTargetIndex() {
    const activeTag = document.activeElement?.tagName;
    if (activeTag === 'INPUT' || activeTag === 'TEXTAREA' || activeTag === 'SELECT') return -1;
    const sel = window.getSelection();
    if (sel && sel.rangeCount && !sel.isCollapsed) return -1;
    const anchorEl = sel?.anchorNode?.nodeType === 3 ? sel.anchorNode.parentElement : sel?.anchorNode;
    const blkEl = anchorEl?.closest?.('.nb-block') || document.activeElement?.closest?.('.nb-block');
    if (blkEl && blocksEl.contains(blkEl)) {
      const i = Number(blkEl.dataset.nbIdx);
      if (Number.isInteger(i) && i >= 0 && i < state.blocks.length) return i;
    }
    const ai = state.blocks.findIndex(b => b.id === activeBlockId);
    return ai >= 0 ? ai : -1;
  }
  dlg.addEventListener('copy', ev => {
    if (getMultiSelRange()) {
      const { text, html } = getSelectedBlocksPlainAndHtml();
      if (ev.clipboardData) {
        ev.preventDefault();
        ev.clipboardData.setData('text/plain', text);
        ev.clipboardData.setData('text/html', html);
        toast('Đã sao chép các khối đang chọn!');
      }
      return;
    }
    const idx = getWordCopyTargetIndex();
    if (idx >= 0 && ev.clipboardData) {
      const blk = state.blocks[idx];
      const { text, html } = getSingleBlockPlainAndHtml(blk);
      if (text || html) {
        ev.preventDefault();
        ev.clipboardData.setData('text/plain', text);
        ev.clipboardData.setData('text/html', html);
        toast('Đã sao chép dòng hiện tại (Ctrl+C)');
      }
    }
  });
  dlg.addEventListener('cut', ev => {
    if (getMultiSelRange()) {
      const { text, html } = getSelectedBlocksPlainAndHtml();
      if (ev.clipboardData) {
        ev.preventDefault();
        ev.clipboardData.setData('text/plain', text);
        ev.clipboardData.setData('text/html', html);
        deleteMultiSelectedBlocks();
        toast('Đã cắt các khối đang chọn!');
      }
      return;
    }
    const idx = getWordCopyTargetIndex();
    if (idx >= 0 && ev.clipboardData) {
      const blk = state.blocks[idx];
      const { text, html } = getSingleBlockPlainAndHtml(blk);
      if (text || html) {
        ev.preventDefault();
        ev.clipboardData.setData('text/plain', text);
        ev.clipboardData.setData('text/html', html);
        pushUndoSnapshot();
        if (state.blocks.length <= 1) state.blocks[0] = nbDefaultBlock('p');
        else state.blocks.splice(idx, 1);
        const nextIdx = Math.max(0, Math.min(idx, state.blocks.length - 1));
        activeBlockId = state.blocks[nextIdx].id;
        renderBlocks(nextIdx, 'start');
        scheduleAutoSave();
        toast('Đã cắt dòng hiện tại (Ctrl+X)');
      }
    }
  });

  // Formatting, alignment & insert toolbar
  const toolbar = dlg.querySelector('#nbToolbar');
  toolbar.onmousedown = e => e.preventDefault();
  toolbar.addEventListener('click', ev => {
    const cpBtn = ev.target.closest('[data-color-pop]');
    if (cpBtn) {
      ev.stopPropagation();
      openColorPop(cpBtn.dataset.colorPop, cpBtn);
      return;
    }
    const btnTurn = ev.target.closest('[data-turn]');
    if (btnTurn) {
      lastRepeatAction = { kind: 'turn', val: btnTurn.dataset.turn };
      convertActiveBlockType(btnTurn.dataset.turn, true);
      return;
    }
    const btnFmt = ev.target.closest('[data-fmt]');
    if (btnFmt) {
      applyInlineFormat(btnFmt.dataset.fmt);
      updateToolbarActiveState();
      return;
    }
    const btnAlign = ev.target.closest('[data-align]');
    if (btnAlign) {
      const val = btnAlign.dataset.align;
      const rng = getMultiSelRange();
      if (rng) {
        pushUndoSnapshot();
        for (let i = rng.start; i <= rng.end; i++) {
          if (state.blocks[i]) state.blocks[i].align = val;
        }
        renderBlocks();
        syncMultiSelClasses();
        scheduleAutoSave();
        return;
      }
      const idx = state.blocks.findIndex(b => b.id === activeBlockId);
      if (idx >= 0) {
        const b = state.blocks[idx];
        if (b.type === 'cols' && activeColSide && b[activeColSide]) {
          b[activeColSide].align = val;
        } else {
          b.align = val;
        }
        renderBlocks(idx);
        scheduleAutoSave();
      }
      return;
    }
    const btnValign = ev.target.closest('[data-valign]');
    if (btnValign) {
      const val = btnValign.dataset.valign;
      const idx = state.blocks.findIndex(b => b.id === activeBlockId);
      if (idx >= 0 && state.blocks[idx].type === 'cols') {
        state.blocks[idx].valign = val;
        renderBlocks(idx);
        scheduleAutoSave();
      } else {
        toast('Căn dọc áp dụng cho khối 2 cột (Chữ + Hình). Hãy chèn hoặc chọn 1 khối 2 cột.');
      }
      return;
    }
    const btnIns = ev.target.closest('[data-ins]');
    if (btnIns) {
      const idx = Math.max(0, state.blocks.findIndex(b => b.id === activeBlockId));
      insertOrConvertBlock(idx, btnIns.dataset.ins, false);
    }
  });

  // Block content editing, focus, keyboard & slash detection
  blocksEl.addEventListener('focusin', ev => {
    const blk = ev.target.closest('[data-nb-id]');
    if (!blk) return;
    activeBlockId = blk.dataset.nbId;
    const colPane = ev.target.closest('[data-col-side]');
    activeColSide = colPane ? colPane.dataset.colSide : null;
    if (ev.target.matches?.('[data-tbl-r]')) {
      activeTblCell = {
        idx: Number(ev.target.dataset.nbIdx),
        r: Number(ev.target.dataset.tblR),
        c: Number(ev.target.dataset.tblC)
      };
    }
    if (!ev.target.closest?.('[data-img-block]')) {
      if (selectedImgIdx >= 0) {
        selectedImgIdx = -1;
        blocksEl.querySelectorAll('.is-img-sel, .is-selected').forEach(x => x.classList.remove('is-img-sel', 'is-selected'));
      }
    }
    blocksEl.querySelectorAll('.nb-block.is-active').forEach(x => x.classList.remove('is-active'));
    blk.classList.add('is-active');
    const st = getNoteStats(state.blocks);
    const curIdx = Number(blk.dataset.nbIdx);
    let actH = 0;
    st.headings.forEach((h, i) => { if (h.idx <= curIdx) actH = i; });
    sidebarEl.querySelectorAll('.nb-toc-item').forEach((el, i) => el.classList.toggle('active', i === actH));
    updateToolbarActiveState();
    updateStatusAndRuler();
  });

  blocksEl.addEventListener('mouseup', ev => {
    if (!formatPainter) return;
    const blk = ev.target.closest('.nb-block');
    if (!blk) return;
    const idx = Number(blk.dataset.nbIdx);
    const cur = state.blocks[idx];
    if (!cur) return;
    pushUndoSnapshot();
    const sel = window.getSelection();
    if (sel && !sel.isCollapsed && blocksEl.contains(sel.anchorNode)) {
      if (formatPainter.bold !== document.queryCommandState('bold')) document.execCommand('bold');
      if (formatPainter.italic !== document.queryCommandState('italic')) document.execCommand('italic');
      if (formatPainter.underline !== document.queryCommandState('underline')) document.execCommand('underline');
      const ed = blk.querySelector('[data-nb-edit="' + idx + '"]');
      if (ed) cur.html = ed.innerHTML;
    } else if (!['image', 'cols', 'table', 'divider', 'math'].includes(cur.type)) {
      const nb = nbDefaultBlock(formatPainter.type);
      nb.id = cur.id;
      nb.html = cur.html || '';
      nb.align = formatPainter.align || 'left';
      state.blocks[idx] = nb;
      renderBlocks(idx, 'end');
    }
    formatPainter = null;
    fpBtn?.classList.remove('on');
    blocksEl.classList.remove('wc-fp-active');
    scheduleAutoSave();
    toast('Đã áp dụng định dạng!');
  });

  blocksEl.addEventListener('input', ev => {
    const t = ev.target;
    if (t.matches('[data-nb-edit]')) {
      const idx = Number(t.dataset.nbEdit);
      const b = state.blocks[idx];
      if (!b) return;
      // WordCraft AutoCorrect for medical arrows & symbols
      const selAc = window.getSelection();
      if (selAc && selAc.isCollapsed && selAc.rangeCount && selAc.anchorNode.nodeType === 3) {
        const tn = selAc.anchorNode;
        const off = selAc.anchorOffset;
        const before = tn.nodeValue.slice(0, off);
        const acRules = [
          [/-> $/, '→ '],
          [/<- $/, '← '],
          [/>= $/, '≥ '],
          [/<= $/, '≤ '],
          [/\+- $/, '± '],
          [/-- $/, '– ']
        ];
        for (const [reAc, repAc] of acRules) {
          if (reAc.test(before)) {
            const m = before.match(reAc)[0];
            tn.nodeValue = before.slice(0, before.length - m.length) + repAc + tn.nodeValue.slice(off);
            const nr = document.createRange();
            nr.setStart(tn, before.length - m.length + repAc.length);
            nr.collapse(true);
            selAc.removeAllRanges();
            selAc.addRange(nr);
            break;
          }
        }
      }
      b.html = t.innerHTML;
      const plain = t.textContent || '';
      // Auto-convert Word/Markdown typing shortcuts at start of paragraph
      if (b.type === 'p') {
        const normP = plain.replace(/\u00a0/g, ' ');
        const shortcuts = [
          [/^###\s/, 'h3'],
          [/^##\s/, 'h2'],
          [/^#\s/, 'h1'],
          [/^[-*•]\s/, 'bullet'],
          [/^1\.\s/, 'numbered'],
          [/^\[\s?\]\s/, 'todo'],
          [/^>>\s/, 'toggle'],
          [/^>\s/, 'quote']
        ];
        for (const [re, newType] of shortcuts) {
          if (re.test(normP)) {
            const rest = normP.replace(re, '');
            const nb = nbDefaultBlock(newType);
            nb.id = b.id;
            nb.html = esc(rest);
            state.blocks[idx] = nb;
            closeSlashMenu();
            renderBlocks(idx, 'end');
            scheduleAutoSave();
            return;
          }
        }
        if (/^---+$/.test(normP.trim())) {
          const divB = nbDefaultBlock('divider');
          divB.id = b.id;
          state.blocks[idx] = divB;
          const nextP = nbDefaultBlock('p');
          state.blocks.splice(idx + 1, 0, nextP);
          activeBlockId = nextP.id;
          closeSlashMenu();
          renderBlocks(idx + 1, 'start');
          scheduleAutoSave();
          return;
        }
      }
      if (plain.startsWith('/')) {
        openSlashMenu(idx, t, plain.slice(1));
      } else if (!slashMenu.hidden) {
        closeSlashMenu();
      }
      if (b.type.startsWith('h')) scheduleSidebarRefresh();
      scheduleTypingSnapshot();
      updateStatusAndRuler();
      scheduleAutoSave();
    } else if (t.matches('[data-nb-caption]')) {
      const idx = Number(t.dataset.nbCaption);
      if (state.blocks[idx]) state.blocks[idx].caption = t.value;
      scheduleAutoSave();
    } else if (t.matches('[data-col-edit]')) {
      const idx = Number(t.dataset.nbIdx);
      const side = t.dataset.colEdit;
      if (state.blocks[idx]?.[side]) state.blocks[idx][side].html = t.innerHTML;
      scheduleAutoSave();
    } else if (t.matches('[data-col-caption]')) {
      const idx = Number(t.dataset.nbIdx);
      const side = t.dataset.colCaption;
      if (state.blocks[idx]?.[side]) state.blocks[idx][side].caption = t.value;
      scheduleAutoSave();
    } else if (t.matches('[data-toggle-body]')) {
      const idx = Number(t.dataset.toggleBody);
      if (state.blocks[idx]) state.blocks[idx].bodyHtml = t.innerHTML;
      scheduleTypingSnapshot();
      scheduleAutoSave();
    } else if (t.matches('[data-nb-math]')) {
      const idx = Number(t.dataset.nbMath);
      if (state.blocks[idx]) {
        state.blocks[idx].formula = t.value;
        const prevEl = blocksEl.querySelector('[data-math-prev="' + idx + '"]');
        if (prevEl) prevEl.innerHTML = renderMathPretty(t.value);
      }
      scheduleTypingSnapshot();
      scheduleAutoSave();
    } else if (t.matches('[data-tbl-r]')) {
      const idx = Number(t.dataset.nbIdx);
      const r = Number(t.dataset.tblR);
      const c = Number(t.dataset.tblC);
      if (state.blocks[idx]?.rows?.[r]) state.blocks[idx].rows[r][c] = t.innerHTML;
      scheduleAutoSave();
    }
  });

  blocksEl.addEventListener('change', ev => {
    if (ev.target.matches('[data-nb-todo]')) {
      const idx = Number(ev.target.dataset.nbTodo);
      if (state.blocks[idx]) {
        state.blocks[idx].checked = ev.target.checked;
        ev.target.closest('.nb-todo-row')?.classList.toggle('done', ev.target.checked);
        renderSidebar();
        scheduleAutoSave();
      }
    }
  });

  blocksEl.addEventListener('keydown', ev => {
    const t = ev.target;

    // 0. Enter inside image caption jumps straight to paragraph below to continue typing
    if ((t.matches('[data-nb-caption]') || t.matches('[data-col-caption]')) && ev.key === 'Enter') {
      ev.preventDefault();
      const idx = Number(t.dataset.nbCaption ?? t.dataset.nbIdx);
      if (idx + 1 < state.blocks.length && state.blocks[idx + 1].type === 'p') {
        focusBlockAt(idx + 1, 'start');
      } else {
        insertOrConvertBlock(idx, 'p', false);
      }
      return;
    }

    // 1. Table cell navigation (Tab / Shift+Tab / Enter)
    if (t.matches('[data-tbl-r]')) {
      const idx = Number(t.dataset.nbIdx);
      const r = Number(t.dataset.tblR);
      const c = Number(t.dataset.tblC);
      const b = state.blocks[idx];
      if (!b || !b.rows) return;
      if (ev.key === 'Tab') {
        ev.preventDefault();
        const cols = b.rows[0]?.length || 1;
        let nr = r, nc = c + (ev.shiftKey ? -1 : 1);
        if (nc >= cols) { nc = 0; nr++; }
        if (nc < 0) { nc = cols - 1; nr--; }
        if (nr >= b.rows.length) {
          b.rows.push(Array(cols).fill(''));
          renderBlocks();
        }
        if (nr < 0) {
          focusBlockAt(idx - 1, 'end');
          return;
        }
        const nextCell = blocksEl.querySelector('[data-nb-idx="' + idx + '"][data-tbl-r="' + nr + '"][data-tbl-c="' + nc + '"]');
        if (nextCell) focusEditableEl(nextCell, 'end');
        return;
      }
      if (ev.key === 'Enter' && !ev.shiftKey) {
        ev.preventDefault();
        if (r + 1 < b.rows.length) {
          const downCell = blocksEl.querySelector('[data-nb-idx="' + idx + '"][data-tbl-r="' + (r + 1) + '"][data-tbl-c="' + c + '"]');
          if (downCell) focusEditableEl(downCell, 'end');
        } else {
          // Jump to next block below table (or create new paragraph)
          if (idx + 1 < state.blocks.length) focusBlockAt(idx + 1, 'start');
          else insertOrConvertBlock(idx, 'p', false);
        }
        return;
      }
      return;
    }

    // 2. Two-column block navigation (Tab / Shift+Tab)
    if (t.matches('[data-col-edit]')) {
      const idx = Number(t.dataset.nbIdx);
      const side = t.dataset.colEdit;
      if (ev.key === 'Tab') {
        ev.preventDefault();
        if (!ev.shiftKey) {
          if (side === 'left') {
            const rightEl = blocksEl.querySelector('[data-col-edit="right"][data-nb-idx="' + idx + '"]');
            if (rightEl) { focusEditableEl(rightEl, 'end'); return; }
          }
          if (idx + 1 < state.blocks.length) focusBlockAt(idx + 1, 'start');
          else insertOrConvertBlock(idx, 'p', false);
        } else {
          if (side === 'right') {
            const leftEl = blocksEl.querySelector('[data-col-edit="left"][data-nb-idx="' + idx + '"]');
            if (leftEl) { focusEditableEl(leftEl, 'end'); return; }
          }
          if (idx > 0) focusBlockAt(idx - 1, 'end');
        }
      }
      return;
    }

    if (!t.matches('[data-nb-edit]')) return;
    const idx = Number(t.dataset.nbEdit);
    const b = state.blocks[idx];
    if (!b) return;

    // 3. Slash menu keyboard navigation
    if (!slashMenu.hidden) {
      const items = [...slashMenu.querySelectorAll('[data-slash-type]')];
      if (ev.key === 'Escape') {
        ev.preventDefault();
        closeSlashMenu();
        return;
      }
      if (ev.key === 'ArrowDown' && items.length) {
        ev.preventDefault();
        slashSelIdx = (slashSelIdx + 1) % items.length;
        items.forEach((el, i) => el.classList.toggle('is-sel', i === slashSelIdx));
        items[slashSelIdx]?.scrollIntoView({ block: 'nearest' });
        return;
      }
      if (ev.key === 'ArrowUp' && items.length) {
        ev.preventDefault();
        slashSelIdx = (slashSelIdx - 1 + items.length) % items.length;
        items.forEach((el, i) => el.classList.toggle('is-sel', i === slashSelIdx));
        items[slashSelIdx]?.scrollIntoView({ block: 'nearest' });
        return;
      }
    }

    // 4. Tab / Shift+Tab: indent or nest under the item/heading/toggle above!
    if (ev.key === 'Tab') {
      ev.preventDefault();
      if (!slashMenu.hidden) closeSlashMenu();
      b.html = t.innerHTML;
      const info = getCaretOffsetInfo(t);
      const changed = adjustBlockIndent(ev.shiftKey ? -1 : 1, info.offset);
      if (!changed) {
        if (!ev.shiftKey && idx + 1 < state.blocks.length) focusBlockAt(idx + 1, 'start');
        else if (ev.shiftKey && idx > 0) focusBlockAt(idx - 1, 'end');
      }
      return;
    }

    // 5. Enter: stay inside blue callout box (<br>), Ctrl+Enter exits; split normal blocks like Word/Notion
    if (ev.key === 'Enter' && !ev.shiftKey) {
      ev.preventDefault();
      if (!slashMenu.hidden) {
        const items = [...slashMenu.querySelectorAll('[data-slash-type]')];
        const pick = items[slashSelIdx] || items[0];
        if (pick) {
          insertOrConvertBlock(idx, pick.dataset.slashType, true);
          return;
        }
      }
      const isEmpty = !t.textContent.trim();
      if (b.type === 'callout' && !(ev.ctrlKey || ev.metaKey) && !isEmpty) {
        document.execCommand('insertLineBreak');
        b.html = t.innerHTML;
        scheduleAutoSave();
        return;
      }
      if (isEmpty && (b.type === 'bullet' || b.type === 'numbered' || b.type === 'todo' || b.type === 'quote' || b.type === 'callout')) {
        // Pressing Enter on an empty list/quote item exits format to plain paragraph
        const pBlock = nbDefaultBlock('p');
        pBlock.id = b.id;
        state.blocks[idx] = pBlock;
        renderBlocks(idx, 'start');
        scheduleAutoSave();
        return;
      }
      // Split current block HTML at cursor position
      const { before, after } = splitHtmlAtCaret(t);
      b.html = before;
      pushUndoSnapshot();
      const nextType = (b.type === 'bullet' || b.type === 'numbered' || b.type === 'todo') && !isEmpty ? b.type : 'p';
      const nb = nbDefaultBlock(nextType);
      nb.html = after;
      if (nextType === b.type && b.level) nb.level = b.level;
      state.blocks.splice(idx + 1, 0, nb);
      activeBlockId = nb.id;
      closeSlashMenu();
      renderBlocks(idx + 1, 'start');
      scheduleAutoSave();
      return;
    }

    // 6. Backspace at offset 0: unformat heading/list/quote (keep non-empty callout frame), or merge with previous text block
    if (ev.key === 'Backspace') {
      const info = getCaretOffsetInfo(t);
      const isEmpty = !t.textContent.trim();
      if (info.atStart || isEmpty) {
        if (b.type === 'callout' && !isEmpty) {
          ev.preventDefault();
          return;
        }
        if (b.type !== 'p') {
          ev.preventDefault();
          const pBlock = nbDefaultBlock('p');
          pBlock.id = b.id;
          pBlock.html = t.innerHTML;
          state.blocks[idx] = pBlock;
          renderBlocks(idx, 'start');
          scheduleAutoSave();
          return;
        }
        if (idx > 0) {
          const prev = state.blocks[idx - 1];
          const textTypes = ['p', 'h1', 'h2', 'h3', 'bullet', 'todo', 'quote', 'callout'];
          if (isEmpty) {
            ev.preventDefault();
            state.blocks.splice(idx, 1);
            activeBlockId = prev.id;
            renderBlocks(idx - 1, 'end');
            scheduleAutoSave();
            return;
          }
          if (textTypes.includes(prev.type)) {
            ev.preventDefault();
            const tmp = document.createElement('div');
            tmp.innerHTML = prev.html || '';
            const joinOffset = (tmp.textContent || '').length;
            prev.html = (prev.html || '') + t.innerHTML;
            state.blocks.splice(idx, 1);
            activeBlockId = prev.id;
            renderBlocks(idx - 1, joinOffset);
            scheduleAutoSave();
            return;
          }
        }
      }
    }

    // 7. Shift+ArrowUp / Shift+ArrowDown across blocks -> multi-block selection; plain ArrowUp/Down -> move focus
    if ((ev.key === 'ArrowUp' || ev.key === 'ArrowDown') && ev.shiftKey && slashMenu.hidden) {
      const info = getCaretOffsetInfo(t);
      if (ev.key === 'ArrowDown' && info.atEnd && idx + 1 < state.blocks.length) {
        ev.preventDefault();
        window.getSelection()?.removeAllRanges();
        setMultiSel(idx, idx + 1);
        return;
      }
      if (ev.key === 'ArrowUp' && info.atStart && idx > 0) {
        ev.preventDefault();
        window.getSelection()?.removeAllRanges();
        setMultiSel(idx, idx - 1);
        return;
      }
    }
    if (ev.key === 'ArrowUp' && slashMenu.hidden) {
      const info = getCaretOffsetInfo(t);
      if (info.atStart && idx > 0) {
        ev.preventDefault();
        focusBlockAt(idx - 1, 'end');
      }
    } else if (ev.key === 'ArrowDown' && slashMenu.hidden) {
      const info = getCaretOffsetInfo(t);
      if (info.atEnd && idx + 1 < state.blocks.length) {
        ev.preventDefault();
        focusBlockAt(idx + 1, 'start');
      }
    }
  });

  // Block actions (move, dup, del, image size/align, cols, table)
  blocksEl.addEventListener('click', ev => {
    const el = ev.target.closest('[data-nb-act]');
    if (!el) return;
    const idx = Number(el.dataset.nbIdx);
    const act = el.dataset.nbAct;
    const b = state.blocks[idx];
    if (!b) return;

    if (act === 'toggleOpen') {
      b.open = b.open === false ? true : false;
      renderBlocks();
      scheduleAutoSave();
      return;
    }
    if (act === 'openSlash') {
      openSlashMenu(idx, el, '');
    } else if (act === 'moveUp' && idx > 0) {
      [state.blocks[idx - 1], state.blocks[idx]] = [state.blocks[idx], state.blocks[idx - 1]];
      if (selectedImgIdx === idx) selectedImgIdx = idx - 1;
      else if (selectedImgIdx === idx - 1) selectedImgIdx = idx;
      renderBlocks();
      scheduleAutoSave();
    } else if (act === 'moveDown' && idx < state.blocks.length - 1) {
      [state.blocks[idx + 1], state.blocks[idx]] = [state.blocks[idx], state.blocks[idx + 1]];
      if (selectedImgIdx === idx) selectedImgIdx = idx + 1;
      else if (selectedImgIdx === idx + 1) selectedImgIdx = idx;
      renderBlocks();
      scheduleAutoSave();
    } else if (act === 'dup') {
      pushUndoSnapshot();
      const copy = JSON.parse(JSON.stringify(b));
      copy.id = nbUid();
      state.blocks.splice(idx + 1, 0, copy);
      activeBlockId = copy.id;
      selectedImgIdx = copy.type === 'image' ? idx + 1 : -1;
      renderBlocks();
      scheduleAutoSave();
    } else if (act === 'del') {
      pushUndoSnapshot();
      selectedImgIdx = -1;
      if (state.blocks.length <= 1) state.blocks[0] = nbDefaultBlock('p');
      else state.blocks.splice(idx, 1);
      activeBlockId = state.blocks[Math.max(0, idx - 1)].id;
      renderBlocks();
      scheduleAutoSave();
    } else if (act === 'cycleCallout') {
      const presets = [['💡', 'blue'], ['⚠️', 'amber'], ['🩺', 'green'], ['📌', 'rose']];
      const curI = presets.findIndex(([ic]) => ic === b.icon);
      const [ni, nt] = presets[(curI + 1) % presets.length];
      b.icon = ni; b.tone = nt;
      renderBlocks();
      scheduleAutoSave();
    } else if (act === 'selectImg') {
      selectedImgIdx = idx;
      activeBlockId = b.id;
      blocksEl.querySelectorAll('.nb-block.is-active').forEach(x => x.classList.remove('is-active'));
      blocksEl.querySelector('[data-nb-idx="' + idx + '"]')?.classList.add('is-active');
      blocksEl.querySelectorAll('.is-img-sel, .is-selected').forEach(x => x.classList.remove('is-img-sel', 'is-selected'));
      el.closest('.nb-img-block')?.classList.add('is-img-sel');
      el.closest('.nb-img-frame')?.classList.add('is-selected');
      document.activeElement?.blur?.();
    } else if (act === 'imgW') {
      pushUndoSnapshot();
      b.width = Number(el.dataset.nbVal) || 80;
      selectedImgIdx = idx;
      renderBlocks();
      scheduleAutoSave();
    } else if (act === 'imgAlign') {
      pushUndoSnapshot();
      b.align = el.dataset.nbVal || 'center';
      selectedImgIdx = idx;
      renderBlocks();
      scheduleAutoSave();
    } else if (act === 'splitImg2Cols') {
      pushUndoSnapshot();
      const nextB = state.blocks[idx + 1];
      let rightSide = { kind: 'image', html: '', src: '', caption: '', align: 'center' };
      let needPickRight = true;
      if (nextB && nextB.type === 'image' && nextB.src) {
        rightSide.src = nextB.src;
        rightSide.caption = nextB.caption || '';
        rightSide.align = nextB.align || 'center';
        state.blocks.splice(idx + 1, 1);
        needPickRight = false;
      }
      const colsBlk = nbDefaultBlock('cols', {
        id: b.id,
        valign: 'center',
        ratio: '50-50',
        left: { kind: 'image', html: '', src: b.src || '', caption: b.caption || '', align: b.align || 'center' },
        right: rightSide
      });
      state.blocks[idx] = colsBlk;
      activeBlockId = colsBlk.id;
      activeColSide = 'right';
      renderBlocks();
      scheduleAutoSave();
      if (needPickRight) {
        pendingImgTarget = { idx, side: 'right' };
        toast('Chọn hoặc dán (Ctrl+V) ảnh thứ 2 vào cột bên phải.');
      } else {
        toast('Đã ghép 2 hình ảnh nằm kế bên nhau!');
      }
    } else if (act === 'typeBelowImg') {
      if (idx + 1 < state.blocks.length && state.blocks[idx + 1].type === 'p') {
        focusBlockAt(idx + 1, 'start');
      } else {
        insertOrConvertBlock(idx, 'p', false);
      }
    } else if (act === 'pickImg') {
      pendingImgTarget = { idx, side: null };
      imgPicker.click();
    } else if (act === 'pickColImg') {
      pendingImgTarget = { idx, side: el.dataset.colSide };
      imgPicker.click();
    } else if (act === 'toggleColKind') {
      const side = el.dataset.colSide;
      if (b[side]) b[side].kind = b[side].kind === 'image' ? 'text' : 'image';
      renderBlocks();
      scheduleAutoSave();
    } else if (act === 'colValign') {
      b.valign = el.dataset.nbVal || 'center';
      renderBlocks();
      scheduleAutoSave();
    } else if (act === 'colRatio') {
      b.ratio = el.dataset.nbVal || '50-50';
      renderBlocks();
      scheduleAutoSave();
    } else if (act === 'swapCols') {
      [b.left, b.right] = [b.right, b.left];
      renderBlocks();
      scheduleAutoSave();
    } else if (act === 'tblAddRow') {
      pushUndoSnapshot();
      const cols = b.rows[0]?.length || 2;
      b.rows.push(Array(cols).fill(''));
      renderBlocks();
      scheduleAutoSave();
    } else if (act === 'tblAddCol') {
      pushUndoSnapshot();
      b.rows.forEach((r, ri) => r.push(ri === 0 && b.hasHeader !== false ? 'Cột mới' : ''));
      if (Array.isArray(b.colWidths)) delete b.colWidths;
      renderBlocks();
      scheduleAutoSave();
    } else if (act === 'tblDelRow' && b.rows.length > 1) {
      pushUndoSnapshot();
      b.rows.pop();
      renderBlocks();
      scheduleAutoSave();
    } else if (act === 'tblDelCol' && (b.rows[0]?.length || 0) > 1) {
      pushUndoSnapshot();
      b.rows.forEach(r => r.pop());
      if (Array.isArray(b.colWidths)) delete b.colWidths;
      renderBlocks();
      scheduleAutoSave();
    } else if (act === 'tblInsRowAbove' || act === 'tblInsRowBelow') {
      pushUndoSnapshot();
      const cols = b.rows[0]?.length || 2;
      const curR = activeTblCell.idx === idx ? Math.max(0, Math.min(b.rows.length - 1, activeTblCell.r)) : (act === 'tblInsRowAbove' ? 0 : b.rows.length - 1);
      const insertAt = act === 'tblInsRowAbove' ? curR : curR + 1;
      b.rows.splice(insertAt, 0, Array(cols).fill(''));
      if (b.cellBg) b.cellBg = reindexCellBg(b.cellBg, 'row', insertAt, 1);
      renderBlocks();
      const nc = blocksEl.querySelector('[data-nb-idx="' + idx + '"][data-tbl-r="' + insertAt + '"][data-tbl-c="0"]');
      if (nc) focusEditableEl(nc, 'start');
      scheduleAutoSave();
    } else if (act === 'tblDelCurRow' && b.rows.length > 1) {
      pushUndoSnapshot();
      const curR = activeTblCell.idx === idx ? Math.max(0, Math.min(b.rows.length - 1, activeTblCell.r)) : b.rows.length - 1;
      b.rows.splice(curR, 1);
      if (b.cellBg) b.cellBg = reindexCellBg(b.cellBg, 'row', curR, -1);
      renderBlocks();
      const nr = Math.min(curR, b.rows.length - 1);
      const nc = blocksEl.querySelector('[data-nb-idx="' + idx + '"][data-tbl-r="' + nr + '"][data-tbl-c="0"]');
      if (nc) focusEditableEl(nc, 'start');
      scheduleAutoSave();
    } else if (act === 'tblInsColLeft' || act === 'tblInsColRight') {
      pushUndoSnapshot();
      const cols = b.rows[0]?.length || 1;
      const curC = activeTblCell.idx === idx ? Math.max(0, Math.min(cols - 1, activeTblCell.c)) : (act === 'tblInsColLeft' ? 0 : cols - 1);
      const insertAt = act === 'tblInsColLeft' ? curC : curC + 1;
      b.rows.forEach((r, ri) => r.splice(insertAt, 0, ri === 0 && b.hasHeader !== false ? 'Cột mới' : ''));
      if (Array.isArray(b.colWidths)) delete b.colWidths;
      if (b.cellBg) b.cellBg = reindexCellBg(b.cellBg, 'col', insertAt, 1);
      renderBlocks();
      const nc = blocksEl.querySelector('[data-nb-idx="' + idx + '"][data-tbl-r="0"][data-tbl-c="' + insertAt + '"]');
      if (nc) focusEditableEl(nc, 'start');
      scheduleAutoSave();
    } else if (act === 'tblDelCurCol' && (b.rows[0]?.length || 0) > 1) {
      pushUndoSnapshot();
      const cols = b.rows[0]?.length || 1;
      const curC = activeTblCell.idx === idx ? Math.max(0, Math.min(cols - 1, activeTblCell.c)) : cols - 1;
      b.rows.forEach(r => r.splice(curC, 1));
      if (Array.isArray(b.colWidths)) delete b.colWidths;
      if (b.cellBg) b.cellBg = reindexCellBg(b.cellBg, 'col', curC, -1);
      renderBlocks();
      scheduleAutoSave();
    } else if (act === 'tblToggleHdr') {
      pushUndoSnapshot();
      b.hasHeader = b.hasHeader === false ? true : false;
      renderBlocks();
      scheduleAutoSave();
    } else if (act === 'tblShadeCell') {
      pushUndoSnapshot();
      const curR = activeTblCell.idx === idx ? activeTblCell.r : 0;
      const curC = activeTblCell.idx === idx ? activeTblCell.c : 0;
      const val = el.dataset.nbVal || '';
      if (!b.cellBg) b.cellBg = {};
      if (!val) delete b.cellBg[curR + ',' + curC];
      else b.cellBg[curR + ',' + curC] = val;
      renderBlocks();
      const nc = blocksEl.querySelector('[data-nb-idx="' + idx + '"][data-tbl-r="' + curR + '"][data-tbl-c="' + curC + '"]');
      if (nc) focusEditableEl(nc, 'end');
      scheduleAutoSave();
    }
  });

  // Drag & Drop Block Reordering (triggered cleanly from ⋮⋮ handle so text selection & iPhone touch never break)
  blocksEl.addEventListener('dragstart', ev => {
    if (!ev.target.closest('.nb-drag')) return;
    const blk = ev.target.closest('.nb-block');
    if (!blk) return;
    dragIdx = Number(blk.dataset.nbIdx);
    blk.classList.add('dragging');
    ev.dataTransfer.effectAllowed = 'move';
    ev.dataTransfer.setData('text/plain', String(dragIdx));
  });

  blocksEl.addEventListener('dragend', () => {
    dragIdx = -1;
    blocksEl.querySelectorAll('.dragging, .drag-over').forEach(x => x.classList.remove('dragging', 'drag-over'));
  });

  blocksEl.addEventListener('dragover', ev => {
    if (dragIdx < 0) return;
    ev.preventDefault();
    const blk = ev.target.closest('.nb-block');
    blocksEl.querySelectorAll('.drag-over').forEach(x => x.classList.remove('drag-over'));
    if (blk && Number(blk.dataset.nbIdx) !== dragIdx) blk.classList.add('drag-over');
  });

  blocksEl.addEventListener('drop', ev => {
    if (dragIdx < 0) return;
    ev.preventDefault();
    const blk = ev.target.closest('.nb-block');
    if (!blk) return;
    const toIdx = Number(blk.dataset.nbIdx);
    if (toIdx !== dragIdx && toIdx >= 0 && dragIdx >= 0) {
      const [moved] = state.blocks.splice(dragIdx, 1);
      state.blocks.splice(toIdx, 0, moved);
      activeBlockId = moved.id;
      renderBlocks();
      scheduleAutoSave();
    }
    dragIdx = -1;
  });

  // Image File Picker, Drag-and-Drop Image Files onto Canvas, and Ctrl+V Paste Image
  async function handleImageFiles(files) {
    const imgs = [...files].filter(f => f.type?.startsWith('image/'));
    if (!imgs.length) return;
    pushUndoSnapshot();
    setSyncPill('○ Đang tải hình ảnh lên…', false);
    let lastInsertedIdx = Math.max(0, state.blocks.findIndex(x => x.id === activeBlockId));

    // If user pastes/picks 2 images at once (and not targeting a single column), put them side-by-side automatically!
    if (imgs.length === 2 && (!pendingImgTarget || !pendingImgTarget.side)) {
      const [src1, src2] = await Promise.all([uploadNoteImageFile(imgs[0]), uploadNoteImageFile(imgs[1])]);
      const colsBlk = nbDefaultBlock('cols', {
        valign: 'center',
        ratio: '50-50',
        left: { kind: 'image', html: '', src: src1, caption: '', align: 'center' },
        right: { kind: 'image', html: '', src: src2, caption: '', align: 'center' }
      });
      if (pendingImgTarget && state.blocks[pendingImgTarget.idx]?.type === 'image' && !state.blocks[pendingImgTarget.idx].src) {
        colsBlk.id = state.blocks[pendingImgTarget.idx].id;
        state.blocks[pendingImgTarget.idx] = colsBlk;
        lastInsertedIdx = pendingImgTarget.idx;
      } else {
        state.blocks.splice(lastInsertedIdx + 1, 0, colsBlk);
        lastInsertedIdx = lastInsertedIdx + 1;
      }
      pendingImgTarget = null;
    } else {
      for (let i = 0; i < imgs.length; i++) {
        const src = await uploadNoteImageFile(imgs[i]);
        if (i === 0 && pendingImgTarget) {
          const b = state.blocks[pendingImgTarget.idx];
          if (b && pendingImgTarget.side && b[pendingImgTarget.side]) {
            b[pendingImgTarget.side].kind = 'image';
            b[pendingImgTarget.side].src = src;
          } else if (b && b.type === 'image') {
            b.src = src;
          }
          lastInsertedIdx = pendingImgTarget.idx;
          pendingImgTarget = null;
        } else {
          const curIdx = Math.max(0, state.blocks.findIndex(x => x.id === activeBlockId));
          const nb = nbDefaultBlock('image', { src });
          state.blocks.splice(curIdx + 1, 0, nb);
          activeBlockId = nb.id;
          lastInsertedIdx = curIdx + 1;
        }
      }
    }

    // Ensure there is a paragraph right below the image so the user can keep typing immediately!
    let focusNextIdx = -1;
    const afterBlk = state.blocks[lastInsertedIdx + 1];
    if (!afterBlk || afterBlk.type !== 'p') {
      const pAfter = nbDefaultBlock('p');
      state.blocks.splice(lastInsertedIdx + 1, 0, pAfter);
      focusNextIdx = lastInsertedIdx + 1;
    } else if (!String(afterBlk.html || '').replace(/<[^>]+>/g, '').trim()) {
      focusNextIdx = lastInsertedIdx + 1;
    }
    if (focusNextIdx >= 0) activeBlockId = state.blocks[focusNextIdx].id;

    renderBlocks(focusNextIdx, 'start');
    await saveAndSync(true);
    toast(imgs.length === 2 ? 'Đã đặt 2 hình ảnh cạnh nhau — gõ tiếp bên dưới ngay!' : 'Đã chèn hình ảnh — có thể gõ tiếp bên dưới ngay!');
  }

  imgPicker.onchange = async e => {
    if (e.target.files?.length) await handleImageFiles(e.target.files);
    e.target.value = '';
  };

  canvasWrap.addEventListener('dragover', ev => {
    if (dragIdx >= 0) return;
    if ([...(ev.dataTransfer?.types || [])].includes('Files')) {
      ev.preventDefault();
      dropOverlay.classList.add('show');
    }
  });
  canvasWrap.addEventListener('dragleave', ev => {
    if (!canvasWrap.contains(ev.relatedTarget)) dropOverlay.classList.remove('show');
  });
  canvasWrap.addEventListener('drop', async ev => {
    dropOverlay.classList.remove('show');
    if (dragIdx >= 0) return;
    if (ev.dataTransfer?.files?.length) {
      ev.preventDefault();
      await handleImageFiles(ev.dataTransfer.files);
    }
  });

  canvasWrap.addEventListener('paste', async ev => {
    const items = [...(ev.clipboardData?.items || [])];
    const imgFiles = items.filter(i => i.kind === 'file' && i.type.startsWith('image/')).map(i => i.getAsFile()).filter(Boolean);
    if (imgFiles.length) {
      ev.preventDefault();
      const curIdx = state.blocks.findIndex(x => x.id === activeBlockId);
      if (curIdx >= 0 && state.blocks[curIdx].type === 'cols' && activeColSide) {
        pendingImgTarget = { idx: curIdx, side: activeColSide };
      } else if (curIdx >= 0 && state.blocks[curIdx].type === 'image' && !state.blocks[curIdx].src) {
        pendingImgTarget = { idx: curIdx, side: null };
      }
      await handleImageFiles(imgFiles);
      return;
    }
    const ed = ev.target.closest('[data-nb-edit]');
    if (ed) {
      const plain = ev.clipboardData?.getData('text/plain') || '';
      if (plain.includes('\n')) {
        const lines = plain.replace(/\r\n/g, '\n').split('\n').map(s => s.trimEnd()).filter((s, i, arr) => s || (i > 0 && arr[i - 1]));
        if (lines.length > 1) {
          ev.preventDefault();
          const idx = Number(ed.dataset.nbEdit);
          const cur = state.blocks[idx];
          if (!cur) return;
          pushUndoSnapshot();
          const { before, after } = splitHtmlAtCaret(ed);
          cur.html = before + esc(lines[0]);
          const added = lines.slice(1).map((ln, li) => {
            const isLast = li === lines.length - 2;
            const txt = esc(ln) + (isLast ? after : '');
            if (/^[-*•]\s+/.test(ln)) return nbDefaultBlock('bullet', { html: esc(ln.replace(/^[-*•]\s+/, '')) + (isLast ? after : '') });
            if (/^\d+\.\s+/.test(ln)) return nbDefaultBlock('numbered', { html: esc(ln.replace(/^\d+\.\s+/, '')) + (isLast ? after : '') });
            return nbDefaultBlock('p', { html: txt });
          });
          state.blocks.splice(idx + 1, 0, ...added);
          const lastIdx = idx + added.length;
          activeBlockId = state.blocks[lastIdx].id;
          renderBlocks(lastIdx, 'end');
          scheduleAutoSave();
        }
      }
    }
  });

  // Image corner/edge drag resize (Word feel) & Table column border drag resize
  blocksEl.addEventListener('pointerdown', ev => {
    const imgHandle = ev.target.closest('[data-img-resize]');
    if (imgHandle) {
      ev.preventDefault();
      ev.stopPropagation();
      const idx = Number(imgHandle.dataset.nbIdx);
      const dir = imgHandle.dataset.imgResize;
      const b = state.blocks[idx];
      const frame = imgHandle.closest('.nb-img-frame');
      const stage = imgHandle.closest('.nb-img-stage');
      if (!b || !frame || !stage) return;
      selectedImgIdx = idx;
      activeBlockId = b.id;
      frame.classList.add('is-selected', 'is-resizing');
      frame.closest('.nb-img-block')?.classList.add('is-img-sel');
      const badge = frame.querySelector('[data-img-badge]');
      const startX = ev.clientX;
      const stageW = Math.max(120, stage.getBoundingClientRect().width);
      const startW = frame.getBoundingClientRect().width;
      const isLeftSide = dir === 'w' || dir === 'nw' || dir === 'sw';
      const centerMult = (b.align || 'center') === 'center' ? 2 : 1;
      let latestPct = Math.round((startW / stageW) * 100);
      pushUndoSnapshot();
      const onMove = mv => {
        const dx = mv.clientX - startX;
        const delta = (isLeftSide ? -dx : dx) * centerMult;
        latestPct = Math.max(15, Math.min(100, Math.round(((startW + delta) / stageW) * 100)));
        frame.style.width = latestPct + '%';
        if (badge) badge.textContent = latestPct + '%';
      };
      const onUp = () => {
        frame.classList.remove('is-resizing');
        b.width = latestPct;
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        frame.querySelectorAll('.nb-img-ctx-bar [data-nb-act="imgW"]').forEach(btn => {
          btn.classList.toggle('on', Number(btn.dataset.nbVal) === latestPct);
        });
        scheduleAutoSave();
      };
      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
      return;
    }

    const colHandle = ev.target.closest('[data-tbl-col-resize]');
    if (colHandle) {
      ev.preventDefault();
      ev.stopPropagation();
      const idx = Number(colHandle.dataset.nbIdx);
      const colIdx = Number(colHandle.dataset.tblColResize);
      const b = state.blocks[idx];
      const tbl = colHandle.closest('table');
      if (!b || !tbl) return;
      const firstRow = tbl.querySelector('tr');
      const ths = firstRow ? [...firstRow.children] : [];
      if (colIdx >= ths.length - 1) return;
      const tblRect = tbl.getBoundingClientRect();
      const totalW = Math.max(120, tblRect.width);
      const startWidths = ths.map(th => (th.getBoundingClientRect().width / totalW) * 100);
      const startX = ev.clientX;
      colHandle.classList.add('is-dragging');
      tbl.style.tableLayout = 'fixed';
      tbl.style.width = '100%';
      let colgroup = tbl.querySelector('colgroup');
      if (!colgroup) {
        colgroup = document.createElement('colgroup');
        startWidths.forEach(w => {
          const col = document.createElement('col');
          col.style.width = w.toFixed(1) + '%';
          colgroup.appendChild(col);
        });
        tbl.insertBefore(colgroup, tbl.firstChild);
      }
      const colsEls = [...colgroup.children];
      let nextWidths = [...startWidths];
      pushUndoSnapshot();
      const onMove = mv => {
        const dxPct = ((mv.clientX - startX) / totalW) * 100;
        const pairTotal = startWidths[colIdx] + startWidths[colIdx + 1];
        const minPct = 10;
        const wA = Math.max(minPct, Math.min(pairTotal - minPct, startWidths[colIdx] + dxPct));
        const wB = pairTotal - wA;
        nextWidths[colIdx] = wA;
        nextWidths[colIdx + 1] = wB;
        if (colsEls[colIdx]) colsEls[colIdx].style.width = wA.toFixed(1) + '%';
        if (colsEls[colIdx + 1]) colsEls[colIdx + 1].style.width = wB.toFixed(1) + '%';
      };
      const onUp = () => {
        colHandle.classList.remove('is-dragging');
        b.colWidths = nextWidths.map(w => Number(w.toFixed(1)));
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        scheduleAutoSave();
      };
      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
    }
  });

  blocksEl.addEventListener('dblclick', ev => {
    const colHandle = ev.target.closest('[data-tbl-col-resize]');
    if (!colHandle) return;
    ev.preventDefault();
    const idx = Number(colHandle.dataset.nbIdx);
    const b = state.blocks[idx];
    if (!b) return;
    pushUndoSnapshot();
    delete b.colWidths;
    renderBlocks();
    scheduleAutoSave();
    toast('Đã chia đều lại độ rộng các cột.');
  });

  // Close slash menu & color popover on outside click
  dlg.addEventListener('click', ev => {
    if (!slashMenu.hidden && !ev.target.closest('#nbSlashMenu, [data-nb-act="openSlash"], #nbOpenSlashBottom')) {
      closeSlashMenu();
    }
    if (colorPopEl && !colorPopEl.hidden && !ev.target.closest('#wcColorPop, [data-color-pop]')) {
      closeColorPop();
    }
    if (selectedImgIdx >= 0 && !ev.target.closest('[data-img-block], .nb-toolbar, #wcColorPop')) {
      selectedImgIdx = -1;
      blocksEl.querySelectorAll('.is-img-sel, .is-selected').forEach(x => x.classList.remove('is-img-sel', 'is-selected'));
    }
  });

  renderAttachStrip();
  renderBlocks();
}
