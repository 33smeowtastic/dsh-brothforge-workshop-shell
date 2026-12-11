import {Remote, TypertRemoteService} from '@deepseek-ai/dsh-typert-protocol';
import {createShellBus} from './src/bus.js';
import {createManager} from './server/manager.js';
import {mountArtwork} from './server/artwork.js';
const initializers=[];
const owner=ctx=>{
  if(ctx.invocation?.peer?.principal?.kind!=='owner') throw Error('Workshop management requires the Profile owner.');
};

export default class BrothforgeShell extends TypertRemoteService {
  static inject=['pluginManager','profileContext','webServer'];
  constructor(ctx,config={}) {
    super(ctx,'brothforgeShell');
    this.bus=createShellBus();
    this.manager=createManager(ctx.pluginManager,{sources:config?.sources,cacheDirectory:config?.cacheDirectory});
    this.artwork=ctx.profileContext ? mountArtwork(ctx) : null;
    for(const initialize of initializers)initialize.call(this);
  }
  suiteStatus() {owner(this.ctx);return this.manager.suiteStatus();}
  setModuleEnabled(args) {owner(this.ctx);return this.manager.setModuleEnabled(args);}
  removeModule(args) {owner(this.ctx);return this.manager.removeModule(args);}
  upgradeModule(args) {owner(this.ctx);return this.manager.upgradeModule(args);}
  setAppearance(args) {owner(this.ctx);return this.bus.setAppearance(args);}
  async artworkStatus({revision}) {
    owner(this.ctx);
    return {...await this.artwork.store.status(revision),desktop:this.artwork.canWrite()};
  }
  async saveArtwork(args) {
    owner(this.ctx);
    if(!this.artwork.canWrite())throw Error('Only the local Desktop transport can write Workshop artwork');
    await this.artwork.store.save(args);
    return true;
  }
}
for(const name of ['suiteStatus','setModuleEnabled','removeModule','upgradeModule','setAppearance','artworkStatus','saveArtwork']){
  Remote(BrothforgeShell.prototype[name],{name,static:false,private:false,addInitializer(initialize){initializers.push(initialize);}});
}
