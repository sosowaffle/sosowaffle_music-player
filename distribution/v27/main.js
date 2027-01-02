'use strict';
const {app,BrowserWindow,WebContentsView,session,desktopCapturer,net,ipcMain,dialog,shell,screen}=require('electron');
const fs=require('fs'),path=require('path'),http=require('http');
const PORT=17642,ORIGIN='http://127.0.0.1:'+PORT;
const PROGRAM_VERSION=27,APP_TITLE='Sosowaffle Music Player · V'+PROGRAM_VERSION;
let mediaView=null,mediaOwner=null,mediaLoading=null,mediaGen=-1,mediaActive=false,mediaSplit=false,videoRef=null,videoPlacement=null,mediaBounds={x:0,y:0,width:0,height:0,visible:false},previewBusy=false;
let windowRef=null,artRef=null,artOpening=null,controlRef=null,controlOpening=null,server=null,compact=false,normalBounds=null;
// Preserve the existing music library and settings while updating the app display name.
const originalUserData=app.getPath('userData');app.setName('Sosowaffle Music Player');app.setPath('userData',originalUserData);
app.commandLine.appendSwitch('autoplay-policy','no-user-gesture-required');
const version=t=>Number(t.match(/<meta name="dot-version" content="(\d+)">/)?.[1]||0);
const valid=t=>typeof t==='string'&&t.includes('id="sys"')&&t.trimEnd().endsWith('</html>');
async function page(){
 const template=fs.readFileSync(path.join(__dirname,'index.html'),'utf8');
 const legacyDir=process.env.SOSO_LEGACY_DIR||__dirname;
 const candidates=[path.join(legacyDir,'index.html'),path.join(app.getPath('userData'),'index.html')];
 const legacy=candidates.map(f=>{try{return fs.readFileSync(f,'utf8')}catch{return ''}}).filter(valid).sort((a,b)=>version(b)-version(a));
 return require('./local-art.js').hydrate(template,legacy).replace(/<title>[^<]*<\/title>/i,'<title>'+APP_TITLE+'</title>');
}
function readWindowSettings(){try{return JSON.parse(fs.readFileSync(path.join(app.getPath('userData'),'window-settings.json'),'utf8'))}catch{return {}}}
function saveWindowSettings(){try{fs.writeFileSync(path.join(app.getPath('userData'),'window-settings.json'),JSON.stringify({alwaysOnTop:windowRef.isAlwaysOnTop(),compact,normalBounds,layoutBoundsV24:compact?normalBounds:windowRef.getBounds()}))}catch{}}
function windowMode(){return {compact,pinned:!!windowRef?.isAlwaysOnTop()}}
function setCompactMode(on,layout='together'){
 const w=windowRef;if(!w||w.isDestroyed())return {compact:false,pinned:false};
 if(on){
  if(!compact){if(w.isMaximized())w.unmaximize();normalBounds=w.getBounds()}
  const area=screen.getDisplayMatching(w.getBounds()).workArea;
  const split=layout==='split';
  if(split&&artRef&&!artRef.isDestroyed()){
   const gap=12,pad=12,available=Math.max(3,area.width-pad*2-gap*2);
   const ctrlWidth=Math.min(440,Math.max(1,Math.floor(available*.35))),artWidth=Math.min(340,Math.max(1,Math.floor(available*.27))),videoWidth=Math.min(560,Math.max(1,available-ctrlWidth-artWidth));
   const height=Math.min(570,Math.max(1,area.height-pad*2)),artHeight=Math.min(550,height),videoHeight=Math.min(Math.round(videoWidth*9/16)+38,height);
   const x=area.x+area.width-pad-ctrlWidth,y=area.y+pad;
   w.setMinimumSize(Math.min(320,ctrlWidth),Math.min(440,height));w.setBounds({x,y,width:ctrlWidth,height});
   artRef.setMinimumSize(Math.min(180,artWidth),Math.min(280,artHeight));artRef.setBounds({x:x-gap-artWidth,y,width:artWidth,height:artHeight});artRef.setAlwaysOnTop(true,'screen-saver');artRef.showInactive();
   videoPlacement={x:x-gap-artWidth-gap-videoWidth,y,width:videoWidth,height:videoHeight};mediaSplit=true;if(mediaActive)showVideo();
  }else{
   mediaSplit=false;closeVideo();const width=Math.min(split?650:360,area.width),height=Math.min(split?460:650,area.height);
   w.setMinimumSize(Math.min(split?380:300,width),Math.min(340,height));
   w.setBounds({x:area.x+area.width-width-12,y:area.y+12,width,height});
  }
  w.setAlwaysOnTop(true,'screen-saver');w.moveTop();compact=w.isAlwaysOnTop();
  if(!compact){w.setMinimumSize(320,440);if(normalBounds)w.setBounds(normalBounds)}
 }else{
  mediaSplit=false;closeVideo();w.setAlwaysOnTop(false);if(compact){w.setMinimumSize(320,440);if(normalBounds)w.setBounds(normalBounds)}compact=false;
 }
 saveWindowSettings();return windowMode();
}
function detachMedia(){if(mediaView&&mediaOwner&&!mediaOwner.isDestroyed()){try{mediaOwner.contentView.removeChildView(mediaView)}catch{}}mediaOwner=null}
function attachMedia(owner){
 if(!mediaView||!owner||owner.isDestroyed())return;
 if(mediaOwner!==owner){detachMedia();owner.contentView.addChildView(mediaView);mediaOwner=owner}
 if(owner===videoRef){const [width,height]=owner.getContentSize();mediaView.setBounds({x:0,y:0,width:Math.max(1,width),height:Math.max(1,height)});mediaView.setVisible(mediaActive)}
 else{const {x,y,width,height,visible}=mediaBounds;mediaView.setBounds({x,y,width:Math.max(1,width),height:Math.max(1,height)});mediaView.setVisible(mediaActive&&visible)}
}
function closeVideo(){
 const v=videoRef;if(v&&!v.isDestroyed()){videoRef=null;if(mediaOwner===v)detachMedia();if(windowRef&&!windowRef.isDestroyed())attachMedia(windowRef);v.close()}else if(windowRef&&!windowRef.isDestroyed())attachMedia(windowRef);
}
function showVideo(){
 if(!mediaView||!mediaActive||!mediaSplit||!windowRef||windowRef.isDestroyed())return;
 if(videoRef&&!videoRef.isDestroyed()){attachMedia(videoRef);videoRef.showInactive();return}
 const area=screen.getDisplayMatching(windowRef.getBounds()).workArea,placement=videoPlacement||{x:area.x+12,y:area.y+12,width:Math.min(540,area.width),height:Math.min(340,area.height)};
 const w=videoRef=new BrowserWindow({...placement,minWidth:Math.min(260,placement.width),minHeight:Math.min(180,placement.height),show:false,frame:true,skipTaskbar:true,autoHideMenuBar:true,title:'Sosowaffle · 영상',alwaysOnTop:true,backgroundColor:'#111111',webPreferences:{contextIsolation:true,nodeIntegration:false,sandbox:true,backgroundThrottling:false}});
 w.removeMenu();w.setAlwaysOnTop(true,'screen-saver');w.on('resize',()=>{if(videoRef===w)attachMedia(w)});
 w.on('close',e=>{if(videoRef===w){e.preventDefault();setImmediate(()=>{if(videoRef!==w)return;mediaSplit=false;closeVideo();setCompactMode(false);if(windowRef&&!windowRef.isDestroyed())windowRef.webContents.send('dot-video:closed')})}});
 attachMedia(w);w.showInactive();
}
async function ensureMedia(){
 if(mediaView&&!mediaView.webContents.isDestroyed()&&!mediaLoading)return mediaView;
 if(mediaLoading)return mediaLoading;
 const view=mediaView=new WebContentsView({webPreferences:{preload:path.join(__dirname,'media-preload.js'),contextIsolation:true,nodeIntegration:false,sandbox:true,backgroundThrottling:false}});
 view.setBackgroundColor('#111111');view.setVisible(false);view.webContents.setWindowOpenHandler(()=>({action:'deny'}));view.webContents.on('will-navigate',(e,url)=>{if(url!==ORIGIN+'/media')e.preventDefault()});
 // Attach before loading so playback is in a real, visible renderer.
 if(windowRef&&!windowRef.isDestroyed())attachMedia(windowRef);
 mediaLoading=view.webContents.loadURL(ORIGIN+'/media').then(()=>view).catch(()=>{try{view.webContents.close()}catch{}if(mediaView===view){detachMedia();mediaView=null}return null}).finally(()=>{mediaLoading=null});return mediaLoading;
}
async function startMedia(state){
 if(!state||!Number.isSafeInteger(state.gen)||!/^[-_A-Za-z0-9]{11}$/.test(state.videoId||''))return false;
 const gen=state.gen;mediaGen=gen;mediaActive=true;const view=await ensureMedia();if(!view||mediaGen!==gen||!mediaActive)return false;
 if(mediaSplit)showVideo();else attachMedia(windowRef);
 view.webContents.send('dot-media:start',{gen,videoId:state.videoId,volume:Math.max(0,Math.min(100,Number(state.volume)||0))});return true
}
function mediaCommand(gen,name,value){
 if(gen!==mediaGen||!['play','pause','seek','volume','mute','unmute','stop'].includes(name))return;
 if(name==='stop'){mediaActive=false;if(mediaView&&!mediaView.webContents.isDestroyed())mediaView.webContents.send('dot-media:command',gen,'stop');closeVideo();return}
 if(!mediaView||mediaView.webContents.isDestroyed()||!mediaActive)return;
 if(name==='seek'&&(!Number.isFinite(value)||value<0||value>604800))return;
 if(name==='volume'&&(!Number.isFinite(value)||value<0||value>100))return;
 mediaView.webContents.send('dot-media:command',gen,name,value);
}
function publishPreview(){
 if(!mediaSplit||!mediaActive||!videoRef||!mediaView||previewBusy||!windowRef||windowRef.isDestroyed()||windowRef.isMinimized())return;
 previewBusy=true;mediaView.webContents.capturePage().then(img=>{if(!img.isEmpty()&&windowRef&&!windowRef.isDestroyed()&&mediaSplit){const frame=img.resize({width:300}).toJPEG(65).toString('base64');windowRef.webContents.send('dot-media:preview','data:image/jpeg;base64,'+frame)}}).catch(()=>{}).finally(()=>{previewBusy=false});
}
function closeController(){if(controlRef&&!controlRef.isDestroyed())controlRef.close();controlRef=null}
function closeArt(){closeController();mediaSplit=false;closeVideo();if(artRef&&!artRef.isDestroyed())artRef.close()}
function openArt(){
 if(artOpening)return artOpening;
 if(artRef&&!artRef.isDestroyed()){artRef.showInactive();return Promise.resolve(true)}
 const parent=windowRef;if(!parent||parent.isDestroyed())return Promise.resolve(false);
 const area=screen.getDisplayMatching(parent.getBounds()).workArea;
 const width=Math.min(340,area.width),height=Math.min(550,area.height);
 // An independent native window: never move or hide the actual YouTube player.
 const w=artRef=new BrowserWindow({width,height,x:area.x+area.width-width-12,y:area.y+12,minWidth:Math.min(220,width),minHeight:Math.min(280,height),show:false,frame:true,skipTaskbar:true,autoHideMenuBar:true,title:'Sosowaffle · 팬아트',alwaysOnTop:true,backgroundColor:'#252228',webPreferences:{preload:path.join(__dirname,'art-preload.js'),contextIsolation:true,nodeIntegration:false,sandbox:true,backgroundThrottling:false}});
 w.removeMenu();w.setAlwaysOnTop(true,'screen-saver');
 w.webContents.setWindowOpenHandler(()=>({action:'deny'}));w.webContents.on('will-navigate',(e,url)=>{if(url!==ORIGIN+'/fanart')e.preventDefault()});
 w.on('closed',()=>{if(artRef===w){artRef=null;closeController();mediaSplit=false;closeVideo();if(windowRef&&!windowRef.isDestroyed())windowRef.webContents.send('dot-art:closed')}});
 artOpening=w.loadURL(ORIGIN+'/fanart').then(()=>{if(w.isDestroyed())return false;if(!w.isAlwaysOnTop()){w.destroy();return false}w.showInactive();return true}).catch(()=>{if(!w.isDestroyed())w.destroy();return false}).finally(()=>{artOpening=null});
 return artOpening;
}
// Legacy IPC calls must never bring up the discontinued miniature controller.
function openController(){
 closeController();
 if(!windowRef||windowRef.isDestroyed())return Promise.resolve(false);
 if(windowRef.isMinimized())windowRef.restore();
 windowRef.show();windowRef.focus();return Promise.resolve(true);
}
function artAllowed(e){return !!artRef&&!artRef.isDestroyed()&&e.sender===artRef.webContents&&e.senderFrame?.url===ORIGIN+'/fanart'}
function controlAllowed(e){return !!controlRef&&!controlRef.isDestroyed()&&e.sender===controlRef.webContents&&e.senderFrame?.url===ORIGIN+'/controller'}
function serve(html){return new Promise((resolve,reject)=>{
 server=http.createServer((req,res)=>{
  if(req.headers.host!=='127.0.0.1:'+PORT||!['/','/index.html','/fanart','/media'].includes(req.url)||req.method!=='GET'){res.writeHead(404);res.end();return}
  res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','Referrer-Policy':'strict-origin-when-cross-origin','X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'self'; script-src 'self' 'unsafe-inline' https://www.youtube.com https://s.ytimg.com https://www.gstatic.com; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https:; media-src 'self' blob: data:; connect-src 'self' https:; frame-src https://www.youtube.com https://www.youtube-nocookie.com; object-src 'none'; base-uri 'none'"});
  res.end(req.url==='/fanart'||req.url==='/media'?fs.readFileSync(path.join(__dirname,req.url.slice(1)+'.html'),'utf8'):html);
 });server.once('error',reject);server.listen(PORT,'127.0.0.1',resolve);
})}
function allowed(e){return !!windowRef&&!windowRef.isDestroyed()&&e.sender===windowRef.webContents&&e.senderFrame?.url.startsWith(ORIGIN+'/')}
if(!app.hasSingleInstanceLock()&&!app.requestSingleInstanceLock())app.quit();
else{
 app.on('second-instance',()=>{if(windowRef){if(windowRef.isMinimized())windowRef.restore();windowRef.focus()}});
 app.whenReady().then(async()=>{
  try{await serve(await page())}catch(e){dialog.showErrorBox('Sosowaffle Music Player','로컬 플레이어를 열 수 없습니다. 기존 플레이어를 완전히 종료한 뒤 다시 실행해 주세요.\n'+e.message);app.quit();return}
  session.defaultSession.setDisplayMediaRequestHandler((q,done)=>{
   const origin=q.securityOrigin||q.frame?.url||'';
   if(!origin.startsWith(ORIGIN)){done({});return}
   desktopCapturer.getSources({types:['screen']}).then(s=>done(s[0]?{video:s[0],audio:'loopback'}:{})).catch(()=>done({}))
  });
  ipcMain.handle('dot-window:get-pin',e=>allowed(e)&&windowRef.isAlwaysOnTop());
  ipcMain.handle('dot-window:set-pin',(e,on)=>{if(!allowed(e)||typeof on!=='boolean')return false;if(!on&&compact)return setCompactMode(false).pinned;windowRef.setAlwaysOnTop(on,'screen-saver');if(on)windowRef.moveTop();saveWindowSettings();return windowRef.isAlwaysOnTop()});
  ipcMain.handle('dot-window:get-mode',e=>allowed(e)?windowMode():{compact:false,pinned:false});
  ipcMain.handle('dot-window:set-mode',(e,on,layout)=>allowed(e)&&typeof on==='boolean'?setCompactMode(on,layout==='split'?'split':'together'):{compact:false,pinned:false});
  ipcMain.handle('dot-media:start',(e,state)=>allowed(e)?startMedia(state):false);
  ipcMain.on('dot-media:command',(e,gen,name,value)=>{if(allowed(e))mediaCommand(gen,name,value)});
  ipcMain.on('dot-media:bounds',(e,b)=>{if(!allowed(e)||!b||!['x','y','width','height'].every(k=>Number.isInteger(b[k])&&b[k]>=0&&b[k]<=10000))return;mediaBounds={x:b.x,y:b.y,width:b.width,height:b.height,visible:b.visible===true};if(mediaActive&&!mediaSplit)attachMedia(windowRef)});
  ipcMain.on('dot-media:focus',e=>{if(allowed(e)&&videoRef&&!videoRef.isDestroyed())videoRef.focus()});
  ipcMain.on('dot-media:state',(e,s)=>{if(!mediaView||mediaView.webContents.isDestroyed()||e.sender!==mediaView.webContents||e.senderFrame?.url!==ORIGIN+'/media'||!s||s.gen!==mediaGen||!mediaActive||!windowRef||windowRef.isDestroyed())return;const data={gen:s.gen,event:['ready','state','tick','error'].includes(s.event)?s.event:'tick',code:Number(s.code)||0,time:Math.max(0,Math.min(604800,Number(s.time)||0)),duration:Math.max(0,Math.min(604800,Number(s.duration)||0)),title:String(s.title||'').slice(0,250),error:s.error?String(s.error).slice(0,200):''};windowRef.webContents.send('dot-media:state',data)});
  setInterval(publishPreview,900).unref();
  ipcMain.handle('dot-controller:open' ,e=>allowed(e)?openController():false);
  ipcMain.handle('dot-controller:close',e=>{if(!allowed(e))return false;closeController();return true});
  ipcMain.handle('dot-art:open',e=>allowed(e)?openArt():false);
  ipcMain.handle('dot-art:close',e=>{if(!allowed(e))return false;closeArt();return true});
  ipcMain.on('dot-art:frame',(e,frame)=>{if(!allowed(e)||!artRef||artRef.isDestroyed()||typeof frame!=='string'||!frame.startsWith('data:image/png;base64,')||frame.length>2500000)return;artRef.webContents.send('dot-art:frame',frame)});
  ipcMain.on('dot-art:state',(e,state)=>{if(!allowed(e)||!artRef||artRef.isDestroyed()||!state||typeof state!=='object')return;const payload={playing:state.playing===true,volume:Math.max(0,Math.min(100,Number(state.volume)||0)),motion:state.motion==='idle'?'idle':'beat',youtube:state.youtube===true,layout:['split','triple'].includes(state.layout)?state.layout:'art',position:Math.max(0,Math.min(1000,Number(state.position)||0)),time:String(state.time||'0:00').slice(0,10),duration:String(state.duration||'0:00').slice(0,10),title:String(state.title||'').slice(0,250),bg:typeof state.bg==='string'&&/^rgb\(\d{1,3},\d{1,3},\d{1,3}\)$/.test(state.bg)?state.bg:'#252228',ink:state.ink==='#141214'?'#141214':'#ffffff'};artRef.webContents.send('dot-art:state',payload);if(controlRef&&!controlRef.isDestroyed())controlRef.webContents.send('dot-art:state',payload)});
  ipcMain.on('dot-art:command',(e,command,value)=>{if((!artAllowed(e)&&!controlAllowed(e))||!windowRef||windowRef.isDestroyed())return;if(command==='close'){if(controlAllowed(e))closeController();else closeArt();return}if(command==='show'){windowRef.show();windowRef.focus();return}if(!['prevArt','nextArt','prev','next','play','volume','motion','layout','seek','library','settings'].includes(command))return;if(command==='motion'&&!['idle','beat'].includes(value))return;if(command==='layout'&&!['art','together','split','triple'].includes(value))return;if(command==='volume'&&(!Number.isFinite(value)||value<0||value>100))return;if(command==='seek'&&(!Number.isFinite(value)||value<0||value>1000))return;if(command==='library'||command==='settings'){windowRef.show();windowRef.focus()}windowRef.webContents.send('dot-art:command',command,value)});
  const savedWindow=readWindowSettings();
  const w=windowRef=new BrowserWindow({width:720,height:550,minWidth:320,minHeight:440,useContentSize:true,autoHideMenuBar:true,show:false,title:APP_TITLE,alwaysOnTop:false,webPreferences:{preload:path.join(__dirname,'preload.js'),contextIsolation:true,nodeIntegration:false,sandbox:true,backgroundThrottling:false}});
  const remembered=savedWindow.layoutBoundsV24;
  if(remembered&&['x','y','width','height'].every(k=>Number.isFinite(remembered[k]))&&remembered.width>=320&&remembered.height>=440){
   const area=screen.getDisplayMatching(remembered).workArea,width=Math.min(remembered.width,area.width),height=Math.min(remembered.height,area.height);
   const x=Math.max(area.x,Math.min(remembered.x,area.x+area.width-width)),y=Math.max(area.y,Math.min(remembered.y,area.y+area.height-height));
   w.setBounds({x,y,width,height});
  }
  normalBounds=w.getBounds();
  saveWindowSettings();
  w.removeMenu();
  w.webContents.on('will-navigate',(event,url)=>{if(!url.startsWith(ORIGIN+'/'))event.preventDefault()});
  w.webContents.setWindowOpenHandler(({url})=>{try{const u=new URL(url);if(u.protocol==='https:'&&['www.youtube.com','youtube.com','youtu.be','music.youtube.com'].includes(u.hostname))shell.openExternal(url)}catch{}return {action:'deny'}});
  w.on('page-title-updated',event=>{event.preventDefault();w.setTitle(APP_TITLE)});
  w.webContents.on('did-finish-load',()=>{w.setTitle(APP_TITLE);w.show();w.webContents.executeJavaScript("document.querySelector('#sys')?.click()",true).catch(()=>{})});
  w.on('close',()=>{if(!compact)normalBounds=w.getBounds();saveWindowSettings()});
  w.on('closed',()=>{windowRef=null;closeArt();if(mediaView&&!mediaView.webContents.isDestroyed())mediaView.webContents.close();mediaView=null;mediaOwner=null});w.loadURL(ORIGIN+'/');
 });
}
app.on('before-quit',()=>server?.close());
app.on('window-all-closed',()=>app.quit());
