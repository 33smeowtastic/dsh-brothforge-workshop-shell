import {catalog, compareVersions, isVersion} from '../src/catalog.js';
import {createSources} from './source.js';

const phaseIsRunning = new Set(['active','running','started','ready','loaded']);
const entryFor=(entries,id)=>{
  const entry=entries.find(row=>row.id===id);
  if(!entry)throw Error('Unknown Workshop plugin.');
  return entry;
};
const verifyResult = result => {
  if(!result||result.error||!['applied','restart-required'].includes(result.application))
    throw Error('DSH did not apply the plugin operation.');
  return result.application;
};

export function createManager(pluginManager,{entries=catalog,...sourceOptions}={}) {
  const sources=createSources(sourceOptions);
  let tail=Promise.resolve();
  const operation=fn=>{
    const next=tail.then(fn);
    tail=next.catch(()=>{});
    return next;
  };
  const read=async()=>{
    const [bundles,plugins]=await Promise.all([pluginManager.listBundles(),pluginManager.listPlugins?.()]);
    const phases=new Map(plugins?.map(plugin=>[plugin.entryId,plugin.fiberPhase]));
    return new Map(bundles.map(bundle=>{
      if (!bundle.rows || !plugins) return [bundle.name,bundle];
      const runtime=bundle.rows.map(row=>phases.get(row.entryId)).filter(Boolean);
      const phase=runtime.find(value=>phaseIsRunning.has(value))??runtime[0]??null;
      return [bundle.name,{...bundle,phase,running:phaseIsRunning.has(phase)}];
    }));
  };
  const describe=entry=>sources.describe(entry);
  const getStatus=(entry,b,release,sourceUnavailable=false)=>{
    const installed=b?.installed===true;
    const installedVersion=installed ? b.version??null : null;
    const latestVersion=release?.version??entry.latestVersion??null;
    const phase=b?.phase??b?.runtime?.phase??null;
    const explicit=b?.running??b?.runtime?.running;
    return {id:entry.id,packageName:entry.packageName,installed,
      enabled:installed&&b.enabled===true,running:installed&&(typeof explicit==='boolean'?explicit:phaseIsRunning.has(phase)),
      phase,installedVersion,latestVersion,updateAvailable:installed&&Boolean(release?.kind)&&compareVersions(latestVersion,installedVersion)===1,sourceUnavailable};
  };
  const install=async(entry,source)=>{
    if(!isVersion(source.version))throw Error('No release version is configured for this plugin.');
    const archivePath=await sources.cacheArchive(entry,source);
    return verifyResult(await pluginManager.installBundle(archivePath,{expected:{name:entry.packageName,version:source.version}}));
  };
  const set=async(entry,enabled)=>verifyResult(await pluginManager.setBundleEnabled(entry.packageName,enabled));
  const stronger=(a,b)=>a==='restart-required'||b==='restart-required'?'restart-required':'applied';
  return Object.freeze({
    async suiteStatus() {
      const installed=await read();
      return Promise.all(entries.map(async entry=>{
        const bundle=installed.get(entry.packageName);
        try{return getStatus(entry,bundle,await describe(entry));}
        catch{return getStatus(entry,bundle,null,true);}
      }));
    },
    setModuleEnabled({id,enabled}={}) {
      return operation(async()=>{
        if(typeof enabled!=='boolean')throw Error('The requested toggle state must be a boolean.');
        const entry=entryFor(entries,id);
        const current=(await read()).get(entry.packageName);
        let application='applied';
        const source=current?.installed ? null : enabled ? await describe(entry) : null;
        if(enabled&&!current?.installed) {
          if(!source?.kind)throw Error('Install this plugin through DSH or configure a source.');
          application=await install(entry,source);
          const next=(await read()).get(entry.packageName);
          if(next?.installed&&!next.enabled) application=stronger(application,await set(entry,true));
          if(!next?.installed&&application==='applied')throw Error('DSH did not report the installation.');
        } else if(current?.installed&&Boolean(current.enabled)!==enabled) application=await set(entry,enabled);
        const status=getStatus(entry,(await read()).get(entry.packageName),source);
        if(application==='applied'&&status.enabled!==enabled)throw Error('DSH did not report the requested toggle state.');
        return {application,status};
      });
    },
    removeModule({id}={}) {
      return operation(async()=>{
        const entry=entryFor(entries,id);
        const before=(await read()).get(entry.packageName);
        if(before?.enabled)throw Error('Stop the Workshop plugin before uninstalling it.');
        const application=before?.installed
          ? verifyResult(await pluginManager.removeBundle(entry.packageName)) : 'applied';
        const next=(await read()).get(entry.packageName);
        if(next?.installed&&application==='applied')throw Error('DSH did not report the removal.');
        return {application,status:getStatus(entry,next,null)};
      });
    },
    upgradeModule({id,archivePath,targetVersion}={}) {
      return operation(async()=>{
        const entry=entryFor(entries,id);
        const before=(await read()).get(entry.packageName);
        if(!before?.installed)throw Error('Enable the plugin before upgrading it.');
        if(archivePath!==undefined)throw Error('Use the configured release source.');
        const source=await describe(entry);
        if(!source?.kind)throw Error('Update this plugin through DSH or configure a source.');
        if(targetVersion!==undefined&&targetVersion!==source.version)throw Error('The requested version no longer matches the release.');
        if(compareVersions(source.version,before.version)!==1)throw Error('The target must be a newer version of this plugin.');
        let application=await install(entry,source);
        const updated=(await read()).get(entry.packageName);
        if(updated?.installed&&Boolean(before.enabled)!==Boolean(updated.enabled))
          application=stronger(application,await set(entry,Boolean(before.enabled)));
        const status=getStatus(entry,(await read()).get(entry.packageName),source);
        if(application==='applied'&&(status.installedVersion!==source.version||status.enabled!==Boolean(before.enabled)))
          throw Error('DSH did not report the requested version and enablement state.');
        return {application,status};
      });
    },
  });
}
