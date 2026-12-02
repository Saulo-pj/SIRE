const {contextBridge}=require('electron');
contextBridge.exposeInMainWorld('sirePOS',Object.freeze({version:'2.1.0'}));
