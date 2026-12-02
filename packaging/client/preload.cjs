const {contextBridge,ipcRenderer}=require('electron');
contextBridge.exposeInMainWorld('sirePOS',Object.freeze({getConfig:()=>ipcRenderer.invoke('client:config'),connect:url=>ipcRenderer.invoke('client:connect',url),openSettings:url=>ipcRenderer.invoke('client:settings',url)}));
