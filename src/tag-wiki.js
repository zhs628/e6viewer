import { accountCacheKey, SourceAccountError, fetchSourceAPI, readTagCache, sourceRequestAccount,
  sourceURL, throttleSource, writeTagCache } from './model.js';

const pages = new Map();
const artistProfiles = new Map();
const translations = new Map();

export function wikiURL(tag, id) {
  if (Number.isSafeInteger(id) && id > 0) return sourceURL('/wiki_pages/' + id);
  const url = sourceURL('/wiki_pages/show_or_new');
  url.searchParams.set('title', tag);
  return url;
}

export function googleWikiURL(url) {
  return 'https://translate.google.com/translate?' + new URLSearchParams({ sl:'en', tl:'zh-CN', u:url.href });
}

function cache(map, key, value) {
  if (map.size >= 64) map.delete(map.keys().next().value);
  map.set(key, value);
  return value;
}

export async function readJSON(url, signal, { timeout = 8500, account = null } = {}) {
  const request = new AbortController();
  const abort = () => request.abort();
  if (signal.aborted) abort();
  signal.addEventListener('abort', abort, { once:true });
  const timer = setTimeout(abort, timeout);
  try {
    const response = await fetchSourceAPI(url, {
      signal:request.signal, credentials:'omit', referrerPolicy:'no-referrer', redirect:'error'
    }, account);
    if (!response.ok) throw new Error('HTTP ' + response.status);
    return await response.json();
  } finally {
    clearTimeout(timer);
    signal.removeEventListener('abort', abort);
  }
}

export async function fetchWiki(tag, signal) {
  const account = sourceRequestAccount();
  const key = accountCacheKey(tag, account);
  const cached = pages.get(key) ?? await readTagCache('wiki', key);
  signal.throwIfAborted();
  if (cached && (navigator.onLine === false || Date.now() - cached.saved < 7 * 86400000)) return cached.value;
  if (navigator.onLine === false) throw Error('此 Wiki 尚未保存到本机');
  const url = sourceURL('/wiki_pages.json');
  url.searchParams.set('search[title]', tag);
  url.searchParams.set('search[hide_deleted]', 'yes');
  url.searchParams.set('_client', 'e6viewer/1.0');
  let result;
  try {
    await throttleSource(signal);
    result = await readJSON(url, signal, { account });
  } catch (error) {
    signal.throwIfAborted();
    if (error instanceof SourceAccountError) throw error;
    if (cached) return cached.value;
    throw error;
  }
  const entries = Array.isArray(result) ? result : result?.wiki_pages;
  if (!Array.isArray(entries)) throw new Error('Invalid Wiki response');
  const page = entries.find(entry => entry?.title === tag && !entry.is_deleted && typeof entry.body === 'string');
  if (!page) return null;
  const snapshot = { id:page.id, title:page.title, body:page.body, updated_at:page.updated_at };
  cache(pages, key, { saved:Date.now(), value:snapshot });
  await writeTagCache('wiki', key, snapshot, 96);
  return snapshot;
}

async function fetchArtistProfile(name, signal) {
  const account = sourceRequestAccount();
  const key = accountCacheKey(name, account);
  if (artistProfiles.has(key)) return artistProfiles.get(key);
  if (navigator.onLine === false) return null;
  const url = sourceURL('/artists/' + encodeURIComponent(name) + '.json');
  url.searchParams.set('_client', 'e6viewer/1.0');
  await throttleSource(signal);
  const result = await readJSON(url, signal, { account });
  const artist = result?.artist ?? result;
  if (!artist || !Number.isSafeInteger(artist.id) || artist.id <= 0) return null;
  return cache(artistProfiles, key, artist);
}

function sourceLink(url, text) {
  const link = document.createElement('a');
  link.href = url.href;
  link.target = '_blank';
  link.rel = 'noreferrer';
  link.className = 'scene-intro-source';
  link.textContent = text;
  return link;
}

function showArtistProfile(profile, container) {
  const aliases = Array.isArray(profile.other_names) ? profile.other_names.filter(item => typeof item === 'string' && item.trim()) : [];
  const group = typeof profile.group_name === 'string' ? profile.group_name.trim() : '';
  const summary = document.createElement('p');
  summary.className = 'scene-intro-profile';
  const fields = [];
  if (aliases.length) fields.push('别名 ' + aliases.slice(0, 3).map(name => name.replaceAll('_', ' ')).join('、'));
  if (group) fields.push('团体 ' + group.replaceAll('_', ' '));
  summary.textContent = fields.join(' · ');
  if (fields.length) container.append(summary);
  container.append(sourceLink(sourceURL('/artists/' + profile.id), '查看画师资料'));
  container.hidden = false;
}

export async function loadSceneIntro(tag, kind, container, signal) {
  let page;
  try {
    page = await fetchWiki(tag, signal);
  } catch {
    signal.throwIfAborted();
  }
  signal.throwIfAborted();
  if (!page?.body.trim()) {
    if (kind === 'artist') {
      const profile = await fetchArtistProfile(tag, signal);
      signal.throwIfAborted();
      if (profile) showArtistProfile(profile, container);
    }
    return;
  }

  const article = document.createElement('div');
  article.className = 'tag-wiki-body scene-intro-body';
  renderWiki(page.body, article);
  const first = article.querySelector('p') ?? article.querySelector('li');
  const preview = first?.textContent.replace(/\s+/g, ' ').trim();
  if (!preview) return;
  const source = wikiTranslationSource(article);
  article.lang = 'en';
  let details;
  let previewLabel;
  if (article.children.length === 1 && first.parentElement === article && preview.length <= 65) {
    container.append(article);
  } else {
    details = document.createElement('details');
    details.innerHTML = '<summary><span class="scene-intro-preview"></span>' +
      '<span class="scene-intro-toggle"><span class="scene-intro-open">展开简介</span>' +
      '<span class="scene-intro-close">收起简介</span></span></summary>';
    previewLabel = details.querySelector('.scene-intro-preview');
    previewLabel.textContent = preview;
    details.append(article, sourceLink(wikiURL(tag, page.id), '查看原 Wiki'));
    container.append(details);
  }
  const actions = document.createElement('div');
  actions.className = 'scene-intro-actions';
  const status = document.createElement('span');
  status.className = 'scene-intro-status';
  status.setAttribute('role', 'status');
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'scene-intro-translate';
  button.textContent = '译成中文';
  button.setAttribute('aria-pressed', 'false');
  actions.append(status, button);
  container.prepend(actions);

  let translated;
  let showingChinese = false;
  button.addEventListener('click', async () => {
    if (showingChinese) {
      renderWiki(page.body, article);
      article.lang = 'en';
      if (previewLabel) previewLabel.textContent = preview;
      showingChinese = false;
      button.setAttribute('aria-pressed', 'false');
      button.textContent = '译成中文';
      status.textContent = '';
      return;
    }

    if (details) details.open = true;
    button.disabled = true;
    button.textContent = '翻译中…';
    status.textContent = '';
    try {
      translated ??= await translateWiki(page, source, signal, (_preview, done, total) => {
        status.textContent = '翻译中 ' + done + ' / ' + total;
      });
      signal.throwIfAborted();
      renderWiki(translated, article, true);
      article.lang = 'zh-CN';
      if (previewLabel) {
        previewLabel.textContent = (article.querySelector('p') ?? article.querySelector('li'))?.textContent.trim() || translated;
      }
      showingChinese = true;
      button.setAttribute('aria-pressed', 'true');
      status.textContent = '';
    } catch {
      if (signal.aborted) return;
      status.textContent = navigator.onLine === false ? '此译文尚未保存到本机。' : '暂时无法获取译文。';
    } finally {
      if (!signal.aborted) {
        button.disabled = false;
        button.textContent = showingChinese ? '查看原文' : status.textContent ? '重试翻译' : '译成中文';
      }
    }
  });
  container.hidden = false;
}

function inlineWiki(text, parent) {
  const tokens = /\[\[([^\]|]+)(?:\|([^\]]+))?\]\]|\[\/?(?:b|i|u|s|sup|sub|quote|spoiler|section|code)(?:=[^\]]*)?\]/gi;
  let offset = 0;
  for (const match of text.matchAll(tokens)) {
    parent.append(text.slice(offset, match.index));
    if (match[1]) {
      const title = match[1].trim().replace(/\s+/g, '_').toLowerCase();
      const link = document.createElement('a');
      link.href = wikiURL(title).href;
      link.target = '_blank';
      link.rel = 'noreferrer';
      link.textContent = (match[2] ?? match[1]).replaceAll('_', ' ');
      parent.append(link);
    }
    offset = match.index + match[0].length;
  }
  parent.append(text.slice(offset));
}

export function renderWiki(body, container, translated = false) {
  const content = document.createDocumentFragment();
  let list;
  let paragraph;
  for (const line of body.split(/\r?\n/)) {
    if (!line.trim()) {
      list = paragraph = null;
      continue;
    }
    const heading = !translated && line.match(/^h[1-6]\.\s+(.*)/i);
    const item = line.match(/^\s*\*+\s+(.*)/);
    if (!item) list = null;
    if (heading || item) paragraph = null;

    let element;
    if (heading) {
      element = document.createElement('h3');
      content.append(element);
    } else if (item) {
      if (!list) {
        list = document.createElement('ul');
        content.append(list);
      }
      element = document.createElement('li');
      list.append(element);
    } else {
      if (!paragraph) {
        paragraph = document.createElement('p');
        content.append(paragraph);
      } else paragraph.append('\n');
      element = paragraph;
    }
    const text = (heading || item)?.[1] ?? line;
    if (translated) element.append(text);
    else inlineWiki(text, element);
  }
  container.replaceChildren(content);
}

export function wikiTranslationSource(article) {
  return [...article.children].map(element => element.tagName === 'UL'
    ? [...element.children].map(item => '* ' + item.textContent).join('\n')
    : element.textContent).join('\n\n').trim();
}

const translationChunks = new Map();
const translationQueue = [];
let activeTranslations = 0;

function runTranslationRequests() {
  while (activeTranslations < 3 && translationQueue.length) {
    const job = translationQueue.shift();
    if (job.signal.aborted) continue;
    activeTranslations++;
    job.run().then(job.resolve, job.reject).finally(() => {
      activeTranslations--;
      runTranslationRequests();
    });
  }
}

function requestTranslation(run, signal) {
  signal.throwIfAborted();
  return new Promise((resolve, reject) => {
    const abort = () => reject(signal.reason);
    signal.addEventListener('abort', abort, { once:true });
    translationQueue.push({
      signal, resolve, reject,
      run: () => {
        signal.removeEventListener('abort', abort);
        return run();
      }
    });
    runTranslationRequests();
  });
}

async function googleTranslation(content, language, signal) {
  const url = new URL('https://translate.googleapis.com/translate_a/single');
  url.search = new URLSearchParams({ client:'gtx', sl:language, tl:'zh-CN', dt:'t', q:content });
  const payload = await readJSON(url, signal, { timeout:4500 });
  const sentences = payload?.[0];
  if (Array.isArray(sentences)) {
    return sentences.map(sentence => typeof sentence?.[0] === 'string' ? sentence[0] : '').join('');
  }
}

async function myMemoryTranslation(content, language, signal) {
  const url = new URL('https://api.mymemory.translated.net/get');
  url.search = new URLSearchParams({
    q:content, langpair:(language === 'auto' ? 'Autodetect' : language) + '|zh-CN'
  });
  const payload = await readJSON(url, signal, { timeout:6500 });
  if (Number(payload?.responseStatus) === 200 && !payload.quotaFinished) {
    return payload.responseData?.translatedText;
  }
}

async function mozhiTranslation(engine, content, language, signal) {
  const url = new URL('https://mozhi.adminforge.de/api/translate');
  url.search = new URLSearchParams({ engine, from:language, to:'zh', text:content });
  const payload = await readJSON(url, signal, { timeout:6500 });
  return payload?.['translated-text'];
}

const translationProviders = [
  googleTranslation,
  myMemoryTranslation,
  mozhiTranslation.bind(null, 'yandex'),
  mozhiTranslation.bind(null, 'duckduckgo')
];

async function fetchTranslation(content, language, signal) {
  signal.throwIfAborted();
  const race = new AbortController();
  const abort = () => race.abort(signal.reason);
  signal.addEventListener('abort', abort, { once:true });
  let unchanged = false;
  try {
    const result = await Promise.any(translationProviders.map(async translate => {
      const value = await translate(content, language, race.signal);
      const text = typeof value === 'string' ? value.trim() : '';
      if (!text) throw Error('Empty translation');
      if (text === content && /\p{Script=Latin}/u.test(content) && !/\p{Script=Han}/u.test(content)) {
        unchanged = true;
        throw Error('Unchanged translation');
      }
      return text;
    }));
    signal.throwIfAborted();
    return result;
  } catch {
    signal.throwIfAborted();
    // A single tag or proper name may have no localized spelling.
    if (unchanged && !/\s/u.test(content)) return content;
    throw Error('No translation service returned a usable result');
  } finally {
    signal.removeEventListener('abort', abort);
    race.abort();
  }
}

function splitTranslation(source) {
  const characters = Array.from(source);
  const parts = [];
  // MyMemory accepts up to 500 UTF-8 bytes, including punctuation and line breaks.
  const byteLimit = 500;
  let start = 0;
  while (start < characters.length) {
    let end = start;
    let bytes = 0;
    for (; end < characters.length; end++) {
      const cp = characters[end].codePointAt(0);
      bytes += cp <= 0x7f ? 1 : cp <= 0x7ff ? 2 : cp <= 0xffff ? 3 : 4;
      if (bytes > byteLimit) break;
    }
    if (end < characters.length) {
      const boundaryStart = start + Math.floor((end - start) * .6);
      const window = characters.slice(boundaryStart, end);
      let boundary = -1;
      let whitespace = -1;
      window.forEach((char, index) => {
        if (/[\n。！？.!?]/u.test(char)) boundary = index;
        if (/\s/u.test(char)) whitespace = index;
      });
      const cut = boundary >= 0 ? boundary : whitespace;
      if (cut >= 0) end = boundaryStart + cut + 1;
    }
    parts.push(characters.slice(start, end).join(''));
    start = end;
  }
  return parts;
}

export function translateWiki(page, source, signal, onProgress) {
  return translateText(source, signal, { language:'en', namespace:page.id + ':' + page.updated_at, onProgress });
}

export async function translateText(source, signal, { language = 'auto', namespace = 'post', onProgress } = {}) {
  signal.throwIfAborted();
  if (!source.trim()) return source;
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(source));
  const hash = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
  const key = namespace + ':' + hash;
  if (translations.has(key)) return translations.get(key);
  const cached = await readTagCache('wiki-translations', key);
  signal.throwIfAborted();
  if (cached) return cache(translations, key, cached.value);
  if (navigator.onLine === false) throw Error('此译文尚未保存到本机');

  const parts = splitTranslation(source);
  const result = [...parts];
  let done = 0;
  const jobs = parts.map(async (part, index) => {
    const chunkKey = language + ':' + part;
    let translated = translationChunks.get(chunkKey);
    if (translated === undefined) {
      const content = part.trim();
      if (content) {
        const text = await requestTranslation(() => fetchTranslation(content, language, signal), signal);
        translated = part.slice(0, part.length - part.trimStart().length) +
          text.trim() + part.slice(part.trimEnd().length);
      } else translated = part;
      cache(translationChunks, chunkKey, translated);
    }
    signal.throwIfAborted();
    result[index] = translated;
    done++;
    if (onProgress && parts.length > 1) onProgress(result.join(''), done, parts.length);
  });
  const settled = await Promise.allSettled(jobs);
  signal.throwIfAborted();
  const failure = settled.find(item => item.status === 'rejected');
  if (failure) throw failure.reason;
  const text = cache(translations, key, result.join(''));
  // Display the translation as soon as it arrives, while the local cache writes.
  void writeTagCache('wiki-translations', key, text, 96).catch(() => {});
  return text;
}
