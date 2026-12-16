import {createHash, randomUUID} from 'node:crypto';
import {readFile, stat, mkdir, rename, unlink, writeFile} from 'node:fs/promises';
import {homedir} from 'node:os';
import {isAbsolute, resolve, extname, join} from 'node:path';
import {isVersion} from '../src/catalog.js';
const sha256 = value=>createHash('sha256').update(value).digest('hex');
const archiveLimit = entry => (entry.packageName === '@local/meow-o-pet' ? 64 : 32)*1024*1024;
const maxManifest = 64*1024;

function urlFor(value,base) {
  let url;
  try {url=new URL(value,base);} catch {throw Error('Invalid release URL.');}
  if(url.protocol!=='https:'||url.username||url.password)
    throw Error('Release URLs must be HTTPS and must not include credentials.');
  return url;
}
async function fetchBounded(url,limit,request) {
  const signal=AbortSignal.timeout(20_000);
  for(let hop=0;hop<6;hop++){
    let response;
    try { response=await request(url,{signal,redirect:'manual',credentials:'omit',referrerPolicy:'no-referrer'}); }
    catch {throw Error('Could not reach the configured release source.');}
    if([301,302,303,307,308].includes(response.status)){
      const next=response.headers.get('location');
      await response.body?.cancel();
      if(!next) throw Error('Release source did not supply a redirect URL.');
      url=urlFor(next,url);
      continue;
    }
    if(!response.ok||!response.body){
      await response.body?.cancel();
      throw Error('The configured release source did not return an artifact.');
    }
    if(Number(response.headers.get('content-length'))>limit){
      await response.body.cancel();
      throw Error('Release artifact exceeds its size limit.');
    }
    const chunks=[];
    let size=0;
    for await(const chunk of response.body){
      size+=chunk.byteLength;
      if(size>limit) throw Error('Release artifact exceeds its size limit.');
      chunks.push(chunk);
    }
    return {data:Buffer.concat(chunks,size),url};
  }
  throw Error('Too many release redirects.');
}
const checksum = value => typeof value==='string'&&/^[a-f0-9]{64}$/i.test(value);

const checkDigest=(data,hash)=>{
  const actual=sha256(data);
  if(hash!==undefined&&(!checksum(hash)||actual!==hash.toLowerCase())) throw Error('Archive SHA-256 does not match the configured release.');
  return actual;
};
export function createSources({sources={},fetch:request=globalThis.fetch,cacheDirectory}={}) {
  const cache=cacheDirectory??join(process.env.LOCALAPPDATA||join(homedir(),'.cache'),'brothforge-workshop-shell','archives');
  async function remote(entry,url) {
    const {data,url:manifest}=await fetchBounded(urlFor(url),maxManifest,request);
    let release;
    try {release=JSON.parse(data.toString('utf8'));} catch {throw Error('Release manifest is not valid JSON.');}
    if(release?.name!==entry.packageName||!isVersion(release.version)||!checksum(release.sha256)||typeof release.archiveUrl!=='string'||!release.archiveUrl)
      throw Error('Release manifest does not match this plugin.');
    return {kind:'remote',version:release.version,sha256:release.sha256,url:urlFor(release.archiveUrl,manifest)};
  }
  return {
    async describe(entry) {
      const source=Object.hasOwn(sources,entry.id)?sources[entry.id]:null;
      if(!source) return {version:entry.latestVersion};
      if(source.manifestUrl) return remote(entry,source.manifestUrl);
      if(typeof source.archivePath!=='string') throw Error('No archive is configured for this plugin.');
      const version=source.version??entry.latestVersion;
      if(!isVersion(version)) throw Error('The archive version is invalid.');
      return {kind:'local',version,archivePath:source.archivePath,sha256:source.sha256};
    },
    async cacheArchive(entry,source) {
      const maxArchive=archiveLimit(entry);
      let data;
      if(source.kind==='remote') {
        ({data}=await fetchBounded(source.url,maxArchive,request));
      } else if(source.kind==='local') {
        const p=source.archivePath;
        if(typeof p!=='string'||!isAbsolute(p)||extname(p).toLowerCase()!=='.tgz'||/^[\\/]{2}/.test(p))
          throw Error('Configure an absolute local .tgz file path.');
        const before=await stat(p).catch(()=>null);
        if(!before?.isFile()||before.size>maxArchive) throw Error('The configured local archive is missing or too large.');
        data=await readFile(p).catch(()=>{throw Error('Could not read the configured local archive.');});
        if(data.length>maxArchive) throw Error('The configured archive is too large.');
      } else throw Error('No install source is configured for this plugin.');
      const digest=checkDigest(data,source.sha256);
      const dir=resolve(cache,digest);
      const target=join(dir,entry.packageName.slice(1).replace('/','-')+'-'+source.version+'.tgz');
      await mkdir(dir,{recursive:true,mode:0o700});
      const exists=async()=>{
        const bytes=await readFile(target).catch(error=>{if(error.code==='ENOENT')return null;throw error;});
        if(!bytes)return false;
        if(sha256(bytes)!==digest)throw Error('Cached bundle bytes do not match their digest.');
        return true;
      };
      if(await exists())return target;
      const pending=join(dir,randomUUID()+'.part');
      try {
        await writeFile(pending,data,{flag:'wx',mode:0o600});
        try{await rename(pending,target);}catch(error){if(!await exists())throw error;}
      }finally{await unlink(pending).catch(error=>{if(error.code!=='ENOENT')throw error;});}
      return target;
    },
  };
}
