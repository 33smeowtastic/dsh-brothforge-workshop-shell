import { createElement } from 'react';
import { createShellBus, defaultAppearance, isInkGreen, primaryPalette, secondaryPalette } from './bus.js';
import { catalog } from './catalog.js';
import { registerSlot, shellKey, shellEvent } from './host.js';
import { animateSettingsMark, settingsMarkPaths } from './title-mark.mjs';
import { buildThemeVars, fitAccent, computeContrastInk } from './themePalette.ts';
import { createWorkshopAudio } from './audio.ts';
import { createArtworkClient } from './artwork.js';
import styles from './settings.css';
import manrope400 from './assets/manrope-latin-400-normal-W2P7FH6Q.woff2';
import manrope500 from './assets/manrope-latin-500-normal-CQ46M34Y.woff2';

const panelId='brothforge-workshop-shell';
const storageKey=panelId+':appearance:v1';
const entries=catalog.filter(entry=>entry.visible);
const fontCss=[[400,manrope400],[500,manrope500]].map(([weight,url])=>
  '@font-face{font-family:Manrope;src:url("'+url+'") format("woff2");font-weight:'+weight+';font-style:normal;font-display:swap;unicode-range:U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+2074,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD}'
).join('');
const names=['信号绿','莓红','霓虹青','暗红','紫色','浅蓝','粉色','橙色'];
const english=['Signal green','Berry','Cyan','Wine','Violet','Sky','Pink','Orange'];
const japanese=['シグナルグリーン','ベリー','シアン','深紅','紫','空色','ピンク','オレンジ'];
const icons={
  pet:['1000001','1100011','1111111','1000001','1010101','1000001','0111110'],
  intro:['0011100','0110110','1101011','1011101','1101011','0110110','0011100'],
  dial:['0011100','0100010','1011101','1010101','1011101','0100010','0011100'],
  particles:['1000111','1000101','1000101','0000000','1110001','1010001','1110001'],
};
const paths={
  back:'<path d="m12 19-7-7 7-7"/><path d="M19 12H5"/>',
  play:'<path d="M6 4.8a1 1 0 0 1 1.5-.9l13 7.2a1 1 0 0 1 0 1.8l-13 7.2a1 1 0 0 1-1.5-.9z"/>',
  reset:'<path d="M3 12a9 9 0 1 1 9 9 9 9 0 0 1-6.74-3.04L3 15"/><path d="M3 21v-6h6"/>',
  update:'<path d="M21 12a9 9 0 0 0-9-9 9 9 0 0 0-6.74 3.04L3 9m0-6v6h6m-6 3a9 9 0 0 0 9 9 9 9 0 0 0 6.74-3.04L21 15m-6 0h6v6"/>',
  remove:'<path d="M3 6h18m-2 0v14a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V6m4 0V3h6v3m-5 4v7m4-7v7"/>',
  volume:'<path d="M11 5.3a.7.7 0 0 0-1.2-.5L5.5 9H3a1 1 0 0 0-1 1v4a1 1 0 0 0 1 1h2.5l4.3 4.2a.7.7 0 0 0 1.2-.5z"/>',
};
function el(tag,cls,copy){
  const node=document.createElement(tag);
  if(cls)node.className=cls;
  if(copy!==undefined)node.textContent=copy;
  return node;
}
function button(cls='bfs-settings-button'){
  const node=el('button',cls);node.type='button';return node;
}
function svgIcon(paths,size){
  const wrap=el('span','bfw-icon');
  wrap.innerHTML='<svg aria-hidden="true" width="'+size+'" height="'+size+'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">'+paths+'</svg>';
  wrap.style.display='contents';
  return wrap;
}
function dotIcon(id){
  const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
  for(const [key,value] of Object.entries({class:'bfs-settings-led',viewBox:'0 0 24 24',fill:'currentColor','aria-hidden':'true'}))svg.setAttribute(key,value);
  icons[id]?.forEach((row,y)=>[...row].forEach((bit,x)=>{
    if(bit!=='1')return;
    const dot=document.createElementNS(svg.namespaceURI,'circle');
    dot.setAttribute('cx',3+x*3);dot.setAttribute('cy',3+y*3);dot.setAttribute('r',.94);svg.append(dot);
  }));
  return svg;
}
function titleMark(){
  const wrap=el('span');
  wrap.innerHTML='<svg viewBox="0 0 100 100" fill="none" aria-hidden="true"><g stroke="currentColor" stroke-width="1.25" stroke-linejoin="round" stroke-linecap="round">'+
    settingsMarkPaths.map(d=>'<path d="'+d+'"/>').join('')+'</g></svg>';
  return wrap.firstElementChild;
}
const tags={zh:'zh-CN',en:'en',ja:'ja'};
const moduleJapanese={pet:'デスクトップペット',intro:'オープニングアニメーション',particles:'文字背景',dial:'メカニカルダイヤル'};
const feedback={
  loading:['正在读取安装状态…','Reading installation state…','インストール状態を確認中…'],
  pending:['应用中…','Applying…','適用中…'],
  offline:['无法读取安装状态。','Could not read installation state.','インストール状態を確認できません。'],
  restart:['DSH 要求重启后应用该变更。','DSH will apply this change after a restart.','DSH の再起動後に変更が適用されます。'],
  draft:['请先保存或撤销桌宠台词的修改。','Save or discard your pet dialogue edits first.','先にペットのセリフの変更を保存または取り消してください。'],
  failed:['操作未完成。请确认插件源和 DSH 状态。','The operation did not finish. Check the source and DSH status.','操作を完了できません。プラグインの取得元と DSH を確認してください。'],
};
let settingsSequence=0;
export function mountSettings(node,{bus,call,audio}){
  let current=bus.getSnapshot();
  const t=(zh,en,ja)=>current.appearance.language==='zh'?zh:current.appearance.language==='ja'?(ja??en):en;
  const bind=[];
  const local=(target,text)=>{bind.push(()=>{target.textContent=t(...text);});return target;};
  const titleButton=(target,text)=>bind.push(()=>{target.title=t(...text);target.setAttribute('aria-label',target.title);});
  const id='bfw-settings-'+(++settingsSequence);
  const root=el('main','bfs-settings-body bfw-settings');
  root.setAttribute('data-bf-art','');root.dataset.route='settings';
  const sheet=el('div','bfs-settings-sheet');
  const header=el('header','bfs-settings-title');
  const mark=titleMark(), heading=el('h2');
  heading.append(mark,local(el('span'),['骨汤工坊','Workshop','骨湯工房']));
  const kicker=el('span',null,'WORKSHOP / SETTINGS');kicker.setAttribute('aria-hidden','true');
  const back=button('bfw-stage-back');back.append(svgIcon(paths.back,18));back.onclick=bus.openStage;
  titleButton(back,['返回舞台','Return to stage','ステージに戻る']);
  header.append(heading,kicker,back);
  const grid=el('div','bfs-settings-grid');
  const left=el('div','bfs-settings-stack'),right=el('div','bfs-settings-stack');grid.append(left,right);
  const credit=el('footer','bfs-settings-credit'),link=el('a',null,'@Brothforge / 骨汤造物所');
  Object.assign(link,{href:'https://www.brothforge.com/',target:'_blank',rel:'noopener noreferrer'});
  credit.append(link);
  const rail=el('nav','bfs-sections');
  rail.setAttribute('role','tablist');
  bind.push(()=>rail.setAttribute('aria-label',t('工坊设置','Workshop settings','工房の設定')));
  const pet=el('section');
  const sections=[
    ['general',grid,['常规设置','General','基本設定']],
    ['pet',pet,['桌宠','Desktop pet','ペット']],
  ];
  const tabs=new Map();
  let selected='general';
  function switchTo(key,clicked=false){
    if(!tabs.has(key)||tabs.get(key).hidden)key='general';
    if(clicked&&message==='draft'){message=null;drawStatus();}
    if(clicked&&key!==selected&&current.appearance.effects)audio?.playDetent(1);
    if(clicked&&selected!==key)header.scrollIntoView({block:'nearest'});
    selected=key;
    root.dataset.section=key;
    for(const [name,panel] of sections){
      const on=key===name,tab=tabs.get(name);
      tab.tabIndex=on?0:-1;
      tab.setAttribute('aria-selected',String(on));
      panel.hidden=!on;
      if(on&&clicked)tab.focus({preventScroll:true});
    }
    for(const slot of root.querySelectorAll('[data-plugin-settings]')){
      const active=!slot.closest('[role=tabpanel]')?.hidden;
      slot.dispatchEvent(new CustomEvent('bfw:visible',{detail:active}));
      if(active)slot.dispatchEvent(new Event('bfw:refresh',{bubbles:true}));
    }
  }
  for(const [name,panel,label] of sections){
    const tab=local(button('bfs-section'),label);
    tab.id=id+'-tab-'+name;
    tab.dataset.settingsSection=name;panel.id=id+'-section-'+name;
    tab.setAttribute('role','tab');panel.setAttribute('role','tabpanel');
    tab.setAttribute('aria-controls',panel.id);panel.setAttribute('aria-labelledby',tab.id);
    tab.hidden=name!=='general';
    tab.onclick=()=>switchTo(name,true);
    rail.append(tab);tabs.set(name,tab);
  }
  rail.onkeydown=e=>{
    if(e.defaultPrevented||e.isComposing||e.altKey||e.ctrlKey||e.metaKey)return;
    const visible=[...tabs.values()].filter(tab=>!tab.hidden),i=visible.indexOf(e.target),n=visible.length;
    if(i===-1)return;
    const next={Home:0,End:n-1,ArrowLeft:(i+n-1)%n,ArrowRight:(i+1)%n}[e.key];
    if(next!=null){e.preventDefault();visible[next].click();}
  };
  sheet.append(header,rail,...sections.map(([,panel])=>panel),credit);root.append(sheet);node.replaceChildren(root);
  const stopMark=animateSettingsMark(mark);
  function group(column,key,labels,{hint,action}={}){
    const box=el('section','bfs-settings-group');
    const cap=el('header','bfs-settings-cap'+(action?' bfs-settings-cap-row':''));
    const title=el('h3');
    if(typeof labels==='function')bind.push(()=>{title.textContent=labels();});
    else local(title,labels);
    title.id=id+'-'+key;cap.append(title);
    if(hint)cap.append(local(el('p'),hint));
    if(action)cap.append(action);
    box.setAttribute('aria-labelledby',title.id);box.append(cap);column.append(box);return box;
  }
  function resetButton(){
    const control=button();
    titleButton(control,['重置','Reset','リセット']);
    control.append(svgIcon(paths.reset,13));
    return control;
  }
  const plugins=group(left,'plugins',['工坊功能模块','Workshop modules','工房の機能モジュール'],{hint:[
    '停用后可卸载。','Turn off a plugin to uninstall it.','停止後にアンインストールできます。',
  ]});
  plugins.classList.add('bfs-settings-plugins');
  const list=el('ul');plugins.append(list);
  const notice=el('p','bfs-settings-feedback');
  const retry=button();retry.append(svgIcon(paths.reset,13));retry.onclick=()=>void refresh();
  titleButton(retry,['重试','Retry','再試行']);
  plugins.append(notice,retry);
  let status=new Map(),pending=null,ready=false,disposed=false,sequence=0,message='loading',error=false;
  const managed=entries.map(entry=>{
    const item=el('li','bfs-settings-plugin-row');item.dataset.module=entry.id;
    const label=el('span','bfs-settings-plugin-name'),name=el('span');label.append(dotIcon(entry.id),name);
    const state=el('small','bfs-settings-plugin-status'),version=el('span','bfs-settings-version bfw-version');state.append(version);
    const update=button('bfs-settings-button bfw-update');update.append(svgIcon(paths.update,14));
    update.onclick=()=>void change('upgradeModule',{id:entry.id,targetVersion:status.get(entry.id)?.latestVersion});
    const remove=button('bfs-settings-button bfw-remove');remove.append(svgIcon(paths.remove,14));
    remove.onclick=()=>{
      if(window.confirm(t('卸载「'+name.textContent+'」？','Uninstall '+name.textContent+'?','「'+name.textContent+'」をアンインストールしますか？')))
        void change('removeModule',{id:entry.id});
    };
    const operations=el('div','bfw-module-operations');operations.append(update,remove);
    const toggle=el('input','bfs-settings-switch');toggle.type='checkbox';toggle.setAttribute('role','switch');
    toggle.onchange=()=>{
      audio?.playDetent(toggle.checked?2:0);
      void change('setModuleEnabled',{id:entry.id,enabled:toggle.checked});
    };
    item.append(label,state,operations,toggle);list.append(item);
    return {entry,item,name,state,version,update,remove,toggle};
  });
  function drawStatus(){
    plugins.setAttribute('aria-busy',String(pending!==null));
    for(const {entry,item,name,state,version,update,remove,toggle} of managed){
      const s=status.get(entry.id),latest=s?.latestVersion;
      item.hidden=s?.installed!==true;
      const copy=t(entry.title.zh,entry.title.en,moduleJapanese[entry.id]);
      name.textContent=copy;
      toggle.setAttribute('aria-label',copy);toggle.checked=s?.enabled===true;
      toggle.disabled=!ready||pending!==null;
      state.dataset.running=String(s?.running===true);
      item.dataset.pending=String(pending===entry.id);
      version.textContent=!s?'—':s.installedVersion?'v'+s.installedVersion+(s.updateAvailable?' → v'+latest:''):
        latest?'v'+latest:t('未安装','Not installed','未インストール');
      const runtime=s?.running?t('运行中','Running','稼働中'):s?.enabled?t('等待启动','Waiting to start','起動待ち'):
        s?.installed?t('已停用','Off','停止中'):s?.sourceUnavailable?t('插件源不可用','Source unavailable','取得元を利用できません'):
        t('未安装','Not installed','未インストール');
      state.title=runtime;state.setAttribute('aria-label',runtime+' '+version.textContent);
      update.hidden=!s?.updateAvailable;update.disabled=pending!==null||s?.sourceUnavailable===true;
      update.title=t('更新到 v','Update to v','アップデート v')+latest;update.setAttribute('aria-label',update.title);
      remove.hidden=!s?.installed||s.enabled;
      remove.disabled=pending!==null;
      remove.title=t('卸载','Uninstall','アンインストール')+' '+copy;remove.setAttribute('aria-label',remove.title);
      item.dataset.operations=String(!update.hidden||!remove.hidden);
    }
    notice.hidden=!message;notice.textContent=message?t(...feedback[message]):'';
    notice.setAttribute('role',error?'alert':'status');retry.hidden=!error;
    plugins.hidden=ready&&!message&&managed.every(({item})=>item.hidden);
    drawArtwork();
  }
  async function refresh(){
    const request=++sequence;
    try{
      const result=await call('suiteStatus',{});
      if(disposed||request!==sequence)return;
      if(!Array.isArray(result))throw Error('Invalid status reply');
      status=new Map(result.map(row=>[row.id,row]));ready=true;
      if(message==='loading'||message==='offline'){message=null;error=false;}
    }catch{
      if(disposed||request!==sequence)return;
      if(!ready){message='offline';error=true;}
    }
    drawStatus();
  }
  async function change(method,args){
    if(!ready||pending!==null)return;
    if(args.id==='pet'&&pet.querySelector('[data-bs-unsaved]')){
      message='draft';error=false;drawStatus();return;
    }
    pending=args.id;sequence++;message='pending';error=false;drawStatus();
    try{
      const result=await call(method,args);
      if(disposed)return;
      status.set(args.id,result.status);
      message=result.application==='restart-required'?'restart':null;
    }catch{message='failed';error=true;}
    finally{pending=null;if(!disposed){drawStatus();void refresh();}}
  }

  const hardwareLabel=()=>{
    const intro=current.settings.some(slot=>slot.id==='intro'),dial=current.settings.some(slot=>slot.id==='dial');
    if(intro&&dial)return t('开场动画与机械转盘','Opening animation & dial','オープニングとメカニカルダイヤル');
    return intro ? t('开场动画','Opening animation','オープニングアニメーション') : t('机械转盘','Mechanical dial','メカニカルダイヤル');
  };
  const hardware=group(left,'hardware',hardwareLabel,{hint:[
    '支持动态 WebP 和 GIF，也可上传 PNG、JPG、SVG 等静态图片。','Supports animated WebP and GIF, as well as still images such as PNG, JPG, and SVG.','アニメーション WebP・GIF と、PNG・JPG・SVG などの静止画に対応します。',
  ]});
  const replayRow=el('div','bfs-settings-row');
  const replay=button();
  replay.setAttribute('data-bfw-intro-replay','');
  replay.append(svgIcon(paths.play,13),local(el('span'),['重播','Replay','リプレイ']));
  replay.onclick=()=>current.settings.find(slot=>slot.id==='intro')?.replay?.();
  replayRow.append(local(el('span'),['预览当前开场动画效果','Preview opening animation','オープニングをプレビュー']),replay);
  hardware.append(replayRow);
  const pocketPictures=group(left,'pocket-pictures',['Pocket 图片','Pocket images','Pocket の画像']);
  left.insertBefore(pocketPictures,hardware);
  const followRow=el('label','bfs-settings-row');
  const followImages=el('input','bfs-settings-switch');
  followImages.type='checkbox';followImages.setAttribute('role','switch');
  followImages.dataset.bfwPocketFollow='';
  followRow.append(local(el('span'),['跟随桌面图片','Follow desktop images','デスクトップの画像に合わせる']),followImages);
  const artworkError=el('p','bfs-settings-feedback');artworkError.setAttribute('role','status');artworkError.hidden=true;
  const artworkPreview=local(el('p','bfs-settings-note'),['离线预览，图片不会同步。','Offline preview. Images do not sync.','オフラインプレビューです。画像は同期されません。']);
  pocketPictures.append(followRow,artworkPreview,artworkError);
  let applyingFollow=false;
  function drawArtwork(){
    const artwork=bus.artwork?.snapshot();
    pocketPictures.hidden=artwork?.mode!=='pocket'||!current.settings.some(slot=>slot.id==='intro'||slot.id==='dial');
    followImages.checked=artwork?.follow??true;
    followImages.disabled=!artwork?.ready||applyingFollow;
    artworkPreview.hidden=artwork?.preview!==true;
    left.hidden=plugins.hidden&&hardware.hidden&&pocketPictures.hidden;
  }
  followImages.onchange=async()=>{
    const selected=followImages.checked;
    applyingFollow=true;artworkError.hidden=true;drawArtwork();
    try{await bus.artwork.setFollow(selected);}
    catch{
      artworkError.textContent=t('无法保存 Pocket 图片设置，请重试。','Could not save Pocket image settings. Try again.','Pocket の画像設定を保存できませんでした。');
      artworkError.hidden=false;
    }finally{applyingFollow=false;drawArtwork();}
  };
  const looks=group(right,'appearance',['主题和声音','Appearance and sound','外観とサウンド']);
  const particleReset=resetButton();
  particleReset.onclick=()=>{
    const slot=current.settings.find(slot=>slot.id==='particles');
    if(slot?.reset){audio?.playDetent(1);slot.reset();}
  };
  const particles=group(right,'particles',['字符背景','Character field','文字背景'],{action:particleReset});
  const particleBody=el('div');particles.append(particleBody);
  const hardwareTitle=hardware.querySelector('h3');
  const slots=new Map();
  const position={intro:hardware,dial:hardware,particles:particleBody,pet};
  function drawSlots(){
    const available=new Map(current.settings.map(slot=>[slot.id,slot]));
    for(const [key,item] of slots){
      if(available.get(key)===item.slot)continue;
      item.cleanup?.();item.target.remove();slots.delete(key);
    }
    for(const key of ['dial','intro','particles','pet']){
      const slot=available.get(key);
      if(!slot)continue;
      let item=slots.get(key);
      if(!item){
        const target=el('div');target.dataset.pluginSettings=key;
        if(key==='dial')hardware.insertBefore(target,slots.get('intro')?.target??null);
        else position[key].append(target);
        const content=el('div');target.append(content);
        item={slot,target};slots.set(key,item);
        item.cleanup=slot.mount(content,bus);
      }
    }
    particleReset.disabled=!available.get('particles')?.reset;
    replay.disabled=!available.get('intro')?.replay;
    const intro=available.has('intro'),dial=available.has('dial');
    replayRow.hidden=!intro;
    particles.hidden=!available.has('particles');
    hardware.hidden=!intro&&!dial;
    hardwareTitle.textContent=hardwareLabel();
    drawArtwork();
    tabs.get('pet').hidden=!available.has('pet');
    rail.hidden=!available.has('pet');
    switchTo(selected);
  }

  const colorsRow=el('div','bfs-settings-row bfs-settings-colors'),colorButtons=el('div','bfs-settings-color-buttons');
  const colorReset=resetButton();
  const palettes={primary:primaryPalette,secondary:secondaryPalette};
  let role=null;
  const triggers={};
  const paletteArea=el('div','bfs-settings-palette-area');paletteArea.id=id+'-color';
  const swatches=el('div','bfs-settings-palette');
  const form=el('form','bfs-settings-custom');
  const formLabel=el('span'),pick=el('input'),hexInput=el('input'),apply=button(),warning=el('span');
  pick.type='color';hexInput.type='text';hexInput.placeholder='#RRGGBB';hexInput.maxLength=7;hexInput.spellcheck=false;
  hexInput.autocomplete='off';warning.setAttribute('role','status');apply.type='submit';
  titleButton(pick,['自由取色','Pick a custom color','自由に色を選択']);
  titleButton(hexInput,['自定义色号','Custom hex color','カスタムカラーコード']);
  local(apply,['应用','Apply','適用']);local(warning,['墨绿不用于工坊界面。','Dark green is not used in Workshop UI.','濃い緑は工房の UI に使用できません。']);
  form.append(formLabel,pick,hexInput,apply,warning);paletteArea.append(swatches,form);
  const options=Array.from({length:8},(_,i)=>{
    const option=button();option.onclick=()=>choose(option.dataset.color,i);swatches.append(option);return option;
  });
  function choose(color,index,replace=false){
    if(!role||!color||isInkGreen(color))return;
    const a=current.appearance,slots=a.paletteSlots[role].slice(),previous=a.paletteIndex[role];
    if(!slots[previous])slots[previous]=a[role];
    if(replace)slots[index]=color;
    const trigger=triggers[role].trigger;
    bus.setAppearance({[role]:color,paletteIndex:{...a.paletteIndex,[role]:index},paletteSlots:{...a.paletteSlots,[role]:slots}});
    role=null;drawPalette();
    // Return keyboard focus without leaving a pointer-initiated focus ring.
    trigger.focus();
  }
  function getCustom(){const hex=hexInput.value.trim().replace(/^#/,'');return /^[a-f\d]{6}$/i.test(hex)?'#'+hex:'';}
  function validate(){
    const custom=getCustom(),deny=isInkGreen(custom);
    if(role)pick.value=custom||current.appearance[role];
    apply.disabled=!custom||deny;warning.hidden=!deny;
  }
  hexInput.oninput=validate;
  pick.oninput=()=>{hexInput.value=pick.value;validate();};
  form.onsubmit=event=>{event.preventDefault();if(role)choose(getCustom(),current.appearance.paletteIndex[role],true);};
  paletteArea.onkeydown=event=>{
    if(event.key==='Escape'&&role){const {trigger}=triggers[role];role=null;drawPalette();trigger.focus();}
  };
  for(const key of Object.keys(palettes)){
    const trigger=button(),chip=el('i');
    chip.setAttribute('aria-hidden','true');
    trigger.append(chip,local(el('span'),key==='primary'?['主题色','Primary','テーマ色']:['副主题色','Secondary','サブテーマ色']));
    trigger.onclick=()=>{
      role=role===key?null:key;
      if(role)hexInput.value=current.appearance[role];
      drawPalette();
    };
    triggers[key]={trigger,chip};colorButtons.append(trigger);
  }
  colorReset.onclick=()=>{
    role=null;
    bus.setAppearance({primary:defaultAppearance.primary,secondary:defaultAppearance.secondary,paletteSlots:null,paletteIndex:null});
    drawPalette();
  };
  function drawPalette(){
    const a=current.appearance;
    for(const [key,{trigger,chip}] of Object.entries(triggers)){
      chip.style.setProperty('--bfs-chip',a[key]);
      trigger.setAttribute('aria-expanded',String(role===key));
      if(role===key)trigger.setAttribute('aria-controls',paletteArea.id);else trigger.removeAttribute('aria-controls');
    }
    paletteArea.hidden=!role;
    if(!role)return;
    const active=a.paletteIndex[role];
    options.forEach((option,i)=>{
      const warm=role==='secondary'&&i===0;
      const label=warm?t('暖金','Warm gold','ウォームゴールド'):t(names[i],english[i],japanese[i]);
      const color=a.paletteSlots[role][i]||(active===i?a[role]:palettes[role][i]);
      option.dataset.color=color;option.style.setProperty('--bfs-chip',color);
      option.setAttribute('aria-pressed',String(i===active));
      option.title=label+' '+color;
      option.setAttribute('aria-label',t('色位 '+(i+1)+'，'+label,'Color slot '+(i+1)+', '+label,'カラー '+(i+1)+'、'+label));
    });
    formLabel.textContent=t('自定义色位 '+(active+1),'Customize slot '+(active+1),'カラー '+(active+1)+' を編集');
    validate();
  }
  colorsRow.append(colorButtons,colorReset);looks.append(colorsRow,paletteArea);

  const radios=[];
  function track(key,labels,items){
    const row=el('div','bfs-settings-row bfs-mode-row');
    const label=local(el('span'),labels);label.id=id+'-'+key;
    const controls=el('div','bfs-mode-track'+(key==='languagePreference'?' bfs-language-track':''));
    controls.setAttribute('role','radiogroup');controls.setAttribute('aria-labelledby',label.id);
    for(const [value,...copy] of items){
      const option=el('label'),radio=el('input');radio.type='radio';radio.value=value;radio.name=label.id;
      radio.onchange=()=>{if(radio.checked)bus.setAppearance({[key]:value});};
      option.append(radio,local(el('span'),copy));controls.append(option);radios.push({key,radio});
    }
    row.append(label,controls);looks.append(row);
  }
  const follow=['system','跟随 DSH','Follow DSH','DSH に従う'];
  track('modePreference',['工坊明暗模式','Workshop theme mode','工房の表示モード'],[
    follow,['light','浅色','Light','ライト'],['dark','深色','Dark','ダーク'],
  ]);
  track('languagePreference',['工坊语言','Workshop language','工房の言語'],[
    follow,['zh','简体中文','简体中文','简体中文'],['en','English','English','English'],['ja','日本語','日本語','日本語'],
  ]);
  const global=el('input','bfs-settings-switch');global.type='checkbox';global.setAttribute('role','switch');
  const globalRow=el('label','bfs-settings-row');
  globalRow.append(local(el('span'),['将主题色应用到整个 DSH（含发送键与高亮）','Apply theme accents throughout DSH (including Send button)','テーマ色を DSH 全体に適用（送信ボタンと強調表示を含む）']),global);
  global.onchange=()=>bus.setAppearance({global:global.checked});
  const fontRow=el('label','bfs-settings-row bfs-settings-range'),range=el('input'),value=el('output');
  Object.assign(range,{type:'range',min:'85',max:'130',step:'5'});range.oninput=()=>bus.setAppearance({fontScale:range.valueAsNumber});
  fontRow.append(local(el('span'),['全局文字大小','Global text size','全体の文字サイズ']),range,value);
  looks.append(globalRow,fontRow);

  function soundButton(labels,action){
    const row=el('div','bfs-settings-row'),toggle=button('bfs-settings-button bfs-sound');
    row.append(local(el('span'),labels),toggle);toggle.onclick=action;looks.append(row);return toggle;
  }
  const music=soundButton(['背景音乐','Background music','BGM'],()=>void audio?.toggle());
  titleButton(music,['背景音乐','Background music','BGM']);
  const soundNotice=local(el('p','bfs-settings-feedback'),['无法播放，点击重试。','Could not play. Try again.','再生できません。もう一度お試しください。']);
  soundNotice.setAttribute('role','status');looks.append(soundNotice);
  const effects=soundButton(['操作音效','Interaction sounds','操作音'],()=>{
    const next=!current.appearance.effects;
    bus.setAppearance({effects:next});
    if(next)audio?.playDetent(2);
  });
  titleButton(effects,['操作音效','Interaction sounds','操作音']);
  function paintSound(control,on){
    if(control.getAttribute('aria-pressed')===String(on))return;
    control.setAttribute('aria-pressed',String(on));
    control.replaceChildren(svgIcon(paths.volume+(on?'<path d="M16 9a4 4 0 0 1 0 6m3-9a8 8 0 0 1 0 12"/>':'<path d="m22 9-6 6m0-6 6 6"/>'),18));
  }
  function drawSound(){
    const audioState=audio?.snapshot(),playing=audioState==='playing'||audioState==='loading';
    music.setAttribute('aria-busy',String(audioState==='loading'));
    soundNotice.hidden=audioState!=='error';
    paintSound(music,playing);paintSound(effects,current.appearance.effects);
  }

  function drawAppearance(){
    const a=current.appearance;
    root.dataset.theme=a.mode;root.dataset.bfsTheme=a.mode;root.dataset.bfsMode=a.modePreference;
    root.dataset.language=a.language;root.dataset.primaryColor=a.primary;root.lang=tags[a.language];
    const variables=buildThemeVars(a.primary,a.secondary,a.mode);
    variables['--bfs-settings-font']=(14*a.fontScale/100)+'px';
    variables['--bf-accent-text']=fitAccent(a.primary,a.mode==='dark'?'#202020':'#fafafa',4.8);
    for(const [key,val] of Object.entries(variables))root.style.setProperty(key,val);
    bind.forEach(draw=>draw());
    radios.forEach(({key,radio})=>{radio.checked=radio.value===a[key];});
    global.checked=a.global;range.value=a.fontScale;value.textContent=a.fontScale+'%';
    drawPalette();drawSound();drawStatus();
  }
  let slotUpdate=false;
  const stop=bus.subscribe(()=>{
    const before=current;current=bus.getSnapshot();
    if(current.appearance!==before.appearance)drawAppearance();
    if(!slotUpdate&&(current.settings!==before.settings||current.appearance.language!==before.appearance.language)){
      slotUpdate=true;
      queueMicrotask(()=>{slotUpdate=false;if(!disposed)drawSlots();});
    }
  });
  const stopAudio=audio?.subscribe(drawSound);
  const stopArtwork=bus.artwork?.subscribe(drawArtwork);
  drawAppearance();drawSlots();void refresh();
  const sync=()=>{if(!document.hidden&&!pending)void refresh();};
  const poll=setInterval(sync,45_000);
  window.addEventListener('focus',sync);document.addEventListener('visibilitychange',sync);
  return ()=>{
    disposed=true;clearInterval(poll);
    window.removeEventListener('focus',sync);document.removeEventListener('visibilitychange',sync);
    stop();stopMark?.();stopAudio?.();stopArtwork?.();for(const item of slots.values())item.cleanup?.();
    root.remove();
  };
}

function readAppearance(){
  try{return JSON.parse(localStorage.getItem(storageKey));}catch{return null;}
}
export const inject=['slots','layout','connection','theme','locale'];
export function apply(ctx){
  const select=id=>{if(!ctx.layout?.selectPanel)return false;ctx.layout.selectPanel(id);return true;};
  const host=()=>{
    const active=ctx.locale?.getSnapshot?.().active??navigator.language;
    return {mode:ctx.theme?.getTheme?.().active.colorScheme??(matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light'),
      language:/^zh/i.test(active)?'zh':/^ja/i.test(active)?'ja':'en'};
  };
  const call=async(method,args)=>{
    const fields=method==='suiteStatus'?{}:{request:args};
    const reply=await ctx.connection.rpc.call('/api','brothforgeShell/'+method,{args:fields},AbortSignal.timeout(90_000));
    if(!reply?.ok)throw Error('Workshop host rejected the request');
    return reply.value;
  };
  const artwork=createArtworkClient(call);
  const bus=createShellBus({appearance:readAppearance(),host:host(),artwork,colorFit:Object.freeze({accent:fitAccent,ink:computeContrastInk}),openSettings:()=>select(panelId),openStage:()=>select(null)});
  const audio=createWorkshopAudio(bus.getSnapshot().appearance.effects);
  ctx.effect(()=>{
    const style=el('style');style.dataset.bfwShell='';style.textContent=fontCss+styles;document.head.append(style);
    window[shellKey]=bus;window.dispatchEvent(new Event(shellEvent));
    const syncHost=()=>bus.setHostAppearance(host());
    const stopLocale=ctx.locale?.subscribe?.(syncHost);
    const stopTheme=ctx.on?.('theme/change',syncHost);
    const media=matchMedia('(prefers-color-scheme: dark)');
    media.addEventListener('change',syncHost);window.addEventListener('languagechange',syncHost);
    const syncStorage=event=>{if(event.key===storageKey)bus.setAppearance(readAppearance());};
    window.addEventListener('storage',syncStorage);
    let last,themeKey,restoreTheme;
    function sync(){
      const next=bus.getSnapshot().appearance;
      if(last===next)return;
      if(last?.effects!==next.effects)audio.setEffectsEnabled(next.effects);
      last=next;
      try{localStorage.setItem(storageKey,JSON.stringify(next));}catch{/* storage may be unavailable */}
      void call('setAppearance',next).catch(()=>{});
      const key=next.global?next.primary+'/'+next.secondary:'off';
      if(themeKey===key)return;
      themeKey=key;
      restoreTheme?.();restoreTheme=undefined;
      if(!next.global||!ctx.theme?.overrideTokens)return;
      const {primary,secondary}=next;
      const light=buildThemeVars(primary,secondary,'light'),dark=buildThemeVars(primary,secondary,'dark');
      const contrast={light:light['--accent-on-light'],dark:dark['--accent-on-dark']};
      const fill={light:primary,dark:primary};
      const hover={light:'color-mix(in srgb, '+primary+' 84%, #131415)',dark:'color-mix(in srgb, '+primary+' 84%, #ffffff)'};
      restoreTheme=ctx.theme.overrideTokens(panelId,{
        '--dsw-alias-brand-primary':contrast,'--dsw-alias-brand-text':contrast,
        '--dsw-alias-button-primary-fill':fill,'--dsw-alias-button-primary-hover':hover,
        '--dsw-alias-button-info-fill':fill,'--dsw-alias-button-info-hover':hover,
        '--dsw-alias-label-on-color':{light:light['--accent-ink'],dark:dark['--accent-ink']},
        '--dsw-alias-state-business-primary':contrast,'--dsw-focus-ring-color':contrast,'--dsw-alias-trajectory-accent':contrast,
        '--dsw-specific-sidebar-fill':{light:'color-mix(in srgb, '+secondary+' 10%, #f7f7f9)',dark:'color-mix(in srgb, '+secondary+' 9%, #18191e)'},
      });
    }
    const stop=bus.subscribe(sync);sync();
    return ()=>{
      stop();stopLocale?.();if(typeof stopTheme==='function')stopTheme();restoreTheme?.();audio.dispose();artwork.dispose();
      media.removeEventListener('change',syncHost);window.removeEventListener('languagechange',syncHost);
      window.removeEventListener('storage',syncStorage);style.remove();
      if(window[shellKey]===bus){delete window[shellKey];window.dispatchEvent(new Event(shellEvent));}
    };
  });
  const mount=node=>mountSettings(node,{bus,call,audio});
  registerSlot(ctx,'main',{key:panelId},node=>{
    const viewport=window.visualViewport;
    const fitViewport=()=>{
      const bottom=viewport ? viewport.offsetTop+viewport.height : window.innerHeight;
      const top=Math.max(0,node.getBoundingClientRect().top);
      node.style.maxBlockSize=Math.max(0,bottom-top)+'px';
    };
    node.classList.add('bfw-settings-viewport');
    const unmount=mount(node);
    fitViewport();
    const resize=new ResizeObserver(fitViewport);
    resize.observe(node.parentElement??node);
    window.addEventListener('resize',fitViewport);
    viewport?.addEventListener('resize',fitViewport);
    return ()=>{
      viewport?.removeEventListener('resize',fitViewport);
      window.removeEventListener('resize',fitViewport);
      resize.disconnect();
      node.classList.remove('bfw-settings-viewport');
      node.style.removeProperty('max-block-size');
      unmount();
    };
  });
  registerSlot(ctx,'plugins.bundle.config',{key:'@brothforge/workshop-shell'},mount);
  ctx.slots.inject('sidebar.panellist',()=>ctx.slots.register({
    name:'sidebar.panellist',id:panelId,order:30,label:()=>({zh:'骨汤工坊',en:'Workshop',ja:'骨湯工房'})[bus.getSnapshot().appearance.language],
  },({size=20})=>createElement('svg',{width:size,height:size,viewBox:'0 0 100 100',fill:'none',stroke:'currentColor',strokeWidth:3,'aria-hidden':true},
    settingsMarkPaths.map(path=>createElement('path',{key:path,d:path})))));
}
