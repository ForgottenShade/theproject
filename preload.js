// Gives the page (which has no Node access) a small API for save files: list, write, read, remove.
// The files live in the user-data folder (see the save-file handlers in main.js and src/systems/Save.js).
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('saveFiles', {
  list: () => ipcRenderer.invoke('saves:list'),
  write: (name, text, meta) => ipcRenderer.invoke('saves:write', name, text, meta),
  read: (name) => ipcRenderer.invoke('saves:read', name),
  remove: (name) => ipcRenderer.invoke('saves:remove', name),
  dir: () => ipcRenderer.invoke('saves:dir'),
});
