'use strict';
const {contextBridge,ipcRenderer}=require('electron');
contextBridge.exposeInMainWorld('mediaBridge',{
 onStart:fn=>ipcRenderer.on('dot-media:start',(_e,s)=>fn(s)),
 onCommand:fn=>ipcRenderer.on('dot-media:command',(_e,gen,name,value)=>fn(gen,name,value)),
 state:s=>ipcRenderer.send('dot-media:state',s)
});
