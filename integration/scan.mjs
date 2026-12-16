import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readdir,readFile} from 'node:fs/promises';
import {extname,join,dirname,relative} from 'node:path';
import {cacheDir,names,root,archivePath,unpack} from './fixture.mjs';

const omitted=new Set(['.git','node_modules','.npm','.cache']);
const trustedShellArchive=await readFile(archivePath('shell'));
const privateTerms=[
  ...(process.env.PRIVATE_SCAN_TERMS??'').split(',').map(s=>s.trim()).filter(Boolean),'Deep'+'Seek Harness.exe','@local/'+'brothforge',
  'Antigra'+'vity','auto'+'loop','Mn'+'emon','24'+'Tiles',
  're'+'mielle','黑'+'猫','工'+'单','客户'+'档案','群'+'公告','资料'+'库密码',
].map(value=>value.toLowerCase());
const signatures=[
  ['absolute local path',/(?<![\w/])[a-z]:[\\/](?![\\/])[^\s'"<>*?\\/]+[\\/]/i],
  ['UNC private share',/\\\\[a-z0-9][\w.-]+\\[a-z0-9][\w.$-]+\\/i],
  ['private drive',new RegExp('[a-z]:[\\\\/]+(?:' + ['D'+'SH','Co'+'dex','Us'+'ers'].join('|') + ')(?:[\\\\/]|\\b)','i')],
  ['private home directory',new RegExp('(?:^|[="\\s])/(?:ho'+'me|Us'+'ers)/[^/\\s]+/','i')],
  ['private email',/[\w.%+-]+@(?!brothforge\.invalid)[\w.-]+\.(?:com|net|org|cn|io)\b/i],
  ['internal domain',/\b(?:https?|wss?):\/\/[a-z0-9.-]+\.(?:internal|corp|lan|local|intranet)(?=[:\/\s"'?#]|$)/i],
  ['private key',/-----BEGIN (?:[A-Z0-9]+ )*PRIVATE KEY-----/],
  ['provider credential',/\b(?:gh[pousr]_[\w]{20,}|github_pat_[\w]{20,}|sk-(?:proj-|ant-)?[\w-]{20,}|AIza[\w-]{24,}|AKIA[A-Z0-9]{16}|xox[baprs]-[\w-]{20,})\b/],
  ['literal secret assignment',/["']?(?:api[_-]?key|access[_-]?token|secret[_-]?key|password)["']?\s*[:=]\s*["'][\w./+-]{16,}["']/i],
  ['authorization credential',/\bBearer\s+[a-z0-9._~+/=-]{18,}/i],
  ['JWT',/\beyJ[\w-]{12,}\.[\w-]{12,}\.[\w-]{12,}\b/],
];
function inspectText(id,file,content){
  const lc=content.toLowerCase();
  assert.ok(!privateTerms.some(value=>lc.includes(value)),id+'/'+file+': private reference');
  for(const [type,rule] of signatures)assert.ok(!rule.test(content),id+'/'+file+': '+type);
}
const pngExpected=new Map([
  ['dark-1200x800-shell-settings.png',[1200,800]],
  ['light-1200x800-shell-settings.png',[1200,800]],
  ['dark-1200x800-coordinated-stage.png',[1200,800]],
  ['dark-390x844-shell-mobile.png',[390,844]],
  ['dark-1200x800-intro-centered.png',[1200,800]],
  ['dark-1200x800-intro-before-lock.png',[1200,800]],
  ['file-preview-direct-open.png',[1200,800]],
]);
const reviewedMedia=new Map([
  ['shell:workshop-home.mp3','f920dbb18b858797a29fd1283385ce90ff7bae8a358a163ad86b938a9426cce6'],
  ['dial:carl-mineral-core-SG3OPISY.jpg','d825d8c336620898bad5427c18c7f416b967f073094ccfd1ccfe19f9519791f8'],
  ['intro:carl-mineral-core-SG3OPISY.jpg','d825d8c336620898bad5427c18c7f416b967f073094ccfd1ccfe19f9519791f8'],
  ['intro:manrope-latin-400-normal-W2P7FH6Q.woff2','849290ef12a2eeb9af5c11924120d11aa4ae8b435ed3347d7fc8bc240c293ca3'],
  ['intro:manrope-latin-500-normal-CQ46M34Y.woff2','19874318747181a650eda439c37955220b849d9c4797c9e0718ee67d4bf929bc'],
  ['shell:manrope-latin-400-normal-W2P7FH6Q.woff2','849290ef12a2eeb9af5c11924120d11aa4ae8b435ed3347d7fc8bc240c293ca3'],
  ['shell:manrope-latin-500-normal-CQ46M34Y.woff2','19874318747181a650eda439c37955220b849d9c4797c9e0718ee67d4bf929bc'],
]);
const pngChunks=new Set(['IHDR','PLTE','IDAT','IEND','sRGB','gAMA','cHRM','pHYs','tRNS','sBIT','bKGD','cICP','iCCP']);
function inspectPng(id,file,bytes){
  assert.equal(id,'shell');
  assert.match(file,/^evidence[\\/]v1\.1\.0[\\/]/);
  const filename=file.split(/[\\/]/).at(-1);
  const expected=pngExpected.get(filename);
  assert.ok(expected);
  assert.equal(bytes.subarray(0,8).toString('hex'),'89504e470d0a1a0a');
  assert.deepEqual([bytes.readUInt32BE(16),bytes.readUInt32BE(20)],expected);
  pngExpected.delete(filename);
  let i=8;
  for(;i+12<=bytes.length;){
    const size=bytes.readUInt32BE(i),kind=bytes.toString('ascii',i+4,i+8);
    assert.ok(pngChunks.has(kind),file+': unexpected PNG metadata');
    assert.ok(i+12+size<=bytes.length,file+': corrupt PNG');
    i+=12+size;
    if(kind==='IEND')break;
  }
  assert.equal(i,bytes.length,file+': appended bytes');
}
async function scan(id,base,current=base){
  let counted=0;
  for(const item of await readdir(current,{withFileTypes:true})){
    if(omitted.has(item.name))continue;
    const target=join(current,item.name),file=relative(base,target);
    inspectText(id,file,file);
    if(item.isDirectory()){counted+=await scan(id,base,target);continue;}
    assert.ok(item.isFile(),file+': non-file artifact');
    const ext=extname(item.name);
    if(ext==='.tgz'){
      if(id!=='shell'&&/^dist[\\/]workshop-shell[\\/]workshop-shell\.tgz$/.test(file)){
        assert.ok((await readFile(target)).equals(trustedShellArchive),file+': embedded Shell archive differs');
      }else assert.equal(target,archivePath(id),file+': unexpected archive');
      continue;
    }
    const bytes=await readFile(target);
    if(ext==='.png'){inspectPng(id,file,bytes);counted++;continue;}
    if(['.jpg','.woff2','.mp3'].includes(ext)){
      const expected=reviewedMedia.get(id+':'+item.name);
      assert.ok(expected,'Unreviewed media asset: '+file);
      assert.equal(createHash('sha256').update(bytes).digest('hex'),expected,file+': media bytes changed');
      counted++;continue;
    }
    assert.ok(/^(?:\.(?:js|mjs|ts|tsx|json|yml|md|css|svg|html|txt)|)$/.test(ext),'Unknown file type: '+file);
    const text=new TextDecoder('utf-8',{fatal:true}).decode(bytes);
    assert.ok(!text.includes('\u0000'),'Binary data in '+file);
    inspectText(id,file,text);counted++;
  }
  return counted;
}
const dest=await cacheDir();
for(const id of Object.keys(names)){
  const local=dirname(dirname(archivePath(id)));
  const localFiles=await scan(id,local);
  const archive=await unpack(archivePath(id),join(dest,id));
  const packed=await scan(id,archive.path);
  console.log('PASS '+names[id]+': '+localFiles+' candidate files, '+packed+' extracted package files');
}
assert.equal(pngExpected.size,0,'Required screenshots are missing');
