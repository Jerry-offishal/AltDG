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

  // messagerie
  sendMessage: (opts) => ipcRenderer.invoke('message:send', opts),
  getComposeState: () => ipcRenderer.invoke('compose:state'),
  openCompose: (toId) => ipcRenderer.send('compose:open', toId || null),
  closeCompose: () => ipcRenderer.send('compose:close'),
  resizeToast: (height) => ipcRenderer.send('toast:resize', height),
  replyTo: (memberId) => ipcRenderer.send('toast:reply', memberId),

  onDiscovery: on('discovery:update'),
  onStatus: on('session:status'),
  onMembers: on('session:members'),
  onAlert: on('session:alert'),
  onAck: on('session:ack'),
  onEnded: on('session:ended'),
  onAlertShow: on('alert:show'),
  onUpdate: on('update:state'),
  onMessage: on('session:message'),
  onComposeState: on('compose:state'),
  onComposeMembers: on('compose:members'),
  onToastAdd: on('toast:add'),
});
