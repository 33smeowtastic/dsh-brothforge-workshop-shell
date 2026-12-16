import assert from 'node:assert/strict';
import {test} from 'node:test';
import {mkdtemp,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {createManager} from '../server/manager.js';
import {compareVersions} from '../src/catalog.js';
import {createShellBus, isInkGreen} from '../src/bus.js';
import {mkdir} from 'node:fs/promises';
const scratch=new URL('../.cache/',import.meta.url);
await mkdir(scratch,{recursive:true});
const temp=()=>mkdtemp(new URL('unit-',scratch).pathname.replace(/^\/(?=[A-Za-z]:)/,''));
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
test('SemVer distinguishes release, prerelease, and newer precedence',()=>{
  assert.equal(compareVersions('1.10.0','1.9.0'),1);
  assert.equal(compareVersions('1.0.0-rc.12','1.0.0-rc.2'),1);
  assert.equal(compareVersions('1.0.0','1.0.0-rc.2'),1);
  assert.equal(compareVersions('1.0.0+demo','1.0.0'),0);
  assert.equal(compareVersions('1.0.0-01','1.0.0'),null);
});
test('appearance, layout and future disposables preserve identity',()=>{
  const bus=createShellBus();
  const a=bus.getSnapshot().appearance;
  bus.setAppearance({mode:'purple',fontScale:999});
  assert.equal(bus.getSnapshot().appearance.mode,a.mode);
  assert.equal(bus.getSnapshot().appearance.fontScale,130);
  const dispose=bus.registerSettings('pet',{title:{zh:'扩展',en:'Extension'},mount(){}});
  const disposeCard=bus.registerCard('sample',{title:{zh:'入口',en:'Entry'}});
  let signals=0;
  const stop=bus.subscribe(()=>signals++);
  const layout={cx:40,cy:50,size:80,compact:true,showTagline:false};
  bus.publishDialLayout(layout);bus.publishDialLayout(layout);
  assert.equal(signals,1);
  dispose();disposeCard();stop();
  assert.equal(bus.getSnapshot().settings.length,0);
  assert.equal(bus.getSnapshot().cards.length,0);
});
test('host preferences stay distinct from resolved appearance and preserve custom slot colors',()=>{
  const bus=createShellBus({host:{mode:'light',language:'ja'}});
  assert.deepEqual([bus.getSnapshot().appearance.mode,bus.getSnapshot().appearance.language],['light','ja']);
  assert.ok(isInkGreen('#163322'));
  bus.setAppearance({primary:'#163322',secondary:'#DD6832',paletteSlots:{secondary:['#DD6832']},languagePreference:'zh'});
  const a=bus.getSnapshot().appearance;
  assert.deepEqual([a.primary,a.secondary,a.paletteSlots.secondary[0]],['#BFF55C','#DD6832','#DD6832']);
  bus.setHostAppearance({mode:'dark',language:'en'});
  assert.deepEqual([bus.getSnapshot().appearance.mode,bus.getSnapshot().appearance.language],['dark','zh']);
  bus.setAppearance({languagePreference:'system'});
  assert.equal(bus.getSnapshot().appearance.language,'en');
});
test('published card geometry follows the identical layout without duplicate notifications',()=>{
  const bus=createShellBus();
  let notifications=0;
  bus.subscribe(()=>notifications++);
  const layout={cx:320,cy:310,size:200,compact:false,cards:[
    {id:'settings',bearing:-45,radius:.4,width:.2,height:.12,detailVisible:true},
  ]};
  bus.publishDialLayout(layout);bus.publishDialLayout(layout);
  assert.equal(notifications,1);
  assert.deepEqual(bus.getSnapshot().dialLayout.cards,layout.cards);
  bus.publishDialLayout({...layout,compact:true,cards:[{...layout.cards[0],detailVisible:false}]});
  assert.equal(bus.getSnapshot().dialLayout.cards[0].detailVisible,false);
  assert.equal(notifications,2);
});
test('HTTPS manifest, digest, and exact package expectation precede install',async()=>{
  const cacheDirectory=await temp();
  const bytes=Buffer.from('synthetic fixture');
  const sources={intro:{manifestUrl:'https://releases.example/intro/latest.json'}};
  const records=[];
  let expected, downloaded=0, digest='f'.repeat(64);
  const manager=createManager({
    listBundles:async()=>records,
    async installBundle(path,options){expected=options.expected;records.push({...expected,installed:true,enabled:true,running:true});return {application:'applied'};},
  },{cacheDirectory,sources,fetch:async url=>{
    if(url.pathname.endsWith('.json'))return Response.json({name:'@brothforge/dsh-intro',version:'1.0.1',archiveUrl:'./intro.tgz',sha256:digest});
    assert.equal(url.href,'https://releases.example/intro/intro.tgz');downloaded++;
    return new Response(bytes);
  }});
  const info=(await manager.suiteStatus())[0];
  assert.equal(info.latestVersion,'1.0.1');
  assert.equal(downloaded,0);
  await assert.rejects(manager.setModuleEnabled({id:'intro',enabled:true}),/SHA-256/);
  assert.equal(expected,undefined);
  digest=hash(bytes);
  await manager.setModuleEnabled({id:'intro',enabled:true});
  assert.deepEqual(expected,{name:'@brothforge/dsh-intro',version:'1.0.1'});
  await assert.rejects(manager.upgradeModule({id:'intro'}),/newer/);
});
test('local install explicitly enables a newly installed stopped plugin',async()=>{
  const cacheDirectory=await temp(), archivePath=join(cacheDirectory,'sample.tgz');
  await writeFile(archivePath,'synthetic fixture');
  const records=[], toggles=[];
  const manager=createManager({
    listBundles:async()=>records,
    async installBundle(path,{expected}){records.push({...expected,installed:true,enabled:false,phase:'stopped'});return {application:'applied'};},
    async setBundleEnabled(name,enabled){toggles.push([name,enabled]);records[0].enabled=enabled;records[0].phase='running';return {application:'applied'};},
  },{cacheDirectory,sources:{dial:{archivePath}}});
  const {status}=await manager.setModuleEnabled({id:'dial',enabled:true});
  assert.deepEqual(toggles,[['@brothforge/dsh-dial',true]]);
  assert.equal(status.running,true);
});

test('only installed public packages can be toggled without a release source',async()=>{
  const pet={name:'@local/meow-o-pet',version:'1.0.0-rc.1',installed:true,enabled:true};
  const manager=createManager({
    listBundles:async()=>[pet],
    async setBundleEnabled(name,enabled){assert.equal(name,pet.name);pet.enabled=enabled;return {application:'applied'};},
  });
  const rows=await manager.suiteStatus();
  assert.deepEqual(rows.map(row=>row.id),['intro','dial','particles','pet']);
  assert.equal(rows[3].installed,true);
  assert.equal(rows[3].updateAvailable,false);
  await assert.rejects(manager.upgradeModule({id:'pet'}),/through DSH/);
  await assert.rejects(manager.upgradeModule({id:'pet',archivePath:'unexpected.tgz'}),/configured/);
  await assert.rejects(manager.setModuleEnabled({id:'intro',enabled:true}),/through DSH/);
  await assert.rejects(manager.setModuleEnabled({id:'other',enabled:true}),/Unknown/);
  await manager.setModuleEnabled({id:'pet',enabled:false});
  assert.equal(pet.enabled,false);
});
test('only the desktop pet can use the larger archive budget',async()=>{
  const cacheDirectory=await temp(),bytes=Buffer.from('synthetic archive fixture');
  const sources=Object.fromEntries(['pet','intro'].map(id=>[id,{manifestUrl:'https://releases.example/'+id+'.json'}]));
  let length=65;
  const records=[];
  const manager=createManager({
    listBundles:async()=>records,
    async installBundle(path,{expected}){
      assert.equal(expected.name,'@local/meow-o-pet');
      records.push({...expected,installed:true,enabled:true});return {application:'applied'};
    },
  },{cacheDirectory,sources,fetch:async url=>url.pathname.endsWith('.json')
    ?Response.json({name:url.pathname==='/pet.json'?'@local/meow-o-pet':'@brothforge/dsh-intro',version:'1.0.0',archiveUrl:'./sample.tgz',sha256:hash(bytes)})
    :new Response(bytes,{headers:{'content-length':String(length*1024*1024)}})});
  await assert.rejects(manager.setModuleEnabled({id:'pet',enabled:true}),/size limit/);
  length=48;
  await assert.rejects(manager.setModuleEnabled({id:'intro',enabled:true}),/size limit/);
  const {status}=await manager.setModuleEnabled({id:'pet',enabled:true});
  assert.equal(status.enabled,true);
});
