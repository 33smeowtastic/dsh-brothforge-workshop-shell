import {readFile, writeFile, mkdir} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {dirname,join} from 'node:path';
import {build} from 'esbuild';
const root = fileURLToPath(new URL('./', import.meta.url));
const {name,version} = JSON.parse(await readFile(new URL('package.json', import.meta.url), 'utf8'));
const fontLicense=await readFile(new URL('licenses/Manrope-OFL.txt', import.meta.url),'utf8');
const {outputFiles:[client],metafile} = await build({
  absWorkingDir:root, entryPoints:['src/client.js'], bundle:true, format:'cjs',
  platform:'browser', target:'es2022', external:['react'], loader:{'.css':'text','.svg':'text','.mp3':'dataurl','.woff2':'dataurl'},
  write:false, metafile:true, sourcesContent:false, sourcemap:false, minify:true, legalComments:'inline',
});
for (const item of Object.values(metafile.outputs).flatMap(item=>item.imports)) {
  if (item.external && item.path !== 'react') throw Error('Unexpected runtime dependency');
}
const bundle = '/*!\n'+fontLicense+'\n*/\nwindow.__ModuleLoader__.load({id:'+JSON.stringify(name)+',factory(require){const module={exports:{}};\n'+client.text+'\nreturn module.exports;}});\n';
new Function('window',bundle);
await mkdir(new URL('dist/', import.meta.url), {recursive:true});
await writeFile(new URL('dist/client.js', import.meta.url),bundle);
console.log(name+' client: '+Buffer.byteLength(bundle)+' bytes');
await build({
  absWorkingDir:root,entryPoints:['server/install-dependency.js'],outfile:'dist/shell-activator.js',
  bundle:true,format:'esm',platform:'node',target:'node22',
});

// The classic script is also loaded from file://. Companion builds are included
// as real DSH registration functions, not proxies or substitutes.
const clients=[[name,version,bundle]];
for(const id of ['intro','particles','dial']){
  const sibling=join(dirname(root.replace(/[\\/]$/,'')),'dsh-brothforge-'+id);
  try{
    const pkg=JSON.parse(await readFile(join(sibling,'package.json'),'utf8'));
    const code=await readFile(join(sibling,'dist','client.js'),'utf8');
    if(pkg.name!=='@brothforge/dsh-'+id)throw Error('Unexpected companion package');
    clients.push([pkg.name,pkg.version,code]);
  }catch(error){
    if(error.code!=='ENOENT')throw error;
    console.log('Offline preview: build dsh-'+id+' first to include it.');
  }
}
const {outputFiles:[preview]}=await build({
  absWorkingDir:root,entryPoints:['integration/preview.js'],bundle:true,format:'iife',
  platform:'browser',target:'es2022',minify:true,write:false,legalComments:'inline',
});
const registration='window.__WORKSHOP_LOCAL_BUILDS__=()=>{\n'+clients.map(([, ,code])=>code).join('\n')+
  '\nreturn '+JSON.stringify(Object.fromEntries(clients.map(([id,version])=>[id,version])))+';\n};\n';
await writeFile(new URL('dist/preview.js',import.meta.url),registration+preview.text);
const template=await readFile(new URL('integration/preview.template.html',import.meta.url),'utf8');
await writeFile(new URL('integration/preview.html',import.meta.url),template.replace('<!-- preview entry -->',
  '<script defer src="../dist/preview.js"></script>'));
