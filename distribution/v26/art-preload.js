'use strict';
const {contextBridge,ipcRenderer}=require('electron');
contextBridge.exposeInMainWorld('artPip',{
 onFrame:fn=>ipcRenderer.on('dot-art:frame',(_e,frame)=>fn(frame)),
 onState:fn=>ipcRenderer.on('dot-art:state',(_e,state)=>fn(state)),
 command:(command,value)=>ipcRenderer.send('dot-art:command',command,value)
});
