// markitdown-docx.js — Unified browser-native MarkItDown converter for Word (.docx)
// Converts .docx -> format-preserving Markdown (.md) + Notion/AppFlowy blocks (v2.2.40)
'use strict';

(function (global) {
  const W_NS = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
  const R_NS = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';

  const HIGHLIGHT_HEX = {
    yellow: '#fef08a',
    green: '#bbf7d0',
    cyan: '#a5f3fc',
    magenta: '#f5d0fe',
    blue: '#bfdbfe',
    red: '#fecaca',
    darkBlue: '#93c5fd',
    darkCyan: '#67e8f9',
    darkGreen: '#86efac',
    darkMagenta: '#e879f9',
    darkRed: '#fca5a5',
    darkYellow: '#fde047',
    lightGray: '#e5e7eb',
    darkGray: '#cbd5e1'
  };

  function escHtml(s) {
    return String(s || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function directChildren(el, localName) {
    if (!el || !el.childNodes) return [];
    const out = [];
    for (const n of el.childNodes) {
      if (n.nodeType === 1 && n.localName === localName) out.push(n);
    }
    return out;
  }

  function firstChild(el, localName) {
    if (!el || !el.childNodes) return null;
    for (const n of el.childNodes) {
      if (n.nodeType === 1 && n.localName === localName) return n;
    }
    return null;
  }

  function attr(el, name) {
    if (!el) return '';
    return el.getAttribute('w:' + name) || el.getAttributeNS(W_NS, name) || el.getAttribute(name) || '';
  }

  function hasOn(rPr, tag) {
    if (!rPr) return false;
    const el = firstChild(rPr, tag) || rPr.getElementsByTagNameNS('*', tag)[0];
    if (!el) return false;
    const v = attr(el, 'val').toLowerCase();
    return v !== '0' && v !== 'false' && v !== 'none';
  }

  async function ensureJsZip() {
    if (global.JSZip) return global.JSZip;
    if (typeof loadScriptOnce === 'function') {
      await loadScriptOnce('https://cdn.jsdelivr.net/npm/jszip@3.10.1/dist/jszip.min.js', () => typeof global.JSZip !== 'undefined');
      return global.JSZip;
    }
    await new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = 'https://cdn.jsdelivr.net/npm/jszip@3.10.1/dist/jszip.min.js';
      s.onload = resolve;
      s.onerror = () => reject(new Error('Không tải được thư viện JSZip để đọc file Word (.docx).'));
      document.head.appendChild(s);
    });
    return global.JSZip;
  }

  function parseNumberingMap(xmlText, parser) {
    // Returns Map<numId, Map<ilvl, 'ol'|'ul'>>
    const result = new Map();
    if (!xmlText) return result;
    const doc = parser.parseFromString(xmlText, 'application/xml');
    const abstractMap = new Map();
    for (const abs of doc.getElementsByTagNameNS('*', 'abstractNum')) {
      const absId = attr(abs, 'abstractNumId');
      if (!absId) continue;
      const lvlMap = new Map();
      for (const lvl of directChildren(abs, 'lvl')) {
        const ilvl = Number(attr(lvl, 'ilvl') || 0);
        const fmtEl = firstChild(lvl, 'numFmt');
        const fmt = (attr(fmtEl, 'val') || 'bullet').toLowerCase();
        lvlMap.set(ilvl, fmt === 'bullet' || fmt === 'none' ? 'ul' : 'ol');
      }
      abstractMap.set(absId, lvlMap);
    }
    for (const num of doc.getElementsByTagNameNS('*', 'num')) {
      const numId = attr(num, 'numId');
      const absRef = firstChild(num, 'abstractNumId');
      const absId = attr(absRef, 'val');
      if (numId && absId && abstractMap.has(absId)) {
        result.set(numId, abstractMap.get(absId));
      }
    }
    return result;
  }

  function extractRuns(pNode) {
    const rawRuns = [];
    // Support direct w:r and w:hyperlink > w:r (avoid duplicating nested textboxes)
    const walk = node => {
      for (const ch of node.childNodes) {
        if (ch.nodeType !== 1) continue;
        if (ch.localName === 'r') {
          let txt = '';
          for (const rc of ch.childNodes) {
            if (rc.nodeType !== 1) continue;
            if (rc.localName === 't') txt += rc.textContent || '';
            else if (rc.localName === 'tab') txt += ' ';
            else if (rc.localName === 'br' || rc.localName === 'cr') txt += '\n';
          }
          if (!txt) continue;
          const rPr = firstChild(ch, 'rPr');
          const b = hasOn(rPr, 'b') || hasOn(rPr, 'bCs');
          const i = hasOn(rPr, 'i') || hasOn(rPr, 'iCs');
          const u = hasOn(rPr, 'u');
          const s = hasOn(rPr, 'strike') || hasOn(rPr, 'dstrike');
          let hl = '';
          if (rPr) {
            const hlEl = firstChild(rPr, 'highlight');
            const hlVal = attr(hlEl, 'val');
            if (hlVal && hlVal.toLowerCase() !== 'none') hl = HIGHLIGHT_HEX[hlVal] || '#fef08a';
          }
          let color = '';
          if (rPr) {
            const cEl = firstChild(rPr, 'color');
            const cVal = attr(cEl, 'val').replace(/^#/, '');
            if (/^[0-9a-f]{6}$/i.test(cVal) && !/^(000000|auto|111111|222222)$/i.test(cVal)) {
              color = '#' + cVal.toLowerCase();
            }
          }
          let vert = '';
          if (rPr) {
            const vEl = firstChild(rPr, 'vertAlign');
            const vVal = attr(vEl, 'val').toLowerCase();
            if (vVal === 'superscript' || vVal === 'subscript') vert = vVal;
          }
          rawRuns.push({ txt, b, i, u, s, hl, color, vert });
        } else if (ch.localName === 'hyperlink' || ch.localName === 'ins' || ch.localName === 'smartTag') {
          walk(ch);
        }
      }
    };
    walk(pNode);

    // Merge adjacent runs with identical formatting
    const merged = [];
    for (const r of rawRuns) {
      const prev = merged[merged.length - 1];
      if (
        prev &&
        prev.b === r.b && prev.i === r.i && prev.u === r.u && prev.s === r.s &&
        prev.hl === r.hl && prev.color === r.color && prev.vert === r.vert
      ) {
        prev.txt += r.txt;
      } else {
        merged.push({ ...r });
      }
    }
    return merged;
  }

  function runsToHtml(runs) {
    let html = '';
    for (const r of runs) {
      let piece = escHtml(r.txt).replace(/\n/g, '<br>');
      if (!piece) continue;
      if (!r.txt.trim()) {
        html += piece;
        continue;
      }
      if (r.vert === 'superscript') piece = '<sup>' + piece + '</sup>';
      else if (r.vert === 'subscript') piece = '<sub>' + piece + '</sub>';
      if (r.b) piece = '<b>' + piece + '</b>';
      if (r.i) piece = '<i>' + piece + '</i>';
      if (r.u) piece = '<u>' + piece + '</u>';
      if (r.s) piece = '<s>' + piece + '</s>';
      if (r.color) piece = '<span style="color:' + r.color + '">' + piece + '</span>';
      if (r.hl) piece = '<mark style="background:' + r.hl + '">' + piece + '</mark>';
      html += piece;
    }
    return html.trim();
  }

  function runsToMarkdown(runs, plainMode = false) {
    let md = '';
    for (const r of runs) {
      const lead = (r.txt.match(/^\s*/) || [''])[0];
      const trail = (r.txt.match(/\s*$/) || [''])[0];
      const core = r.txt.trim();
      if (!core) {
        md += r.txt;
        continue;
      }
      let piece = core;
      if (!plainMode) {
        if (r.vert === 'superscript') piece = '<sup>' + piece + '</sup>';
        else if (r.vert === 'subscript') piece = '<sub>' + piece + '</sub>';
        if (r.b && r.i) piece = '***' + piece + '***';
        else if (r.b) piece = '**' + piece + '**';
        else if (r.i) piece = '*' + piece + '*';
        if (r.s) piece = '~~' + piece + '~~';
        if (r.u) piece = '<u>' + piece + '</u>';
        if (r.color) piece = '<span style="color:' + r.color + '">' + piece + '</span>';
        if (r.hl) piece = '<mark style="background:' + r.hl + '">' + piece + '</mark>';
      }
      md += lead + piece + trail;
    }
    return md.trim();
  }

  function extractParaEmbedIds(pNode) {
    const ids = [];
    for (const blip of pNode.getElementsByTagNameNS('*', 'blip')) {
      const rId = blip.getAttribute('r:embed') || blip.getAttributeNS(R_NS, 'embed');
      if (rId && !ids.includes(rId)) ids.push(rId);
    }
    for (const im of pNode.getElementsByTagNameNS('*', 'imagedata')) {
      const rId = im.getAttribute('r:id') || im.getAttributeNS(R_NS, 'id');
      if (rId && !ids.includes(rId)) ids.push(rId);
    }
    return ids;
  }

  function detectParaMeta(pNode, plainText, html, numMap) {
    const pPr = firstChild(pNode, 'pPr');
    let styleVal = '';
    let align = 'left';
    let listKind = '';
    let listLevel = 0;

    if (pPr) {
      const pStyle = firstChild(pPr, 'pStyle');
      styleVal = attr(pStyle, 'val').toLowerCase();
      const jc = firstChild(pPr, 'jc');
      const jv = attr(jc, 'val').toLowerCase();
      if (jv === 'center') align = 'center';
      else if (jv === 'right') align = 'right';
      else if (jv === 'both' || jv === 'distribute') align = 'justify';

      const numPr = firstChild(pPr, 'numPr');
      if (numPr) {
        const ilvlEl = firstChild(numPr, 'ilvl');
        const numIdEl = firstChild(numPr, 'numId');
        listLevel = Math.max(0, Number(attr(ilvlEl, 'val') || 0));
        const numId = attr(numIdEl, 'val');
        const lvlMap = numId && numMap.get(numId);
        listKind = (lvlMap && lvlMap.get(listLevel)) || 'ul';
      }
    }

    if (/^(title|heading1|heading 1|toc1)$/.test(styleVal)) return { type: 'h1', align, listLevel };
    if (/^(subtitle|heading2|heading 2|toc2)$/.test(styleVal)) return { type: 'h2', align, listLevel };
    if (/^(heading3|heading 3|toc3)$/.test(styleVal)) return { type: 'h3', align, listLevel };
    if (/^(heading[4-6]|heading [4-6])$/.test(styleVal)) return { type: 'h3', align, listLevel };

    const t = plainText.trim();
    if (/^(☐|☑|\[ \]|\[x\]|\[X\])/.test(t)) {
      return { type: 'todo', align, listLevel, checked: /^(☑|\[x\]|\[X\])/.test(t) };
    }
    if (/^(Lưu ý|Chú ý|Ghi nhớ|Bẫy đề|Bẫy thi|Quan trọng|Tiêu chuẩn vàng)\s*[:\-–]/i.test(t)) {
      return { type: 'callout', align, listLevel };
    }
    if (listKind === 'ol') return { type: 'numbered', align, listLevel };
    if (listKind === 'ul' || /^[•\-–+▪▫●○]\s+/.test(t)) return { type: 'bullet', align, listLevel };

    // Heuristic heading detection for Word docs without Heading styles
    const isAllBold = /^<b>.*<\/b>$/.test(html.trim()) && t.length <= 120;
    if (t.length <= 105 && /^(PHẦN\s+[IVX0-9]+|CHƯƠNG\s+[IVX0-9]+|[IVX]+\.\s+\S)/i.test(t)) return { type: 'h1', align, listLevel };
    if (t.length <= 100 && /^\d+\.\d+\.\d+\.?\s+\S/.test(t)) return { type: 'h3', align, listLevel };
    if (t.length <= 100 && /^\d+\.\d+\.?\s+\S/.test(t)) return { type: 'h2', align, listLevel };
    if (t.length <= 95 && /^\d+\.\s+[A-ZÀ-Ỹ]/.test(t) && (isAllBold || !t.endsWith('.'))) return { type: 'h1', align, listLevel };
    if (isAllBold && t.length >= 4 && t.length <= 90 && !t.endsWith('.')) return { type: 'h2', align, listLevel };

    return { type: 'p', align, listLevel };
  }

  function makeBlock(type, extra = {}) {
    if (typeof nbDefaultBlock === 'function') return nbDefaultBlock(type, extra);
    return { id: 'b-' + Math.random().toString(36).slice(2, 9), type, html: '', align: 'left', ...extra };
  }

  async function convertDocx(fileOrBuffer, opts = {}) {
    const JSZipLib = await ensureJsZip();
    const arrayBuffer = fileOrBuffer instanceof ArrayBuffer
      ? fileOrBuffer
      : (typeof fileOrBuffer?.arrayBuffer === 'function' ? await fileOrBuffer.arrayBuffer() : fileOrBuffer);
    const zip = await JSZipLib.loadAsync(arrayBuffer);
    const docFile = zip.file('word/document.xml');
    if (!docFile) throw new Error('Tệp .docx không hợp lệ hoặc không có nội dung văn bản.');

    const parser = new DOMParser();
    const doc = parser.parseFromString(await docFile.async('string'), 'application/xml');
    const numberingXml = await zip.file('word/numbering.xml')?.async('string');
    const numMap = parseNumberingMap(numberingXml, parser);

    // Map rId -> media path inside zip
    const relMap = {};
    const relsFile = zip.file('word/_rels/document.xml.rels');
    if (relsFile) {
      const relsDoc = parser.parseFromString(await relsFile.async('string'), 'application/xml');
      for (const rel of relsDoc.getElementsByTagName('Relationship')) {
        const rId = rel.getAttribute('Id');
        const target = rel.getAttribute('Target') || '';
        if (rId && /media\//i.test(target)) {
          relMap[rId] = target.startsWith('/') ? target.slice(1) : ('word/' + target.replace(/^\.\//, ''));
        }
      }
    }

    const imgCache = {};
    let imageCount = 0;
    const uploadImage = typeof opts.uploadImage === 'function' ? opts.uploadImage : null;
    const includeImages = opts.includeImages !== false;

    async function resolveImg(rId) {
      if (!includeImages || !rId || !relMap[rId]) return '';
      if (imgCache[rId]) return imgCache[rId];
      const zf = zip.file(relMap[rId]);
      if (!zf) return '';
      try {
        const ext = (relMap[rId].split('.').pop() || 'png').toLowerCase();
        const mime = ext === 'jpg' || ext === 'jpeg' ? 'image/jpeg' : (ext === 'gif' ? 'image/gif' : (ext === 'webp' ? 'image/webp' : 'image/png'));
        const blob = await zf.async('blob');
        let src = '';
        if (uploadImage) {
          const f = new File([blob], 'word-img.' + ext, { type: mime });
          src = await uploadImage(f);
        } else if (blob.size <= 350000) {
          src = await new Promise(res => {
            const fr = new FileReader();
            fr.onload = () => res(String(fr.result || ''));
            fr.onerror = () => res('');
            fr.readAsDataURL(blob);
          });
        }
        if (src) {
          imgCache[rId] = src;
          imageCount++;
        }
        return src;
      } catch {
        return '';
      }
    }

    const body = doc.getElementsByTagNameNS('*', 'body')[0];
    if (!body) return { markdown: '', blocks: [makeBlock('p')], imageCount: 0 };

    const mdLines = [];
    const blocks = [];
    let olCounter = 0;

    for (const child of body.childNodes) {
      if (child.nodeType !== 1) continue;
      const ln = child.localName;

      if (ln === 'p') {
        const runs = extractRuns(child);
        const html = runsToHtml(runs);
        const plain = runs.map(r => r.txt).join('').trim();
        const embedIds = extractParaEmbedIds(child);

        if (plain) {
          const meta = detectParaMeta(child, plain, html, numMap);
          const indent = '  '.repeat(Math.min(meta.listLevel || 0, 4));
          let cleanHtml = html;
          let mdCore = runsToMarkdown(runs, /^h[1-3]$/.test(meta.type));

          if (meta.type === 'numbered') {
            olCounter++;
          } else {
            olCounter = 0;
          }

          if (meta.type === 'bullet') {
            cleanHtml = cleanHtml.replace(/^(\s*(?:<[^>]+>)*)?[•\-–+▪▫●○]\s+/, '$1');
            mdCore = mdCore.replace(/^(\s*(?:<[^>]+>|\*)*)?[•\-–+▪▫●○]\s+/, '$1');
            mdLines.push(indent + '- ' + mdCore);
          } else if (meta.type === 'numbered') {
            mdLines.push(indent + olCounter + '. ' + mdCore);
          } else if (meta.type === 'todo') {
            cleanHtml = cleanHtml.replace(/^(☐|☑|\[ \]|\[x\]|\[X\])\s*/, '');
            mdCore = mdCore.replace(/^(☐|☑|\[ \]|\[x\]|\[X\])\s*/, '');
            mdLines.push(indent + (meta.checked ? '- [x] ' : '- [ ] ') + mdCore);
          } else if (meta.type === 'h1') {
            mdLines.push('', '# ' + mdCore);
          } else if (meta.type === 'h2') {
            mdLines.push('', '## ' + mdCore);
          } else if (meta.type === 'h3') {
            mdLines.push('', '### ' + mdCore);
          } else if (meta.type === 'callout') {
            mdLines.push('> ' + mdCore);
          } else {
            mdLines.push(mdCore);
          }

          blocks.push(makeBlock(meta.type, {
            html: cleanHtml,
            align: meta.align,
            ...(meta.listLevel ? { level: Math.min(meta.listLevel, 4) } : {}),
            ...(meta.type === 'todo' ? { checked: Boolean(meta.checked) } : {}),
            ...(meta.type === 'callout' ? { icon: '🩺', tone: 'green' } : {})
          }));
        } else {
          olCounter = 0;
        }

        for (const rId of embedIds) {
          const src = await resolveImg(rId);
          if (src) {
            mdLines.push('![Hình minh họa](' + src + ')');
            blocks.push(makeBlock('image', { src, align: 'center', width: 80 }));
          }
        }
      } else if (ln === 'tbl') {
        olCounter = 0;
        const trs = directChildren(child, 'tr');
        const rowsHtml = [];
        trs.forEach((tr, rIdx) => {
          const tcs = directChildren(tr, 'tc');
          const cellHtmls = [];
          const cellMds = [];
          for (const tc of tcs) {
            const ps = [...tc.getElementsByTagNameNS('*', 'p')];
            const partsH = [];
            const partsM = [];
            for (const p of ps) {
              const runs = extractRuns(p);
              const h = runsToHtml(runs);
              const m = runsToMarkdown(runs);
              if (h) partsH.push(h);
              if (m) partsM.push(m);
            }
            cellHtmls.push(partsH.join('<br>'));
            cellMds.push(partsM.join('<br>').replace(/\|/g, '\\|'));
          }
          if (!cellHtmls.length) return;
          rowsHtml.push(cellHtmls);
          mdLines.push('| ' + cellMds.join(' | ') + ' |');
          if (rIdx === 0) {
            mdLines.push('| ' + cellMds.map(() => '---').join(' | ') + ' |');
          }
        });
        mdLines.push('');
        if (rowsHtml.length) blocks.push(makeBlock('table', { rows: rowsHtml }));
      }
    }

    const markdown = mdLines.join('\n').replace(/\n{3,}/g, '\n\n').trim().normalize('NFC');
    return {
      markdown,
      blocks: blocks.length ? blocks : [makeBlock('p')],
      imageCount
    };
  }

  function guessDocxPurpose(filename) {
    const n = String(filename || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/đ/gi, 'd')
      .toLowerCase();
    if (/(trac\s*nghiem|\bmcq\b|\bquiz\b|on\s*tap|cau\s*hoi|\bde\s*(thi|kiem|on)|exam|\btest\b|bo\s*de)/.test(n)) {
      return 'quiz';
    }
    return 'note';
  }

  function downloadMarkdown(filename, mdText) {
    const base = String(filename || 'tai-lieu').replace(/\.(docx|pdf|md|txt)$/i, '');
    const blob = new Blob([String(mdText || '')], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = base + '.md';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
  }

  global.MarkItDownDocx = {
    convertDocx,
    convertDocxToMarkdown: async (fileOrBuffer, opts = {}) => {
      const res = await convertDocx(fileOrBuffer, { includeImages: opts.includeImages === true, uploadImage: opts.uploadImage });
      return res.markdown;
    },
    convertDocxToBlocks: async (fileOrBuffer, opts = {}) => {
      return await convertDocx(fileOrBuffer, opts);
    },
    guessDocxPurpose,
    downloadMarkdown
  };
})(window);
