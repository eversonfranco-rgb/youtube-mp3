(() => {
  const $ = (sel) => document.querySelector(sel);

  const el = {
    url: $('#url'),
    pasteBtn: $('#paste-btn'),
    previewBtn: $('#preview-btn'),
    previewCard: $('#preview-card'),
    previewThumbWrap: $('#preview-thumb-wrap'),
    previewThumb: $('#preview-thumb'),
    previewPlay: $('#preview-play'),
    previewEmbed: $('#preview-embed'),
    previewTitle: $('#preview-title'),
    previewChannel: $('#preview-channel'),
    previewDuration: $('#preview-duration'),
    previewStatus: $('#preview-status'),
    previewError: $('#preview-error'),
    previewOpen: $('#preview-open'),
    quality: $('#quality'),
    qualityLabel: $('#quality-label'),
    qualityHint: $('#quality-hint'),
    downloadLabel: $('#download-label'),
    fmtAudio: $('#fmt-audio'),
    fmtVideo: $('#fmt-video'),
    playlist: $('#playlist'),
    folder: $('#folder'),
    folderBtn: $('#folder-btn'),
    saveHolyrics: $('#save-holyrics'),
    holyricsKind: $('#holyrics-kind'),
    holyricsRow: $('#holyrics-row'),
    holyricsBase: $('#holyrics-base'),
    holyricsDetectBtn: $('#holyrics-detect-btn'),
    holyricsPickBtn: $('#holyrics-pick-btn'),
    holyricsHint: $('#holyrics-hint'),
    downloadBtn: $('#download-btn'),
    jobs: $('#jobs'),
    empty: $('#empty'),
    clearBtn: $('#clear-btn'),
    setupBar: $('#setup-bar'),
    setupText: $('#setup-text'),
    setupProgress: $('#setup-progress'),
    setupBtn: $('#setup-btn'),
    statusPill: $('#ytdlp-status'),
    statusText: $('#ytdlp-status-text'),
    formError: $('#form-error'),
    updateSourceBtn: $('#update-source-btn'),
    updateCheckBtn: $('#update-check-btn'),
    updateStatus: $('#update-status'),
    updateInfo: $('#update-info'),
    updateVersion: $('#update-version'),
    updateNotes: $('#update-notes'),
    updateProgress: $('#update-progress'),
    updateProgressText: $('#update-progress-text'),
    updatePath: $('#update-path'),
    updateAutoBtn: $('#update-auto-btn'),
    updateDownloadBtn: $('#update-download-btn'),
    updateOpenFileBtn: $('#update-open-file-btn'),
    updateInstallBtn: $('#update-install-btn'),
    updateSiteBtn: $('#update-site-btn'),
  };

  let audioFolder = null;
  let videoFolder = null;
  let format = 'audio';
  let lastPreviewId = null;
  let lastPreviewUrl = null;
  let previewTimer = null;
  let embedTimeout = null;
  let embedReady = false;
  let updateData = null;
  let updateFilePath = null;
  let updateBusy = false;

  function currentFolder() {
    return format === 'video' ? videoFolder : audioFolder;
  }
  function setCurrentFolder(v) {
    if (format === 'video') videoFolder = v; else audioFolder = v;
  }

  function showFormError(msg) {
    el.formError.textContent = msg;
    el.formError.classList.remove('hidden');
    setTimeout(() => el.formError.classList.add('hidden'), 6000);
  }

  function fmtDuration(sec) {
    if (!sec || sec <= 0) return '';
    const s = Math.floor(sec % 60);
    const m = Math.floor((sec / 60) % 60);
    const h = Math.floor(sec / 3600);
    if (h > 0) return `${h}:${String(m).padStart(2,'0')}:${String(s).padStart(2,'0')}`;
    return `${m}:${String(s).padStart(2,'0')}`;
  }

  function extractVideoId(url) {
    try {
      const u = new URL(url);
      if (u.hostname.includes('youtu.be')) return u.pathname.replace('/', '').trim() || null;
      if (u.searchParams.get('v')) return u.searchParams.get('v');
      const m = u.pathname.match(/\/(embed|shorts|v)\/([^/?]+)/);
      if (m) return m[2];
    } catch (_) {}
    return null;
  }

  // ---------------------------------------------------------------
  // Preview
  // ---------------------------------------------------------------
  function resetPreview() {
    clearTimeout(embedTimeout);
    embedTimeout = null;
    embedReady = false;
    lastPreviewId = null;
    lastPreviewUrl = null;
    el.previewCard.classList.add('hidden');
    el.previewEmbed.classList.add('hidden');
    el.previewEmbed.innerHTML = '';
    el.previewThumbWrap.classList.remove('hidden');
    el.previewThumb.removeAttribute('src');
    el.previewTitle.textContent = '—';
    el.previewChannel.textContent = '';
    el.previewDuration.textContent = '';
    el.previewStatus.textContent = '';
    el.previewError.textContent = '';
    el.previewError.classList.add('hidden');
    el.previewOpen.classList.add('hidden');
  }

  async function loadPreview() {
    const url = el.url.value.trim();
    if (!url) { resetPreview(); return; }
    const id = extractVideoId(url);
    clearTimeout(embedTimeout);
    embedReady = false;
    el.previewError.textContent = '';
    el.previewError.classList.add('hidden');
    el.previewOpen.classList.add('hidden');

    // Show quick thumbnail immediately if we can parse the ID
    if (id) {
      lastPreviewId = id;
      lastPreviewUrl = url;
      el.previewCard.classList.remove('hidden');
      el.previewThumb.src = `https://i.ytimg.com/vi/${id}/hqdefault.jpg`;
      el.previewThumbWrap.classList.remove('hidden');
      el.previewEmbed.classList.add('hidden');
      el.previewEmbed.innerHTML = '';
      el.previewStatus.textContent = 'Carregando informações…';
      el.previewTitle.textContent = 'Carregando…';
      el.previewChannel.textContent = '';
      el.previewDuration.textContent = '';
    } else {
      lastPreviewUrl = url;
      el.previewCard.classList.remove('hidden');
      el.previewStatus.textContent = 'Carregando informações…';
    }

    try {
      const res = await window.api.fetchPreview(url);
      if (!res.ok) {
        el.previewStatus.textContent = 'Não foi possível carregar a prévia: ' + res.error;
        if (!id) el.previewTitle.textContent = 'Prévia indisponível';
        return;
      }
      const info = res.info;
      if (info.thumbnail) el.previewThumb.src = info.thumbnail;
      el.previewTitle.textContent = info.title || 'Sem título';
      el.previewChannel.textContent = info.channel || '';
      el.previewDuration.textContent = info.duration ? ('Duração: ' + fmtDuration(info.duration)) : '';
      el.previewStatus.textContent = 'Pronto. Toque aqui ou abra no navegador.';
      lastPreviewId = info.id || id;
      lastPreviewUrl = info.webpage_url || url;
      el.previewOpen.classList.remove('hidden');
    } catch (e) {
      el.previewStatus.textContent = 'Erro ao carregar prévia: ' + (e && e.message ? e.message : e);
    }
  }

  function previewErrorText(code) {
    switch (Number(code)) {
      case 153: return 'Erro 153: este vídeo não permite reprodução incorporada neste player. Use “Abrir no navegador”.';
      case 150: return 'Erro 150: o proprietário não permite reprodução incorporada. Use “Abrir no navegador”.';
      case 101: return 'Erro 101: reprodução incorporada não autorizada. Use “Abrir no navegador”.';
      case 100: return 'Erro 100: vídeo não encontrado no player. Abra no navegador para conferir.';
      default: return 'O player não conseguiu reproduzir a prévia (' + code + '). Use “Abrir no navegador”.';
    }
  }

  function showPreviewEmbedError(code) {
    clearTimeout(embedTimeout);
    embedTimeout = null;
    embedReady = false;
    el.previewEmbed.innerHTML = '';
    el.previewEmbed.classList.add('hidden');
    el.previewThumbWrap.classList.remove('hidden');
    el.previewStatus.textContent = 'Prévia incorporada indisponível.';
    el.previewError.textContent = previewErrorText(code);
    el.previewError.classList.remove('hidden');
    el.previewOpen.classList.remove('hidden');
  }

  function handlePlayerMessage(event) {
    let originHost = '';
    try { originHost = new URL(event.origin).hostname; } catch (_) { return; }
    if (!/(^|\.)youtube(?:-nocookie)?\.com$/.test(originHost)) return;

    let data = event.data;
    if (typeof data === 'string') {
      try { data = JSON.parse(data); } catch (_) { return; }
    }
    if (!data || (data.event !== 'onReady' && data.event !== 'onError')) return;

    if (data.event === 'onReady') {
      embedReady = true;
      clearTimeout(embedTimeout);
      embedTimeout = null;
      el.previewStatus.textContent = 'Prévia tocando.';
      el.previewError.classList.add('hidden');
      return;
    }
    showPreviewEmbedError(data.data);
  }
  window.addEventListener('message', handlePlayerMessage);

  function playInlinePreview() {
    const url = el.url.value.trim();
    const id = extractVideoId(url) || lastPreviewId;
    if (!id) return;

    clearTimeout(embedTimeout);
    embedReady = false;
    el.previewError.textContent = '';
    el.previewError.classList.add('hidden');
    el.previewOpen.classList.remove('hidden');

    // O app agora roda em http://127.0.0.1, então o parâmetro origin é válido.
    const origin = location.origin && location.origin !== 'null'
      ? '&origin=' + encodeURIComponent(location.origin)
      : '';

    el.previewEmbed.innerHTML = '';
    const iframe = document.createElement('iframe');
    iframe.src = `https://www.youtube-nocookie.com/embed/${encodeURIComponent(id)}?autoplay=1&rel=0&modestbranding=1&enablejsapi=1${origin}`;
    iframe.title = 'Prévia do vídeo';
    iframe.allow = 'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture';
    iframe.allowFullscreen = true;
    el.previewEmbed.appendChild(iframe);
    el.previewThumbWrap.classList.add('hidden');
    el.previewEmbed.classList.remove('hidden');
    el.previewStatus.textContent = 'A carregar player…';

    // Se o YouTube não responder (ou bloquear), avisa e oferece o botão externo.
    embedTimeout = setTimeout(() => {
      if (!embedReady) {
        el.previewError.textContent = 'O player demorou a responder. Se nada aparecer, abra no navegador.';
        el.previewError.classList.remove('hidden');
        el.previewOpen.classList.remove('hidden');
      }
    }, 8000);
  }

  async function openPreviewExternal() {
    const target = lastPreviewUrl || el.url.value.trim();
    if (!target) return;
    const res = await window.api.openExternal(target);
    if (!res || !res.ok) {
      showFormError('Não foi possível abrir o navegador: ' + ((res && res.error) || 'erro desconhecido'));
    }
  }

  el.previewBtn.addEventListener('click', loadPreview);
  el.previewPlay.addEventListener('click', playInlinePreview);
  el.previewThumb.addEventListener('click', playInlinePreview);
  el.previewOpen.addEventListener('click', openPreviewExternal);
  el.url.addEventListener('change', () => { clearTimeout(previewTimer); previewTimer = setTimeout(loadPreview, 100); });
  el.url.addEventListener('paste', () => { clearTimeout(previewTimer); previewTimer = setTimeout(loadPreview, 200); });

  // ---------------------------------------------------------------
  // Formato: áudio (MP3) vs vídeo+áudio (MP4)
  // ---------------------------------------------------------------
  function syncFolderToFormat() {
    const saveToHolyrics = el.saveHolyrics.checked;
    if (saveToHolyrics) {
      // will be resolved on download; show hint
      el.folder.value = '(pasta do Holyrics)';
      el.folder.disabled = true;
      el.folderBtn.disabled = true;
    } else {
      el.folder.disabled = false;
      el.folderBtn.disabled = false;
      el.folder.value = currentFolder() || '';
    }
    el.holyricsKind.textContent = format === 'video' ? 'vídeo' : 'áudio';
  }

  function setFormat(f) {
    format = f;
    const isVideo = f === 'video';

    el.fmtAudio.classList.toggle('active', !isVideo);
    el.fmtVideo.classList.toggle('active', isVideo);

    let firstVisible = null;
    for (const opt of el.quality.options) {
      const show = opt.dataset.which === f;
      opt.hidden = !show;
      opt.disabled = !show;
      if (show && opt.selected) firstVisible = opt;
    }
    if (!firstVisible) {
      for (const opt of el.quality.options) {
        if (opt.dataset.which === f) { opt.selected = true; break; }
      }
    }

    if (isVideo) {
      el.qualityLabel.textContent = 'Resolução do vídeo';
      el.qualityHint.textContent = 'Baixa em MP4 (H.264 + AAC) para máxima compatibilidade com Holyrics e projetores. 1080p recomendado.';
      el.downloadLabel.textContent = 'Baixar vídeo em MP4';
    } else {
      el.qualityLabel.textContent = 'Qualidade do MP3';
      el.qualityHint.textContent = 'O MP3 preserva a qualidade máxima do áudio de origem do vídeo.';
      el.downloadLabel.textContent = 'Baixar e converter para MP3';
    }
    syncFolderToFormat();
  }

  el.fmtAudio.addEventListener('change', () => setFormat('audio'));
  el.fmtVideo.addEventListener('change', () => setFormat('video'));

  // ---------------------------------------------------------------
  // Holyrics
  // ---------------------------------------------------------------
  function setHolyricsVisible(visible) {
    el.holyricsRow.classList.toggle('hidden', !visible);
    syncFolderToFormat();
  }

  el.saveHolyrics.addEventListener('change', () => setHolyricsVisible(el.saveHolyrics.checked));

  async function detectHolyrics() {
    el.holyricsHint.textContent = 'Procurando instalação do Holyrics…';
    try {
      const res = await window.api.detectHolyrics();
      if (res && res.ok && res.found && res.base) {
        el.holyricsBase.value = res.base;
        const parts = [];
        if (res.audioFolder) parts.push('áudio: ' + res.audioFolder);
        if (res.videoFolder) parts.push('vídeo: ' + res.videoFolder);
        el.holyricsHint.textContent = parts.length
          ? 'Holyrics detectado. ' + parts.join(' | ')
          : 'Holyrics detectado em: ' + res.base + ' (subpastas serão criadas automaticamente).';
      } else {
        el.holyricsHint.textContent = 'Não encontrei o Holyrics automaticamente. Informe a pasta base (ex: C:\\Holyrics\\Holyrics).';
      }
    } catch (e) {
      el.holyricsHint.textContent = 'Erro ao detectar: ' + (e && e.message ? e.message : e);
    }
  }

  el.holyricsDetectBtn.addEventListener('click', detectHolyrics);
  el.holyricsPickBtn.addEventListener('click', async () => {
    const res = await window.api.chooseFolder({ title: 'Selecione a pasta base do Holyrics', defaultPath: el.holyricsBase.value || undefined });
    if (res.ok) {
      el.holyricsBase.value = res.folder;
      el.holyricsHint.textContent = 'Pasta do Holyrics definida: ' + res.folder;
    }
  });

  // ---------------------------------------------------------------
  // Estado do yt-dlp
  // ---------------------------------------------------------------
  function setYtdlpPill(ok, text) {
    el.statusPill.classList.toggle('ok', ok);
    el.statusPill.classList.toggle('bad', !ok);
    el.statusText.textContent = text;
  }

  async function refreshStatus() {
    const s = await window.api.getYtdlpStatus();
    if (s.installed) {
      setYtdlpPill(true, 'yt-dlp ' + (s.version || 'pronto'));
      el.setupBar.classList.add('hidden');
      el.setupBtn.hidden = false;
      el.setupBtn.textContent = 'Atualizar yt-dlp';
    } else {
      setYtdlpPill(false, s.error ? 'erro no yt-dlp' : 'a preparar…');
      el.setupBar.classList.remove('hidden');
      el.setupText.textContent = s.error || 'A preparar o yt-dlp…';
      el.setupBtn.hidden = false;
      el.setupBtn.textContent = 'Tentar de novo';
      el.setupBar.classList.toggle('error', !!s.error);
    }
  }

  window.api.on('ytdlp:phase', (p) => {
    el.setupBar.classList.remove('hidden', 'error');
    el.setupText.textContent = p.text;
    if (p.done) {
      el.setupProgress.style.width = '100%';
      setTimeout(() => { el.setupBar.classList.add('hidden'); refreshStatus(); }, 600);
    } else {
      const value = Math.max(4, p.progress || 0);
      el.setupProgress.style.width = value + '%';
      if (p.error) {
        el.setupBar.classList.add('error');
        el.setupBtn.hidden = false;
        el.setupBtn.textContent = 'Tentar de novo';
      }
    }
  });

  el.setupBtn.addEventListener('click', async () => {
    el.setupBtn.hidden = true;
    el.setupBar.classList.remove('error', 'hidden');
    el.setupText.textContent = 'A preparar o yt-dlp…';
    el.setupProgress.style.width = '4%';
    const res = await window.api.downloadYtdlp();
    if (!res.ok) {
      el.setupBar.classList.add('error');
      el.setupText.textContent = 'Falha: ' + res.error;
      el.setupBtn.hidden = false;
      el.setupBtn.textContent = 'Tentar de novo';
    } else {
      refreshStatus();
    }
  });

  // ---------------------------------------------------------------
  // Pasta de destino
  // ---------------------------------------------------------------
  async function initFolders() {
    audioFolder = await window.api.getDefaultFolder('audio');
    videoFolder = await window.api.getDefaultFolder('video');
    syncFolderToFormat();
  }

  el.folderBtn.addEventListener('click', async () => {
    const res = await window.api.chooseFolder({ defaultPath: currentFolder() || undefined });
    if (res.ok) {
      setCurrentFolder(res.folder);
      el.folder.value = res.folder;
    }
  });

  // ---------------------------------------------------------------
  // Clipboard / colar
  // ---------------------------------------------------------------
  el.pasteBtn.addEventListener('click', async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (text) {
        el.url.value = text.trim();
        el.url.focus();
        clearTimeout(previewTimer);
        previewTimer = setTimeout(loadPreview, 100);
      }
    } catch (_) {
      el.url.focus();
      el.url.select();
    }
  });

  // ---------------------------------------------------------------
  // Jobs
  // ---------------------------------------------------------------
  const jobs = new Map();

  function stateLabel(state) {
    switch (state) {
      case 'starting': return 'A iniciar';
      case 'downloading': return 'A baixar';
      case 'converting': return 'A converter';
      case 'done': return 'Concluído';
      case 'error': return 'Erro';
      case 'cancelling': return 'A cancelar…';
      case 'cancelled': return 'Cancelado';
      default: return state;
    }
  }

  function addJob(job) {
    el.empty.hidden = true;

    const li = document.createElement('li');
    li.className = 'job';
    li.dataset.id = job.id;

    const top = document.createElement('div');
    top.className = 'job-top';
    const title = document.createElement('span');
    title.className = 'job-title';
    title.textContent = job.currentFile || 'A obter informação…';
    const meta = document.createElement('div');
    meta.className = 'job-meta';
    const state = document.createElement('span');
    state.className = 'job-state state-' + (job.state === 'converting' ? 'converting' : job.state);
    state.textContent = stateLabel(job.state);
    const cancelBtn = document.createElement('button');
    cancelBtn.className = 'btn ghost small';
    cancelBtn.textContent = 'Cancelar';
    meta.append(state, cancelBtn);
    top.append(title, meta);

    const url = document.createElement('div');
    url.className = 'job-url';
    url.textContent = job.url;

    const progress = document.createElement('div');
    progress.className = 'progress';
    const bar = document.createElement('div');
    bar.className = 'bar';
    progress.append(bar);

    const info = document.createElement('div');
    info.className = 'job-info';
    const pct = document.createElement('span');
    const rate = document.createElement('span');
    pct.textContent = '0%';
    rate.textContent = '';
    info.append(pct, rate);

    const actions = document.createElement('div');
    actions.className = 'job-actions';
    const openBtn = document.createElement('button');
    openBtn.className = 'btn ghost small';
    openBtn.textContent = 'Abrir pasta';
    openBtn.hidden = true;
    const openFileBtn = document.createElement('button');
    openFileBtn.className = 'btn ghost small';
    openFileBtn.textContent = 'Abrir arquivo';
    openFileBtn.hidden = true;
    actions.append(openBtn, openFileBtn);

    const error = document.createElement('div');
    error.className = 'job-error';
    error.hidden = true;
    const saved = document.createElement('div');
    saved.className = 'job-saved';
    saved.hidden = true;
    const codec = document.createElement('div');
    codec.className = 'job-codec';
    codec.hidden = true;

    li.append(top, url, progress, info, actions, error, saved, codec);

    cancelBtn.addEventListener('click', () => {
      cancelBtn.disabled = true;
      window.api.cancelDownload(job.id);
    });

    openBtn.addEventListener('click', () => {
      const d = j.data.outdir || currentFolder();
      if (d) window.api.openFolder(d);
    });
    openFileBtn.addEventListener('click', () => {
      const name = (j.data.files && j.data.files[0]) || j.data.currentFile;
      const d = j.data.outdir;
      if (d && name) {
        const sep = d.includes('/') ? '/' : '\\';
        window.api.openFile(d.replace(/[\\\/]+$/, '') + sep + name);
      }
    });

    el.jobs.appendChild(li);

    const j = { li, bar, state, pct, rate, title, cancelBtn, openBtn, openFileBtn, error, saved, codec, progress, data: job };
    jobs.set(job.id, j);
    updateJob(job);
    updateClearBtn();
  }

  function updateJob(job) {
    const j = jobs.get(job.id);
    if (!j) return;
    j.data = { ...j.data, ...job };
    const current = job.currentFile || j.data.currentFile;

    switch (job.state) {
      case 'downloading':
        j.title.textContent = current || 'A obter informação…';
        j.bar.style.width = (job.percent || 0) + '%';
        j.state.textContent = stateLabel('downloading');
        j.rate.textContent = [job.speed, job.eta ? 'restam ' + job.eta : ''].filter(Boolean).join(' • ');
        j.pct.textContent = Math.round(job.percent || 0) + '%';
        j.progress.classList.remove('done', 'error');
        j.error.hidden = true;
        break;
      case 'converting':
        j.title.textContent = current || 'A converter…';
        j.bar.style.width = '100%';
        j.pct.textContent = '100%';
        j.rate.textContent = j.data.format === 'video' ? 'a processar vídeo/áudio (H.264/AAC)…' : 'a converter para MP3…';
        j.state.textContent = 'A converter';
        j.progress.classList.remove('done', 'error');
        break;
      case 'done':
        j.title.textContent = ((job.files && job.files[0]) || current || 'Concluído');
        j.bar.style.width = '100%';
        j.pct.textContent = '100%';
        j.rate.textContent = '';
        j.progress.classList.add('done');
        j.progress.classList.remove('error');
        j.openBtn.hidden = false;
        j.openFileBtn.hidden = false;
        j.cancelBtn.hidden = true;
        j.saved.hidden = false;
        j.saved.textContent = 'Guardado em: ' + (j.data.outdir || currentFolder() || '');
        j.state.textContent = 'Concluído';
        break;
      case 'error':
        j.title.textContent = current || 'Erro no download';
        j.progress.classList.add('error');
        j.bar.style.width = (job.percent || 0) + '%';
        j.error.hidden = false;
        j.error.textContent = job.errorMsg || 'Erro desconhecido.';
        j.cancelBtn.hidden = true;
        j.state.textContent = 'Erro';
        break;
      case 'cancelling':
      case 'cancelled':
        j.bar.style.width = (job.percent || 0) + '%';
        j.rate.textContent = '';
        j.pct.textContent = Math.round(job.percent || 0) + '%';
        j.state.textContent = stateLabel(job.state);
        j.cancelBtn.hidden = true;
        j.progress.classList.add('error');
        break;
    }

    const cls = job.state === 'converting' ? 'converting'
      : ['error', 'cancelled', 'cancelling'].includes(job.state) ? 'error'
      : job.state === 'done' ? 'done' : 'downloading';
    j.state.className = 'job-state state-' + cls;
  }

  function updateClearBtn() {
    let hasDone = false;
    for (const j of jobs.values()) {
      if (['done', 'error', 'cancelled'].includes(j.data.state)) hasDone = true;
    }
    el.clearBtn.hidden = !hasDone;
  }

  el.clearBtn.addEventListener('click', () => {
    for (const [id, j] of jobs) {
      if (['done', 'error', 'cancelled'].includes(j.data.state)) {
        j.li.remove();
        jobs.delete(id);
      }
    }
    updateClearBtn();
    el.empty.hidden = jobs.size > 0;
  });

  window.api.on('job:update', (job) => {
    updateJob(job);
    updateClearBtn();
  });

  window.api.on('job:codec', (payload) => {
    const j = jobs.get(payload.id);
    if (!j) return;
    j.codec.hidden = false;
    const info = payload.info;
    const compat = payload.compat;
    const parts = [];
    if (info) {
      if (info.videoCodec) parts.push(`Vídeo: ${info.videoCodec}${info.videoProfile ? ' ('+info.videoProfile+')' : ''}${info.width ? ` ${info.width}x${info.height}` : ''}`);
      if (info.audioCodec) parts.push(`Áudio: ${info.audioCodec}${info.audioChannels ? ` ${info.audioChannels}ch` : ''}`);
      if (info.container) parts.push(`Container: ${info.container}`);
    }
    const prefix = compat && compat.ok ? '✅ ' : '⚠️ ';
    j.codec.textContent = prefix + (parts.length ? parts.join(' • ') + ' — ' : '') + (compat ? compat.note : '');
    j.codec.classList.toggle('warn', !(compat && compat.ok));
    j.codec.classList.toggle('ok', !!(compat && compat.ok));
  });

  // ---------------------------------------------------------------
  // Início de download
  // ---------------------------------------------------------------
  async function startDownload() {
    const url = el.url.value.trim();
    if (!url) {
      el.url.focus();
      el.url.style.borderColor = 'var(--red)';
      setTimeout(() => (el.url.style.borderColor = ''), 1400);
      return;
    }
    el.downloadBtn.disabled = true;
    el.downloadBtn.querySelector('.btn-icon').textContent = '…';

    const saveToHolyrics = el.saveHolyrics.checked;
    const holyricsBase = el.holyricsBase.value.trim();
    if (saveToHolyrics && !holyricsBase) {
      showFormError('Informe a pasta base do Holyrics (ou clique em "Detectar").');
      el.downloadBtn.disabled = false;
      el.downloadBtn.querySelector('.btn-icon').textContent = '⬇';
      return;
    }

    const res = await window.api.startDownload({
      url,
      format,
      quality: el.quality.value,
      playlist: el.playlist.checked,
      outdir: saveToHolyrics ? null : currentFolder(),
      saveToHolyrics,
      holyricsBase: saveToHolyrics ? holyricsBase : null,
    });
    el.downloadBtn.disabled = false;
    el.downloadBtn.querySelector('.btn-icon').textContent = '⬇';

    if (!res.ok) {
      showFormError('Não foi possível iniciar o download: ' + res.error);
      return;
    }
    addJob(res.job);
    // Keep URL so user can download same in another format? Clear for now.
    // el.url.value = '';
    el.url.focus();
  }

  el.downloadBtn.addEventListener('click', startDownload);
  el.url.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') startDownload();
  });

  // ---------------------------------------------------------------
  // Atualizações via GitHub
  // ---------------------------------------------------------------
  function setUpdateStatus(text, kind = '') {
    el.updateStatus.textContent = text;
    el.updateStatus.className = 'update-badge' + (kind ? ' ' + kind : '');
  }

  function renderUpdateResult(res, silent) {
    updateFilePath = null;
    if (!res || !res.ok) {
      setUpdateStatus('erro ao verificar', 'bad');
      el.updateInfo.classList.add('hidden');
      if (!silent) showFormError('Não foi possível verificar atualização: ' + ((res && res.error) || 'erro desconhecido'));
      return;
    }

    updateData = res;

    if (!res.hasUpdate) {
      setUpdateStatus('atualizado', 'ok');
      el.updateInfo.classList.add('hidden');
      return;
    }

    setUpdateStatus('nova versão ' + res.latestVersion, 'warn');
    el.updateInfo.classList.remove('hidden');
    el.updateVersion.textContent = `Versão atual ${res.currentVersion} → ${res.latestVersion}`;
    el.updateNotes.textContent = (res.release.body || 'Sem notas de versão.').trim().slice(0, 1200);
    el.updateProgress.style.width = '0%';
    el.updateProgressText.textContent = res.asset ? ('Arquivo: ' + res.asset.name) : 'Nenhum instalador encontrado na release.';
    el.updatePath.textContent = '';
    el.updatePath.classList.add('hidden');
    el.updateAutoBtn.hidden = !res.asset;
    el.updateDownloadBtn.hidden = !res.asset;
    el.updateOpenFileBtn.hidden = true;
    el.updateInstallBtn.hidden = true;
  }

  async function checkUpdates(silent = false) {
    if (updateBusy) return;
    updateBusy = true;
    el.updateCheckBtn.disabled = true;
    if (!silent) setUpdateStatus('a verificar…');
    try {
      const res = await window.api.checkUpdates();
      renderUpdateResult(res, silent);
    } catch (e) {
      setUpdateStatus('erro', 'bad');
      if (!silent) showFormError('Erro ao verificar: ' + (e && e.message ? e.message : e));
    } finally {
      updateBusy = false;
      el.updateCheckBtn.disabled = false;
    }
  }

  async function downloadUpdate() {
    if (!updateData || !updateData.asset || updateBusy) return;
    updateBusy = true;
    el.updateDownloadBtn.disabled = true;
    el.updateProgress.style.width = '0%';
    el.updateProgressText.textContent = 'A baixar…';
    try {
      const res = await window.api.downloadUpdate(updateData.asset);
      if (!res || !res.ok) {
        el.updateProgressText.textContent = 'Falha: ' + ((res && res.error) || 'erro desconhecido');
        setUpdateStatus('falha no download', 'bad');
        return;
      }
      updateFilePath = res.path;
      el.updateProgress.style.width = '100%';
      el.updateProgressText.textContent = 'Baixado: ' + res.name;
      el.updatePath.textContent = 'Salvo em: ' + res.path;
      el.updatePath.classList.remove('hidden');
      el.updateOpenFileBtn.hidden = false;
      el.updateInstallBtn.hidden = false;
      setUpdateStatus('pronto para instalar', 'warn');
    } catch (e) {
      el.updateProgressText.textContent = 'Falha: ' + (e && e.message ? e.message : e);
    } finally {
      updateBusy = false;
      el.updateDownloadBtn.disabled = false;
    }
  }

  async function autoUpdate() {
    if (!updateData || !updateData.asset || updateBusy) return;
    updateBusy = true;
    el.updateAutoBtn.disabled = true;
    el.updateDownloadBtn.disabled = true;
    el.updateProgress.style.width = '0%';
    el.updateProgressText.textContent = 'A baixar atualização…';
    setUpdateStatus('a baixar…', 'warn');

    try {
      const dl = await window.api.downloadUpdate(updateData.asset);
      if (!dl || !dl.ok) {
        el.updateProgressText.textContent = 'Falha no download: ' + ((dl && dl.error) || 'erro desconhecido');
        setUpdateStatus('falha no download', 'bad');
        return;
      }

      updateFilePath = dl.path;
      el.updateProgress.style.width = '100%';
      el.updateProgressText.textContent = 'Instalando… o app será reiniciado.';
      el.updatePath.textContent = 'Arquivo: ' + dl.path;
      el.updatePath.classList.remove('hidden');
      setUpdateStatus('a instalar…', 'warn');

      const res = await window.api.installUpdateAuto(dl.path);
      if (!res || !res.ok) {
        el.updateProgressText.textContent = 'Falha ao instalar: ' + ((res && res.error) || 'erro desconhecido');
        setUpdateStatus('falha na instalação', 'bad');
      }
      // Se chegou aqui, o processo principal vai fechar o app e reiniciá-lo.
    } catch (e) {
      el.updateProgressText.textContent = 'Falha: ' + (e && e.message ? e.message : e);
      setUpdateStatus('erro', 'bad');
    } finally {
      updateBusy = false;
      el.updateAutoBtn.disabled = false;
      el.updateDownloadBtn.disabled = false;
    }
  }

  async function installUpdate() {
    if (!updateFilePath) return;
    const res = await window.api.installUpdate(updateFilePath);
    if (!res || !res.ok) {
      showFormError('Não foi possível abrir o instalador: ' + ((res && res.error) || 'erro desconhecido'));
      return;
    }
    setUpdateStatus('instalador aberto', 'ok');
    el.updateProgressText.textContent = 'Conclua a instalação e reinicie o app.';
  }

  el.updateCheckBtn.addEventListener('click', () => checkUpdates(false));
  el.updateAutoBtn.addEventListener('click', autoUpdate);
  el.updateDownloadBtn.addEventListener('click', downloadUpdate);
  el.updateOpenFileBtn.addEventListener('click', () => {
    if (updateFilePath) window.api.openFile(updateFilePath);
  });
  el.updateInstallBtn.addEventListener('click', installUpdate);

  function openUpdateSource() {
    const target = (updateData && updateData.release.htmlUrl)
      || 'https://github.com/eversonfranco-rgb/youtube-mp3/releases';
    window.api.openExternal(target);
  }
  el.updateSourceBtn.addEventListener('click', openUpdateSource);
  el.updateSiteBtn.addEventListener('click', openUpdateSource);

  window.api.on('update:progress', (p) => {
    const pct = Math.round(p.percent || 0);
    el.updateProgress.style.width = pct + '%';
    el.updateProgressText.textContent = `A baixar… ${pct}%`;
  });

  window.api.on('update:installing', () => {
    setUpdateStatus('a instalar…', 'warn');
    el.updateProgressText.textContent = 'Instalando… o app será reiniciado.';
  });

  // ---------------------------------------------------------------
  // Boot
  // ---------------------------------------------------------------
  (async function boot() {
    await refreshStatus();
    await initFolders();
    setFormat('audio');
    // Auto-detect Holyrics in background (non-blocking)
    detectHolyrics().catch(() => {});
    // Verificação silenciosa logo após abrir o app.
    setTimeout(() => checkUpdates(true), 4000);
  })();
})();
