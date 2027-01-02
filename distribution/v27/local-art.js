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
 if(missing.length&&legacy.some(s=>s.match(uri)?.length)){
  // Preserve the exact local art and its matching rigs, but carry this
  // layout-only update into the legacy player as well.
  let page=legacy.find(s=>s.match(uri)?.length);
  const css=template.match(/\/\* V26: fanart-first responsive single-window playback\.[\s\S]*?(?=<\/style>)/)?.[0];
  if(!css||!page.includes('</style>'))return page;
  page=page.replace('</style>',()=>css+'</style>');
  const extract=(text,start,end)=>{const a=text.indexOf(start),b=text.indexOf(end,a);return a>=0&&b>a?text.slice(a,b):null};
  const oldFit=extract(page,'function fitArt(){','img.onload='),newFit=extract(template,'function fitArt(){','img.onload=');
  const oldSize=extract(page,'let ytArtHeight=readSize(','let preferredYTView='),newSize=extract(template,'let ytArtScale=readSize(','let preferredYTView=');
  const oldInput=page.match(/<label for="ytArtSize">[^<]*<\/label><input id="ytArtSize"[^>]*><output id="ytArtSizeValue"[^>]*>[^<]*<\/output>/)?.[0];
  const newInput=template.match(/<label for="ytArtSize">[^<]*<\/label><input id="ytArtSize"[^>]*><output id="ytArtSizeValue"[^>]*>[^<]*<\/output>/)?.[0];
  if(oldFit&&newFit&&oldSize&&newSize&&oldInput&&newInput&&oldFit.includes('getBoundingClientRect')&&oldSize.includes('paintYTSize')){
   page=page.replace(oldFit,()=>newFit).replace(oldSize,()=>newSize).replace(oldInput,()=>newInput);
  }
  return page;
 }
 const have=requested.length>0&&!missing.length;
 return template.replaceAll('__SOSO_LOCAL_ART_MODE__',String(have)).replace(token,(_m,id)=>have?assets.get(id):'');
}
module.exports={hydrate};
