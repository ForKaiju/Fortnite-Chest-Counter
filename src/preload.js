const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('electronAPI', {
  openOverlay: (type) => ipcRenderer.send('open-overlay', type),
  getConfig: () => ipcRenderer.invoke('get-config'),
  updateConfig: (patch) => ipcRenderer.invoke('update-config', patch),
  tunnelToggle: (on) => ipcRenderer.invoke('tunnel-toggle', on),
  tunnelState: () => ipcRenderer.invoke('tunnel-state'),
  onTunnelUrl: (cb) => ipcRenderer.on('tunnel-url', (e, url) => cb(url)),
  onTunnelState: (cb) => ipcRenderer.on('tunnel-state', (e, state) => cb(state)),
  updateState: () => ipcRenderer.invoke('update-state'),
  updateCheck: () => ipcRenderer.invoke('update-check'),
  updateInstall: () => ipcRenderer.invoke('update-install'),
  updateOpen: () => ipcRenderer.invoke('update-open'),
  onUpdateState: (cb) => ipcRenderer.on('update-state', (e, state) => cb(state)),
});
