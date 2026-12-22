const fileInput = document.querySelector('#file-input');
const dropArea = document.querySelector('#drop-area');
const fileList = document.querySelector('#file-list');
const errorMsg = document.querySelector('#error');
const mergeButton = document.querySelector('#mergeButton');
const clearButton = document.querySelector('#clearButton');
const outputNameInput = document.querySelector('#output-filename');
const defaultOutputName = (document.body.dataset.defaultFilename || 'merged.pdf');
const toolMode = document.body.dataset.tool || 'merge';

let files = [];

if (window.pdfjsLib) {
  pdfjsLib.GlobalWorkerOptions.workerSrc =
    'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.4.120/pdf.worker.min.js';
}

function trackEvent(name, params) {
  if (typeof gtag === 'function') {
    gtag('event', name, params || {});
  }
}

function isPdfFile(file) {
  return file.type === 'application/pdf' || /\.pdf$/i.test(file.name);
}

function isImageFile(file) {
  return (file.type && file.type.startsWith('image/')) ||
    /\.(jpe?g|png|gif|webp|bmp|svg)$/i.test(file.name);
}

function isJpegFile(file) {
  return file.type === 'image/jpeg' || /\.jpe?g$/i.test(file.name);
}

function isPngFile(file) {
  return file.type === 'image/png' || /\.png$/i.test(file.name);
}

function showError(message) {
  if (!errorMsg) return;
  errorMsg.textContent = message;
  errorMsg.hidden = false;
}

function clearError() {
  if (!errorMsg) return;
  errorMsg.textContent = '';
  errorMsg.hidden = true;
}

function classifyMergeError(error) {
  if (error && error.reason) return error.reason;
  const message = String((error && error.message) || error || '').toLowerCase();
  if (message.includes('encrypt') || message.includes('password')) return 'encrypted';
  if (message.includes('unsupported')) return 'unsupported_type';
  if (
    message.includes('parse') ||
    message.includes('invalid pdf') ||
    message.includes('corrupt') ||
    message.includes('pages') ||
    message.includes('failed to')
  ) {
    return 'corrupt';
  }
  return 'other';
}

function messageForReason(reason, fileName) {
  const named = fileName ? ` "${fileName}"` : '';
  if (reason === 'too_few_files') {
    return toolMode === 'image'
      ? 'Add at least one image to convert it to PDF.'
      : 'Add at least one PDF or image to create a PDF.';
  }
  if (reason === 'encrypted') {
    return `The PDF${named} is password-protected. Remove the password and try again.`;
  }
  if (reason === 'unsupported_type') {
    return `The file${named} is not a supported PDF or image type.`;
  }
  if (reason === 'corrupt') {
    return `The file${named} could not be read. It may be damaged or incomplete.`;
  }
  return 'Something went wrong while creating the PDF. Please try again.';
}

function makeToolError(reason, fileName) {
  const error = new Error(messageForReason(reason, fileName));
  error.reason = reason;
  error.fileName = fileName;
  return error;
}

if (fileInput) {
  fileInput.addEventListener('change', (e) => {
    handleFiles(e.target.files);
    fileInput.value = '';
  });
}

if (dropArea) {
  dropArea.addEventListener('dragover', (e) => {
    e.preventDefault();
    dropArea.classList.add('dragover');
  });
  dropArea.addEventListener('dragleave', () => {
    dropArea.classList.remove('dragover');
  });
  dropArea.addEventListener('drop', (e) => {
    e.preventDefault();
    dropArea.classList.remove('dragover');
    handleFiles(e.dataTransfer.files);
  });
  dropArea.addEventListener('click', () => fileInput.click());
  dropArea.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      fileInput.click();
    }
  });
}

if (mergeButton) {
  mergeButton.addEventListener('click', () => {
    mergeAndDownload();
  });
}

if (clearButton) {
  clearButton.addEventListener('click', () => {
    clearQueue();
  });
}

function handleFiles(newFiles) {
  const incoming = Array.from(newFiles || []);
  const acceptedFiles = incoming.filter((file) => isPdfFile(file) || isImageFile(file));

  if (acceptedFiles.length === 0) {
    showError('Please choose PDF files or images such as JPG, PNG, WebP, GIF, or BMP.');
    trackEvent('merge_error', { reason: 'unsupported_type' });
    return;
  }

  if (acceptedFiles.length < incoming.length) {
    showError('Some files were skipped because they are not PDFs or supported images.');
  } else {
    clearError();
  }

  files = [...files, ...acceptedFiles];

  if (files.length > 20) {
    files = files.slice(0, 20);
    showError('You can add up to 20 files at a time.');
  }

  const pdfCount = files.filter(isPdfFile).length;
  const imageCount = files.filter(isImageFile).length;
  trackEvent('files_added', {
    file_count: files.length,
    pdf_count: pdfCount,
    image_count: imageCount
  });

  updateFileList();
}

function updateFileList() {
  if (!fileList) return;
  fileList.innerHTML = '';

  files.forEach((file, index) => {
    const item = document.createElement('li');
    item.className = 'file-item';
    item.draggable = true;
    item.dataset.index = String(index);

    const spinner = document.createElement('div');
    spinner.className = 'spinner';
    spinner.setAttribute('aria-hidden', 'true');
    item.appendChild(spinner);

    const name = document.createElement('div');
    name.className = 'file-name';
    name.textContent = file.name;
    item.appendChild(name);

    const actions = document.createElement('div');
    actions.className = 'file-actions';

    const earlierBtn = document.createElement('button');
    earlierBtn.type = 'button';
    earlierBtn.textContent = '↑';
    earlierBtn.setAttribute('aria-label', `Move ${file.name} earlier`);
    earlierBtn.disabled = index === 0;
    earlierBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      moveFile(index, -1);
    });

    const laterBtn = document.createElement('button');
    laterBtn.type = 'button';
    laterBtn.textContent = '↓';
    laterBtn.setAttribute('aria-label', `Move ${file.name} later`);
    laterBtn.disabled = index === files.length - 1;
    laterBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      moveFile(index, 1);
    });

    const removeBtn = document.createElement('button');
    removeBtn.type = 'button';
    removeBtn.className = 'remove-btn';
    removeBtn.textContent = 'Remove';
    removeBtn.setAttribute('aria-label', `Remove ${file.name}`);
    removeBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      removeFile(index);
    });

    actions.appendChild(earlierBtn);
    actions.appendChild(laterBtn);
    actions.appendChild(removeBtn);
    item.appendChild(actions);

    item.addEventListener('dragstart', (e) => {
      e.dataTransfer.setData('text/plain', String(index));
    });
    item.addEventListener('dragover', (e) => e.preventDefault());
    item.addEventListener('drop', (e) => {
      e.preventDefault();
      e.stopPropagation();
      const fromIndex = Number(e.dataTransfer.getData('text/plain'));
      reorderFiles(fromIndex, index);
    });

    fileList.appendChild(item);
    renderPreview(file, item, spinner);
  });
}

function renderPreview(file, item, spinner) {
  if (isPdfFile(file)) {
    const canvas = document.createElement('canvas');
    const reader = new FileReader();
    reader.onload = async function (e) {
      try {
        const typedarray = new Uint8Array(e.target.result);
        const pdf = await pdfjsLib.getDocument({ data: typedarray }).promise;
        const page = await pdf.getPage(1);
        const unscaledViewport = page.getViewport({ scale: 1 });
        const scale = 100 / unscaledViewport.width;
        const viewport = page.getViewport({ scale });
        const ctx = canvas.getContext('2d');
        canvas.width = viewport.width;
        canvas.height = viewport.height;
        await page.render({ canvasContext: ctx, viewport }).promise;
        if (spinner.parentNode === item) item.replaceChild(canvas, spinner);
      } catch (error) {
        const fallback = document.createElement('div');
        fallback.className = 'preview-fallback';
        const reason = classifyMergeError(error);
        fallback.textContent = reason === 'encrypted' ? 'Locked PDF' : 'PDF preview unavailable';
        if (spinner.parentNode === item) item.replaceChild(fallback, spinner);
      }
    };
    reader.readAsArrayBuffer(file);
    return;
  }

  if (isImageFile(file)) {
    const canvas = document.createElement('canvas');
    const img = new Image();
    const reader = new FileReader();
    reader.onload = function (e) {
      img.onload = function () {
        canvas.width = 100;
        canvas.height = 130;
        const ctx = canvas.getContext('2d');
        const scale = Math.min(canvas.width / img.width, canvas.height / img.height);
        const scaledWidth = img.width * scale;
        const scaledHeight = img.height * scale;
        const x = (canvas.width - scaledWidth) / 2;
        const y = (canvas.height - scaledHeight) / 2;
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, x, y, scaledWidth, scaledHeight);
        if (spinner.parentNode === item) item.replaceChild(canvas, spinner);
      };
      img.onerror = function () {
        const fallback = document.createElement('div');
        fallback.className = 'preview-fallback';
        fallback.textContent = 'Image preview unavailable';
        if (spinner.parentNode === item) item.replaceChild(fallback, spinner);
      };
      img.src = e.target.result;
    };
    reader.readAsDataURL(file);
  }
}

function reorderFiles(fromIndex, toIndex) {
  if (
    Number.isNaN(fromIndex) ||
    fromIndex === toIndex ||
    fromIndex < 0 ||
    toIndex < 0 ||
    fromIndex >= files.length ||
    toIndex >= files.length
  ) {
    return;
  }
  const [movedFile] = files.splice(fromIndex, 1);
  files.splice(toIndex, 0, movedFile);
  updateFileList();
}

function moveFile(index, delta) {
  reorderFiles(index, index + delta);
}

function removeFile(index) {
  files.splice(index, 1);
  updateFileList();
}

function clearQueue() {
  files = [];
  if (fileInput) fileInput.value = '';
  if (outputNameInput) outputNameInput.value = '';
  clearError();
  updateFileList();
}

async function imageFileToPngBytes(file) {
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () => reject(makeToolError('unsupported_type', file.name));
      image.src = objectUrl;
    });
    const canvas = document.createElement('canvas');
    canvas.width = img.naturalWidth || img.width;
    canvas.height = img.naturalHeight || img.height;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(img, 0, 0);
    const blob = await new Promise((resolve, reject) => {
      canvas.toBlob((result) => {
        if (result) resolve(result);
        else reject(makeToolError('unsupported_type', file.name));
      }, 'image/png');
    });
    return new Uint8Array(await blob.arrayBuffer());
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

async function embedImage(pdfDoc, file, buffer) {
  if (isJpegFile(file)) {
    try {
      return await pdfDoc.embedJpg(buffer);
    } catch (error) {
      // Fall through to canvas conversion for unusual JPEG encodings.
    }
  }
  if (isPngFile(file)) {
    try {
      return await pdfDoc.embedPng(buffer);
    } catch (error) {
      // Fall through to canvas conversion if the PNG cannot be embedded directly.
    }
  }
  if (!isImageFile(file)) {
    throw makeToolError('unsupported_type', file.name);
  }
  const pngBytes = await imageFileToPngBytes(file);
  return pdfDoc.embedPng(pngBytes);
}

async function loadPdf(buffer, fileName) {
  try {
    const pdf = await PDFLib.PDFDocument.load(buffer);
    pdf.getPageCount();
    return pdf;
  } catch (error) {
    throw makeToolError(classifyMergeError(error) === 'encrypted' ? 'encrypted' : 'corrupt', fileName);
  }
}

function getOutputFileName() {
  let name = (outputNameInput && outputNameInput.value.trim()) || defaultOutputName;
  name = name.replace(/[\\/:*?"<>|]+/g, '-').replace(/\s+/g, ' ').trim();
  if (!name) name = defaultOutputName;
  if (!/\.pdf$/i.test(name)) name += '.pdf';
  return name;
}

async function mergeAndDownload() {
  if (files.length < 1) {
    const reason = 'too_few_files';
    showError(messageForReason(reason));
    trackEvent('merge_error', { reason });
    return;
  }

  if (mergeButton) mergeButton.disabled = true;
  clearError();

  try {
    const mergedPdf = await PDFLib.PDFDocument.create();

    for (const file of files) {
      const buffer = await file.arrayBuffer();

      if (isPdfFile(file)) {
        const pdf = await loadPdf(buffer, file.name);
        let copiedPages;
        try {
          copiedPages = await mergedPdf.copyPages(pdf, pdf.getPageIndices());
        } catch (error) {
          throw makeToolError('corrupt', file.name);
        }
        copiedPages.forEach((page) => mergedPdf.addPage(page));
      } else if (isImageFile(file)) {
        const img = await embedImage(mergedPdf, file, buffer);
        const pageWidth = 612;
        const pageHeight = 792;
        const page = mergedPdf.addPage([pageWidth, pageHeight]);
        const scale = Math.min(pageWidth / img.width, pageHeight / img.height);
        const scaledWidth = img.width * scale;
        const scaledHeight = img.height * scale;
        const x = (pageWidth - scaledWidth) / 2;
        const y = (pageHeight - scaledHeight) / 2;
        page.drawImage(img, {
          x,
          y,
          width: scaledWidth,
          height: scaledHeight
        });
      } else {
        throw makeToolError('unsupported_type', file.name);
      }
    }

    const pdfBytes = await mergedPdf.save();
    downloadPDF(pdfBytes, getOutputFileName());
    trackEvent('pdf_merged', {
      file_count: files.length,
      page_count: mergedPdf.getPageCount(),
      output_size_kb: Math.round(pdfBytes.byteLength / 1024)
    });
  } catch (error) {
    const reason = classifyMergeError(error);
    showError(error && error.reason ? error.message : messageForReason(reason, error && error.fileName));
    trackEvent('merge_error', { reason });
    if (reason === 'other') console.error(error);
  } finally {
    if (mergeButton) mergeButton.disabled = false;
  }
}

function downloadPDF(pdfBytes, fileName) {
  const blob = new Blob([pdfBytes], { type: 'application/pdf' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

window.mergeAndDownload = mergeAndDownload;
window.clearQueue = clearQueue;
