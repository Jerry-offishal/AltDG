'use strict';
const { contextBridge, ipcRenderer } = require('electron');

const on = (channel) => (callback) => {
  const listener = (_event, data) => callback(data);
  ipcRenderer.on(channel, listener);
  return () => ipcRenderer.removeListener(channel, listener);
};

contextBridge.exposeInMainWorld('altdg', {
  getInfo: () => ipcRenderer.invoke('app:info'),
  createSession: (opts) => ipcRenderer.invoke('session:create', opts),
  joinSession: (opts) => ipcRenderer.invoke('session:join', opts),
  leaveSession: () => ipcRenderer.invoke('session:leave'),
  kick: (memberId) => ipcRenderer.invoke('session:kick', memberId),
  sendAlert: (note) => ipcRenderer.invoke('alert:send', note),
  setPrefs: (prefs) => ipcRenderer.invoke('prefs:set', prefs),
  dismissAlert: () => ipcRenderer.send('alert:dismiss'),
  installUpdate: () => ipcRenderer.send('update:install'),

  onDiscovery: on('discovery:update'),
  onStatus: on('session:status'),
  onMembers: on('session:members'),
  onAlert: on('session:alert'),
  onAck: on('session:ack'),
  onEnded: on('session:ended'),
  onAlertShow: on('alert:show'),
  onUpdate: on('update:state'),
});
