import { contextBridge, ipcRenderer } from 'electron';
import type { DesktopApi, SyncProgress, ViewState } from '../shared/model';

const api: DesktopApi = {
  getState: () => ipcRenderer.invoke('state:get'),
  saveTask: (input, id) => ipcRenderer.invoke('task:save', input, id),
  completeTask: (id, completed) => ipcRenderer.invoke('task:complete', id, completed),
  deleteTask: (id) => ipcRenderer.invoke('task:delete', id),
  openSource: (id) => ipcRenderer.invoke('source:open', id),
  sync: () => ipcRenderer.invoke('source:sync'),
  setPreferences: (input) => ipcRenderer.invoke('preferences:set', input),
  setMode: (mode) => ipcRenderer.invoke('window:mode', mode),
  setDialogOpen: (open) => ipcRenderer.invoke('window:dialog', open),
  exportData: () => ipcRenderer.invoke('data:export'),
  importData: () => ipcRenderer.invoke('data:import'),
  openTaskSource: (id) => ipcRenderer.invoke('task:source', id),
  windowAction: (action) => ipcRenderer.invoke('window:action', action),
  onState: (listener) => {
    const handler = (_event: Electron.IpcRendererEvent, state: ViewState) => listener(state);
    ipcRenderer.on('state:changed', handler);
    return () => {
      ipcRenderer.removeListener('state:changed', handler);
    };
  },
  onProgress: (listener) => {
    const handler = (_event: Electron.IpcRendererEvent, value: SyncProgress) => listener(value);
    ipcRenderer.on('sync:progress', handler);
    return () => {
      ipcRenderer.removeListener('sync:progress', handler);
    };
  },
  onSync: (listener) => {
    const handler = (_event: Electron.IpcRendererEvent, value: boolean) => listener(value);
    ipcRenderer.on('sync:changed', handler);
    return () => {
      ipcRenderer.removeListener('sync:changed', handler);
    };
  },
};
contextBridge.exposeInMainWorld('desktop', api);
