(function () {
  'use strict';

  const MAX_SIZE_BYTES = 5 * 1024 * 1024;

  const uploadView = document.getElementById('upload-view');
  const previewView = document.getElementById('preview-view');
  const form = document.getElementById('upload-form');
  const dropzone = document.getElementById('dropzone');
  const fileInput = document.getElementById('file-input');
  const filePreview = document.getElementById('file-preview');
  const fileNameEl = document.getElementById('file-name');
  const fileSizeEl = document.getElementById('file-size');
  const clearFileBtn = document.getElementById('clear-file-btn');
  const errorBanner = document.getElementById('error-banner');
  const errorMessageEl = document.getElementById('error-message');
  const loadingPanel = document.getElementById('loading-panel');
  const loadingStatusEl = document.getElementById('loading-status');
  const loadingPercentEl = document.getElementById('loading-percent');
  const progressBarWrap = document.getElementById('progress-bar-wrap');
  const progressFill = document.getElementById('progress-fill');
  const submitBtn = document.getElementById('submit-btn');

  const previewHeading = document.getElementById('preview-heading');
  const parserNote = document.getElementById('parser-note');
  const downloadBtn = document.getElementById('download-btn');
  const openTabBtn = document.getElementById('open-tab-btn');
  const resetBtn = document.getElementById('reset-btn');
  const portfolioFrame = document.getElementById('portfolio-frame');
  const iframeShell = document.getElementById('iframe-shell');
  const viewDesktopBtn = document.getElementById('view-desktop-btn');
  const viewMobileBtn = document.getElementById('view-mobile-btn');

  let selectedFile = null;

  function formatBytes(bytes) {
    if (bytes < 1024) return bytes + ' B';
    if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB';
    return (bytes / (1024 * 1024)).toFixed(2) + ' MB';
  }

  function showError(msg) {
    errorMessageEl.textContent = msg;
    errorBanner.classList.remove('hidden');
  }

  function hideError() {
    errorBanner.classList.add('hidden');
    errorMessageEl.textContent = '';
  }

  function setProgress(percent, statusText) {
    const clamped = Math.max(0, Math.min(100, Math.round(percent)));
    progressFill.style.width = clamped + '%';
    progressBarWrap.setAttribute('aria-valuenow', String(clamped));
    loadingPercentEl.textContent = clamped + '%';
    if (statusText) {
      loadingStatusEl.textContent = statusText;
    }
  }

  function setLoading(isLoading) {
    submitBtn.disabled = isLoading;
    clearFileBtn.disabled = isLoading;
    if (isLoading) {
      loadingPanel.classList.remove('hidden');
      submitBtn.textContent = 'Generating Portfolio...';
    } else {
      loadingPanel.classList.add('hidden');
      submitBtn.textContent = 'Generate Portfolio';
    }
  }

  function clearSelectedFile() {
    selectedFile = null;
    fileInput.value = '';
    filePreview.classList.add('hidden');
    fileNameEl.textContent = '';
    fileSizeEl.textContent = '';
  }

  function handleFileSelection(file) {
    hideError();
    if (!file) return;

    const isPdfExt = file.name.toLowerCase().endsWith('.pdf');
    const isPdfMime = !file.type || file.type === 'application/pdf' || file.type === 'application/x-pdf';

    if (!isPdfExt || !isPdfMime) {
      clearSelectedFile();
      showError('Only PDF files (.pdf) are supported. Please select a PDF resume.');
      return;
    }

    if (file.size === 0) {
      clearSelectedFile();
      showError('The selected file is empty.');
      return;
    }

    if (file.size > MAX_SIZE_BYTES) {
      clearSelectedFile();
      showError('File is too large (' + formatBytes(file.size) + '). Maximum allowed size is 5 MB.');
      return;
    }

    selectedFile = file;
    fileNameEl.textContent = file.name;
    fileSizeEl.textContent = formatBytes(file.size);
    filePreview.classList.remove('hidden');
  }

  // Dropzone click & keyboard
  dropzone.addEventListener('click', function () {
    fileInput.click();
  });

  dropzone.addEventListener('keydown', function (e) {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      fileInput.click();
    }
  });

  fileInput.addEventListener('change', function (e) {
    if (e.target.files && e.target.files[0]) {
      handleFileSelection(e.target.files[0]);
    }
  });

  // Drag & Drop events
  ['dragenter', 'dragover'].forEach(function (evtName) {
    dropzone.addEventListener(evtName, function (e) {
      e.preventDefault();
      e.stopPropagation();
      dropzone.classList.add('drag-active');
    });
  });

  ['dragleave', 'drop'].forEach(function (evtName) {
    dropzone.addEventListener(evtName, function (e) {
      e.preventDefault();
      e.stopPropagation();
      dropzone.classList.remove('drag-active');
    });
  });

  dropzone.addEventListener('drop', function (e) {
    const files = e.dataTransfer && e.dataTransfer.files;
    if (files && files[0]) {
      handleFileSelection(files[0]);
    }
  });

  clearFileBtn.addEventListener('click', function () {
    clearSelectedFile();
    hideError();
  });

  // Form upload via XMLHttpRequest for real upload progress
  form.addEventListener('submit', function (e) {
    e.preventDefault();
    hideError();

    if (!selectedFile) {
      showError('No file selected. Please choose a PDF resume to upload.');
      return;
    }

    const formData = new FormData();
    formData.append('resume', selectedFile);

    setLoading(true);
    setProgress(10, 'Uploading PDF...');

    const xhr = new XMLHttpRequest();
    xhr.open('POST', '/api/upload', true);

    xhr.upload.onprogress = function (evt) {
      if (evt.lengthComputable) {
        const uploadPct = Math.round((evt.loaded / evt.total) * 55);
        setProgress(Math.max(15, uploadPct), uploadPct >= 55 ? 'Extracting & structuring resume...' : 'Uploading PDF...');
      }
    };

    xhr.upload.onload = function () {
      setProgress(70, 'Extracting text & generating portfolio...');
    };

    xhr.onload = function () {
      let data = null;
      try {
        data = JSON.parse(xhr.responseText);
      } catch (parseErr) {
        data = null;
      }

      if (xhr.status >= 200 && xhr.status < 300 && data && data.portfolioUrl) {
        setProgress(100, 'Portfolio generated!');
        showPortfolioPreview(data);
      } else {
        setLoading(false);
        const errMsg = (data && data.error) ? data.error : 'Failed to process your resume. Please try again.';
        showError(errMsg);
      }
    };

    xhr.onerror = function () {
      setLoading(false);
      showError('Network error while uploading. Please check that the server is running and try again.');
    };

    xhr.send(formData);
  });

  function showPortfolioPreview(data) {
    setLoading(false);
    const candidateName = data.profile && data.profile.name ? data.profile.name : 'Your';
    previewHeading.textContent = candidateName === 'Your' ? 'Your Portfolio is Ready' : candidateName + ' — Portfolio Ready';

    if (data.parser === 'gemini') {
      parserNote.textContent = 'Extracted with Gemini AI and rendered as a self-contained static HTML file.';
    } else if (data.fallbackReason === 'llm_api_error' || data.fallbackReason === 'llm_invalid_json') {
      parserNote.textContent = 'AI extraction was unavailable; generated cleanly using the built-in rule-based parser.';
    } else {
      parserNote.textContent = 'Generated using the built-in rule-based parser (set GEMINI_API_KEY for AI parsing).';
    }

    downloadBtn.href = data.downloadUrl || (data.portfolioUrl + '/download');
    openTabBtn.href = data.portfolioUrl;
    portfolioFrame.src = data.portfolioUrl;

    uploadView.classList.add('hidden');
    previewView.classList.remove('hidden');
  }

  // Viewport preview toggle
  viewDesktopBtn.addEventListener('click', function () {
    iframeShell.classList.remove('mobile-mode');
    viewDesktopBtn.classList.add('active');
    viewMobileBtn.classList.remove('active');
  });

  viewMobileBtn.addEventListener('click', function () {
    iframeShell.classList.add('mobile-mode');
    viewMobileBtn.classList.add('active');
    viewDesktopBtn.classList.remove('active');
  });

  // Upload another resume
  resetBtn.addEventListener('click', function () {
    portfolioFrame.src = 'about:blank';
    iframeShell.classList.remove('mobile-mode');
    viewDesktopBtn.classList.add('active');
    viewMobileBtn.classList.remove('active');
    clearSelectedFile();
    hideError();
    previewView.classList.add('hidden');
    uploadView.classList.remove('hidden');
  });
})();
