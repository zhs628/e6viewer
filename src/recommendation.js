import { engagementWeight } from './media-engagement.js';

const groupWeights = { general:1, species:1.3, artist:1.35, character:1.2, copyright:.9, meta:.2, lore:.45 };
const day = 86400000;
const format = name => name.replaceAll('_', ' ');
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

export function indexedTagCount(index, name) {
  let low = 0, high = index.length;
  while (low < high) {
    const middle = Math.floor((low + high) / 2);
    const start = index.lastIndexOf('\n', middle - 1) + 1;
    const separator = index.indexOf('\t', start);
    const end = index.indexOf('\n', separator);
    const tag = index.slice(start, separator);
    if (tag === name) return Number(index.slice(separator + 1, end));
    if (tag < name) low = end + 1;
    else high = start;
  }
}

export function createRecommendation({ aliases = [], implies = [], counts = [], countIndex = '' } = {}) {
  const synonyms = new Map(aliases);
  const parents = new Map();
  const frequencies = new Map(counts);
  const frequency = name => countIndex ? indexedTagCount(countIndex, name) : frequencies.get(name);
  for (const [child, parent] of implies) {
    if (!parents.has(child)) parents.set(child, []);
    parents.get(child).push(parent);
  }

  function canonical(name) {
    name = name.toLowerCase();
    const seen = new Set();
    while (synonyms.has(name) && !seen.has(name)) {
      seen.add(name);
      name = synonyms.get(name);
    }
    return name;
  }

  const ancestorCache = new Map();
  function ancestors(name) {
    if (ancestorCache.has(name)) return ancestorCache.get(name);
    const found = new Map([[name, 0]]);
    for (const [tag, depth] of found) {
      for (const rawParent of parents.get(tag) ?? []) {
        const parent = canonical(rawParent);
        if (!found.has(parent)) found.set(parent, depth + 1);
      }
    }
    found.delete(name);
    ancestorCache.set(name, found);
    return found;
  }

  function weight(name, group) {
    const count = frequency(name);
    const specificity = count == null ? 1.15 : clamp(Math.log10(10000000 / (count + 10)) / 3, .25, 1.5);
    return groupWeights[group] * specificity;
  }

  function features(post, ignored = new Set(), reduce = true, withinGroup = false) {
    const tags = new Map();
    for (const [group, names] of Object.entries(post.tags ?? {})) {
      if (!Object.hasOwn(groupWeights, group)) continue;
      for (const raw of names) {
        const name = canonical(raw);
        if (!ignored.has(name) && !tags.has(name)) tags.set(name, group);
      }
    }
    const redundant = new Set();
    if (reduce) for (const [name, group] of tags) {
      for (const parent of ancestors(name).keys()) {
        if (tags.has(parent) && (!withinGroup || group === tags.get(parent)) &&
            !ancestors(parent).has(name)) redundant.add(parent);
      }
    }
    return [...tags].filter(([name]) => !redundant.has(name))
      .map(([name, group]) => ({ name, group, weight:weight(name, group) }));
  }

  function vector(post, ignored, reduce) {
    const items = features(post, ignored, reduce);
    const byName = new Map(items.map(item => [item.name, item]));
    const expanded = new Map();
    if (reduce) for (const item of items) {
      for (const [parent, depth] of ancestors(item.name)) {
        const value = item.weight * .5 ** depth;
        if (value > (expanded.get(parent)?.value ?? 0)) expanded.set(parent, { item, value });
      }
    }
    return { items, byName, expanded, total:items.reduce((total, item) => total + item.weight, 0) };
  }

  function compare(left, right) {
    if (!left.total || !right.total) return { score:0, matches:[] };
    const usedLeft = new Set(), usedRight = new Set();
    const matches = [];
    const add = (a, b, name, points) => {
      if (usedLeft.has(a.name) || usedRight.has(b.name) || points <= 0) return;
      usedLeft.add(a.name);
      usedRight.add(b.name);
      matches.push({ name, exact:a.name === b.name, points, left:a.name, right:b.name });
    };
    for (const item of left.items) {
      const match = right.byName.get(item.name);
      if (match) add(item, match, item.name, Math.min(item.weight, match.weight));
    }
    const shared = [];
    for (const [name, a] of left.expanded) {
      const b = right.expanded.get(name);
      const exact = right.byName.get(name);
      if (b) shared.push([a.item, b.item, name, Math.min(a.value, b.value, weight(name, a.item.group), weight(name, b.item.group))]);
      if (exact) shared.push([a.item, exact, name, Math.min(a.value, exact.weight)]);
    }
    for (const item of left.items) {
      const b = right.expanded.get(item.name);
      if (b) shared.push([item, b.item, item.name, Math.min(item.weight, b.value)]);
    }
    shared.sort((a,b) => b[3] - a[3]);
    for (const match of shared) add(...match);
    matches.sort((a,b) => b.points - a.points || Number(b.exact) - Number(a.exact));
    const sum = matches.reduce((total, match) => total + match.points, 0);
    return { score:2 * sum / (left.total + right.total), matches:matches.slice(0, 4) };
  }

  function prepare(records, rawIgnored, { reduce = true, simulation = new Map(), adjustment = () => 0, useMediaEngagement = false } = {}) {
    const ignored = new Set([...rawIgnored].map(canonical));
    const vectors = new WeakMap();
    const of = post => {
      if (!vectors.has(post)) vectors.set(post, vector(post, ignored, reduce));
      return vectors.get(post);
    };
    const recent = [...records].filter(item => item.post).sort((a,b) => (b.lastSeen ?? 0) - (a.lastSeen ?? 0));
    const positives = [], negatives = [], used = new Set();
    for (const record of recent) {
      const simulated = simulation.get(record.id);
      used.add(record.id);
      if (record.hidden || record.recommendLess || simulated?.feedback === 'less') negatives.push(record.post);
      if (record.hidden || record.recommendLess || simulated?.feedback === 'less') continue;
      if (record.favorite || simulated?.feedback === 'favorite') {
        positives.push({ post:record.post, strength:1, evidence:'收藏' });
      } else if (useMediaEngagement) {
        const { kind, seconds } = record.engagement ?? {};
        const strength = engagementWeight(kind, seconds);
        if (strength) positives.push({ post:record.post, strength, evidence:kind === 'video' ? '视频播放' : '图片停留', seconds });
      } else if (record.time >= 12 && !record.skips) {
        const age = Math.max(0, Date.now() - (record.lastSeen ?? 0)) / day;
        positives.push({ post:record.post, strength:.35 * Math.exp(-age / 60) });
      }
    }
    for (const [id, { post, feedback }] of simulation) {
      if (used.has(id)) continue;
      if (feedback === 'favorite') positives.unshift({ post, strength:1 });
      else if (feedback === 'less') negatives.unshift(post);
    }
    positives.sort((a,b) => b.strength - a.strength);
    const seeds = [];
    for (const seed of positives.slice(0, 96)) {
      if (!seeds.some(other => compare(of(seed.post), of(other.post)).score > .72)) seeds.push(seed);
      if (seeds.length === 16) break;
    }
    const scoreCache = new WeakMap();
    const positiveSeeds = [...seeds, ...positives.filter(seed => !seeds.includes(seed)).slice(0, 16)];
    function score(post) {
      if (scoreCache.has(post)) return scoreCache.get(post);
      const target = of(post);
      const support = positiveSeeds.filter(seed => seed.post.id !== post.id).map(seed => {
        const similarity = compare(target, of(seed.post));
        return { id:seed.post.id, value:similarity.score * seed.strength, strength:seed.strength,
          similarity:similarity.score, evidence:seed.evidence, seconds:seed.seconds, matches:similarity.matches };
      }).filter(seed => seed.value > 0).sort((a,b) => b.value - a.value).slice(0, 3);
      const positive = support.reduce((total, seed, i) => total + seed.value * [.72,.19,.09][i], 0);
      const negative = negatives.slice(0, 24).reduce((highest, seed) =>
        Math.max(highest, seed.id === post.id ? 1 : compare(target, of(seed)).score), 0);
      const quality = .06 * clamp(Math.log1p(Math.max(0, post.score ?? 0)) / 8, 0, 1);
      const exposure = adjustment(post.recommendation?.query);
      const result = { rank:positive - .85 * negative + quality + exposure, positive, negative, quality, exposure, support,
        reasons:[...new Set(support.flatMap(seed => seed.matches.map(match => match.name)))].slice(0, 3) };
      scoreCache.set(post, result);
      return result;
    }

    const pairs = new WeakMap();
    const similarity = (a,b) => {
      if (pairs.get(a)?.has(b)) return pairs.get(a).get(b);
      if (pairs.get(b)?.has(a)) return pairs.get(b).get(a);
      const score = compare(of(a), of(b)).score;
      if (!pairs.has(a)) pairs.set(a, new WeakMap());
      pairs.get(a).set(b, score);
      return score;
    };
    const themeCache = new WeakMap();
    const themeFeatures = post => {
      if (!themeCache.has(post)) themeCache.set(post, features(post, ignored, reduce, true));
      return themeCache.get(post);
    };
    return { seeds, score, similarity, features:post => of(post).items, themeFeatures, ignored };
  }

  function lanes(model) {
    const queries = [];
    const used = new Set();
    const seedFeatures = model.seeds.map(({ post }) => model.features(post)
      .filter(item => item.group !== 'meta')
      .sort((a,b) => b.weight - a.weight || a.name.localeCompare(b.name)));
    const usedGroups = seedFeatures.map(() => new Set());
    for (let pass = 0; pass < 3 && queries.length < 3; pass++) {
      for (const [i, features] of seedFeatures.entries()) {
        const main = features.find(item => !used.has(item.name) && !usedGroups[i].has(item.group) &&
          ![...used].some(tag => ancestors(tag).has(item.name)));
        if (!main) continue;
        used.add(main.name);
        usedGroups[i].add(main.group);
        const broader = [...ancestors(main.name)].sort((a,b) => a[1] - b[1])
          .find(([name]) => !model.ignored.has(name) && !used.has(name) && (frequency(name) ?? 0) <= 1000000)?.[0];
        queries.push({ label:format(main.name), query:main.name + ' order:score', fallback:broader ? broader + ' order:score' : '' });
        if (queries.length === 3) break;
      }
    }
    queries.push({ label:'近期帖子', query:'order:id_desc', fallback:'' });
    return queries;
  }

  const tagTerms = [...synonyms.keys()].sort();
  let children;
  const childSuggestions = new Map();
  function buildRelatedIndex() {
    children = new Map();
    for (const [child, parent] of implies) {
      const name = canonical(parent);
      const target = canonical(child);
      if (name === target) continue;
      if (!children.has(name)) children.set(name, new Set());
      children.get(name).add(target);
    }
  }
  function relatedTags(prefix) {
    let start = 0, end = tagTerms.length;
    while (start < end) {
      const middle = (start + end) >>> 1;
      if (tagTerms[middle] < prefix) start = middle + 1;
      else end = middle;
    }
    const matches = new Map();
    for (let i = start; i < tagTerms.length && tagTerms[i].startsWith(prefix) && matches.size < 6; i++) {
      const term = tagTerms[i], name = canonical(term);
      if (term !== name && !matches.has(name)) matches.set(name, { name, via:term, count:frequency(name) });
    }
    const name = canonical(prefix);
    if (!children) buildRelatedIndex();
    if (children.has(name) && !childSuggestions.has(name)) {
      childSuggestions.set(name, [...children.get(name)].map(name => ({ name, count:frequency(name), narrower:true }))
        .sort((a, b) => (b.count ?? 0) - (a.count ?? 0)).slice(0, 3));
    }
    return { aliases:[...matches.values()], narrower:childSuggestions.get(name) ?? [] };
  }

  return { prepare, lanes, canonical, relatedTags, tagCount:name => frequency(canonical(name)) };
}

export function selectRecommendationBatch(candidates, model, recent, random = Math.random) {
  const ranked = candidates.map(post => ({ post, ...model.score(post) }))
    .sort((a,b) => b.rank - a.rank || b.post.id - a.post.id);
  const result = [];
  const probes = new Map();
  for (const candidate of ranked) {
    const lane = candidate.post.recommendation?.lane;
    if (lane == null || candidate.negative > .55) continue;
    if (!probes.has(lane)) probes.set(lane, []);
    probes.get(lane).push(candidate);
  }
  let probe;
  if (ranked.length >= 6 && probes.size > 1) {
    const lanes = [...probes.values()];
    const options = lanes[Math.floor(random() * lanes.length)];
    const selected = options[Math.floor(random() * options.length)];
    probe = { id:selected.post.id, probability:1 / lanes.length / options.length, slot:5 };
  }
  while (ranked.length) {
    let index = 0;
    if (probe && result.length === probe.slot - 1) {
      index = ranked.findIndex(candidate => candidate.post.id === probe.id);
    } else {
      let best = -Infinity;
      for (let i = 0; i < Math.min(ranked.length, 24); i++) {
        const item = ranked[i];
        if (item.post.id === probe?.id) continue;
        const redundancy = recent.concat(result.slice(-5).map(value => value.post)).reduce((maximum, other) =>
          Math.max(maximum, model.similarity(item.post, other)), 0);
        const merit = item.rank - .17 * redundancy;
        if (merit > best) { best = merit; index = i; }
      }
    }
    result.push(ranked.splice(index, 1)[0]);
  }
  return { posts:result.map(item => item.post), probe };
}

export function exposureAdjustment(rows, rating) {
  const relevant = rows.filter(row => row.probe > 0 && row.slot === 5 && row.rating === rating);
  if (relevant.length < 24) return () => 0;
  const totals = new Map();
  let feedback = 0;
  for (const row of relevant) {
    const signal = Number(Boolean(row.favorite)) + .25 * Number(row.seconds >= 12) -
      Number(Boolean(row.less || row.hidden));
    const group = totals.get(row.query) ?? { count:0, feedback:0 };
    group.count++;
    group.feedback += signal;
    totals.set(row.query, group);
    feedback += signal;
  }
  const baseline = feedback / relevant.length;
  return query => {
    const group = totals.get(query);
    if (!group || group.count < 8) return 0;
    return clamp(.2 * (group.feedback - baseline * group.count) / (group.count + 12), -.07, .07);
  };
}

export function recommendationEvidence(source, storage = globalThis.localStorage) {
  const key = 'gallery.recommendationEvidence.' + source;
  const read = () => {
    try { return JSON.parse(storage.getItem(key))?.filter(row => row.at >= Date.now() - 30 * day) ?? []; }
    catch { return []; }
  };
  function update(row) {
    try {
      const rows = read();
      const existing = rows.findIndex(item => item.id === row.id);
      if (existing < 0) rows.push(row);
      else rows[existing] = row;
      storage.setItem(key, JSON.stringify(rows.slice(-600)));
      return true;
    } catch { return false; }
  }
  return { read, update };
}

export async function loadRecommendationTaxonomy(url) {
  const response = await fetch(url);
  if (!response.ok) throw Error('标签索引暂时不可用');
  const bytes = await response.arrayBuffer();
  const [first, second] = new Uint8Array(bytes, 0, Math.min(2, bytes.byteLength));
  if (first !== 31 || second !== 139) return JSON.parse(new TextDecoder().decode(bytes));
  if (typeof DecompressionStream !== 'function') throw Error('浏览器无法解压标签索引');
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
  return new Response(stream).json();
}
