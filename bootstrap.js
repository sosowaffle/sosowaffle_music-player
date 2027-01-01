'use strict';
const {app,net,dialog}=require('electron');
const fs=require('fs'),path=require('path'),crypto=require('crypto'),vm=require('vm');
const BASE='https://raw.githubusercontent.com/sosowaffle/Sosowaffle_Music-Player/main/';
const FILES=['index.html','main.js','local-art.js','preload.js','art-preload.js','media-preload.js','fanart.html','media.html','controller.html'];
const local=path.join(__dirname,'distribution-bundled');
const userData=app.getPath('userData');
const cache=path.join(userData,'SosoProgramUpdates');
const sha=b=>crypto.createHash('sha256').update(b).digest('hex');
const validManifest=m=>m&&m.schema===1&&Number.isInteger(m.version)&&m.version>=25&&m.version<=999999&&m.files&&Object.keys(m.files).length===FILES.length&&FILES.every(f=>/^[a-f0-9]{64}$/.test(m.files[f]));
const verify=(dir,m)=>validManifest(m)&&FILES.every(f=>{try{const b=fs.readFileSync(path.join(dir,f));if(b.length>5e6||sha(b)!==m.files[f])return false;if(f.endsWith('.js'))new vm.Script(b.toString('utf8'),{filename:f});return true}catch{return false}});
function read(dir){try{const m=JSON.parse(fs.readFileSync(path.join(dir,'manifest.json'),'utf8'));return verify(dir,m)?{dir,m}:null}catch{return null}}
async function fetchBytes(relative,limit){
 const r=await net.fetch(BASE+relative,{redirect:'error',cache:'no-store',signal:AbortSignal.timeout(8000)});
 if(!r.ok)throw Error('HTTP '+r.status);
 const b=Buffer.from(await r.arrayBuffer());if(b.length>limit)throw Error('Update too large');return b;
}
async function pick(){
 fs.mkdirSync(cache,{recursive:true});
 let best=read(local);
 for(const d of fs.readdirSync(cache,{withFileTypes:true})){if(!d.isDirectory()||!/^v\d+$/.test(d.name))continue;const p=read(path.join(cache,d.name));if(p&&(!best||p.m.version>best.m.version))best=p;}
 let tmp;
 try{
  const m=JSON.parse((await fetchBytes('distribution/manifest.json',32768)).toString('utf8'));
  if(!validManifest(m)||best&&m.version<=best.m.version)return best;
  const dest=path.join(cache,'v'+m.version);
  tmp=fs.mkdtempSync(path.join(cache,'.pending-'));
  await Promise.all(FILES.map(async f=>{const b=await fetchBytes('distribution/v'+m.version+'/'+f,5000000);if(sha(b)!==m.files[f])throw Error('Checksum mismatch');fs.writeFileSync(path.join(tmp,f),b)}));
  fs.writeFileSync(path.join(tmp,'manifest.json'),JSON.stringify(m));
  if(!verify(tmp,m))throw Error('Invalid update');
  // A complete immutable version is activated only after verification.
  if(fs.existsSync(dest)){const existing=read(dest);if(existing&&existing.m.version===m.version)return existing;throw Error('Invalid existing cache; retaining last good version')}
  fs.renameSync(tmp,dest);tmp=null;return {dir:dest,m};
 }catch(e){return best}finally{if(tmp)try{fs.rmSync(tmp,{recursive:true,force:true})}catch{}}
}
if(!app.requestSingleInstanceLock())app.quit();
else app.whenReady().then(async()=>{
 try{
  const selected=await pick();if(!selected)throw Error('프로그램 파일이 누락되었습니다. V25 배포본을 다시 설치해 주세요.');
  process.env.SOSO_LEGACY_DIR=__dirname;
  // Use the original user-data directory; music and art databases remain untouched.
  app.setPath('userData',userData);
  require(path.join(selected.dir,'main.js'));
 }catch(e){dialog.showErrorBox('소소와플 음악 플레이어',String(e.message||e));app.quit()}
});
