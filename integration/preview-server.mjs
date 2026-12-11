import {createServer} from 'node:http';
import {once} from 'node:events';
import {join} from 'node:path';
import {readFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {root,fixture,syntheticUpdate,names,archivePath} from './fixture.mjs';

export async function preview(){
  const host=await fixture();
  for(const id of ['intro','particles','dial']){
    await host.manager.installBundle(archivePath(id),{expected:{name:names[id],version:'1.0.0'}});
  }
  const update=await syntheticUpdate(host.dir);
  const html=await readFile(new URL('./preview.html',import.meta.url));
  const client=await readFile(join(root,'dist','preview.js'));
  const json=(res,value,status=200)=>{
    res.writeHead(status,{'content-type':'application/json; charset=utf-8','cache-control':'no-store'});
    res.end(JSON.stringify(value));
  };
  const server=createServer(async(req,res)=>{
    try{
      const url=new URL(req.url,'http://localhost');
      if(url.pathname==='/'){
        res.writeHead(200,{'content-type':'text/html; charset=utf-8'});res.end(html);
      }else if(url.pathname==='/dist/preview.js'){
        res.writeHead(200,{'content-type':'text/javascript; charset=utf-8'});res.end(client);
      }else if(url.pathname==='/initial'){
        json(res,await host.manager.listBundles());
      }else if(url.pathname==='/bundle'){
        const record=host.manager.records.get(url.searchParams.get('name'));
        if(!record?.enabled||record.version!==url.searchParams.get('version'))return json(res,{error:'Unavailable'},404);
        const body=await readFile(join(record.path,'dist','client.js'));
        res.writeHead(200,{'content-type':'text/javascript; charset=utf-8','cache-control':'no-store'});res.end(body);
      }else if(url.pathname==='/rpc'&&req.method==='POST'){
        let raw='';
        for await(const chunk of req){raw+=chunk;if(raw.length>8192)throw Error('Bad request');}
        const {method,args}=JSON.parse(raw);
        const allowed=['suiteStatus','setModuleEnabled','removeModule','upgradeModule','setAppearance'];
        const name=allowed.find(name=>method==='brothforgeShell/'+name);
        if(!name)return json(res,{ok:false,error:'Unknown method'},400);
        const value=await host.shell[name](args);
        const mutation=['setModuleEnabled','upgradeModule','removeModule'].includes(name);
        return json(res,{ok:true,value,bundles:mutation?await host.manager.listBundles():undefined});
      }else{
        json(res,{error:'Not found'},404);
      }
    }catch(error){
      json(res,{ok:false,error:error.message},400);
    }
  });
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  return {
    url:'http://127.0.0.1:'+server.address().port,
    dir:host.dir,
    calls:host.manager.calls,
    versions:()=>[...host.manager.records.values()].map(({name,version,enabled})=>[name,version,enabled]),
    releaseUpdate(){host.sources.particles={archivePath:update,version:'1.0.1'};},
    openLatest(){return host.sources.particles.version;},
    close:()=>new Promise((resolve,reject)=>server.close(error=>error?reject(error):resolve())),
  };
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const host=await preview();
  if(process.argv.includes('--with-update'))host.releaseUpdate();
  console.log('Workshop preview: '+host.url);
}
