'use strict';
const {contextBridge,ipcRenderer}=require('electron');
contextBridge.exposeInMainWorld('dotWindow',{
 getAlwaysOnTop:()=>ipcRenderer.invoke('dot-window:get-pin'),
 setAlwaysOnTop:on=>ipcRenderer.invoke('dot-window:set-pin',on===true),
 getWindowMode:()=>ipcRenderer.invoke('dot-window:get-mode'),
 setCompactMode:(on,layout)=>ipcRenderer.invoke('dot-window:set-mode',on===true,layout==='split'?'split':'together'),
 startMedia:state=>ipcRenderer.invoke('dot-media:start',state),
 mediaCommand:(gen,name,value)=>ipcRenderer.send('dot-media:command',gen,name,value),
 setMediaBounds:bounds=>ipcRenderer.send('dot-media:bounds',bounds),
 focusVideo:()=>ipcRenderer.send('dot-media:focus'),
 onMediaState:fn=>ipcRenderer.on('dot-media:state',(_e,state)=>fn(state)),
 onMediaPreview:fn=>ipcRenderer.on('dot-media:preview',(_e,frame)=>fn(frame)),
 onVideoClosed:fn=>ipcRenderer.on('dot-video:closed',()=>fn()),
 openController:()=>ipcRenderer.invoke('dot-controller:open'),
 closeController:()=>ipcRenderer.invoke('dot-controller:close'),
 onControllerClosed:fn=>ipcRenderer.on('dot-controller:closed',()=>fn()),
 openArtPip:()=>ipcRenderer.invoke('dot-art:open'),
 closeArtPip:()=>ipcRenderer.invoke('dot-art:close'),
 publishArtFrame:frame=>ipcRenderer.send('dot-art:frame',frame),
 publishArtState:state=>ipcRenderer.send('dot-art:state',state),
 onArtClosed:fn=>ipcRenderer.on('dot-art:closed',()=>fn()),
 onArtCommand:fn=>ipcRenderer.on('dot-art:command',(_e,command,value)=>fn(command,value))
});
