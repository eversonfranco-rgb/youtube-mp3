const path = require('path');
const fs = require('fs');
const os = require('os');

function candidateRoots() {
  const home = os.homedir();
  return [
    'C:\\Holyrics\\Holyrics',
    'C:\\Holyrics',
    path.join(home, 'Holyrics', 'Holyrics'),
    path.join(home, 'Holyrics'),
    path.join(home, 'Documents', 'Holyrics'),
    path.join(home, 'AppData', 'Local', 'Holyrics'),
  ];
}

function existsDir(p) {
  try { return fs.statSync(p).isDirectory(); } catch { return false; }
}

function findHolyricsBase() {
  for (const root of candidateRoots()) {
    if (existsDir(root)) return root;
  }
  return null;
}

function resolveMediaFolders(base) {
  if (!base) return { base: null, audio: null, video: null, image: null };
  // Known Holyrics layouts (varies by version)
  const audioCandidates = [
    path.join(base, 'files', 'media', 'audio'),
    path.join(base, 'files', 'audios'),
    path.join(base, 'media', 'audio'),
    path.join(base, 'audios'),
    path.join(base, 'audio'),
  ];
  const videoCandidates = [
    path.join(base, 'files', 'media', 'video'),
    path.join(base, 'files', 'videos'),
    path.join(base, 'media', 'video'),
    path.join(base, 'videos'),
    path.join(base, 'video'),
  ];
  const pick = (list) => list.find(existsDir) || null;
  return {
    base,
    audio: pick(audioCandidates),
    video: pick(videoCandidates),
  };
}

function detectHolyrics() {
  const base = findHolyricsBase();
  const media = resolveMediaFolders(base);
  return {
    found: !!base,
    base,
    audioFolder: media.audio,
    videoFolder: media.video,
  };
}

function ensureDir(p) {
  fs.mkdirSync(p, { recursive: true });
  return p;
}

// Given a base (user selected) return/create the right media subfolder.
function resolveTarget(base, kind /* 'audio'|'video' */) {
  const media = resolveMediaFolders(base);
  const existing = kind === 'video' ? media.video : media.audio;
  if (existing) return existing;
  // Create a sensible default inside the chosen base
  const preferred = kind === 'video'
    ? path.join(base, 'files', 'media', 'video')
    : path.join(base, 'files', 'media', 'audio');
  return ensureDir(preferred);
}

module.exports = { detectHolyrics, resolveTarget, ensureDir };
