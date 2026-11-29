const root = new URL('./', document.baseURI);
const prefix = 'gallery:' + root.pathname + ':';
const key = name => new URL('__update/' + name, root).href;
const validId = id => typeof id === 'string' && /^[a-f0-9]{16}$/.test(id);
const build = document.documentElement.dataset.build;
const sourceName = 'e6viewer-source.zip';
const sourcePath = id => 'releases/' + id + '/' + sourceName;
const required = ['shell.bin', 'app.js', 'app.css', 'update.js', 'model.js', 'app.webmanifest', 'icon-192.png'];
const downloadConcurrency = 4;
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
const state = { build, ready:null, reloadRequired:false, status:'idle', detail:'', progress:null, parts:[], source:null };
let registration;
let inFlight;
let lastRun = 0;
let onChange = () => {};

function report(status, detail = '', progress = null) {
  Object.assign(state, { status, detail, progress });
  if (status !== 'download') state.parts = [];
  onChange(state);
}

async function request(url, cache = 'no-store', options = {}) {
  const {timeout=15000, headers, credentials, referrerPolicy, progress} = options;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeout);
  try {
    const response = await fetch(url, { cache, signal: controller.signal, redirect: 'error', headers, credentials, referrerPolicy });
    if (!response.ok) throw Error('HTTP ' + response.status);
    let bytes;
    if (progress && response.body) {
      const reader = response.body.getReader();
      const chunks = [];
      let received = 0;
      for (;;) {
        const {done,value} = await reader.read();
        if (done) break;
        chunks.push(value);
        received += value.byteLength;
        progress(received,response);
      }
      bytes = await new Blob(chunks).arrayBuffer();
    } else {
      bytes = await response.arrayBuffer();
    }
    return { bytes, response };
  } finally {
    clearTimeout(timer);
  }
}

function downloadQueue() {
  const pending = [];
  let running = 0;
  function start() {
    while (running < downloadConcurrency && pending.length) {
      const { url, options, resolve, reject } = pending.shift();
      running++;
      request(url, 'no-store', options).then(resolve, reject).finally(() => {
        running--;
        start();
      });
    }
  }
  return (url, options) => new Promise((resolve, reject) => {
    pending.push({ url, options, resolve, reject });
    start();
  });
}

const download = downloadQueue();

function validateParts(asset) {
  if (!asset || asset.parts === undefined) return;
  if (!Array.isArray(asset.parts) || !asset.parts.length || asset.parts.length > 128 || asset.size > 128 * 1024 ** 2) {
    throw Error('更新分块清单无效');
  }
  let total = 0;
  for (const part of asset.parts) {
    if (!part || !/^[a-f0-9]{64}$/.test(part.sha256) || part.path !== 'update-parts/' + part.sha256 + '.bin' ||
        !Number.isSafeInteger(part.size) || part.size <= 0 || part.size > 1024 ** 2) throw Error('更新分块清单无效');
    total += part.size;
  }
  if (total !== asset.size) throw Error('更新分块清单大小不符');
}

async function manifest(url) {
  const { bytes } = await request(url);
  const data = JSON.parse(new TextDecoder().decode(bytes));
  if (!validId(data.id) || !Array.isArray(data.files) || data.files.length !== required.length) throw Error('版本清单无效');
  for (const name of required) {
    const item = data.files.find(file => file.path === 'releases/' + data.id + '/' + name);
    if (!item || !/^[a-f0-9]{64}$/.test(item.sha256)) throw Error('版本清单文件不完整');
  }
  if (data.source != null && (data.source.path !== sourcePath(data.id) ||
      !/^[a-f0-9]{64}$/.test(data.source.sha256) ||
      !Number.isSafeInteger(data.source.size) || data.source.size <= 0)) {
    throw Error('源码包清单无效');
  }
  if (data.taxonomy != null && (data.taxonomy.path !== 'releases/' + data.id + '/recommendation-tags.json.gz' ||
      !/^[a-f0-9]{64}$/.test(data.taxonomy.sha256) ||
      !Number.isSafeInteger(data.taxonomy.size) || data.taxonomy.size <= 0)) {
    throw Error('标签索引清单无效');
  }
  validateParts(data.source);
  validateParts(data.taxonomy);
  return data;
}

const releaseFiles = release => [...release.files, ...[release.source, release.taxonomy].filter(Boolean)];

async function currentSource() {
  const cache = await caches.open(prefix + build);
  const url = new URL(sourcePath(build), root);
  const response = await cache.match(url);
  if (!response) {
    if (state.source) URL.revokeObjectURL(state.source.url);
    state.source = null;
  } else if (!state.source) {
    const archive = await response.blob();
    state.source = { url:URL.createObjectURL(archive), size:archive.size };
  }
}

function message(command, id) {
  const worker = navigator.serviceWorker.controller || registration?.active;
  if (!worker) throw Error('本机安装服务尚未启动');
  return new Promise((resolve, reject) => {
    const channel = new MessageChannel();
    const timer = setTimeout(() => {
      channel.port1.close();
      reject(Error('本机安装服务响应超时'));
    }, 20000);
    channel.port1.onmessage = event => {
      clearTimeout(timer);
      channel.port1.close();
      if (event.data.error) reject(Error(event.data.error));
      else resolve(event.data);
    };
    worker.postMessage({ command, id, build, requireSource:true }, [channel.port2]);
  });
}

async function complete(cache, release) {
  const verified = await (await cache.match(key('verified')))?.json().catch(() => null);
  if (verified?.id !== release.id || !Array.isArray(verified.files)) return false;
  const files = releaseFiles(release);
  const sealed = new Map(releaseFiles(verified).map(file => [file.path, file]));
  if (sealed.size !== files.length) return false;
  for (const file of files) {
    const entry = sealed.get(file.path);
    if (entry?.sha256 !== file.sha256 || entry.size !== file.size ||
        !await cache.match(new URL(file.path, root))) return false;
  }
  return true;
}

async function sha256(bytes) {
  return [...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))]
    .map(byte => byte.toString(16).padStart(2, '0')).join('');
}

function stagedPartKey(release, file, index) {
  return key('part/' + release.id + '/' + file.sha256 + '/' + index);
}

async function discardParts(cache, release, file) {
  if (!file.parts) return;
  await Promise.all(file.parts.map((_, index) => cache.delete(stagedPartKey(release, file, index))));
}

async function retryDownload(job) {
  try { return await job(); } catch { return job(); }
}

async function cacheDownload(cache, url, bytes) {
  try {
    await cache.put(url, new Response(bytes, {headers:{'Content-Length':String(bytes.byteLength)}}));
  } catch (error) {
    if (error.name !== 'QuotaExceededError') throw error;
  }
}

async function downloadParts(cache, release, file, fetchPart, progress) {
  const bytes = new Uint8Array(file.size);
  const parts = file.parts.map((part, index) => ({ ...part, index, offset:0 }));
  let offset = 0;
  for (const part of parts) {
    part.offset = offset;
    offset += part.size;
  }
  let next = 0;
  async function worker() {
    for (;;) {
      const part = parts[next++];
      if (!part) return;
      const local = stagedPartKey(release, file, part.index);
      const valid = async content => content?.byteLength === part.size &&
        (!part.sha256 || await sha256(content) === part.sha256);
      const saved = await cache.match(local);
      let content = saved && await saved.arrayBuffer();
      if (!await valid(content)) {
        try {
          content = await retryDownload(async () => {
            const result = await fetchPart(part);
            if (!await valid(result.bytes)) throw Error('分块校验失败');
            return result.bytes;
          });
        } catch (error) {
          throw Error('第 ' + (part.index + 1) + ' 块下载失败：' + error.message);
        }
        await cacheDownload(cache, local, content);
      }
      bytes.set(new Uint8Array(content), part.offset);
      progress(part.size);
    }
  }
  const work = await Promise.allSettled(Array.from({ length:Math.min(downloadConcurrency, parts.length) }, worker));
  const failure = work.find(result => result.status === 'rejected');
  if (failure) throw failure.reason;
  return bytes;
}

const tagExport = {id:'tag-export'};

export async function downloadTagExport(file, progress) {
  const cache = await caches.open(prefix+'tag-export:'+file.name);
  const savedUrl = key('tag-export/'+file.sha256);
  const options = {timeout:90000, credentials:'omit', referrerPolicy:'no-referrer'};
  const stored = await validatedCacheEntry(await cache.match(savedUrl),file);
  if (stored) {
    progress(stored.bytes.byteLength);
    return stored.bytes;
  }
  for (const url of await cache.keys()) {
    if (!url.url.includes('/'+file.sha256)) await cache.delete(url);
  }
  const whole = async () => retryDownload(async () => {
    progress(0);
    const {bytes} = await download(file.url, {...options, progress});
    if (!await verifiedFile(bytes,file)) throw Error('文件校验失败');
    return bytes;
  });
  let bytes;
  const blockSize = 1024 ** 2;
  if (file.size > blockSize) {
    file = {...file, parts:Array.from({length:Math.ceil(file.size / blockSize)}, (_,i) => ({
      size:Math.min(blockSize,file.size - i*blockSize)
    }))};
    const lastByte = blockSize - 1;
    const savedFirst = await cache.match(stagedPartKey(tagExport,file,0));
    const canResume = savedFirst?.headers.get('Content-Length') === String(blockSize);
    const first = canResume ? null : await download(file.url, {...options, headers:{Range:'bytes=0-'+lastByte},
      progress:(received,response) => { if (response.status === 200) progress(received); }}).catch(() => null);
    if (first?.response.status === 200 && await verifiedFile(first.bytes,file)) {
      bytes = first.bytes;
    } else if (canResume || first?.response.headers.get('Content-Range') === 'bytes 0-'+lastByte+'/'+file.size) {
      let received = 0, done = 0;
      bytes = await downloadParts(cache,tagExport,file,async part => {
        if (part.index === 0 && first) return first;
        const end = part.offset + part.size-1;
        const range = part.offset+'-'+end;
        const result = await download(file.url,{...options,headers:{Range:'bytes='+range}});
        if (result.response.status !== 206 || result.response.headers.get('Content-Range') !== 'bytes '+range+'/'+file.size) {
          throw Error('分块响应范围不符');
        }
        return result;
      }, size => {received += size; progress(received,{done:++done,total:file.parts.length});});
      if (!await verifiedFile(bytes,file)) {
        await discardParts(cache,tagExport,file);
        bytes = undefined;
      }
    }
  }
  bytes ??= await whole();
  await cacheDownload(cache,savedUrl,bytes);
  await discardParts(cache,tagExport,file);
  progress(bytes.byteLength);
  return bytes instanceof ArrayBuffer ? bytes : bytes.buffer;
}

async function verifiedFile(bytes,file) {
  return (file.size === undefined || bytes.byteLength === file.size) && await sha256(bytes) === file.sha256;
}

async function reusableFiles(id) {
  if (!validId(id) || !await caches.has(prefix + id)) return;
  const cache = await caches.open(prefix + id);
  const installed = await (await cache.match(key('verified')))?.json().catch(() => null);
  if (installed?.id !== id || !Array.isArray(installed.files)) return;
  const paths = new Map();
  for (const file of releaseFiles(installed)) paths.set(file.sha256, new URL(file.path, root));
  return { cache, paths };
}

async function validatedCacheEntry(response, file) {
  if (!response) return;
  const bytes = await response.arrayBuffer();
  if (await verifiedFile(bytes,file)) {
    return { bytes, type:response.headers.get('Content-Type') };
  }
}

async function stage(release, label, activeId) {
  const cache = await caches.open(prefix + release.id);
  if (await complete(cache, release)) return;
  await cache.delete(key('verified'));
  const files = releaseFiles(release);
  const installed = await reusableFiles(activeId);
  let done = 0;
  const parts = new Map(files.filter(file => file.parts?.length).map(file => [file, {
    name:file === release.source ? '源码包' : '标签索引',
    done:0, total:file.parts.length, received:0, size:file.size
  }]));
  state.parts = [...parts.values()];
  const publish = () => report('download', label, [done, files.length]);
  publish();
  const results = await Promise.allSettled(files.map(async file => {
    const url = new URL(file.path, root);
    const cached = await cache.match(url);
    const part = parts.get(file);
    const finish = async () => {
      await discardParts(cache, release, file);
      if (part) Object.assign(part, { done:part.total, received:part.size });
      done++;
      publish();
    };
    if (await validatedCacheEntry(cached, file)) return finish();

    const previous = installed?.paths.get(file.sha256);
    const local = previous && await validatedCacheEntry(await installed.cache.match(previous), file);
    let bytes = local?.bytes;
    let type = local?.type;
    if (!local && part) {
      bytes = await downloadParts(cache, release, file, block => download(new URL(block.path,root)), size => {
        part.done++;
        part.received += size;
        publish();
      });
      type = file === release.source ? 'application/zip' : 'application/gzip';
    } else if (!local) {
      const target = new URL(url);
      if (cached) target.searchParams.set('verify', file.sha256);
      const result = await download(target);
      bytes = result.bytes;
      type = result.response.headers.get('Content-Type');
    }
    if (!local && ((file.size && bytes.byteLength !== file.size) || await sha256(bytes) !== file.sha256)) {
      await discardParts(cache, release, file);
      throw Error('文件校验失败：' + file.path.split('/').pop());
    }
    const headers = { 'Content-Type': file.path.endsWith('/shell.bin') ? 'text/html; charset=utf-8' :
      file === release.source ? 'application/zip' : type || 'application/octet-stream' };
    if (file === release.source) headers['Content-Length'] = String(bytes.byteLength);
    try {
      await cache.put(url, new Response(bytes, { headers }));
    } catch (error) {
      if (!part || error.name !== 'QuotaExceededError') throw error;
      await discardParts(cache, release, file);
      await cache.put(url, new Response(bytes, { headers }));
    }
    await finish();
  }));
  const failure = results.find(result => result.status === 'rejected');
  if (failure) throw failure.reason;
  await cache.put(key('verified'), new Response(JSON.stringify(release)));
}

async function check() {
  await currentSource();
  if (!registration && !navigator.serviceWorker.controller) {
    registration = await Promise.race([
      navigator.serviceWorker.register(new URL('sw.js', root), { scope: root.pathname }),
      pause(10000).then(() => { throw Error('注册安装服务超时'); })
    ]);
    for (let i = 0; !registration.active && i < 60; i++) await pause(200);
  }
  const current = await message('state');
  state.reloadRequired = !!current.active && current.active !== build;
  if (state.reloadRequired) {
    state.ready = current.active;
    report('ready', '另一页面已切换当前版本');
    return;
  }
  if (current.ready && current.ready !== build && validId(current.ready)) {
    const cache = await caches.open(prefix + current.ready);
    const verified = await (await cache.match(key('verified')))?.json();
    state.ready = verified && await complete(cache, verified) ? current.ready : null;
  } else {
    state.ready = null;
  }
  if (!navigator.onLine) return report(state.ready ? 'ready' : 'offline');
  report('checking');
  if (!current.active || !state.source) {
    const installed = await manifest(new URL('releases/' + build + '/release.json', root));
    if (installed.id !== build || !installed.source) throw Error('当前版本源码清单不可用');
    await stage(installed, current.active ? '保存当前版本源码' : '保存当前版本');
    await currentSource();
    if (!current.active) await message('bootstrap', build);
  }
  const latest = await manifest(new URL('release.json?protocol=3', root));
  const timestamp = Date.parse(latest.publishedAt);
  if (latest.id === build || (Number.isFinite(timestamp) && timestamp < Number(document.documentElement.dataset.builtAt))) {
    return report(state.ready ? 'ready' : 'current');
  }
  if (current.retention) await message('reserve-release', latest.id);
  await stage(latest, '下载并校验新版', current.active ?? build);
  if (current.retention) {
    await message('ready-release', latest.id);
  } else {
    const metadata = await caches.open(prefix + 'state');
    await metadata.put(key('ready'), new Response(JSON.stringify(latest.id)));
  }
  state.ready = latest.id;
  report('ready');
}

export function checkUpdates(force = false) {
  if (inFlight) return inFlight;
  if (state.status === 'applying') return;
  if (!force && Date.now() - lastRun < 60000) return;
  lastRun = Date.now();
  const run = navigator.locks ? navigator.locks.request(prefix + 'update', check) : check();
  inFlight = run.catch(error => {
    report('error', navigator.onLine ? error.message : '设备离线');
  }).finally(() => { inFlight = null; });
  return inFlight;
}

export function startUpdates(listener) {
  onChange = listener;
  if (!('serviceWorker' in navigator) || !('caches' in window) || !crypto.subtle) return report('unsupported');
  report(navigator.onLine ? 'checking' : 'offline');
  checkUpdates(true);
  navigator.serviceWorker.getRegistration(root).then(current => current?.update()).catch(() => {});
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    Promise.resolve(inFlight).then(() => checkUpdates(true));
  });
  window.addEventListener('online', () => checkUpdates(true));
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) checkUpdates();
  });
  setInterval(() => { if (!document.hidden) checkUpdates(); }, 15 * 60 * 1000);
}

export async function applyUpdate() {
  if (!state.ready || inFlight || state.status === 'applying') return;
  report('applying');
  try {
    await message('apply', state.ready);
    try { sessionStorage.setItem('gallery.showUpdate', '1'); } catch {}
    location.reload();
  } catch (error) {
    state.ready = null;
    report('error', error.message);
  }
}
