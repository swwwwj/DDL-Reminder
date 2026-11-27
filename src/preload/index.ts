import { contextBridge, ipcRenderer } from 'electron';
import type { DesktopApi, ViewState } from '../shared/model';

const api: DesktopApi = {
  getState: () => ipcRenderer.invoke('state:get'),
  saveTask: (input, id) => ipcRenderer.invoke('task:save', input, id),
  completeTask: (id, completed) => ipcRenderer.invoke('task:complete', id, completed),
  deleteTask: (id) => ipcRenderer.invoke('task:delete', id),
  saveSource: (input, id) => ipcRenderer.invoke('source:save', input, id),
  deleteSource: (id) => ipcRenderer.invoke('source:delete', id),
  openSource: (id) => ipcRenderer.invoke('source:open', id),
  captureSource: () => ipcRenderer.invoke('source:capture'),
  sync: () => ipcRenderer.invoke('source:sync'),
  setPreferences: (input) => ipcRenderer.invoke('preferences:set', input),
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
  onSync: (listener) => {
    const handler = (_event: Electron.IpcRendererEvent, value: boolean) => listener(value);
    ipcRenderer.on('sync:changed', handler);
    return () => {
      ipcRenderer.removeListener('sync:changed', handler);
    };
  },
};
contextBridge.exposeInMainWorld('desktop', api);
