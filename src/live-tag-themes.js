import { accountCacheKey, readTagCache, sourceRequestAccount, sourceURL, throttleSource, writeTagCache } from './model.js';
import { readJSON } from './tag-wiki.js';
import { snapshotFacts } from './tag-snapshot.js';
import assets from './semantic-assets.json';
import head from './semantic-head.json';
import workerSource from './semantic.workertext';


const cacheName = 'e6viewer:semantic-assets:' + assets.version;
const hex = bytes => Array.from(new Uint8Array(bytes), b => b.toString(16).padStart(2, '0')).join('');
const digest = async bytes => hex(await crypto.subtle.digest('SHA-256', bytes));
const root = () => new URL('semantic/' + assets.version + '/', document.baseURI).href;

async function prepare(signal) {
  const cache = await caches.open(cacheName);
  for (const [name, expected] of Object.entries(assets.files)) {
    signal.throwIfAborted();
    const url = root() + name;
    if (await cache.match(url)) continue;
    const response = await fetch(url, {signal, credentials:'same-origin'});
    if (!response.ok) throw Error('模型资源下载失败');
    const bytes = await response.arrayBuffer();
    if (bytes.byteLength !== expected.bytes || await digest(bytes) !== expected.sha256) throw Error('模型资源校验失败');
    signal.throwIfAborted();
    await cache.put(url, new Response(bytes, {headers:{
      'Content-Type':name.endsWith('.wasm') ? 'application/wasm' : /\.m?js$/.test(name) ? 'text/javascript' :
        name.endsWith('.json') ? 'application/json' : 'application/octet-stream'
    }})).catch(error => {
      if (error.name !== 'QuotaExceededError') throw error;
      // The worker can still load the verified, immutable URL while online.
    });
  }
}

async function requestList(path, params, signal, account) {
  const url = sourceURL('/' + path + '.json');
  url.search = new URLSearchParams({...params, _client:'e6viewer/1.0'});
  await throttleSource(signal);
  const response = await readJSON(url, signal, {account});
  const entries = Array.isArray(response) ? response : response?.[path];
  if (!Array.isArray(entries)) throw Error('标签资料格式异常');
  return entries;
}

async function relations(kind, name, signal, account) {
  const result = [];
  for (let page = 1; ; page++) {
    const rows = await requestList(kind, {'search[antecedent_name]':name, 'search[status]':'active', limit:100, page}, signal, account);
    result.push(...rows.filter(r => r.status === 'active' && r.antecedent_name === name).map(r => r.consequent_name));
    if (rows.length < 100) return result;
  }
}

async function remoteFacts(tag, signal, account) {
  let name = tag;
  const seen = new Set();
  while (!seen.has(name)) {
    seen.add(name);
    const [target] = await relations('tag_aliases', name, signal, account);
    if (!target) break;
    name = target;
  }
  const parents = [...new Set(await relations('tag_implications', name, signal, account))].sort();
  const pages = await requestList('wiki_pages', {'search[title]':name, 'search[hide_deleted]':'yes'}, signal, account);
  const page = pages.find(p => p.title === name && !p.is_deleted);
  const timestamp = Date.parse(page?.updated_at);
  const seconds = Number.isFinite(timestamp) ? Math.floor(timestamp/1000) : 0;
  const definition = (page?.body || '').split(/\r?\n/).map(line => line.trim()).find(line =>
    line && !/^(?:thumb\s|h\d\.|\*|\[(?:#|\/|section|quote|sup))/i.test(line)) || '';
  return {name, parents, seconds, definition:definition.slice(0,2048)};
}


async function facts({name, parents, seconds, definition}) {
  const revision = (await digest(new TextEncoder().encode(JSON.stringify([name, seconds, parents])))).slice(0,16);
  const plain = definition.replace(/\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g, (_, title, label) => label || title)
    .replace(/\[[^\]]*\]|https?:\/\/\S+/g, ' ').split(/\s+/).slice(0, 60).join(' ');
  return {name, parents, revision, text:name.replaceAll('_',' ') + '. ' + plain};
}

function startClassifier(signal) {
  const url = URL.createObjectURL(new Blob([workerSource], {type:'text/javascript'}));
  const worker = new Worker(url, {type:'module'});
  let first = true;
  const close = () => { worker.terminate(); URL.revokeObjectURL(url); };
  return {
    close,
    predict(text, parents) {
      return new Promise((resolve, reject) => {
        const abort = () => finish(reject, Error('已取消'));
        const timer = setTimeout(() => finish(reject, Error('本机推理超时')), 90000);
        function finish(callback, value) {
          clearTimeout(timer);
          signal.removeEventListener('abort', abort);
          worker.onerror = worker.onmessage = null;
          callback(value);
        }
        if (signal.aborted) return abort();
        signal.addEventListener('abort', abort, {once:true});
        worker.onerror = () => finish(reject, Error('本机无法启动模型'));
        worker.onmessage = ({data}) => data.error ? finish(reject, Error(data.error)) : finish(resolve, data.themes);
        worker.postMessage({text, parents, ...(first ? {root:root(), head} : {})});
        first = false;
      });
    }
  };
}

export async function refreshThemes(tags, index, revisions, signal, update, status) {
  const account = sourceRequestAccount();
  const version = document.documentElement.dataset.build || assets.version;
  const key = tag => accountCacheKey(version + '/' + tag, account);
  const group = 'live-tag-themes';
  const records = await Promise.all(tags.map(tag => readTagCache(group, key(tag))));
  signal.throwIfAborted();
  const local = await snapshotFacts(tags).catch(() => null);
  signal.throwIfAborted();
  const pending = [];
  tags.forEach((tag, i) => {
    const record = records[i];
    if (record?.value.themes?.length) update(tag, record.value.themes);
    if (local || navigator.onLine !== false) pending.push({tag, source:local?.[i], previous:record?.value});
  });
  if (!pending.length) return;
  // Resolve unindexed names before revalidating known entries.
  pending.sort((a,b) => Number(Object.hasOwn(index,a.tag)) - Number(Object.hasOwn(index,b.tag)));
  let classifier;
  let networkLookups = 0;
  try {
    for (const {tag, source, previous} of pending) {
      signal.throwIfAborted();
      let data = source;
      if (!data) {
        const cacheKey = accountCacheKey(tag, account);
        const cached = await readTagCache('live-tag-facts', cacheKey);
        signal.throwIfAborted();
        if (cached && Date.now() - cached.saved < 24 * 60 * 60 * 1000) {
          data = cached.value;
        } else {
          // Keep a long tag list from monopolizing the source API.
          if (networkLookups >= 6) continue;
          networkLookups++;
          status('正在联网查询标签资料…');
          data = await remoteFacts(tag, signal, account);
          signal.throwIfAborted();
          await writeTagCache('live-tag-facts', cacheKey, data, 4096);
        }
      }
      const info = await facts(data);
      if (previous?.revision === info.revision) continue;
      let themes;
      if (revisions[tag] === info.revision) {
        if (!previous?.themes) continue;
        themes = null;
      }
      else {
        if (!classifier) {
          status('正在准备本机分类模型…');
          await prepare(signal);
          signal.throwIfAborted();
          classifier = startClassifier(signal);
        }
        status('正在本机归类…');
        const parents = info.parents.flatMap(p => Object.hasOwn(index, p) ? index[p] : []);
        const prediction = await classifier.predict(info.text, parents);
        themes = prediction.length ? prediction : null;
      }
      signal.throwIfAborted();
      update(tag, themes || (Object.hasOwn(index,tag) ? index[tag] : []));
      await writeTagCache(group, key(tag), {revision:info.revision, themes}, 2048);
    }
  } finally {
    classifier?.close();
  }
}
