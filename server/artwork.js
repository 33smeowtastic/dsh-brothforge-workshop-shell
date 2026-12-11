import {AsyncLocalStorage} from 'node:async_hooks';
import {createHash, randomUUID} from 'node:crypto';
import {mkdir, readFile, rename, unlink, writeFile} from 'node:fs/promises';
import {join} from 'node:path';

const localAddresses = new Set(['127.0.0.1','::1','::ffff:127.0.0.1','[::1]']);
const formats = /^data:image\/(png|jpeg|webp|gif|svg\+xml|bmp|x-ms-bmp|avif|x-icon|vnd\.microsoft\.icon);base64,([a-z\d+/]+={0,2})$/i;

export function isDesktopArtworkIngress(request, server) {
  if (request.method !== 'POST' || !localAddresses.has(server?.host) ||
      !localAddresses.has(request.socket?.remoteAddress) || request.headers.origin !== undefined ||
      request.headers['sec-fetch-site'] !== undefined) return false;
  let address;
  try { address = new URL('http://' + request.headers.host); } catch { return false; }
  return localAddresses.has(address.hostname) && Number(address.port) === server.port;
}

function validate(id, image) {
  if (image === null) return;
  const maximum = id === 'intro' ? 1_400_000 : 12 * 1024 * 1024;
  if (typeof image !== 'string' || image.length > 4 * Math.ceil(maximum / 3) + 64) throw Error('Invalid Workshop image size');
  const match = formats.exec(image);
  if (!match || match[2].length % 4 !== 0) throw Error('Unsupported Workshop image format');
  const bytes = Buffer.from(match[2],'base64');
  if (!bytes.length || bytes.length > maximum || bytes.toString('base64') !== match[2]) throw Error('Invalid Workshop image encoding');
  const format = match[1].toLowerCase();
  const tag = (start,end) => bytes.toString('ascii',start,end);
  const signature = {
    png:()=>bytes.subarray(0,8).toString('hex')==='89504e470d0a1a0a',
    jpeg:()=>bytes[0]===255&&bytes[1]===216&&bytes[2]===255,
    webp:()=>bytes.length>=12&&tag(0,4)==='RIFF'&&tag(8,12)==='WEBP'&&bytes.readUInt32LE(4)===bytes.length-8,
    gif:()=>['GIF87a','GIF89a'].includes(tag(0,6)),
    'svg+xml':()=>/<svg(?:[\s/>])/i.test(bytes.toString('utf8')),
    bmp:()=>tag(0,2)==='BM',
    avif:()=>tag(4,8)==='ftyp',
    'x-icon':()=>bytes.subarray(0,4).toString('hex')==='00000100',
  };
  const check = signature[{'x-ms-bmp':'bmp','vnd.microsoft.icon':'x-icon'}[format]??format];
  if (!check?.()) throw Error('Image bytes do not match the declared format');
}

export function createArtworkStore(profileDir) {
  const folder = join(profileDir,'.brothforge','artwork');
  const path = join(folder,'pictures.json');
  const profile = createHash('sha256').update('brothforge/artwork/v1\0'+profileDir).digest('hex');
  const initial = {revision:null,records:{}};
  async function load() {
    try { return JSON.parse(await readFile(path,'utf8')); }
    catch (error) { if (error.code === 'ENOENT') return initial; throw error; }
  }
  let tail = Promise.resolve(), cached;
  const read = () => cached ??= load().catch(error=>{cached=undefined;throw error;});
  return {
    async status(revision) {
      const state = await read();
      return {profile,revision:state.revision,...(revision === state.revision && revision !== null ? {} : {records:state.records})};
    },
    save({id,image,separateCore,migrate}) {
      const job = tail.then(async () => {
        if (id !== 'intro' && id !== 'dial') throw Error('Unknown Workshop image');
        const state = await read();
        const previous=state.records[id]??{};
        if (migrate && (typeof image!=='string'||Object.hasOwn(previous,'image'))) return;
        if (id==='dial'&&image===undefined) throw Error('Missing dial image');
        if (image!==undefined) validate(id,image);
        const record={...previous,...(image===undefined?{}:{image})};
        if(id==='intro'&&separateCore!==undefined&&(!migrate||previous.separateCore===undefined)) record.separateCore=separateCore;
        const next = {revision:randomUUID(),records:{...state.records,[id]:record}};
        await mkdir(folder,{recursive:true,mode:0o700});
        const temporary = join(folder,randomUUID()+'.tmp');
        try {
          await writeFile(temporary,JSON.stringify(next),{flag:'wx',mode:0o600});
          await rename(temporary,path);
          cached=Promise.resolve(next);
        } finally { await unlink(temporary).catch(error=>{if(error.code!=='ENOENT')throw error;}); }
      });
      tail = job.catch(()=>{});
      return job;
    },
  };
}

export function mountArtwork(ctx) {
  const context = new AsyncLocalStorage();
  const store = createArtworkStore(ctx.profileContext.dir);
  ctx.on('connection/request',(request,_response,next)=>context.run(isDesktopArtworkIngress(request,ctx.webServer),next));
  return {store,canWrite:()=>context.getStore()===true};
}
