import { animate, motionValue } from 'motion';
import EmblaCarousel from 'embla-carousel';
import { accountCacheKey, fetchSeriesPost, mediaHost, SourceAccountError, readTagCache, sourceRequestAccount,
  sourceId, sourceURL, throttleSource, writeTagCache } from './model.js';
import { tagCategories } from './search.js';
import { refreshThemes } from './live-tag-themes.js';
import { groupGeneralTags } from './post-tag-themes.js';
import { readJSON, renderWiki, translateText } from './tag-wiki.js';
import { renderComment } from './comment-dtext.js';

const pageSize = 30;
const pageNames = { tags:'标签', description:'介绍', comments:'评论' };
const dateFormat = new Intl.DateTimeFormat('zh-CN', { dateStyle:'medium' });

async function fetchComments(postId, page, signal, force) {
  const account = sourceRequestAccount();
  const key = accountCacheKey(postId + ':' + page, account);
  const current = await readTagCache('post-comments', key);
  signal.throwIfAborted();
  if (current && (navigator.onLine === false || (!force && current.value.schema === 2 && Date.now() - current.saved < 10 * 60000))) return current.value;
  try {
    const url = sourceURL('/comments.json');
    url.search = new URLSearchParams({ 'search[post_id]':postId, limit:pageSize, page, _client:'e6viewer/1.0' });
    await throttleSource(signal);
    const body = await readJSON(url, signal, { account });
    const entries = Array.isArray(body) ? body : body?.comments;
    if (!Array.isArray(entries)) throw Error('无法读取评论数据');
    const comments = entries
      .filter(entry => entry?.post_id === postId && Number.isSafeInteger(entry.id) && !entry.is_hidden && typeof entry.body === 'string' && entry.body.trim())
      .map(entry => ({ id:entry.id, author:entry.creator_name || '', authorId:entry.creator_id,
        body:entry.body, date:entry.created_at }));
    const result = { comments, more:entries.length >= pageSize, schema:2 };
    if (result.comments.length) await writeTagCache('post-comments', key, result, 64);
    return result;
  } catch (error) {
    signal.throwIfAborted();
    if (error instanceof SourceAccountError) throw error;
    if (current) return current.value;
    throw error;
  }
}

async function fetchCommentAvatar(authorId, signal) {
  const account = sourceRequestAccount();
  const key = accountCacheKey(authorId, account);
  const group = 'comment-avatars';
  const saved = await readTagCache(group, key);
  signal.throwIfAborted();
  if (saved && (navigator.onLine === false || Date.now() - saved.saved < 86400000)) return saved.value;
  if (navigator.onLine === false) return '';
  try {
    const url = sourceURL('/users/' + authorId + '.json');
    url.searchParams.set('_client', 'e6viewer/1.0');
    await throttleSource(signal);
    const body = await readJSON(url, signal, { account });
    const user = body?.user ?? body;
    if (user?.id !== authorId) return '';

    let avatar = '';
    if (Number.isSafeInteger(user.avatar_id) && user.avatar_id > 0) {
      if (user.has_cropped_avatar && sourceId === 'e621') {
        avatar = 'https://static1.e621.net/data/avatars/' + authorId + '.jpg';
      } else {
        const post = await fetchSeriesPost(user.avatar_id, signal);
        avatar = post?.preview || '';
      }
    }
    if (avatar && !mediaHost(new URL(avatar))) avatar = '';
    signal.throwIfAborted();
    void writeTagCache(group, key, avatar, 256);
    return avatar;
  } catch (error) {
    signal.throwIfAborted();
    if (saved) return saved.value;
    throw error;
  }
}

function addCommentImage(target, url) {
  if (!url) return;
  const image = document.createElement('img');
  image.alt = '';
  image.className = 'comment-image';
  image.decoding = 'async';
  image.referrerPolicy = 'no-referrer';
  image.draggable = false;
  image.addEventListener('load', () => target.classList.add('has-image'), { once:true });
  image.addEventListener('error', () => image.remove(), { once:true });
  image.src = url;
  target.prepend(image);
}

function readableText(body, render = renderWiki) {
  const fragment = document.createElement('div');
  render(body, fragment);
  return [...fragment.children].map(node => node.textContent).join('\n');
}

async function translateLabels(labels, signal) {
  const translated = await translateText(labels.join('\n'), signal);
  const lines = translated.split(/\r?\n/).map(line => line.trim()).filter(Boolean);
  if (labels.length === 1) return [translated.trim()];
  if (lines.length === labels.length) return lines;
  const middle = Math.ceil(labels.length / 2);
  return [...await translateLabels(labels.slice(0, middle), signal), ...await translateLabels(labels.slice(middle), signal)];
}

async function translateItems(items, translate, signal) {
  let index = 0;
  let failure;
  await Promise.all(Array.from({ length:Math.min(3, items.length) }, async () => {
    while (index < items.length && !signal.aborted) {
      const item = items[index++];
      try { await translate(item); }
      catch (error) { failure ??= error; }
    }
  }));
  signal.throwIfAborted();
  if (failure) throw failure;
}

function groupTags(post) {
  const seen = new Set();
  return tagCategories.flatMap(([label, type]) => {
    const tags = (post.tags?.[type] ?? []).filter(tag => {
      if (seen.has(tag)) return false;
      seen.add(tag);
      return true;
    });
    return tags.length ? [{ label, type, tags }] : [];
  });
}

// The slope stays continuous at the boundary and resistance increases with distance.
function rubberBand(distance, room) {
  return distance * room / (room + Math.abs(distance));
}

function rubberBandOrigin(offset, room) {
  const distance = Math.min(room * .98, Math.abs(offset));
  return Math.sign(offset) * distance * room / (room - distance);
}

export function createDrawerDrag(height, limit, elastic = true) {
  const room = Math.max(18, Math.min(86, limit * .22));
  const lower = Math.min(54, Math.max(0, height));
  const start = height > limit ? limit + rubberBandOrigin(height - limit, room) : height;

  return {
    height,
    position(travel) {
      if (!elastic) return Math.max(0, Math.min(limit, height + travel));
      if (travel === 0) return height;
      const next = start + travel;
      if (next > limit) return limit + rubberBand(next - limit, room);
      if (next < lower) return lower ? lower - rubberBand(lower - next, lower) : 0;
      return next;
    }
  };
}

export function setupPostDetails(root, post, metadata, { escape, tagButton, icon, reducedMotion, recommendLess, drawer, relatedSearches = [], loadSeries, resumeSeries, loadTagThemes, canShowCommentPost }) {
  const groups = groupTags(post);
  const general = groups.find(group => group.type === 'general');
  const canGroup = sourceId === 'e621' && Boolean(general && loadTagThemes);
  const canSearch = groups.reduce((count, group) => count + group.tags.length, 0) >= 40;
  const expanded = new Set();
  let themeIndex;
  let baseline;
  let liveRequest;
  let themed = false;
  let tagQuery = '';
  let tagModeRequest;
  const controller = new AbortController();
  const { signal } = controller;
  const state = {
    tags: { translated:false, cache:new Map() },
    description: { translated:false, cache:new Map() },
    comments: { translated:false, cache:new Map() }
  };
  const pages = ['tags', 'description'];
  const comments = new Map();
  const hasNoComments = post.commentCountKnown && post.comments === 0;
  let commentPage = 0;
  let commentMore = false;
  let loadingComments = false;
  let commentError = false;
  let active = 0;
  let pageSettled = true;
  let scrollAnimation;
  const bottomOffset = motionValue(0);
  const bottomRoom = 48;
  let bottomAnimation;
  let bottomContent;
  bottomOffset.on('change', offset => {
    if (bottomContent) bottomContent.style.transform = offset ? 'translateY(' + -offset + 'px)' : '';
  });
  let gesture;
  let mounted = false;

  root.innerHTML = '<div class="post-info-sheet"><button type="button" class="post-info-handle" data-view="info" aria-label="收起帖子信息"><span></span></button>' +
    '<header class="post-info-header"><div class="post-info-tabs" role="tablist" aria-label="帖子信息"></div>' +
    '<button type="button" class="post-info-translate" data-info="translate"></button></header>' +
    '<div class="post-info-pages"><div class="post-info-track">' +
    pages.map(key => pageMarkup(key)).join('') + '</div></div></div>';
  const navigation = root.querySelector('.post-info-tabs');
  const translate = root.querySelector('.post-info-translate');
  const scroller = root.querySelector('.post-info-pages');
  const track = root.querySelector('.post-info-track');
  const commentMedia = new Map();
  const commentImages = new IntersectionObserver(entries => {
    for (const { target, isIntersecting } of entries) {
      if (!isIntersecting) continue;
      commentImages.unobserve(target);
      const thumb = Boolean(target.dataset.commentThumb);
      const id = Number(target.dataset.commentThumb ?? target.dataset.commentAvatar);
      if (!Number.isSafeInteger(id) || id <= 0) continue;
      const key = (thumb ? 'post:' : 'user:') + id;
      if (!commentMedia.has(key)) {
        const work = thumb
          ? fetchSeriesPost(id, signal).then(post => post && canShowCommentPost(post) ? post.preview : '')
          : fetchCommentAvatar(id, signal);
        commentMedia.set(key, work);
        void work.catch(() => commentMedia.delete(key));
      }
      void commentMedia.get(key).then(url => {
        if (!signal.aborted && target.isConnected) addCommentImage(target, url);
      }).catch(() => {});
    }
  }, { root:scroller });

  let pager;
  function startPager() {
    pager = EmblaCarousel(scroller, {
      align:'start', containScroll:false, loop:false, watchFocus:false,
      watchDrag:(_api, event) => !root.inert && !event.target.closest('.post-tag-search')
    });
    pager.on('select', api => {
      pageSettled = reducedMotion.matches;
      active = api.selectedScrollSnap();
      bottomAnimation?.stop();
      bottomOffset.jump(0);
      bottomContent = null;
      updateTabs();
      updatePageFocus();
    });
    const finishPage = () => {
      pageSettled = true;
      updatePageFocus();
    };
    pager.on('settle', finishPage);
    pager.on('reInit', finishPage);
  }

  function pageMarkup(key) {
    return '<section class="post-info-page" role="tabpanel" tabindex="0" id="post-info-' + key +
      '" aria-labelledby="post-info-tab-' + key + '"><div class="post-info-content"><p class="sub post-info-status" role="status"></p><div class="post-info-copy"></div></div></section>';
  }

  function copy(key) { return root.querySelector('#post-info-' + key + ' .post-info-copy'); }
  function status(key) { return root.querySelector('#post-info-' + key + ' .post-info-status'); }
  function showTabs() {
    pages.forEach((key, i) => {
      if (navigation.querySelector('[data-page="' + key + '"]')) return;
      navigation.insertAdjacentHTML('beforeend', '<button type="button" role="tab" id="post-info-tab-' + key +
        '" aria-controls="post-info-' + key + '" data-page="' + key + '" tabindex="' + (i === active ? 0 : -1) + '">' + pageNames[key] + '</button>');
    });
    updateTabs();
  }

  function updateTabs() {
    for (const [index, tab] of [...navigation.children].entries()) {
      tab.setAttribute('aria-selected', String(index === active));
      tab.tabIndex = index === active ? 0 : -1;
    }
    const key = pages[active];
    const entry = state[key];
    translate.disabled = !!entry.busy || (key === 'tags' ? !groups.length :
      key === 'comments' ? !comments.size : !post.description?.trim());
    translate.setAttribute('aria-pressed', String(entry.translated));
    translate.innerHTML = icon('translate') + '<span>' + (entry.busy ? '翻译中' : entry.translated ? '原文' : '译成中文') + '</span>';
  }

  function updatePageFocus() {
    if (gesture || !pageSettled) return;
    for (const [index, page] of [...track.children].entries()) {
      page.inert = index !== active;
      page.setAttribute('aria-hidden', String(index !== active));
    }
  }

  function go(index, { focus = false } = {}) {
    if (!track.children[index]) return;
    scrollAnimation?.stop();
    pager?.scrollTo(index, reducedMotion.matches);
    if (focus) navigation.children[index].focus({ preventScroll:true });
  }

  function drawTags() {
    copy('tags').innerHTML = '<div class="post-related">' +
      (relatedSearches.length ? '<section><h3>继续找相似帖子</h3><div class="tags">' +
        relatedSearches.map(({ label, query }) => '<button type="button" class="pill" data-view="related-search" data-query="' +
          escape(query) + '">' + escape(label) + '</button>').join('') + '</div></section>' : '') +
      (loadSeries ? '<section class="post-series" hidden></section>' : '') + '</div>' +
      (canGroup ? '<div class="post-tag-mode" role="group" aria-label="标签显示方式">' +
        '<button type="button" data-info="all-tags" aria-pressed="true">全部标签</button>' +
        '<button type="button" data-info="theme-tags" aria-pressed="false">按主题分组</button></div>' : '') +
      (canSearch ? '<input type="search" class="post-tag-search" aria-label="搜索本帖标签" placeholder="搜索本帖标签" autocomplete="off">' : '') +
      '<p class="sub post-tag-mode-status" role="status" hidden></p><div class="post-tag-results"></div>';
    copy('tags').querySelector('.post-tag-search')?.addEventListener('input', event => {
      tagQuery = normalizeTagQuery(event.target.value);
      renderTagGroups();
    });
    renderTagGroups();
  }

  function normalizeTagQuery(value) {
    return value.toLowerCase().replaceAll('_', ' ').trim();
  }

  function renderTagGroups() {
    const entry = state.tags;
    const labelFor = tag => (entry.translated && entry.cache.get(tag)) || tag.replaceAll('_', ' ');
    const buttons = tags => tags.map(tag => tagButton(tag, escape(labelFor(tag)))).join('');
    const display = themed ? groups.flatMap(group => group === general ? groupGeneralTags(group.tags, themeIndex) : [group]) : groups;
    const markup = display.map(({ id, label, type, tags }) => {
      const filtered = tagQuery ? tags.filter(tag =>
        normalizeTagQuery(tag).includes(tagQuery) || normalizeTagQuery(labelFor(tag)).includes(tagQuery)) : tags;
      if (!filtered.length) return '';
      const overflow = id && !tagQuery ? filtered.slice(8) : [];
      const first = overflow.length ? filtered.slice(0, 8) : filtered;
      return '<section class="post-tag-group"><h3 class="suggestion-category" data-tone="' + type + '">' + label +
        (themed ? ' <span class="post-tag-count">' + filtered.length + '</span>' : '') + '</h3>' +
        '<div class="tags">' + buttons(first) + '</div>' +
        (overflow.length ? '<details class="post-tag-overflow" data-theme="' + id + '"' + (expanded.has(id) ? ' open' : '') +
          '><summary><span class="post-tag-more">展开其余 ' + overflow.length + ' 个</span><span class="post-tag-less">收起</span></summary>' +
          '<div class="tags">' + buttons(overflow) + '</div></details>' : '') + '</section>';
    }).join('');
    const results = copy('tags').querySelector('.post-tag-results');
    results.innerHTML = markup || '<p class="sub">' + (tagQuery ? '没有匹配的标签' : '没有标签') + '</p>';
    for (const detail of results.querySelectorAll('details')) detail.addEventListener('toggle', () => {
      if (!detail.isConnected) return;
      if (detail.open) expanded.add(detail.dataset.theme);
      else expanded.delete(detail.dataset.theme);
    });
  }

  async function setTagMode(on) {
    const page = copy('tags');
    const all = page.querySelector('[data-info="all-tags"]');
    const theme = page.querySelector('[data-info="theme-tags"]');
    const message = page.querySelector('.post-tag-mode-status');
    message.hidden = true;
    if (on && !themeIndex) {
      const selection = Symbol();
      tagModeRequest = selection;
      theme.disabled = true;
      message.hidden = false;
      message.textContent = '正在读取主题分组…';
      try {
        baseline = await loadTagThemes();
        themeIndex = Object.create(null);
        for (const tag of general.tags) if (Object.hasOwn(baseline.index, tag)) themeIndex[tag] = baseline.index[tag];
      } catch {
        if (!signal.aborted && tagModeRequest === selection) {
          message.hidden = false;
          message.textContent = '暂时无法读取主题分组，请重试。';
        }
        return;
      } finally {
        if (!signal.aborted) theme.disabled = false;
      }
      if (signal.aborted || tagModeRequest !== selection) return;
      message.hidden = true;
    } else tagModeRequest = null;
    if (themed === on) return;
    liveRequest?.abort();
    themed = on;
    all.setAttribute('aria-pressed', String(!on));
    theme.setAttribute('aria-pressed', String(on));
    renderTagGroups();
    if (on) {
      liveRequest = new AbortController();
      const liveSignal = liveRequest.signal;
      const status = text => {
        if (liveSignal.aborted) return;
        message.hidden = !text;
        message.textContent = text;
      };
      try {
        await refreshThemes(general.tags, baseline.index, baseline.revisions, liveSignal, (tag, themes) => {
          if (liveSignal.aborted || JSON.stringify(themeIndex[tag] || []) === JSON.stringify(themes)) return;
          themeIndex[tag] = themes;
          renderTagGroups();
        }, status);
        status('');
      } catch {
        status('暂时无法刷新，已显示本机分组。');
      }
    }
  }

  async function drawSeries() {
    const section = root.querySelector('.post-series');
    if (!section) return;
    if (post.poolIds?.length) {
      section.hidden = false;
      section.innerHTML = '<p class="sub" role="status">正在读取系列…</p>';
    }
    try {
      const { pools, incomplete } = await loadSeries(signal);
      signal.throwIfAborted();
      section.hidden = !pools.length && !incomplete;
      section.innerHTML = (pools.length ? '<h3>系列与合集</h3><div class="tags">' + pools.map(pool => {
        const progress = resumeSeries(pool.id);
        const resume = progress && progress !== post.id && pool.ids.includes(progress);
        return '<button type="button" class="pill post-series-entry" data-view="series" data-pool-id="' + pool.id +
          '"><span>' + escape(pool.title || '合集 #' + pool.id) + '</span><small>' +
          (resume ? '续看第 ' + (pool.ids.indexOf(progress) + 1) + ' / ' + pool.ids.length + ' 张' :
            '第 ' + (pool.ids.indexOf(post.id) + 1) + ' / ' + pool.ids.length + ' 张') + '</small></button>';
      }).join('') + '</div>' : '') +
        (incomplete ? '<button type="button" class="pill" data-info="load-series">重试读取系列</button>' : '');
    } catch {
      if (signal.aborted) return;
      section.hidden = false;
      section.innerHTML = '<button type="button" class="pill" data-info="load-series">重试读取系列</button>';
    }
  }

  function drawDescription() {
    const description = copy('description');
    description.innerHTML = '<p class="post-info-meta">' + escape(metadata) + '</p>' +
      '<div class="post-info-prose"></div>' +
      (post.original ? '<p><a href="' + escape(post.original) + '" target="_blank" rel="noreferrer">打开原文件</a></p>' : '') +
      '<p class="sub v-reasons"' + (post.reasons?.length ? '' : ' hidden') + '>' +
      (post.reasons?.length ? '推荐理由 · ' + escape(post.reasons.join('、')) : '') + '</p>' +
      '<p><button type="button" class="pill" data-view="recommend-less" aria-pressed="' + Boolean(recommendLess) + '">' +
      (recommendLess ? '撤销减少类似推荐' : '减少类似推荐') + '</button></p>' +
      '<div class="post-comment-notice"></div>';
    if (post.description?.trim()) renderWiki(post.description, description.querySelector('.post-info-prose'));
    else description.querySelector('.post-info-prose').innerHTML = '<p class="sub">没有介绍</p>';
  }

  function drawComments() {
    commentImages.disconnect();
    const container = copy('comments');
    container.innerHTML = [...comments.values()].map(comment => {
      const time = Date.parse(comment.date);
      const initial = Array.from(comment.author.trim())[0]?.toLocaleUpperCase() || '·';
      const authorId = Number.isSafeInteger(comment.authorId) ? comment.authorId : '';
      return '<article class="post-comment"><span class="comment-avatar" aria-hidden="true" data-comment-avatar="' + authorId +
        '"><span>' + escape(initial) + '</span></span><header><strong>' + escape(comment.author || '用户') + '</strong>' +
        (Number.isFinite(time) ? '<time>' + escape(dateFormat.format(time)) + '</time>' : '') + '</header>' +
        '<div class="post-info-prose" data-comment="' + comment.id + '"></div></article>';
    }).join('') + (commentMore ? '<button type="button" class="pill" data-info="load-comments">加载更多</button>' : '');
    applyTranslation('comments');
    for (const avatar of container.querySelectorAll('[data-comment-avatar]:not([data-comment-avatar=""])')) {
      commentImages.observe(avatar);
    }
  }

  function applyTranslation(key, changed) {
    const entry = state[key];
    if (key === 'tags') {
      if (tagQuery) { renderTagGroups(); return; }
      for (const button of copy(key).querySelectorAll('[data-tag]')) {
        const tag = button.dataset.tag;
        if (changed && !changed.has(tag)) continue;
        button.textContent = (entry.translated && entry.cache.get(tag)) || tag.replaceAll('_', ' ');
      }
    } else if (key === 'description') {
      const body = entry.translated && (entry.cache.get('body') ?? entry.preview);
      renderWiki(body || post.description, copy(key).querySelector('.post-info-prose'), Boolean(body));
    } else for (const comment of comments.values()) {
      if (changed && !changed.has(comment.id)) continue;
      const translated = entry.translated && entry.cache.get(comment.id);
      const body = root.querySelector('[data-comment="' + comment.id + '"]');
      for (const thumbnail of body.querySelectorAll('[data-comment-thumb]')) commentImages.unobserve(thumbnail);
      if (translated) renderWiki(translated, body, true);
      else {
        renderComment(comment.body, body);
        for (const thumbnail of body.querySelectorAll('[data-comment-thumb]')) commentImages.observe(thumbnail);
      }
    }
  }

  async function translatePage(key, enable = true) {
    const entry = state[key];
    if (entry.busy) return;
    const message = status(key);
    message.textContent = '';
    if (!enable) {
      entry.translated = false;
      applyTranslation(key);
      updateTabs();
      return;
    }
    entry.busy = true;
    entry.translated = true;
    const firstCommentPage = commentPage;
    let completed = false;
    updateTabs();
    if (entry.cache.size || entry.preview) applyTranslation(key);
    try {
      if (key === 'tags') {
        const tags = groups.flatMap(group => group.tags).filter(tag => !entry.cache.has(tag));
        const batches = [];
        for (let i = 0; i < tags.length; i += 8) batches.push(tags.slice(i, i + 8));
        await translateItems(batches, async batch => {
          const labels = await translateLabels(batch.map(tag => tag.replaceAll('_', ' ')), signal);
          signal.throwIfAborted();
          batch.forEach((tag, i) => entry.cache.set(tag, labels[i]));
          applyTranslation(key, new Set(batch));
        }, signal);
      } else if (key === 'description') {
        if (!entry.cache.has('body')) {
          const translated = await translateText(readableText(post.description), signal, {
            onProgress(preview, done, total) {
              entry.preview = preview;
              message.textContent = '翻译中 ' + done + ' / ' + total;
              applyTranslation(key);
            }
          });
          entry.cache.set('body', translated);
          entry.preview = null;
        }
        applyTranslation(key);
      } else {
        const pending = [...comments.values()].filter(comment => !entry.cache.has(comment.id));
        await translateItems(pending, async comment => {
          const text = await translateText(readableText(comment.body, renderComment), signal);
          signal.throwIfAborted();
          entry.cache.set(comment.id, text);
          applyTranslation(key, new Set([comment.id]));
        }, signal);
      }
      signal.throwIfAborted();
      message.textContent = '';
      completed = true;
    } catch {
      if (signal.aborted) return;
      entry.translated = Boolean(entry.cache.size || entry.preview);
      message.textContent = navigator.onLine === false ? '离线时无法获取剩余译文。' : (entry.translated ? '部分内容未能翻译。' : '暂时无法获取译文。');
      const retry = document.createElement('button');
      retry.type = 'button';
      retry.dataset.info = 'retry-translation';
      retry.textContent = '重试';
      message.append(' ', retry);
    } finally {
      entry.busy = false;
      if (!signal.aborted) {
        updateTabs();
        if (completed && key === 'comments' && firstCommentPage !== commentPage) void translatePage(key);
      }
    }
  }

  async function loadComments() {
    if (loadingComments || hasNoComments || (commentPage && !commentMore)) return;
    const key = 'comments';
    const next = commentPage + 1;
    loadingComments = true;
    const notice = copy('description').querySelector('.post-comment-notice');
    notice.replaceChildren();
    const more = root.querySelector('[data-info="load-comments"]');
    if (more) { more.disabled = true; more.textContent = '加载中…'; }
    try {
      const result = await fetchComments(post.id, next, signal, commentError);
      if (signal.aborted) return;
      commentPage = next;
      commentMore = result.more;
      commentError = false;
      result.comments.forEach(comment => comments.set(comment.id, comment));
      if (!comments.size && !commentMore) return;
      if (!pages.includes(key)) {
        pages.push(key);
        track.insertAdjacentHTML('beforeend', pageMarkup(key));
        showTabs();
        updatePageFocus();
      }
      status(key).textContent = '';
      drawComments();
      if (state[key].translated) translatePage(key);
      updateTabs();
    } catch (error) {
      if (signal.aborted) return;
      commentError = true;
      if (more) { more.disabled = false; more.textContent = '重试加载评论'; }
      else if (post.comments > 0) notice.innerHTML = '<button type="button" class="pill" data-info="load-comments">重试加载评论</button>';
      if (error instanceof SourceAccountError) {
        const message = document.createElement('p');
        message.className = 'sub';
        message.textContent = error.message;
        if (more) status(key).replaceChildren(message);
        else notice.prepend(message);
      }
    } finally { loadingComments = false; }
  }

  let suppressClick = false;
  root.addEventListener('pointerdown', event => {
    if (!event.isPrimary || gesture || event.button !== 0 || event.target.closest('.post-tag-search')) return;
    suppressClick = false;
    scrollAnimation?.stop();
    gesture = {
      id:event.pointerId, x:event.clientX, y:event.clientY, lastX:event.clientX, lastY:event.clientY,
      lastAt:event.timeStamp, vy:0, fromContent:scroller.contains(event.target), pull:0
    };
  });

  root.addEventListener('pointermove', event => {
    const drag = gesture;
    if (event.pointerId !== drag?.id) return;
    const dx = event.clientX - drag.x;
    const dy = event.clientY - drag.y;
    if (!drag.axis) {
      const x = Math.abs(dx), y = Math.abs(dy);
      if (Math.max(x, y) < 8) return;
      if (x > y * 1.25) drag.axis = 'x';
      else if (y > x * 1.2 || Math.max(x, y) >= 18) drag.axis = 'y';
      else return;
      suppressClick = true;
      if (drag.axis === 'x') return;
      root.setPointerCapture(event.pointerId);
      root.classList.add('is-dragging');
      // All vertical motion belongs to the destination page, even while it slides in.
      if (drag.axis === 'y' && drag.fromContent) {
        drag.page = track.children[active];
        bottomAnimation?.stop();
        bottomContent = drag.page.firstElementChild;
        drag.bottomPull = rubberBandOrigin(bottomOffset.get(), bottomRoom);
      }
    }
    if (drag.axis === 'x') return;
    event.preventDefault();
    const moveY = event.clientY - drag.lastY;
    const elapsed = Math.max(8, event.timeStamp - drag.lastAt);
    if (drag.axis === 'y' && moveY) drag.vy = moveY / elapsed;
    drag.lastX = event.clientX;
    drag.lastY = event.clientY;
    drag.lastAt = event.timeStamp;
    if (!drag.fromContent) {
      drag.sheet ??= drawer.start();
      drag.pull += moveY;
      drag.sheet.move(-drag.pull);
      return;
    }
    let remainder = moveY;
    if (drag.pull > 0) {
      const next = drag.pull + remainder;
      remainder = Math.min(0, next);
      drag.pull = Math.max(0, next);
      drag.sheet.move(-drag.pull);
      if (drag.pull) return;
    }
    if (drag.bottomPull > 0) {
      const next = drag.bottomPull - remainder;
      remainder = Math.max(0, -next);
      drag.bottomPull = Math.max(0, next);
      bottomOffset.set(rubberBand(drag.bottomPull, bottomRoom));
      if (drag.bottomPull) return;
    }
    const previous = Math.max(0, drag.page.scrollTop);
    if (remainder > previous) {
      drag.page.scrollTop = 0;
      drag.sheet ??= drawer.start();
      drag.pull = remainder - previous;
      drag.sheet.move(-drag.pull);
    } else if (remainder < 0) {
      const remainingScroll = Math.max(0, drag.page.scrollHeight - drag.page.clientHeight - previous);
      drag.page.scrollTop = previous + Math.min(-remainder, remainingScroll);
      if (!reducedMotion.matches && -remainder > remainingScroll) {
        drag.bottomPull = -remainder - remainingScroll;
        bottomOffset.set(rubberBand(drag.bottomPull, bottomRoom));
      }
    } else drag.page.scrollTop = previous - remainder;
  });

  function finishDrag(event) {
    const drag = gesture;
    if (event.pointerId !== drag?.id) return;
    gesture = null;
    root.classList.remove('is-dragging');
    updatePageFocus();
    if (!drag.axis) return;
    const apply = event.type === 'pointerup';
    const releaseVelocity = event.timeStamp - drag.lastAt < 100;
    if (drag.bottomPull > 0) {
      bottomAnimation = animate(bottomOffset, 0, {
        type:'spring', stiffness:290, damping:27, restDelta:.25,
        velocity:apply && releaseVelocity ? Math.max(-650, Math.min(650, bottomOffset.getVelocity())) : 0
      });
      if (drag.sheet) drawer.finish(false, false);
    } else if (drag.sheet) {
      const velocity = releaseVelocity ? drag.vy : 0;
      drawer.finish(apply && (drag.pull >= Math.min(94, drag.sheet.height * .23) ||
        (drag.pull > 24 && velocity > .55)), apply && releaseVelocity);
    } else if (drag.axis === 'y' && drag.page && apply && releaseVelocity && !reducedMotion.matches) {
      const page = drag.page;
      const start = page.scrollTop;
      const end = Math.max(0, Math.min(page.scrollHeight - page.clientHeight, start - drag.vy * 160));
      if (Math.abs(end - start) > 12) scrollAnimation = animate(start, end, {
        duration:.36, ease:[.18,.65,.28,1], onUpdate: value => { page.scrollTop = value; }
      });
    }
  }
  for (const type of ['pointerup', 'pointercancel']) root.addEventListener(type, finishDrag);
  // A touch can lose implicit capture on its original child when we transfer it to the sheet.
  root.addEventListener('lostpointercapture', event => {
    if (event.target === root) finishDrag(event);
  });
  root.addEventListener('dragstart', event => event.preventDefault());
  root.addEventListener('pointerleave', event => { if (gesture?.axis !== 'y') finishDrag(event); });
  scroller.addEventListener('touchmove', event => {
    if (gesture?.axis === 'y') event.stopImmediatePropagation();
  }, { capture:true, passive:true });
  root.addEventListener('wheel', () => scrollAnimation?.stop(), { passive:true });
  root.addEventListener('click', event => {
    if (!suppressClick || !event.detail) return;
    suppressClick = false;
    event.preventDefault();
    event.stopPropagation();
  }, true);

  root.addEventListener('click', event => {
    const button = event.target.closest('button');
    if (button?.dataset.page) go(pages.indexOf(button.dataset.page));
    else if (button?.dataset.info === 'translate') translatePage(pages[active], !state[pages[active]].translated);
    else if (button?.dataset.info === 'retry-translation') translatePage(pages[active]);
    else if (button?.dataset.info === 'all-tags') void setTagMode(false);
    else if (button?.dataset.info === 'theme-tags') void setTagMode(true);
    else if (button?.dataset.info === 'load-comments') loadComments();
    else if (button?.dataset.info === 'load-series') {
      button.disabled = true;
      void drawSeries();
    }
  });
  navigation.addEventListener('keydown', event => {
    if (!['ArrowLeft','ArrowRight'].includes(event.key)) return;
    event.preventDefault();
    go((active + (event.key === 'ArrowRight' ? 1 : -1) + pages.length) % pages.length, { focus:true });
  });

  drawTags();
  drawDescription();
  showTabs();
  updatePageFocus();

  return {
    open() {
      if (mounted) return;
      mounted = true;
      startPager();
      loadComments();
      if (loadSeries) void drawSeries();
    },
    dispose() {
      controller.abort();
      commentImages.disconnect();
      liveRequest?.abort();
      pager?.destroy();
      scrollAnimation?.stop();
      bottomAnimation?.stop();
    }
  };
}
