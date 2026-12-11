import * as React from 'react';
import * as ReactDOM from 'react-dom';
import {createRoot} from 'react-dom/client';

const {createElement:h,useSyncExternalStore}=React;
const definitions=new Map(),mounted=new Map(),slots=new Set(),observers=new Set();
const settingsId='brothforge-workshop-shell',windowKey='__BROTHFORGE_WORKSHOP_SHELL__';
const shellEvent='brothforge-workshop-shell:change';
const fileMode=!['https:','http:'].includes(location.protocol);
const query=new URLSearchParams(location.search);
const media=matchMedia('(prefers-color-scheme: dark)');
let panel=query.has('stage')?null:settingsId,sequence=0;
let state={slots:[],panel};
function refresh(){
  state={slots:[...slots],panel};
  for(const observer of observers)observer();
}
const subscribe=observe=>{observers.add(observe);return ()=>observers.delete(observe);};
const selectPanel=value=>{panel=value;refresh();};
window.__ModuleLoader__={load({id,factory}){
  definitions.set(id,factory(name=>{
    if(name==='react')return React;
    if(name==='react-dom')return ReactDOM;
    if(name==='react-dom/client')return {createRoot};
    throw Error('Unknown host module '+name);
  }));
}};

// Same browser-side DSH registration and lifecycle in both hosts. Only RPC and
// bundle transport differ. The offline version exercise reuses the real build.
function memoryHost(builds){
  const prefix='@brothforge/dsh-';
  const releases=new Map(Object.entries(builds).filter(([name])=>name.startsWith(prefix)));
  const installed=new Map(Object.entries(builds).map(([name,version])=>[name,{version,enabled:true}]));
  const bundles=()=>Array.from(installed,([name,record])=>({name,...record}));
  const describe=id=>{
    const name=prefix+id,version=releases.get(name)??null,record=installed.get(name);
    const latestVersion=id==='particles'&&record?.version==='1.0.0'?'1.0.1':record?.version??version;
    return {id,packageName:name,installed:Boolean(record),enabled:record?.enabled===true,running:record?.enabled===true,
      installedVersion:record?.version??null,latestVersion,sourceUnavailable:!version,
      phase:record?.enabled?'running':record?'stopped':null,updateAvailable:Boolean(record&&record.version!==latestVersion)};
  };
  return {
    initial:async()=>bundles(),
    async load(id){if(!definitions.has(id))throw Error('Offline build unavailable for '+id);},
    async rpc(method,args){
      let value;
      switch(method){
        case 'brothforgeShell/suiteStatus':value=['intro','particles','dial'].map(describe);break;
        case 'brothforgeShell/setAppearance':value=args;break;
        case 'brothforgeShell/setModuleEnabled':{
          const name=prefix+args.id,release=releases.get(name),record=installed.get(name);
          if(!release||typeof args.enabled!=='boolean')return {ok:false};
          if(record||args.enabled)installed.set(name,{version:record?.version??release,enabled:args.enabled});
          value={application:'applied',status:describe(args.id)};break;
        }
        case 'brothforgeShell/upgradeModule':{
          const entry=describe(args.id);
          if(!entry.updateAvailable||args.targetVersion!==entry.latestVersion)return {ok:false};
          installed.set(entry.packageName,{version:entry.latestVersion,enabled:entry.enabled});
          value={application:'applied',status:describe(args.id)};break;
        }
        case 'brothforgeShell/removeModule':{
          const entry=describe(args.id);
          if(entry.enabled||!entry.installed)return {ok:false};
          installed.delete(entry.packageName);
          value={application:'applied',status:describe(args.id)};break;
        }
        default:return {ok:false};
      }
      return {ok:true,value,bundles:method.endsWith('Module')||method.endsWith('ModuleEnabled')?bundles():undefined};
    },
  };
}
function httpHost(){
  const read=async(url,options)=>{
    const response=await fetch(url,options);
    if(!response.ok)throw Error('Preview request failed ('+response.status+')');
    return response.json();
  };
  return {
    initial:()=>read('/initial'),
    async load(id,version){
      const script=document.createElement('script');
      script.src='/bundle?name='+encodeURIComponent(id)+'&version='+encodeURIComponent(version);
      try{await new Promise((resolve,reject)=>{
        script.onload=resolve;script.onerror=()=>reject(Error('Client bundle failed to load'));
        document.head.append(script);
      });}finally{script.remove();}
    },
    rpc:(method,args)=>read('/rpc',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({method,args})}),
  };
}
const backend=fileMode?memoryHost(window.__WORKSHOP_LOCAL_BUILDS__()):httpHost();
delete window.__WORKSHOP_LOCAL_BUILDS__;
const theme={
  getTheme:()=>({active:{colorScheme:media.matches?'dark':'light'}}),
  overrideTokens(_id,tokens){
    const root=document.documentElement;
    const apply=()=>Object.entries(tokens).forEach(([key,token])=>root.style.setProperty(key,token[media.matches?'dark':'light']));
    apply();media.addEventListener('change',apply);
    return ()=>{media.removeEventListener('change',apply);Object.keys(tokens).forEach(key=>root.style.removeProperty(key));};
  },
};
const locale={getSnapshot:()=>({active:'zh-CN'}),subscribe:()=>()=>{}};
const panelInfo={getSnapshot:()=>({activePanelId:panel}),subscribe};
async function sync(bundles){
  const enabled=new Map(bundles.filter(bundle=>bundle.enabled).map(bundle=>[bundle.name,bundle]));
  for(const [id,plugin] of mounted){
    if(enabled.get(id)?.version===plugin.version)continue;
    for(const dispose of plugin.effects.reverse())dispose?.();
    mounted.delete(id);
  }
  for(const [id,{version}] of enabled){
    if(mounted.has(id))continue;
    await backend.load(id,version);
    const plugin=definitions.get(id);
    if(!plugin?.apply)throw Error('Missing browser client '+id);
    const effects=[];
    plugin.apply({
      layout:{selectPanel,panelInfo},theme,locale,
      on(event,fn){
        if(event!=='theme/change')return ()=>{};
        media.addEventListener('change',fn);
        return ()=>media.removeEventListener('change',fn);
      },
      connection:{rpc:{async call(path,method,params){
        if(path!=='/api')throw Error('Unexpected RPC path');
        const reply=await backend.rpc(method,params.args.request??{});
        if(reply.bundles)await sync(reply.bundles);
        return reply;
      }}},
      effect(setup){const cleanup=setup();if(typeof cleanup==='function')effects.push(cleanup);return cleanup;},
      slots:{
        inject(_name,setup){const cleanup=setup();if(typeof cleanup==='function')effects.push(cleanup);return cleanup;},
        register(meta,Component){
          const entry={meta,Component,id:++sequence};
          slots.add(entry);
          return ()=>{slots.delete(entry);refresh();};
        },
      },
    });
    mounted.set(id,{version,effects});
  }
  refresh();
}
function subscribeAppearance(observer){
  let stop;
  function reconnect(){
    stop?.();
    stop=window[windowKey]?.subscribe(observer);
    observer();
  }
  window.addEventListener(shellEvent,reconnect);
  reconnect();
  media.addEventListener('change',observer);
  return ()=>{stop?.();window.removeEventListener(shellEvent,reconnect);media.removeEventListener('change',observer);};
}
const snapshot=()=>window[windowKey]?.getSnapshot().appearance.mode??(media.matches?'dark':'light');
function View(){
  const s=useSyncExternalStore(subscribe,()=>state),mode=useSyncExternalStore(subscribeAppearance,snapshot);
  const sidebar=s.slots.find(slot=>slot.meta.name==='sidebar.panellist');
  const page=s.slots.find(slot=>slot.meta.name==='main'&&slot.meta.key===s.panel);
  const frames=s.slots.filter(slot=>slot.meta.name==='conversation.hero.frame');
  const overlays=s.slots.filter(slot=>slot.meta.name==='shell.overlay');
  const stage=frames.reduceRight((child,slot)=>h(slot.Component,{hero:true,key:slot.id},child),null);
  return h('div',{className:'fixture-app','data-theme':mode,'data-preview-host':fileMode?'memory':'http'},
    h('aside',{className:'fixture-rail'},
      sidebar?h('button',{className:'fixture-tool',type:'button','aria-label':'骨汤工坊 · 工作台',title:'骨汤工坊',
        'aria-pressed':s.panel===settingsId,onClick:()=>selectPanel(settingsId)},h(sidebar.Component,{size:22})):null),
    s.panel&&page?h(page.Component,{key:page.id}):
      h('div',{className:'fixture-stage','data-bfw-stage':'','data-phase':'hero'},stage),
    ...overlays.map(slot=>h(slot.Component,{key:slot.id})));
}
async function main(){
  await sync(await backend.initial());
  createRoot(document.getElementById('root')).render(h(View));
  window.__WORKSHOP_FIXTURE_READY__=true;
}
main().catch(error=>{
  const root=document.getElementById('root');
  root.setAttribute('role','alert');
  root.textContent='预览未能启动 / Preview could not start. Run the Workshop build and reopen this file.';
  console.error(error);
});
