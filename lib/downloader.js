// Gerencia os downloads: spawn do yt-dlp, parsing do progresso, cancelamento.
const path = require('path');
const { spawn, execFile } = require('child_process');

// Presets de qualidade do MP3 (yt-dlp usa o melhor áudio disponível como fonte).
const PRESETS = {
  '320': ['--audio-quality', '320K'],
  'v0':  ['--audio-quality', '0'],    // V0 ~ 245 kbps médio
  '256': ['--audio-quality', '256K'],
  '192': ['--audio-quality', '192K'],
  '128': ['--audio-quality', '128K'],
};

// Resoluções disponíveis para vídeo+áudio em MP4.
// Priorizamos H.264 (avc1) + AAC/m4a para máxima compatibilidade (Holyrics, Windows Media Player, projetores).
// Fallback para qualquer codec se não houver H.264 disponível, mas forçamos saída em MP4 com áudio AAC.
function videoFormatArgs(maxHeight) {
  const h = String(maxHeight);
  // 1) H.264 video + AAC audio (ideal, sem recodificação de vídeo)
  // 2) H.264 video + qualquer áudio (áudio será recodificado para AAC no merge)
  // 3) Qualquer vídeo + qualquer áudio dentro da resolução
  // 4) Fallback geral
  const fmt = [
    `bv*[height<=${h}][vcodec^=avc1]+ba[acodec^=mp4a]/bv*[height<=${h}][vcodec^=avc]+ba[ext=m4a]`,
    `bv*[height<=${h}][vcodec^=avc]+ba`,
    `bv*[height<=${h}]+ba[acodec^=mp4a]`,
    `bv*[height<=${h}]+ba`,
    `b[height<=${h}][vcodec^=avc]`,
    `b[height<=${h}]`,
    'bv*+ba/b',
  ].join('/');
  return ['-f', fmt];
}

class DownloadManager {
  constructor({ ytdlpPath, ffmpegPath, onEvent }) {
    this.ytdlpPath = ytdlpPath;
    this.ffmpegPath = ffmpegPath;
    this.onEvent = onEvent || (() => {});
    this.jobs = new Map();
    this._n = 0;
  }

  emit(channel, data) {
    this.onEvent(channel, data);
  }

  start(opts) {
    const { url, format = 'audio', quality = '320', outdir, playlist } = opts;
    if (!url || !outdir) throw new Error('URL e pasta de destino são obrigatórios.');
    if (format !== 'video' && format !== 'audio') throw new Error('Formato inválido.');

    const id = 'job-' + (++this._n) + '-' + Date.now().toString(36);
    const job = {
      id,
      url,
      format,
      outdir,
      state: 'starting',      // starting | downloading | converting | done | error | cancelled
      percent: 0,
      speed: '',
      eta: '',
      currentFile: '',
      files: [],
      cancelled: false,
      child: null,
    };
    this.jobs.set(id, job);
    this.emit('job:update', this.serialize(job));

    const isVideo = format === 'video';
    const args = [
      '-N', '1',
      '--newline',
      '--no-mtime',
      '--progress',
      '--windows-filenames',
    ];
    if (isVideo) {
      const preset = videoFormatArgs(quality || '1080');
      args.push(...preset);
      args.push('--merge-output-format', 'mp4');
      args.push('--remux-video', 'mp4');
      // Garante áudio AAC e faststart para compatibilidade máxima (Holyrics/Windows/projetores).
      // -c:v copy evita recodificar o vídeo (rápido); -c:a aac garante áudio compatível.
      args.push('--postprocessor-args', 'Merger:-c:v copy -c:a aac -b:a 192k -movflags +faststart');
      args.push('--postprocessor-args', 'VideoRemuxer:-c:v copy -c:a aac -b:a 192k -movflags +faststart');
    } else {
      args.push('-f', 'bestaudio/best');
      args.push('-x');
      args.push('--audio-format', 'mp3');
      if (PRESETS[quality]) args.push(...PRESETS[quality]);
    }
    if (this.ffmpegPath) args.push('--ffmpeg-location', path.dirname(this.ffmpegPath));
    if (!playlist) args.push('--no-playlist');
    args.push('-o', path.join(outdir, '%(title)s.%(ext)s'));
    args.push(url);

    let child;
    try {
      child = spawn(this.ytdlpPath, args, { windowsHide: true });
    } catch (err) {
      this.fail(job, 'Não foi possível iniciar o yt-dlp: ' + err.message);
      return this.serialize(job);
    }
    job.child = child;
    job.state = 'downloading';
    this.emit('job:update', this.serialize(job));

    child.stdout.on('data', (buf) => this.parseLine(job, buf.toString()));
    child.stderr.on('data', (buf) => this.parseLine(job, buf.toString()));
    child.on('error', (err) => this.fail(job, err.message));
    child.on('close', (code) => {
      if (job.cancelled) {
        this.emit('job:update', { ...this.serialize(job), state: 'cancelled' });
        this.jobs.delete(id);
        return;
      }
      if (code === 0) {
        job.state = 'done';
        this.emit('job:update', this.serialize(job));
        this.jobs.delete(id);
      } else {
        this.fail(job, job.errorMsg || 'O yt-dlp terminou com erro (código ' + code + ').');
      }
    });

    return this.serialize(job);
  }

  parseLine(job, chunk) {
    const lines = chunk.split(/\r?\n/);
    for (const raw of lines) {
      if (job.cancelled) return;
      const line = raw.trim();
      if (!line) continue;

      if (line.startsWith('[Merger]') || line.startsWith('[VideoRemuxer]')) {
        job.state = 'converting';
        const dest = line.match(/Merging formats into "(.+)"$/) || line.match(/Remuxing video from \S+ to \S+; Destination: (.+)$/);
        if (dest) {
          const name = path.basename(dest[1].trim().replace(/"$/, ''));
          if (!job.files.includes(name)) job.files.push(name);
          job.currentFile = name;
        }
        this.emit('job:update', this.serialize(job));
        continue;
      }

      if (line.startsWith('[download]') && line.includes('%')) {
        const m = line.match(/\[download\]\s+([\d.]+)%\s+of\s+~?[\d.]+[KMG]?i?B\s+(at\s+[\d.]+\s?[KMG]?i?B\/s)?\s*(ETA\s+\S+)?/);
        if (m) {
          job.percent = Math.min(100, parseFloat(m[1]) || 0);
          job.speed = (m[2] ? m[2].replace('at ', '') : '').trim();
          job.eta = (m[3] ? m[3].replace('ETA ', '') : '').trim();
          job.state = 'downloading';
          this.emit('job:update', this.serialize(job));
        }
        continue;
      }

      if (line.startsWith('[ExtractAudio]')) {
        job.state = 'converting';
        const dest = line.match(/Destination:\s*(.+)$/);
        if (dest) {
          const name = path.basename(dest[1].trim());
          if (!job.files.includes(name)) job.files.push(name);
          job.currentFile = name;
        }
        this.emit('job:update', this.serialize(job));
        continue;
      }

      if (line.startsWith('[download] Destination:')) {
        job.currentFile = path.basename(line.replace('[download] Destination:', '').trim());
        this.emit('job:update', this.serialize(job));
        continue;
      }

      // Captura nome final já pronto
      if (line.includes('has already been downloaded')) {
        const m = line.match(/\[download\]\s+(.+)\s+has already been downloaded/);
        if (m) {
          const name = path.basename(m[1].trim());
          job.currentFile = name;
          if (!job.files.includes(name)) job.files.push(name);
        }
        continue;
      }

      if (line.startsWith('ERROR:')) {
        job.errorMsg = line.replace(/^ERROR:\s*/, '').slice(0, 400);
        this.emit('job:update', this.serialize(job));
        continue;
      }
    }
  }

  fail(job, message) {
    job.state = 'error';
    job.errorMsg = message;
    this.emit('job:update', this.serialize(job));
    this.jobs.delete(job.id);
  }

  cancel(id) {
    const job = this.jobs.get(id);
    if (!job || !job.child) return false;
    job.cancelled = true;
    job.state = 'cancelling';
    this.emit('job:update', this.serialize(job));
    const pid = job.child.pid;
    if (process.platform === 'win32') {
      execFile('taskkill', ['/PID', String(pid), '/T', '/F'], { windowsHide: true }, () => {});
    } else {
      try { process.kill(-pid, 'SIGKILL'); } catch (_) { try { job.child.kill('SIGKILL'); } catch (__) {} }
    }
    return true;
  }

  cancelAll() {
    for (const id of this.jobs.keys()) this.cancel(id);
  }

  serialize(job) {
    return {
      id: job.id,
      url: job.url,
      format: job.format,
      outdir: job.outdir,
      state: job.state,
      percent: job.percent,
      speed: job.speed,
      eta: job.eta,
      currentFile: job.currentFile,
      files: job.files,
      errorMsg: job.errorMsg,
    };
  }
}

module.exports = { DownloadManager, PRESETS, videoFormatArgs };
