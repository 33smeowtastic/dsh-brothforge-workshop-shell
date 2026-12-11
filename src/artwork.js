const initialPreferences = {follow:true,overrides:{}};

async function pocketRecord(profile, next) {
  const db = await new Promise((resolve,reject)=>{
    const request = indexedDB.open('brothforge-workshop-artwork:v1',1);
    request.onupgradeneeded = () => request.result.createObjectStore('pocket');
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  try {
    return await new Promise((resolve,reject)=>{
      const tx = db.transaction('pocket',next?'readwrite':'readonly');
      const bucket = tx.objectStore('pocket');
      const request = next ? bucket.put(next,profile) : bucket.get(profile);
      tx.oncomplete = () => resolve(request.result);
      tx.onabort = () => reject(tx.error ?? Error('Could not save Pocket images'));
    });
  } finally { db.close(); }
}

export function createArtworkClient(call) {
  const preview = document.documentElement.hasAttribute('data-bfw-preview');
  const filePocket = preview && location.protocol === 'file:' && new URLSearchParams(location.search).has('pocket');
  const pocket = filePocket || Boolean(document.querySelector('script[data-dsh-pocket-transport-shim="1"]'));
  const native = location.protocol === 'dsh-app:' && location.hostname === 'app';
  const listeners = new Set();
  let view = {mode:pocket?'pocket':native?'desktop':'local',ready:filePocket,follow:true,preview:filePocket};
  let revision = null, records = {}, preferences = initialPreferences, profile, disposed = false;
  let request, pending = Promise.resolve();
  const notify = () => { for (const listener of listeners) listener(); };
  const setView = patch => { view = {...view,...patch};notify(); };

  async function refresh() {
    if (preview || disposed) return;
    if (request) return request;
    request = (async()=>{
      const status = await call('artworkStatus',{revision});
      if (disposed) return;
      if (pocket && profile !== status.profile) preferences = await pocketRecord(status.profile) ?? initialPreferences;
      if (disposed) return;
      const changed = status.revision !== revision || profile !== status.profile;
      const mode = pocket ? 'pocket' : status.desktop ? 'desktop' : 'local';
      profile = status.profile;
      revision = status.revision;
      if (status.records) records = status.records;
      if (changed || !view.ready || view.mode !== mode) setView({mode,ready:true,follow:preferences.follow});
    })().catch(()=>{}).finally(()=>{request=undefined;});
    return request;
  }

  function serialize(fn) {
    const job = pending.then(fn);
    pending = job.catch(()=>{});
    return job;
  }

  async function savePreferences(next) {
    if (!filePocket) await pocketRecord(profile,next);
    preferences = next;
    setView({follow:next.follow});
  }

  const polling = preview ? null : setInterval(()=>{if(!document.hidden)void refresh();},1800);
  const resume = () => {if(!document.hidden)void refresh();};
  window.addEventListener('focus',resume);
  document.addEventListener('visibilitychange',resume);
  void refresh();

  return {
    snapshot:()=>view,
    subscribe(listener) {listeners.add(listener);return ()=>listeners.delete(listener);},
    base:id=>records[id],
    effective(id) {
      return pocket&&!preferences.follow ? {...records[id],...preferences.overrides[id]} : records[id];
    },
    hasOverride:id=>Object.hasOwn(preferences.overrides,id),
    setFollow(follow) {
      return serialize(async()=>{
        if (!pocket || !view.ready) throw Error('Pocket settings are unavailable');
        await savePreferences({...preferences,follow});
      });
    },
    update(id,patch,{clear=false,migrate=false}={}) {
      return serialize(async()=>{
        if (!view.ready) throw Error('Workshop images are unavailable');
        if (pocket) {
          if (preferences.follow || migrate) throw Error('Pocket is following the Desktop images');
          const overrides = {...preferences.overrides};
          if (clear) delete overrides[id];
          else overrides[id] = {...overrides[id],...patch};
          await savePreferences({...preferences,overrides});
        } else if (view.mode === 'desktop') {
          await call('saveArtwork',{id,...patch,...(migrate?{migrate:true}:{})});
          revision = null;
          if (request) await request;
          await refresh();
        } else throw Error('Desktop artwork transport is unavailable');
      });
    },
    dispose() {
      disposed = true;
      clearInterval(polling);
      window.removeEventListener('focus',resume);
      document.removeEventListener('visibilitychange',resume);
      listeners.clear();
    },
  };
}
