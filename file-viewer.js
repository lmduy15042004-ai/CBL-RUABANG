function openDriveFileViewer(f) {
  const url = String(f.publicUrl || '').trim();
  const preview = typeof gdrivePreviewUrl === 'function' ? gdrivePreviewUrl(url) : url;
  const view = typeof gdriveViewUrl === 'function' ? gdriveViewUrl(url) : url;
  const dl = typeof gdriveDownloadUrl === 'function' ? gdriveDownloadUrl(url) : url;
  const isFolder = /\/folders\//i.test(url);
  const metaText = esc(sub(f.sid).name) + ' · ' + esc(topic(f.tid)) + ' · ☁ Google Drive' + (f.uploadedBy ? ' · Đăng bởi ' + esc(f.uploadedBy) : '');
  const canDel = !f.shared || (typeof canDeleteShared === 'function' ? canDeleteShared(f) : true);
  const canEdit = !f.shared || Boolean(typeof currentUser !== 'undefined' && currentUser);
  const editBtn = canEdit ? btn('Cập nhật phân loại', 'editFile', f.id) : '';
  const delBtn = canDel ? btn('Xóa tệp', f.shared ? 'delSharedFile' : 'delFile', f.id) : '';

  modal(
    f.name,
    '<p>' + metaText + '</p>' +
    '<div class="file-tools row">' +
      '<a class="btn primary" href="' + esc(view) + '" target="_blank" rel="noopener noreferrer">↗ Mở trên Google Drive</a>' +
      (!isFolder ? '<a class="btn" href="' + esc(dl) + '" target="_blank" rel="noopener noreferrer">⬇ Tải xuống</a>' : '') +
      editBtn + delBtn +
    '</div>' +
    '<div class="reader" style="margin-top:10px">' +
      '<iframe src="' + esc(preview) + '" title="' + esc(f.name) + '" style="width:100%;height:72vh;border:1px solid var(--line);border-radius:12px;background:#fff" allow="autoplay"></iframe>' +
    '</div>' +
    '<small class="muted" style="display:block;margin-top:8px">Tệp lưu trên Google Drive nhóm (0 MB Supabase). Nếu khung xem trước bị chặn bởi trình duyệt, bấm <b>↗ Mở trên Google Drive</b>.</small>'
  );
  dlg.classList.add('fullscreen-dialog');
}

function openStoredFile(f) {
  const types={pdf:'application/pdf',png:'image/png',jpeg:'image/jpeg',jpg:'image/jpeg',docx:'application/vnd.openxmlformats-officedocument.wordprocessingml.document',pptx:'application/vnd.openxmlformats-officedocument.presentationml.presentation'};
  const encoded=f.data.slice(f.data.indexOf(',')+1);
  const bytes=Uint8Array.from(atob(encoded),c=>c.charCodeAt(0));
  const file=new File([bytes],f.name,{type:types[f.ext]||'application/octet-stream'});
  const url=URL.createObjectURL(file);
  const pdf=f.ext==='pdf';
  const metaText=esc(sub(f.sid).name)+' · '+esc(topic(f.tid))+(f.shared?' · Chia sẻ bởi '+esc(f.uploadedBy||'Thành viên'):'');
  const canDel=!f.shared||(typeof canDeleteShared==='function'?canDeleteShared(f):true);
  const canEdit=!f.shared||Boolean(typeof currentUser!=='undefined'&&currentUser);
  const isDocx=String(f.ext||'').toLowerCase()==='docx';
  const convertBtn=isDocx?btn('✦ Chuyển thành bài soạn Notion','convertWordToNotion',f.id,'primary'):'';
  const editBtn=canEdit?btn('Cập nhật phân loại','editFile',f.id):'';
  const delBtn=canDel?btn('Xóa tệp',f.shared?'delSharedFile':'delFile',f.id):'';
  modal(f.name,'<p>'+metaText+'</p><div class="file-tools row">'+convertBtn+'<a class="btn" id="saveFile">Tải xuống</a><span id="shareFile"></span>'+editBtn+delBtn+'</div>'+
    (pdf?'<div class="reader"><div class="row"><button type="button" id="previousPage" disabled>Trang trước</button><span id="pageCount" role="status">Đang mở PDF…</span><button type="button" id="nextPage" disabled>Trang sau</button></div><canvas aria-label="Trang PDF"></canvas><iframe class="pdf-fallback" title="'+esc(f.name)+'" hidden></iframe></div>':
      file.type.startsWith('image/')?'<img class="file-image" alt="'+esc(f.name)+'">':
      (isDocx?'<div class="callout" style="margin:12px 0;padding:14px 16px;border-radius:12px;background:var(--pale);border-left:4px solid var(--blue)"><b>Chuyển nhanh sang bài soạn Notion</b><p class="muted" style="margin:6px 0 0">Bấm nút <b>✦ Chuyển thành bài soạn Notion</b> ở trên để tự động tách tiêu đề, mục lục, bảng và hình ảnh trong tệp Word này thành bài soạn kéo thả, đồng bộ cho cả nhóm.</p></div>':empty('Tải tệp để mở bằng ứng dụng trên thiết bị.'))));
  const link=dlg.querySelector('#saveFile');
  link.href=url;link.download=f.name;
  if(navigator.canShare?.({files:[file]})){
    const button=document.createElement('button');
    button.type='button';button.textContent='Chia sẻ / Lưu vào Tệp';
    button.onclick=async()=>{try{await navigator.share({files:[file]})}catch(e){if(e.name!=='AbortError')toast('Hãy dùng nút Tải xuống để lưu tệp.')}};
    dlg.querySelector('#shareFile').append(button);
  }
  const img=dlg.querySelector('.file-image');if(img)img.src=url;
  let task,closed=false;
  const dispose=()=>{if(closed)return;closed=true;observer.disconnect();dlg.removeEventListener('close',dispose);task?.destroy().catch(()=>{});setTimeout(()=>URL.revokeObjectURL(url),60000)};
  const observer=new MutationObserver(()=>{if(!link.isConnected)dispose()});
  observer.observe(dlg,{childList:true});dlg.addEventListener('close',dispose,{once:true});
  if(!pdf)return;
  const reader=dlg.querySelector('.reader'),canvas=reader.querySelector('canvas'),label=reader.querySelector('#pageCount'),
    prev=reader.querySelector('#previousPage'),next=reader.querySelector('#nextPage'),fallbackFrame=reader.querySelector('.pdf-fallback');
  async function start(){
    const engine=await import('./pdf-engine/pdf.min.mjs');if(closed)return;
    engine.GlobalWorkerOptions.workerSrc=new URL('./pdf-engine/pdf.worker.min.mjs',document.baseURI).href;
    task=engine.getDocument({data:bytes,isEvalSupported:false,cMapUrl:'./pdf-engine/cmaps/',cMapPacked:true,standardFontDataUrl:'./pdf-engine/standard_fonts/',wasmUrl:'./pdf-engine/wasm/'});
    task.onPassword=(update)=>{const pw=prompt('Nhập mật khẩu PDF');if(pw!==null)update(pw);else{label.textContent='PDF yêu cầu mật khẩu.';task.destroy().catch(()=>{})}};
    const doc=await task.promise;let page=1;
    async function draw(number){
      page=number;prev.disabled=next.disabled=true;
      label.textContent='Đang mở trang '+number+'…';
      try{
        const sheet=await doc.getPage(number);if(closed)return;
        const size=sheet.getViewport({scale:1}),width=Math.max(250,reader.clientWidth);
        const scale=Math.min(width*Math.min(devicePixelRatio||1,2)/size.width,3000/Math.max(size.width,size.height));
        const viewport=sheet.getViewport({scale});canvas.width=Math.ceil(viewport.width);canvas.height=Math.ceil(viewport.height);
        await sheet.render({canvasContext:canvas.getContext('2d'),viewport}).promise;
        sheet.cleanup();label.textContent='Trang '+page+' / '+doc.numPages;
      }catch(error){if(!closed)label.textContent='Không thể hiển thị trang '+number+'. Bạn có thể tải PDF để đọc.'}
      finally{prev.disabled=page===1;next.disabled=page===doc.numPages}
    }
    prev.onclick=()=>draw(page-1);next.onclick=()=>draw(page+1);await draw(1);
  }
  start().catch(()=>{
    if(closed)return;
    if(fallbackFrame){
      canvas.hidden=true;
      prev.parentElement.hidden=true;
      fallbackFrame.hidden=false;
      fallbackFrame.src=url;
    }else{
      label.textContent='Không mở được bản xem trước. Bạn có thể tải PDF để đọc.';
    }
  });
}
