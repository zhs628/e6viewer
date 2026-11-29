const encoder = new TextEncoder();
const byteLength = value => encoder.encode(value).byteLength;
const bucket = () => ({ bytes: 0, count: 0, opaque: 0 });

async function cacheJSON(cache, key) {
  return (await cache?.match(key))?.json();
}

async function measureCaches(root, cacheStorage) {
  if (!cacheStorage) return { buckets: {}, available: false };
  const buckets = Object.fromEntries([
    'installed', 'staged', 'previous', 'sources', 'indexes', 'thumbnails', 'video',
    'manual', 'favorite', 'recent', 'pending', 'metadata', 'tagIndex', 'wiki', 'translations', 'other'
  ].map(key => [key, bucket()]));
  const prefix = 'gallery:' + root.pathname + ':';
  const names = await cacheStorage.keys();
  const stateName = prefix + 'state';
  const metadata = names.includes(stateName) ? await cacheStorage.open(stateName) : null;
  const [activation, legacyInstalled, ready, staging, catalog] = await Promise.all([
    cacheJSON(metadata, new URL('__update/activation', root)).catch(() => null),
    cacheJSON(metadata, new URL('__update/active', root)).catch(() => null),
    cacheJSON(metadata, new URL('__update/ready', root)).catch(() => null),
    cacheJSON(metadata, new URL('__update/staging', root)).catch(() => null),
    cacheJSON(metadata, new URL('__offline/catalog', root)).catch(() => null)
  ]);

  const installed = activation?.active ?? legacyInstalled;
  for (const name of names) {
    let group;
    const indexName = name.replace(/:floofgens$/, '');
    if (indexName === 'e6viewer:post-lists:1' || indexName === 'e6viewer:post-lists:2' || indexName === 'e6viewer:discovery-overview:1') group = 'indexes';
    else if (indexName === 'e6viewer:tag-index:1' || name.startsWith(prefix+'tag-export:')) group = 'tagIndex';
    else if (['e6viewer:post-comments:1', 'e6viewer:comment-avatars:1', 'e6viewer:series-posts:1', 'e6viewer:series-pools:1'].includes(indexName)) group = 'metadata';
    else if (indexName === 'e6viewer:wiki:1') group = 'wiki';
    else if (indexName === 'e6viewer:wiki-translations:1') group = 'translations';
    else if (!name.startsWith(prefix)) group = 'other';
    else {
      const suffix = name.slice(prefix.length);
      if (suffix === 'state') group = 'metadata';
      else if (suffix === 'images:1' || suffix.startsWith('discovery-previews:1:')) group = 'thumbnails';
      else if (suffix.startsWith('video:')) group = 'video';
      else if (suffix.startsWith('offline:')) {
        const item = catalog?.items?.[suffix.slice('offline:'.length)];
        group = item?.manual ? 'manual' : item?.favorite ? 'favorite' : item ? 'recent' : 'pending';
      } else if (/^[a-f0-9]{16}$/.test(suffix)) {
        group = suffix === installed ? 'installed' : suffix === ready || suffix === staging ? 'staged' : 'previous';
      } else group = 'other';
    }
    // CacheStorage has no byte-count method. Count the stored response bodies in small batches.
    if (!await cacheStorage.has(name)) continue;
    const cache = await cacheStorage.open(name);
    const keys = await cache.keys();
    for (let start = 0; start < keys.length; start += 8) {
      const sizes = await Promise.all(keys.slice(start, start + 8).map(async request => {
        const response = await cache.match(request);
        if (!response) return null;
        const source = ['installed','staged','previous'].includes(group) &&
          new URL(request.url).pathname.endsWith('/e6viewer-source.zip');
        const size = response.type === 'opaque' ? -1 : (await response.blob()).size;
        return { result:buckets[source ? 'sources' : group], size };
      }));
      for (const part of sizes) {
        if (part === null) continue;
        const { result, size } = part;
        result.count++;
        if (size === -1) result.opaque++;
        else result.bytes += size;
      }
    }
  }
  return { buckets, available: true };
}

function measureSettings() {
  try {
    let bytes = 0;
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (key?.startsWith('gallery.')) bytes += byteLength(key) + byteLength(localStorage.getItem(key) ?? '');
    }
    return bytes;
  } catch { return null; }
}

async function measureOtherDatabase(activeName) {
  const factory = globalThis.indexedDB;
  if (!activeName || !factory?.databases) return null;
  const otherName = activeName === 'gallery-local' ? 'gallery-local:floofgens' : 'gallery-local';
  if (!(await factory.databases()).some(database => database.name === otherName)) return 0;

  const database = await new Promise((resolve, reject) => {
    const request = factory.open(otherName);
    // The database may have been deleted since enumeration.
    request.onupgradeneeded = () => request.transaction.abort();
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  try {
    return await new Promise((resolve, reject) => {
      const transaction = database.transaction('posts');
      const request = transaction.objectStore('posts').openCursor();
      let bytes = 0;
      request.onsuccess = () => {
        const cursor = request.result;
        if (!cursor) return;
        bytes += byteLength(JSON.stringify(cursor.value));
        cursor.continue();
      };
      transaction.oncomplete = () => resolve(bytes);
      transaction.onabort = () => reject(transaction.error);
    });
  } finally {
    database.close();
  }
}

export async function measureStorage(root, records, posts = [], databaseName) {
  const [{ buckets, available }, estimate, otherDatabaseBytes] = await Promise.all([
    measureCaches(root, globalThis.caches).catch(() => ({ buckets: {}, available: false })),
    navigator.storage?.estimate?.().catch(() => null),
    measureOtherDatabase(databaseName).catch(() => null)
  ]);
  const isSize = size => Number.isFinite(size) && size >= 0;
  let recordBytes = records ? 0 : null;
  if (records) {
    for (const record of records.values()) recordBytes += byteLength(JSON.stringify(record));
  }
  const postIndex = records ? posts.reduce((bytes, post) => bytes + byteLength(JSON.stringify(post)), 0) : null;
  if (records) for (const post of posts) if (!records.has(post.id)) recordBytes += byteLength(JSON.stringify(post));
  const reportedDB = estimate?.usageDetails?.indexedDB;
  const hasReportedDB = isSize(reportedDB) && (reportedDB > 0 || (!recordBytes && !otherDatabaseBytes));
  const databaseBytes = hasReportedDB ? reportedDB : recordBytes === null ? null :
    recordBytes + (otherDatabaseBytes ?? 0);
  const settingsBytes = measureSettings();
  const identified = Object.values(buckets).reduce((sum, part) => sum + part.bytes, 0) +
    (databaseBytes ?? 0) + (settingsBytes ?? 0);
  const opaqueCount = Object.values(buckets).reduce((sum, part) => sum + part.opaque, 0);
  return {
    buckets, databaseBytes, settingsBytes, postIndex, postCount:posts.length, estimatedDatabase: !hasReportedDB,
    databasePartial: !hasReportedDB && otherDatabaseBytes === null,
    identified: available || databaseBytes !== null || settingsBytes !== null ? identified : null,
    opaqueCount: available ? opaqueCount : null,
    browserEstimate: isSize(estimate?.usage) ? estimate.usage : null
  };
}
