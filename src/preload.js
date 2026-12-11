'use strict';

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('api', {
  getState: () => ipcRenderer.invoke('get-state'),
  nextWord: () => ipcRenderer.invoke('next-word'),
  rate: (word, rating) => ipcRenderer.invoke('rate', word, rating),
  getExamples: (word) => ipcRenderer.invoke('get-examples', word),
  getConfig: () => ipcRenderer.invoke('get-config'),
  updateConfig: (patch) => ipcRenderer.invoke('update-config', patch),
  openSettings: () => ipcRenderer.invoke('open-settings'),
  resetProgress: () => ipcRenderer.invoke('reset-progress'),
  hideCard: () => ipcRenderer.invoke('hide-card'),
  onWordPush: (callback) => ipcRenderer.on('word-push', (_event, payload) => callback(payload)),
  onConfigChanged: (callback) => ipcRenderer.on('config-changed', (_event, config) => callback(config))
});
