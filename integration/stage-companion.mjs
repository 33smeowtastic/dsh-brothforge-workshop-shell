import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {readFile, mkdir, writeFile} from 'node:fs/promises';
import {resolve, join} from 'node:path';
import {isVersion} from '../src/catalog.js';

const [archivePath, ...companions] = process.argv.slice(2);
if (!archivePath || !companions.length) throw Error('Usage: node integration/stage-companion.mjs <shell.tgz> <companion-repo>...');
const archive = resolve(archivePath);
const bytes = await readFile(archive);
const member = name => execFileSync('tar',['-xOf',archive,name],{maxBuffer:1024*1024});
const {name,version} = JSON.parse(member('package/package.json'));
if (name !== '@brothforge/workshop-shell' || !isVersion(version) || bytes.length > 32*1024*1024) {
  throw Error('Expected a built Workshop Shell release archive');
}
const installer = member('package/dist/shell-activator.js');
const sha256 = createHash('sha256').update(bytes).digest('hex');
for (const repo of companions) {
  const target = resolve(repo);
  const feature = JSON.parse(await readFile(join(target,'package.json'),'utf8'));
  if (!['intro','particles','dial'].some(id=>feature.name==='@brothforge/dsh-'+id)) throw Error('Invalid companion: '+target);
  const stage = join(target,'dist','workshop-shell');
  await mkdir(stage,{recursive:true});
  await writeFile(join(stage,'activate.js'),installer);
  await writeFile(join(stage,'workshop-shell.tgz'),bytes);
  await writeFile(join(stage,'release.json'),JSON.stringify({version,sha256})+'\n');
  console.log(feature.name+' includes Workshop Shell '+version+' '+sha256);
}
