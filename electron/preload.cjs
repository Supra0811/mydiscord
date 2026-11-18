const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('electronAPI', {
  setUnreadCount: count => {
    ipcRenderer.send('set-unread-count', Number(count) || 0);
  },
});