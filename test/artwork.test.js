import assert from 'node:assert/strict';
import {mkdtemp, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import test from 'node:test';
import {createArtworkStore,isDesktopArtworkIngress} from '../server/artwork.js';

const image='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jvs0AAAAASUVORK5CYII=';

test('only the loopback Desktop ingress can write a baseline',()=>{
  const server={host:'127.0.0.1',port:35791};
  const request={method:'POST',socket:{remoteAddress:'127.0.0.1'},headers:{host:'127.0.0.1:35791','sec-fetch-mode':'cors'}};
  assert.equal(isDesktopArtworkIngress(request,server),true);
  assert.equal(isDesktopArtworkIngress({...request,headers:{...request.headers,origin:'http://127.0.0.1:35791','sec-fetch-site':'same-origin'}},server),false);
  assert.equal(isDesktopArtworkIngress({...request,socket:{remoteAddress:'192.168.1.4'}},server),false);
  assert.equal(isDesktopArtworkIngress(request,{...server,host:'0.0.0.0'}),false);
});

test('legacy imports preserve explicit edits, resets, and profile isolation',async t=>{
  const folder=await mkdtemp(join(tmpdir(),'bfw-artwork-'));
  t.after(()=>rm(folder,{recursive:true,force:true}));
  const profile=join(folder,'profile');
  const store=createArtworkStore(profile);
  await store.save({id:'dial',image:null,migrate:true});
  assert.deepEqual((await store.status(null)).records,{});
  await Promise.all([
    store.save({id:'intro',separateCore:true}),
    store.save({id:'intro',image,separateCore:false,migrate:true}),
    store.save({id:'dial',image}),
  ]);
  const written=await store.status(null);
  assert.deepEqual(written.records,{intro:{separateCore:true,image},dial:{image}});
  assert.equal(Object.hasOwn(await store.status(written.revision),'records'),false);
  await store.save({id:'dial',image:null});
  await store.save({id:'dial',image,migrate:true});
  assert.equal((await createArtworkStore(profile).status(null)).records.dial.image,null);
  assert.deepEqual((await createArtworkStore(join(folder,'other')).status(null)).records,{});
  await assert.rejects(store.save({id:'intro',image:'data:image/png;base64,AAAA'}),/declared format/);
});
