import {readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createSources} from './source.js';
import {isVersion} from '../src/catalog.js';

const packageName = '@brothforge/workshop-shell';
const pendingKey = Symbol.for('@brothforge/workshop-shell/native-install');
const startupKey = Symbol.for('@brothforge/workshop-shell/startup-check');

async function ensureShell(manager, profileDirectory) {
  const installedShell = async () => (await manager.listBundles()).find(bundle => bundle.name === packageName && bundle.installed);
  const current = await installedShell();
  if (current?.enabled && !current.error) return;
  let result;
  if (current) {
    result = await manager.setBundleEnabled(packageName, true);
  } else {
    const {version, sha256} = JSON.parse(await readFile(new URL('./release.json', import.meta.url), 'utf8'));
    if (!isVersion(version) || !/^[a-f0-9]{64}$/.test(sha256 ?? '')) throw Error('Invalid Workshop Shell release metadata');
    const sources = createSources({cacheDirectory:join(profileDirectory,'.brothforge','archives')});
    const archivePath = await sources.cacheArchive({packageName}, {
      kind:'local', version, sha256, archivePath:fileURLToPath(new URL('./workshop-shell.tgz',import.meta.url)),
    });
    result = await manager.installBundle(archivePath,{expected:{name:packageName,version},enabled:true});
  }
  if (result?.application === 'restart-required' && !result.error) return;
  const enabled = await installedShell();
  if (!enabled?.enabled || enabled.error) {
    throw Error('DSH could not enable Workshop Shell ('+(result?.error?.code ?? result?.application ?? 'unknown')+')');
  }
}

export const inject = ['pluginManager','profileContext','appReady'];
export function activateShell(ctx, feature) {
  const manager = ctx.pluginManager;
  const {dir,startedBundles} = ctx.profileContext;
  const logger = ctx.logger;
  const ensure = () => {
    const pending = globalThis[pendingKey] ??= new Map();
    if (pending.has(dir)) return;
    const task = ensureShell(manager,dir).catch(error => {
      logger.warn('Workshop Shell setup failed: %s', error.message);
    }).finally(() => pending.delete(dir));
    pending.set(dir,task);
  };
  // A settled operation is outside both the profile lock and the HMR transaction.
  ctx.on('plugin-manager/operation', operation => {
    if (operation.phase === 'settled' && operation.target === feature && operation.application === 'applied' &&
        (operation.reason === 'install' || (operation.reason === 'bundle' && operation.enabled === true))) ensure();
  });
  if (startedBundles.includes(feature)) ctx.on('dispose',ctx.appReady.onReady(() => {
    const checked = globalThis[startupKey] ??= new Set();
    if (checked.has(dir)) return;
    checked.add(dir);
    ensure();
  }));
}
