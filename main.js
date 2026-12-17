const { app, BrowserWindow, ipcMain, dialog, shell } = require('electron');
const path = require('path');
const fs = require('fs');
const http = require('http');
const { spawn } = require('child_process');
const ffmpegStaticPath = require('ffmpeg-static');

// Dentro do pacote .asar, binários não podem ser executados diretamente;
// o electron-builder descompacta o ffmpeg para app.asar.unpacked.
function resolveFfmpegPath() {
  if (ffmpegStaticPath) {
    return ffmpegStaticPath.replace('app.asar', 'app.asar.unpacked');
  }
  return null;
}
const ffmpegPath = resolveFfmpegPath();
const ytdlp = require('./lib/ytdlp');
const { DownloadManager } = require('./lib/downloader');
const holyrics = require('./lib/holyrics');
const updater = require('./lib/updater');

let mainWindow = null;
let manager = null;
let previewServer = null;
let previewPort = 0;

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
};

// Servir o renderer em http://127.0.0.1 evita o erro 153 do player do YouTube,
// que rejeita origens file:// em muitos vídeos.
function startRendererServer() {
  return new Promise((resolve, reject) => {
    const root = path.join(__dirname, 'renderer');
    const server = http.createServer((req, res) => {
      let pathname;
      try {
        pathname = decodeURIComponent(new URL(req.url, 'http://127.0.0.1').pathname);
      } catch (_) {
        res.writeHead(400);
        return res.end('Bad request');
      }
      if (pathname === '/' || pathname === '') pathname = '/index.html';

      const filePath = path.normalize(path.join(root, pathname));
      const indexFile = path.join(root, 'index.html');
      if (filePath !== indexFile && !filePath.startsWith(root + path.sep)) {
        res.writeHead(403);
        return res.end('Forbidden');
      }

      fs.readFile(filePath, (err, data) => {
        if (err) {
          res.writeHead(404);
          return res.end('Not found');
        }
        res.writeHead(200, {
          'Content-Type': MIME_TYPES[path.extname(filePath).toLowerCase()] || 'application/octet-stream',
          'Cache-Control': 'no-store',
        });
        res.end(data);
      });
    });

    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      previewServer = server;
      previewPort = server.address().port;
      resolve(previewPort);
    });
  });
}

function closeRendererServer() {
  if (!previewServer) return;
  try { previewServer.close(); } catch (_) {}
  previewServer = null;
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 980,
    height: 820,
    minWidth: 700,
    minHeight: 620,
    backgroundColor: '#0d1219',
    title: 'YouTube → MP3 / MP4',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  mainWindow.setMenuBarVisibility(false);

  if (previewPort) {
    mainWindow.loadURL('http://127.0.0.1:' + previewPort + '/index.html');
  } else {
    mainWindow.loadFile(path.join(__dirname, 'renderer', 'index.html'));
  }

  mainWindow.webContents.setWindowOpenHandler(({ url: target }) => {
    if (/^https?:\/\//i.test(target)) shell.openExternal(target).catch(() => {});
    return { action: 'deny' };
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

function send(channel, data) {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send(channel, data);
  }
}

function defaultFolder(kind) {
  // kind: 'audio' | 'video'
  const base = path.join(app.getPath('downloads'), 'YouTube-MP3');
  return kind === 'video' ? path.join(base, 'Videos') : path.join(base, 'Audios');
}

async function getStatus() {
  let version = null;
  let error = null;
  if (ytdlp.isDownloaded()) {
    try {
      version = await ytdlp.getVersion();
    } catch (e) {
      error = e.message;
    }
  }
  return {
    installed: ytdlp.isDownloaded(),
    version,
    binaryPath: ytdlp.BIN_PATH(),
    ffmpeg: ffmpegPath || null,
    error,
  };
}

async function ensureYtdlp(silent = false) {
  if (ytdlp.isDownloaded()) {
    if (!silent) send('ytdlp:phase', { text: 'Binário do yt-dlp já está pronto.', done: true });
    return 'ok';
  }
  if (!silent) send('ytdlp:phase', { text: 'A instalar o yt-dlp incluído.', progress: 30 });
  if (ytdlp.installBundledBinary()) {
    let ver = '';
    try { ver = ' (' + (await ytdlp.getVersion()) + ')'; } catch (_) {}
    if (!silent) send('ytdlp:phase', { text: 'yt-dlp pronto' + ver, done: true, progress: 100 });
    return 'ok';
  }
  if (!silent) send('ytdlp:phase', { text: 'A descarregar o yt-dlp do GitHub.', progress: 0 });
  await ytdlp.downloadBinary({
    onProgress: (p) => {
      if (!silent) send('ytdlp:phase', { text: 'A descarregar o yt-dlp do GitHub.', progress: Math.round(p) });
    },
  });
  let ver = '';
  try { ver = ' (' + (await ytdlp.getVersion()) + ')'; } catch (_) {}
  if (!silent) send('ytdlp:phase', { text: 'yt-dlp pronto' + ver, done: true, progress: 100 });
  return 'ok';
}

// --- Preview / info via yt-dlp --dump-json ---
function fetchInfo(url) {
  return new Promise((resolve, reject) => {
    if (!url || !/^https?:\/\//i.test(url)) return reject(new Error('URL inválida.'));
    if (!ytdlp.isDownloaded()) return reject(new Error('yt-dlp não está pronto.'));
    const args = ['--dump-single-json', '--no-playlist', '--no-warnings', url];
    const child = spawn(ytdlp.BIN_PATH(), args, { windowsHide: true });
    let out = '';
    let err = '';
    child.stdout.on('data', (d) => { out += d; if (out.length > 5_000_000) child.kill(); });
    child.stderr.on('data', (d) => { err += d; });
    child.on('error', (e) => reject(e));
    child.on('close', (code) => {
      if (code !== 0) return reject(new Error((err || 'Falha ao obter informações.').trim().slice(0, 400)));
      try {
        const j = JSON.parse(out);
        resolve({
          id: j.id,
          title: j.title,
          channel: j.channel || j.uploader || '',
          duration: j.duration || 0,
          thumbnail: j.thumbnail || (j.thumbnails && j.thumbnails.length ? j.thumbnails[j.thumbnails.length - 1].url : ''),
          webpage_url: j.webpage_url || url,
        });
      } catch (e) {
        reject(new Error('Não foi possível ler as informações do vídeo.'));
      }
    });
  });
}

// --- ffprobe codec info for a file ---
function ffprobePath() {
  if (!ffmpegPath) return null;
  const dir = path.dirname(ffmpegPath);
  const name = process.platform === 'win32' ? 'ffprobe.exe' : 'ffprobe';
  const p = path.join(dir, name);
  try { if (fs.existsSync(p)) return p; } catch (_) {}
  // ffmpeg-static doesn't ship ffprobe; fall back to ffmpeg -i probe via stderr (limited)
  return null;
}

function probeFile(filePath) {
  return new Promise((resolve) => {
    if (!filePath || !fs.existsSync(filePath)) return resolve(null);
    const probe = ffprobePath();
    const finish = (info) => resolve(info);
    if (probe) {
      const args = ['-v', 'quiet', '-print_format', 'json', '-show_streams', '-show_format', filePath];
      const child = spawn(probe, args, { windowsHide: true });
      let out = '';
      child.stdout.on('data', (d) => { out += d; });
      child.on('error', () => finish(null));
      child.on('close', (code) => {
        if (code !== 0) return finish(null);
        try {
          const j = JSON.parse(out);
          const v = (j.streams || []).find((s) => s.codec_type === 'video');
          const a = (j.streams || []).find((s) => s.codec_type === 'audio');
          finish({
            container: (j.format && j.format.format_name) || '',
            videoCodec: v ? (v.codec_name || '') : '',
            videoProfile: v ? (v.profile || '') : '',
            width: v ? v.width : null,
            height: v ? v.height : null,
            audioCodec: a ? (a.codec_name || '') : '',
            audioChannels: a ? a.channels : null,
          });
        } catch (_) { finish(null); }
      });
      return;
    }
    // Fallback: parse ffmpeg -i output
    if (!ffmpegPath) return finish(null);
    const child = spawn(ffmpegPath, ['-i', filePath, '-hide_banner'], { windowsHide: true });
    let err = '';
    child.stderr.on('data', (d) => { err += d; if (err.length > 20000) child.kill(); });
    child.on('error', () => finish(null));
    child.on('close', () => {
      const v = err.match(/Video:\s*([a-zA-Z0-9_]+)[^,\n]*?(?:,\s*(\d{2,5})x(\d{2,5}))?/);
      const a = err.match(/Audio:\s*([a-zA-Z0-9_]+)/);
      if (!v && !a) return finish(null);
      finish({
        container: path.extname(filePath).replace('.', ''),
        videoCodec: v ? v[1] : '',
        videoProfile: '',
        width: v && v[2] ? parseInt(v[2], 10) : null,
        height: v && v[3] ? parseInt(v[3], 10) : null,
        audioCodec: a ? a[1] : '',
        audioChannels: null,
      });
    });
  });
}

function holyricsCompatibility(codecInfo) {
  if (!codecInfo) return { ok: true, note: 'Não foi possível verificar o codec (ffprobe indisponível).' };
  if (!codecInfo.videoCodec) {
    // audio only
    const a = (codecInfo.audioCodec || '').toLowerCase();
    const ok = ['mp3', 'aac', 'mp4a', 'm4a'].includes(a) || a === '';
    return { ok, note: ok ? `Áudio ${a || 'desconhecido'} — compatível.` : `Áudio ${a} pode não ser compatível com o Holyrics.` };
  }
  const v = (codecInfo.videoCodec || '').toLowerCase();
  const a = (codecInfo.audioCodec || '').toLowerCase();
  const videoOk = ['h264', 'avc', 'avc1'].includes(v);
  const audioOk = ['aac', 'mp4a', 'mp3'].includes(a) || a === '';
  if (videoOk && audioOk) return { ok: true, note: `Compatível com Holyrics (vídeo ${v}, áudio ${a}).` };
  const parts = [];
  if (!videoOk) parts.push(`vídeo ${v || 'desconhecido'} (recomendado H.264)`);
  if (!audioOk) parts.push(`áudio ${a || 'desconhecido'} (recomendado AAC)`);
  return { ok: false, note: `Atenção: ${parts.join('; ')}. Pode não tocar no Holyrics.` };
}

app.whenReady().then(async () => {
  try {
    await startRendererServer();
  } catch (err) {
    console.error('Servidor local do renderer falhou:', err.message);
  }

  try {
    await ensureYtdlp();
  } catch (err) {
    send('ytdlp:phase', { text: 'Falha a preparar o yt-dlp: ' + err.message, error: true });
  }

  manager = new DownloadManager({
    ytdlpPath: ytdlp.BIN_PATH(),
    ffmpegPath: ffmpegPath || null,
    onEvent: (channel, data) => send(channel, data),
  });

  // Expose post-download probe by wrapping events
  const originalOnEvent = manager.onEvent;
  manager.onEvent = async (channel, data) => {
    originalOnEvent(channel, data);
    if (channel === 'job:update' && data && data.state === 'done') {
      // Try to probe the downloaded file
      try {
        const outdir = data.outdir;
        const name = (data.files && data.files[0]) || data.currentFile;
        if (outdir && name) {
          const full = path.join(outdir, name);
          const info = await probeFile(full);
          const compat = holyricsCompatibility(info);
          send('job:codec', { id: data.id, info, compat, file: full });
        }
      } catch (_) {}
    }
  };

  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

ipcMain.handle('ytdlp:status', async () => getStatus());
ipcMain.handle('ytdlp:download', async () => {
  try {
    await ensureYtdlp();
    return { ok: true, status: await getStatus() };
  } catch (err) {
    return { ok: false, error: err.message };
  }
});

ipcMain.handle('holyrics:detect', async () => {
  try {
    return { ok: true, ...holyrics.detectHolyrics() };
  } catch (err) {
    return { ok: false, error: err.message };
  }
});

ipcMain.handle('holyrics:ensureTarget', async (_e, { base, kind }) => {
  try {
    const target = holyrics.resolveTarget(base, kind);
    return { ok: true, folder: target };
  } catch (err) {
    return { ok: false, error: err.message };
  }
});

ipcMain.handle('preview:fetch', async (_e, url) => {
  try {
    // Make sure yt-dlp is ready
    if (!ytdlp.isDownloaded()) await ensureYtdlp(true);
    const info = await fetchInfo(url);
    return { ok: true, info };
  } catch (err) {
    return { ok: false, error: err.message };
  }
});

ipcMain.handle('download:start', async (_e, opts) => {
  try {
    if (!ytdlp.isDownloaded()) await ensureYtdlp(true);
    const kind = opts.format === 'video' ? 'video' : 'audio';
    let outdir = opts.outdir;
    if (opts.saveToHolyrics && opts.holyricsBase) {
      outdir = holyrics.resolveTarget(opts.holyricsBase, kind);
    }
    if (!outdir) outdir = defaultFolder(kind);
    fs.mkdirSync(outdir, { recursive: true });
    const job = manager.start({ ...opts, outdir });
    // attach outdir for later probe
    job.outdir = outdir;
    const stored = manager.jobs.get(job.id);
    if (stored) stored.outdir = outdir;
    return { ok: true, job: { ...job, outdir } };
  } catch (err) {
    return { ok: false, error: err.message };
  }
});

ipcMain.handle('download:cancel', (_e, id) => manager.cancel(id));

ipcMain.handle('dialog:folder', async (_e, opts = {}) => {
  const res = await dialog.showOpenDialog(mainWindow, {
    title: opts.title || 'Pasta onde ficarão os ficheiros',
    properties: ['openDirectory', 'createDirectory'],
    defaultPath: opts.defaultPath || defaultFolder('audio'),
  });
  if (res.canceled || !res.filePaths.length) return { ok: false };
  return { ok: true, folder: res.filePaths[0] };
});

ipcMain.handle('app:folder', (_e, kind = 'audio') => {
  const def = defaultFolder(kind);
  fs.mkdirSync(def, { recursive: true });
  return def;
});

ipcMain.handle('app:open-folder', async (_e, folder) => {
  if (!folder || !fs.existsSync(folder)) return { ok: false, error: 'Pasta não encontrada.' };
  const err = await shell.openPath(folder);
  return err ? { ok: false, error: err } : { ok: true };
});

ipcMain.handle('app:open-file', async (_e, filePath) => {
  if (!filePath || !fs.existsSync(filePath)) return { ok: false, error: 'Arquivo não encontrado.' };
  const err = await shell.openPath(filePath);
  return err ? { ok: false, error: err } : { ok: true };
});

// -------------------- Atualizações via GitHub --------------------
ipcMain.handle('update:config:get', () => {
  try {
    return { ok: true, repo: updater.getRepo(app.getPath('userData')) };
  } catch (err) {
    return { ok: false, error: err.message };
  }
});

ipcMain.handle('update:config:set', (_e, repo) => {
  try {
    return { ok: true, repo: updater.setRepo(app.getPath('userData'), repo) };
  } catch (err) {
    return { ok: false, error: err.message };
  }
});

ipcMain.handle('update:check', async () => {
  try {
    const result = await updater.check(app.getPath('userData'), app.getVersion());
    return { ok: true, ...result };
  } catch (err) {
    return { ok: false, error: err.message };
  }
});

ipcMain.handle('update:download', async (_e, asset) => {
  try {
    const file = await updater.download(app.getPath('userData'), asset, (p) => {
      send('update:progress', p);
    });
    return { ok: true, ...file };
  } catch (err) {
    return { ok: false, error: err.message };
  }
});

ipcMain.handle('update:install', async (_e, filePath) => {
  if (!filePath || !fs.existsSync(filePath)) return { ok: false, error: 'Arquivo de atualização não encontrado.' };
  try {
    const err = await shell.openPath(filePath);
    return err ? { ok: false, error: err } : { ok: true };
  } catch (err) {
    return { ok: false, error: err.message };
  }
});

// Download + instalação silenciosa (NSIS /S) + relançamento do app.
ipcMain.handle('update:install-auto', async (_e, filePath) => {
  if (!filePath || !fs.existsSync(filePath)) return { ok: false, error: 'Arquivo de atualização não encontrado.' };
  try {
    const mode = /setup/i.test(path.basename(filePath)) ? 'setup' : 'portable';
    const updatesDir = path.join(app.getPath('userData'), 'updates');
    fs.mkdirSync(updatesDir, { recursive: true });
    const scriptPath = path.join(updatesDir, 'install-relaunch.ps1');

    const script = [
      'param([string]$Installer, [string]$Exe, [string]$Mode)',
      'Start-Sleep -Milliseconds 1500',
      'if ($Mode -eq "setup") {',
      '  Start-Process -FilePath $Installer -ArgumentList "/S" -PassThru -Wait',
      '  Start-Sleep -Seconds 2',
      '  if (Test-Path $Exe) { Start-Process -FilePath $Exe }',
      '} else {',
      '  Start-Process -FilePath $Installer',
      '}',
    ].join('\r\n');
    fs.writeFileSync(scriptPath, script, 'utf8');

    const child = spawn('powershell.exe', [
      '-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', scriptPath,
      '-Installer', filePath,
      '-Exe', process.execPath,
      '-Mode', mode,
    ], { detached: true, windowsHide: true, stdio: 'ignore' });
    child.unref();

    send('update:installing', { filePath, mode });
    setTimeout(() => app.quit(), 800);

    return { ok: true, started: true, mode };
  } catch (err) {
    return { ok: false, error: err.message };
  }
});

ipcMain.handle('app:open-external', async (_e, target) => {
  if (typeof target !== 'string' || !/^https?:\/\//i.test(target)) {
    return { ok: false, error: 'Link inválido.' };
  }
  try {
    const err = await shell.openExternal(target);
    return err ? { ok: false, error: err } : { ok: true };
  } catch (err) {
    return { ok: false, error: err.message };
  }
});

app.on('window-all-closed', () => {
  if (manager) manager.cancelAll();
  closeRendererServer();
  if (process.platform !== 'darwin') app.quit();
});

app.on('before-quit', () => {
  if (manager) manager.cancelAll();
  closeRendererServer();
});
