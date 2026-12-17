// Atualizações via GitHub Releases (API pública, sem token necessário).
const path = require('path');
const fs = require('fs');

const DEFAULT_REPO = 'eversonfranco-rgb/youtube-mp3';
const USER_AGENT = 'YouTube-MP3-Updater';
const API_ROOT = 'https://api.github.com';

function normalizeRepo(input) {
  if (!input) return '';
  const s = String(input).trim();
  let m = s.match(/github\.com\/([\w.-]+)\/([\w.-]+?)(?:\.git)?(?:\/|$)/i);
  if (m) return `${m[1]}/${m[2]}`;
  m = s.match(/^([\w.-]+)\/([\w.-]+)$/);
  return m ? `${m[1]}/${m[2]}` : '';
}

function configFile(userDataDir) {
  return path.join(userDataDir, 'update-config.json');
}

function getRepo(userDataDir) {
  try {
    const raw = fs.readFileSync(configFile(userDataDir), 'utf8');
    const parsed = JSON.parse(raw);
    return normalizeRepo(parsed.repo) || DEFAULT_REPO;
  } catch (_) {
    return DEFAULT_REPO;
  }
}

function setRepo(userDataDir, input) {
  const repo = normalizeRepo(input);
  if (!repo) throw new Error('Informe owner/repo ou a URL do repositório.');
  fs.mkdirSync(userDataDir, { recursive: true });
  fs.writeFileSync(configFile(userDataDir), JSON.stringify({ repo }, null, 2), 'utf8');
  return repo;
}

function compareVersions(a, b) {
  const parse = (v) => String(v || '0')
    .replace(/^v/i, '')
    .split(/[^0-9]+/)
    .filter(Boolean)
    .map((n) => parseInt(n, 10) || 0);
  const x = parse(a);
  const y = parse(b);
  const len = Math.max(x.length, y.length);
  for (let i = 0; i < len; i++) {
    const xi = x[i] || 0;
    const yi = y[i] || 0;
    if (xi > yi) return 1;
    if (xi < yi) return -1;
  }
  return 0;
}

function versionFromTag(tag) {
  return String(tag || '').replace(/^v/i, '').trim();
}

function pickAsset(release) {
  const assets = (release && release.assets) || [];
  return assets.find((a) => /setup.*\.exe$/i.test(a.name))
    || assets.find((a) => /portable.*\.exe$/i.test(a.name))
    || assets.find((a) => /\.exe$/i.test(a.name))
    || null;
}

async function check(userDataDir, currentVersion) {
  const repo = getRepo(userDataDir);
  const res = await fetch(`${API_ROOT}/repos/${repo}/releases/latest`, {
    headers: {
      'User-Agent': USER_AGENT,
      Accept: 'application/vnd.github+json',
    },
  });

  if (res.status === 404) throw new Error('Nenhuma release publicada neste repositório ainda.');
  if (!res.ok) throw new Error('GitHub respondeu HTTP ' + res.status + '.');

  const release = await res.json();
  const latestVersion = versionFromTag(release.tag_name);
  const asset = pickAsset(release);

  return {
    repo,
    currentVersion: String(currentVersion || ''),
    latestVersion,
    hasUpdate: !!latestVersion && compareVersions(latestVersion, currentVersion) > 0,
    release: {
      tag: release.tag_name,
      name: release.name || release.tag_name,
      body: release.body || '',
      htmlUrl: release.html_url,
      publishedAt: release.published_at,
    },
    asset: asset ? {
      name: asset.name,
      size: asset.size || 0,
      url: asset.browser_download_url,
    } : null,
  };
}

async function download(userDataDir, asset, onProgress) {
  if (!asset || !asset.url || !asset.name) throw new Error('Asset de atualização inválido.');
  if (!/^https:\/\/github\.com\//i.test(asset.url) && !/^https:\/\/objects\.githubusercontent\.com\//i.test(asset.url)) {
    throw new Error('URL de download inválida.');
  }

  const updatesDir = path.join(userDataDir, 'updates');
  fs.mkdirSync(updatesDir, { recursive: true });
  const safeName = path.basename(asset.name);
  const dest = path.join(updatesDir, safeName);
  const tmp = dest + '.tmp';

  const res = await fetch(asset.url, {
    redirect: 'follow',
    headers: { 'User-Agent': USER_AGENT },
  });
  if (!res.ok || !res.body) throw new Error('Falha ao baixar atualização (HTTP ' + res.status + ').');

  const total = parseInt(res.headers.get('content-length') || '0', 10) || asset.size || 0;
  const reader = res.body.getReader();
  let out = null;
  let received = 0;

  try {
    out = fs.createWriteStream(tmp);
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!out.write(value)) await new Promise((r) => out.once('drain', r));
      received += value.length;
      if (onProgress && total) onProgress({ percent: Math.min(100, (received / total) * 100), received, total });
    }
    out.end();
    await new Promise((resolve, reject) => {
      out.once('close', resolve);
      out.once('error', reject);
    });
    if (received < 100_000) throw new Error('Download da atualização ficou incompleto (' + received + ' bytes).');
    fs.renameSync(tmp, dest);
    if (onProgress) onProgress({ percent: 100, received, total: received });
    return { path: dest, name: safeName, size: received };
  } catch (err) {
    try { if (out && !out.destroyed) out.destroy(); } catch (_) {}
    try { fs.unlinkSync(tmp); } catch (_) {}
    throw err;
  }
}

module.exports = {
  DEFAULT_REPO,
  normalizeRepo,
  getRepo,
  setRepo,
  compareVersions,
  check,
  download,
};
