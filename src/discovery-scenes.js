import { engagementWeight } from './media-engagement.js';

const label = tag => tag.replaceAll('_', ' ');
const scored = query => query + ' order:score';

export const themeGroupLabels = { general:'通用', species:'物种', copyright:'作品', character:'角色' };
const themeGroups = new Set(Object.keys(themeGroupLabels));
const day = 86400000;
export const sceneRanking = {
  artistFavoriteWeight:3, specificityScale:50000, defaultSpecificity:.35,
  shrinkage:8, minGroupSide:2, minWeight:6, minPositive:2, minArtists:2,
  minThemeSupport:2, minExploreThemePosts:2
};
const tagSpecificity = posts => posts > 0
  ? 1 / (1 + Math.sqrt(posts / sceneRanking.specificityScale))
  : sceneRanking.defaultSpecificity;
const context = event => JSON.stringify([event.session, event.tab, event.scene || event.query || '', event.sceneFilter || '', event.rating]);
const opportunity = event => JSON.stringify([context(event), event.post]);

export function discoveryExposure(events, lookup, rating, suppressed = () => false) {
  const catalog = new Map();
  const actions = new Map();
  const engagement = new Map();
  const tiles = new Map();
  for (const event of events) {
    if (event.type === 'query.results') {
      for (const post of event.candidates ?? []) catalog.set(post.id, post);
    }
    if (event.snapshot) catalog.set(event.snapshot.id, event.snapshot);
    if (event.type === 'post.favorite') {
      const key = opportunity(event);
      if (!actions.has(key)) actions.set(key, []);
      actions.get(key).push(event);
    }
    if (event.type === 'view.engagement') {
      const key = opportunity(event);
      if (!engagement.has(key)) engagement.set(key, []);
      engagement.get(key).push(event);
    }
    if (event.type !== 'post.visible' || !['browse', 'discover'].includes(event.tab) ||
        !(event.ratio >= .55) || !(event.until > event.since)) continue;
    const key = opportunity(event);
    const prior = tiles.get(key);
    if (prior) {
      const overlap = Math.max(0, prior.last - event.since);
      prior.ms += Math.max(0, event.until - event.since - overlap);
      prior.last = Math.max(prior.last, event.until);
    } else tiles.set(key, { event, ms:event.until - event.since, last:event.until });
  }

  const exposures = [];
  const seen = new Set();
  for (const [key, { event, ms, last }] of tiles) {
    if (ms < 700 || seen.has(event.post)) continue;
    const post = catalog.get(event.post) ?? lookup(event.post);
    if (!post || rating !== 'all' && post.rating !== rating) continue;
    const actor = post.tags?.artist?.[0];
    if (!actor || actor === 'unknown_artist') continue;
    seen.add(event.post);
    const within = action => action.at >= event.since && action.at <= last + 30 * 60000;
    const outcome = actions.get(key)?.filter(within).at(-1);
    let signal = 0;
    if (!suppressed(event.post)) {
      signal = outcome?.value === true ? 1 : (engagement.get(key) ?? []).filter(within)
        .reduce((best, sample) => Math.max(best, engagementWeight(sample.kind, sample.seconds)), 0);
    }
    exposures.push({ post, context:context(event), actor, signal });
  }
  return exposures;
}

function matchedEvidence(exposures, themes, model, canonical) {
  const strata = new Map();
  for (const { post, context, actor:raw, signal } of exposures) {
    const actor = canonical(raw);
    const key = JSON.stringify([context, actor]);
    if (!strata.has(key)) strata.set(key, { actor, n:0, positive:0, signal:0, tags:new Map() });
    const row = strata.get(key);
    row.n++;
    row.positive += Number(signal > 0);
    row.signal += signal;
    for (const { name } of model.themeFeatures(post)) {
      if (!themes.has(name)) continue;
      const tag = row.tags.get(name) ?? { n:0, positive:0, signal:0 };
      tag.n++;
      tag.positive += Number(signal > 0);
      tag.signal += signal;
      row.tags.set(name, tag);
    }
  }

  const evidence = new Map();
  for (const row of strata.values()) for (const [name, tag] of row.tags) {
    const other = row.n - tag.n;
    if (tag.n < sceneRanking.minGroupSide || other < sceneRanking.minGroupSide) continue;
    const withRate = tag.signal / tag.n;
    const withoutRate = (row.signal - tag.signal) / other;
    const weight = tag.n * other / row.n;
    const total = evidence.get(name) ?? { groups:0, actors:new Set(), with:0, without:0, withPositive:0,
      withoutPositive:0, withWeighted:0, withoutWeighted:0, weight:0 };
    total.groups++;
    total.actors.add(row.actor);
    total.with += tag.n;
    total.without += other;
    total.withPositive += tag.positive;
    total.withoutPositive += row.positive - tag.positive;
    total.withWeighted += weight * withRate;
    total.withoutWeighted += weight * withoutRate;
    total.weight += weight;
    evidence.set(name, total);
  }
  return evidence;
}

function measure(name, input, count, evidence) {
  const posts = count(name);
  const specificity = tagSpecificity(posts);
  const creatorSupport = [...input.creators.values()].reduce((total, strength) => total + strength, 0);
  const prior = Math.log1p(creatorSupport) * specificity;
  const sample = evidence.get(name);
  const comparison = sample && { groups:sample.groups, artists:sample.actors.size, with:sample.with, without:sample.without,
    withPositive:sample.withPositive, withoutPositive:sample.withoutPositive,
    weight:sample.weight, withWeighted:sample.withWeighted, withoutWeighted:sample.withoutWeighted,
    withRate:sample.withWeighted / sample.weight, withoutRate:sample.withoutWeighted / sample.weight,
    difference:(sample.withWeighted - sample.withoutWeighted) / (sample.weight + sceneRanking.shrinkage),
    qualified:sample.weight >= sceneRanking.minWeight &&
      sample.withPositive + sample.withoutPositive >= sceneRanking.minPositive && sample.actors.size >= sceneRanking.minArtists };
  return { tag:name, group:input.group, count:posts, creators:input.creators.size, creatorSupport, favorites:input.favorites,
    support:input.support, images:input.images, videos:input.videos,
    specificity, prior, comparison };
}

function rankThemes(rows) {
  return rows.sort((a, b) => {
    const observed = Number(Boolean(b.comparison?.qualified)) - Number(Boolean(a.comparison?.qualified));
    return observed || (a.comparison?.qualified && b.comparison?.qualified
      ? b.comparison.difference - a.comparison.difference : 0)
      || b.prior - a.prior || a.tag.localeCompare(b.tag);
  });
}

function alternateThemeGroups(rows) {
  const positions = new Map();
  return rows.map((row, i) => {
    const categoryPosition = (positions.get(row.group) ?? 0) + 1;
    positions.set(row.group, categoryPosition);
    return { ...row, categoryPosition, scorePosition:i + 1 };
  }).sort((a, b) => a.categoryPosition - b.categoryPosition || a.scorePosition - b.scorePosition);
}

export function discoveryScenes(records, model, canonical, intent = {}, {
  count = () => undefined, countSource, exposures = [], rating = 'all', hasEvidence = true
} = {}) {
  const usable = records.filter(({ post, hidden, recommendLess }) =>
    post && !hidden && !recommendLess && (rating === 'all' || post.rating === rating));
  const recent = usable.filter(record => record.opens)
    .sort((a, b) => b.lastSeen - a.lastSeen);
  const currentArtist = intent.artist || recent[0]?.post.tags.artist[0] || '';
  const artists = new Map();
  for (const record of usable) {
    if (!record.opens && !record.favorite) continue;
    for (const tag of new Set(record.post.tags.artist.map(canonical))) {
      if (!tag || tag === 'unknown_artist' || model.ignored.has(tag)) continue;
      const row = artists.get(tag) ?? { tag, favorites:0, opened:0, latest:0 };
      row.favorites += Number(Boolean(record.favorite));
      row.opened += Number(Boolean(record.opens));
      row.latest = Math.max(row.latest, record.lastSeen || 0);
      artists.set(tag, row);
    }
  }
  const current = canonical(currentArtist);
  if (current && current !== 'unknown_artist' && !model.ignored.has(current) && !artists.has(current)) {
    artists.set(current, { tag:current, favorites:0, opened:0, latest:0 });
  }
  const artistRows = [...artists.values()].map(row => ({
    ...row, priority:sceneRanking.artistFavoriteWeight * Math.log1p(row.favorites) + Math.log1p(row.opened), pinned:row.tag === current
  })).sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.priority - a.priority ||
    b.latest - a.latest || a.tag.localeCompare(b.tag));
  const artistScenes = artistRows.map(({ tag, pinned, ...row }, i) => ({
    id:'artist:' + tag, feed:'artist', kind:'artist', label:pinned ? '继续看 ' + label(tag) : label(tag), query:scored(tag),
    decision:{ ...row, tag, count:count(tag), countSource, position:i + 1, ranking:'artist', pinned,
      neighbor:artistRows[i === 0 ? 1 : i - 1],
      source:pinned ? intent.artist ? '主动选择的画师' : '最近打开的作品' : '本机收藏与浏览' }
  }));

  const themes = new Map();
  for (const { post, favorite, engagement } of usable) {
    const media = engagementWeight(engagement?.kind, engagement?.seconds);
    const strength = favorite ? 1 : media;
    if (!strength) continue;
    const creators = post.tags.artist.map(canonical).filter(tag => tag && tag !== 'unknown_artist');
    for (const { name, group } of model.themeFeatures(post)) {
      if (!themeGroups.has(group)) continue;
      const row = themes.get(name) ?? { group, creators:new Map(), support:0, favorites:0, images:0, videos:0 };
      for (const creator of creators) row.creators.set(creator, Math.max(strength, row.creators.get(creator) ?? 0));
      row.support++;
      row.favorites += Number(Boolean(favorite));
      if (media) {
        if (engagement.kind === 'image') row.images++;
        else row.videos++;
      }
      themes.set(name, row);
    }
  }
  const evidence = matchedEvidence(exposures, themes, model, canonical);
  const tagRows = rankThemes([...themes].filter(([, row]) => row.support >= sceneRanking.minThemeSupport)
    .map(([name, row]) => measure(name, row, count, evidence)));
  const ranked = alternateThemeGroups(tagRows.filter(row => !row.comparison?.qualified || row.comparison.difference > 0));
  const tagScenes = ranked.map((row, i) => ({
    id:'theme:' + row.tag, feed:'tag', kind:'theme', label:label(row.tag), query:scored(row.tag),
    decision:{ ...row, countSource, exposureCount:exposures.length, hasEvidence, position:i + 1,
      ranking:'theme', neighbor:ranked[i === 0 ? 1 : i - 1],
      source:row.comparison?.qualified ? '同情境偏好对照' : '跨画师正反馈 × 标签特异性',
      candidates:i === 0 ? tagRows.slice(0, 24) : [], total:tagRows.length }
  }));
  const audit = Object.fromEntries(Object.keys(themeGroupLabels).map(group => [group, {
    supported:0, insufficient:0, rejected:0, admitted:0
  }]));
  for (const row of themes.values()) {
    audit[row.group].supported++;
    if (row.support < sceneRanking.minThemeSupport) audit[row.group].insufficient++;
  }
  const rejected = tagRows.filter(row => row.comparison?.qualified && row.comparison.difference <= 0);
  for (const row of rejected) audit[row.group].rejected++;
  for (const row of ranked) audit[row.group].admitted++;
  return { artist:artistScenes, tag:tagScenes, audit, excludedTags:new Set(rejected.map(row => row.tag)) };
}

export function exploreDiscoveryScenes(feed, posts, known, model, canonical, count, countSource) {
  const rows = new Map();
  for (const post of posts) {
    const tags = feed === 'artist'
      ? post.tags.artist.map(name => ({ name:canonical(name), weight:1 }))
      : model.themeFeatures(post).filter(item => themeGroups.has(item.group));
    for (const { name, group, weight } of tags) {
      if (!name || name === 'unknown_artist' || known.has(name) || model.ignored.has(name)) continue;
      const row = rows.get(name) ?? { tag:name, group, weight, posts:new Set() };
      row.posts.add(post.id);
      rows.set(name, row);
    }
  }
  const scoredRows = [...rows.values()].filter(row => feed === 'artist' || row.posts.size >= sceneRanking.minExploreThemePosts)
    .map(({ tag, group, posts, weight }) => {
      const global = count(tag);
      const specificity = tagSpecificity(global);
      return { tag, group, count:global, sample:posts.size, specificity, weight,
        priority:Math.log1p(posts.size) * (feed === 'artist' ? 1 : specificity * weight) };
    })
    .sort((a,b) => b.priority - a.priority || a.tag.localeCompare(b.tag));
  const ranked = (feed === 'artist' ? scoredRows : alternateThemeGroups(scoredRows)).slice(0, 8);
  return ranked.map((row, i) => ({
    id:(feed === 'artist' ? 'artist:' : 'theme:') + row.tag, feed, kind:feed === 'artist' ? 'artist' : 'theme',
    label:label(row.tag), query:scored(row.tag),
    decision:{ ...row, countSource, ranking:feed === 'artist' ? 'exploreArtist' : 'exploreTheme',
      position:i + 1, neighbor:ranked[i === 0 ? 1 : i - 1], source:'近期作品中发现' }
  }));
}

export function discoveryJournal(source, release, onError) {
  const session = crypto.randomUUID();
  let database;
  let sequence = 0;
  function connect() {
    return database ??= new Promise((resolve, reject) => {
      const request = indexedDB.open('gallery-discovery:' + source, 2);
      request.onupgradeneeded = event => {
        const events = event.oldVersion === 0
          ? request.result.createObjectStore('events', { keyPath:['session', 'sequence'] })
          : request.transaction.objectStore('events');
        events.createIndex('at', 'at');
      };
      request.onsuccess = () => {
        const db = request.result;
        db.onversionchange = () => { db.close(); database = undefined; };
        resolve(db);
      };
      request.onblocked = () => reject(Error('浏览情境数据库被其他页面占用'));
      request.onerror = () => reject(request.error);
    }).catch(error => {
      database = undefined;
      throw error;
    });
  }
  function append(type, context) {
    const event = { schema:1, source, release, session, sequence:++sequence, at:Date.now(), type, ...context };
    return connect().then(db => new Promise((resolve, reject) => {
      const tx = db.transaction('events', 'readwrite');
      tx.objectStore('events').add(event);
      tx.oncomplete = resolve;
      tx.onabort = () => reject(tx.error);
    })).catch(onError);
  }
  async function exportEvents() {
    const db = await connect();
    return new Promise((resolve, reject) => {
      const tx = db.transaction('events');
      const request = tx.objectStore('events').openCursor();
      const parts = [];
      let lines = [];
      request.onsuccess = () => {
        const cursor = request.result;
        if (!cursor) return;
        lines.push(JSON.stringify(cursor.value) + '\n');
        if (lines.length === 500) {
          parts.push(new Blob(lines));
          lines = [];
        }
        cursor.continue();
      };
      tx.oncomplete = () => resolve(new Blob([...parts, ...lines], { type:'application/x-ndjson' }));
      tx.onabort = () => reject(tx.error);
    });
  }
  async function recentEvents() {
    const db = await connect();
    return new Promise((resolve, reject) => {
      const tx = db.transaction('events');
      const recent = [];
      const range = IDBKeyRange.lowerBound(Date.now() - 45 * day);
      const request = tx.objectStore('events').index('at').openCursor(range, 'prev');
      request.onsuccess = () => {
        const cursor = request.result;
        if (!cursor) return;
        const event = cursor.value;
        if (['post.visible', 'post.favorite', 'query.results', 'view.engagement'].includes(event.type)) recent.push(event);
        if (recent.length < 10000) cursor.continue();
      };
      tx.oncomplete = () => resolve(recent.reverse());
      tx.onabort = () => reject(tx.error);
    });
  }
  return { append, exportEvents, recentEvents };
}
