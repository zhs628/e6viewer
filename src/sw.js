const root = new URL(self.registration.scope);
const prefix = 'gallery:' + root.pathname + ':';
const metadata = prefix + 'state';
const key = name => new URL('__update/' + name, root).href;
const releaseCache = id => prefix + id;
const validId = id => typeof id === 'string' && /^[a-f0-9]{16}$/.test(id);
let writes = Promise.resolve();
let imageWrites = Promise.resolve();
const pendingImages = new Map();
let pendingRangeImage;
let pendingRangeImageTimer;
const imageRequests = new Map();
const mediaCache = () => caches.open(prefix + 'images:1');
const previewPrefix = prefix + 'discovery-previews:1:';
const previewCaches = async () => (await caches.keys()).filter(name => name.startsWith(previewPrefix)).sort().reverse();

async function discoveryPreview(url) {
  for (const name of await previewCaches()) {
    const response = await (await caches.open(name)).match(url);
    if (response) return response;
  }
}

async function rememberDiscoveryPreview(url, response) {
  if (await discoveryPreview(url)) return;
  if (!response) response = await (await mediaCache()).match(url);
  // A browser-direct retry has no intercepted response. Reuse its HTTP cache when available.
  if (!response) response = await fetch(url, { mode:'no-cors', credentials:'omit', cache:'force-cache' });
  if (response.type !== 'opaque' && (!response.ok || !response.headers.get('Content-Type')?.startsWith('image/'))) return;
  const date = new Date();
  const day = [date.getFullYear(), date.getMonth() + 1, date.getDate()]
    .map((part, index) => String(part).padStart(index ? 2 : 4, '0')).join('-');
  const cache = await caches.open(previewPrefix + day);
  const old = (await previewCaches()).slice(2);
  await Promise.all(old.map(name => caches.delete(name)));
  await cache.put(url, response);
}
const imageOrigin = url => url.protocol === 'https:' && !url.username && !url.password &&
  /^static\d*\.(?:e621|e926|floofgens)\.net$/.test(url.hostname) && url.pathname.startsWith('/data/');

async function loadImage(request) {
  const cache = await mediaCache().catch(() => null);
  const hit = await cache?.match(request).catch(() => null) ?? await discoveryPreview(request).catch(() => null);
  if (hit) return hit;
  if (!imageRequests.has(request.url)) {
    const load = fetch(request).then(response => {
      if (response.type === 'opaque' || (response.ok && response.headers.get('Content-Type')?.startsWith('image/'))) {
        pendingImages.set(request.url, { response: response.clone(), expires: Date.now() + 30000 });
        while (pendingImages.size > 32) pendingImages.delete(pendingImages.keys().next().value);
      }
      return response;
    }).finally(() => imageRequests.delete(request.url));
    imageRequests.set(request.url, load);
  }
  return (await imageRequests.get(request.url)).clone();
}

function rememberImage(url, preview = false) {
  const item = pendingRangeImage?.url === url ? pendingRangeImage : pendingImages.get(url);
  if (preview) {
    const response = item?.expires >= Date.now() ? item.response.clone() : undefined;
    imageWrites = imageWrites.catch(() => {}).then(() => rememberDiscoveryPreview(url, response)).catch(() => {});
  }
  if (!item) return imageWrites;
  if (item === pendingRangeImage) {
    clearTimeout(pendingRangeImageTimer);
    pendingRangeImage = null;
  }
  pendingImages.delete(url);
  if (item.expires < Date.now()) return imageWrites;
  imageWrites = imageWrites.catch(() => {}).then(async () => {
    const cache = await mediaCache();
    const keys = await cache.keys();
    // Opaque CDN responses may have substantial quota padding in browsers.
    const capacity = 24;
    for (const old of keys.slice(0, Math.max(0, keys.length - capacity + 1))) await cache.delete(old);
    await cache.put(url, item.response);
  }).catch(() => {});
  return imageWrites;
}

const imageChunkBytes = 1024 * 1024;
const imageRangeFailures = new Map();
const rangeImageTypes = new Set(['image/jpeg', 'image/png', 'image/gif', 'image/webp', 'image/avif', 'image/bmp']);

async function rangeImageChunk(source, size, index, signal) {
  const start = index * imageChunkBytes;
  const end = Math.min(size, start + imageChunkBytes) - 1;
  const response = await fetch(source, {
    credentials:'omit', redirect:'error', signal, headers:{ Range:'bytes=' + start + '-' + end }
  });
  const type = response.headers.get('Content-Type')?.split(';')[0];
  const range = response.headers.get('Content-Range');
  if (response.status !== 206 || !rangeImageTypes.has(type) ||
      (range && range !== 'bytes ' + start + '-' + end + '/' + size)) {
    response.body?.cancel().catch(() => {});
    throw Error('图片源不支持分段读取');
  }
  const bytes = new Uint8Array(await response.arrayBuffer());
  if (bytes.length !== end - start + 1) throw Error('图片分段不完整');
  return { bytes, type };
}

async function rangeImage(request, url, clientId) {
  const source = new URL(url.searchParams.get('src') || root);
  const size = Number(url.searchParams.get('size'));
  if (!imageOrigin(source) || !Number.isSafeInteger(size) || size < 4 * imageChunkBytes ||
      size > 24 * imageChunkBytes) return Response.error();
  const hit = await (await mediaCache().catch(() => null))?.match(source.href).catch(() => null);
  if (hit) return hit;
  if (imageRangeFailures.get(source.origin) > Date.now()) return Response.error();

  const client = clientId ? self.clients.get(clientId).catch(() => null) : null;
  const controller = new AbortController();
  const abort = () => controller.abort(request.signal.reason);
  request.signal.addEventListener('abort', abort, { once:true });
  if (request.signal.aborted) abort();
  const timer = setTimeout(() => controller.abort(), 1800);
  let first;
  try {
    first = await rangeImageChunk(source, size, 0, controller.signal);
  } catch (error) {
    if (!controller.signal.aborted) imageRangeFailures.set(source.origin, Date.now() + 5 * 60000);
    request.signal.removeEventListener('abort', abort);
    throw error;
  } finally { clearTimeout(timer); }

  const count = Math.ceil(size / imageChunkBytes);
  const parts = [];
  const close = () => {
    request.signal.removeEventListener('abort', abort);
    controller.abort();
    parts.length = 0;
  };
  const headers = { 'Content-Type':first.type, 'Content-Length':String(size) };
  const downloads = new Map([[0, Promise.resolve(first)]]);
  let index = 0;
  const stream = new ReadableStream({
    async pull(streamController) {
      try {
        controller.signal.throwIfAborted();
        for (let next = index; next < Math.min(index + 3, count); next++) {
          if (downloads.has(next)) continue;
          const part = rangeImageChunk(source, size, next, controller.signal);
          part.catch(() => {});
          downloads.set(next, part);
        }
        const { bytes, type } = await downloads.get(index);
        if (type !== first.type) throw Error('图片分段格式不一致');
        downloads.delete(index++);
        parts.push(bytes);
        streamController.enqueue(bytes);
        if (client) client.then(target => target?.postMessage({
          type:'image-range-progress', url:request.url, received:Math.min(index * imageChunkBytes, size), total:size
        })).catch(() => {});
        if (index === count) {
          pendingRangeImage = {
            url:source.href, expires:Date.now() + 30000,
            response:new Response(new Blob(parts), { headers })
          };
          clearTimeout(pendingRangeImageTimer);
          pendingRangeImageTimer = setTimeout(() => { pendingRangeImage = null; }, 30000);
          streamController.close();
          close();
        }
      } catch (error) {
        close();
        streamController.error(error);
      }
    },
    cancel:close
  });
  return new Response(stream, { headers });
}

const videoChunkBytes = 512 * 1024;
const videoCachePrefix = prefix + 'video:';
const videoTransfers = new Map();
const videoPreparations = new Map();
const videoReadAhead = new Map();
const closedVideos = new Set();
const videoToken = value => /^[a-f0-9]{32}$/.test(value);
const videoOrigin = url => imageOrigin(url) && /\.(?:mp4|webm|m4v|mov)$/i.test(url.pathname);
const videoTypes = new Set(['video/mp4','video/webm','video/quicktime','video/x-m4v']);
const videoCacheName = (clientId, token) => videoCachePrefix + clientId + ':' + token;
const videoChunkKey = index => new URL('__video-chunk/' + index, root);
const videoSessionKey = new URL('__video-session', root);

function closeVideo(clientId, token) {
  if (!videoToken(token)) return;
  closedVideos.add(token);
  if (closedVideos.size > 64) closedVideos.delete(closedVideos.values().next().value);
  videoPreparations.get(token)?.abort();
  for (const [id, work] of videoTransfers) if (id.startsWith(token + ':')) work.controller.abort();
  return caches.delete(videoCacheName(clientId, token));
}

async function prepareVideo(clientId, token, value, postId) {
  const source = new URL(value);
  if (!clientId || !videoToken(token) || !videoOrigin(source) || closedVideos.has(token) || videoPreparations.has(token)) return null;
  const controller = new AbortController();
  const { signal } = controller;
  videoPreparations.set(token, controller);
  try {
    const local = await offlineVideo(source.href, postId).catch(() => null);
    if (local) {
      if (signal.aborted || closedVideos.has(token)) return null;
      const name = videoCacheName(clientId, token);
      const cache = await caches.open(name);
      const session = { ...local.metadata, postId };
      await cache.put(videoSessionKey, new Response(JSON.stringify(session)));
      if (signal.aborted || closedVideos.has(token)) {
        await caches.delete(name);
        return null;
      }
      return session;
    }
    const response = await fetch(source, { credentials:'omit', signal, headers:{ Range:'bytes=0-' + (videoChunkBytes - 1) } });
    if (response.status !== 206) {
      await response.body?.cancel();
      return null;
    }
    const range = /^bytes 0-(\d+)\/(\d+)$/i.exec(response.headers.get('Content-Range') || '');
    const head = range ? null : await fetch(source, { method:'HEAD', credentials:'omit', signal });
    const size = Number(range?.[2] ?? (head?.ok && head.headers.get('Content-Length')));
    const mime = response.headers.get('Content-Type')?.split(';')[0];
    const format = source.pathname.split('.').at(-1).toLowerCase();
    const type = videoTypes.has(mime) ? mime : ({ mp4:'video/mp4', webm:'video/webm', mov:'video/quicktime', m4v:'video/x-m4v' })[format];
    if (!Number.isSafeInteger(size) || size < 1 || (range && Number(range[1]) !== Math.min(size, videoChunkBytes) - 1)) {
      await response.body?.cancel();
      return null;
    }
    const bytes = await response.arrayBuffer();
    if (bytes.byteLength !== Math.min(size, videoChunkBytes) || signal.aborted || closedVideos.has(token)) return null;
    const name = videoCacheName(clientId, token);
    const cache = await caches.open(name);
    if (!signal.aborted && !closedVideos.has(token)) {
      await cache.put(videoChunkKey(0), new Response(bytes));
      await cache.put(videoSessionKey, new Response(JSON.stringify({ source:source.href, size, type, postId })));
      if (!signal.aborted && !closedVideos.has(token)) return { size, type };
    }
    await caches.delete(name);
    return null;
  } finally {
    videoPreparations.delete(token);
  }
}

async function videoChunk(cache, client, token, source, length, index, local, signal, background = false, priority) {
  const key = videoChunkKey(index);
  if (closedVideos.has(token)) throw Error('播放器已关闭');
  const existing = await cache.match(key);
  if (existing) return new Uint8Array(await existing.arrayBuffer());
  const saved = await local?.match(key);
  if (saved) {
    const bytes = new Uint8Array(await saved.arrayBuffer());
    await cache.put(key, new Response(bytes)).catch(() => {});
    return bytes;
  }
  if (closedVideos.has(token)) throw Error('播放器已关闭');
  const id = token + ':' + index;
  if (!videoTransfers.has(id)) {
    const controller = new AbortController();
    const abort = () => controller.abort(signal.reason);
    if (signal?.aborted) abort();
    else signal?.addEventListener('abort', abort, { once:true });
    const start = index * videoChunkBytes;
    const end = Math.min(length, start + videoChunkBytes) - 1;
    const report = active => {
      try { client?.postMessage({ type:'video-range', token, start, end, active }); } catch {}
    };
    const pending = (async () => {
      report(true);
      const response = await fetch(source, {
        credentials:'omit', signal:controller.signal, priority:priority ?? (background ? 'low' : 'auto'),
        headers:{ Range:'bytes=' + start + '-' + end }
      });
      if (response.status !== 206) throw Error('视频源不支持分段读取');
      const range = response.headers.get('Content-Range');
      if (range && range !== 'bytes ' + start + '-' + end + '/' + length) throw Error('视频分段不匹配');
      const bytes = new Uint8Array(await response.arrayBuffer());
      if (bytes.length !== end - start + 1 || closedVideos.has(token)) throw Error('视频分段不完整');
      try { await cache.put(key, new Response(bytes)); } catch {
        try { client?.postMessage({ type:'video-cache-unavailable', token }); } catch {}
      }
      return bytes;
    })().finally(() => {
      signal?.removeEventListener('abort', abort);
      videoTransfers.delete(id);
      report(false);
    });
    videoTransfers.set(id, { pending, controller, background, clientId:client?.id });
  }
  return videoTransfers.get(id).pending;
}

async function openVideoSession(clientId, token) {
  if (!videoToken(token)) return null;
  const ownedName = clientId ? videoCacheName(clientId, token) : '';
  const name = ownedName && await caches.has(ownedName) ? ownedName :
    (await caches.keys()).find(key => key.startsWith(videoCachePrefix) && key.endsWith(':' + token));
  if (!name || closedVideos.has(token)) return null;
  const cache = await caches.open(name);
  const metadata = await (await cache.match(videoSessionKey))?.json();
  // An unguessable session token can survive a worker replacement or a media request without a client ID.
  if (!metadata && name !== ownedName) return null;
  const owner = name.slice(videoCachePrefix.length, -(token.length + 1));
  return { cache, metadata, client:await self.clients.get(owner).catch(() => undefined) };
}

function readAheadVideo(token, index, load) {
  let pending = videoReadAhead.get(token);
  if (!pending) videoReadAhead.set(token, pending = new Map());
  if (pending.has(index)) return pending.get(index);
  if (pending.size >= 2) return null;
  const part = load().finally(() => {
    pending.delete(index);
    if (pending.size === 0) videoReadAhead.delete(token);
  });
  part.catch(() => {});
  pending.set(index, part);
  return part;
}

async function retainedVideo(request, url, clientId, token) {
  const length = Number(url.searchParams.get('size'));
  const type = url.searchParams.get('type');
  const source = new URL(url.searchParams.get('src') || root);
  if (!videoOrigin(source) || !Number.isSafeInteger(length) || length < 1 ||
      !videoTypes.has(type) || closedVideos.has(token)) {
    return new Response(null, { status:404 });
  }
  const header = request.headers.get('Range');
  const range = /^bytes=(\d*)-(\d*)$/.exec(header || '');
  const start = range?.[1] ? Number(range[1]) : range?.[2] ? Math.max(0, length - Number(range[2])) : 0;
  const end = range?.[1] && range?.[2] ? Math.min(length - 1, Number(range[2])) : length - 1;
  if ((header && (!range || (!range[1] && !range[2]))) || start >= length || start > end) {
    return new Response(null, { status:416, headers:{ 'Content-Range':'bytes */' + length } });
  }

  const session = await openVideoSession(clientId, token);
  const stored = session?.metadata;
  if (!session || (stored && (stored.source !== source.href || stored.size !== length || stored.type !== type))) {
    return new Response(null, { status:404 });
  }
  const { cache, client } = session;
  const local = (await offlineVideo(source.href, stored?.postId).catch(() => null))?.cache;
  const load = (index, priority) => videoChunk(cache, client, token, source, length, index, local, undefined, false, priority);
  const initial = Math.floor(start / videoChunkBytes);
  const last = Math.floor(end / videoChunkBytes);
  const ahead = new Map();
  let cancelled = false;
  const readAhead = index => {
    if (cancelled || local || url.searchParams.get('conserve') === '1' || request.signal.aborted) return;
    for (let next = index + 1; next <= Math.min(index + 2, last); next++) {
      if (ahead.has(next)) continue;
      const part = readAheadVideo(token, next, () => load(next, 'low'));
      if (part) ahead.set(next, part);
    }
  };
  let position = start;
  const first = load(initial);
  readAhead(initial);
  ahead.set(initial, Promise.resolve(await first));
  const stream = new ReadableStream({
    async pull(controller) {
      if (position > end) { controller.close(); return; }
      try {
        const index = Math.floor(position / videoChunkBytes);
        const part = ahead.get(index);
        const bytes = part ? await part.catch(() => load(index)) : await load(index);
        if (cancelled) return;
        ahead.delete(index);
        readAhead(index);
        const offset = position % videoChunkBytes;
        const count = Math.min(bytes.length - offset, end - position + 1);
        controller.enqueue(bytes.subarray(offset, offset + count));
        position += count;
      } catch (error) { controller.error(error); }
    },
    cancel() { cancelled = true; ahead.clear(); }
  });
  const headers = { 'Content-Type': type, 'Content-Length': String(end - start + 1), 'Accept-Ranges': 'bytes', 'Cache-Control': 'no-store' };
  if (range) headers['Content-Range'] = 'bytes ' + start + '-' + end + '/' + length;
  return new Response(stream, { status: range ? 206 : 200, headers });
}


const offlinePrefix = prefix + 'offline:';
const validOfflineId = id => Number.isSafeInteger(id) && id > 0 ||
  typeof id === 'string' && /^floofgens-[1-9]\d*$/.test(id) && Number.isSafeInteger(Number(id.slice('floofgens-'.length)));
const offlineKey = new URL('__offline/catalog', root);
const offlineImageKey = role => new URL('__offline/' + role, root);
const MiB = 1024 * 1024;
const offlineJobs = new Map();
const playbackPriority = new Map();

async function waitForVideoIdle(clientId, signal) {
  while (true) {
    signal.throwIfAborted();
    const client = await self.clients.get(clientId);
    if (!client) throw Error('页面已关闭');
    const busy = [...videoTransfers.values()].some(work => !work.background && work.clientId === clientId);
    if (!busy && documentVisible(client) && !playbackPriority.get(clientId)) return;
    await new Promise(resolve => setTimeout(resolve, 250));
  }
}
const documentVisible = client => !client.visibilityState || client.visibilityState === 'visible';
const offlineSessionJobs = new Map();
let offlineWrites = Promise.resolve();

async function offlineCatalog() {
  const cache = await caches.open(metadata);
  return (await (await cache.match(offlineKey))?.json()) ?? { items:{}, limit:256 * MiB };
}

function editOffline(edit) {
  const task = offlineWrites.catch(() => {}).then(async () => {
    const state = await offlineCatalog();
    const cleanup = await edit(state);
    state.revision = (state.revision || 0) + 1;
    await (await caches.open(metadata)).put(offlineKey, new Response(JSON.stringify(state)));
    await Promise.all((cleanup ?? []).map(id => caches.delete(offlinePrefix + id)));
    return state;
  });
  offlineWrites = task;
  return task;
}

function trimOffline(state, finishingId = null) {
  const recent = Object.values(state.items).filter(item => !item.manual && !item.favorite)
    .sort((a, b) => (b.lastOpenedAt ?? b.savedAt) - (a.lastOpenedAt ?? a.savedAt));
  const cutoff = Date.now() - 7 * 86400000;
  let size = 0;
  return recent.filter(item => {
    if (offlineJobs.has(item.id) && item.id !== finishingId) { size += item.bytes; return false; }
    if ((item.lastOpenedAt ?? item.savedAt) >= cutoff && size + item.bytes <= state.limit) { size += item.bytes; return false; }
    delete state.items[item.id];
    return true;
  }).map(item => item.id);
}

async function offlineVideo(source, postId) {
  if (!validOfflineId(postId)) return null;
  const item = (await offlineCatalog()).items[postId];
  if (item?.video?.source !== source || !await caches.has(offlinePrefix + postId)) return null;
  return { metadata:item.video, cache:await caches.open(offlinePrefix + postId) };
}

async function storeOfflineImage(cache, role, value) {
  if (!value || !imageOrigin(new URL(value))) throw Error('没有可缓存的图片地址');
  await rememberImage(value);
  let image = await (await mediaCache()).match(value);
  if (!image) {
    // HTTP cache hits and browser-direct retries can load an image without a worker cache entry.
    const options = { credentials:'omit', referrerPolicy:'no-referrer', signal:AbortSignal.timeout(15000) };
    const response = await fetch(value, { ...options, mode:'no-cors' }).catch(() => null);
    if (response?.type !== 'opaque' && !(response?.ok && response.headers.get('Content-Type')?.startsWith('image/'))) {
      throw Error('图片未能存入本机，请打开帖子后重试');
    }
    image = response;
  }
  const bytes = image.type === 'opaque' ? 7 * MiB : (await image.clone().blob()).size;
  await cache.put(offlineImageKey(role), image);
  return { url:value, bytes };
}

function saveOffline(data, clientId) {
  const { id, purpose, preview, image, source, token } = data;
  if (!validOfflineId(id) || !['recent','favorite','manual'].includes(purpose)) {
    throw Error('无效的离线保存请求');
  }
  const work = (offlineJobs.get(id) ?? Promise.resolve()).catch(() => {}).then(async () => {
    await offlineWrites.catch(() => {});
    const state = await offlineCatalog();
    let item = state.items[id];
    if (!item && purpose === 'recent' && !state.limit) return;
    if (!item) {
      let session;
      let video;
      let count;
      if (source) {
        session = await openVideoSession(clientId, token);
        video = session?.metadata;
        const limit = purpose === 'recent' ? Math.min(state.limit, 48 * MiB) : 256 * MiB;
        if (video?.source !== source) throw Error('请等待视频开始播放再保存');
        if (video.size > limit) throw Error('视频超过此缓存等级的容量上限');
        count = Math.ceil(video.size / videoChunkBytes);
        if (purpose === 'recent' && !data.completeMissing) {
          const chunks = new Set((await session.cache.keys()).map(key => key.url));
          for (let index = 0; index < count; index++) {
            if (!chunks.has(videoChunkKey(index).href)) return;
          }
        }
      }
      const cache = await caches.open(offlinePrefix + id);
      try {
        const poster = await storeOfflineImage(cache, 'preview', preview || image);
        if (video) {
          const controller = new AbortController();
          const timeout = setTimeout(() => controller.abort(), 120000);
          try {
            const copyChunk = async index => {
              const key = videoChunkKey(index);
              let response = await session.cache.match(key);
              if (!response) {
                let bytes;
                for (let attempt = 0; attempt < 3; attempt++) {
                  try {
                    controller.signal.throwIfAborted();
                    if (purpose === 'recent' && data.completeMissing) await waitForVideoIdle(clientId, controller.signal);
                    bytes = await videoChunk(session.cache, session.client, token, source, video.size, index, null,
                      controller.signal, purpose === 'recent');
                    if (purpose === 'recent') await new Promise(resolve => setTimeout(resolve, 60));
                    break;
                  } catch (error) {
                    if (attempt === 2 || controller.signal.aborted || closedVideos.has(token)) throw error;
                    await new Promise(resolve => setTimeout(resolve, 500 * 2 ** attempt));
                  }
                }
                response = new Response(bytes);
              }
              await cache.put(key, response);
            };
            const parallel = purpose === 'recent' ? 1 : 8;
            for (let offset = 0; offset < count; offset += parallel) {
              const batch = await Promise.allSettled(Array.from({ length:Math.min(parallel, count - offset) },
                (_, position) => copyChunk(offset + position)));
              const failed = batch.find(result => result.status === 'rejected');
              if (failed) throw failed.reason;
            }
          } finally { clearTimeout(timeout); }
          item = { id, preview, video, bytes:video.size + poster.bytes };
        } else {
          const full = image === (preview || image) ? poster : await storeOfflineImage(cache, 'image', image);
          item = { id, preview:poster.url, image:full.url, bytes:poster.bytes + (full === poster ? 0 : full.bytes) };
        }
      } finally {
        if (!item) await caches.delete(offlinePrefix + id);
      }
    }
    return editOffline(current => {
      if (purpose === 'recent' && current.clearedAt !== state.clearedAt && !current.items[id]) return [id];
      const previous = current.items[id] ?? item;
      current.items[id] = { ...previous, savedAt:Date.now(),
        manual:previous.manual || purpose === 'manual', favorite:previous.favorite || purpose === 'favorite' };
      return trimOffline(current, id);
    });
  }).finally(() => { if (offlineJobs.get(id) === work) offlineJobs.delete(id); });
  offlineJobs.set(id, work);
  return work;
}

async function offlineCommand(data, clientId) {
  if (data.command === 'offline-save') {
    const job = saveOffline(data, clientId);
    if (data.token) offlineSessionJobs.set(data.token, job);
    try { await job; }
    finally {
      if (offlineSessionJobs.get(data.token) === job) offlineSessionJobs.delete(data.token);
    }
  } else if (data.command === 'offline-configure' && [0,128,256,512,1024].includes(data.limit)) {
    await editOffline(state => {
      state.limit = data.limit * MiB;
      return trimOffline(state);
    });
  } else if (data.command === 'offline-clear') {
    await editOffline(state => {
      state.clearedAt = Date.now();
      const ids = Object.values(state.items)
        .filter(item => !item.manual && !item.favorite && !offlineJobs.has(item.id)).map(item => item.id);
      for (const id of ids) delete state.items[id];
      return ids;
    });
    pendingImages.clear();
    clearTimeout(pendingRangeImageTimer);
    pendingRangeImage = null;
    imageWrites = imageWrites.catch(() => {}).then(async () => {
      await Promise.all([prefix + 'images:1', ...await previewCaches()].map(name => caches.delete(name)));
    });
    await imageWrites;
  } else if (data.command === 'offline-unpin' && validOfflineId(data.id) && ['manual','favorite'].includes(data.purpose)) {
    await offlineJobs.get(data.id)?.catch(() => {});
    await editOffline(state => {
      if (state.items[data.id]) state.items[data.id][data.purpose] = false;
      return trimOffline(state);
    });
  } else if (data.command === 'offline-touch' && validOfflineId(data.id)) {
    await editOffline(state => {
      const item = state.items[data.id];
      if (item) item.lastOpenedAt = Date.now();
    });
  } else if (data.command === 'offline-state') {
    await offlineWrites.catch(() => {});
    const state = await offlineCatalog();
    const names = new Set(await caches.keys());
    const missing = Object.values(state.items).filter(item => !names.has(offlinePrefix + item.id));
    const oldest = Date.now() - 7 * 86400000;
    if (missing.length || Object.values(state.items).some(item => !item.manual && !item.favorite &&
        (item.lastOpenedAt ?? item.savedAt) < oldest)) {
      await editOffline(current => {
        for (const item of missing) {
          if (current.items[item.id]?.savedAt === item.savedAt) delete current.items[item.id];
        }
        return trimOffline(current);
      });
    }
  }
  return offlineCatalog();
}

async function read(name) {
  const cache = await caches.open(metadata);
  return (await cache.match(key(name)))?.json();
}

async function write(name, value) {
  const cache = await caches.open(metadata);
  await cache.put(key(name), new Response(JSON.stringify(value)));
}

async function activeRelease() {
  return (await read('activation'))?.active ?? await read('active');
}

async function releaseIDs() {
  return (await caches.keys()).filter(name => name.startsWith(prefix))
    .map(name => name.slice(prefix.length)).filter(validId);
}

async function hasVerifiedRelease(id) {
  if (!validId(id) || !await caches.has(releaseCache(id))) return false;
  const cache = await caches.open(releaseCache(id));
  const manifest = await (await cache.match(key('verified')))?.json().catch(() => null);
  if (manifest?.id !== id || !Array.isArray(manifest.files) || !manifest.files.length) return false;
  const files = [...manifest.files, ...[manifest.source, manifest.taxonomy].filter(Boolean)];
  const present = await Promise.all(files.map(file => cache.match(new URL(file.path, root))));
  return present.every(Boolean);
}

async function pruneReleases(active, ready, staging) {
  const keep = new Set([active, ready, staging]);
  const ids = await releaseIDs();
  await Promise.allSettled(ids.filter(id => !keep.has(id)).map(id => caches.delete(releaseCache(id))));
}

function updateOperation(operation) {
  const task = writes.catch(() => {}).then(operation);
  writes = task;
  return task;
}

async function updateCommand({ command, id, build }) {
  const active = await activeRelease();
  const [ready, staging] = await Promise.all([read('ready'), read('staging')]);
  if (command === 'state') {
    if (active && build === active && await hasVerifiedRelease(active)) {
      await pruneReleases(active, ready, staging).catch(() => {});
    }
    return { active, ready:ready === active ? null : ready, retention:true };
  }
  if (!['bootstrap','apply','reserve-release','ready-release'].includes(command) || !validId(id)) {
    throw Error('无效的版本请求');
  }
  if ((command === 'bootstrap' && active) || (command === 'apply' && active === id)) return { active };
  if (build && active && build !== active) throw Error('另一页面已更改当前版本，请重新打开应用');

  if (command === 'reserve-release') {
    await write('staging', id);
    return { active };
  }
  if (command === 'ready-release' && staging !== id && ready !== id) {
    throw Error('更新已由另一页面替换，请重新检查');
  }
  if (command === 'apply' && ready !== id) throw Error('此更新已变更，请重新检查');
  if (!await hasVerifiedRelease(id)) throw Error('新版文件不完整，请重新检查更新');

  if (command === 'ready-release') {
    await write('ready', id);
    await write('staging', null);
    if (active && await hasVerifiedRelease(active)) await pruneReleases(active, id, null).catch(() => {});
    return { active };
  }

  await write('activation', { active:id });
  await Promise.all([
    ready === id ? write('ready', null) : null,
    staging === id ? write('staging', null) : null
  ]).then(() => pruneReleases(id, ready === id ? null : ready, staging === id ? null : staging)).catch(() => {});
  return { active:id };
}

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', event => event.waitUntil(self.clients.claim()));

async function cleanInactiveVideos() {
  const live = new Set((await self.clients.matchAll({ type:'window', includeUncontrolled:true })).map(client => client.id));
  for (const id of playbackPriority.keys()) if (!live.has(id)) playbackPriority.delete(id);
  const inactive = (await caches.keys()).filter(name => name.startsWith(videoCachePrefix) &&
    !live.has(name.slice(videoCachePrefix.length).split(':')[0]));
  await Promise.all(inactive.map(name => caches.delete(name)));
}

self.addEventListener('message', event => {
  if (event.data?.command === 'video-playback-priority') {
    const id = event.source?.id;
    if (!id) return;
    if (event.data.busy) playbackPriority.set(id, true);
    else playbackPriority.delete(id);
    return;
  }
  if (event.data?.command === 'prepare-video-buffer' && event.ports[0]) {
    const { token, source, postId } = event.data;
    event.waitUntil(prepareVideo(event.source?.id, token, source, postId)
      .catch(() => null).then(result => event.ports[0].postMessage(result)));
    event.waitUntil(cleanInactiveVideos().catch(() => {}));
    return;
  }
  if (event.data?.command === 'close-video-buffer') {
    const token = event.data.token;
    const id = event.source?.id;
    const active = offlineSessionJobs.get(token);
    event.waitUntil(active ? active.catch(() => {}).then(() => closeVideo(id, token)) :
      closeVideo(id, token) ?? Promise.resolve());
    return;
  }
  if (event.data?.command === 'video-buffer-capability') {
    event.ports[0]?.postMessage(true);
    event.waitUntil(cleanInactiveVideos().catch(() => {}));
    return;
  }
  if (event.data?.command === 'image-loaded') {
    try {
      const url = new URL(event.data.url);
      if (imageOrigin(url)) event.waitUntil(rememberImage(url.href, event.data.recommendationPreview === true));
    } catch {}
    return;
  }
  if (!event.ports[0]) return;
  if (event.data?.command?.startsWith('offline-')) {
    event.waitUntil(offlineCommand(event.data, event.source?.id).then(
      result => event.ports[0].postMessage(result),
      error => event.ports[0].postMessage({ error:error.message })
    ));
    return;
  }
  const response = event.ports[0];
  const task = updateOperation(() => updateCommand(event.data ?? {}));
  event.waitUntil(task.then(data => response.postMessage(data), error => response.postMessage({ error: error.message })));
});

// Older app shells validate a fixed file list. Save the extra asset before they see the new manifest.
async function legacyRelease(request) {
  const response = await fetch(request);
  if (!response.ok) return response;
  const { id, source } = await response.clone().json();
  if (!source) return response;
  if (!validId(id) || source.path !== 'releases/' + id + '/e6viewer-source.zip' ||
      !/^[a-f0-9]{64}$/.test(source.sha256) || !Number.isSafeInteger(source.size) || source.size <= 0) {
    throw Error('Invalid source archive manifest');
  }
  const url = new URL(source.path, root);
  const cache = await caches.open(releaseCache(id));
  if (await cache.match(url)) return response;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 9000);
  try {
    const download = await fetch(url, { cache:'no-store', redirect:'error', signal:controller.signal });
    if (!download.ok) throw Error('Source archive unavailable');
    const bytes = await download.arrayBuffer();
    const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
    const hash = Array.from(digest, byte => byte.toString(16).padStart(2, '0')).join('');
    if (bytes.byteLength !== source.size || hash !== source.sha256) throw Error('Invalid source archive');
    await cache.put(url, new Response(bytes, {
      headers:{ 'Content-Type':'application/zip', 'Content-Length':String(bytes.byteLength) }
    }));
    return response;
  } finally {
    clearTimeout(timer);
  }
}

self.addEventListener('fetch', event => {
  const { request } = event;
  const url = new URL(request.url);
  if (url.origin === root.origin && url.pathname === root.pathname &&
      url.searchParams.get('recovery') === '1' && request.mode === 'navigate' &&
      (request.method === 'GET' || request.method === 'POST')) {
    event.respondWith(Response.redirect(root.href, 303));
    return;
  }
  if (request.method !== 'GET') return;
  // A direct retry follows the browser's normal image path without Cache Storage.
  if (request.destination === 'image' && request.mode === 'no-cors' &&
      request.referrerPolicy !== 'strict-origin' && imageOrigin(url)) {
    event.respondWith(loadImage(request));
    return;
  }
  if (url.origin !== root.origin || !url.pathname.startsWith(root.pathname)) return;
  const path = url.pathname.slice(root.pathname.length);
  const semantic = /^semantic\/([a-f0-9]{16})\//.exec(path);
  if (semantic) {
    event.respondWith((async () => {
      const cache = await caches.open('e6viewer:semantic-assets:' + semantic[1]);
      return (await cache.match(request)) || fetch(request);
    })());
    return;
  }
  if (path === '__range-image' && request.destination === 'image' && request.mode === 'no-cors') {
    event.respondWith(rangeImage(request, url, event.clientId).catch(() => Response.error()));
    return;
  }
  if (path === 'release.json' && !url.search && request.cache === 'no-store') {
    event.respondWith(legacyRelease(request).catch(() => new Response(null, { status:503 })));
    return;
  }
  const offline = /^__offline\/((?:floofgens-)?\d+)\/(preview|image)$/.exec(path);
  if (offline && request.destination === 'image' && request.mode === 'no-cors') {
    event.respondWith((async () => {
      const item = (await offlineCatalog()).items[offline[1]];
      if (!item || !await caches.has(offlinePrefix + item.id)) return Response.error();
      const cache = await caches.open(offlinePrefix + item.id);
      return (await cache.match(offlineImageKey(offline[2]))) ??
        (offline[2] === 'image' && item.image === item.preview ? await cache.match(offlineImageKey('preview')) : null) ??
        Response.error();
    })());
    return;
  }
  const video = /^__video\/([a-f0-9]{32})$/.exec(path);
  if (video) {
    event.respondWith(retainedVideo(request, url, event.clientId, video[1]).catch(() => new Response(null, { status:502 })));
    return;
  }
  if (request.mode === 'navigate' && (path === '' || path === 'index.html')) {
    event.respondWith((async () => {
      const active = await activeRelease().catch(() => null);
      if (validId(active) && await caches.has(releaseCache(active))) {
        const shell = await (await caches.open(releaseCache(active))).match(new URL('releases/' + active + '/shell.bin', root));
        if (shell) return shell;
      }
      return fetch(request);
    })());
  } else {
    const id = /^releases\/([a-f0-9]{16})\//.exec(path)?.[1];
    if (id) event.respondWith((async () => {
      if (!await caches.has(releaseCache(id))) return fetch(request);
      const cache = await caches.open(releaseCache(id));
      return (await cache.match(request)) || fetch(request);
    })());
  }
});
