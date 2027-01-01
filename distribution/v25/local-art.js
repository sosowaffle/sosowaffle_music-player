'use strict';
const {createHash}=require('crypto');
const hash=s=>createHash('sha256').update(s).digest('hex');
const uri=/data:image\/[a-zA-Z0-9.+-]+;base64,[A-Za-z0-9+/=]+/g;
const token=/__SOSO_LOCAL_IMAGE_([a-f0-9]{64})__/g;
function hydrate(template,legacy=[]){
 const assets=new Map();
 for(const html of legacy)for(const s of html.match(uri)||[])assets.set(hash(s),s);
 const requested=[...template.matchAll(token)].map(m=>m[1]);
 const missing=requested.filter(id=>!assets.has(id));
 // Old installations with a different art set retain their previous page until
 // matching art is installed. Never discard artwork to complete an update.
 if(missing.length&&legacy.some(s=>s.match(uri)?.length))return legacy.find(s=>s.match(uri)?.length);
 const have=requested.length>0&&!missing.length;
 return template.replaceAll('__SOSO_LOCAL_ART_MODE__',String(have)).replace(token,(_m,id)=>have?assets.get(id):'');
}
module.exports={hydrate};
