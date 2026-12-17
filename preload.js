const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('api', {
  getYtdlpStatus: () => ipcRenderer.invoke('ytdlp:status'),
  downloadYtdlp: () => ipcRenderer.invoke('ytdlp:download'),

  startDownload: (opts) => ipcRenderer.invoke('download:start', opts),
  cancelDownload: (id) => ipcRenderer.invoke('download:cancel', id),

  chooseFolder: (opts) => ipcRenderer.invoke('dialog:folder', opts),
  getDefaultFolder: (kind) => ipcRenderer.invoke('app:folder', kind),
  openFolder: (folder) => ipcRenderer.invoke('app:open-folder', folder),
  openFile: (filePath) => ipcRenderer.invoke('app:open-file', filePath),
  openExternal: (target) => ipcRenderer.invoke('app:open-external', target),

  detectHolyrics: () => ipcRenderer.invoke('holyrics:detect'),
  ensureHolyricsTarget: (base, kind) => ipcRenderer.invoke('holyrics:ensureTarget', { base, kind }),
  fetchPreview: (url) => ipcRenderer.invoke('preview:fetch', url),

  getUpdateRepo: () => ipcRenderer.invoke('update:config:get'),
  setUpdateRepo: (repo) => ipcRenderer.invoke('update:config:set', repo),
  checkUpdates: () => ipcRenderer.invoke('update:check'),
  downloadUpdate: (asset) => ipcRenderer.invoke('update:download', asset),
  installUpdate: (filePath) => ipcRenderer.invoke('update:install', filePath),
  installUpdateAuto: (filePath) => ipcRenderer.invoke('update:install-auto', filePath),

  // Subscrição de eventos vindos do processo principal.
  on: (channel, cb) => {
    const listener = (_event, data) => cb(data);
    ipcRenderer.on(channel, listener);
    return () => ipcRenderer.removeListener(channel, listener);
  },
});