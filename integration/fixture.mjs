import assert from 'node:assert/strict';
import {mkdtemp, mkdir, readFile, writeFile} from 'node:fs/promises';
import {spawnSync} from 'node:child_process';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {join,resolve} from 'node:path';
import {registerHooks} from 'node:module';

export const root=fileURLToPath(new URL('../',import.meta.url));
export const names={shell:'@brothforge/workshop-shell',intro:'@brothforge/dsh-intro',
  particles:'@brothforge/dsh-particles',dial:'@brothforge/dsh-dial'};
const npm=process.env.npm_execpath;
export async function cacheDir(){
  const cache=join(root,'.cache','integration');
  await mkdir(cache,{recursive:true});
  return mkdtemp(join(cache,'fixture-'));
}
export const archiveName=(id,version=id==='shell'?'1.1.0':'1.0.1')=>names[id].slice(1).replace('/','-')+'-'+version+'.tgz';
export function archivePath(id){
  return resolve(root,...(id==='shell'?[]:['..','dsh-brothforge-'+id]),'dist',archiveName(id));
}
export function run(command,args,options={}){
  const result=spawnSync(command,args,{encoding:'utf8',windowsHide:true,maxBuffer:4*1024*1024,...options});
  assert.equal(result.status,0,(result.error?.message??'')+' '+result.stderr+' '+result.stdout);
  return result.stdout;
}
export async function unpack(archive,to){
  const entries=run('tar',['-tzf',archive]).split(/\r?\n/).filter(Boolean);
  assert.ok(entries.length);
  for(const name of entries){
    assert.match(name,/^package\/[\w./-]+$/);
    assert.ok(!name.split('/').includes('..'));
  }
  const info=run('tar',['-tvzf',archive]).split(/\r?\n/).filter(Boolean);
  assert.equal(info.length,entries.length);
  assert.ok(info.every(line=>line.startsWith('-')), 'Package must contain only regular files');
  await mkdir(to,{recursive:true});
  run('tar',['-xzf',archive,'-C',to]);
  const path=join(to,'package');
  const pkg=JSON.parse(await readFile(join(path,'package.json'),'utf8'));
  for(const file of ['dist/client.js','index.js','cordis.patch.yml','icon.svg','LICENSE','README.md','README.zh-CN.md'])
    assert.ok(entries.includes('package/'+file),'Archive must contain '+file);
  assert.match(await readFile(join(path,'cordis.patch.yml'),'utf8'),new RegExp(pkg.name));
  assert.deepEqual(pkg.dependencies??{},{});
  assert.deepEqual(pkg.peerDependencies??{},{});
  return {path,pkg,entries};
}
export async function syntheticUpdate(dir){
  if(!npm)throw Error('Run through the npm script so npm_execpath is set.');
  const from=await unpack(archivePath('particles'),join(dir,'release'));
  const pkg={...from.pkg,version:'1.0.2'};
  await writeFile(join(from.path,'package.json'),JSON.stringify(pkg,null,2)+'\n');
  run(process.execPath,[npm,'pack','--offline','--ignore-scripts','--json','--pack-destination',dir],{
    cwd:from.path,env:{...process.env,npm_config_cache:join(root,'.npm')},
  });
  return join(dir,archiveName('particles','1.0.2'));
}
const fakeProtocol= 'data:text/javascript,'+encodeURIComponent(
  'export class TypertRemoteService { constructor(ctx,name){this.ctx=ctx;this.name=name;} } export function Remote() {}');
registerHooks({resolve(specifier,context,next){
  return specifier==='@deepseek-ai/dsh-typert-protocol'?
    {url:fakeProtocol,shortCircuit:true}:next(specifier,context);
}});
export class MockPluginManager {
  constructor(dir){this.dir=dir;this.records=new Map();this.calls=[];}
  async installBundle(archive,{expected}){
    this.calls.push(['install',expected.name,expected.version]);
    const {path,pkg}=await unpack(archive,join(this.dir,'installed-'+this.calls.length));
    assert.deepEqual({name:pkg.name,version:pkg.version},expected);
    const server=await import(pathToFileURL(join(path,'index.js')).href);
    this.records.set(pkg.name,{name:pkg.name,version:pkg.version,installed:true,enabled:true,
      phase:'running',path,server});
    return {application:'applied',enabled:true};
  }
  async listBundles(){
    return Array.from(this.records.values(),({path,server,...record})=>({...record}));
  }
  async setBundleEnabled(name,enabled) {
    this.calls.push(['enabled',name,enabled]);
    const record=this.records.get(name);
    assert.ok(record);
    Object.assign(record,{enabled,phase:enabled?'running':'stopped'});
    return {application:'applied',enabled};
  }
  async removeBundle(name){
    this.calls.push(['remove',name]);
    assert.ok(this.records.delete(name));
    return {application:'applied',changed:true};
  }
}
export async function fixture(){
  const dir=await cacheDir();
  const manager=new MockPluginManager(dir);
  await manager.installBundle(archivePath('shell'),{expected:{name:names.shell,version:'1.1.0'}});
  const ctx={pluginManager:manager,invocation:{peer:{principal:{kind:'owner'}}}};
  const sources=Object.fromEntries(['intro','particles','dial'].map(id=>[id,{archivePath:archivePath(id)}]));
  const shell=new (manager.records.get(names.shell).server.default)(ctx,{sources,cacheDirectory:join(dir,'archives')});
  assert.equal(shell.name,'brothforgeShell');
  return {dir,ctx,sources,shell,manager};
}
