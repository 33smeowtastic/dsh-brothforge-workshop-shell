import { MODULE_IDS } from './catalog.js';

export const primaryPalette = Object.freeze(['#BFF55C','#BB2649','#1ABCCB','#8B1E2D','#A78BFA','#7DD3FC','#F48FB1','#FB923C']);
export const secondaryPalette = Object.freeze(['#EBBC63',...primaryPalette.slice(1)]);
export const defaultAppearance = Object.freeze({
  mode:'dark',modePreference:'system',primary:primaryPalette[0],secondary:secondaryPalette[0],
  fontScale:100,language:'zh',languagePreference:'system',effects:true,global:false,
});
export const isInkGreen = hex => {
  if(!/^#[a-f\d]{6}$/i.test(hex))return false;
  const [r,g,b]=hex.slice(1).match(/../g).map(value=>parseInt(value,16));
  return g>r+7&&g>b+3&&Math.max(r,g,b)<118;
};
const color = (value, fallback='') =>
  typeof value==='string'&&/^#[a-f\d]{6}$/i.test(value)&&!isInkGreen(value)?value.toUpperCase():fallback;
const modes=['light','dark'], languages=['zh','en','ja'];
const slotIndex = value => Number.isInteger(value)&&value>=0&&value<8?value:undefined;
export function normalizeAppearance(value={},host=defaultAppearance) {
  const modePreference=['system',...modes].includes(value?.modePreference)?value.modePreference:
    modes.includes(value?.mode)?value.mode:'system';
  const languagePreference=['system',...languages].includes(value?.languagePreference)?value.languagePreference:
    languages.includes(value?.language)?value.language:'system';
  const primary=color(value?.primary,defaultAppearance.primary), secondary=color(value?.secondary,defaultAppearance.secondary);
  const roles=['primary','secondary'];
  const paletteSlots=Object.freeze(Object.fromEntries(roles.map(role=>[
    role,Object.freeze(Array.from({length:8},(_,index)=>color(value?.paletteSlots?.[role]?.[index]))),
  ])));
  const paletteIndex=Object.freeze(Object.fromEntries(roles.map((role,index)=>[
    role,slotIndex(value?.paletteIndex?.[role])??
      Math.max(0,[primaryPalette,secondaryPalette][index].indexOf([primary,secondary][index])),
  ])));
  return Object.freeze({
    mode:modePreference==='system'?(host.mode==='light'?'light':'dark'):modePreference,modePreference,
    primary,secondary,paletteSlots,paletteIndex,global:value?.global===true,
    effects:value?.effects!==false,
    language:languagePreference==='system'?(languages.includes(host.language)?host.language:'zh'):languagePreference,languagePreference,
    fontScale:Number.isFinite(value?.fontScale)?Math.min(130,Math.max(85,Math.round(value.fontScale/5)*5)):100,
  });
}

export function createShellBus({appearance, host=defaultAppearance, openSettings, openStage, artwork, colorFit}={}) {
  const subscribers=new Set();
  const settings=new Map();
  const cards=new Map();
  const blank=Object.freeze([]);
  let snapshot=Object.freeze({appearance:normalizeAppearance(appearance,host),dialLayout:null,introProgress:null,settings:blank,cards:blank});
  function set(key,next) {
    if (Object.is(snapshot[key],next)) return;
    snapshot=Object.freeze({...snapshot,[key]:next});
    for(const listener of [...subscribers]) listener();
  }
  function register(map,field,id,value) {
    if (map.has(id)) throw Error('Slot already registered: '+id);
    const entry=Object.freeze({...value,id});
    map.set(id,entry);
    set(field,Object.freeze([...map.values()]));
    return () => {
      if(map.get(id)!==entry)return;
      map.delete(id);
      set(field,Object.freeze([...map.values()]));
    };
  }
  return Object.freeze({
    protocolVersion:1,
    artwork,
    colorFit,
    getSnapshot:()=>snapshot,
    subscribe(listener) { subscribers.add(listener); return ()=>subscribers.delete(listener); },
    setAppearance(patch) {
      const merged={...snapshot.appearance,...patch};
      if(Object.hasOwn(patch??{},'mode')&&!Object.hasOwn(patch,'modePreference'))merged.modePreference=patch.mode;
      if(Object.hasOwn(patch??{},'language')&&!Object.hasOwn(patch,'languagePreference'))merged.languagePreference=patch.language;
      const next=normalizeAppearance(merged,host);
      if(JSON.stringify(next)!==JSON.stringify(snapshot.appearance)) set('appearance',next);
      return snapshot.appearance;
    },
    setHostAppearance(value) {
      host=value;
      this.setAppearance({});
    },
    registerSettings(id,value) {
      if(!MODULE_IDS.includes(id)||typeof value?.mount!=='function') throw Error('Invalid Workshop settings slot');
      return register(settings,'settings',id,value);
    },
    registerCard(id,value) {
      if(typeof id!=='string'||!id||!value?.title) throw Error('Invalid Workshop dial card');
      return register(cards,'cards',id,value);
    },
    publishDialLayout(value) {
      if(value===null) {set('dialLayout',null);return;}
      const {cx,cy,size,compact,showTagline,tagline,coreUrl,cards}=value??{};
      if(![cx,cy,size].every(Number.isFinite)||size<=0) return;
      const next=Object.freeze({cx,cy,size,compact:Boolean(compact),showTagline:Boolean(showTagline),
        tagline:tagline?Object.freeze({...tagline}):null,coreUrl:coreUrl??null,
        cards:Array.isArray(cards)?Object.freeze(cards.filter(card=>typeof card?.id==='string'&&
          [card.bearing,card.radius,card.width,card.height].every(Number.isFinite)).map(card=>Object.freeze({
            id:card.id,bearing:card.bearing,radius:card.radius,width:card.width,height:card.height,
            detailVisible:Boolean(card.detailVisible),
          }))):null});
      const previous=snapshot.dialLayout;
      if(previous&&['cx','cy','size','compact','showTagline','coreUrl'].every(k=>previous[k]===next[k])
        &&['x','y','width','height'].every(k=>previous.tagline?.[k]===next.tagline?.[k])
        &&JSON.stringify(previous.cards)===JSON.stringify(next.cards)) return;
      set('dialLayout',next);
    },
    setIntroProgress(value) {
      if(value===null||Number.isFinite(value)) set('introProgress',value===null?null:Math.min(1,Math.max(0,value)));
    },
    openSettings:()=>openSettings?.()??false,
    openStage:()=>openStage?.()??false,
  });
}
