export const sources = {
  e621: { name:'e621', origin:'https://e621.net', interval:700 },
  floofgens: { name:'Floofgens', origin:'https://floofgens.net', interval:1000 }
};

export const sourceSetting = 'gallery.source';
function selectedSource() {
  const requested = new URLSearchParams(globalThis.location?.search).get('source');
  if (Object.hasOwn(sources, requested)) return requested;
  try {
    const stored = localStorage.getItem(sourceSetting);
    if (Object.hasOwn(sources, stored)) return stored;
  } catch {}
  return 'e621';
}

export const sourceId = selectedSource();
export const source = sources[sourceId];
// Retain all existing e621 storage keys and isolate the second site's numeric IDs.
export const sourceSuffix = sourceId === 'e621' ? '' : ':' + sourceId;
export const offlinePostKey = id => sourceSuffix ? sourceId + '-' + id : id;
export const sourceURL = path => new URL(path, source.origin);

export const accountStorageKey = id => 'gallery.' + id + '.account';
const sourceAccounts = new Map();
export const getSourceAccount = id => sourceAccounts.get(id);
export function setSourceAccount(id, account) {
  if (account) sourceAccounts.set(id, { ...account, sourceId:id });
  else sourceAccounts.delete(id);
}
export function sourceRequestAccount() {
  const account = getSourceAccount(sourceId);
  return account?.key && account.scope ? account : null;
}
export const accountCacheKey = (key, account) => account ? account.scope + ':' + key : key;

export class SourceAccountError extends Error {
  constructor(siteName) {
    super(siteName + ' 拒绝了账号认证，请在设置中重新连接账号。');
  }
}

export async function fetchSourceAPI(url, options, account) {
  const endpoint = new URL(url);
  const site = Object.hasOwn(sources, account?.sourceId) ? sources[account.sourceId] : null;
  const authenticate = account?.key && endpoint.origin === site?.origin &&
    !endpoint.username && !endpoint.password && endpoint.pathname.endsWith('.json');
  if (!authenticate) return fetch(url, options);

  const credentials = new TextEncoder().encode(account.username + ':' + account.key);
  const headers = new Headers(options.headers);
  headers.set('Authorization', 'Basic ' + btoa(String.fromCharCode(...credentials)));
  headers.set('Accept', 'application/json');
  const response = await fetch(url, { ...options, headers, cache:'no-store', redirect:'error' });
  if (response.status === 401) throw new SourceAccountError(site.name);
  return response;
}

export const mediaHost = url => url.protocol === 'https:' && !url.username && !url.password &&
  /^static\d*\.(?:e621|e926|floofgens)\.net$/.test(url.hostname) && url.pathname.startsWith('/data/');

const weights = { artist: 2.2, character: 1.8, species: 1.3, general: 1, copyright: 1.1, meta: .15 };
const day = 86400000;
const catalogLimit = 3000;
const catalog = new Map();
let database;
let catalogReady;
const tagGroups = [...Object.keys(weights), 'lore', 'invalid', 'contributor'];
export const validTag = value => typeof value === 'string' && /^[^\s:~\-][^\s:]*$/u.test(value) && value.length <= 128;
const safeMedia = value => {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password &&
      /^(?:[a-z0-9-]+\.)*(?:e621|e926|floofgens)\.net$/i.test(url.hostname) ? url.href : '';
  } catch { return ''; }
};
const normalizeIDs = ids => Array.isArray(ids)
  ? [...new Set(ids.filter(id => Number.isSafeInteger(id) && id > 0))] : [];
const mediaURLs = (...values) => [...new Set(values.map(safeMedia).filter(Boolean))];

export function normalize(post) {
  if (!Number.isSafeInteger(post?.id) || post.id < 1 || !['s','q','e'].includes(post.rating)) return null;
  const tagSource = Array.isArray(post.tags) ? { general: post.tags } : post.tags;
  const tags = Object.fromEntries(tagGroups.map(type => [type,
    Array.isArray(tagSource?.[type]) ? [...new Set(tagSource[type].filter(validTag))] : []
  ]));
  const files = post.files;
  const preview = mediaURLs(files?.preview?.jpg, files?.preview?.webp, post.preview?.url);
  const sample = mediaURLs(files?.sample?.jpg, files?.sample?.webp, post.sample?.url);
  const original = safeMedia(files?.original?.url) || safeMedia(post.file?.url);
  const videoSources = mediaURLs(files?.video?.samples?.['480p']?.url, files?.video?.variants?.mp4?.url,
    files?.video?.samples?.['720p']?.url, original, files?.video?.variants?.webm?.url);
  const md5 = files?.meta?.md5 ?? post.file?.md5;
  const duration = [files?.meta?.duration, post.file?.duration, post.duration]
    .filter(value => typeof value === 'number' || typeof value === 'string')
    .map(Number).find(seconds => Number.isFinite(seconds) && seconds > 0) ?? null;
  const commentCount = post.stats?.comment_count ?? post.comment_count;
  return {
    id: post.id, rating: post.rating, tags,
    poolIds: Array.isArray(post.pools ?? post.pool_ids) ? normalizeIDs(post.pools ?? post.pool_ids) : undefined,
    width: Number(files?.original?.width ?? files?.meta?.width ?? post.file?.width) || null,
    height: Number(files?.original?.height ?? files?.meta?.height ?? post.file?.height) || null,
    fileBytes: Number(files?.meta?.size ?? post.file?.size) || null,
    createdAt: post.created_at ?? null,
    updatedAt: post.updated_at ?? null,
    favorites: Number(post.stats?.fav_count ?? post.fav_count) || 0,
    comments: Number(commentCount) || 0,
    commentCountKnown: Number.isSafeInteger(commentCount) && commentCount >= 0,
    score: Number(post.stats?.score?.total ?? post.score?.total ?? post.score) || 0,
    preview: preview[0] || '', previewSources: preview,
    sample: sample[0] || '', sampleSources: sample,
    original, videoSources, duration,
    md5: /^[a-f0-9]{32}$/i.test(md5 ?? '') ? md5.toLowerCase() : '',
    extension: String(files?.meta?.ext ?? post.file?.ext ?? '').toLowerCase(),
    description: typeof post.description === 'string' ? post.description.slice(0, 4000) : ''
  };
}

export function connectDB() {
  return database ??= new Promise((resolve, reject) => {
    const request = indexedDB.open('gallery-local' + sourceSuffix, 1);
    request.onupgradeneeded = () => request.result.createObjectStore('posts', { keyPath: 'id' });
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(Error('本机数据库被其他页面占用'));
  });
}
const personalRecord = record => record.opens || record.favorite || record.hidden || record.kept || record.recommendLess || record.engagement;

function readCatalog(db) {
  return catalogReady ??= new Promise((resolve, reject) => {
    const request = db.transaction('posts').objectStore('posts').getAll();
    request.onsuccess = () => {
      for (const record of request.result) if (record.post) catalog.set(record.id, record);
      resolve();
    };
    request.onerror = () => reject(request.error);
  });
}

export async function readRecords(db) {
  await readCatalog(db);
  return [...catalog.values()].filter(personalRecord);
}

export function rememberRecord(record) {
  if (record?.post) catalog.set(record.id, record);
}

async function indexPosts(posts, indexedAt = Date.now()) {
  if (!posts.length) return;
  const db = await connectDB();
  await readCatalog(db);
  return new Promise((resolve, reject) => {
    const tx = db.transaction('posts', 'readwrite');
    const store = tx.objectStore('posts');
    const updated = [];
    const removed = [];
    let pending = posts.length;
    const addedIds = new Set(posts.map(post => post.id));
    for (const post of posts) {
      const request = store.get(post.id);
      request.onsuccess = () => {
        const record = request.result ?? { id:post.id, opens:0, time:0, skips:0 };
        if (!record.post || (record.indexedAt ?? record.lastSeen ?? 0) <= indexedAt) {
          const snapshot = { ...record, post:{ ...post, duration:post.duration ?? record.post?.duration ?? null }, indexedAt };
          store.put(snapshot);
          updated.push(snapshot);
        }
        if (--pending) return;
        const scan = store.getAll();
        scan.onsuccess = () => {
          const recent = scan.result.filter(record => !personalRecord(record))
            .sort((a,b) => Number(addedIds.has(b.id)) - Number(addedIds.has(a.id)) || (b.indexedAt ?? 0) - (a.indexedAt ?? 0));
          for (const entry of recent.slice(catalogLimit)) {
            removed.push(entry.id);
            store.delete(entry.id);
          }
        };
      };
    }
    tx.oncomplete = () => { for (const record of updated) rememberRecord(record); for (const id of removed) catalog.delete(id); resolve(); };
    tx.onabort = () => reject(tx.error || Error('无法保存帖子索引'));
  });
}

export const localPost = id => catalog.get(id)?.post;

export function localPosts() {
  return [...catalog.values()].map(record => record.post);
}

function numericRange(value, expression) {
  if (value == null) return false;
  if (expression.startsWith('>=')) return value >= Number(expression.slice(2));
  if (expression.startsWith('<=')) return value <= Number(expression.slice(2));
  if (expression.startsWith('>')) return value > Number(expression.slice(1));
  if (expression.startsWith('<')) return value < Number(expression.slice(1));
  const [start, end] = expression.split('..');
  return end == null ? value === Number(start) : (!start || value >= Number(start)) && (!end || value <= Number(end));
}

export function compileLocalPostSearch(query, rating) {
  const tokens = query.toLowerCase().trim().split(/\s+/).filter(Boolean);
  const order = tokens.find(word => word.startsWith('order:'))?.slice(6);
  const words = tokens.filter(word => !word.startsWith('order:'));
  const choice = words.filter(word => word.startsWith('~')).map(word => word.slice(1));
  const match = post => {
    if (rating !== 'all' && post.rating !== rating) return false;
    if (!words.length) return true;
    const tags = new Set(Object.values(post.tags).flat().map(tag => tag.toLowerCase()));
    return (!choice.length || choice.some(tag => tags.has(tag))) && words.every(word => {
      if (word.startsWith('~')) return true;
      if (word.startsWith('rating:')) return rating !== 'all' || post.rating === word.slice(7);
      if (/^-?id:/.test(word)) {
        const values = word.slice(word.indexOf(':') + 1);
        const found = values.includes(',') ? values.split(',').some(id => Number(id) === post.id) : numericRange(post.id, values);
        return word.startsWith('-') ? !found : found;
      }
      if (word.startsWith('score:')) return numericRange(post.score, word.slice(6));
      if (word.startsWith('date:')) {
        const expr = word.slice(5);
        const date = Date.parse(post.createdAt);
        if (!Number.isFinite(date)) return false;
        const periods = { day:1, week:7, month:30, year:365 };
        if (periods[expr]) return date >= Date.now() - day * periods[expr];
        const dates = expr.replace(/\d{4}-\d{2}-\d{2}/g, text => String(Date.parse(text) / day));
        return numericRange(Math.floor(date / day), dates);
      }
      if (word.includes(':')) return false;
      const term = word.replace(/^-/, '');
      return word.startsWith('-') ? !tags.has(term) : tags.has(term);
    });
  };
  const orders = {
    id:(a,b) => a.id - b.id, score:(a,b) => b.score - a.score, hot:(a,b) => b.score - a.score,
    score_asc:(a,b) => a.score - b.score, duration:(a,b) => (b.duration ?? 0) - (a.duration ?? 0),
    favcount:(a,b) => (b.favorites ?? 0) - (a.favorites ?? 0), comment_count:(a,b) => (b.comments ?? 0) - (a.comments ?? 0),
    updated:(a,b) => (Date.parse(b.updatedAt) || 0) - (Date.parse(a.updatedAt) || 0)
  };
  const compare = Object.hasOwn(orders, order) ? orders[order] : null;
  return { match, compare };
}

export function searchLocalPosts(query, rating, page = 1, limit = 36) {
  const { match, compare } = compileLocalPostSearch(query, rating);
  const result = localPosts().filter(match).sort((a,b) => (compare?.(a,b) || b.id - a.id));
  return { posts:result.slice((page - 1) * limit, page * limit), more:result.length > page * limit, local:true, stale:true };
}

export function saveRecord(db, post, action) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction('posts', 'readwrite');
    const records = tx.objectStore('posts');
    const request = records.get(post.id);
    let record;
    request.onsuccess = () => {
      record = request.result || { id: post.id, post, opens: 0, time: 0, skips: 0 };
      const snapshot = record.indexedAt && record.post ? record.post : post;
      record.post = { ...snapshot, duration:post.duration ?? snapshot.duration ?? record.post?.duration ?? null };
      if (action.type === 'open') {
        record.firstSeen ||= Date.now();
        record.lastSeen = Date.now();
        record.opens++;
      }
      if (action.type === 'time') {
        record.time += action.seconds;
        if (action.skip) record.skips++;
      }
      if (action.type === 'engagement' && action.seconds > (record.engagement?.seconds ?? 0)) {
        record.engagement = { kind:action.kind, seconds:action.seconds };
      }
      if (action.type === 'offline') record.kept = true;
      if (action.type === 'favorite') record.favorite = !record.favorite;
      if (action.type === 'hide') record.hidden = !record.hidden;
      if (action.type === 'recommend-less') record.recommendLess = !record.recommendLess;
      records.put(record);
    };
    tx.oncomplete = () => { rememberRecord(record); resolve(record); };
    tx.onabort = () => reject(tx.error || Error('保存失败'));
  });
}

export function backupRecord(entry) {
  const raw = entry?.post;
  if (!raw || raw.id !== entry.id) return null;
  const nonnegative = value => Number.isFinite(value) && value > 0 ? value : 0;
  const date = value => typeof value === 'string' && Number.isFinite(Date.parse(value)) ? value : null;
  const post = normalize({
    id:raw.id, rating:raw.rating, tags:raw.tags, description:raw.description,
    created_at:date(raw.createdAt), updated_at:date(raw.updatedAt),
    score:Number.isFinite(raw.score) ? raw.score : 0,
    fav_count:nonnegative(raw.favorites), comment_count:nonnegative(raw.comments),
    preview:{ url:raw.preview }, sample:{ url:raw.sample },
    file:{
      url:raw.original, width:nonnegative(raw.width), height:nonnegative(raw.height),
      size:nonnegative(raw.fileBytes), duration:nonnegative(raw.duration),
      md5:typeof raw.md5 === 'string' ? raw.md5 : '',
      ext:typeof raw.extension === 'string' ? raw.extension.slice(0, 16) : ''
    }
  });
  if (!post) return null;
  for (const key of ['preview', 'sample', 'video']) {
    const sources = key + 'Sources';
    post[sources] = mediaURLs(...(Array.isArray(raw[sources]) ? raw[sources].slice(0, 16) : []), ...post[sources]);
  }
  post.commentCountKnown = raw.commentCountKnown === true;
  const record = { id:post.id, post,
    opens:Math.floor(nonnegative(entry.opens)), time:nonnegative(entry.time), skips:Math.floor(nonnegative(entry.skips)) };
  const engagement = entry.engagement;
  if (['image', 'video'].includes(engagement?.kind) && nonnegative(engagement.seconds)) {
    record.engagement = { kind:engagement.kind, seconds:engagement.seconds };
  }
  for (const key of ['firstSeen', 'lastSeen']) {
    const value = nonnegative(entry[key]);
    if (value) record[key] = value;
  }
  for (const key of ['favorite', 'hidden', 'recommendLess']) {
    if (typeof entry[key] === 'boolean') record[key] = entry[key];
  }
  return record;
}

function mergeBackupRecord(local, incoming) {
  if (!local) return incoming;
  const merged = { ...incoming, ...local };
  for (const key of ['opens', 'time', 'skips', 'lastSeen']) {
    merged[key] = Math.max(local[key] ?? 0, incoming[key] ?? 0);
  }
  if ((incoming.engagement?.seconds ?? 0) > (local.engagement?.seconds ?? 0)) merged.engagement = incoming.engagement;
  merged.firstSeen = Math.min(local.firstSeen || Infinity, incoming.firstSeen || Infinity);
  if (!Number.isFinite(merged.firstSeen)) delete merged.firstSeen;
  merged.post = { ...incoming.post, ...local.post, duration:local.post?.duration ?? incoming.post.duration };
  return merged;
}

export function restoreBackupRecords(db, entries) {
  if (!entries.length) return Promise.resolve([]);
  return new Promise((resolve, reject) => {
    const tx = db.transaction('posts', 'readwrite');
    const store = tx.objectStore('posts');
    const restored = [];
    for (const entry of entries) {
      const request = store.get(entry.id);
      request.onsuccess = () => {
        const record = mergeBackupRecord(request.result, entry);
        if (!personalRecord(record)) return;
        store.put(record);
        restored.push(record);
      };
    }
    tx.oncomplete = () => {
      for (const record of restored) rememberRecord(record);
      resolve(restored);
    };
    tx.onabort = () => reject(tx.error || Error('无法恢复浏览记录'));
  });
}

export function matchesTags(post, tags) {
  return tags.size > 0 && Object.values(post.tags).some(group => group.some(tag => tags.has(tag.toLowerCase())));
}

export function profile(records, ignoredTags = new Set(), canonical = name => name.toLowerCase()) {
  const ignored = new Set([...ignoredTags].map(canonical));
  const scores = new Map();
  for (const item of records) {
    const elapsed = Math.max(0, Date.now() - (item.lastSeen || Date.now()));
    const signal = (Math.min(35, item.time) / 16 + Math.min(4, Math.max(0, item.opens - 1)) / 3
      - Math.min(item.skips, 3) * .32) * Math.exp(-elapsed / (60 * day))
      + (item.favorite ? 5 : 0) - (item.hidden ? 6 : 0) - (item.recommendLess ? 6 : 0);
    for (const [group, tags] of Object.entries(item.post.tags)) {
      if (!Object.hasOwn(weights, group)) continue;
      const included = [...new Set(tags.map(canonical))].filter(tag => !ignored.has(tag));
      if (!included.length) continue;
      const share = signal * weights[group] / Math.sqrt(included.length);
      for (const tag of included) scores.set(tag, (scores.get(tag) || 0) + share);
    }
  }
  return scores;
}
export function ranked(posts, records, scores, rating) {
  const blocked = new Set();
  const digests = new Set();
  for (const record of records) if (record.opens || record.hidden || record.favorite) {
    blocked.add(record.id);
    if (record.post.md5) digests.add(record.post.md5);
  }
  const used = new Set();
  return posts.filter(post => {
    if (rating !== 'all' && post.rating !== rating) return false;
    if (blocked.has(post.id) || (post.md5 && digests.has(post.md5)) || used.has(post.id)) return false;
    used.add(post.id);
    return true;
  }).map(post => {
    const matches = [...new Set(Object.values(post.tags).flat())].map(tag => [tag, scores.get(tag) || 0]);
    const relevant = matches.filter(([, score]) => score > .1).sort((a,b) => b[1] - a[1]);
    const positive = relevant.slice(0,5).reduce((total, [, score], i) => total + Math.log1p(score) / Math.sqrt(i + 1), 0);
    const penalty = matches.reduce((total, [, score]) => total + (score < 0 ? Math.min(2, Math.log1p(-score)) : 0), 0);
    return { ...post, reasons: relevant.slice(0,3).map(([tag]) => tag),
      rank: positive - penalty + Math.log1p(Math.max(0, post.score)) * .19 };
  }).sort((a,b) => b.rank - a.rank || b.id - a.id);
}

const pageCache = 'e6viewer:post-lists:2' + sourceSuffix;
const legacyPageCache = 'e6viewer:post-lists:1';
const pageSchema = 3;
const pageLimit = 80;
const apiClockKey = 'gallery.api.notBefore' + sourceSuffix;
let queue = Promise.resolve();
let cacheWrites = Promise.resolve();
const recentPages = new Map();
let nextRequest = 0;

async function cachedPage(url) {
  const recent = recentPages.get(url);
  if (recent && Date.now() - recent.saved < 7 * day) return recent;
  try {
    const cache = await caches.open(pageCache);
    const response = await cache.match(url) ?? (!sourceSuffix && await caches.has(legacyPageCache)
      ? await (await caches.open(legacyPageCache)).match(url) : null);
    const entry = response && await response.json();
    if (!entry || Date.now() - entry.saved >= 7 * day) return null;
    if (!entry.result.ids) {
      if (entry.schema !== pageSchema && Array.isArray(entry.result.posts)) {
        indexPosts(entry.result.posts, entry.saved).catch(() => {});
      }
      return entry;
    }
    await readCatalog(await connectDB());
    const posts = entry.result.ids.map(id => catalog.get(id)?.post);
    return posts.every(Boolean) ? { ...entry, result:{ ...entry.result, posts } } : null;
  } catch { return null; }
}

function savePage(url, result) {
  const entry = { schema: pageSchema, saved: Date.now(), result };
  recentPages.delete(url);
  recentPages.set(url, entry);
  if (recentPages.size > pageLimit) recentPages.delete(recentPages.keys().next().value);
  cacheWrites = cacheWrites.catch(() => {}).then(async () => {
    const cache = await caches.open(pageCache);
    const saved = await indexPosts(result.posts)
      .then(() => ({ ...entry, result:{ ids:result.posts.map(post => post.id), more:result.more } }))
      .catch(() => entry);
    await cache.delete(url);
    await cache.put(url, new Response(JSON.stringify(saved)));
    const keys = await cache.keys();
    await Promise.all(keys.slice(0, Math.max(0, keys.length - pageLimit)).map(key => cache.delete(key)));
  }).catch(() => {});
}

function wait(ms, signal) {
  return new Promise((resolve, reject) => {
    signal?.throwIfAborted();
    const abort = () => {
      clearTimeout(timer);
      reject(signal.reason);
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', abort);
      resolve();
    }, ms);
    signal?.addEventListener('abort', abort, { once: true });
  });
}

function delayNext(time) {
  nextRequest = time;
  try { localStorage.setItem(apiClockKey, String(time)); } catch {}
}
export async function throttleSource(signal) {
  while (true) {
    signal?.throwIfAborted();
    let shared = 0;
    try { shared = Number(localStorage.getItem(apiClockKey)) || 0; } catch {}
    const delay = Math.max(nextRequest, shared) - Date.now();
    if (delay > 6500) throw Error(source.name + ' 要求暂停请求，稍后将自动重试');
    if (delay <= 0) {
      delayNext(Date.now() + source.interval);
      return;
    }
    await wait(delay, signal);
  }
}

function respectRetryAfter(response) {
  if (response.status !== 429 && response.status !== 503) return;
  const header = response.headers.get('Retry-After');
  const advertised = header && (/^\d+$/.test(header) ? Number(header) * 1000 : Date.parse(header) - Date.now());
  delayNext(Date.now() + Math.max(4000, advertised || 0));
}

const tagMatches = new Map();
const tagCacheWrites = new Map();
const tagCacheKey = (group, key) => new URL('__tag-data/' + group + '/' + encodeURIComponent(key), location.origin).href;

export async function readTagCache(group, key) {
  try {
    const cache = await caches.open('e6viewer:' + group + ':1' + sourceSuffix);
    return await (await cache.match(tagCacheKey(group, key)))?.json();
  } catch { return null; }
}

export function writeTagCache(group, key, value, limit) {
  const work = (tagCacheWrites.get(group) ?? Promise.resolve()).catch(() => {}).then(async () => {
    const cache = await caches.open('e6viewer:' + group + ':1' + sourceSuffix);
    const url = tagCacheKey(group, key);
    await cache.delete(url);
    await cache.put(url, new Response(JSON.stringify({ saved:Date.now(), value })));
    const keys = await cache.keys();
    await Promise.all(keys.slice(0, Math.max(0, keys.length - limit)).map(entry => cache.delete(entry)));
  });
  tagCacheWrites.set(group, work);
  return work.catch(() => {});
}

const categoryIDs = { general:0, artist:1, contributor:2, copyright:3, character:4, species:5, invalid:6, meta:7, lore:8 };
export function localTags(prefix, cached = [], posts = localPosts()) {
  const entries = new Map(cached.map(tag => [tag.name, { ...tag, localCount:0 }]));
  const names = new Set(cached.map(tag => tag.name));
  for (const post of posts) {
    const seen = new Set();
    for (const [category, tags] of Object.entries(post.tags)) for (const name of tags) {
      if (!name.startsWith(prefix) || seen.has(name)) continue;
      seen.add(name);
      const entry = entries.get(name) ?? { name, category:categoryIDs[category], localCount:0 };
      entry.localCount++;
      entries.set(name, entry);
    }
  }
  return [...entries.values()].sort((a,b) => Number(names.has(b.name)) - Number(names.has(a.name)) ||
    (b.count ?? b.localCount) - (a.count ?? a.localCount) || a.name.localeCompare(b.name)).slice(0,12);
}

export async function fetchTags(prefix, signal) {
  const account = sourceRequestAccount();
  const key = accountCacheKey(prefix, account);
  const cached = tagMatches.get(key) ?? await readTagCache('tag-index', key);
  signal.throwIfAborted();
  if (navigator.onLine === false) return localTags(prefix, cached?.value);
  if (cached && Date.now() - cached.saved < 10 * 60 * 1000) return cached.value;
  const url = sourceURL('/tags.json');
  url.search = new URLSearchParams({
    'search[name_matches]': prefix + '*', 'search[order]': 'count',
    'search[hide_empty]': 'yes', limit: '12', _client: 'e6viewer/1.0'
  });
  const request = new AbortController();
  const abort = () => request.abort();
  let timer;
  try {
    await throttleSource(signal);
    signal.throwIfAborted();
    signal.addEventListener('abort', abort, { once: true });
    timer = setTimeout(abort, 7000);
    const response = await fetchSourceAPI(url, { signal: request.signal, credentials: 'omit', referrerPolicy: 'no-referrer' }, account);
    if (!response.ok) {
      respectRetryAfter(response);
      throw Error(source.name + ' 返回 HTTP ' + response.status);
    }
    const body = await response.json();
    if (!Array.isArray(body)) throw Error(source.name + ' 返回了无效的标签数据');
    const tags = body
      .filter(tag => validTag(tag?.name) && Number.isSafeInteger(tag.post_count) && tag.post_count > 0)
      .map(tag => ({ name: tag.name, category: tag.category, count: tag.post_count }))
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
    tagMatches.delete(key);
    tagMatches.set(key, { saved:Date.now(), value:tags });
    await writeTagCache('tag-index', key, tags, 128);
    if (tagMatches.size > 64) tagMatches.delete(tagMatches.keys().next().value);
    return tags;
  } catch (error) {
    signal.throwIfAborted();
    if (error instanceof SourceAccountError) throw error;
    const local = localTags(prefix, cached?.value);
    if (local.length) return local;
    throw error;
  } finally {
    clearTimeout(timer);
    signal.removeEventListener('abort', abort);
  }
}

async function fetchSeriesEntity(kind, id, signal) {
  const account = sourceRequestAccount();
  const group = 'series-' + kind;
  const key = accountCacheKey(id, account);
  const cached = await readTagCache(group, key);
  signal?.throwIfAborted();
  const offline = navigator.onLine === false;
  const retention = kind === 'pools' ? 30 * 60000 : 5 * 60000;
  if (cached && (offline || Date.now() - cached.saved < retention)) return cached.value;
  if (offline) throw Error('离线时只能查看已缓存的系列内容');
  const url = sourceURL('/' + kind + '/' + id + '.json');
  url.search = new URLSearchParams({ _client:'e6viewer/1.0' });
  if (kind === 'posts') url.searchParams.set('mode', 'extended');
  const controller = new AbortController();
  const cancel = () => controller.abort();
  let timeout;
  try {
    await throttleSource(signal);
    signal?.throwIfAborted();
    signal?.addEventListener('abort', cancel, { once:true });
    timeout = setTimeout(cancel, 8000);
    const response = await fetchSourceAPI(url, {
      signal:controller.signal, credentials:'omit', referrerPolicy:'no-referrer'
    }, account);
    if (response.status === 404 || response.status === 410) return null;
    if (!response.ok) {
      respectRetryAfter(response);
      throw Error(source.name + ' 返回 HTTP ' + response.status);
    }
    const body = await response.json();
    const pool = body?.pool ?? body;
    const rawPost = body?.post ?? body;
    const value = kind === 'posts' ? rawPost?.id === id && normalize(rawPost) :
      pool?.id === id && Array.isArray(pool.post_ids) && pool.is_active !== false
        ? { id, title:String(pool.name ?? '').replaceAll('_', ' '),
            category:pool.category, ids:normalizeIDs(pool.post_ids) }
        : null;
    signal?.throwIfAborted();
    if (value) void writeTagCache(group, key, value, kind === 'pools' ? 96 : 240);
    return value;
  } catch (error) {
    signal?.throwIfAborted();
    if (cached && !(error instanceof SourceAccountError)) return cached.value;
    throw error;
  } finally {
    clearTimeout(timeout);
    signal?.removeEventListener('abort', cancel);
  }
}

export const fetchSeriesPool = (id, signal) => fetchSeriesEntity('pools', id, signal);
export const fetchSeriesPost = (id, signal) => fetchSeriesEntity('posts', id, signal);

export function postSearchURL(tags, page, rating, limit = 36) {
  const url = sourceURL('/posts.json');
  const words = tags.trim().split(/\s+/).filter(Boolean);
  const query = rating === 'all' ? words : [...words.filter(word => !/^[~\-]?rating:/i.test(word)), 'rating:' + rating];
  url.search = new URLSearchParams({ tags: query.join(' '), limit: String(limit), page: String(page),
    mode: 'extended', _client: 'e6viewer/1.0' });
  return url;
}
export async function fetchPosts(tags, page, rating, { signal, onCached, force = false, limit = 36 } = {}) {
  const account = sourceRequestAccount();
  const url = postSearchURL(tags, page, rating, limit);
  const cacheURL = new URL(url);
  if (account) cacheURL.searchParams.set('_account_cache', account.scope);
  const cacheKey = cacheURL.href;
  const cached = await cachedPage(cacheKey);
  signal?.throwIfAborted();
  if (cached?.schema === pageSchema && !force && Date.now() - cached.saved < (page === 1 ? 90000 : 300000)) {
    return { ...cached.result, cached: true, stale: false };
  }
  if (cached) onCached?.(cached.result);
  if (navigator.onLine === false) {
    if (cached) return { ...cached.result, cached: true, stale: true };
    return searchLocalPosts(tags, rating, page, limit);
  }

  const request = async () => {
    await throttleSource(signal);
    const controller = new AbortController();
    const cancel = () => controller.abort();
    signal?.addEventListener('abort', cancel, { once: true });
    const timeout = setTimeout(cancel, 10000);
    try {
      const response = await fetchSourceAPI(url, { signal: controller.signal, credentials: 'omit', referrerPolicy: 'no-referrer' }, account);
      if (!response.ok) {
        const retryable = response.status === 429 || response.status >= 500;
        respectRetryAfter(response);
        throw Object.assign(Error(source.name + ' 返回 HTTP ' + response.status), { retryable });
      }
      const body = await response.json();
      const entries = Array.isArray(body) ? body : body?.posts;
      if (!Array.isArray(entries)) throw Error(source.name + ' 返回的数据格式异常');
      const posts = entries.map(normalize).filter(post => post && (rating === 'all' || post.rating === rating));
      if (posts.length && !posts.some(post => post.preview || post.sample || post.original || post.videoSources.length)) {
        throw Error(source.name + ' 返回了帖子，但没有提供可用的媒体地址');
      }
      const result = { posts, more: entries.length >= limit };
      savePage(cacheKey, result);
      return result;
    } catch (error) {
      signal?.throwIfAborted();
      if (error.name === 'AbortError' || error instanceof TypeError) {
        const message = error.name === 'AbortError' ? '连接 ' + source.name + ' 超时' : '浏览器未能读取帖子列表，可打开 API 检查连接';
        throw Object.assign(Error(message), { retryable: true });
      }
      throw error;
    } finally {
      clearTimeout(timeout);
      signal?.removeEventListener('abort', cancel);
    }
  };

  const run = async () => {
    if (!force) {
      const recent = await cachedPage(cacheKey);
      if (recent?.schema === pageSchema && Date.now() - recent.saved < 90000) return { ...recent.result, cached: true };
    }
    try {
      return await request();
    } catch (error) {
      if (!error.retryable || cached || navigator.onLine === false || nextRequest - Date.now() > 4000) throw error;
      await wait(1000, signal);
      return request();
    }
  };
  const work = queue.then(() => navigator.locks?.request
    ? navigator.locks.request('e6viewer-api' + sourceSuffix, { ...(signal ? { signal } : {}) }, run) : run());
  queue = work.catch(() => {});
  try { return await work; }
  catch (error) {
    signal?.throwIfAborted();
    if (error instanceof SourceAccountError) throw error;
    if (cached) return { ...cached.result, cached:true, stale:true };
    const local = searchLocalPosts(tags, rating, page);
    if (local.posts.length) return local;
    throw error;
  }
}
