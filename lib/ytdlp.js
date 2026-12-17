// Gere o binário do yt-dlp, descarregado automaticamente do GitHub (repo oficial).
const { app } = require('electron');
const path = require('path');
const fs = require('fs');
const https = require('https');
const { spawn } = require('child_process');

// URL do "latest" aponta sempre para a release mais recente.
function assetName() {
  if (process.platform === 'win32') return 'yt-dlp.exe';
  if (process.platform === 'darwin') return process.arch === 'arm64' ? 'yt-dlp_macos' : 'yt-dlp_macos';
  return process.arch === 'x64' ? 'yt-dlp_linux' : 'yt-dlp_linux_arm64';
}

const BIN_DIR = () => path.join(app.getPath('userData'), 'bin');
const BIN_PATH = () => path.join(BIN_DIR(), assetName());
const RELEASE_URL = 'https://github.com/yt-dlp/yt-dlp/releases/latest/download/' + assetName();

// Binário incluído no instalador (fora do .asar para poder ser executado).
function BUNDLED_PATH() {
  const inApp = path.join(__dirname, '..', 'bin', assetName());
  return inApp.replace('app.asar', 'app.asar.unpacked');
}

// Copia o binário incluído no instalador para a pasta do utilizador,
// para que a aplicação funcione logo após a instalação, sem internet.
function installBundledBinary() {
  const bundled = BUNDLED_PATH();
  try {
    if (!fs.existsSync(bundled)) return false;
    const stat = fs.statSync(bundled);
    if (stat.size < 1_000_000) return false;
    fs.mkdirSync(BIN_DIR(), { recursive: true });
    fs.copyFileSync(bundled, BIN_PATH());
    return true;
  } catch {
    return false;
  }
}

// Descarrega o binário com progresso usando fetch (Node 18+), que segue redirects do GitHub.
function downloadBinary({ onProgress } = {}) {
  return new Promise(async (resolve, reject) => {
    fs.mkdirSync(BIN_DIR(), { recursive: true });
    const tmpPath = BIN_PATH() + '.tmp';
    let outStream = null;
    try {
      const res = await fetch(RELEASE_URL, { redirect: 'follow' });
      if (!res.ok || !res.body) {
        return reject(new Error('Falha no download do yt-dlp (HTTP ' + res.status + ')'));
      }
      const total = parseInt(res.headers.get('content-length') || '0', 10) || 0;
      const reader = res.body.getReader();
      outStream = fs.createWriteStream(tmpPath);
      let received = 0;
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        if (!outStream.write(value)) {
          await new Promise((r) => outStream.once('drain', r));
        }
        received += value.length;
        if (onProgress && total) onProgress(Math.min(100, (received / total) * 100));
      }
      outStream.end();
      await new Promise((r) => outStream.once('close', r));
      if (received < 1_000_000) {
        return reject(new Error('Download do yt-dlp ficou incompleto (' + received + ' bytes).'));
      }
      fs.renameSync(tmpPath, BIN_PATH());
      if (onProgress) onProgress(100);
      resolve(BIN_PATH());
    } catch (err) {
      try { fs.unlinkSync(tmpPath); } catch (_) {}
      reject(err);
    }
  });
}

function isDownloaded() {
  try {
    const s = fs.statSync(BIN_PATH());
    return s.size > 1_000_000;
  } catch {
    return false;
  }
}

// Pede a versão ao binário já instalado.
function getVersion() {
  return new Promise((resolve, reject) => {
    if (!isDownloaded()) return reject(new Error('yt-dlp não está instalado.'));
    const child = spawn(BIN_PATH(), ['--version'], { windowsHide: true });
    let out = '';
    let err = '';
    child.stdout.on('data', (d) => (out += d));
    child.stderr.on('data', (d) => (err += d));
    child.on('close', (code) => {
      if (code === 0) resolve(out.trim());
      else reject(new Error('yt-dlp --version falhou: ' + err.trim()));
    });
    child.on('error', reject);
  });
}

// Garante que há um binário utilizável; descarrega se for preciso.
async function ensureBinary({ onProgress } = {}) {
  if (!isDownloaded()) {
    // Primeiro usa o binário incluído no instalador; só descarrega se falhar.
    if (!installBundledBinary()) {
      await downloadBinary({ onProgress });
    }
  }
  if (onProgress) onProgress(100);
}

module.exports = {
  downloadBinary,
  ensureBinary,
  installBundledBinary,
  getVersion,
  isDownloaded,
  BIN_PATH,
  BIN_DIR,
  BUNDLED_PATH,
  RELEASE_URL,
};