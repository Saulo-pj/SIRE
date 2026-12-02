const {contextBridge,ipcRenderer}=require('electron');
contextBridge.exposeInMainWorld('serverApp',{status:()=>ipcRenderer.invoke('server:status'),open:view=>ipcRenderer.invoke('server:open',view),simulate:()=>ipcRenderer.invoke('server:simulate'),quit:()=>ipcRenderer.invoke('server:quit')});
