import assert from 'node:assert/strict';
import {mkdir} from 'node:fs/promises';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {chromium} from 'playwright-core';
import {root,names} from './fixture.mjs';
import {preview} from './preview-server.mjs';

const fixture=await preview(), evidence=join(root,'evidence','v1.1.0');
await mkdir(evidence,{recursive:true});
const temp=join(fixture.dir,'chrome');
await mkdir(temp,{recursive:true});
Object.assign(process.env,{TEMP:temp,TMP:temp,TMPDIR:temp});
const defaults='000 1011 0100 001 000', ids=['intro','particles','dial'];
const fail=[],alignment={};
let browser;
const shellKey='__BROTHFORGE_WORKSHOP_SHELL__';
const row=(page,id)=>page.locator('[data-module="'+id+'"]');
const toggle=(page,id)=>row(page,id).getByRole('switch');
const module=(page,id)=>page.locator('[data-plugin-settings="'+id+'"]');
const version=(page,id)=>row(page,id).locator('.bfw-version');
const mode=(page,key)=>page.locator('.bfs-mode-track:not(.bfs-language-track)').locator('label').filter({
  has:page.locator('input[value="'+key+'"]'),
});
const language=(page,key)=>page.locator('.bfs-language-track label').filter({has:page.locator('input[value="'+key+'"]')});
const stage=page=>page.getByRole('button',{name:'返回舞台'}).click();
async function settings(page){
  const ring=page.locator('[data-bfw-dial-ring]');
  const readout=page.locator('.deck-readout-anchor');
  await page.locator('.deck-ring-picture').click();
  assert.equal(await page.locator('.bfw-settings').count(),0);
  await readout.waitFor();
  const bearing=await ring.evaluate(el=>parseFloat(el.style.getPropertyValue('--ring-angle')));
  assert.ok(Math.abs(bearing+135-Math.round((bearing+135)/360)*360)<.05);
  await readout.getByRole('button',{name:'进入工坊设置'}).click();
  await page.locator('.bfw-settings').waitFor();
}
const characters=page=>module(page,'particles').getByRole('textbox');
const expected=async(locator,text)=>{
  await locator.waitFor({state:'visible'});
  await locator.page().waitForFunction(([node,v])=>node.textContent.trim()===v,[await locator.elementHandle(),text]);
};
const shot=(page,name)=>page.screenshot({path:join(evidence,name)});
const verifyDefaults=async page=>{
  assert.deepEqual(await characters(page).evaluateAll(els=>els.map(el=>el.value)),[defaults,defaults,defaults]);
  assert.equal(await module(page,'particles').getByRole('slider').inputValue(),'12');
};
async function skip(page,{required=false}={}){
  const skip=page.locator('[data-bfw-intro-skip]');
  if(required)await skip.waitFor({state:'visible'});
  else if(!await skip.isVisible())return;
  await skip.click();
  await skip.waitFor({state:'hidden',timeout:9000});
  if(!await page.locator('.bfw-settings').isVisible()){
    await page.getByRole('button',{name:'骨汤工坊 · 工作台'}).click();
    await page.locator('.bfw-settings').waitFor();
  }
}
async function enable(page,id){
  await toggle(page,id).click();
  if(id==='intro')await skip(page,{required:true});
  await module(page,id).waitFor();
  await version(page,id).waitFor();
}
async function assertNetAndOpen(width,height,{colorScheme='dark',file=false}={}){
  const page=await browser.newPage({viewport:{width,height},deviceScaleFactor:1,colorScheme});
  page.on('pageerror',error=>fail.push('page '+error.message));
  page.on('console',event=>{if(['error','warning'].includes(event.type()))fail.push(event.type()+' '+event.text());});
  page.on('request',request=>{
    if(file&&/^https?:/.test(request.url()))fail.push('file preview attempted an HTTP request');
  });
  page.on('requestfailed',request=>fail.push('request failed '+new URL(request.url()).pathname.split('/').at(-1)+': '+request.failure()?.errorText));
  page.on('response',response=>{if(response.status()>=400)fail.push('HTTP '+response.status());});
  const url=file?pathToFileURL(join(root,'integration','preview.html')).href:fixture.url;
  await page.goto(url,{waitUntil:'load'});
  await page.waitForFunction(()=>window.__WORKSHOP_FIXTURE_READY__);
  await page.locator('.bfw-settings').waitFor();
  assert.equal(await page.locator('.fixture-app').getAttribute('data-preview-host'),file?'memory':'http');
  return page;
}
async function bottom(page,width,theme){
  const stats=await page.locator('.bfw-settings').evaluate(node=>{
    const [left,right]=node.querySelectorAll('.bfs-settings-grid > .bfs-settings-stack');
    const ends=[left,right].map(column=>{
      const last=[...column.children].filter(child=>!child.hidden).at(-1);
      return Math.round(last.getBoundingClientRect().bottom*100)/100;
    });
    const style=getComputedStyle(node),card=getComputedStyle(left.firstElementChild);
    const buttons=[...node.querySelectorAll('.bfs-settings-colors > button,.bfs-settings-color-buttons > button,.bfs-settings-cap-row > button')];
    const moduleRows=[...node.querySelectorAll('.bfs-settings-plugin-row:not([hidden])')].map(row=>{
      const name=row.querySelector('.bfs-settings-plugin-name').getBoundingClientRect(),toggle=row.querySelector('input').getBoundingClientRect();
      return Math.abs((name.y+name.height/2)-(toggle.y+toggle.height/2))<1&&toggle.width===40&&toggle.height===32;
    });
    return {ends,rootHeight:node.offsetHeight,sheetHeight:node.firstElementChild.offsetHeight,
      align:getComputedStyle(left.parentElement).alignItems,bg:style.backgroundColor,card:card.backgroundColor,radius:card.borderRadius,
      sameBackground:new Set(buttons.map(b=>getComputedStyle(b).backgroundColor)).size===1,moduleRows};
  });
  assert.ok(Math.abs(stats.rootHeight-stats.sheetHeight)<=1,JSON.stringify(stats));
  assert.equal(stats.align,'start');
  assert.equal(stats.bg,theme==='dark'?'rgb(23, 23, 23)':'rgb(242, 242, 242)');
  assert.equal(stats.card,theme==='dark'?'rgb(32, 32, 32)':'rgb(250, 250, 250)');
  assert.equal(stats.radius,'12px');
  assert.equal(stats.sameBackground,true);
  assert.equal(stats.moduleRows.length,3);
  assert.ok(stats.moduleRows.every(Boolean));
  alignment[width+'/'+theme]=stats.ends;
}
async function stageGeometry(page,compact){
  const dial=page.locator('[data-bfw-dial-ring]');
  await dial.waitFor();
  await page.waitForFunction(key=>window[key]?.getSnapshot().dialLayout?.cards?.length===1,shellKey);
  const geometry=await page.evaluate(key=>{
    const layout=window[key].getSnapshot().dialLayout;
    const card=document.querySelector('.deck-ring-entry');
    return {compact:layout.compact,detail:layout.cards[0].detailVisible,tagline:layout.showTagline,
      scale:document.querySelectorAll('.deck-ring-index line').length,
      fill:getComputedStyle(card).getPropertyValue('--card-fill').trim(),
      center:[layout.cx,layout.cy,layout.size]};
  },shellKey);
  assert.deepEqual([geometry.compact,geometry.detail,geometry.tagline],[compact,!compact,false]);
  assert.equal(await page.locator('[data-bfw-dial-tagline]').count(),0);
  assert.equal(geometry.scale,31);
  return geometry;
}
async function pixels(page){
  return page.locator('canvas.bfw-particles').evaluate(canvas=>{
    const scratch=new OffscreenCanvas(canvas.width,canvas.height);
    const context=scratch.getContext('2d',{willReadFrequently:true});
    context.drawImage(canvas,0,0);
    const data=context.getImageData(0,0,canvas.width,canvas.height).data;
    let any=0,primary=0,secondary=0,neutral=0;
    for(let i=0;i<data.length;i+=4){
      const [r,g,b,a]=data.subarray(i,i+4);
      if(a>0)any++;
      if(a<35)continue;
      if(g>r+20&&g>b+70)primary++;
      else if(r>g+22&&g>b+35)secondary++;
      else if(Math.max(r,g,b)-Math.min(r,g,b)<25)neutral++;
    }
    return {any,primary,secondary,neutral};
  });
}
async function particleTrail(page){
  await page.mouse.move(120,520);
  await page.waitForTimeout(125);
  await page.mouse.move(314,535,{steps:20});
}
async function dragDial(page){
  const dial=page.locator('[data-bfw-dial-ring]');
  const box=await page.locator('.deck-ring-entry').boundingBox();
  assert.ok(box?.width);
  const x=box.x+box.width/2,y=box.y+box.height/2;
  await page.mouse.move(x,y);
  await page.mouse.down();
  await page.mouse.move(x+42,y+88,{steps:18});
  assert.equal(await dial.getAttribute('data-dragging'),'');
  await page.mouse.up();
  await page.waitForFunction(()=>{
    const dial=document.querySelector('[data-bfw-dial-ring]');
    const angle=parseFloat(dial?.style.getPropertyValue('--ring-angle'));
    return !dial?.hasAttribute('data-dragging')&&Math.abs(angle)>=6&&Number.isInteger(angle/6);
  });
  assert.equal(await page.locator('.bfw-settings').count(),0);
}
async function proofIntro(page,withShots=false){
  const run=page.getByRole('button',{name:'重播',exact:true});
  await run.click();
  const root=page.locator('[data-bfw-intro]');
  await root.waitFor();
  const trigger=page.locator('[data-bfw-intro-trigger]');
  const hold=await trigger.boundingBox();
  assert.ok(hold?.width);
  await page.mouse.move(hold.x+hold.width/2,hold.y+hold.height/2);
  await page.mouse.down();
  if(withShots){
    await page.waitForFunction(key=>{
      const progress=window[key]?.getSnapshot().introProgress;
      return progress>.35&&progress<.43&&document.querySelector('.bfi-dial-stage');
    },shellKey,{timeout:12000});
    const hero=await page.locator('.bfi-dial-stage').evaluate(el=>{
      const b=el.getBoundingClientRect();return [b.x+b.width/2,b.y+b.height/2,b.width];
    });
    assert.ok(Math.abs(hero[0]-600)<1&&Math.abs(hero[1]-392)<1&&Math.abs(hero[2]-480)<1,JSON.stringify(hero));
    await shot(page,'dark-1200x800-intro-centered.png');
  }
  await page.waitForFunction(key=>{
    const intro=document.querySelector('[data-bfw-intro]');
    const progress=window[key]?.getSnapshot().introProgress;
    return progress>=.866&&progress<.914&&intro?.hasAttribute('data-aligned');
  },shellKey,{timeout:12000});
  const before=await page.evaluate(()=>{
    const box=el=>{const r=el.getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2,r.width];};
    const opening=document.querySelector('[data-bfw-intro]');
    return {cover:box(document.querySelector('.bfi-dial-stage')),live:box(document.querySelector('[data-bfw-dial-ring]')),
      lock:opening.hasAttribute('data-final-lock'),
      card:getComputedStyle(opening.querySelector('.bfi-entry-surface path')).fill};
  });
  assert.equal(before.lock,false);
  assert.equal(before.card,'rgb(240, 241, 234)');
  assert.ok(before.cover.every((value,i)=>Math.abs(value-before.live[i])<=1),JSON.stringify(before));
  if(withShots)await shot(page,'dark-1200x800-intro-before-lock.png');
  await page.waitForFunction(()=>{
    const root=document.querySelector('[data-bfw-intro][data-final-lock]');
    return root&&getComputedStyle(root.querySelector('.bfi-entry-surface path')).fill==='rgb(35, 37, 39)';
  },null,{timeout:3000});
  await page.mouse.up();
  await root.waitFor({state:'detached',timeout:5000});
}
try{
  browser=await chromium.launch({channel:'chrome',headless:true,args:['--disable-gpu']});
  console.log('Chrome '+browser.version());
  const page=await assertNetAndOpen(1200,800);
  await skip(page);
  assert.deepEqual(await page.locator('[data-module]').evaluateAll(rows=>rows.map(row=>row.dataset.module)),['intro','dial','particles','pet']);
  assert.equal(await page.locator('[data-module]:visible').count(),3);
  assert.equal(await page.getByRole('tablist').count(),0);
  // Add a test-only installed state for the optional settings slot.
  const showPet=async route=>{
    const reply=await route.fetch(),json=await reply.json();
    if(route.request().postDataJSON().method==='brothforgeShell/suiteStatus'){
      const pet=json.value.find(entry=>entry.id==='pet');
      Object.assign(pet,{installed:true,installedVersion:'1.0.0',enabled:true,running:true});
    }
    await route.fulfill({response:reply,json});
  };
  await page.route('**/rpc',showPet);
  await page.evaluate(()=>{
    window.dispatchEvent(new Event('focus'));
    window.releasePet=window.__BROTHFORGE_WORKSHOP_SHELL__.registerSettings('pet',{
      title:{zh:'桌宠',en:'Desktop pet'},mount(node){
        const field=document.createElement('input');field.id='pet-draft';node.append(field);
        field.oninput=()=>field.setAttribute('data-bs-unsaved','');
        return ()=>field.remove();
      }
    });
  });
  const tab=page.locator('[data-settings-section=pet]');
  await tab.click();
  await page.locator('#pet-draft').fill('draft');
  await tab.press('ArrowLeft');
  await toggle(page,'pet').click();
  await page.getByText('请先保存或撤销桌宠台词的修改。').waitFor();
  assert.equal(await toggle(page,'pet').isChecked(),true);
  await page.locator('[data-settings-section=general]').press('ArrowRight');
  assert.equal(await page.locator('#pet-draft').inputValue(),'draft');
  assert.equal(await tab.getAttribute('aria-selected'),'true');
  for(const width of [320,390]){
    await page.setViewportSize({width,height:844});
    assert.ok((await tab.boundingBox()).height>=44);
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  }
  await page.setViewportSize({width:1200,height:800});
  await page.unroute('**/rpc',showPet);
  await page.evaluate(()=>{window.releasePet();window.dispatchEvent(new Event('focus'));});
  await row(page,'pet').waitFor({state:'hidden'});
  await page.locator('.bfs-settings-plugins').waitFor();
  assert.equal(await page.locator('#pet-draft').count(),0);
  assert.equal(await page.getByRole('tablist').count(),0);
  assert.equal(await page.locator('select').count(),0);
  assert.deepEqual(fixture.versions().map(([name])=>name),[names.shell,...ids.map(id=>names[id])]);
  await expected(version(page,'intro'),'v1.0.1');
  await verifyDefaults(page);
  await characters(page).first().fill('10 01');
  await toggle(page,'particles').click();
  await module(page,'particles').waitFor({state:'detached'});
  assert.equal(await module(page,'intro').count(),1);
  assert.equal(await module(page,'dial').count(),1);
  assert.deepEqual(fixture.versions().filter(([,,enabled])=>!enabled).map(([name])=>name),[names.particles]);
  await enable(page,'particles');
  assert.equal(await characters(page).first().inputValue(),'10 01');

  await page.getByRole('button',{name:'主题色',exact:true}).click();
  assert.equal(await page.locator('.bfs-settings-palette button').count(),8);
  await page.getByRole('textbox',{name:'自定义色号'}).fill('#163322');
  assert.ok(await page.getByRole('button',{name:'应用',exact:true}).isDisabled());
  await page.getByRole('textbox',{name:'自定义色号'}).fill('#DD6832');
  await page.getByRole('button',{name:'应用',exact:true}).click();
  await page.getByRole('button',{name:'副主题色',exact:true}).click();
  await page.getByRole('button',{name:'色位 6，浅蓝',exact:true}).click();
  await language(page,'en').click();
  await page.getByRole('heading',{name:'Workshop',exact:true}).waitFor();
  await language(page,'ja').click();
  await page.getByRole('heading',{name:'骨湯工房',exact:true}).waitFor();
  await language(page,'system').click();
  await page.getByRole('heading',{name:'骨汤工坊',exact:true}).waitFor();
  await page.getByRole('button',{name:'背景音乐'}).click();
  await page.waitForFunction(()=>document.querySelector('button[aria-label="背景音乐"]')?.getAttribute('aria-busy')==='false');
  assert.equal(await page.getByRole('button',{name:'背景音乐'}).getAttribute('aria-pressed'),'true');
  await page.getByRole('button',{name:'背景音乐'}).click();
  await page.getByRole('button',{name:'操作音效',exact:true}).click();
  assert.equal(await page.getByRole('button',{name:'操作音效',exact:true}).getAttribute('aria-pressed'),'false');
  await stage(page);
  await page.waitForFunction(()=>{
    const canvas=document.querySelector('canvas.bfw-particles');
    return canvas?.dataset.primary?.toUpperCase()==='#DD6832'&&canvas?.dataset.secondary?.toUpperCase()==='#7DD3FC';
  });
  assert.equal((await stageGeometry(page,false)).fill,'#f0f1ea');
  await settings(page);
  assert.equal(await characters(page).first().inputValue(),'10 01');
  await page.close();
  console.log('PASS packaged clients, isolated switches, palette guard, language tracks and live audio controls');

  // Evidence comes from new contexts before exposing the update or entering test text.
  const wide=await assertNetAndOpen(1440,900);
  await skip(wide);await verifyDefaults(wide);await bottom(wide,1440,'dark');
  await wide.close();
  const light=await assertNetAndOpen(1200,800,{colorScheme:'light'});
  await skip(light);await verifyDefaults(light);await bottom(light,1200,'light');
  await shot(light,'light-1200x800-shell-settings.png');
  await stage(light);assert.equal((await stageGeometry(light,false)).fill,'#232527');
  await light.close();
  const mobile=await assertNetAndOpen(390,844);
  await skip(mobile);await verifyDefaults(mobile);
  const overflow=await mobile.evaluate(()=>document.documentElement.scrollWidth>innerWidth);
  assert.equal(overflow,false);
  assert.ok((await mobile.locator('.bfs-language-track').boundingBox()).height>=44);
  await shot(mobile,'dark-390x844-shell-mobile.png');
  await stage(mobile);await stageGeometry(mobile,true);
  await settings(mobile);
  await mobile.locator('.bfs-settings-credit').scrollIntoViewIfNeeded();
  assert.ok(await mobile.locator('.bfw-settings-viewport').evaluate(node=>node.scrollTop>0));
  await mobile.close();
  console.log('PASS clean defaults, intrinsic desktop columns '+JSON.stringify(alignment)+' and 390px settings navigation and scroll');

  const dark=await assertNetAndOpen(1200,800);
  await skip(dark);
  await verifyDefaults(dark);
  await dark.locator('[data-spinning-mark]').waitFor({state:'attached'});
  await bottom(dark,1200,'dark');
  await shot(dark,'dark-1200x800-shell-settings.png');
  await stage(dark);
  await stageGeometry(dark,false);
  assert.equal((await pixels(dark)).any,0);
  await particleTrail(dark);
  const trails=await pixels(dark);
  assert.ok(trails.primary>10&&trails.secondary>10&&trails.neutral>10,JSON.stringify(trails));
  await shot(dark,'dark-1200x800-coordinated-stage.png');
  await dark.mouse.move(36,42);
  await dark.waitForTimeout(650);
  assert.equal((await pixels(dark)).any,0);
  await settings(dark);await proofIntro(dark,true);
  await settings(dark);
  fixture.releaseUpdate();
  await dark.evaluate(()=>window.dispatchEvent(new Event('focus')));
  await expected(version(dark,'particles'),'v1.0.1 → v1.0.2');
  const count=fixture.calls.length;
  await row(dark,'particles').getByRole('button',{name:'更新到 v1.0.2'}).click();
  await expected(version(dark,'particles'),'v1.0.2');await verifyDefaults(dark);
  assert.deepEqual(fixture.calls.slice(count),[['install',names.particles,'1.0.2']]);
  console.log('PASS dark/light dial palettes, centered opening, live handoff geometry, final-lock reversal, live cursor colors and HTTP update');

  await dark.close();
  const file=await assertNetAndOpen(1200,800,{file:true});
  await skip(file);
  await verifyDefaults(file);
  // File preview exercises an in-memory upgrade and isolates enablement without network.
  await row(file,'particles').getByRole('button',{name:'更新到 v1.0.2'}).click();
  await expected(version(file,'particles'),'v1.0.2');
  await toggle(file,'particles').click();
  await module(file,'particles').waitFor({state:'detached'});
  await enable(file,'particles');
  await mode(file,'light').click();
  assert.equal(await file.locator('.bfw-settings').getAttribute('data-theme'),'light');
  await mode(file,'system').click();
  assert.equal(await file.locator('.bfw-settings').getAttribute('data-theme'),'dark');
  await language(file,'en').click();await language(file,'zh').click();
  await stage(file);
  await stageGeometry(file,false);
  await particleTrail(file);
  assert.ok((await pixels(file)).primary>10);
  await shot(file,'file-preview-direct-open.png');
  await dragDial(file);
  await settings(file);
  await proofIntro(file);
  await settings(file);
  await toggle(file,'particles').click();
  file.once('dialog',dialog=>dialog.accept());
  await row(file,'particles').getByRole('button',{name:'卸载 字符背景'}).click();
  await row(file,'particles').waitFor({state:'hidden'});
  assert.equal(await module(file,'particles').count(),0);
  assert.equal(await module(file,'dial').count(),1);
  assert.deepEqual(fail,[]);
  console.log('PASS file:// classic script, no HTTP, built clients, gestures, local upgrade + uninstall, full replay, zero console/page errors');
}finally{
  if(fail.length)console.error(fail);
  await browser?.close();
  await fixture.close();
}
