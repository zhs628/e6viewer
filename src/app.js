import { syncTags, snapshotState } from './tag-snapshot.js';
import { animate, motionValue, springValue } from 'motion';
import EmblaCarousel from 'embla-carousel';
import { mountCategorySwipe, mountCategoryTabs } from './category-tabs.js';
import { connectDB, readRecords, saveRecord, backupRecord, restoreBackupRecords, fetchPosts, fetchSeriesPool, fetchSeriesPost, fetchTags, compileLocalPostSearch, localTags, postSearchURL, normalize, profile, validTag, matchesTags, rememberRecord, localPost, localPosts, searchLocalPosts,
  readTagCache, writeTagCache, accountStorageKey, SourceAccountError, fetchSourceAPI, getSourceAccount, mediaHost, offlinePostKey, setSourceAccount,
  source as currentSource, sourceId, sourceRequestAccount, sourceSetting, sourceSuffix, sourceURL, sources
} from './model.js';
import { startUpdates, checkUpdates, applyUpdate } from './update.js';
import { measureStorage } from './storage.js';
import { activeExpressionTag, compileTagExpression, formatExpressionTag, maxTagExpressionLength,
  parseTagExpression, readTagExpressions, tagExpressionData, tagExpressionModes, tagExpressionSpans
} from './tag-expression.js';
import { createRecommendation, loadRecommendationTaxonomy, recommendationEvidence } from './recommendation.js';
import { trackMediaEngagement } from './media-engagement.js';
import { discoveryExposure, discoveryScenes, discoveryJournal, exploreDiscoveryScenes } from './discovery-scenes.js';
import { mountRecommendationLab } from './recommendation-lab.js';
import { createDrawerDrag, setupPostDetails } from './post-details.js';
import {
  buildSearch, controlledFields, earliestMonth, emptyFilters, filterSummaries, isMonth, latestMonth, mapSearchTags,
  rangeControl, savedSearchActivity, searchDates, searchOrders, setupSearchRange, setupTagSuggestions, withoutMetatags, withTypedFilters
} from './search.js';
import { fetchWiki, googleWikiURL, loadSceneIntro, renderWiki, translateWiki, wikiTranslationSource, wikiURL } from './tag-wiki.js';

// Safari can still dispatch native zoom gestures with a fixed viewport.
for (const type of ['gesturestart', 'gesturechange']) {
  window.addEventListener(type, event => event.preventDefault(), { capture: true, passive: false });
}
window.addEventListener('wheel', event => {
  if (event.ctrlKey) event.preventDefault();
}, { capture: true, passive: false });

const $ = selector => document.querySelector(selector);
const tabViewport = $('.tab-viewport');
const tabPages = $('.tab-pages');
const headerTemplate = $('#page-header-template');
const tabs = $('#tabs');
const dialog = $('#viewer');
const shell = $('.shell');
const viewerBackEdge = $('#viewer-back-edge');
const pane = $('#viewer-inner');
const tagDialog = $('#tag-menu');
const filterDialog = $('#search-filter-dialog');
const savedSearchDialog = $('#saved-search-dialog');
const tagRuleDialog = $('#tag-rule-dialog');
const recommendationDialog = $('#recommendation-dialog');
const icons = {
  browse: '<rect x="3" y="4" width="18" height="16" rx="3"/><path d="m4 16 5-5 5 6 3-3 4 4"/><circle cx="15.5" cy="9" r="1"/>',
  discover: '<circle cx="12" cy="12" r="9"/><path d="m15.5 8.5-2 5-5 2 2-5z"/>',
  history: '<path d="M3 12a9 9 0 1 1 2.6 6.4M3 6v6h6m3-5v5l3 2"/>',
  account: '<circle cx="12" cy="8" r="3.5"/><path d="M5 21v-2a7 7 0 0 1 14 0v2"/>',
  settings: '<path d="M4 7h2m6 0h8M4 17h8m6 0h2"/><circle cx="9" cy="7" r="3"/><circle cx="15" cy="17" r="3"/>',
  search: '<circle cx="10.5" cy="10.5" r="5.5"/><path d="m15 15 4 4"/>',
  bookmark: '<path d="M6 5a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v16l-6-4-6 4Z"/>',
  filters: '<path d="M4 7h16M4 17h16"/><circle cx="9" cy="7" r="2.5" fill="var(--filter-knob,var(--panel))"/><circle cx="15" cy="17" r="2.5" fill="var(--filter-knob,var(--panel))"/>',
  complete: '<path d="M18 6v8a3 3 0 0 1-3 3H6m4-4-4 4 4 4"/>',
  chevron: '<path d="m7 10 5 5 5-5"/>',
  code: '<path d="m8 7-5 5 5 5m8-10 5 5-5 5m-3-12-2 14"/>',
  storage: '<rect x="3" y="5" width="18" height="14" rx="3"/><path d="M3 14h18m-13 2.5h.01m4 0h.01"/>',
  more: '<path d="M5 12h.01M12 12h.01M19 12h.01" stroke-width="3"/>',
  add: '<path d="M12 5v14M5 12h14"/>',
  edit: '<path d="m14 6 4 4M5 19l1-4L16 5a2.8 2.8 0 0 1 4 4L10 19z"/>',
  tag: '<path d="M4 4h8l8 8-8 8-8-8z"/><circle cx="8.5" cy="8.5" r="1"/>',
  backup: '<path d="M5 9h14v10H5zM3 5h18v4H3zm7 8h4"/>',
  update: '<path d="M20 10a8 8 0 1 0 0 4m0-9v5h-5"/>',
  download: '<path d="M12 3v12m-4-4 4 4 4-4M5 16v4h14v-4"/>',
  close: '<path d="m6 6 12 12M18 6 6 18"/>', previous: '<path d="m15 5-7 7 7 7"/>',
  next: '<path d="m9 5 7 7-7 7"/>', heart: '<path d="M12 20S3 15 3 9a4.5 4.5 0 0 1 9-1 4.5 4.5 0 0 1 9 1c0 6-9 11-9 11Z"/>',
  hide: '<path d="m4 4 16 16M9 9a4 4 0 0 0 6 6M6 6c-2 1.5-4 4-4 6 2 4 6 7 10 7 2 0 4-.6 6-2M10 5c5-1 10 2 12 7a15 15 0 0 1-2 3"/>',
  translate: '<path d="M3 6h11M8.5 3v3m3 0c-.5 4-3.5 7-8 9m2-6c1.1 2.2 2.7 3.9 4.5 5m2 7 4.5-10 4.5 10m-7.3-3h5.6"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5m0-8h.01"/>',
  zoom: '<path d="M9 4H4v5m11-5h5v5M4 15v5h5m11-5v5h-5"/>',
  play: '<path d="m8 5 11 7-11 7z" fill="currentColor" stroke="none"/>',
  pause: '<path d="M9 5v14m6-14v14" stroke-width="3"/>',
  speaker: '<path d="M3 9v6h4l4 3V6L7 9H3m11-1a5 5 0 0 1 0 8m2-11a8 8 0 0 1 0 14"/>',
  muted: '<path d="M3 9v6h4l4 3V6L7 9H3m12 0 5 6m0-6-5 6"/>'
};
const icon = name => '<svg aria-hidden="true" viewBox="0 0 24 24">' + icons[name] + '</svg>';
const escape = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' })[c]);
const labels = { browse:'浏览', discover:'推荐', history:'记录', settings:'设置' };
const tabOrder = Object.keys(labels);
const historyModes = [
  ['seen', '已看', 'history', '暂无浏览记录', '打开帖子后，可以在这里继续查看。'],
  ['favorites', '收藏', 'heart', '暂无收藏', '在帖子预览中点按爱心。'],
  ['offline', '离线', 'download', '暂无离线媒体', '在帖子预览中点按离线保存。'],
  ['hidden', '少推荐', 'hide', '暂无少推荐的帖子', '在帖子预览中选择少推荐。']
];
const historyDateFormat = new Intl.DateTimeFormat('zh-CN', { dateStyle:'long' });
const settingsTitles = {
  browsing:'浏览偏好', tags:'标签管理', storage:'本机存储',
  account:'e621 账号', 'floofgens-account':'Floofgens 账号', data:'备份与导入', update:'应用更新'
};

const accountPages = { account:'e621', 'floofgens-account':'floofgens' };

function readSourceAccount(id, storage) {
  try {
    const saved = JSON.parse(storage.getItem(accountStorageKey(id)));
    const username = typeof saved?.username === 'string' ? saved.username.trim() : '';
    if (!username || username.includes(':')) return;
    if (typeof saved.key === 'string' && saved.key.trim() && /^[a-f0-9-]{36}$/.test(saved.scope)) {
      return { username, key:saved.key, scope:saved.scope };
    }
    return { username };
  } catch {}
}

for (const id of Object.values(accountPages)) {
  const account = readSourceAccount(id, localStorage) ?? (id === 'e621' ? readSourceAccount(id, sessionStorage) : undefined);
  setSourceAccount(id, account);
}

const build = document.documentElement.dataset.build;
const builtAt = Number(document.documentElement.dataset.builtAt);
const sessionPrefix = 'gallery.uiSession' + sourceSuffix + '.';
const sessionKey = sessionPrefix + builtAt + '.' + build;
const restoredSession = readSession();
const sourceHandoff = readSourceHandoff();
const lists = { browse: newList(), discover: newList() };
const records = new Map();
const discoveryLog = discoveryJournal(sourceId, build, () => {
  if (!journalFailed) notify('无法保存浏览情境');
  journalFailed = true;
});
const journal = discoveryLog.append;
let journalFailed = false;
let discoveryIntent = sourceHandoff?.tab === 'discover' ? sourceHandoff.intent ?? {} :
  restoredSession?.discoveryIntent ?? getSetting('discoveryIntent', {});
let discoveryRefresh;
let discoveryCacheReady = false;
const discoveryAttempts = new Map();
const discoveryFeeds = { artist:'画师推荐', tag:'标签推荐' };
const discoveryRankingSchema = 4;
const discoveryFeedOrder = Object.keys(discoveryFeeds);
const discoveryRevisions = { artist:0, tag:0 };
let discoveryRenderPending = false;
let discoveryWarmJob;
let discoveryWarmScheduled = false;
const discoveryPrefetchAttempts = new WeakMap();
let discoveryFeed = (sourceHandoff?.discoveryFeed ?? restoredSession?.discoveryFeed) === 'tag' ? 'tag' : 'artist';
let expandedScene;
let sceneSearch;
let sceneFilterTarget;
const activeSceneSearch = () => expandedScene && sceneSearch?.list ? sceneSearch : null;
const discoveryRailPositions = new Map();
let discoveryOverviewTop = 0;
const feedbackKey = 'gallery.discoveryFeedback' + sourceSuffix;
let tagFeedback = getSetting('discoveryFeedback', {});
function setDiscoveryIntent(intent) {
  discoveryIntent = intent;
  try { localStorage.setItem('gallery.discoveryIntent' + sourceSuffix, JSON.stringify(intent)); } catch {}
}
function viewContext() {
  return { tab, rating, scene:viewing?.scene ?? expandedScene ?? null,
    query:tab === 'browse' ? browseQuery() : viewing?.posts[viewing.index]?.recommendation?.query ?? null,
    sceneFilter:tab === 'discover' ? activeSceneSearch()?.list.search : undefined,
    view:viewing?.visit, post:viewing?.posts[viewing.index]?.id };
}
function postSnapshot(post) {
  return { id:post.id, tags:post.tags, rating:post.rating, score:post.score, md5:post.md5,
    duration:post.duration, extension:post.extension, width:post.width, height:post.height };
}

let recommendation = createRecommendation();
let discoveryPrior;
let recommendationVersion = 0;
let preparedRecommendation;
let taxonomyTask;
let postTagThemes;
let postTagRevisions;
let taxonomyReady = false;
const exposureLedger = recommendationEvidence(sourceId);
const exposureRows = new Map();
const exposureTimers = new Map();
let exposureObserver;
let recommendationLab;
const exposureSession = globalThis.crypto?.randomUUID?.() ?? String(Date.now()) + Math.random();
const openedPosts = new Map();
const positions = { ...restoredSession?.positions };
const imported = new Map();
const requestedTab = sourceHandoff?.tab ?? restoredSession?.tab;
let tab = tabOrder.includes(requestedTab) ? requestedTab : 'browse';
let showUpdateOnOpen = false;
try {
  if (!sourceHandoff && sessionStorage.getItem('gallery.showUpdate')) {
    sessionStorage.removeItem('gallery.showUpdate');
    tab = 'settings';
    showUpdateOnOpen = true;
  }
} catch {}
const screens = Object.fromEntries(tabOrder.map(name => {
  const element = document.createElement('main');
  element.className = 'tab-screen';
  element.tabIndex = -1;
  element.dataset.screen = name;
  element.inert = name !== tab;
  tabPages.append(element);
  return [name, element];
}));
let screen = screens[tab];
screen.id = 'screen';
let tabPager;
const browseIntent = sourceHandoff?.browse ?? restoredSession;
let criteria = typeof browseIntent?.criteria === 'string' ? browseIntent.criteria : '';
let searchDraft = typeof browseIntent?.searchDraft === 'string' ? browseIntent.searchDraft : criteria;
let searchFilters = restoreFilters(browseIntent?.searchFilters);
let sessionStarted = false;
let sessionSaveTimer;
let pendingScroll;
let disposeTagSuggestions;
let browseToolbar;
let chromeScrollFrame = 0;
const chromeProgress = motionValue(0);
const searchFocus = motionValue(0);
const chromeReducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
const dockChrome = springValue(0, { stiffness:500, damping:40, mass:.75 });
let dockTransition = false;
let dockTarget = 0;
let viewRulesRevision = 0;
let searchFocusAnimation;
let refreshSearchRanges = [];
let rating = sourceHandoff?.rating ?? restoredSession?.rating ?? getSetting('rating', 's');
if (!['all','s','q','e'].includes(rating)) rating = 's';
let unread = typeof browseIntent?.unread === 'boolean' ? browseIntent.unread : getSetting('unread', false);
const tagRules = {
  excludedTags: { tags: readTagRule('excludedTags'), label: '排除帖子' },
  ignoredTags: { tags: readTagRule('ignoredTags'), label: '忽略推荐偏好' }
};
const disabledTagSetting = 'disabledSingleTags';
let disabledSingleTags = readTagRule(disabledTagSetting);
let excludedTags = enabledSingleTags(tagRules.excludedTags.tags);
let ignoredTags = enabledSingleTags(tagRules.ignoredTags.tags);
const tagExpressionSetting = 'excludedTagExpressions';
let tagExpressions = readTagExpressions(getSetting(tagExpressionSetting, []));
let activeTagExpressions = tagExpressions.filter(rule => rule.mode !== 'disabled');
let historyInterestsOpen = false;
const requestedHistory = sourceHandoff?.historyMode ?? restoredSession?.historyMode;
let historyMode = historyModes.some(([mode]) => mode === requestedHistory) ? requestedHistory : 'seen';
const requestedHistoryQuery = sourceHandoff?.historyQuery ?? restoredSession?.historyQuery;
let historyQuery = typeof requestedHistoryQuery === 'string' ? requestedHistoryQuery : '';
let historySearchFrame = 0;
let historyFilters = restoreFilters(sourceHandoff?.historyFilters ?? restoredSession?.historyFilters);
const historyOrders = { ...searchOrders, '':'最近浏览' };
delete historyOrders.hot;
if (!Object.hasOwn(historyOrders, historyFilters.order)) historyFilters.order = '';
let disposeHistorySuggestions;
let historyCategoryTabs;
let discoveryCategoryTabs;
let db;
let storeError = '';
let restoringBackup = false;
let recommendationChanged = false;
let recordsLoaded = false;
let update = { status: 'idle', build };
let viewing;
let viewerCollapsed = false;
const viewerActive = () => Boolean(viewing && !viewerCollapsed);
let automaticVideoSave;
let tagMenu;
let tagPress;
let heldTag;
let cancelViewerMedia;
let postDetails;
const viewerPrefetch = new Map();
const viewerLookahead = 7;
const viewerPageBudget = 3;
const maxPrefetchBytes = 12 * 1024 ** 2;
const thumbRetries = new Set();
let rangeImageSequence = 0;
const directImageHosts = new Set();
const thumbQueue = new Set();
const thumbActive = new Set();
const thumbObserver = 'IntersectionObserver' in window
  ? new IntersectionObserver(entries => {
    for (const { target: tile, isIntersecting } of entries) {
      if (isIntersecting && !tile._imageCleanup && !thumbRetries.has(tile)) thumbQueue.add(tile);
      else if (!isIntersecting) {
        thumbQueue.delete(tile);
        if (thumbActive.has(tile)) {
          releaseThumbnail(tile);
          tile.querySelector('img')?.remove();
        }
      }
    }
    pumpThumbnails();
  }, { root: tabViewport, rootMargin: '200px 0px' }) : null;
const retryDelays = [1800, 4500, 10000, 20000, 30000];
let toastTimer;
let autoObserver;
let scenePrefetchTimer;
let recordChannel;
const ready = connectDB().then(async connection => {
  db = connection;
  for (const record of await readRecords(db)) records.set(record.id, record);
  recommendationVersion++;
  recordsLoaded = true;
  if (!viewerActive()) {
    refreshResults('history');
    if (unread) refreshResults('browse');
  }
  if ('BroadcastChannel' in window) {
    recordChannel = new BroadcastChannel('gallery-records' + sourceSuffix);
    recordChannel.onmessage = ({ data }) => {
      if (Array.isArray(data?.restored)) {
        for (const record of data.restored) {
          records.set(record.id, record);
          rememberRecord(record);
        }
        syncSingleTagRules();
        syncTagExpressions();
        recommendationVersion++;
        if (viewing) recommendationChanged = true;
        else refreshAfterBackup();
      } else if (data?.singleTagRulesChanged === true) {
        syncSingleTagRules();
      } else if (data?.tagExpressionsChanged === true) {
        syncTagExpressions();
      } else if (data?.id) {
        const previous = records.get(data.id);
        records.set(data.id, data);
        recommendationVersion++;
        rememberRecord(data);
        if (viewing && Boolean(data.recommendLess) !== Boolean(previous?.recommendLess)) updateViewerReasons();
        if (tab === 'browse' && unread && (data.opens !== (previous?.opens ?? 0) || data.hidden !== previous?.hidden)) {
          refreshResults();
        } else if (!viewerActive() && ['history','discover'].includes(tab)) refreshResults();
      }
    };
  }
}).catch(error => {
  storeError = '无法保存到本机：' + (error.message || '浏览器拒绝了本机存储');
  notify(storeError);
  if (tab === 'browse' && unread && !viewerActive()) refreshResults();
});

const ratings = [['s','安全'],['q','建议谨慎'],['e','成人'],['all','全部']];
const requestedSettings = sourceHandoff?.settingsPage ?? restoredSession?.settingsPage;
let settingsPage = showUpdateOnOpen ? 'update' : Object.hasOwn(settingsTitles, requestedSettings) ? requestedSettings : '';
let editingTagRules = false;
let tagRuleEditor;
let disposeRuleSuggestions;
let offlineState;
let offlineError = '';
let offlineWorking = false;
let storageUsage;
let storageScan;
let scanAgain = false;
const offlineRoot = new URL('./', document.baseURI);
const offlineURL = (id, role) => new URL('__offline/' + offlinePostKey(id) + '/' + role, offlineRoot).href;
const offlineItem = id => offlineState?.items[offlinePostKey(id)];

function offlineRequest(command, data = {}, timeout = 8000) {
  const worker = navigator.serviceWorker?.controller;
  if (!worker) return Promise.reject(Error('本机缓存服务正在启动'));
  return new Promise((resolve, reject) => {
    const channel = new MessageChannel();
    const finish = () => { clearTimeout(timer); channel.port1.close(); };
    const timer = setTimeout(() => { finish(); reject(Error('本机缓存服务响应超时')); }, timeout);
    channel.port1.onmessage = ({ data:result }) => {
      finish();
      if (result?.error) reject(Error(result.error));
      else if (result?.items) {
        if ((result.revision || 0) >= (offlineState?.revision || 0)) offlineState = result;
        offlineError = '';
        syncSettingsStorage();
        if (tab === 'history' && historyMode === 'offline' && !viewerActive() &&
            activeCategoryPanel(screen)?._resultsStamp !== resultsStamp('history')) refreshResults();
        resolve(result);
      } else reject(Error('本机缓存服务正在更新'));
    };
    const payload = { ...data, command:'offline-' + command };
    if (data.id !== undefined) payload.id = offlinePostKey(data.id);
    try { worker.postMessage(payload, [channel.port2]); }
    catch (error) { finish(); reject(error); }
  });
}

function refreshOffline() {
  return offlineRequest('state').catch(error => {
    offlineError = error.message;
    syncSettingsStorage();
    if (tab === 'history' && historyMode === 'offline' && !viewerActive()) refreshResults();
  });
}

function refreshStorageUsage() {
  if (storageScan) {
    scanAgain = true;
    return;
  }
  storageScan = ready.then(() => measureStorage(offlineRoot, db ? records : null, localPosts(), db?.name)).then(usage => {
    storageUsage = usage;
  }).catch(() => {
    storageUsage = { buckets: {} };
  }).finally(() => {
    storageScan = null;
    syncSettingsStorage();
    if (scanAgain && tab === 'settings') {
      scanAgain = false;
      refreshStorageUsage();
    } else scanAgain = false;
  });
  syncSettingsStorage();
}

function formatBytes(bytes) {
  if (bytes == null) return '—';
  const sizes = ['B','KB','MB','GB','TB'];
  let unit = 0;
  while (bytes >= 1024 && unit < sizes.length - 1) {
    bytes /= 1024;
    unit++;
  }
  return bytes.toLocaleString('zh-CN', { maximumFractionDigits: unit ? 2 : 0 }) + ' ' + sizes[unit];
}

function storageValue(text) {
  return '<span class="value">' + text + '</span>';
}

function cacheSize(part, count) {
  if (!part) return '—';
  const bytes = part.opaque && !part.bytes ? '—' : formatBytes(part.bytes);
  const known = part.opaque && part.bytes ? '≥ ' + bytes : bytes;
  return [count == null ? '' : count + ' 项', known, part.opaque ? part.opaque + ' 个大小不可读' : '']
    .filter(Boolean).join(' · ');
}

function settingsGroup(title, rows, footnote = '') {
  return '<section class="settings-group"><h2>' + title + '</h2><div class="settings-group-rows">' + rows +
    '</div>' + (footnote ? '<p class="settings-footnote">' + footnote + '</p>' : '') + '</section>';
}

function settingsEntry(id, name, value = '') {
  return '<button class="settings-entry" data-action="settings-' + id + '">' +
    '<span class="settings-entry-icon">' + icon(name) + '</span><span class="settings-entry-label">' + settingsTitles[id] +
    '</span><span class="settings-entry-value" id="settings-value-' + id + '">' + value +
    '</span><span class="settings-entry-arrow">' + icon('next') + '</span></button>';
}

function settingsRow(label, detail) {
  return '<div class="settings-row"><span>' + label + '</span>' + detail + '</div>';
}

function settingsAction(label, action, danger = false) {
  return '<button class="settings-row settings-action' + (danger ? ' settings-danger' : '') +
    '" data-action="' + action + '">' + label + '</button>';
}

async function connectSourceAccount(form) {
  const id = accountPages[settingsPage];
  const site = sources[id];
  const button = form.querySelector('button[type="submit"]');
  if (button.disabled) return;
  const status = form.querySelector('[role="status"]');
  const username = form.elements.username.value.trim();
  const key = form.elements.key.value.trim();
  status.hidden = false;
  if (!username || !key || username.includes(':')) {
    status.textContent = '请输入有效的用户名和 API Key。';
    return;
  }
  button.disabled = true;
  status.textContent = '正在验证账号…';
  try {
    const url = new URL('/posts.json', site.origin);
    url.search = new URLSearchParams({ tags:'rating:s id:0', limit:'1', _client:'e6viewer/1.0' });
    const account = { sourceId:id, username, key, scope:crypto.randomUUID() };
    const response = await fetchSourceAPI(url, {
      signal:AbortSignal.timeout(10000), credentials:'omit', referrerPolicy:'no-referrer'
    }, account);
    if (!response.ok) throw Error(site.name + ' 验证请求失败（HTTP ' + response.status + '）。');
    const data = await response.json();
    if (!Array.isArray(data) && !Array.isArray(data?.posts)) throw Error(site.name + ' 返回了无法识别的验证结果。');
    if (!form.isConnected) return;
    try {
      localStorage.setItem(accountStorageKey(id), JSON.stringify(account));
    } catch {
      notify('此设备未能保存账号，本次打开期间仍可使用。');
    }
    if (id === 'e621') {
      try { sessionStorage.removeItem(accountStorageKey(id)); } catch {}
    }
    applySourceAccount(id, account);
    form.reset();
    if (accountPages[settingsPage] === id) {
      renderSettings(screens.settings);
      if (tab === 'settings') screen.querySelector('[data-action="disconnect-account"]')?.focus({ preventScroll:true });
    }
  } catch (error) {
    status.textContent = error instanceof TypeError || error.name === 'TimeoutError'
      ? '无法连接 ' + site.name + ' 验证账号，请稍后重试。' : error.message;
  } finally {
    button.disabled = false;
  }
}

function applySourceAccount(id, account) {
  const previousScope = sourceRequestAccount()?.scope;
  setSourceAccount(id, account);
  if (sourceRequestAccount()?.scope === previousScope) return;
  closeTagMenu();
  if (viewing) void closeViewer();
  disposeTagSuggestions?.();
  disposeTagSuggestions = undefined;
  connectBrowseSearch();
  for (const name of ['browse', 'discover']) {
    reset(name);
    screens[name].scrollTop = 0;
    refreshResults(name);
  }
  restoreDiscoveryCache().then(() => maintainDiscovery());
  if (tab === 'browse') void load(tab);
}

function renderSettings(target = screen) {
  renderPageHeader('settings', target);
  let content = target.querySelector('.settings-index');
  if (!content) {
    content = document.createElement('article');
    content.className = 'settings-index';
    target.append(content);
  }
  if (!settingsPage) {
    const ruleCount = singleTags().length + tagExpressions.length;
    content.innerHTML =
      settingsGroup('使用偏好', settingsEntry('browsing','settings',ratings.find(([key]) => key === rating)[1]) +
        settingsEntry('tags','tag', ruleCount ? ruleCount + ' 条规则' : '未设置')) +
      settingsGroup('账号', Object.entries(accountPages).map(([page, id]) => {
        const account = getSourceAccount(id);
        return settingsEntry(page, 'account', escape(account?.key ? account.username : account ? '需重新连接' : '未连接'));
      }).join('')) +
      settingsGroup('下载与存储', settingsEntry('storage','storage') + settingsEntry('data','backup','导出或导入')) +
      settingsGroup('应用', settingsEntry('update','update'));
  } else if (Object.hasOwn(accountPages, settingsPage)) {
    const id = accountPages[settingsPage];
    const site = sources[id];
    const account = getSourceAccount(id);
    const management = '<a class="settings-row settings-action" href="' + site.origin +
      '/api_keys" target="_blank" rel="noopener noreferrer">打开 ' + site.name + ' API Key 管理页</a>';
    const rows = account?.key
      ? settingsRow('已连接', '<span class="value">' + escape(account.username) + '</span>') +
        settingsAction('断开连接', 'disconnect-account', true)
      : '<form id="source-account-form">' +
        '<label class="settings-row"><span>用户名</span><input name="username" autocomplete="username" autocapitalize="none" spellcheck="false" maxlength="100" value="' +
        escape(account?.username ?? '') + '" required></label>' +
        '<label class="settings-row"><span>API Key</span><input name="key" type="password" autocomplete="off" maxlength="256" required></label>' +
        '<button type="submit" class="settings-row settings-action">连接账号</button>' +
        '<p class="settings-footnote" role="status" hidden></p></form>';
    content.innerHTML = '<div class="settings-detail-content">' +
      settingsGroup(site.name, rows + management, account && !account.key
        ? '此前只保存了用户名。请重新填写 API Key。'
        : 'API Key 保存在此设备，仅随 ' + site.name + ' API 请求发送。断开连接后恢复匿名请求。') + '</div>';
  } else if (settingsPage === 'storage') {
    content.innerHTML = '<div id="storage-panel" class="settings-detail-content"></div>';
  } else if (settingsPage === 'update') {
    content.innerHTML = '<div id="update-panel" class="settings-detail-content"></div>';
  } else if (settingsPage === 'browsing') {
    content.innerHTML = '<div class="settings-detail-content">' + settingsGroup('内容',
      '<label class="settings-row"><span>默认站点</span><select class="settings-select" data-default-source-picker>' +
      sourceOptions(getDefaultSource()) + '</select></label>' +
      '<label class="settings-row"><span>内容分级</span><select id="rating" class="settings-select" aria-label="内容分级">' +
      ratings.map(([key,label]) => '<option value="' + key + '"' + (rating === key ? ' selected' : '') + '>' + label + '</option>').join('') +
      '</select></label>') + '</div>';
  } else if (settingsPage === 'tags') {
    content.innerHTML = '<div class="settings-detail-content">' + settingsGroup('单标签', '<div id="tag-rules"></div>',
      '排除帖子适用于浏览和推荐。也可以设置某个标签不参与推荐偏好。') +
      settingsGroup('自定义规则', '<div id="tag-expressions"></div>',
        '帖子需满足所有「必须包含」规则。命中任一「排除」规则时隐藏。') + '</div>';
    renderTagRules();
    renderTagExpressions();
  } else if (settingsPage === 'data') {
    content.innerHTML = '<div class="settings-detail-content">' +
      settingsGroup(currentSource.name + ' 本机数据', settingsAction('导出备份','export') +
        settingsAction('从备份恢复','restore-backup') + settingsAction('导出浏览情境','export-discovery') +
        '<input id="backup-file" type="file" accept=".json,application/json" hidden>',
        '备份包含浏览记录、收藏、推荐反馈、保存的搜索和标签规则。恢复时合并到此来源的本机数据。' +
        (storeError ? ' ' + escape(storeError) : '')) +
      settingsGroup('帖子索引', settingsAction('导入帖子索引','import') +
        '<input id="import-file" type="file" accept=".json,application/json" hidden>',
        '导入的帖子索引供本次打开时使用。需要离线查看的媒体可在预览中保存。') + '</div>';
  }
  syncSettingsStorage();
  updatePanel();
}

function syncSettingsStorage() {
  const items = Object.values(offlineState?.items ?? {});
  const groups = [items.filter(item => item.manual), items.filter(item => !item.manual && item.favorite),
    items.filter(item => !item.manual && !item.favorite)];
  const usage = storageUsage;
  const total = usage?.identified == null ? (storageScan || !usage ? '正在统计…' : '暂不可用')
    : '约 ' + formatBytes(usage.identified);
  const entry = $('#settings-value-storage');
  if (entry) entry.textContent = total;
  const panel = $('#storage-panel');
  if (!panel) return;
  const canClear = groups[2].length > 0 || (usage?.buckets.thumbnails?.count ?? 0) > 0;
  const buckets = usage?.buckets ?? {};
  const cacheRow = (label, key, count) => settingsRow(label, storageValue(cacheSize(buckets[key], count)));
  const limit = (offlineState?.limit ?? 256 * 1024 * 1024) / (1024 * 1024);
  const recentBudget = offlineState ? groups[2].reduce((sum, item) => sum + item.bytes, 0) : null;
  const databaseSize = usage?.databaseBytes == null ? '—' :
    (usage.estimatedDatabase ? '约 ' : '') + formatBytes(usage.databaseBytes);
  const html = settingsGroup('存储统计',
    settingsRow('已统计数据', storageValue(total)) +
    (usage?.opaqueCount ? settingsRow('大小不可读的缓存', storageValue(usage.opaqueCount + ' 项')) : '') +
    (usage?.browserEstimate != null ? settingsRow('浏览器配额估算', storageValue('约 ' + formatBytes(usage.browserEstimate))) : '') +
    '<button class="settings-row settings-action" data-action="refresh-storage"' +
      (storageScan ? ' disabled>正在统计…' : '>重新统计') + '</button>',
    '已统计数据汇总可读取的内容。浏览器配额估算可能在清理后继续显示旧值。') +
    settingsGroup('应用文件',
      cacheRow('当前离线版本','installed') +
      cacheRow('待安装更新','staged') +
      (buckets.previous?.count ? cacheRow('其他更新文件','previous') : '') +
      cacheRow('版本源码包','sources') +
      cacheRow('版本与缓存索引','metadata')) +
    settingsGroup('浏览数据',
      settingsRow('浏览记录与收藏数据库', storageValue(databaseSize)) +
      settingsRow('本机设置与标签规则', storageValue(formatBytes(usage?.settingsBytes))) +
      settingsRow('当前来源的帖子索引', storageValue(usage?.postIndex == null ? '—' :
        usage.postCount + ' 条 · 约 ' + formatBytes(usage.postIndex))) +
      cacheRow('帖子列表缓存','indexes',buckets.indexes?.count) +
      cacheRow('标签补全索引','tagIndex',buckets.tagIndex?.count) +
      cacheRow('已打开的 Wiki','wiki',buckets.wiki?.count) +
      cacheRow('已生成的译文','translations',buckets.translations?.count) +
      cacheRow('浏览图片缓存','thumbnails',buckets.thumbnails?.count),
      (usage?.estimatedDatabase ? (usage.databasePartial ? '数据库大小按当前来源的记录内容估算。' :
        '数据库大小按两个来源的记录内容估算。') : '') +
      (usage?.postIndex != null ? '帖子索引已计入数据库。' : '')) +
    settingsGroup('媒体缓存',
      cacheRow('手动离线保存','manual',offlineState ? groups[0].length : null) +
      cacheRow('收藏缓存','favorite',offlineState ? groups[1].length : null) +
      cacheRow('普通缓存','recent',offlineState ? groups[2].length : null) +
      (recentBudget != null ? settingsRow('普通缓存已用预算', storageValue(formatBytes(recentBudget))) : '') +
      cacheRow('视频会话缓存','video') +
      (buckets.pending?.count ? cacheRow('离线保存暂存','pending') : '') +
      (buckets.other?.count ? cacheRow('其他缓存','other',buckets.other.count) : '') +
      settingsAction('查看离线媒体','show-offline'),
      '普通缓存按预算回收，大小不可读的图片每张按 7 MB 计入预算。视频会话分段保留到退出预览。') +
    settingsGroup('缓存管理',
      '<label class="settings-row"><span>普通缓存上限</span><select id="offline-limit" class="settings-select"' +
      (!offlineState || offlineWorking ? ' disabled' : '') + '>' +
      [0,128,256,512,1024].map(n => '<option value="' + n + '"' + (n === limit ? ' selected' : '') + '>' +
      (n ? n === 1024 ? '1 GB' : n + ' MB' : '关闭') + '</option>').join('') + '</select></label>' +
      '<button class="settings-row settings-action settings-danger" data-action="clear-offline"' +
      (!canClear || offlineWorking ? ' disabled' : '') + '>清理普通缓存</button>',
      offlineError ? escape(offlineError) : '普通缓存闲置 7 天后回收。收藏和手动保存可在帖子预览中管理。');
  updateSettingsPanel(panel, html);
}

function openSettingsPage(page) {
  if (tab !== 'settings' || settingsPage === page) return;
  rememberScroll();
  const previousPage = settingsPage;
  if (previousPage === 'tags') setTagRulesEditing(false);
  settingsPage = page;
  renderSettings();
  restoreScroll();
  scheduleSessionSave();
  const focus = page ? screen.querySelector('.page-title') : screen.querySelector('[data-action="settings-' + previousPage + '"]');
  focus?.focus({ preventScroll:true });
  if (page === 'update') checkUpdates();
  if (page === 'storage') refreshOffline().then(refreshStorageUsage);
  if (!page) refreshStorageUsage();
}

function getDefaultSource() {
  try {
    const stored = localStorage.getItem(sourceSetting);
    if (Object.hasOwn(sources, stored)) return stored;
  } catch {}
  return 'e621';
}

function sourceOptions(selected = sourceId) {
  return Object.entries(sources).map(([id, site]) => '<option value="' + id + '"' +
    (id === selected ? ' selected' : '') + '>' + site.name + '</option>').join('');
}

function readSourceHandoff() {
  try {
    const key = 'gallery.sourceHandoff';
    const handoff = JSON.parse(sessionStorage.getItem(key));
    if (handoff?.to !== sourceId) return null;
    sessionStorage.removeItem(key);
    if (Date.now() - handoff.at > 60000 || !tabOrder.includes(handoff.tab)) return null;
    return handoff;
  } catch { return null; }
}

function sceneIntent() {
  if (!expandedScene) return null;
  const lane = currentDiscoveryScene();
  if (!lane) return null;
  return { tag:lane.decision.tag, kind:lane.kind, label:lane.label,
    query:sceneSearch?.query ?? '', draft:sceneSearch?.draft ?? '', filters:sceneSearch?.filters };
}

function compareSource(select) {
  const to = select.value;
  if (!Object.hasOwn(sources, to) || to === sourceId) return;
  const handoff = { to, at:Date.now(), tab, discoveryFeed, historyMode, settingsPage, rating,
    historyQuery:tab === 'history' ? historyQuery : undefined,
    historyFilters:tab === 'history' ? historyFilters : undefined,
    browse:tab === 'browse' ? { criteria, searchDraft, searchFilters, unread } : undefined,
    scene:tab === 'discover' ? sceneIntent() : undefined,
    intent:tab === 'discover' ? discoveryIntent : undefined };
  try { sessionStorage.setItem('gallery.sourceHandoff', JSON.stringify(handoff)); }
  catch {
    select.value = sourceId;
    notify('无法保存当前页面的搜索条件');
    return;
  }
  flushTileVisibility();
  saveSession();
  const url = new URL(location.href);
  url.searchParams.set('source', to);
  location.assign(url.href);
}

function renderPageHeader(name, target) {
  const active = name === 'settings' && settingsPage;
  const scene = name === 'discover' && currentDiscoveryScene();
  const header = target.querySelector('.top') ?? headerTemplate.content.firstElementChild.cloneNode(true);
  header.classList.toggle('settings-top', name === 'settings');
  header.classList.toggle('settings-top-detail', !!active);
  header.classList.toggle('scene-top', Boolean(scene));
  target.classList.toggle('has-sticky-chrome', ['browse', 'history', 'discover'].includes(name) || Boolean(active));
  const back = header.querySelector('.settings-back');
  back.hidden = !(active || scene);
  back.toggleAttribute('data-settings-back', Boolean(active));
  back.setAttribute('aria-label', scene ? '返回' + discoveryFeeds[discoveryFeed] : '返回设置');
  if (scene) back.dataset.action = 'scene-back';
  else delete back.dataset.action;
  header.querySelector('.page-title').textContent = scene ? scene.label : active ? settingsTitles[active] : labels[name];
  const sourcePicker = header.querySelector('[data-source-picker]');
  if (!sourcePicker.options.length) sourcePicker.innerHTML = sourceOptions();
  if (name === 'settings') {
    const tools = header.querySelector('.tag-rule-tools');
    sourcePicker.closest('.page-source').hidden = active === 'tags';
    if (tools) tools.hidden = active !== 'tags';
    else if (active === 'tags') header.querySelector('.top-inner').insertAdjacentHTML('beforeend', tagRuleToolsMarkup());
  }
  if (name === 'discover' && !header.querySelector('.discover-tools')) {
    sourcePicker.closest('.page-source').insertAdjacentHTML('beforebegin', '<div class="discover-tools">' +
      '<button class="icon-button discover-refresh" data-action="refresh" aria-label="刷新推荐">' + icon('update') + '</button>' +
      '<button class="pill discover-preferences" data-action="discover-preferences" aria-label="调试">' + icon('discover') + '<span>调试</span></button></div>');
  }
  if (!header.parentElement) target.prepend(header);
}

function newList() {
  return { posts: [], pages: new Map(), displayOrder: new Set(), page: 0, more: true, loading: false, error: '', token: 0, stale: new Set() };
}

function readSession() {
  if (!build) return null;
  try {
    const saved = JSON.parse(localStorage.getItem(sessionKey));
    // The shell's release ID is the lifetime of this snapshot.
    for (let i = localStorage.length - 1; i >= 0; i--) {
      const key = localStorage.key(i);
      if (key?.startsWith(sessionPrefix) && Number(key.slice(sessionPrefix.length).split('.')[0]) < builtAt) {
        localStorage.removeItem(key);
      }
    }
    return saved;
  } catch { return null; }
}

function restoreFilters(filters) {
  const values = { ...emptyFilters };
  for (const key of Object.keys(values)) {
    if (typeof filters?.[key] === 'string') values[key] = filters[key];
  }
  if (!Object.hasOwn(searchOrders, values.order)) values.order = '';
  if (!Object.hasOwn(searchDates, values.period)) values.period = '';
  for (const key of ['from','to']) if (!isMonth(values[key])) values[key] = '';
  if (values.period === 'custom' && !values.from && !values.to) values.period = '';
  return values;
}

function scrollKey() {
  if (tab === 'discover') return 'discover:' + discoveryFeed;
  if (tab === 'history') return 'history:' + historyMode;
  if (tab === 'settings') return 'settings:' + settingsPage;
  return tab;
}

function rememberScroll() {
  const key = scrollKey();
  if (pendingScroll !== key) positions[key] = captureScroll();
}

function captureScroll(target = screen) {
  const position = { top:Math.max(0, target.scrollTop) };
  if (!position.top) return position;
  const top = target.getBoundingClientRect().top;
  if (target === screens.settings) {
    position.atBottom = target.scrollHeight - target.clientHeight - position.top <= 1;
    const group = [...target.querySelectorAll('.settings-group')].find(element =>
      element.getBoundingClientRect().bottom > top + 96);
    position.group = group?.querySelector('h2').textContent;
    if (group) position.offset = group.getBoundingClientRect().top - top;
    return position;
  }
  const tiles = (activeCategoryPanel(target) ?? target).querySelectorAll('.grid > .tile');
  if (tiles?.length) {
    let first = 0;
    let end = tiles.length;
    while (first < end) {
      const middle = Math.floor((first + end) / 2);
      if (tiles[middle].getBoundingClientRect().bottom <= top + 96) first = middle + 1;
      else end = middle;
    }
    const tile = tiles[first];
    if (tile) {
      position.post = Number(tile.dataset.post);
      position.offset = tile.getBoundingClientRect().top - top;
    }
  }
  return position;
}

function applyScroll(position, target = screen) {
  let anchor;
  if (typeof position?.group === 'string') {
    anchor = [...target.querySelectorAll('.settings-group')].find(group =>
      group.querySelector('h2').textContent === position.group);
  } else if (Number.isSafeInteger(position?.post)) {
    anchor = (activeCategoryPanel(target) ?? target).querySelector('.tile[data-post="' + position.post + '"]');
  }
  let top = Number.isFinite(position?.top) ? position.top : 0;
  if (position?.atBottom === true) top = target.scrollHeight - target.clientHeight;
  else if (anchor && Number.isFinite(position.offset)) {
    top = target.scrollTop + anchor.getBoundingClientRect().top - target.getBoundingClientRect().top - position.offset;
  }
  target.scrollTop = top;
  if (target === screen) syncPageChrome();
}

function restoreScroll() {
  const key = scrollKey();
  const position = positions[key];
  const list = lists[tab];
  const waiting = list ? !list.page : tab === 'history' && historyMode === 'offline' && !offlineState;
  pendingScroll = position?.top > 0 && waiting ? key : undefined;
  applyScroll(position);
}

function updateSettingsPanel(panel, html) {
  if (panel._markup === html) return;
  const target = screens.settings;
  const position = panel._markup && captureScroll(target);
  panel._markup = html;
  panel.innerHTML = html;
  if (position?.top) {
    applyScroll(position, target);
    if (target !== screen) positions['settings:' + settingsPage] = captureScroll(target);
  }
}

function scheduleSessionSave() {
  if (build && sessionStarted && !sessionSaveTimer) sessionSaveTimer = setTimeout(() => {
    sessionSaveTimer = undefined;
    if (tab === 'discover' && categorySwipe.moving) scheduleSessionSave();
    else saveSession();
  }, 650);
}

function rememberSearchDraft(value) {
  searchDraft = value;
  scheduleSessionSave();
}

function saveSession() {
  clearTimeout(sessionSaveTimer);
  sessionSaveTimer = undefined;
  if (!build || !sessionStarted) return;
  try {
    rememberScroll();
    const listState = Object.fromEntries(Object.entries(lists).filter(([, list]) => list.page).map(([name, list]) => [
      name, { search:list.search, more:list.more, order:[...list.displayOrder], local:list.local, stale:[...list.stale],
        lanes:list.lanes, discoveryPages:list.discoveryPages, rejectedTags:list.rejectedTags, themeAudit:list.themeAudit,
        rankingSchema:name === 'discover' ? discoveryRankingSchema : undefined,
        pages:[...list.pages].map(([page, posts]) => [page, posts.map(post => name === 'discover'
          ? [post.id, post.recommendation] : post.id)]) }
    ]));
    const filterDraft = filterDialog.open && (!sceneFilterTarget || sceneFilterTarget === 'history') ? Object.fromEntries(new FormData(filterDialog.querySelector('form'))) : null;
    const continuation = viewing && (viewing.continuation ?? (viewing.docked && detachedViewerList(viewing)));
    const viewer = dialog.open && viewing && !viewerClosing && (viewerCollapsed || viewing.list !== sceneSearch?.list) ? {
      post:viewing.posts[viewing.index].id, time:viewing.playbackPosition?.(),
      information:informationOpen, collapsed:viewerCollapsed, docked:viewing.docked,
      originTab:viewing.originTab, sourceUnread:viewing.sourceUnread,
      continuation:continuation && { query:continuation.query, page:continuation.page, more:continuation.more,
        customOrder:continuation.customOrder },
      seriesId:viewing.series?.pool.id, related:viewing.related || viewing.docked ? viewing.posts.map(post => post.id) : null,
      zoom:viewing.resumeZoom ?? viewerZoom, scene:viewing.scene
    } : null;
    localStorage.setItem(sessionKey, JSON.stringify({
      tab, discoveryFeed, discoveryIntent, scene:sceneIntent(), historyMode, historyQuery, historyFilters, settingsPage,
      criteria, searchDraft, searchFilters, filterDraft, viewer, unread, positions, rating, lists:listState, accountScope:sourceRequestAccount()?.scope
    }));
  } catch {} // A blocked store or full quota must never interrupt the app.
}

function collectListPosts(name, list = lists[name], feed) {
  const distinct = new Map();
  if (name === 'browse') for (const item of filterImported()) distinct.set(item.id, item);
  for (const page of list.pages.values()) for (const item of page) {
    if (item.preview || item.sample || item.original || item.videoSources?.length) {
      distinct.set(name === 'discover' ? discoveryPostGroup(item) + ':' + item.id : item.id, item);
    }
  }
  list.posts = [...distinct.values()];
  if (name === 'discover' && list === lists.discover) {
    for (const key of feed ? [feed] : discoveryFeedOrder) discoveryRevisions[key]++;
  }
}

function restoreLists() {
  if (restoredSession?.rating !== rating || restoredSession.accountScope !== sourceRequestAccount()?.scope) return;
  for (const [name, list] of Object.entries(lists)) {
    const saved = restoredSession.lists?.[name];
    if (name === 'discover' && (list.page || sourceHandoff?.tab === 'discover' && !sourceHandoff.scene)) continue;
    if (!Array.isArray(saved?.pages) || (name === 'browse' && saved.search !== browseQuery()) ||
        (name === 'discover' && (saved.rankingSchema !== discoveryRankingSchema || !Array.isArray(saved.lanes)))) continue;
    for (const entry of saved.pages) {
      if (!Array.isArray(entry) || !Number.isSafeInteger(entry[0]) ||
          entry[0] < 1 || name !== 'discover' && entry[0] > 750 || !Array.isArray(entry[1])) continue;
      list.pages.set(entry[0], entry[1].map(item => {
        if (name !== 'discover') return localPost(item);
        const post = Array.isArray(item) && localPost(item[0]);
        return post ? { ...post, recommendation:item[1] } : null;
      }).filter(Boolean));
    }
    collectListPosts(name);
    if (!list.posts.length) { list.pages.clear(); continue; }
    list.search = saved.search;
    list.lanes = saved.lanes;
    list.discoveryPages = saved.discoveryPages;
    list.rejectedTags = saved.rejectedTags;
    list.themeAudit = saved.themeAudit;
    list.more = saved.more !== false;
    list.local = saved.local === true;
    if (Array.isArray(saved.stale)) list.stale = new Set(saved.stale.filter(page => list.pages.has(page)));
    list.retryAt = 0;
    list.page = Math.max(...list.pages.keys());
    if (Array.isArray(saved.order)) list.displayOrder = new Set(saved.order.filter(Number.isSafeInteger));
    if (name === 'discover') ensureTaxonomy().then(() => refreshResults('discover'));
  }
}

function getSetting(key, fallback) {
  try { return JSON.parse(localStorage.getItem('gallery.' + key + sourceSuffix)) ?? fallback; } catch { return fallback; }
}
function setSetting(key, value) {
  try {
    localStorage.setItem('gallery.' + key + sourceSuffix, JSON.stringify(value));
    return true;
  } catch {
    notify('无法保存设置');
    return false;
  }
}
function readTagRule(key) {
  const tags = getSetting(key, []);
  return new Set(Array.isArray(tags) ? tags.filter(validTag).map(tag => tag.toLowerCase()) : []);
}
function preferenceScores() { return profile(records.values(), ignoredTags, recommendation.canonical); }

function canonicalRules(tags) {
  return new Set([...tags].map(recommendation.canonical));
}

async function suggestTags(prefix, signal) {
  await ready;
  const { aliases, narrower } = recommendation.relatedTags(prefix);
  let direct;
  try { direct = await fetchTags(prefix, signal); }
  catch (error) {
    signal.throwIfAborted();
    if (error instanceof SourceAccountError || !aliases.length && !narrower.length) throw error;
    direct = [];
  }
  const gathered = new Map();
  const add = item => {
    const name = recommendation.canonical(item.name);
    if (!validTag(name) || gathered.has(name)) return;
    gathered.set(name, name === item.name ? item : { name, via:item.name, category:item.category, count:recommendation.tagCount(name) });
  };
  aliases.filter(item => item.via === prefix).forEach(add);
  direct.slice(0, 7).forEach(add);
  aliases.forEach(add);
  narrower.forEach(add);
  direct.slice(7).forEach(add);
  return [...gathered.values()].slice(0, 12);
}
function enabledSingleTags(tags) {
  const disabled = canonicalRules(disabledSingleTags);
  return new Set([...tags].filter(tag => !disabled.has(recommendation.canonical(tag))));
}

function hasExclusions() {
  return excludedTags.size > 0 || activeTagExpressions.length > 0;
}

function isExcluded(post) {
  if (matchesTags(post, excludedTags)) return true;
  if (!hasExclusions()) return false;
  if (!activeTagExpressions.length) {
    if (!taxonomyReady) return false;
    const canonical = canonicalRules(excludedTags);
    return Object.values(post.tags).some(group => group.some(tag => canonical.has(recommendation.canonical(tag))));
  }
  const postTags = canonicalRules(Object.values(post.tags).flat());
  const hasTag = tag => postTags.has(recommendation.canonical(tag));
  return [...excludedTags].some(hasTag) || activeTagExpressions.some(rule =>
    rule.match(hasTag) === (rule.mode === 'exclude'));
}
function notify(text) {
  const toast = dialog.open && !viewerCollapsed ? $('#viewer-toast') : $('#toast');
  $('#toast').textContent = '';
  $('#viewer-toast').textContent = '';
  toast.textContent = text;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { toast.textContent = ''; }, 3000);
}
function browseQuery() { return buildSearch(criteria, searchFilters); }
function siteLink() {
  const url = sourceURL('/posts');
  const tags = postSearchURL(browseQuery(), 1, rating).searchParams.get('tags');
  if (tags) url.searchParams.set('tags', tags);
  return url.href;
}
function allowed(post) { return rating === 'all' || post.rating === rating; }
function historyPosts() {
  return [...records.values()]
    .filter(item => historyMode === 'favorites' ? item.favorite : historyMode === 'hidden' ? item.hidden :
      historyMode === 'offline' ? offlineItem(item.id) : item.opens)
    .map(item => localPost(item.id) ?? item.post);
}

function matchesHistorySearch(post, terms) {
  if (!terms.length) return true;
  const raw = Object.values(post.tags ?? {}).flat().map(tag => tag.toLowerCase());
  const tags = taxonomyReady ? [...raw, ...raw.map(recommendation.canonical)] : raw;
  return terms.every(term => /^#?\d+$/.test(term)
    ? String(post.id) === term.replace(/^#/, '') || (!term.startsWith('#') && tags.some(tag => tag.includes(term)))
    : tags.some(tag => tag.includes(recommendation.canonical(term))));
}

function applyHistorySearch(input, immediate = false) {
  const value = input.value;
  input.form.querySelector('[data-action="history-search-clear"]').hidden = !value;
  if (historyQuery === value && !historySearchFrame) return;
  if (historySearchFrame) cancelAnimationFrame(historySearchFrame);
  historyQuery = value;
  delete positions['history:' + historyMode];
  if (pendingScroll === 'history:' + historyMode) pendingScroll = undefined;
  const refresh = () => {
    historySearchFrame = 0;
    const target = screens.history;
    const top = Math.min(target.scrollTop, 72);
    refreshResults('history');
    target.scrollTop = top;
    if (tab === 'history') syncPageChrome();
    scheduleSessionSave();
  };
  if (immediate) refresh();
  else historySearchFrame = requestAnimationFrame(refresh);
}

function displayPosts(name = tab) {
  if (name === 'history') {
    const terms = historyQuery.toLowerCase().trim().split(/\s+/).filter(Boolean);
    const { match, compare } = compileLocalPostSearch(buildSearch('', historyFilters), rating);
    return historyPosts().filter(post => match(post) && matchesHistorySearch(post, terms))
      .sort((a, b) => {
        const direction = historyFilters.order;
        if (direction === 'id_desc') return b.id - a.id;
        if (compare) return compare(a, b) || b.id - a.id;
        return (records.get(b.id)?.lastSeen ?? 0) - (records.get(a.id)?.lastSeen ?? 0);
      });
  }
  const list = lists[name];
  if (name === 'discover') return visibleDiscoveryPosts(activeSceneSearch()?.list.posts ?? discoveryPosts(list));
  const posts = browsePosts(list.posts.filter(post => !isExcluded(post)));
  const byId = new Map();
  for (const post of posts) {
    byId.set(post.id, post);
    list.displayOrder.add(post.id);
  }
  return [...list.displayOrder].map(id => byId.get(id)).filter(Boolean);
}

function browsePosts(posts) {
  if (unread && !recordsLoaded) return [];
  const candidates = posts.filter(post => allowed(post) && !records.get(post.id)?.hidden);
  if (!unread || !candidates.length) return candidates;
  const knownFiles = new Set(openedPosts.values());
  knownFiles.delete('');
  for (const record of records.values()) {
    if ((record.opens || record.hidden) && record.post.md5) knownFiles.add(record.post.md5);
  }
  return candidates.filter(post => !openedPosts.has(post.id) &&
    !records.get(post.id)?.opens && !knownFiles.has(post.md5));
}

function renderTabs() {
  if (!tabs.hasChildNodes()) {
    tabs.innerHTML = Object.entries(labels).map(([id, label]) =>
      '<button class="tab" data-tab="' + id + '">' + icon(id) + '<span>' + label + '</span>' +
      (id === 'settings' ? '<i class="dot" aria-label="新版已就绪" hidden></i>' : '') + '</button>').join('');
    updateTabProgress(tabOrder.indexOf(tab));
  }
  for (const button of tabs.children) {
    if (button.dataset.tab === tab) {
      button.setAttribute('aria-current', 'page');
    } else {
      button.removeAttribute('aria-current');
    }
  }
  tabs.querySelector('.dot').hidden = !update.ready;
}
function button(label, action, pressed) {
  return '<button class="pill" data-action="' + action + '"' +
    (pressed == null ? '' : ' aria-pressed="' + pressed + '"') + '>' + label + '</button>';
}
function searchForm(id, value, placeholder, filterAction, count, clearAction) {
  return '<form class="search" id="' + id + '" role="search"><div class="search-field">' +
    '<button type="submit" class="search-submit" aria-label="搜索">' + icon('search') + '</button>' +
    '<input class="input" name="tags" role="combobox" aria-autocomplete="list" aria-expanded="false" aria-controls="' + id +
    '-tag-list" aria-label="' + placeholder + '" placeholder="' + placeholder + '" value="' + escape(value) +
    '" autocomplete="off" autocapitalize="none" spellcheck="false" enterkeyhint="search">' +
    (clearAction ? '<button type="button" class="scene-search-clear" data-action="' + clearAction + '" aria-label="清空搜索"' +
      (value ? '' : ' hidden') + '>' + icon('close') + '</button>' : '') + '</div>' +
    '<button type="button" class="search-filter-trigger" data-action="' + filterAction + '" aria-label="' +
    filtersLabel(count) + '" aria-haspopup="dialog" data-active="' + Boolean(count) + '">' + icon('filters') + '</button>' +
    '<div class="tag-suggestions" hidden><div id="' + id + '-tag-list" role="listbox" aria-label="匹配标签"></div><p role="status"></p></div></form>';
}

function filtersLabel(count) {
  return '筛选与排序' + (count ? '，已应用 ' + count + ' 项' : '');
}

function filterChips(summaries) {
  return summaries.length ? '<div class="search-filter-summary" role="group" aria-label="已应用的条件">' +
    summaries.map(([label, key]) => '<button type="button" data-clear-filter="' + key +
      '" aria-label="移除' + escape(label) + '"><span>' + escape(label) + '</span>' + icon('close') + '</button>').join('') +
    '</div>' : '';
}

function browseControls() {
  const summaries = filterSummaries(searchFilters);
  return '<div class="browse-toolbar">' + searchForm('search', searchDraft, '搜索标签', 'search-filters', summaries.length) +
    '</div><div class="browse-filters"><div class="browse-options">' +
    button(icon('bookmark') + '已保存搜索', 'saved-searches') + button('仅未看', 'unread', unread) +
    filterChips(summaries) + '</div><span class="count" id="counter"></span></div>';
}

function categoryButton(label, action, active) {
  const text = escape(label);
  return '<button type="button" class="category-button" data-action="' + action + '" aria-pressed="' + active + '">' +
    '<span class="category-name"><span class="category-name-regular">' + text + '</span>' +
    '<span class="category-name-emphasis" aria-hidden="true">' + text + '</span></span></button>';
}

const categoryIndicator = '<span class="category-indicator" aria-hidden="true"></span>';

function historyControls() {
  const count = filterSummaries(historyFilters).length;
  return '<div class="history-toolbar"><div class="category-tabs category-tabs-playlists" role="group" aria-label="记录分类">' +
    historyModes.map(([mode, label]) => categoryButton(label, 'history-' + mode, historyMode === mode)).join('') +
    categoryIndicator + '</div><div class="browse-toolbar history-search-toolbar">' +
    searchForm('history-search', historyQuery, '搜索记录', 'history-search-filters', count, 'history-search-clear') +
    '</div></div><div class="category-panels"></div>';
}

function updateHistoryFilters() {
  const summaries = filterSummaries(historyFilters);
  const trigger = screens.history.querySelector('[data-action="history-search-filters"]');
  if (!trigger) return;
  trigger.dataset.active = String(summaries.length > 0);
  trigger.setAttribute('aria-label', filtersLabel(summaries.length));
  const row = activeCategoryPanel(screens.history)?.querySelector('.history-filter-summary');
  if (!row) return;
  const markup = filterChips(summaries);
  if (row._markup !== markup) {
    row._markup = markup;
    row.innerHTML = markup;
    row.hidden = !markup;
  }
}

function searchSelect(name, label, options, current) {
  return '<label class="search-filter-select"><span>' + label + '</span><span class="search-select-value"><select aria-label="' + label + '" name="' + name + '">' +
    Object.entries(options).map(([value, text]) => '<option value="' + value + '"' +
      (value === current ? ' selected' : '') + '>' + text + '</option>').join('') +
    '</select>' + icon('chevron') + '</span></label>';
}

function searchRangeInput(name, label, type, value) {
  return '<label><span>' + label + '</span><input name="' + name + '" type="' + type + '" value="' + escape(value) + '"' +
    (type === 'number' ? ' step="1" placeholder="不限"' :
      ' min="' + earliestMonth + '" max="' + latestMonth() + '" pattern="[0-9]{4}-(0[1-9]|1[0-2])" placeholder="YYYY-MM"') + '></label>';
}

function openSearchFilters(filters = searchFilters, scene = undefined) {
  sceneFilterTarget = scene;
  const { order, period, from, to, minimum, maximum } = filters;
  filterDialog.innerHTML = '<form class="search-filter-sheet" id="search-filters" novalidate>' +
    '<header class="search-filter-header"><h2 id="search-filter-title" tabindex="-1" autofocus>筛选与排序</h2>' +
    '<button type="button" class="icon-button" data-filter-action="close" aria-label="关闭">' + icon('close') + '</button></header>' +
    '<div class="search-filter-body">' +
    '<div class="search-filter-group">' + searchSelect('order', '排序', scene === 'history' ? historyOrders : scene ? { ...searchOrders, '':'推荐顺序' } : searchOrders, order) +
    searchSelect('period', '发布时间', searchDates, period) +
    '<div class="search-filter-range-panel" id="search-date-range"' + (period === 'custom' ? '' : ' hidden') + '>' +
    rangeControl('月份范围', '滑动选择开始月份', '滑动选择结束月份') + '<div class="search-filter-range">' +
    searchRangeInput('from', '开始月份', 'month', from) + searchRangeInput('to', '结束月份', 'month', to) + '</div></div></div>' +
    '<fieldset class="search-score-fields"><legend>评分范围</legend>' +
    rangeControl('评分区间', '滑动选择最低评分', '滑动选择最高评分') + '<div class="search-filter-range">' +
    searchRangeInput('minimum', '最低', 'number', minimum) + searchRangeInput('maximum', '最高', 'number', maximum) +
    '</div></fieldset><p class="search-filter-error" role="alert"></p></div>' +
    '<footer class="search-filter-footer"><button type="button" data-filter-action="reset">重置</button>' +
    '<button class="primary" type="submit">应用筛选</button></footer></form>';
  const { elements } = filterDialog.querySelector('form');
  refreshSearchRanges = [
    setupSearchRange(filterDialog.querySelector('#search-date-range'), [elements.from, elements.to], 'month'),
    setupSearchRange(filterDialog.querySelector('.search-score-fields'), [elements.minimum, elements.maximum], 'score')
  ];
  syncFilterViewport();
  filterDialog.showModal();
  scheduleSessionSave();
}

function readSavedSearches() {
  const entries = getSetting('savedSearches', []);
  return Array.isArray(entries) ? entries.filter(entry => typeof entry?.id === 'string' &&
    typeof entry.name === 'string' && typeof entry.query === 'string') : [];
}

function describeSavedSearch({ query, filters, unread }) {
  return [query, ...filterSummaries(restoreFilters(filters)).map(([label]) => label), unread ? '仅未看' : '']
    .filter(Boolean).join(' · ') || '全部帖子';
}

const savedActivity = new Map();
let savedActivityTask;
let savedActivityQueued = false;
let savedActivityKey;
let currentSavedUpdate;
let savedActivityAt = 0;

function savedActivityScope() {
  return rating + ':' + (sourceRequestAccount()?.scope ?? 'public');
}

function savedActivitySignature(entry) {
  return buildSearch(mapSearchTags(entry.query, recommendation.canonical), restoreFilters(entry.filters));
}

function savedUpdateLabel(state) {
  if (!state) return navigator.onLine === false ? '离线 · 待检查' : '待检查';
  if (state.error) return state.error;
  if (state.count) return state.count + (state.more ? '+ 条更新' : ' 条更新');
  return state.more ? '继续查看更新' : '暂无更新';
}

function refreshSavedActivityLabels() {
  if (!savedSearchDialog.open || savedActivityScope() !== savedActivityKey) return;
  for (const button of savedSearchDialog.querySelectorAll('[data-saved-action="updates"]')) {
    const state = savedActivity.get(button.dataset.savedId);
    button.textContent = savedUpdateLabel(state);
    button.disabled = !state?.query || (!state.count && !state.more);
  }
}

function saveActivityCursor(scope, id, cursor) {
  const all = getSetting('savedSearchActivity', {});
  const entries = all[scope] ?? {};
  if ((entries[id] ?? -1) >= cursor) return;
  setSetting('savedSearchActivity', { ...all, [scope]:{ ...entries, [id]:cursor } });
}

function unseenSavedUpdates(posts) {
  return posts.filter(post => !isExcluded(post) && !records.get(post.id)?.hidden &&
    !records.get(post.id)?.opens && !openedPosts.has(post.id));
}

function checkSavedActivity(force = false) {
  if (document.hidden || navigator.onLine === false || !readSavedSearches().length) return;
  const scope = savedActivityScope();
  if (savedActivityTask) {
    if (force) savedActivityQueued = true;
    return;
  }
  if (!force && scope === savedActivityKey && Date.now() - savedActivityAt < 120000) return;
  if (scope !== savedActivityKey) savedActivity.clear();
  savedActivityKey = scope;
  savedActivityAt = Date.now();
  const chosenRating = rating;
  savedActivityTask = (async () => {
    await ready;
    const known = getSetting('savedSearchActivity', {})[scope] ?? {};
    for (const entry of readSavedSearches()) {
      if (document.hidden || savedActivityScope() !== scope) break;
      const checkpoint = Number.isSafeInteger(known[entry.id]) ? known[entry.id] : null;
      const search = savedActivitySignature(entry);
      const query = savedSearchActivity(search, checkpoint);
      try {
        if (query === undefined) {
          savedActivity.set(entry.id, { error:'此 ID 条件暂不支持追更' });
        } else if (query === null) {
          savedActivity.set(entry.id, { count:0 });
        } else {
          const batch = await fetchPosts(query, 1, chosenRating, { limit:checkpoint === null ? 1 : 36, force });
          if (savedActivityScope() !== scope || !readSavedSearches().some(item => item.id === entry.id)) continue;
          if (batch.local || batch.stale) continue;
          const posts = batch.posts.filter(post => checkpoint === null || post.id > checkpoint);
          const latest = posts.reduce((id, post) => Math.max(id, post.id), checkpoint ?? 0);
          const count = checkpoint === null ? 0 : unseenSavedUpdates(posts).length;
          if (checkpoint === null || !batch.more && !count) saveActivityCursor(scope, entry.id, latest);
          savedActivity.set(entry.id, { count, posts, latest, query:checkpoint === null ? '' : query, more:checkpoint !== null && batch.more });
        }
      } catch {
        if (savedActivityScope() !== scope) break;
        if (!savedActivity.get(entry.id)?.query) savedActivity.set(entry.id, { error:'追更检查失败' });
      }
      refreshSavedActivityLabels();
    }
  })().finally(() => {
    savedActivityTask = undefined;
    const queued = savedActivityQueued;
    savedActivityQueued = false;
    if (queued || savedActivityScope() !== scope) checkSavedActivity(queued);
  });
}

function finishSavedActivity(list) {
  const watch = currentSavedUpdate;
  if (!watch || list !== lists.browse || list.search !== watch.query || savedActivityScope() !== watch.scope) return;
  const state = savedActivity.get(watch.id);
  if (state?.posts) state.count = unseenSavedUpdates(state.posts).length;
  const posts = [...list.pages.values()].flat();
  if (list.more || list.error || list.stale.size || list.local || !list.page || unseenSavedUpdates(posts).length) return;
  const latest = posts.reduce((id, post) => Math.max(id, post.id), watch.latest);
  saveActivityCursor(watch.scope, watch.id, latest);
  savedActivity.set(watch.id, { count:0 });
  currentSavedUpdate = undefined;
}

function renderSavedSearches() {
  const entries = readSavedSearches();
  const current = { query:criteria, filters:searchFilters, unread };
  const summary = describeSavedSearch(current);
  savedSearchDialog.innerHTML = '<div class="search-filter-sheet saved-search-sheet">' +
    '<header class="search-filter-header"><h2 id="saved-search-title" tabindex="-1" autofocus>已保存搜索</h2>' +
    '<div class="saved-search-actions"><button type="button" class="icon-button" data-saved-action="refresh" aria-label="检查新帖">' +
      icon('update') + '</button><button type="button" class="icon-button" data-saved-action="close" aria-label="关闭">' + icon('close') + '</button></div></header>' +
    '<div class="search-filter-body">' + (entries.length ? '<ul class="saved-search-list">' +
      entries.map(entry => '<li><button type="button" class="saved-search-entry" data-saved-action="apply" data-saved-id="' +
        escape(entry.id) + '"><span>' + escape(entry.name) + '</span><small>' + escape(describeSavedSearch(entry)) + '</small></button>' +
        '<button type="button" class="pill saved-search-update" data-saved-action="updates" data-saved-id="' + escape(entry.id) +
        '" disabled>待检查</button>' +
        '<button type="button" class="saved-search-remove icon-button" data-saved-action="remove" data-saved-id="' +
        escape(entry.id) + '" aria-label="移除 ' + escape(entry.name) + '">' + icon('close') + '</button></li>').join('') + '</ul>' :
      '<p class="saved-search-empty sub">暂无已保存的搜索</p>') + '</div>' +
    '<form class="saved-search-form"><div><label for="saved-search-name">保存当前搜索</label>' +
    '<p class="sub">' + escape(summary) + '</p></div><div class="saved-search-input">' +
    '<input class="input" id="saved-search-name" name="name" maxlength="48" placeholder="名称（可选）" autocomplete="off">' +
    '<button class="primary" type="submit">保存</button></div></form></div>';
}

function syncFilterViewport() {
  const viewport = window.visualViewport;
  if (!viewport) return;
  for (const sheet of [filterDialog, savedSearchDialog, recommendationDialog, tagRuleDialog]) {
    sheet.style.setProperty('--filter-viewport', viewport.height + 'px');
    sheet.style.setProperty('--filter-inset', Math.max(0, window.innerHeight - viewport.height - viewport.offsetTop) + 'px');
  }
}

function clearSearchFilter(key) {
  const reset = { order: { order: '' }, date: { period: '', from: '', to: '' }, score: { minimum: '', maximum: '' } }[key];
  if (!reset) return;
  if (tab === 'history') {
    historyFilters = { ...historyFilters, ...reset };
    applyHistoryFilters();
    return;
  }
  searchFilters = { ...searchFilters, ...reset };
  submitSearch($('#search').elements.tags.value);
  const activeConditions = screen.querySelectorAll('[data-clear-filter]');
  const focus = activeConditions[0] ?? screen.querySelector('.search-filter-trigger');
  focus?.focus({ preventScroll:true });
}

function applyHistoryFilters() {
  refreshResults('history');
  screens.history.scrollTop = Math.min(screens.history.scrollTop, 72);
  syncPageChrome();
  screens.history.querySelector('[data-action="history-search-filters"]')?.focus({ preventScroll:true });
  scheduleSessionSave();
}

function applySearchFilters(form) {
  const next = Object.fromEntries(new FormData(form));
  const custom = next.period === 'custom';
  const error = form.querySelector('.search-filter-error');
  if (custom && !next.from && !next.to) {
    error.textContent = '请选择开始或结束月份';
    form.elements.from.focus();
    return;
  }
  if (custom) {
    const invalid = ['from', 'to'].find(key => next[key] &&
      (!isMonth(next[key]) || next[key] < earliestMonth || next[key] > latestMonth()));
    if (invalid) {
      error.textContent = '请输入有效的月份（YYYY-MM）';
      form.elements[invalid].focus();
      return;
    }
  }
  if (custom && next.from && next.to && next.from > next.to) {
    error.textContent = '结束月份不能早于开始月份';
    form.elements.to.focus();
    return;
  }
  if (!custom) next.from = next.to = '';
  for (const key of ['minimum', 'maximum']) {
    if (form.elements[key].validity.badInput) {
      error.textContent = '请输入有效的整数评分';
      form.elements[key].focus();
      return;
    }
    if (next[key] === '') continue;
    const value = Number(next[key]);
    if (!Number.isSafeInteger(value) || value < -2147483648 || value > 2147483647) {
      error.textContent = '请输入有效的整数评分';
      form.elements[key].focus();
      return;
    }
    next[key] = String(value);
  }
  if (next.minimum !== '' && next.maximum !== '' && Number(next.minimum) > Number(next.maximum)) {
    error.textContent = '最高评分不能低于最低评分';
    form.elements.maximum.focus();
    return;
  }
  const scoped = sceneFilterTarget;
  if (scoped === 'history') {
    historyFilters = next;
    filterDialog.close();
    applyHistoryFilters();
    return;
  }
  if (scoped && scoped !== sceneSearch) { filterDialog.close(); return; }
  const fields = new Set([...controlledFields(next), ...controlledFields(scoped ? scoped.filters : searchFilters)]);
  const search = scoped ? activeCategoryPanel(screens.discover)?.querySelector('#scene-search') : $('#search');
  const query = withoutMetatags(search.elements.tags.value, [...fields]);
  if (scoped) {
    filterDialog.close();
    submitSceneSearch(query, next);
    activeCategoryPanel(screens.discover)?.querySelector('[data-action="scene-search-filters"]')?.focus({ preventScroll:true });
    return;
  }
  searchFilters = next;
  filterDialog.close();
  submitSearch(query);
  screen.querySelector('.search-filter-trigger')?.focus({ preventScroll:true });
}

function syncPageChrome() {
  const progress = Math.min(1, Math.max(0, screen.scrollTop) / 72);
  const value = chromeReducedMotion.matches ? 0 : progress;
  screen.style.setProperty('--chrome-progress', value);
  if (tab === 'discover' && expandedScene) {
    activeCategoryPanel(screen)?.querySelector('.scene-search-toolbar')?.style.setProperty('--search-progress', value);
    const sceneProgress = Math.min(1, Math.max(0, (screen.scrollTop - 12) / 42));
    screen.style.setProperty('--scene-title-progress', chromeReducedMotion.matches ? Number(sceneProgress >= .5) : sceneProgress);
  }
  chromeProgress.set(value);
  if (chromeReducedMotion.matches) dockChrome.jump(value);
  else if (value !== dockTarget) {
    if (dockTransition) dockChrome.set(value);
    else dockChrome.jump(value);
  }
  dockTarget = value;
  if (tab === 'history') historyCategoryTabs?.syncChrome(value);
  if (tab === 'discover') discoveryCategoryTabs?.syncChrome(value);
}

function updateSearchChrome() {
  const target = tab === 'browse' ? browseToolbar : tab === 'history' ? screen.querySelector('.history-search-toolbar') : null;
  const progress = chromeProgress.get() * (1 - searchFocus.get());
  target?.style.setProperty('--search-progress', progress);
}

function setSearchFocus(focused) {
  searchFocusAnimation?.stop();
  const target = Number(focused);
  if (chromeReducedMotion.matches) searchFocus.jump(target);
  else searchFocusAnimation = animate(searchFocus, target, { type:'tween', duration:.18, ease:'easeOut' });
}

function mountScreen(name, target) {
  if (name === 'settings') return renderSettings(target);
  const controls = name === 'browse' ? browseControls()
    : name === 'history' ? historyControls()
    : '';
  if (name === 'history') historyCategoryTabs?.dispose();
  if (name === 'discover') {
    discoveryCategoryTabs?.dispose();
    discoveryCategoryTabs = undefined;
  }
  target.innerHTML = '<article class="page ' + name + '-page">' +
    controls + (name === 'history' ? '' : '<div class="page-results" aria-live="polite"></div>') + '</article>';
  renderPageHeader(name, target);
  if (name === 'history') {
    historyCategoryTabs = mountCategoryTabs(target.querySelector('.category-tabs'), chromeReducedMotion);
    disposeHistorySuggestions?.();
    const form = target.querySelector('#history-search');
    disposeHistorySuggestions = setupTagSuggestions(form, {
      fetchTags:async (prefix, signal) => {
        await ready;
        signal.throwIfAborted();
        return localTags(prefix, [], historyPosts().filter(allowed));
      },
      escape, icon, onComplete:() => applyHistorySearch(form.elements.tags)
    });
  }
}

function connectBrowseSearch() {
  if (!browseToolbar || disposeTagSuggestions) return;
  const disposeSuggestions = setupTagSuggestions($('#search'), {
    fetchTags:suggestTags, escape, icon,
    onComplete:rememberSearchDraft
  });
  const options = screens.browse.querySelector('.browse-options');
  const updateOverflow = () => {
    options.classList.toggle('more-before', options.scrollLeft > 1);
    options.classList.toggle('more-after', options.scrollWidth - options.clientWidth - options.scrollLeft > 1);
  };
  const observer = new ResizeObserver(updateOverflow);
  observer.observe(options);
  options.addEventListener('scroll', updateOverflow, { passive:true });
  updateOverflow();
  disposeTagSuggestions = () => {
    disposeSuggestions();
    observer.disconnect();
    options.removeEventListener('scroll', updateOverflow);
  };
}

function render() {
  if (tab === 'browse') {
    disposeTagSuggestions?.();
    disposeTagSuggestions = undefined;
    searchFocusAnimation?.stop();
    searchFocus.jump(0);
  }
  if (tagMenu && screen.contains(tagMenu.anchor)) closeTagMenu();
  cancelTagPress();
  disconnectPagination();
  if (tab === 'discover') pauseExposure();
  for (const tile of screen.querySelectorAll('.tile')) {
    thumbObserver?.unobserve(tile);
    thumbQueue.delete(tile);
    thumbRetries.delete(tile);
    releaseThumbnail(tile);
  }
  mountScreen(tab, screen);
  if (tab === 'browse') {
    browseToolbar = screen.querySelector('.browse-toolbar');
    connectBrowseSearch();
  }
  refreshResults();
  renderTabs();
  restoreScroll();
  updateSearchChrome();
  scheduleSessionSave();
}

function updatePanel() {
  const value = $('#settings-value-update');
  if (value) value.innerHTML = update.ready ? '<i class="dot" aria-hidden="true"></i> 待安装' :
    ['checking','download'].includes(update.status) ? '正在准备…' : update.build?.slice(0,8) || '';
  const panel = $('#update-panel');
  if (!panel) return;
  const titles = { idle:'等待检查', checking:'正在检查', download:update.detail,
    ready:update.reloadRequired ? '版本已切换' : '新版已就绪', current:'已是最新版本', offline:'当前离线',
    error:'更新操作失败', unsupported:'此浏览器不支持应用更新', applying:'正在安装' };
  const busy = ['checking','download','unsupported','applying'].includes(update.status);
  const buildLabel = escape(update.build?.slice(0,8) || '—');
  const progress = update.progress;
  const source = update.source;
  const sourceDetail = source ? 'ZIP · ' + formatBytes(source.size) : update.status === 'offline' ? '联网后保存' :
    update.status === 'error' ? '重新检查更新后再试' : update.status === 'unsupported' ? '本机保存不可用' : '正在保存…';
  const status = '<div class="settings-row update-status" role="status"><span>' + escape(titles[update.status] || '') +
    '</span>' + (update.ready ? '<span class="value">' + escape(update.ready.slice(0,8)) + '</span>' : '') + '</div>';
  const detail = update.detail && update.status !== 'download' ? '<p class="update-detail">' + escape(update.detail) + '</p>' : '';
  const meter = progress ? '<div class="update-progress"><progress value="' + progress[0] + '" max="' + progress[1] +
    '" aria-label="版本文件下载进度"></progress><span>' + progress[0] + ' / ' + progress[1] + '</span></div>' : '';
  const blocks = update.status === 'download' ? (update.parts ?? []).map(part =>
    '<div class="update-part"><div class="update-part-heading"><strong>' + escape(part.name) + '</strong><span>' +
    part.done + ' / ' + part.total + ' 块</span></div><progress value="' + part.received + '" max="' + part.size +
    '" aria-label="' + escape(part.name) + '分块下载"></progress><small>' + formatBytes(part.received) + ' / ' +
    formatBytes(part.size) + '</small></div>').join('') : '';
  const action = busy ? '' : update.ready ? settingsAction(update.reloadRequired ? '重新打开应用' : '安装新版','apply') :
    settingsAction('检查更新','check');
  const sourceRow = (source ? '<a class="settings-entry source-entry" href="' + escape(source.url) +
    '" download="e6viewer-source-' + buildLabel + '.zip">' : '<div class="settings-entry source-entry">') +
    '<span class="settings-entry-icon">' + icon('code') + '</span><span class="source-entry-copy"><span>导出当前版本源码</span>' +
    '<span class="source-entry-detail">' + escape(sourceDetail) + '</span></span>' +
    (source ? '<span class="source-download">' + icon('download') + '</span></a>' : '</div>');
  const html = '<div class="update-identity"><span class="update-app-icon" aria-hidden="true"></span><div><h2>e6viewer</h2>' +
    '<p>当前版本 <span>' + buildLabel + '</span></p></div></div>' +
    settingsGroup('更新状态', status + detail + meter + blocks + action,
      '联网后自动下载新版和源码包。下载完成后，可在这里安装。') +
    settingsGroup('e621 标签数据', tagSnapshotRows(), '每天首次打开时检查。三张表全部就绪后一起切换，快照日期取其中最新日期。') +
    settingsGroup('源码', sourceRow, source ? 'ZIP 包含 Git 提交历史，已保存到本机，可离线导出。' : '');
  updateSettingsPanel(panel, html);
}

function tagSnapshotRows() {
  const {date,message,busy,progress} = snapshotState;
  let rows = '<div class="settings-row"><span>本机快照</span><span class="value">' +
    escape(date === 'imported' ? '已从文件导入' : date || '尚未下载') + '</span></div><p class="update-detail" role="status">' + escape(message) + '</p>';
  if (progress?.table) {
    const {index,received,total,rows:count,blocks} = progress;
    rows += '<div class="update-part"><div class="update-part-heading"><strong>' + escape(progress.table) +
      '</strong><span>' + (index+1) + ' / 3' + (blocks ? ' · '+blocks.done+' / '+blocks.total+' 块' : '') + '</span></div><progress aria-label="标签数据下载进度" ' +
      (total ? 'value="'+received+'" max="'+total+'"' : '') + '></progress><small>' +
      formatBytes(received) + (total?' / '+formatBytes(total):'') + (count?' · '+count+' 条':'')+'</small></div>';
  }
  if (!busy) {
    rows += settingsAction('检查标签数据','tag-sync');
    rows += '<a class="settings-row settings-action" target="_blank" rel="noopener noreferrer" ' +
      'href="https://e621.net/db_export/">打开 e621 数据发布页</a>' +
      '<p class="update-detail">下载标签别名、蕴涵关系和 Wiki 三份文件后，一起导入。</p>';
    rows += settingsAction('导入本机快照','tag-import');
  }
  return rows;
}

function tagRuleButtons(tag) {
  const name = recommendation.canonical(tag);
  return Object.entries(tagRules).map(([key, rule]) =>
    '<button class="pill" data-tag-rule="' + key + '" aria-pressed="' +
    canonicalRules(key === 'excludedTags' ? excludedTags : ignoredTags).has(name) + '">' + rule.label + '</button>').join('');
}

function tagRuleToolsMarkup() {
  return '<div class="tag-rule-tools"><button type="button" class="settings-back tag-rule-more" data-action="tag-rules-menu" ' +
    'aria-label="标签规则操作" aria-expanded="false" aria-controls="tag-rule-menu">' + icon('more') + '</button>' +
    '<button type="button" class="tag-rules-done" data-action="tag-rules-done" hidden>完成</button>' +
    '<div id="tag-rule-menu" class="tag-rule-menu" hidden>' +
    '<button type="button" data-action="tag-rule-add-single">' + icon('add') + '新增单标签</button>' +
    '<button type="button" data-action="tag-rule-add-expression">' + icon('code') + '新增自定义规则</button>' +
    '<button type="button" data-action="tag-rules-edit">' + icon('edit') + '编辑规则</button></div></div>';
}

function showTagRulesMenu(show, focus = false) {
  const menu = $('#tag-rule-menu');
  if (!menu || !show && menu.hidden && !focus) return;
  const trigger = $('[data-action="tag-rules-menu"]');
  menu.hidden = !show;
  trigger.setAttribute('aria-expanded', String(show));
  if (show) menu.querySelector('[data-action="tag-rules-edit"]').disabled = !singleTags().length && !tagExpressions.length;
  if (focus) (show ? menu.querySelector('button') : trigger).focus({ preventScroll:true });
}

function setTagRulesEditing(editing, focus = false) {
  showTagRulesMenu(false);
  if (editingTagRules === editing) return;
  editingTagRules = editing;
  const trigger = $('[data-action="tag-rules-menu"]');
  const done = $('[data-action="tag-rules-done"]');
  trigger.hidden = editing;
  done.hidden = !editing;
  renderTagRules();
  renderTagExpressions();
  if (focus) (editing ? done : trigger).focus({ preventScroll:true });
}

function singleTags() {
  return [...canonicalRules(Object.values(tagRules).flatMap(rule => [...rule.tags]))].sort((a, b) => a.localeCompare(b));
}

function tagRuleRow(name, detail, kind, id, muted = false) {
  return '<div class="row tag-rule-row"><div class="tag-rule-label"><span>' + escape(name) +
    '</span><small' + (muted ? ' class="tag-rule-paused"' : '') + '>' + escape(detail) + '</small></div>' +
    (editingTagRules ? '<div class="tag-rule-actions"><button type="button" class="pill" data-action="tag-rule-edit" ' +
      'data-rule-kind="' + kind + '" data-rule-id="' + escape(id) + '" aria-label="' + escape('编辑 ' + name) + '">编辑</button>' +
      '<button type="button" class="pill settings-danger" data-action="tag-rule-delete" data-rule-kind="' + kind +
      '" data-rule-id="' + escape(id) + '" aria-label="' + escape('删除 ' + name) + '">删除</button></div>' : '') + '</div>';
}

function renderTagRules() {
  const panel = $('#tag-rules');
  if (!panel) return;
  const tags = singleTags();
  const disabled = canonicalRules(disabledSingleTags);
  const actionsByTag = Object.values(tagRules).map(rule => ({ tags:canonicalRules(rule.tags), label:rule.label }));
  panel.innerHTML = tags.length ? tags.map(tag => {
    const actions = actionsByTag.filter(rule => rule.tags.has(tag)).map(rule => rule.label);
    const paused = disabled.has(tag);
    if (paused) actions.unshift('不启用');
    return tagRuleRow(tag, actions.join(' · '), 'single', tag, paused);
  }).join('') : '<div class="row"><p class="sub">暂无单标签规则</p></div>';
}

function renderTagExpressions() {
  const panel = $('#tag-expressions');
  if (!panel) return;
  panel.innerHTML = tagExpressions.length ? tagExpressions.map(rule =>
    tagRuleRow(rule.expression, tagExpressionModes[rule.mode], 'expression', rule.key, rule.mode === 'disabled')).join('') :
    '<div class="row"><p class="sub">暂无自定义规则</p></div>';
}

function sameTags(a, b) {
  return a.size === b.size && [...a].every(tag => b.has(tag));
}

function refreshTagRuleFilters(reopenDiscovery) {
  for (const list of Object.values(lists)) list.tagFillPages = 0;
  if (reopenDiscovery) {
    // Previous filters may have discarded recommendation candidates.
    lists.discover.discoveryDays = {};
    discoveryAttempts.clear();
  }
  updateViewerNavigation();
  for (const name of ['browse', 'discover']) refreshResults(name);
}

function syncSingleTagRules() {
  let changed = false;
  for (const [key, rule] of Object.entries(tagRules)) {
    const next = readTagRule(key);
    changed ||= !sameTags(next, rule.tags);
    rule.tags = next;
  }
  const disabled = readTagRule(disabledTagSetting);
  changed ||= !sameTags(disabled, disabledSingleTags);
  if (!changed) return;
  disabledSingleTags = disabled;
  viewRulesRevision++;
  const nextIgnored = enabledSingleTags(tagRules.ignoredTags.tags);
  const nextExcluded = enabledSingleTags(tagRules.excludedTags.tags);
  const changedIgnored = !sameTags(nextIgnored, ignoredTags);
  const changedExcluded = !sameTags(nextExcluded, excludedTags);
  ignoredTags = nextIgnored;
  excludedTags = nextExcluded;
  if (changedIgnored) {
    recommendationVersion++;
    reset('discover');
    if (tab === 'discover') {
      updateViewerReasons();
      load('discover');
    } else if (tab === 'history' && !viewerActive()) refreshResults('history');
  }
  if (changedExcluded) refreshTagRuleFilters(true);
  renderTagRules();
  if (tab === 'settings' && !settingsPage) renderSettings();
}

function syncTagExpressions() {
  const next = readTagExpressions(getSetting(tagExpressionSetting, []));
  if (JSON.stringify(next.map(tagExpressionData)) === JSON.stringify(tagExpressions.map(tagExpressionData))) return;
  const hadActive = activeTagExpressions.length > 0;
  tagExpressions = next;
  activeTagExpressions = next.filter(rule => rule.mode !== 'disabled');
  viewRulesRevision++;
  refreshTagRuleFilters(hadActive);
  renderTagExpressions();
  if (tab === 'settings' && !settingsPage) renderSettings();
}

function saveTagExpressions(next) {
  if (!setSetting(tagExpressionSetting, next.map(tagExpressionData))) return false;
  syncTagExpressions();
  recordChannel?.postMessage({ tagExpressionsChanged:true });
  return true;
}

function storedSingleRules() {
  return Object.fromEntries([...Object.keys(tagRules), disabledTagSetting].map(key => [key, canonicalRules(readTagRule(key))]));
}

function saveSingleTagRules(next) {
  const applied = [];
  try {
    for (const [key, tags] of Object.entries(next)) {
      const storageKey = 'gallery.' + key + sourceSuffix;
      const previous = localStorage.getItem(storageKey);
      if (sameTags(tags, canonicalRules(readTagRule(key)))) continue;
      localStorage.setItem(storageKey, JSON.stringify([...tags]));
      applied.push({ storageKey, previous });
    }
  } catch {
    for (const { storageKey, previous } of applied.reverse()) {
      try {
        if (previous === null) localStorage.removeItem(storageKey);
        else localStorage.setItem(storageKey, previous);
      } catch {}
    }
    return false;
  }
  syncSingleTagRules();
  recordChannel?.postMessage({ singleTagRulesChanged:true });
  return true;
}

function toggleTagRule(key, tag) {
  if (!Object.hasOwn(tagRules, key) || !validTag(tag)) return false;
  const name = recommendation.canonical(tag);
  const next = storedSingleRules();
  if (next[key].has(name) && !next[disabledTagSetting].has(name)) {
    next[key].delete(name);
  } else {
    next[key].add(name);
    next[disabledTagSetting].delete(name);
  }
  return saveSingleTagRules(next);
}

function showTagRuleError(message = '', field = false) {
  const error = tagRuleDialog.querySelector('#tag-rule-error');
  error.hidden = !message;
  if (error.textContent !== message) error.textContent = message;
  tagRuleDialog.querySelector('input[name="tags"]').setAttribute('aria-invalid', String(Boolean(message) && field));
}

function activeSingleTag({ value, selectionStart, selectionEnd }) {
  const start = value.length - value.trimStart().length;
  const end = value.trimEnd().length;
  if (selectionStart !== selectionEnd || selectionStart <= start || selectionStart > end) return null;
  const term = value.slice(start, selectionStart).toLowerCase();
  return validTag(value.trim()) ? { start, end, term } : null;
}

function openTagRuleEditor(kind, id) {
  const existing = kind === 'expression' ? tagExpressions.find(rule => rule.key === id) : singleTags().find(tag => tag === id);
  if (id && !existing) return;
  const expression = kind === 'expression';
  const label = expression ? '规则表达式' : '标签';
  const title = (id ? '编辑' : '新增') + (expression ? '自定义规则' : '单标签');
  const initial = expression ? existing?.expression ?? '' : existing ?? '';
  const paused = !expression && canonicalRules(disabledSingleTags).has(id);
  const choices = expression
    ? '<fieldset class="tag-rule-mode"><legend>状态</legend><div class="tag-rule-segments">' +
      Object.entries(tagExpressionModes).map(([mode, name]) =>
        '<label><input type="radio" name="mode" value="' + mode + '"' + ((existing?.mode ?? 'exclude') === mode ? ' checked' : '') +
        '><span>' + name + '</span></label>').join('') + '</div></fieldset>'
    : '<fieldset class="tag-rule-switches"><legend>应用到</legend>' + Object.entries(tagRules).map(([key, rule]) =>
        '<label><span>' + rule.label + '</span><input type="checkbox" name="' + key + '"' +
        ((id ? canonicalRules(rule.tags).has(id) : key === 'excludedTags') ? ' checked' : '') + '></label>').join('') +
        '</fieldset><label class="tag-rule-enabled"><span>启用规则</span><input type="checkbox" role="switch" name="enabled"' +
        (paused ? '' : ' checked') + '></label>';
  tagRuleDialog.innerHTML = '<form class="search-filter-sheet tag-rule-editor" novalidate>' +
    '<header class="search-filter-header"><h2 id="tag-rule-title" tabindex="-1" autofocus>' + title + '</h2>' +
    '<button type="button" class="icon-button" data-rule-editor-close aria-label="关闭">' + icon('close') + '</button></header>' +
    '<div class="search-filter-body"><label class="tag-rule-input"><span>' + label + '</span>' +
    (expression ? '<span class="tag-rule-expression"><span class="tag-rule-syntax" aria-hidden="true"></span>' : '') +
    '<input class="input" name="tags" role="combobox" aria-autocomplete="list" aria-expanded="false" ' +
    'aria-controls="tag-rule-options" aria-describedby="tag-rule-error' + (expression ? ' tag-rule-hint' : '') + '" ' +
    'placeholder="' + (expression ? '例如 male 且 solo' : '输入标签') + '" value="' + escape(initial) +
    '" autocomplete="off" autocapitalize="none" spellcheck="false" enterkeyhint="done" maxlength="' +
    (expression ? maxTagExpressionLength : 128) + '">' + (expression ? '</span>' : '') + '</label>' +
    '<p id="tag-rule-error" role="status" hidden></p>' +
    '<div class="tag-suggestions" hidden><div id="tag-rule-options" role="listbox" aria-label="匹配标签"></div><p role="status"></p></div>' + choices +
    (expression ? '<p class="sub" id="tag-rule-hint">支持 且、或、非、括号，也可用 &amp;&amp;、||、!。含括号的标签用双引号包住。</p>' : '') +
    '</div><footer class="tag-rule-footer"><button type="submit" class="primary">' + (id ? '保存修改' : '添加规则') +
    '</button></footer></form>';
  tagRuleEditor = { kind, id };
  const form = tagRuleDialog.querySelector('form');
  disposeRuleSuggestions = setupTagSuggestions(form, {
    fetchTags: suggestTags, escape, icon,
    findTag: expression ? activeExpressionTag : activeSingleTag,
    formatTag: expression ? formatExpressionTag : name => name,
    failureMessage: '暂时无法联想标签，可直接输入',
    onComplete: () => checkTagRuleDraft(form)
  });
  if (expression) {
    const input = form.elements.tags;
    const mirror = form.querySelector('.tag-rule-syntax');
    const syncScroll = () => { mirror.scrollLeft = input.scrollLeft; };
    for (const event of ['scroll', 'keyup', 'click', 'select']) input.addEventListener(event, syncScroll);
  }
  checkTagRuleDraft(form);
  syncFilterViewport();
  tagRuleDialog.showModal();
}

function highlightTagExpression(form, span) {
  const mirror = form.querySelector('.tag-rule-syntax');
  if (!mirror) return;
  const input = form.elements.tags;
  mirror.innerHTML = tagExpressionSpans(input.value).map(token => {
    const marked = span && token.start < span.end && token.end > span.start;
    return '<span class="syntax-' + token.kind + (marked ? ' syntax-error' : '') + '">' + escape(token.text) + '</span>';
  }).join('');
  mirror.scrollLeft = input.scrollLeft;
  requestAnimationFrame(() => { mirror.scrollLeft = input.scrollLeft; });
}

function tagRuleDraft(form) {
  const { kind, id } = tagRuleEditor;
  const input = form.elements.tags;
  if (kind === 'expression') {
    let rule;
    try { rule = compileTagExpression(input.value, form.elements.mode.value); }
    catch (error) { return { error:error.message, field:true, span:error.span }; }
    const next = readTagExpressions(getSetting(tagExpressionSetting, []));
    const index = next.findIndex(item => item.key === id);
    if (id && index < 0) return { error:'此规则已变更，请重新编辑' };
    if (next.some((item, offset) => offset !== index && item.key === rule.key)) {
      return { error:'这条规则已经存在', field:true };
    }
    if (index < 0) next.push(rule);
    else next[index] = rule;
    return { next };
  }

  const value = input.value.trim();
  if (!validTag(value)) {
    return { error:value ? '请输入一个标签。多标签条件可在自定义规则中设置。' : '请输入标签',
      field:true };
  }
  const name = recommendation.canonical(value);
  const next = storedSingleRules();
  const keys = Object.keys(tagRules);
  const original = id && recommendation.canonical(id);
  if (original && !keys.some(key => next[key].has(original))) return { error:'此规则已变更，请重新编辑' };
  if (name !== original && keys.some(key => next[key].has(name))) return { error:'这个标签已有规则', field:true };
  if (!keys.some(key => form.elements[key].checked)) return { error:'至少选择一项规则用途' };
  for (const key of keys) {
    if (original) next[key].delete(original);
    if (form.elements[key].checked) next[key].add(name);
  }
  if (original) next[disabledTagSetting].delete(original);
  if (!form.elements.enabled.checked) next[disabledTagSetting].add(name);
  return { next };
}

function checkTagRuleDraft(form, { submitted = false, composing = false } = {}) {
  const value = form.elements.tags.value;
  const result = composing || !submitted && !value.trim() ? {} : tagRuleDraft(form);
  highlightTagExpression(form, result.span);
  showTagRuleError(result.error, result.field);
  return result;
}

function updateTagRuleEditor(form) {
  if (!tagRuleEditor) return;
  const { next } = checkTagRuleDraft(form, { submitted:true });
  if (!next) return;
  const { kind, id } = tagRuleEditor;
  const saved = kind === 'expression' ? saveTagExpressions(next) : saveSingleTagRules(next);
  if (!saved) return showTagRuleError('无法保存规则');
  tagRuleDialog.close();
  notify(id ? '已更新规则' : '已添加规则');
}

function deleteTagRule(kind, id) {
  let saved;
  if (kind === 'expression') {
    const next = readTagExpressions(getSetting(tagExpressionSetting, [])).filter(rule => rule.key !== id);
    saved = saveTagExpressions(next);
  } else {
    const next = storedSingleRules();
    const name = recommendation.canonical(id);
    for (const tags of Object.values(next)) tags.delete(name);
    saved = saveSingleTagRules(next);
  }
  notify(saved ? '已删除规则' : '无法删除规则');
  if (saved) $('[data-action="tag-rules-done"]')?.focus({ preventScroll:true });
}

function tagButton(tag, content = escape(tag.replaceAll('_', ' ')), className = '') {
  return '<button type="button" class="' + className + '" data-tag="' + escape(tag) +
    '" aria-haspopup="dialog" aria-expanded="false" aria-controls="tag-menu">' + content + '</button>';
}

function historyStats() {
  const seen = [...records.values()].filter(item => item.opens);
  const duration = seen.reduce((total, item) => total + (item.time || 0), 0);
  const favoriteCount = [...records.values()].filter(item => item.favorite).length;
  const stats = [[seen.length,'已看帖子'],[favoriteCount,'本机收藏'],
    [duration >= 60 ? Math.round(duration / 60) + ' 分' : Math.round(duration) + ' 秒','前台停留']];
  return '<dl class="history-stats">' + stats.map(([value,label]) =>
    '<div><dt>' + label + '</dt><dd>' + value + '</dd></div>').join('') + '</dl>';
}

function updateHistoryInsights(panel) {
  if (!panel) return;
  if (!panel.hasChildNodes()) {
    panel.innerHTML = '<div class="history-statistics"></div>' +
      '<details class="history-interests"' + (historyInterestsOpen ? ' open' : '') + '>' +
      '<summary>' + icon('tag') + '<span>兴趣标签</span>' + icon('chevron') + '</summary>' +
      '<div class="history-interest-content"></div></details>';
    const details = panel.querySelector('details');
    details.addEventListener('toggle', () => { historyInterestsOpen = details.open; });
  }
  const statistics = panel.querySelector('.history-statistics');
  const stats = historyStats();
  if (statistics._markup !== stats) {
    statistics.innerHTML = stats;
    statistics._markup = stats;
  }
  const content = panel.querySelector('.history-interest-content');
  const top = [...preferenceScores()].filter(([,score]) => score > .1).sort((a,b) => b[1]-a[1]).slice(0,6);
  const markup = top.length ? top.map(([tag, score]) => tagButton(tag,
    '<span>' + escape(tag.replaceAll('_', ' ')) + '</span><span class="bar" aria-hidden="true"><i style="width:' +
    Math.round(100 * score / top[0][1]) + '%"></i></span>', 'interest-tag')).join('') :
    '<p class="sub">打开帖子停留或收藏后，这里会出现兴趣标签。</p>';
  if (content._markup !== markup) {
    if (tagMenu && content.contains(tagMenu.anchor)) closeTagMenu();
    content.innerHTML = markup;
    content._markup = markup;
  }
}

function historyDay(post) {
  const timestamp = records.get(post.id)?.lastSeen;
  const date = timestamp ? new Date(timestamp) : null;
  return date && Number.isFinite(date.getTime()) ? historyDateFormat.format(date) : '日期未知';
}

function activeCategoryPanel(target) {
  return target.querySelector('.category-content:not([hidden])');
}

function ensureCategoryPanel(host, key, markup) {
  const existing = [...host.children].find(panel => panel.dataset.category === key);
  if (existing) return existing;
  const panel = document.createElement('div');
  panel.className = 'category-content';
  panel.dataset.category = key;
  panel.hidden = true;
  panel.inert = true;
  panel.innerHTML = markup;
  host.append(panel);
  return panel;
}

function selectCategoryPanel(panel) {
  for (const sibling of panel.parentElement.children) {
    const hidden = sibling !== panel;
    if (sibling.hidden !== hidden) {
      sibling.hidden = hidden;
      sibling.inert = hidden;
    }
  }
  return panel;
}

function historyPanel() {
  return selectCategoryPanel(ensureCategoryPanel(screens.history.querySelector('.category-panels'), historyMode,
    '<div class="history-filter-summary"></div><div class="history-insights-panel"></div>' +
    '<div class="page-results" aria-live="polite"></div>'));
}

function resultsStamp(name, feed = discoveryFeed) {
  return JSON.stringify([recommendationVersion, viewRulesRevision, rating,
    name === 'history' ? [historyQuery, historyFilters, historyMode === 'offline' && [offlineState?.revision, offlineError]]
      : name === 'browse' ? [unread, browseQuery()] : discoveryRevisions[feed]]);
}

function refreshCategoryView(name, panel) {
  if (panel._resultsStamp !== resultsStamp(name)) refreshResults(name, false);
  else if (name === tab) activatePagination(name);
}

function disconnectPagination() {
  autoObserver?.disconnect();
  autoObserver = undefined;
  clearTimeout(scenePrefetchTimer);
  scenePrefetchTimer = undefined;
}

function activatePagination(name) {
  disconnectPagination();
  const target = screens[name];
  const host = activeCategoryPanel(target) ?? target;
  host._observeMore?.();
}

function refreshResults(name = tab, invalidateOtherCategories = true) {
  const target = screens[name];
  const historyHost = name === 'history' && target.querySelector('.category-panels');
  const host = historyHost ? historyPanel() : target;
  const container = host.querySelector('.page-results');
  if (!container) return;
  if (name === 'discover' && tab === name && !expandedScene && categorySwipe.moving) {
    discoveryRenderPending = true;
    return;
  }
  if (name === tab) disconnectPagination();
  if (historyHost && invalidateOtherCategories) {
    for (const panel of historyHost.children) if (panel !== host) panel._resultsStamp = undefined;
  }
  const posts = displayPosts(name);
  if (name === 'discover') {
    discoveryRenderPending = false;
    return renderDiscovery(container, posts);
  }
  host._resultsStamp = resultsStamp(name);
  host._observeMore = undefined;
  if (name === 'history') {
    const panel = host.querySelector('.history-insights-panel');
    updateHistoryFilters();
    panel.hidden = historyMode !== 'seen' || Boolean(historyQuery.trim() || filterSummaries(historyFilters).length);
    if (!panel.hidden) updateHistoryInsights(panel);
  }
  const counter = target.querySelector('#counter');
  if (counter) counter.textContent = posts.length ? posts.length + ' 条' : '';
  const list = lists[name];
  const historyCategory = name === 'history' && historyModes.find(([mode]) => mode === historyMode);
  const checkingOffline = historyCategory && historyMode === 'offline' && !offlineState;
  const emptyTitle = list?.loading ? '正在加载' : list?.error ? '连接 ' + currentSource.name + ' 失败' :
    name === 'discover' ? '暂无未看的推荐' : checkingOffline ? (offlineError ? '无法读取离线媒体' : '正在读取离线媒体') :
    historyCategory && !historyQuery.trim() && !filterSummaries(historyFilters).length ? historyCategory[3] : '没有匹配的帖子';
  const waitingForHistory = name === 'browse' && unread && !recordsLoaded;
  const emptyDescription = (waitingForHistory && storeError) || list?.error ||
    (name === 'discover' ? (list?.loading ? '' : '可继续加载，或先收藏喜欢的帖子。') :
      checkingOffline ? offlineError : historyCategory && !historyQuery.trim() && !filterSummaries(historyFilters).length ? historyCategory[4] : '');
  let grid = container.querySelector('.grid');
  let status = container.querySelector('.results-status');
  let more = container.querySelector('.more');
  if (!grid) {
    container.innerHTML = '<div class="grid"></div><div class="results-status"></div>' +
      '<button class="pill more" data-action="more"></button>';
    grid = container.querySelector('.grid');
    status = container.querySelector('.results-status');
    more = container.querySelector('.more');
  }
  renderTiles(grid, posts, name === 'history' && historyMode === 'seen' && !historyFilters.order ? historyDay : null);
  const refresh = target.querySelector('.discover-refresh');
  if (refresh) refresh.disabled = !!list?.loading;
  const sourceLinks = list?.error && name === 'browse'
    ? '<a href="' + escape(siteLink()) + '" target="_blank" rel="noreferrer">在 ' + currentSource.name + ' 打开搜索</a>' +
      '<a href="' + escape(postSearchURL(browseQuery(), 1, rating, 1)) + '" target="_blank" rel="noreferrer">打开 API 检查连接</a>' : '';
  const statusIcon = historyCategory ? historyCategory[2] : name === 'browse' &&
    !list?.loading && !waitingForHistory ? list?.error ? 'info' : 'search' : '';
  status.innerHTML = !posts.length
    ? '<div class="surface empty' + (historyCategory || name === 'browse' ? ' page-empty' : '') + '">' +
      (statusIcon ? icon(statusIcon) : '') + '<h2>' +
      (waitingForHistory ? (storeError ? '无法读取浏览记录' : '正在读取浏览记录') : emptyTitle) + '</h2>' +
      (emptyDescription ? '<p class="sub">' + escape(emptyDescription) + '</p>' : '') + sourceLinks + '</div>'
    : list?.error ? '<p class="hint">' + escape(list.error) + '</p>'
      : list?.stale.size ? '<p class="hint">' + (list.local ? '正在搜索本机帖子索引' : '正在显示本机缓存') + '</p>' : '';
  more.hidden = !(list && (list.more || list.error || (list.stale.size && !list.local)));
  more.disabled = !!list?.loading;
  more.textContent = list?.loading ? '加载中' : list?.error ? '重试' : list?.more ? '加载更多' : '更新列表';
  const follow = name === 'browse' && currentSavedUpdate?.query === list?.search;
  const fillSparseList = list && posts.length < 14 && (list.tagFillPages || 0) < (follow ? 8 : 3) &&
    (name === 'browse' && unread && posts.length < list.posts.length || list.posts.some(isExcluded));
  if (list?.more && !list.loading && !list.error && !list.stale.size && !waitingForHistory &&
      (posts.length >= 14 || fillSparseList) && 'IntersectionObserver' in window) {
    host._observeMore = () => {
      if (name !== tab || viewerActive()) return;
      autoObserver = new IntersectionObserver(entries => {
        if (name !== tab || !entries.some(entry => entry.isIntersecting)) return;
        if (fillSparseList) list.tagFillPages = (list.tagFillPages || 0) + 1;
        load(name);
      }, { root:target, rootMargin:'0px 0px ' + Math.max(460, target.clientHeight) + 'px' });
      autoObserver.observe(more);
    };
    if (name === tab) host._observeMore();
  }
  if (name === tab && pendingScroll === scrollKey() && (list?.page || tab === 'history' &&
      (historyMode !== 'offline' || offlineState))) restoreScroll();
}
function renderTiles(grid, posts, dateGroup) {
  const existing = new Map();
  const headings = new Map();
  for (const child of grid.children) {
    if (child.dataset.dateGroup) headings.set(child.dataset.dateGroup, child);
    else existing.set(Number(child.dataset.post), child);
  }
  let cursor = grid.firstElementChild;
  let currentDate;
  for (const post of posts) {
    if (dateGroup) {
      const date = dateGroup(post);
      if (date !== currentDate) {
        currentDate = date;
        const heading = headings.get(date) ?? document.createElement('h2');
        if (!heading.parentElement) {
          heading.className = 'history-date';
          heading.dataset.dateGroup = date;
          heading.textContent = date;
        }
        headings.delete(date);
        if (heading !== cursor) grid.insertBefore(heading, cursor);
        cursor = heading.nextElementSibling;
      }
    }
    let tile = existing.get(post.id);
    if (!tile) {
      tile = document.createElement('button');
      tile.className = 'tile';
      tile.dataset.post = post.id;
      tile.innerHTML = imageLoadMarkup() + '<span class="mark" hidden></span><span class="tile-id"></span>';
    }
    existing.delete(post.id);
    if (tile !== cursor) grid.insertBefore(tile, cursor);
    cursor = tile.nextElementSibling;
    tile._post = post;
    journalVisibility?.observe(tile);
    const sources = imageSources(post, true);
    const mediaKey = sources.join('|');
    if (tile._mediaKey !== mediaKey) {
      releaseThumbnail(tile);
      thumbQueue.delete(tile);
      thumbRetries.delete(tile);
      tile._retryCount = 0;
      tile.querySelector('img')?.remove();
      setImageLoad(tile.querySelector('.image-load'), sources.length ? 'queued' : 'idle');
      tile._mediaKey = mediaKey;
      thumbObserver?.unobserve(tile);
      if (sources.length) {
        if (thumbObserver) thumbObserver.observe(tile);
        else thumbQueue.add(tile);
      }
    }
    const discover = grid.closest('.discover-page');
    const scene = grid.closest('.discovery-scene');
    const tags = (discover ? post.reasons?.[0] : post.tags.artist[0])?.replaceAll('_',' ');
    const label = discover
      ? (scene && !grid.classList.contains('scene-expanded') ? '' : tags || '')
      : tags || '#' + post.id;
    const record = records.get(post.id);
    const video = isVideo(post);
    const seconds = post.duration ?? record?.post.duration;
    const mark = video ? (Number.isFinite(seconds) && seconds > 0 ? videoClock(seconds) : '') : record?.favorite ? '收藏' : '';
    tile.setAttribute('aria-label', '查看帖子 ' + post.id + (tags ? ' ' + tags : '') +
      (video && mark ? '，时长 ' + mark : ''));
    const badge = tile.querySelector('.mark');
    badge.hidden = !mark;
    if (badge.textContent !== mark) badge.textContent = mark;
    const title = tile.querySelector('.tile-id');
    title.hidden = !label;
    if (title.textContent !== label) title.textContent = label;
  }
  for (const heading of headings.values()) heading.remove();
  for (const tile of existing.values()) {
    releaseThumbnail(tile);
    closeTileVisibility(tile);
    journalVisibility?.unobserve(tile);
    exposureObserver?.unobserve(tile);
    endExposureTimer(tile);
    thumbObserver?.unobserve(tile);
    thumbQueue.delete(tile);
    thumbRetries.delete(tile);
    tile.remove();
  }
  pumpThumbnails();
}

const visibleTiles = new Map();
const journalVisibility = window.IntersectionObserver && new IntersectionObserver(entries => {
  for (const { target, intersectionRatio } of entries) {
    if (!target.isConnected) continue;
    target._journalRatio = intersectionRatio;
    syncTileVisibility(target);
  }
}, { threshold:[0, .25, .55, .85, 1] });

function syncTileVisibility(tile) {
  const ratio = tile._journalRatio;
  if (!(ratio > 0) || !tile._post || !screen.contains(tile) || tile.closest('.category-content[hidden]') || viewerActive() || document.hidden ||
      recommendationDialog.open || tagDialog.open || filterDialog.open || savedSearchDialog.open ||
      !tile.querySelector('img')?.naturalWidth) return closeTileVisibility(tile);
  const old = visibleTiles.get(tile);
  if (old?.ratio === ratio) return;
  closeTileVisibility(tile);
  visibleTiles.set(tile, { ...viewContext(), post:tile._post.id,
    scene:tile._post.recommendation?.scene, query:tile._post.recommendation?.query ?? viewContext().query,
    position:Array.prototype.indexOf.call(tile.parentElement.children, tile) + 1, ratio, since:Date.now() });
}

function closeTileVisibility(tile) {
  const old = visibleTiles.get(tile);
  if (!old) return;
  visibleTiles.delete(tile);
  journal('post.visible', { ...old, until:Date.now() });
}

function flushTileVisibility() {
  for (const tile of visibleTiles.keys()) closeTileVisibility(tile);
}

function releaseThumbnail(tile) {
  tile._imageCleanup?.();
  tile._imageCleanup = null;
  if (thumbActive.has(tile)) setImageLoad(tile.querySelector('.image-load'), 'queued');
  thumbActive.delete(tile);
}
function pumpThumbnails() {
  if (viewerActive() || document.hidden || tab === 'discover' && categorySwipe.moving) return;
  for (const tile of thumbQueue) {
    if (thumbActive.size >= 4) break;
    thumbQueue.delete(tile);
    if (tile.isConnected) attachThumbnail(tile, imageSources(tile._post, true));
  }
}

function attachThumbnail(tile, sources) {
  thumbRetries.delete(tile);
  if (!sources.length) return;
  const indicator = tile.querySelector('.image-load');
  const image = document.createElement('img');
  image.alt = '';
  image.fetchPriority = 'low';
  image.decoding = 'async';
  image.referrerPolicy = 'no-referrer';
  tile.prepend(image);
  thumbActive.add(tile);
  const settled = () => {
    thumbActive.delete(tile);
    pumpThumbnails();
  };
  tile._imageCleanup = watchMedia(image, sources, {
    timeout: 10000,
    recommendationPreview: Boolean(tile._post?.recommendation && tab === 'discover' && !expandedScene),
    imageState: state => setImageLoad(indicator, state),
    loaded: () => {
      setImageLoad(indicator, 'ready');
      tile._retryCount = 0;
      syncTileVisibility(tile);
      queueExposure(tile);
      settled();
    },
    exhausted: () => {
      releaseThumbnail(tile);
      image.remove();
      setImageLoad(indicator, 'failed', navigator.onLine === false ? '离线' : '等待重试');
      const attempt = tile._retryCount ?? 0;
      tile._retryAt = Date.now() + retryDelays[Math.min(attempt, retryDelays.length - 1)];
      tile._retryCount = attempt + 1;
      thumbRetries.add(tile);
      settled();
    }
  });
}
function retryVisibleThumbnails() {
  if (viewerActive() || document.hidden || navigator.onLine === false || !thumbRetries.size || thumbActive.size >= 4) return;
  const viewport = screen.getBoundingClientRect();
  const now = Date.now();
  let available = 2;
  for (const tile of thumbRetries) {
    if (!tile.isConnected) {
      thumbRetries.delete(tile);
      continue;
    }
    if (tile._retryAt > now) continue;
    const bounds = tile.getBoundingClientRect();
    if (bounds.bottom < viewport.top || bounds.top > viewport.bottom) continue;
    attachThumbnail(tile, imageSources(tile._post, true));
    if (--available === 0 || thumbActive.size >= 4) break;
  }
}

function updateTabProgress(index) {
  tabs.style.setProperty('--tab-index', Math.max(0, Math.min(tabOrder.length - 1, index)));
}

function activateTab(next) {
  if (next === tab) return;
  const from = tab;
  if (from === 'settings') setTagRulesEditing(false);
  categorySwipe.reset();
  pauseExposure();
  rememberScroll();
  const focusedPage = screen.contains(document.activeElement);
  if (focusedPage) document.activeElement.blur();
  screen.removeAttribute('id');
  screen.inert = true;
  tab = next;
  screen = screens[tab];
  journal('tab.enter', { ...viewContext(), from });
  resumeExposure();
  screen.id = 'screen';
  screen.inert = false;
  renderTabs();
  if (focusedPage) tabs.querySelector('[data-tab="' + tab + '"]')?.focus({ preventScroll:true });
  disconnectPagination();
  restoreScroll();
  scheduleSessionSave();
}

function refreshSettledTab() {
  const host = activeCategoryPanel(screen) ?? screen;
  if (tab !== 'settings' && (host._resultsStamp !== resultsStamp(tab) ||
      tab === 'discover' && discoveryRenderPending)) refreshResults(tab, false);
  else activatePagination(tab);
  pumpThumbnails();
  if (tab === 'discover' && !expandedScene) {
    maintainDiscovery();
    scheduleDiscoveryWarm();
  }
  else if (lists[tab] && !lists[tab].page && !lists[tab].loading && !lists[tab].error) load(tab);
  if (tab === 'settings') { checkUpdates(); refreshOffline(); refreshStorageUsage(); }
  if (tab === 'history' && historyMode === 'offline') refreshOffline();
}

function changeTab(next, immediate = false) {
  const index = tabOrder.indexOf(next);
  if (index < 0 || !tabPager) return;
  const jump = immediate || chromeReducedMotion.matches;
  if (index === tabPager.selectedScrollSnap()) return;
  dockTransition = !jump;
  tabPager.scrollTo(index, jump);
  if (jump) {
    activateTab(next);
    updateTabProgress(index);
    if (!immediate) refreshSettledTab();
  }
}

function setupTabPager() {
  tabPager = EmblaCarousel(tabViewport, {
    align:'start', containScroll:false, loop:false, startIndex:tabOrder.indexOf(tab), watchFocus:false, watchDrag:false
  });
  tabPager.on('scroll', api => updateTabProgress(api.scrollProgress() * (tabOrder.length - 1)));
  tabPager.on('select', api => activateTab(tabOrder[api.selectedScrollSnap()]));
  tabPager.on('settle', api => {
    updateTabProgress(api.selectedScrollSnap());
    refreshSettledTab();
    dockTransition = false;
  });
}

function reset(name) {
  if (name === 'discover') {
    discoveryRefresh?.controller?.abort();
    discoveryRefresh = undefined;
    expandedScene = undefined;
    clearSceneSearch();
    discoveryOverviewTop = 0;
    for (const feed of discoveryFeedOrder) {
      delete positions['discover:' + feed];
      discoveryRevisions[feed]++;
    }
    if (pendingScroll?.startsWith('discover:')) pendingScroll = undefined;
    discoveryRailPositions.clear();
  }
  lists[name].controller?.abort();
  lists[name].token++;
  lists[name] = newList();
  delete positions[name];
  if (pendingScroll === name) pendingScroll = undefined;
  scheduleSessionSave();
}
function filterImported() {
  // The upstream sort and filter metadata may be missing from imports.
  if (controlledFields(searchFilters).length) return [];
  const words = criteria.toLowerCase().split(/\s+/).filter(word => word && !word.includes(':'));
  return [...imported.values()].filter(post => {
    const tags = new Set(Object.values(post.tags).flat().map(tag => tag.toLowerCase()));
    return words.every(word => word.startsWith('-') ? !tags.has(word.slice(1)) : tags.has(word));
  });
}
function discoverModel() {
  if (preparedRecommendation?.version !== recommendationVersion || preparedRecommendation.rating !== rating) {
    preparedRecommendation = {
      version:recommendationVersion, rating,
      model:recommendation.prepare(records.values(), ignoredTags, { useMediaEngagement:true })
    };
  }
  return preparedRecommendation.model;
}

function ensureTaxonomy() {
  if (discoveryPrior || !build || navigator.onLine === false && !navigator.serviceWorker?.controller) {
    return Promise.resolve();
  }
  return taxonomyTask ??= loadRecommendationTaxonomy(new URL('recommendation-tags.json.gz', import.meta.url))
    .then(data => {
      const taxonomy = createRecommendation(data);
      discoveryPrior = { name:data.countSource ?? 'e621', count:taxonomy.tagCount };
      if (sourceId === 'e621') {
        recommendation = taxonomy;
        taxonomyReady = true;
        postTagThemes = data.postTagThemes;
        postTagRevisions = data.postTagRevisions;
        recommendationVersion++;
        excludedTags = enabledSingleTags(tagRules.excludedTags.tags);
        ignoredTags = enabledSingleTags(tagRules.ignoredTags.tags);
        renderTagRules();
        updateViewerNavigation();
        if ((hasExclusions() || ignoredTags.size) && !viewerActive()) refreshResults(tab);
      }
    }).catch(() => {}).finally(() => { taxonomyTask = null; });
}

function discoveryPostGroup(post) {
  const recommendation = post.recommendation;
  return recommendation?.feed === 'tag' ? recommendation.scene : recommendation?.feed ?? '';
}

function discoverUnseen(posts, groupByScene = false) {
  const digests = new Set(openedPosts.values());
  const seen = new Set(openedPosts.keys());
  for (const item of records.values()) if (item.opens || item.favorite || item.hidden || item.recommendLess || item.engagement) {
    seen.add(item.id);
    if (item.post.md5) digests.add(item.post.md5);
  }
  const batchIds = new Set(), batchDigests = new Set();
  return posts.filter(post => {
    if (!allowed(post) || seen.has(post.id) || post.md5 && digests.has(post.md5)) return false;
    const group = groupByScene ? discoveryPostGroup(post) : '';
    const id = group + ':' + post.id, digest = post.md5 && group + ':' + post.md5;
    if (batchIds.has(id) || digest && batchDigests.has(digest)) return false;
    batchIds.add(id);
    if (digest) batchDigests.add(digest);
    return true;
  });
}

function discoveryDay(date = new Date()) {
  return [date.getFullYear(), date.getMonth() + 1, date.getDate()].join('-');
}

function discoveryCacheKey() {
  return [rating, sourceRequestAccount()?.scope ?? 'public'].join(':');
}

async function restoreDiscoveryCache() {
  discoveryCacheReady = false;
  const list = lists.discover;
  const key = discoveryCacheKey();
  const saved = (await readTagCache('discovery-overview', key))?.value;
  if (list !== lists.discover || key !== discoveryCacheKey()) return;
  if (saved?.rankingSchema === discoveryRankingSchema && Array.isArray(saved.lanes) && Array.isArray(saved.pages)) {
    list.lanes = saved.lanes;
    list.pages = new Map(saved.pages);
    list.page = saved.page;
    list.discoveryPages = saved.discoveryPages;
    list.discoveryDays = saved.discoveryDays;
    list.rejectedTags = saved.rejectedTags;
    list.themeAudit = saved.themeAudit;
    collectListPosts('discover');
  }
  discoveryCacheReady = true;
  refreshResults('discover');
}

function saveDiscoveryCache(list) {
  const { lanes, pages, page, discoveryPages, discoveryDays, rejectedTags, themeAudit } = list;
  const snapshot = structuredClone({ lanes, discoveryPages, discoveryDays, rejectedTags, themeAudit });
  return writeTagCache('discovery-overview', discoveryCacheKey(), {
    ...snapshot, rankingSchema:discoveryRankingSchema, pages:[...pages], page
  }, 12);
}

function discoveryRowSize() {
  return matchMedia('(min-width: 900px)').matches ? 4 : matchMedia('(min-width: 600px)').matches ? 3 : 2;
}

function discoveryLaneCounts(list, feed) {
  const counts = new Map();
  for (const post of discoverUnseen(discoveryPosts(list, feed).filter(post => !isExcluded(post)), true)) {
    const id = post.recommendation.scene;
    counts.set(id, (counts.get(id) ?? 0) + 1);
  }
  return counts;
}

function maintainDiscovery(force = false, fill = true) {
  if (!discoveryCacheReady || tab !== 'discover' || expandedScene || viewerActive() || document.hidden || discoveryRefresh ||
      (!force && categorySwipe.moving)) return;
  const list = lists.discover;
  if (list.loading) return;
  const feed = discoveryFeed;
  const day = discoveryDay();
  const key = discoveryCacheKey() + ':' + feed;
  const initialized = Object.hasOwn(list.discoveryPages ?? {}, feed);
  if (navigator.onLine !== false && (force || initialized && list.discoveryDays?.[feed] !== day)) {
    if (force || Date.now() - (discoveryAttempts.get(key) ?? 0) >= 60000) {
      discoveryAttempts.set(key, Date.now());
      void refreshDiscoveryOverview(list, feed, day, force);
    }
    return;
  }
  if (!(list.error && list.failedFeed === feed) &&
      (!initialized || fill && navigator.onLine !== false && unfilledDiscoveryLanes(list, feed))) {
    void loadDiscover(0, true);
  }
}

function unfilledDiscoveryLanes(list, feed, counts = discoveryLaneCounts(list, feed)) {
  const size = discoveryRowSize();
  return list.lanes?.some(lane => lane.feed === feed && lane.started && lane.more &&
    lane.fillOverview && (counts.get(lane.id) ?? 0) < size);
}

async function refreshDiscoveryOverview(previous, feed, day, manual) {
  const next = newList();
  next.pages = new Map([...previous.pages].flatMap(([page, posts]) => {
    const retained = posts.filter(post => post.recommendation.feed !== feed);
    return retained.length ? [[page, retained]] : [];
  }));
  next.page = previous.page;
  next.discoveryPages = { ...previous.discoveryPages };
  next.discoveryDays = { ...previous.discoveryDays };
  delete next.discoveryPages[feed];
  delete next.discoveryDays[feed];
  collectListPosts('discover', next);
  discoveryRefresh = next;
  refreshResults('discover');
  try {
    const fresh = await loadDiscover(0, false, next);
    if (next.controller?.signal.aborted || discoveryRefresh !== next || previous !== lists.discover ||
        expandedScene || viewerActive() || feed !== discoveryFeed) return;
    if (fresh) {
      next.loading = false;
      next.discoveryDays[feed] = day;
      lists.discover = next;
      discoveryRevisions[feed]++;
      void saveDiscoveryCache(next);
      if (manual) screens.discover.scrollTop = 0;
      scheduleSessionSave();
      if (unfilledDiscoveryLanes(next, feed)) {
        setTimeout(() => {
          if (lists.discover === next && discoveryFeed === feed) maintainDiscovery();
        }, 1000);
      }
    } else if (manual) notify('暂时无法刷新推荐，已保留现有结果');
  } finally {
    if (discoveryRefresh === next) {
      discoveryRefresh = undefined;
      refreshResults('discover');
    }
  }
}

function visibleDiscoveryPosts(posts) {
  return discoverUnseen(posts.filter(post => !isExcluded(post)), true)
    .map(post => ({ ...post, reasons:post.recommendation.reasons ?? [] }));
}

function discoveryPosts(list, feed = discoveryFeed) {
  return list.posts.filter(post => post.recommendation?.feed === feed);
}

function currentDiscoveryScene() {
  return expandedScene ? lists.discover.lanes?.find(lane => lane.id === expandedScene) ?? sceneSearch?.lane : undefined;
}

function restoreSceneIntent(intent, continued = false) {
  if (!intent || !validTag(intent.tag) || !['artist', 'theme'].includes(intent.kind)) return;
  const feed = intent.kind === 'artist' ? 'artist' : 'tag';
  const id = (feed === 'artist' ? 'artist:' : 'theme:') + intent.tag;
  const list = lists.discover;
  const existing = list.lanes?.find(lane => lane.id === id);
  const lane = existing ?? newDiscoveryLane({ id, feed, kind:intent.kind,
    label:typeof intent.label === 'string' ? intent.label : intent.tag.replaceAll('_', ' '),
    query:intent.tag + ' order:score',
    decision:{ tag:intent.tag, source:continued ? '从另一站延续的栏目' : '最近打开的栏目' } });
  if (list.lanes && !existing) list.lanes.unshift(lane);
  discoveryFeed = feed;
  expandedScene = id;
  const query = typeof intent.query === 'string' ? intent.query : '';
  const draft = typeof intent.draft === 'string' ? intent.draft : query;
  sceneSearch = { id, lane, query, draft, filters:restoreFilters(intent.filters) };
}

function sceneAvailable(id, feed = discoveryFeed) {
  const scoped = activeSceneSearch();
  if (id && scoped?.id === id) return scoped.list.more;
  const list = lists.discover;
  if (id) return Boolean(list.lanes?.find(lane => lane.id === id)?.more ?? (id === expandedScene && sceneSearch?.lane?.more));
  return !list.lanes || list.discoveryPages?.[feed]?.more !== false ||
    list.lanes.some(lane => lane.feed === feed && !lane.started) || unfilledDiscoveryLanes(list, feed);
}

function changeDiscoveryFeed(feed) {
  if (!Object.hasOwn(discoveryFeeds, feed) || discoveryFeed === feed) return;
  if (expandedScene) return;
  const previousKey = scrollKey();
  if (pendingScroll !== previousKey) positions[previousKey] = { top:screen.scrollTop };
  pauseExposure();
  const refresh = discoveryRefresh;
  discoveryRefresh = undefined;
  refresh?.controller?.abort();
  discoveryFeed = feed;
  pendingScroll = undefined;
  const panel = selectCategoryPanel(discoveryPanel(screens.discover.querySelector('.category-panels'), feed));
  for (const button of screens.discover.querySelectorAll('.category-button')) {
    button.setAttribute('aria-pressed', button.dataset.action === 'discovery-feed-' + feed);
  }
  disconnectPagination();
  if (!discoveryPanelMatchesFilters(panel)) {
    panel.querySelector('.discovery-sections').hidden = true;
    panel.querySelector('.results-status').textContent = '正在加载…';
  }
  const key = scrollKey();
  const position = positions[key];
  screen.scrollTop = position?.top ?? 0;
  syncPageChrome();
  if (panel._resultsStamp !== resultsStamp('discover') && position?.top > 0) pendingScroll = key;
  journal('discovery.feed', { ...viewContext(), feed });
  scheduleSessionSave();
}

function scenePosts(id, posts = displayPosts('discover')) {
  return id ? posts.filter(post => post.recommendation?.scene === id) : posts;
}

function changeScene(id) {
  categorySwipe.reset();
  const previous = expandedScene;
  if (!expandedScene) discoveryOverviewTop = screens.discover.scrollTop;
  if (id) discoveryRefresh?.controller?.abort();
  flushTileVisibility();
  clearSceneSearch();
  expandedScene = id;
  if (id) sceneSearch = { id, filters:{ ...emptyFilters }, query:'', draft:'' };
  const lane = lists.discover.lanes?.find(item => item.id === id);
  journal(id ? 'scene.enter' : 'scene.exit', { ...viewContext(), query:lane?.query });
  refreshResults('discover');
  screens.discover.scrollTop = id ? 0 : discoveryOverviewTop;
  if (tab === 'discover') {
    syncPageChrome();
    const focus = id ? screens.discover.querySelector('.page-title') :
      [...screens.discover.querySelectorAll('.scene-title')].find(button => button.closest('[data-scene]').dataset.scene === previous);
    focus?.focus({ preventScroll:true });
    if (!id) maintainDiscovery();
  }
}

function clearSceneSearch() {
  sceneSearch?.list?.controller?.abort();
  sceneSearch?.disposeSuggestions?.();
  sceneSearch = undefined;
}

function mountSceneSearch(toolbar, lane) {
  const state = sceneSearch;
  if (!lane || state?.id !== lane.id) {
    toolbar.replaceChildren();
    toolbar.hidden = true;
    return;
  }
  toolbar.hidden = false;
  if (!toolbar.firstElementChild) {
    toolbar.innerHTML = '<form class="search" id="scene-search" role="search">' +
      '<div class="search-field"><button class="search-submit" aria-label="搜索此栏目">' + icon('search') + '</button>' +
      '<input class="input" name="tags" role="combobox" aria-autocomplete="list" aria-expanded="false" ' +
      'aria-controls="scene-search-tag-list" aria-label="在栏目内搜索" placeholder="在栏目内搜索" ' +
      'autocomplete="off" autocapitalize="none" spellcheck="false" enterkeyhint="search">' +
      '<button type="button" class="scene-search-clear" data-action="scene-search-clear" aria-label="清空搜索" hidden>' +
      icon('close') + '</button></div>' +
      '<button type="button" class="search-filter-trigger" data-action="scene-search-filters" aria-haspopup="dialog">' +
      icon('filters') + '</button><div class="tag-suggestions" hidden>' +
      '<div id="scene-search-tag-list" role="listbox" aria-label="匹配标签"></div><p role="status"></p></div></form>';
    const form = toolbar.querySelector('form');
    form.elements.tags.value = state.draft;
    state.disposeSuggestions?.();
    state.disposeSuggestions = setupTagSuggestions(form, {
      fetchTags:suggestTags, escape, icon,
      onComplete:value => { state.draft = value; updateSceneSearch(toolbar); }
    });
  }
  updateSceneSearch(toolbar);
}

function updateSceneSearch(toolbar = activeCategoryPanel(screens.discover)?.querySelector('.scene-search-toolbar')) {
  if (!sceneSearch || !toolbar?.firstElementChild) return;
  toolbar.querySelector('.scene-search-clear').hidden = !sceneSearch.draft && !sceneSearch.query;
  const count = filterSummaries(sceneSearch.filters).length;
  const trigger = toolbar.querySelector('.search-filter-trigger');
  trigger.dataset.active = String(count > 0);
  trigger.setAttribute('aria-label', '筛选与排序' + (count ? '，已应用 ' + count + ' 项' : ''));
}

function submitSceneSearch(raw, filters = sceneSearch?.filters, restoring = false) {
  const state = sceneSearch;
  const lane = currentDiscoveryScene();
  if (!state || !lane || lane.id !== state.id) return;
  const scope = lane.decision.tag;
  const extras = mapSearchTags(raw, recommendation.canonical);
  const next = withTypedFilters(extras, filters);
  const query = buildSearch(extras, next);
  state.list?.controller?.abort();
  state.query = extras;
  if (!restoring) state.draft = extras;
  state.filters = next;
  const customOrder = withoutMetatags(query, ['order']) !== query;
  state.list = query ? { ...newList(), customOrder, search:scope + ' ' + query +
    (customOrder ? '' : ' order:score') } : undefined;
  const input = activeCategoryPanel(screens.discover)?.querySelector('#scene-search input');
  if (input) {
    input.value = state.draft;
    if (!restoring) input.blur();
  }
  if (!restoring) journal('search.scene', { ...viewContext(), scene:lane.id, query:state.list?.search ?? lane.query, filters:next });
  flushTileVisibility();
  updateSceneSearch();
  screens.discover.scrollTop = 0;
  if (state.list) loadSceneSearch(false, true);
  else if (restoring && !scenePosts(lane.id).length) loadDiscover();
  else refreshResults('discover');
}

async function loadSceneSearch(retry = false, resetResults = false) {
  const scope = activeSceneSearch();
  const list = scope?.list;
  if (!list || list.loading || !list.more && !list.error) return;
  const lane = currentDiscoveryScene();
  if (!lane || lane.id !== scope.id) return;
  const controller = new AbortController();
  list.controller = controller;
  const { signal } = controller;
  const active = () => activeSceneSearch()?.list === list && !signal.aborted;
  const page = list.page + 1;
  list.loading = true;
  list.error = '';
  if (viewing?.list === list) updateViewerNavigation();
  else if (resetResults) refreshResults('discover');
  else updateSceneLoading();
  try {
    await ready;
    const result = await fetchPosts(list.search, page, rating, { signal, force:Boolean(retry) });
    if (!active()) return;
    journal('query.results', { ...viewContext(), scene:lane.id, sceneFilter:list.search, query:list.search,
      page, cached:Boolean(result.cached), local:Boolean(result.local), candidates:result.posts.map(postSnapshot) });
    const existing = new Set(list.posts.map(post => post.id));
    const { candidates, filters } = filterDiscoveryCandidates(result.posts, existing);
    const ranked = list.customOrder
      ? candidates.map(post => ({ post, placement:'用户指定排序' }))
      : rankScene(candidates, lane, discoverModel());
    const positions = new Map(result.posts.map((post, index) => [post.id, index + 1]));
    const metadata = { feed:lane.feed, scene:lane.id, lane:lane.label, query:list.search, round:page };
    list.posts.push(...ranked.map(({ post, ...score }, index) => ({ ...post, recommendation:{ ...metadata,
      reasons:score.support?.flatMap(seed => seed.matches.map(match => match.name)).slice(0, 3),
      trace:{ ...score, queryPosition:positions.get(post.id), finalPosition:index + 1 } } })));
    list.batches ??= [];
    const query = postSearchURL(list.search, page, rating).searchParams.get('tags');
    list.batches.push({ round:page, page, query, origin:result.local ? '本机索引' : result.cached ? '缓存' : '站点 API',
      received:result.posts.length, kept:ranked.length, filters });
    list.more = result.more && page < 750;
    list.page = page;
    list.retryCount = 0;
    list.empty = ranked.length ? 0 : (list.empty ?? 0) + 1;
    if (viewing?.list === list) extendViewer();
  } catch (error) {
    if (active()) {
      list.error = error.message;
      list.failedPage = page;
      list.retryAt = Date.now() + retryDelays[Math.min(list.retryCount ?? 0, retryDelays.length - 1)];
      list.retryCount = (list.retryCount ?? 0) + 1;
    }
  } finally {
    if (active()) {
      list.loading = false;
      if (viewing?.list === list) {
        if (!list.more && !list.error) viewing.nextOnLoad = null;
        updateViewerNavigation();
        loadAheadInViewer();
      }
      if (viewerCollapsed || viewing?.list !== list) refreshResults('discover');
      if (recommendationDialog.open) recommendationLab?.refresh();
    }
  }
}

function discoveryPanel(host, feed) {
  return ensureCategoryPanel(host, feed,
    '<div class="browse-toolbar scene-search-toolbar" hidden></div><div class="discovery-heading"></div>' +
    '<div class="discovery-sections"></div><div class="results-status" role="status"></div>' +
    '<button class="pill more" data-action="more" hidden></button>');
}

function discoveryPanelMatchesFilters(panel) {
  return panel._rating === rating && panel._ruleRevision === viewRulesRevision;
}

function markDiscoveryPanel(panel, stamp) {
  panel._resultsStamp = stamp;
  panel._rating = rating;
  panel._ruleRevision = viewRulesRevision;
  panel.querySelector('.discovery-sections').hidden = false;
}

function scheduleDiscoveryWarm() {
  if (discoveryWarmScheduled) return;
  discoveryWarmScheduled = true;
  const run = () => {
    discoveryWarmScheduled = false;
    warmDiscoveryPanel();
  };
  if ('requestIdleCallback' in window) requestIdleCallback(run);
  else setTimeout(run, 24);
}

function warmDiscoveryPanel() {
  if (document.hidden || viewerActive() || expandedScene || categorySwipe.moving || dockTransition) return;
  const host = screens.discover.querySelector('.category-panels');
  if (!host) return;
  const feed = discoveryFeedOrder.find(item => item !== discoveryFeed);
  const panel = discoveryPanel(host, feed);
  const stamp = resultsStamp('discover', feed);
  if (panel._resultsStamp !== stamp) {
    if (discoveryWarmJob?.panel !== panel || discoveryWarmJob.stamp !== stamp) {
      const posts = visibleDiscoveryPosts(discoveryPosts(lists.discover, feed));
      discoveryWarmJob = { panel, stamp, rows:renderDiscoverySections(panel, posts, feed) };
    }
    if (!discoveryPanelMatchesFilters(panel)) panel.querySelector('.discovery-sections').hidden = true;
    for (let i = 0; i < 3; i++) {
      if (!discoveryWarmJob.rows.next().done) continue;
      markDiscoveryPanel(panel, stamp);
      discoveryWarmJob = undefined;
      panel.querySelector('.results-status').textContent =
        panel.querySelector('.discovery-scene:not([hidden])') ? '' : '正在加载…';
      break;
    }
    if (discoveryWarmJob) { scheduleDiscoveryWarm(); return; }
  }

  const list = lists.discover;
  if (!discoveryCacheReady || tab !== 'discover' || navigator.onLine === false || list.loading || list.error ||
      discoveryRefresh || !Object.hasOwn(list.discoveryPages ?? {}, discoveryFeed) ||
      Object.hasOwn(list.discoveryPages ?? {}, feed) || discoveryPrefetchAttempts.get(list) === feed) return;
  discoveryPrefetchAttempts.set(list, feed);
  void loadDiscover(0, true, undefined, feed);
}

function renderDiscovery(container, posts) {
  const target = screens.discover;
  if (!container.querySelector('.discovery-feeds')) {
    container.innerHTML = '<div class="discovery-tabs-toolbar"><div class="category-tabs category-tabs-explore discovery-feeds" role="group" aria-label="推荐分类">' +
      Object.entries(discoveryFeeds).map(([key, label]) => categoryButton(label.replace('推荐', ''), 'discovery-feed-' + key, key === discoveryFeed)).join('') +
      categoryIndicator + '</div></div><div class="category-panels"></div>';
  }
  const switcher = container.querySelector('.discovery-feeds');
  switcher.parentElement.hidden = Boolean(expandedScene);
  for (const item of switcher.querySelectorAll('button')) item.setAttribute('aria-pressed', item.dataset.action === 'discovery-feed-' + discoveryFeed);
  discoveryCategoryTabs ??= mountCategoryTabs(switcher, chromeReducedMotion);
  const host = container.querySelector('.category-panels');
  for (const feed of discoveryFeedOrder) {
    const panel = discoveryPanel(host, feed);
    if (feed !== discoveryFeed && !discoveryPanelMatchesFilters(panel)) {
      panel.querySelector('.discovery-sections').hidden = true;
      panel.querySelector('.results-status').textContent = '正在加载…';
    }
  }
  container = selectCategoryPanel(discoveryPanel(host, discoveryFeed));
  if (discoveryWarmJob?.panel === container) discoveryWarmJob = undefined;
  markDiscoveryPanel(container, resultsStamp('discover'));
  container._observeMore = undefined;
  const heading = container.querySelector('.discovery-heading');
  const lane = currentDiscoveryScene();
  mountSceneSearch(container.querySelector('.scene-search-toolbar'), lane);
  const header = target.querySelector('.top');
  if (header._scene !== lane?.id) {
    header._scene = lane?.id;
    renderPageHeader('discover', target);
  }
  const headingMarkup = lane ? '<h2 aria-hidden="true">' + escape(lane.label) + '</h2>' +
    '<div class="scene-intro" hidden></div>' : '';
  if (heading._markup !== headingMarkup || heading._scene !== lane?.id) {
    heading._introController?.abort();
    heading._markup = headingMarkup;
    heading._scene = lane?.id;
    heading.innerHTML = headingMarkup;
    if (lane?.decision.tag) {
      const controller = new AbortController();
      heading._introController = controller;
      loadSceneIntro(lane.decision.tag, lane.kind, heading.querySelector('.scene-intro'), controller.signal).catch(() => {});
    }
  }
  const rows = renderDiscoverySections(container, posts, discoveryFeed, expandedScene, lane);
  let result = rows.next();
  while (!result.done) result = rows.next();
  const visible = result.value;
  const sections = container.querySelector('.discovery-sections');
  updateDiscoveryStatus(container, visible.length > 0);
  const layout = visible.map(grid => ({ scene:grid.closest('[data-scene]').dataset.scene,
    posts:[...grid.children].map(tile => tile._post.id) }));
  const signature = JSON.stringify(layout);
  if (tab === 'discover' && layout.length && sections._layout !== signature) journal('scene.layout', { ...viewContext(), layout });
  if (tab === 'discover') sections._layout = signature;
  for (const grid of visible) observeRecommendations(grid);
  scheduleDiscoveryWarm();
  if (tab === 'discover' && pendingScroll === scrollKey() && visible.length) restoreScroll();
}

function* renderDiscoverySections(container, posts, feed, sceneId, lane) {
  const sections = container.querySelector('.discovery-sections');
  const existing = new Map([...sections.children].map(section => [section.dataset.scene, section]));
  const byScene = new Map();
  for (const post of posts) {
    const id = post.recommendation.scene;
    if (!byScene.has(id)) byScene.set(id, []);
    byScene.get(id).push(post);
  }
  const visible = [];
  let cursor = sections.firstElementChild;
  const renderedLanes = lists.discover.lanes?.filter(item => item.feed === feed && item.started) ?? [];
  if (lane && !renderedLanes.some(item => item.id === lane.id)) renderedLanes.push(lane);
  for (const scene of renderedLanes) {
    const items = byScene.get(scene.id) ?? [];
    let section = existing.get(scene.id);
    const expanded = scene.id === sceneId;
    if (!section) {
      section = document.createElement('section');
      section.className = 'discovery-scene';
      section.dataset.scene = scene.id;
      section.innerHTML = '<h2><button class="scene-title" data-action="scene-enter">' +
        escape(scene.label) + icon('chevron') + '</button></h2><div class="grid scene-rail"></div>';
    }
    if (section !== cursor) sections.insertBefore(section, cursor);
    cursor = section.nextElementSibling;
    existing.delete(scene.id);
    const grid = section.querySelector('.scene-rail');
    if (expanded !== grid.classList.contains('scene-expanded')) {
      if (expanded) grid._railScroll = grid.scrollLeft;
      grid.classList.toggle('scene-expanded', expanded);
    }
    section.hidden = sceneId ? !expanded : !items.length;
    section.querySelector('h2').hidden = expanded;
    if (!sceneId || expanded) renderTiles(grid, expanded ? items : items.slice(0, 15));
    if (!container.hidden && !expanded && discoveryRailPositions.has(scene.id) && !section.hidden) {
      grid.scrollLeft = discoveryRailPositions.get(scene.id);
      discoveryRailPositions.delete(scene.id);
    }
    if (!container.hidden && !expanded && grid._railScroll !== undefined && !section.hidden) {
      grid.scrollLeft = grid._railScroll;
      delete grid._railScroll;
    }
    if (!section.hidden) visible.push(grid);
    yield;
  }
  for (const section of existing.values()) {
    const rail = section.querySelector('.scene-rail');
    if (!container.hidden && rail.scrollLeft) discoveryRailPositions.set(section.dataset.scene, rail.scrollLeft);
    renderTiles(rail, []);
    section.remove();
    yield;
  }
  return visible;
}

function updateDiscoveryStatus(container, hasPosts) {
  const list = lists.discover;
  const lane = currentDiscoveryScene();
  const target = screens.discover;
  container._observeMore = undefined;
  const status = container.querySelector('.results-status');
  const scoped = activeSceneSearch()?.list;
  const error = scoped ? scoped.error : list.failedFeed === discoveryFeed && list.failedScene === expandedScene ? list.error : '';
  const loading = scoped ? scoped.loading : list.loading && (list.loadingFeed === discoveryFeed || Boolean(lane)) ||
    !expandedScene && Boolean(discoveryRefresh);
  const empty = lane ? '本站暂无符合条件的未看作品' : '暂无未看的推荐';
  status.textContent = error || (!hasPosts ? loading ? '正在加载…' : empty : '');
  const more = container.querySelector('.more');
  const feedState = list.discoveryPages?.[discoveryFeed];
  more.hidden = !error && !sceneAvailable(expandedScene);
  if (!expandedScene && !hasPosts && !list.loading && more.hidden) status.textContent = '暂无可推荐的栏目';
  more.disabled = loading;
  more.textContent = loading ? '加载中' : error ? '重试' : '加载更多';
  target.querySelector('.discover-refresh').disabled = loading;
  if (!more.hidden && !more.disabled && !error && (lane || discoveryCacheReady && (feedState?.empty ?? 0) < 3) &&
      'IntersectionObserver' in window) {
    const feed = discoveryFeed;
    const scene = lane?.id;
    container._observeMore = () => {
      const canLoad = () => tab === 'discover' && discoveryFeed === feed && expandedScene === scene &&
        !viewerActive() && !document.hidden && !recommendationDialog.open && !categorySwipe.moving &&
        !more.hidden && !more.disabled && (scene || navigator.onLine !== false);
      if (!canLoad()) return;
      const lead = scene ? Math.max(640, Math.round(target.clientHeight * 2)) : 220;
      const observer = new IntersectionObserver(entries => {
        if (autoObserver !== observer) return;
        clearTimeout(scenePrefetchTimer);
        scenePrefetchTimer = undefined;
        if (!canLoad() || !entries.some(entry => entry.isIntersecting)) return;

        const loadNext = () => {
          if (autoObserver !== observer || !canLoad()) return;
          disconnectPagination();
          if (scoped) loadSceneSearch();
          else loadDiscover(0, true);
        };
        const emptyPages = scoped?.empty ?? lane?.emptyPages ?? 0;
        if (scene && emptyPages >= 3) {
          // Filtered-out pages should not stall the feed or hammer the API.
          const delay = Math.min(6000, 750 * 2 ** (emptyPages - 3));
          scenePrefetchTimer = setTimeout(loadNext, delay);
        } else loadNext();
      }, { root:target, rootMargin:'0px 0px ' + lead + 'px' });
      autoObserver = observer;
      observer.observe(more);
    };
    if (tab === 'discover') container._observeMore();
  }
}

function updateSceneLoading() {
  if (tab !== 'discover') return;
  const panel = activeCategoryPanel(screen);
  if (panel?.querySelector('.scene-expanded')) {
    disconnectPagination();
    updateDiscoveryStatus(panel, Boolean(panel.querySelector('.scene-expanded .tile')));
  } else refreshResults('discover');
}

async function loadDiscover(retryPage, automatic = false, refreshList, feed = discoveryFeed) {
  const list = refreshList ?? lists.discover;
  const scope = refreshList || feed !== discoveryFeed ? undefined : (viewerActive() ? viewing.scene : undefined) ?? expandedScene;
  if (list.loading || !refreshList && (!scope && discoveryRefresh ||
      !sceneAvailable(scope, feed) && !(list.error && list.failedFeed === feed))) return;
  const force = Boolean(refreshList || retryPage);
  list.loading = true;
  list.loadingFeed = feed;
  list.error = '';
  list.controller = new AbortController();
  const { signal } = list.controller;
  const active = () => (refreshList ? discoveryRefresh : lists.discover) === list && !signal.aborted;
  const round = list.page + 1;
  if (!refreshList && feed === discoveryFeed) {
    if (!viewerActive()) {
      if (scope && scope === expandedScene) updateSceneLoading();
      else refreshResults('discover');
    }
    else if (viewing.list === list) updateViewerNavigation();
  }
  let fresh = true;
  try {
    await ready;
    if (!list.lanes) {
      const [, events] = await Promise.all([
        ensureTaxonomy(), discoveryLog.recentEvents().catch(() => null)
      ]);
      if (!active()) return;
      const exposures = discoveryExposure(events ?? [], id => records.get(id)?.post ?? localPost(id), rating, id => {
        const record = records.get(id);
        return record?.hidden || record?.recommendLess;
      });
      const countSource = discoveryPrior && (sourceId === discoveryPrior.name ? 'e621 快照' : 'e621 快照 · 跨站参考');
      const scenes = discoveryScenes([...records.values()], discoverModel(), recommendation.canonical, discoveryIntent, {
        count:discoveryPrior?.count, countSource, exposures, rating, hasEvidence:events !== null
      });
      list.lanes = refreshList ? [
        ...(lists.discover.lanes ?? []).filter(lane => lane.feed !== feed),
        ...scenes[feed].map(newDiscoveryLane),
        ...(!lists.discover.lanes ? scenes[feed === 'artist' ? 'tag' : 'artist'].map(newDiscoveryLane) : [])
      ] : [...scenes.artist, ...scenes.tag].map(newDiscoveryLane);
      const requested = scope && sceneSearch?.id === scope && sceneSearch.lane;
      if (requested && !list.lanes.some(lane => lane.id === scope)) list.lanes.unshift(requested);
      list.rejectedTags = [...scenes.excludedTags];
      list.themeAudit = scenes.audit;
    }
    if (!active()) return;
    const model = discoverModel();
    list.discoveryPages ??= {};
    const state = list.discoveryPages[feed] ??= { page:1, more:true, empty:0 };
    if (!automatic) state.empty = 0;
    const counts = scope ? new Map() : discoveryLaneCounts(list, feed);
    const rowSize = discoveryRowSize();
    const queue = () => list.lanes.filter(lane => lane.feed === feed && lane.more &&
      (scope ? scope === lane.id : !lane.started || lane.fillOverview && (counts.get(lane.id) ?? 0) < rowSize)
    ).slice(0, scope ? 1 : 3);
    let lanes = queue();
    if (!scope && !lanes.length && state.more) {
      const batch = await fetchPosts('order:id_desc', state.page, rating, { signal, force });
      if (!active()) return;
      fresh &&= !batch.stale && !batch.local;
      state.page++;
      state.more = batch.more && state.page <= 750;
      const known = new Set(list.lanes.filter(lane => lane.feed === feed).map(lane => lane.decision.tag));
      if (feed === 'tag') for (const tag of list.rejectedTags ?? []) known.add(tag);
      const candidates = discoverUnseen(batch.posts.filter(post => !isExcluded(post)));
      const countSource = discoveryPrior && (sourceId === discoveryPrior.name ? 'e621 快照' : 'e621 快照 · 跨站参考');
      list.lanes.push(...exploreDiscoveryScenes(feed, candidates, known, model, recommendation.canonical,
        discoveryPrior?.count ?? (() => undefined), countSource).map(newDiscoveryLane));
      lanes = queue();
    }
    const previousByLane = new Map();
    const idsForLane = id => {
      if (!previousByLane.has(id)) previousByLane.set(id, new Set());
      return previousByLane.get(id);
    };
    for (const post of discoveryPosts(list, feed)) idsForLane(discoveryPostGroup(post)).add(post.id);
    const ranked = [];
    let completed = 0;
    let failure;
    // Give each selected lane a turn before fetching another page to fill an incomplete row.
    for (let pass = 0; lanes.length && pass < (scope ? 1 : 3); pass++) {
      const results = await Promise.allSettled(lanes.map(async lane => {
        const page = lane.page;
        const query = postSearchURL(lane.query, page, rating).searchParams.get('tags');
        try {
          const batch = await fetchPosts(lane.query, page, rating, { signal, force });
          return { batch, lane, page, query };
        } catch (error) {
          if (active()) recordSceneBatch(lane, { round, page, query, error:error.message });
          throw error;
        }
      }));
      if (!active()) return;
      const fill = [];
      for (const result of results) {
        if (result.status === 'rejected') {
          failure ??= result.reason;
          continue;
        }
        const { lane, batch, query, page } = result.value;
        const previous = idsForLane(feed === 'tag' ? lane.id : feed);
        completed++;
        fresh &&= !batch.stale && !batch.local;
        journal('query.results', { tab:'discover', rating, scene:lane.id, query:lane.query,
          round, page, cached:Boolean(batch.cached), local:Boolean(batch.local), candidates:batch.posts.map(postSnapshot) });
        lane.page++;
        lane.started = true;
        lane.more = batch.more && lane.page <= 750;
        if (!scope) lane.fillOverview = lane.more;
        const { candidates, filters } = filterDiscoveryCandidates(batch.posts, previous);
        const positions = new Map(batch.posts.map((post, i) => [post.id, i + 1]));
        const rows = rankScene(candidates, lane, model);
        if (scope) lane.emptyPages = rows.length ? 0 : (lane.emptyPages ?? 0) + 1;
        recordSceneBatch(lane, { round, page, query, received:batch.posts.length, kept:rows.length, filters,
          origin:batch.local ? '本机索引' : batch.cached ? '缓存' : '站点 API' });
        for (const [index, { post, ...score }] of rows.entries()) {
          previous.add(post.id);
          const reasons = [...new Set(score.support?.flatMap(seed => seed.matches.map(match => match.name)))].slice(0, 3);
          ranked.push({ ...post, recommendation:{ feed, scene:lane.id, lane:lane.label, query:lane.query, round, reasons,
            trace:{ ...score, queryPosition:positions.get(post.id), finalPosition:index + 1 } } });
        }
        if (!scope && lane.more && navigator.onLine !== false) {
          const visible = discoverUnseen([...discoveryPosts(list, feed), ...ranked].filter(post => !isExcluded(post)), true);
          if (visible.filter(post => post.recommendation.scene === lane.id).length < rowSize) fill.push(lane);
        }
      }
      lanes = fill;
    }
    if (!completed && failure) throw failure;
    if (!scope) state.empty = ranked.length ? 0 : state.empty + 1;
    if (ranked.length) {
      list.pages.set(round, ranked);
      list.page = round;
    }
    if (!refreshList) list.more = ['artist', 'tag'].some(item => sceneAvailable(undefined, item));
    list.retryCount = 0;
    collectListPosts('discover', list, feed);
    if (refreshList) return fresh && (!failure || ranked.length > 0);
    if (!scope) {
      if (fresh) (list.discoveryDays ??= {})[feed] ??= discoveryDay();
      void saveDiscoveryCache(list);
    }
    if (viewing?.list === list) extendViewer();
    scheduleSessionSave();
  } catch (error) {
    if (!active() || refreshList) return;
    list.error = error.message;
    list.failedFeed = feed;
    list.failedScene = scope;
    if (!scope && !discoveryPosts(list, feed).length && imported.size) {
      const candidates = discoverUnseen([...imported.values()].filter(post => !isExcluded(post)));
      const model = discoverModel();
      const fallback = exploreDiscoveryScenes(feed, candidates, new Set(), model, recommendation.canonical,
        discoveryPrior?.count ?? (() => undefined), discoveryPrior ? 'e621 快照' : undefined);
      const displayed = [];
      for (const scene of fallback) {
        const matches = candidates.filter(post => {
          if (feed === 'artist') return !displayed.some(item => item.id === post.id) &&
            post.tags.artist.some(tag => recommendation.canonical(tag) === scene.decision.tag);
          return model.themeFeatures(post).some(tag => tag.name === scene.decision.tag);
        });
        if (!matches.length) continue;
        const existed = list.lanes?.find(lane => lane.id === scene.id);
        if (existed) existed.started = true;
        else (list.lanes ??= []).push({ ...newDiscoveryLane(scene), started:true, more:false,
          decision:{ ...scene.decision, source:'本机导入', rule:'按导入顺序展示。' } });
        displayed.push(...matches.map(post => ({ ...post, recommendation:{ feed, scene:scene.id, lane:scene.label, query:scene.query } })));
      }
      if (displayed.length) {
        list.pages.set(round, displayed);
        list.page = round;
        collectListPosts('discover', list, feed);
      }
    }
    list.failedPage = round;
    list.retryCount = (list.retryCount ?? 0) + 1;
    list.retryAt = Date.now() + retryDelays[Math.min(list.retryCount, retryDelays.length - 1)];
  } finally {
    if (!refreshList && active()) {
      list.loading = false;
      if (!scope && !list.error && navigator.onLine !== false && unfilledDiscoveryLanes(list, feed)) {
        setTimeout(() => {
          if (lists.discover === list && discoveryFeed === feed) maintainDiscovery();
        }, 1000);
      }
      if (viewing?.list === list) {
        if (!sceneAvailable(viewing.scene) && !list.error) viewing.nextOnLoad = null;
        updateViewerNavigation();
        loadAheadInViewer();
      }
      if (viewerCollapsed || viewing?.list !== list) {
        if (feed === discoveryFeed || expandedScene) refreshResults('discover');
        else scheduleDiscoveryWarm();
      }
      if (recommendationDialog.open) recommendationLab?.refresh();
      if (!scope && feed !== discoveryFeed) maintainDiscovery();
    }
  }
}

function filterDiscoveryCandidates(posts, previous) {
  const filters = { duplicate:0, excluded:0, unavailable:0, unseen:0 };
  const eligible = posts.filter(post => {
    if (previous.has(post.id)) { filters.duplicate++; return false; }
    if (isExcluded(post)) { filters.excluded++; return false; }
    if (!post.preview && !post.sample && !post.original && !post.videoSources?.length) {
      filters.unavailable++;
      return false;
    }
    return true;
  });
  const candidates = discoverUnseen(eligible);
  filters.unseen = eligible.length - candidates.length;
  return { candidates, filters };
}

function newDiscoveryLane(scene) {
  return { ...scene, page:1, more:true, started:false };
}

function recordSceneBatch(lane, batch) {
  lane.batches ??= [];
  lane.batches.push(batch);
  if (lane.batches.length > 8) lane.batches.shift();
}

function rankScene(candidates, lane, model) {
  if (lane.kind === 'recent') return candidates.map(post => ({ post, placement:'站点返回顺序' }));
  const pool = candidates.map(post => ({ post, ...sceneScore(post, model) })).sort((a, b) => b.total - a.total);
  const diverse = [];
  const used = new Set();
  const rest = [];
  for (const [i, row] of pool.entries()) {
    const { post } = row;
    const feature = lane.kind === 'artist'
      ? model.features(post).filter(item => item.group === 'species' || item.group === 'character')
        .sort((a, b) => b.weight - a.weight)[0]?.name
      : post.tags.artist[0];
    const promoted = feature && !used.has(feature);
    const ranked = { ...row, scorePosition:i + 1, feature, placement:promoted ? '多样性优先' : '按分数补入' };
    if (promoted) { diverse.push(ranked); used.add(feature); }
    else rest.push(ranked);
  }
  return [...diverse, ...rest];
}

function sceneScore(post, model) {
  const feedback = Object.values(tagFeedback).filter(item => item.post !== post.id);
  const tags = new Set(model.features(post).map(item => item.name));
  const explicit = [1, -1].flatMap(direction => {
    const item = feedback.find(item => item.direction === direction && tags.has(recommendation.canonical(item.tag)));
    return item ? [{ tag:recommendation.canonical(item.tag), value:direction * .16 }] : [];
  });
  const { rank, positive, negative, quality, exposure, support } = model.score(post);
  const total = rank + explicit.reduce((sum, item) => sum + item.value, 0);
  return { total, positive, penalty:-.85 * negative, quality, exposure, support, explicit };
}

function endExposureTimer(tile) {
  clearTimeout(exposureTimers.get(tile));
  exposureTimers.delete(tile);
}

function pauseExposure() {
  flushTileVisibility();
  exposureObserver?.disconnect();
  for (const tile of exposureTimers.keys()) endExposureTimer(tile);
}

function resumeExposure() {
  for (const tile of (activeCategoryPanel(screen) ?? screen).querySelectorAll('.tile')) syncTileVisibility(tile);
  for (const grid of activeCategoryPanel(screens.discover)?.querySelectorAll('.discovery-scene:not([hidden]) .scene-rail') ?? []) observeRecommendations(grid);
}

function observeRecommendations(grid) {
  if (tab !== 'discover' || viewerActive() || recommendationDialog.open || document.hidden || !window.IntersectionObserver) return;
  exposureObserver ??= new IntersectionObserver(entries => {
    for (const { target:tile, isIntersecting, intersectionRatio } of entries) {
      tile._exposureVisible = isIntersecting && intersectionRatio >= .55;
      tile._exposureRatio = intersectionRatio;
      if (tile._exposureVisible && !tile.closest('.category-content[hidden]')) queueExposure(tile);
      else endExposureTimer(tile);
    }
  }, { root:screens.discover, threshold:.55 });
  for (const [i, tile] of [...grid.children].entries()) {
    tile._exposurePosition = i + 1;
    exposureObserver.observe(tile);
  }
}

function queueExposure(tile) {
  const post = tile._post;
  if (!post?.recommendation || tab !== 'discover' || viewerActive() || recommendationDialog.open || document.hidden ||
      !tile._exposureVisible || !tile.querySelector('img')?.naturalWidth || exposureRows.has(post.id) ||
      exposureTimers.has(tile)) return;
  exposureTimers.set(tile, setTimeout(() => {
    exposureTimers.delete(tile);
    if (!tile.isConnected || tile._post?.id !== post.id || !tile._exposureVisible || tab !== 'discover' ||
        viewerActive() || recommendationDialog.open || document.hidden) return;
    noteExposure(tile);
  }, 700));
}

function noteExposure(tile) {
  const post = tile?._post;
  if (!post?.recommendation || exposureRows.has(post.id)) return;
  const { lane, query, probe, scene } = post.recommendation;
  journal('post.exposure', { ...viewContext(), scene, query, post:post.id, position:tile._exposurePosition,
    ratio:tile._exposureRatio, via:tile._exposureVisible ? 'viewport' : 'click' });
  const row = { id:exposureSession + ':' + post.id, post:post.id, at:Date.now(), lane, query,
    position:tile._exposurePosition, rating, probe:probe?.probability, slot:probe?.slot };
  if (exposureLedger.update(row)) exposureRows.set(post.id, row);
}

function recordExposureAction(post, type, value, fromDiscover = tab === 'discover' && Boolean(viewing?.scene)) {
  if (!fromDiscover) return;
  const row = exposureRows.get(post.id);
  if (!row) return;
  if (type === 'open') row.open = true;
  if (type === 'time') row.seconds = (row.seconds ?? 0) + value;
  if (type === 'favorite') row.favorite = Boolean(value.favorite);
  if (type === 'recommend-less') row.less = Boolean(value.recommendLess);
  if (type === 'hide') row.hidden = Boolean(value.hidden);
  exposureLedger.update(row);
}

function openRecommendationLab() {
  pauseExposure();
  syncFilterViewport();
  recommendationLab?.dispose();
  recommendationLab = mountRecommendationLab(recommendationDialog, {
    escape, icon, scene:expandedScene,
    snapshot:() => {
      const list = lists.discover;
      const scoped = activeSceneSearch();
      const overview = discoveryFeed === 'tag' ? {
        audit:list.themeAudit, auditLanes:list.lanes?.filter(lane => lane.feed === 'tag'),
        auditVisible:visibleDiscoveryPosts(discoveryPosts(list, 'tag'))
      } : {};
      if (scoped) {
        const lane = currentDiscoveryScene();
        return { ...overview, lanes:lane ? [{ ...lane, query:scoped.list.search, batches:scoped.list.batches }] : [],
          posts:scoped.list.posts, visible:displayPosts('discover'), loading:scoped.list.loading, error:scoped.list.error };
      }
      return { ...overview, lanes:list.lanes?.filter(lane => lane.feed === discoveryFeed && (lane.started || lane.batches?.length)) ?? [],
        posts:discoveryPosts(list), visible:displayPosts('discover'),
        loading:list.loading, error:list.failedFeed === discoveryFeed ? list.error : '' };
    },
    openPost:(id, scene) => {
      const post = (activeSceneSearch()?.list.posts ?? discoveryPosts(lists.discover))
        .find(item => item.id === id && item.recommendation?.scene === scene);
      recommendationDialog.close();
      if (post) openPost(id, [post], undefined, 'recommendation-debug');
    }
  });
  recommendationDialog.showModal();
}

async function load(name, retryPage = 0) {
  if (name === 'discover') {
    const scoped = activeSceneSearch()?.list;
    if (scoped) return loadSceneSearch(Boolean(retryPage || scoped.error));
    return loadDiscover(retryPage);
  }
  const list = lists[name];
  if (!list || list.loading || (!retryPage && !list.more && !list.error)) return;
  const chosenRating = rating;
  const requestPage = retryPage || list.page + 1;
  list.loading = true;
  list.error = '';
  list.controller = new AbortController();
  const { signal } = list.controller;
  if (!viewerActive() || tab !== name) refreshResults(name);
  const token = ++list.token;
  if (tab === name && viewing?.list === list) updateViewerNavigation();
  const show = result => {
    if (token !== list.token) return;
    journal('query.results', { tab:name, query:list.search, rating:chosenRating, page:requestPage,
      local:Boolean(result.local || result.cached), candidates:result.posts.map(postSnapshot) });
    list.pages.set(requestPage, result.posts);
    list.local = !!result.local;
    if (requestPage >= list.page) list.more = result.more && requestPage < 750;
    list.page = Math.max(list.page, requestPage);
    collectListPosts(name);
    if (tab === name && viewing?.list === list) extendViewer();
    if (tab !== name || !viewerActive() || viewing.list !== list) refreshResults(name);
    scheduleSessionSave();
  };
  try {
    await ready;
    if (token !== list.token) return;
    list.search ??= browseQuery();
    const result = await fetchPosts(list.search, requestPage, chosenRating, {
      signal, force: !!retryPage, onCached: cached => {
        list.stale.add(requestPage);
        show(cached);
      }
    });
    if (token !== list.token) return;
    if (result.stale) list.stale.add(requestPage);
    else {
      list.stale.delete(requestPage);
      list.retryCount = 0;
    }
    show(result);
    if (name === 'browse') finishSavedActivity(list);
  } catch (error) {
    if (token !== list.token) return;
    list.error = error.message;
    list.failedPage = requestPage;
    if (imported.size && !list.posts.length) list.posts = [...(name === 'browse' ? filterImported() : imported.values())];
  } finally {
    list.loading = false;
    if (list.error || list.stale.has(requestPage)) {
      const retry = list.retryCount ?? 0;
      list.retryCount = retry + 1;
      list.retryAt = Date.now() + retryDelays[Math.min(retry, retryDelays.length - 1)];
    }
    if (token === list.token && tab === name) {
      if (viewing?.list === list) {
        if (!list.more && !list.error && !list.stale.size) viewing.nextOnLoad = null;
        updateViewerNavigation();
        loadAheadInViewer();
      } else if (!viewerActive()) refreshResults();
    }
  }
}
function submitSearch(query, origin = 'search') {
  if (origin !== 'saved-updates') currentSavedUpdate = undefined;
  query = mapSearchTags(query, recommendation.canonical);
  const from = viewContext();
  const tokens = query.trim().split(/\s+/).filter(validTag).map(recommendation.canonical);
  const tag = tokens.length === 1 ? tokens[0] : '';
  const isArtist = tag && (origin === 'artist' || [...records.values()].some(record =>
    record.post?.tags.artist.some(name => recommendation.canonical(name) === tag)));
  if (query.trim()) setDiscoveryIntent(isArtist ? { artist:tag } : {});
  criteria = query.trim();
  searchDraft = criteria;
  searchFilters = withTypedFilters(criteria, searchFilters);
  journal('search.submit', { from, origin, query:browseQuery(), rating, unread, filters:searchFilters });
  reset('browse');
  if (tab !== 'browse') changeTab('browse', true);
  render();
  load('browse');
}

function isVideo(post) { return ['mp4','webm','mov','m4v'].includes(post.extension); }
function imageLoadMarkup(detail = false) {
  return '<span class="image-load" data-state="idle"' + (detail ? '' : ' aria-hidden="true"') + '>' +
    '<span class="image-load-track"><span></span></span><span class="image-load-label"' +
    (detail ? ' role="status"' : '') + '></span></span>';
}
function setImageLoad(indicator, state, label = '') {
  indicator.dataset.state = state;
  delete indicator.dataset.progress;
  indicator.style.removeProperty('--image-progress');
  const track = indicator.firstElementChild;
  track.removeAttribute('role');
  track.removeAttribute('aria-valuenow');
  const caption = indicator.lastElementChild;
  if (caption.textContent !== label) caption.textContent = label;
}
function setImageProgress(indicator, received, total) {
  const progress = Math.min(1, received / total);
  const track = indicator.firstElementChild;
  indicator.dataset.progress = '';
  indicator.style.setProperty('--image-progress', progress);
  track.setAttribute('role', 'progressbar');
  track.setAttribute('aria-label', '原图下载进度');
  track.setAttribute('aria-valuenow', Math.round(progress * 100));
  const caption = indicator.lastElementChild;
  if (progress === 1) caption.textContent = '正在解码';
}
function imageSources(post, thumbnail) {
  const cached = offlineItem(post.id);
  const local = cached && (thumbnail || cached.image) ? offlineURL(post.id, thumbnail ? 'preview' : 'image') : '';
  const preview = post.previewSources ?? [post.preview];
  const sample = post.sampleSources ?? [post.sample];
  const sources = thumbnail
    ? [local, ...preview, ...sample, isVideo(post) ? '' : post.original]
    : navigator.onLine === false || cached?.image === post.original
      ? [local, post.original, ...sample, ...preview]
      : [post.original, local, ...sample, ...preview];
  return [...new Set(sources.filter(Boolean))];
}
function confirmImage(url, recommendationPreview = false) {
  if (url) navigator.serviceWorker?.controller?.postMessage({ command:'image-loaded', url, recommendationPreview });
}
async function ensurePreview(sources, fallback) {
  const controller = navigator.serviceWorker?.controller;
  if (!controller) throw Error('本机缓存服务正在启动');
  for (const source of sources.slice(0, 2)) {
    if (source === fallback) return fallback;
    if (navigator.onLine === false) break;
    const loaded = await new Promise(resolve => {
      const preview = new Image();
      preview.referrerPolicy = 'no-referrer';
      const finish = ok => {
        clearTimeout(timer);
        preview.onload = preview.onerror = null;
        if (!ok) preview.removeAttribute('src');
        resolve(ok);
      };
      const timer = setTimeout(() => finish(false), 3500);
      preview.onload = () => { confirmImage(source); finish(true); };
      preview.onerror = () => finish(false);
      preview.src = source;
    });
    if (loaded) return source;
  }
  return fallback;
}

function cdnHost(source) {
  if (!source) return '';
  const url = new URL(source);
  return mediaHost(url) ? url.hostname : '';
}
const conserveMediaData = () => navigator.connection?.saveData ||
  /^(slow-)?2g$/.test(navigator.connection?.effectiveType ?? '');

function rangeImageURL(post) {
  const worker = navigator.serviceWorker?.controller;
  if (!worker || !cdnHost(post.original) || navigator.onLine === false || conserveMediaData() ||
      !['jpg','jpeg','png','gif','webp','avif','bmp'].includes(post.extension) ||
      !Number.isSafeInteger(post.fileBytes) || post.fileBytes < 4 * 1024 ** 2 || post.fileBytes > 24 * 1024 ** 2) return '';
  const url = new URL('__range-image', worker.scriptURL);
  url.search = new URLSearchParams({ src:post.original, size:String(post.fileBytes), load:String(++rangeImageSequence) });
  return url.href;
}

function watchMedia(media, sources, { loaded, exhausted, timeout = 0, changing, trace, rangeImage, imageState, recommendationPreview = false } = {}) {
  let index = -1;
  let timer;
  let source;
  let host;
  let direct = false;
  let testedDirect = false;
  let ranged = false;
  let imageAttempts = 0;
  const video = media instanceof HTMLVideoElement;
  const event = video ? 'loadedmetadata' : 'load';
  const ready = () => {
    clearTimeout(timer);
    trace?.(source, direct, ranged ? '分段加载成功' : '成功');
    if (!video) {
      if (testedDirect && host) directImageHosts.add(host);
      if (!direct || recommendationPreview) confirmImage(ranged ? source : media.currentSrc || media.src, recommendationPreview);
    }
    loaded?.();
  };
  const start = (native, useRange = false) => {
    direct = native;
    ranged = useRange;
    if (!video) {
      media.referrerPolicy = native ? 'strict-origin' : 'no-referrer';
      imageState?.(imageAttempts++ ? 'retrying' : 'loading', source);
    }
    media.src = useRange ? rangeImage.url : source;
    if (timeout) timer = setTimeout(() => failed('超时'), timeout);
  };
  const next = () => {
    source = sources[++index];
    if (!source) {
      exhausted?.();
      return;
    }
    if (index) changing?.();
    host = video ? '' : cdnHost(source);
    testedDirect = false;
    const native = !recommendationPreview && directImageHosts.has(host) && navigator.onLine !== false;
    start(native, !native && !!rangeImage?.url && rangeImage.source === source);
  };
  const failed = reason => {
    clearTimeout(timer);
    if (!media.isConnected) return;
    trace?.(source, direct, ranged ? '分段加载' + reason : reason);
    if (ranged) start(false);
    else if (!direct && host && navigator.serviceWorker?.controller && navigator.onLine !== false) {
      testedDirect = true;
      start(true);
    } else next();
  };
  const onError = () => failed('失败');
  media.addEventListener(event, ready);
  media.addEventListener('error', onError);
  next();
  return () => {
    clearTimeout(timer);
    media.removeEventListener(event, ready);
    media.removeEventListener('error', onError);
    if (video) media.pause();
    media.removeAttribute('src');
    if (video) media.load();
  };
}

function retainViewerPrefetch(sources = new Set()) {
  for (const [source, entry] of viewerPrefetch) {
    if (sources.has(source)) continue;
    viewerPrefetch.delete(source);
    clearTimeout(entry.timer);
    entry.image.onload = entry.image.onerror = null;
    entry.image.removeAttribute('src');
  }
}

function preloadViewerNeighbors() {
  if (!viewing?.loaded || viewerCollapsed || viewerClosing || document.hidden ||
      navigator.onLine === false || conserveMediaData()) {
    retainViewerPrefetch();
    return;
  }
  const sources = new Set();
  let index = viewing.index;
  for (let count = 0; count < 2; count++) {
    index = nextViewerIndex(1, index);
    if (index === -1) break;
    const post = viewing.posts[index];
    const thumbnail = imageSources(post, true)[0];
    const full = !isVideo(post) && (!post.fileBytes || post.fileBytes <= maxPrefetchBytes);
    const source = full ? imageSources(post, false)[0] : thumbnail;
    if (source) sources.add(source);
  }
  retainViewerPrefetch(sources);
  for (const source of sources) {
    if (viewerPrefetch.has(source)) continue;
    const image = new Image();
    const direct = directImageHosts.has(cdnHost(source));
    image.referrerPolicy = direct ? 'strict-origin' : 'no-referrer';
    image.fetchPriority = 'low';
    const entry = { image, ready:false };
    image.onload = () => {
      entry.ready = true;
      if (!direct) confirmImage(source);
    };
    // Leave failed entries in the window so refreshing it cannot cause a retry loop.
    image.onerror = () => { entry.failed = true; };
    entry.timer = setTimeout(() => { image.src = source; }, 120);
    viewerPrefetch.set(source, entry);
  }
}
function persist(post, action) {
  const fromDiscover = tab === 'discover' && Boolean(viewing?.scene);
  const context = viewContext();
  return ready.then(async () => {
    if (!db) return;
    const record = await saveRecord(db, post, action);
    records.set(record.id, record);
    if (['favorite', 'hide', 'recommend-less'].includes(action.type)) {
      const field = action.type === 'hide' ? 'hidden' : action.type === 'recommend-less' ? 'recommendLess' : 'favorite';
      journal('post.' + action.type, { ...context, post:post.id, value:Boolean(record[field]), snapshot:postSnapshot(post) });
    }
    recommendationVersion++;
    if (action.type === 'favorite' || action.type === 'recommend-less' || action.type === 'hide') {
      recordExposureAction(post, action.type, record, fromDiscover);
    }
    recordChannel?.postMessage(record);
    if (!viewerActive() && tab !== 'settings') refreshResults();
    return record;
  }).catch(error => {
    if (action.type === 'offline') throw error;
    notify('保存失败：' + error.message);
  });
}
function settleView(skip = false) {
  viewing?.sampleEngagement?.(true);
  if (!viewing?.started) return;
  const seconds = Math.min(300, (performance.now() - viewing.started) / 1000);
  viewing.started = 0;
  if (seconds > 0) {
    const post = viewing.posts[viewing.index];
    journal('view.duration', { ...viewContext(), seconds, advanced:skip });
    recordExposureAction(post, 'time', seconds);
    persist(post, { type:'time', seconds, skip: skip && seconds < 2 });
  }
}
function beginPost() {
  delete viewing.resumeZoom;
  viewing.started = 0;
  viewing.loaded = false;
  viewing.details = false;
  delete viewing.sampleEngagement;
  const post = viewing.posts[viewing.index];
  openedPosts.set(post.id, post.md5 ?? '');
  if (tab === 'browse') finishSavedActivity(lists.browse);
  viewing.visit = crypto.randomUUID();
  journal('view.open', { ...viewContext(), position:viewing.index + 1, via:viewing.via, snapshot:postSnapshot(post) });
  pauseExposure();
  recordExposureAction(post, 'open');
  persist(post, { type:'open' });
  if (tab === 'browse' && unread) refreshResults();
  if (offlineItem(post.id)) offlineRequest('touch', { id:post.id }).catch(() => {});
  renderViewer();
  scheduleSessionSave();
  viewing.pageBudget = viewerPageBudget;
  if (viewing.series) {
    setSetting(seriesProgressKey(viewing.series.pool.id), post.id);
    warmViewerSeries();
  }
  loadAheadInViewer();
}
function videoClock(seconds) {
  const total = Math.max(0, Number.isFinite(seconds) ? Math.floor(seconds) : 0);
  const minutes = Math.floor(total / 60);
  const tail = String(total % 60).padStart(2, '0');
  return minutes < 60 ? minutes + ':' + tail
    : Math.floor(minutes / 60) + ':' + String(minutes % 60).padStart(2, '0') + ':' + tail;
}

function filmPlayerMarkup() {
  return '<section class="film-player" aria-label="视频控制">' +
    '<div class="film-tools">' +
      '<button class="film-button" data-film="play" aria-label="播放">' + icon('play') + '</button>' +
      '<div class="film-times"><span data-film="current">0:00</span><span aria-hidden="true"> / </span><span data-film="duration">—</span></div>' +
      '<button class="film-button" data-film="mute" aria-label="静音">' + icon('speaker') + '</button>' +
      '<button class="film-button" data-film="fullscreen" aria-label="全屏">' + icon('zoom') + '</button>' +
    '</div></section>';
}

const maxFilmInterval = 30;
const filmFrameHeight = 64;
const filmSeekTolerance = .012;

function filmEdgeMarkup() {
  return '<div class="film-edge">' +
    '<div class="film-track" aria-hidden="true">' +
      '<div class="film-reel"><div class="film-buffer"><div class="film-buffer-history"></div><div class="film-buffered"></div><i class="film-request-marker" hidden></i></div><div class="film-frames"></div></div>' +
      '<div class="film-requests" hidden></div>' +
      '<div class="film-guide"><output></output><i></i></div>' +
    '</div>' +
    '<input class="film-scrubber" type="range" min="0" max="1000" value="0" aria-label="视频胶卷进度" aria-orientation="vertical" disabled>' +
  '</div>';
}

function frameEvent(video, types, ready, signal, timeout = 12000) {
  return new Promise((resolve, reject) => {
    signal.throwIfAborted();
    if (ready()) { resolve(); return; }
    const finish = error => {
      clearTimeout(timer);
      clearInterval(poll);
      for (const type of types) video.removeEventListener(type, check);
      video.removeEventListener('error', failed);
      signal.removeEventListener('abort', cancelled);
      if (error) reject(error);
      else resolve();
    };
    const check = () => { if (video.error) failed(); else if (ready()) finish(); };
    const failed = () => finish(Error('胶卷视频加载失败'));
    const cancelled = () => finish(signal.reason);
    const timer = setTimeout(() => finish(Error('胶卷缩略帧超时')), timeout);
    const poll = setInterval(check, 200);
    for (const type of types) video.addEventListener(type, check);
    video.addEventListener('error', failed, {once:true});
    signal.addEventListener('abort', cancelled, {once:true});
  });
}

async function waitForFilmFrame(video, target, signal, capture) {
  let primed = false;
  let callback;
  let captured = false;
  let readySince;
  const atTarget = () => {
    const delta = video.currentTime - target;
    return !video.seeking && video.readyState >= 2 && delta > -.12 && delta < (primed ? .35 : .12);
  };
  const presented = (_, metadata) => {
    if (atTarget() && Math.abs(metadata.mediaTime - target) <= .35) captured = capture();
    if (!captured) callback = video.requestVideoFrameCallback(presented);
  };
  if (video.requestVideoFrameCallback) callback = video.requestVideoFrameCallback(presented);
  const prime = setTimeout(() => {
    if (signal.aborted || captured) return;
    // Some mobile players only decode the sought frame after playback starts.
    primed = true;
    video.play().catch(() => {});
  }, 500);
  try {
    video.currentTime = target;
    await frameEvent(video, ['seeked','loadeddata','canplay','playing','timeupdate'], () => {
      if (captured) return true;
      if (!atTarget()) { readySince = undefined; return false; }
      readySince ??= performance.now();
      // A paused or nearly hidden video may never submit a compositor callback.
      if (!video.requestVideoFrameCallback || performance.now() - readySince >= 120) captured = capture();
      return captured;
    }, signal, 5500);
  } finally {
    clearTimeout(prime);
    if (callback !== undefined) video.cancelVideoFrameCallback(callback);
    if (primed) video.pause();
  }
}

function drawFilmFrame(canvas, video, scratch) {
  const { width, height } = canvas;
  const scale = Math.max(width / video.videoWidth, height / video.videoHeight);
  const w = width / scale;
  const h = height / scale;
  const context = canvas.getContext('2d');
  if (!context || !Number.isFinite(scale) || !video.videoWidth || !video.videoHeight) return false;
  const crop = [(video.videoWidth - w) / 2, (video.videoHeight - h) / 2, w, h, 0, 0, width, height];
  try {
    context.globalCompositeOperation = 'copy';
    if (new URL(video.currentSrc || video.src).origin !== location.origin && !video.crossOrigin) {
      // Direct cross-origin video can be painted but cannot be read back.
      context.drawImage(video, ...crop);
      return true;
    }
    const probe = scratch.getContext('2d', { willReadFrequently: true });
    probe.clearRect(0, 0, width, height);
    probe.drawImage(video, ...crop);
    try {
      // drawImage can silently skip an undecoded frame, leaving the canvas transparent.
      if (!probe.getImageData(0, 0, width, height).data.some((value, index) => index % 4 === 3 && value)) return false;
    } catch (error) {
      if (error.name !== 'SecurityError') throw error;
      context.drawImage(video, ...crop);
      scratch.width = width;
      return true;
    }
    context.drawImage(scratch, 0, 0);
    return true;
  } catch { return false; }
}

function bufferedAhead(video, time = video.currentTime, tolerance = .06) {
  for (let index = 0; index < video.buffered.length; index++) {
    if (video.buffered.start(index) <= time + tolerance && video.buffered.end(index) > time) {
      return video.buffered.end(index) - time;
    }
  }
  return 0;
}

function connectFilmPlayer(player, edge, video, { sources, onSeek, onScrub, seekClock, seekingPlayback, activeRequests, cacheStatus }) {
  const stage = edge.closest('.v-stage');
  const range = edge.querySelector('input');
  const track = edge.querySelector('.film-track');
  const reel = track.querySelector('.film-reel');
  const grid = reel.querySelector('.film-frames');
  const bufferRail = reel.querySelector('.film-buffered');
  const bufferHistoryRail = reel.querySelector('.film-buffer-history');
  const requestMarker = reel.querySelector('.film-request-marker');
  const requestLabel = track.querySelector('.film-requests');
  const guide = track.querySelector('output');
  const offset = springValue(0, { stiffness: 1150, damping: 58, mass: .65, restDelta: .1 });
  const visibility = motionValue(0);
  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');
  let fade;
  let reelHeight = reel.getBoundingClientRect().height;
  const stopOffset = offset.on('change', current => { reel.style.transform = 'translate3d(0,' + current + 'px,0)'; });
  const stopVisibility = visibility.on('change', current => {
    track.style.opacity = current;
    track.style.transform = 'translate3d(' + (1 - current) * 14 + 'px,0,0)';
  });
  const reveal = visible => {
    fade?.stop();
    if (reduceMotion.matches) visibility.jump(Number(visible));
    else fade = animate(visibility, Number(visible), {
      type: 'spring', stiffness: 600, damping: 42, mass: .7, restDelta: .003
    });
  };
  const elapsedLabel = player.querySelector('[data-film="current"]');
  const durationLabel = player.querySelector('[data-film="duration"]');
  const play = player.querySelector('[data-film="play"]');
  const mute = player.querySelector('[data-film="mute"]');
  const fullscreen = player.querySelector('[data-film="fullscreen"]');
  const frames = [];
  const scratch = document.createElement('canvas');
  scratch.width = 160;
  scratch.height = 96;
  const lifetime = new AbortController();
  const { signal } = lifetime;
  let duration = 0;
  let frameInterval = 0;
  let bufferSignature = '';
  let bufferHistorySignature = '';
  let bufferHistory = [];
  let bufferPoll;
  let drag = null;
  let previewFrame = 0;
  let previewTime = null;
  let pending = null;
  let sampleTimer;
  let sampleController;
  let playbackSource;
  let sourceAttempt = 0;
  const frameFailures = new Map();
  const needsFrame = frame => !frame.classList.contains('has-frame') || frame.classList.contains('provisional');
  const paintFrame = (frame, source, time, approximate = false) => {
    if (!drawFilmFrame(frame.querySelector('canvas'), source, scratch)) return false;
    frame.classList.add('has-frame');
    frame.classList.toggle('provisional', approximate);
    frame.querySelector('span').textContent = videoClock(time);
    if (!approximate) frameFailures.delete(frame);
    return true;
  };
  const frameReadyAt = frame => frameFailures.get(frame)?.retryAt ?? 0;
  const deferFrame = frame => {
    const failures = (frameFailures.get(frame)?.failures ?? 0) + 1;
    frameFailures.set(frame, { failures, retryAt: performance.now() + Math.min(30000, 1000 * 2 ** Math.min(failures, 5)) });
  };
  let sampleBackoff = 0;
  let metadataFailures = 0;
  const listen = (target, type, fn) => target.addEventListener(type, fn, { signal });
  const clamp = time => Math.max(0, Math.min(duration, time));
  const paintRanges = (rail, ranges) => {
    rail.replaceChildren(...ranges.map(([start, end]) => {
      const segment = document.createElement('span');
      segment.style.top = clamp(start) / duration * 100 + '%';
      segment.style.height = (clamp(end) - clamp(start)) / duration * 100 + '%';
      return segment;
    }));
  };
  const syncBuffered = () => {
    const segments = [];
    const buffered = video.buffered;
    for (let index = 0; duration > 0 && index < buffered.length; index++) {
      const start = clamp(buffered.start(index));
      const end = clamp(buffered.end(index));
      if (end > start) segments.push([start, end]);
    }
    const signature = duration + ':' + segments.join(';');
    if (signature !== bufferSignature) {
      bufferSignature = signature;
      paintRanges(bufferRail, segments);
      const seen = [...bufferHistory, ...segments].sort((a, b) => a[0] - b[0]);
      bufferHistory = [];
      for (const [start, end] of seen) {
        const previous = bufferHistory.at(-1);
        if (previous && start <= previous[1]) previous[1] = Math.max(previous[1], end);
        else bufferHistory.push([start, end]);
      }
      const historySignature = duration + ':' + bufferHistory.join(';');
      if (historySignature !== bufferHistorySignature) {
        bufferHistorySignature = historySignature;
        paintRanges(bufferHistoryRail, bufferHistory);
      }
    }
    const requests = activeRequests();
    const target = clamp(seekClock() ?? video.currentTime);
    const requestingTarget = duration > 0 && navigator.onLine !== false &&
      (requests.length > 0 || video.networkState === video.NETWORK_LOADING) &&
      (video.seeking || video.readyState < 3 || seekingPlayback()) &&
      !segments.some(([start, end]) => target >= start && target < end);
    requestMarker.hidden = !requestingTarget;
    if (requestingTarget) requestMarker.style.top = target / duration * 100 + '%';
    const kib = bytes => Number((bytes / 1024).toFixed(1));
    const text = requests.length
      ? '请求 ' + requests.map(({ start, end }) => kib(start) + '–' + kib(end + 1)).join('、') + ' KiB'
      : requestingTarget ? '正在加载 ' + videoClock(target) : cacheStatus(video.src);
    if (text !== requestLabel.textContent) requestLabel.textContent = text;
    requestLabel.hidden = !text;
  };
  const canSample = () => !signal.aborted && !document.hidden && navigator.onLine !== false &&
    !drag?.active && !seekingPlayback();
  const stopSampling = () => {
    clearTimeout(sampleTimer);
    sampleTimer = undefined;
    sampleController?.abort();
  };
  const timeForFrame = index => index * frameInterval;
  const sample = async () => {
    sampleTimer = undefined;
    if (!playbackSource || sampleController || !canSample() || (duration && !frames.some(needsFrame))) return;
    const candidates = [...new Set([playbackSource, ...sources])];
    const source = candidates[sourceAttempt % candidates.length];
    const controller = new AbortController();
    sampleController = controller;
    const sampler = document.createElement('video');
    sampler.className = 'film-sampler';
    sampler.setAttribute('aria-hidden','true');
    sampler.muted = true;
    sampler.defaultMuted = true;
    sampler.playsInline = true;
    sampler.preload = 'metadata';
    stage.append(sampler);
    sampler.src = source;
    let retrySource = false;
    try {
      const prime = setTimeout(() => {
        if (!controller.signal.aborted) sampler.play().catch(() => {});
      }, 700);
      try {
        await frameEvent(sampler, ['loadedmetadata','durationchange'],
          () => Number.isFinite(sampler.duration) && sampler.duration > 0, controller.signal, 6000);
      } finally {
        clearTimeout(prime);
        sampler.pause();
      }
      metadataFailures = 0;
      sampleBackoff = 0;
      if (video.readyState < 1 || !Number.isFinite(video.duration)) setDuration(sampler.duration);
      for (const [index, frame] of frames.entries()) {
        if (!needsFrame(frame) || frameReadyAt(frame) > performance.now()) continue;
        if (controller.signal.aborted || !canSample()) break;
        const target = timeForFrame(index);
        if (target >= sampler.duration) {
          deferFrame(frame);
          retrySource = true;
          continue;
        }
        try {
          await waitForFilmFrame(sampler, target, controller.signal, () =>
            !frame.isConnected || !needsFrame(frame) || paintFrame(frame, sampler, target));
        } catch {
          if (controller.signal.aborted) break;
          deferFrame(frame);
          retrySource = true;
          if (sampler.error) break;
        }
      }
    } catch {
      if (!controller.signal.aborted) {
        retrySource = true;
        metadataFailures++;
        sampleBackoff = performance.now() + Math.min(30000, 1500 * 2 ** Math.min(metadataFailures, 5));
      }
    } finally {
      if (retrySource && !controller.signal.aborted) sourceAttempt++;
      sampler.pause();
      sampler.removeAttribute('src');
      sampler.load();
      sampler.remove();
      if (sampleController === controller) sampleController = null;
      if (!signal.aborted) scheduleSampling();
    }
  };
  const captureCurrentFrame = (time = video.currentTime, scrubbing = false) => {
    if (document.hidden || video.readyState < 2 || video.seeking || !frames.length) return;
    const index = Math.min(frames.length - 1, Math.round(time / frameInterval));
    const frame = frames[index];
    const stamp = timeForFrame(index);
    const exact = Math.abs(time - stamp) <= Math.min(.12, frameInterval / 4);
    if (!frame || !needsFrame(frame) || (!exact && !scrubbing && (index !== 0 || time > .5)) ||
        (!exact && frame.classList.contains('has-frame') && Math.abs(time - stamp) >= Number(frame.dataset.distance))) return;
    if (paintFrame(frame, video, exact ? stamp : time, !exact)) frame.dataset.distance = Math.abs(time - stamp);
  };
  let mainFrameCallback;
  const captureScrubFrame = () => {
    if (mainFrameCallback !== undefined) video.cancelVideoFrameCallback(mainFrameCallback);
    captureCurrentFrame(video.currentTime, true);
    if (!video.requestVideoFrameCallback) return;
    mainFrameCallback = video.requestVideoFrameCallback((_, metadata) => {
      mainFrameCallback = undefined;
      if (Math.abs(video.currentTime - metadata.mediaTime) < .5) captureCurrentFrame(metadata.mediaTime, true);
    });
  };
  const scheduleSampling = () => {
    captureCurrentFrame();
    if (!canSample()) {
      stopSampling();
      return;
    }
    if (!playbackSource) return;
    if (!sampleTimer && !sampleController) {
      let nextAt = duration ? Infinity : 0;
      for (const frame of frames) if (needsFrame(frame)) nextAt = Math.min(nextAt, frameReadyAt(frame));
      if (Number.isFinite(nextAt)) sampleTimer = setTimeout(sample, Math.max(80, Math.max(nextAt, sampleBackoff) - performance.now()));
    }
  };
  const reelPosition = time => duration ? -clamp(time) / duration * reelHeight : 0;
  const show = (time, moveReel = false) => {
    const value = clamp(seekClock() ?? time);
    const portion = duration ? value / duration : 0;
    range.value = Math.round(portion * 1000);
    if (moveReel) {
      if (reduceMotion.matches) offset.jump(reelPosition(value));
      else offset.set(reelPosition(value));
    }
    guide.textContent = videoClock(value);
    range.setAttribute('aria-valuetext', videoClock(value) + (duration ? ' / ' + videoClock(duration) : ''));
    elapsedLabel.textContent = videoClock(value);
  };
  const layoutFilm = () => {
    reelHeight = reel.getBoundingClientRect().height;
    if (!duration) return;
    const count = Math.max(Math.ceil(duration / maxFilmInterval), Math.ceil(reelHeight / filmFrameHeight));
    const interval = duration / count;
    if (interval === frameInterval && count === frames.length) return;
    if (frames.length) stopSampling();
    frameInterval = interval;
    // The first frame still represents time zero after the sampling interval changes.
    for (const frame of frames.splice(1)) {
      frameFailures.delete(frame);
      frame.remove();
    }
    while (frames.length < count) {
      const frame = document.createElement('div');
      frame.className = 'film-frame';
      frame.innerHTML = '<canvas width="160" height="96"></canvas><span></span>';
      if (frames.length === 0 && video.poster) {
        const cover = document.createElement('img');
        cover.className = 'film-cover';
        cover.alt = '';
        cover.src = video.poster;
        frame.prepend(cover);
      }
      frame.querySelector('span').textContent = videoClock(timeForFrame(frames.length));
      grid.append(frame);
      frames.push(frame);
    }
    grid.style.gridTemplateRows = 'repeat(' + count + ', minmax(0, 1fr))';
  };
  const setDuration = next => {
    if (!Number.isFinite(next) || next <= 0) return;
    range.disabled = video.readyState < 1;
    if (duration !== next) {
      duration = next;
      durationLabel.textContent = videoClock(duration);
      reel.style.minHeight = duration / maxFilmInterval * filmFrameHeight + 'px';
      layoutFilm();
    }
    if (!drag) show(pending ?? video.currentTime);
  };
  const syncPlay = () => {
    const playing = !video.paused && !video.ended;
    play.innerHTML = icon(playing ? 'pause' : 'play');
    play.setAttribute('aria-label', playing ? '暂停' : '播放');
  };
  const syncMute = () => {
    mute.innerHTML = icon(video.muted ? 'muted' : 'speaker');
    mute.setAttribute('aria-label', video.muted ? '取消静音' : '静音');
  };
  const commit = (value, moveReel = false, options) => {
    if (!duration) return;
    const target = clamp(value);
    if (onSeek(target, options)) {
      pending = video.seeking || Math.abs(video.currentTime - target) > .12 ? target : null;
      show(target, moveReel);
    } else show(video.currentTime, moveReel);
  };
  const clearPreview = () => {
    cancelAnimationFrame(previewFrame);
    previewFrame = 0;
    previewTime = null;
  };
  const updatePreview = () => {
    if (previewFrame || !drag?.active || previewTime === null || video.seeking ||
        video.readyState < 1 || bufferedAhead(video, previewTime, 0) < .025) return;
    previewFrame = requestAnimationFrame(() => {
      previewFrame = 0;
      const target = previewTime;
      previewTime = null;
      if (!drag?.active || target === null || video.readyState < 1 || Math.abs(video.currentTime - target) < filmSeekTolerance ||
          bufferedAhead(video, target, 0) < .025) return;
      try { video.currentTime = target; } catch {}
    });
  };
  const measure = new ResizeObserver(() => {
    if (drag) return;
    layoutFilm();
    show(pending ?? video.currentTime);
    scheduleSampling();
  });
  measure.observe(reel);
  listen(stage, 'contextmenu', event => {
    if (!event.target.closest('a, button, textarea')) event.preventDefault();
  });
  listen(edge, 'dragstart', event => event.preventDefault());
  listen(edge, 'click', event => event.preventDefault());
  listen(edge, 'pointerdown', event => {
    if (range.disabled || event.button !== 0 || !event.isPrimary || drag) return;
    event.preventDefault();
    reelHeight = reel.getBoundingClientRect().height;
    if (!reelHeight) return;
    drag = {
      pointer: event.pointerId, startX: event.clientX, startY: event.clientY,
      startTime: 0, height: reelHeight, active: false, threshold:9
    };
    edge.setPointerCapture(event.pointerId);
  });
  listen(edge, 'pointermove', event => {
    if (drag?.pointer !== event.pointerId) return;
    const dy = event.clientY - drag.startY;
    if (!drag.active) {
      const dx = Math.abs(event.clientX - drag.startX);
      if (drag.horizontal || Math.max(dx, Math.abs(dy)) < 9) return;
      if (Math.abs(dy) <= dx * 1.12) { drag.horizontal = true; return; }
      drag.active = true;
      drag.startTime = seekClock() ?? pending ?? video.currentTime;
      drag.resumePlayback = !video.paused && !video.ended;
      drag.startY += Math.sign(dy) * drag.threshold;
      onScrub(true);
      if (drag.resumePlayback) video.pause();
      offset.jump(reelPosition(drag.startTime));
      reveal(true);
      syncBuffered();
      bufferPoll = setInterval(syncBuffered, 250);
      stopSampling();
    }
    const target = clamp(drag.startTime - (event.clientY - drag.startY) / drag.height * duration);
    drag.target = target;
    show(target, true);
    previewTime = target;
    updatePreview();
  });
  const release = (event, apply) => {
    if (drag?.pointer !== event.pointerId) return;
    const gesture = drag;
    drag = null;
    clearInterval(bufferPoll);
    if (edge.hasPointerCapture(event.pointerId)) edge.releasePointerCapture(event.pointerId);
    if (gesture.active) {
      clearPreview();
      onScrub(false);
      const target = apply ? gesture.target : gesture.startTime;
      const selectingUnbuffered = apply && bufferedAhead(video, target, 0) < .025;
      commit(target, true, { resume: gesture.resumePlayback || selectingUnbuffered });
      reveal(false);
    } else show(pending ?? video.currentTime);
    layoutFilm();
    scheduleSampling();
  };
  listen(edge, 'pointerup', event => release(event, true));
  listen(edge, 'pointercancel', event => release(event, false));
  listen(edge, 'lostpointercapture', event => release(event, false));
  listen(range, 'input', () => { if (!drag) commit(Number(range.value) / 1000 * duration); });
  listen(range, 'keydown', event => {
    if (!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Home','End'].includes(event.key)) return;
    event.preventDefault();
    const step = Math.min(5, duration / 10);
    const forward = event.key === 'ArrowRight' || event.key === 'ArrowUp';
    commit(event.key === 'Home' ? 0 : event.key === 'End' ? duration : (pending ?? video.currentTime) + (forward ? step : -step));
  });
  listen(play, 'click', () => {
    if (video.paused || video.ended) video.play().catch(() => {});
    else video.pause();
  });
  listen(mute, 'click', () => { video.muted = !video.muted; });
  if (!player.parentElement.requestFullscreen && !video.webkitEnterFullscreen) fullscreen.hidden = true;
  listen(fullscreen, 'click', () => {
    if (document.fullscreenElement) document.exitFullscreen?.().catch(() => {});
    else if (player.parentElement.requestFullscreen) {
      player.parentElement.requestFullscreen().catch(() => { try { video.webkitEnterFullscreen?.(); } catch {} });
    } else try { video.webkitEnterFullscreen?.(); } catch {}
  });
  listen(video, 'loadstart', () => {
    if (playbackSource !== video.src) {
      stopSampling();
      playbackSource = video.src;
      sourceAttempt = 0;
      sampleBackoff = 0;
      metadataFailures = 0;
      frameFailures.clear();
    }
    scheduleSampling();
  });
  for (const type of ['loadedmetadata','durationchange']) listen(video, type, () => {
    setDuration(video.duration);
    syncBuffered();
    updatePreview();
    scheduleSampling();
  });
  for (const type of ['progress','loadeddata','seeking','seeked','waiting','stalled','playing','suspend','emptied','loadstart','timeupdate']) {
    listen(video, type, syncBuffered);
  }
  for (const type of ['play','pause','ended','emptied']) listen(video, type, syncPlay);
  listen(video, 'loadeddata', () => captureCurrentFrame());
  listen(video, 'volumechange', syncMute);
  listen(video, 'seeked', () => {
    if (drag?.active) {
      captureScrubFrame();
      updatePreview();
      return;
    }
    if (video.readyState >= 2 && pending !== null && Math.abs(video.currentTime - pending) <= .12) pending = null;
    if (!drag) show(pending ?? video.currentTime);
    captureScrubFrame();
    scheduleSampling();
  });
  listen(video, 'timeupdate', () => {
    if (!video.seeking && video.readyState >= 2 && pending !== null && Math.abs(video.currentTime - pending) <= .12) pending = null;
    if (!drag) show(pending ?? video.currentTime);
    captureCurrentFrame();
  });
  listen(document, 'visibilitychange', () => { if (document.hidden) stopSampling(); else scheduleSampling(); });
  listen(window, 'offline', stopSampling);
  listen(window, 'online', () => {
    sourceAttempt = 0;
    sampleBackoff = 0;
    metadataFailures = 0;
    frameFailures.clear();
    scheduleSampling();
  });
  setDuration(video.duration);
  syncPlay();
  syncMute();
  const dispose = () => {
    lifetime.abort();
    clearInterval(bufferPoll);
    if (mainFrameCallback !== undefined) video.cancelVideoFrameCallback(mainFrameCallback);
    clearPreview();
    measure.disconnect();
    fade?.stop();
    stopOffset();
    offset.stop();
    stopVisibility();
    stopSampling();
    if (drag && edge.hasPointerCapture(drag.pointer)) edge.releasePointerCapture(drag.pointer);
  };
  return { dispose, scheduleSampling, syncBuffered };
}

function createVideoBuffer(postId, onRangeChange) {
  const controller = new AbortController();
  const service = navigator.serviceWorker;
  let worker;
  const token = Array.from(crypto.getRandomValues(new Uint8Array(16)), b => b.toString(16).padStart(2, '0')).join('');
  const requests = new Map();
  let retained = '';
  let attempted = false;
  let cacheUnavailable = false;
  service?.addEventListener('message', (event) => {
    const { type, token: receivedToken, start, end, active } = event.data ?? {};
    if (receivedToken !== token) return;
    if (type === 'video-cache-unavailable') {
      cacheUnavailable = true;
      onRangeChange();
      return;
    }
    if (type !== 'video-range' || !Number.isSafeInteger(start) || !Number.isSafeInteger(end)) return;
    if (active) requests.set(start, { start, end });
    else requests.delete(start);
    onRangeChange();
  }, { signal: controller.signal });
  const closeSession = () => {
    if (!attempted) return;
    attempted = false;
    const message = { command:'close-video-buffer', token };
    for (const target of new Set([worker, service.controller])) {
      try { target?.postMessage(message); } catch {}
    }
  };
  const prepare = async source => {
    if (!service || !cdnHost(source)) return '';
    if (!service.controller) {
      const startup = new AbortController();
      const timer = setTimeout(() => startup.abort(), 850);
      await new Promise(resolve => {
        service.addEventListener('controllerchange', resolve, { once:true, signal:startup.signal });
        startup.signal.addEventListener('abort', resolve, { once:true });
        if (service.controller) resolve();
      });
      clearTimeout(timer);
      startup.abort();
    }
    worker = service.controller;
    if (!worker || controller.signal.aborted) return '';
    const channel = new MessageChannel();
    const preparation = new Promise(resolve => {
      channel.port1.onmessage = event => resolve(event.data);
      controller.signal.addEventListener('abort', () => resolve(null), { once:true });
    });
    const timer = setTimeout(() => controller.abort(), 3500);
    try {
      attempted = true;
      worker.postMessage({ command:'prepare-video-buffer', token, source, postId:offlinePostKey(postId) }, [channel.port2]);
      const result = await preparation;
      if (!result || controller.signal.aborted) return '';
      const url = new URL('__video/' + token, worker.scriptURL);
      url.search = new URLSearchParams({ src:source, size:String(result.size), type:result.type });
      if (conserveMediaData()) url.searchParams.set('conserve', '1');
      retained = url.href;
      return retained;
    } catch { return ''; }
    finally {
      clearTimeout(timer);
      channel.port1.close();
      if (!retained) closeSession();
    }
  };
  return {
    prepare, token,
    usesCache: source => !!retained && source === retained,
    requests: () => [...requests.values()].sort((a, b) => a.start - b.start),
    status: source => !source ? '' : source !== retained ? '浏览器缓冲' : cacheUnavailable ? '部分分段未能保留' : '会话缓存',
    close() {
      controller.abort();
      closeSession();
    }
  };
}

function renderViewer(resume = null) {
  closeTagMenu();
  cancelTagPress();
  cancelViewerMedia?.();
  postDetails?.dispose();
  resetViewerInformation();
  $('#viewer-toast').textContent = '';
  const { posts, index } = viewing;
  const post = posts[index];
  const savedVideo = offlineItem(post.id)?.video?.source;
  const sources = isVideo(post)
    ? [...new Set([savedVideo, ...(post.videoSources?.length ? post.videoSources : [post.original])].filter(Boolean))]
    : imageSources(post, false);
  const src = sources[0];
  let playbackSources = sources;
  const details = ['#' + post.id, '评分 ' + post.score];
  if (post.width && post.height) details.push(post.width + ' × ' + post.height);
  if (post.fileBytes > 0) details.push(formatBytes(post.fileBytes));
  const showFilm = Boolean(src && isVideo(post));
  const control = (label, iconName, pressed = null, disabled = false) => '<button class="icon-button" data-view="' + iconName +
    '" aria-label="' + label + '" title="' + label + '"' + (pressed == null ? '' : ' aria-pressed="' + pressed + '"') +
    (disabled ? ' disabled' : '') + '>' + icon(iconName) + '</button>';
  pane.innerHTML = '<header class="v-top">' +
    '<button type="button" class="v-close" data-view="close" aria-label="关闭帖子浏览器">' + icon('close') + '</button>' +
    '<button type="button" class="v-grip" data-view="drawer" aria-label="收起帖子"><span aria-hidden="true"></span>' +
    '<span class="v-docked-title">帖子 #' + post.id + '</span></button>' +
    '<div class="v-top-status"><span class="value">' + (index + 1) + ' / ' + posts.length +
    '</span><span class="v-pagination-state" role="status"></span><span class="v-cache-state" role="status"></span></div></header>' +
    '<div class="v-stage"><div class="v-slide"><div class="v-media">' + (src ? isVideo(post)
      ? '<video playsinline preload="auto"></video>'
      : '<img class="v-image" alt="帖子 ' + post.id + '" draggable="false" referrerpolicy="no-referrer">'
    : '<p class="sub">暂无可展示的媒体地址</p>') + '</div>' +
    (src && !showFilm ? imageLoadMarkup(true) : '') + '</div>' +
    (src ? '<div class="v-status" role="status" hidden></div>' : '') +
    (showFilm ? filmEdgeMarkup() : '') + '</div>' +
    (showFilm ? filmPlayerMarkup() : '') +
    '<div class="v-details-slot"><aside class="v-details" aria-label="帖子信息" inert></aside></div><div class="v-controls">' + control('上一帖','previous',null,nextViewerIndex(-1) === -1) +
    control('收藏','heart',!!records.get(post.id)?.favorite) + control('隐藏帖子','hide',!!records.get(post.id)?.hidden) +
    control(offlineItem(post.id)?.manual ? '移除手动离线保存' : '离线保存','download',!!offlineItem(post.id)?.manual) + control('帖子详情','info',false) + (!isVideo(post) ? control('缩放图片','zoom',false) : '') +
    control('下一帖','next',null,nextViewerIndex(1) === -1 && !viewerCanLoadMore()) + '</div>';
  syncViewerDrawerAccessibility();
  informationLayer = pane.querySelector('.v-details');
  informationToolbar = pane.querySelector('.film-player');
  const footer = pane.querySelector('.v-controls');
  informationFooter?.disconnect();
  informationFooter = new ResizeObserver(([entry]) => {
    pane.style.setProperty('--viewer-footer-height', entry.target.offsetHeight + 'px');
  });
  informationFooter.observe(footer);
  pane.style.setProperty('--viewer-footer-height', footer.offsetHeight + 'px');
  postDetails = setupPostDetails(pane.querySelector('.v-details'), post, details.join(' · '), {
    escape, tagButton, icon, reducedMotion:viewerReducedMotion,
    recommendLess:records.get(post.id)?.recommendLess === true,
    relatedSearches:relatedPostSearches(post),
    canShowCommentPost:post => allowed(post) && !isExcluded(post) && !records.get(post.id)?.hidden,
    loadSeries:sourceId === 'e621' && post.poolIds?.length !== 0 ? signal => loadPostSeries(post, signal) : undefined,
    resumeSeries:id => getSetting(seriesProgressKey(id), 0),
    async loadTagThemes() {
      await ensureTaxonomy();
      if (!postTagThemes) throw Error('无法读取主题索引');
      return {index:postTagThemes, revisions:postTagRevisions || {}};
    },
    drawer: {
      start() {
        informationAnimation?.stop();
        informationLimit = informationHeight();
      const drag = createDrawerDrag(informationOffset.get(), informationLimit, !viewerReducedMotion.matches);
        return { height:drag.height, move:travel => informationOffset.set(drag.position(travel)) };
      },
      finish: (close, carryVelocity) => setViewerInformation(!close, carryVelocity ? currentInformationVelocity() : 0)
    }
  });
  updateViewerNavigation();
  const media = pane.querySelector('.v-image,video');
  const videoBuffer = showFilm ? createVideoBuffer(post.id, () => film?.syncBuffered()) : null;
  const status = pane.querySelector('.v-status');
  if (!media) return;
  const video = isVideo(post);
  const imageIndicator = pane.querySelector('.image-load');
  const imageProgressEvents = new AbortController();
  const prefetch = viewerPrefetch.get(post.original);
  const warmedOriginal = prefetch?.image.getAttribute('src') && !prefetch.failed;
  const rangedImage = video || warmedOriginal ? '' : rangeImageURL(post);
  if (rangedImage) navigator.serviceWorker.addEventListener('message', ({ data }) => {
    if (data?.type !== 'image-range-progress' || data.url !== rangedImage ||
        media.src !== rangedImage || media.classList.contains('ready-media')) return;
    setImageProgress(imageIndicator, data.received, data.total);
  }, { signal:imageProgressEvents.signal });
  const currentImageURL = () => {
    const current = media.currentSrc || media.src;
    return rangedImage && current === rangedImage ? post.original : current;
  };
  const thumbnail = imageSources(post, true)[0];
  const remoteThumbnails = imageSources(post, true).filter(cdnHost);
  const fullImages = new Set([...(post.sampleSources ?? [post.sample]), post.original].filter(Boolean));
  const isOriginalImage = () => {
    const current = currentImageURL();
    return !!post.original && (current === post.original ||
      (current === offlineURL(post.id, 'image') && offlineItem(post.id)?.image === post.original));
  };
  const warmPlaceholder = prefetch?.ready ? prefetch.image : null;
  if (warmPlaceholder || (thumbnail && thumbnail !== src)) {
    if (video) media.poster = thumbnail;
    else {
      const picture = warmPlaceholder?.cloneNode() ?? new Image();
      picture.className = 'v-placeholder';
      picture.alt = '';
      if (warmPlaceholder) picture.classList.add('ready-media');
      else picture.addEventListener('load', () => picture.classList.add('ready-media'), { once:true });
      picture.addEventListener('error', () => picture.remove(), { once:true });
      if (!warmPlaceholder) {
        const direct = directImageHosts.has(cdnHost(thumbnail)) && navigator.onLine !== false;
        picture.referrerPolicy = direct ? 'strict-origin' : 'no-referrer';
        if (!direct) picture.addEventListener('load', () => confirmImage(picture.currentSrc || picture.src), { once:true });
        picture.src = thumbnail;
      }
      media.before(picture);
    }
  }
  let bufferTimer;
  let retryTimer;
  let stop;
  let waiting = false;
  let disposed = false;
  let started = false;
  let attempts = 0;
  let pendingSeek = null;
  let seekWatch;
  let seekTimer;
  let seekFrame;
  let scrubPreview = false;
  let recovery = resume;
  let changingSource = false;
  let imageLoadAttempt = 0;
  let imageVisible = false;
  const engagementContext = viewContext();
  const trackEngagement = trackMediaEngagement(video ? 'video' : 'image', sample => {
    journal('view.engagement', { ...engagementContext, ...sample, snapshot:postSnapshot(post) });
    if (sample.seconds > (records.get(post.id)?.engagement?.seconds ?? 0)) {
      persist(post, { type:'engagement', ...sample });
    }
  });
  const sampleEngagement = viewing.sampleEngagement = (stop = false, discard = false) => {
    if (disposed || viewing?.visit !== engagementContext.view) return;
    const active = !stop && !document.hidden && dialog.open && !viewerCollapsed && !viewerClosing && !viewerPaging &&
      !informationOpen && !viewerMediaCovered && !tagMenu && media.isConnected;
    trackEngagement({
      now:performance.now(),
      position:discard || media.seeking ? NaN : media.currentTime,
      rate:media.playbackRate,
      active:active && (video
        ? !media.paused && !media.seeking && !media.ended && media.readyState >= 3 && !waiting && !scrubPreview && !changingSource
        : imageVisible),
      flush:stop
    });
  };
  let autoAttempted = false;
  let waitingForAutoSlot = false;
  let imageDwellTimer;
  let activeSave;
  const cacheLabel = pane.querySelector('.v-cache-state');
  const cacheStatus = text => { if (cacheLabel.isConnected) cacheLabel.textContent = text; };
  if (offlineItem(post.id) && records.has(post.id)) cacheStatus('可离线');
  let reportedPriority;
  const cachePriority = () => {
    const busy = !disposed && (document.hidden || navigator.onLine === false ||
      (video && (changingSource || waiting || scrubPreview || media.seeking)));
    if (busy === reportedPriority) return;
    reportedPriority = busy;
    navigator.serviceWorker?.controller?.postMessage({ command:'video-playback-priority', busy });
  };
  const saveCurrent = async (purpose, completeMissing = false) => {
    const entry = offlineItem(post.id);
    if (entry && purpose === 'recent') return offlineState;
    if (!entry && (video ? media.readyState < 1 : !media.naturalWidth)) throw Error('请等待媒体加载后再保存');
    const source = media.currentSrc || media.src;
    if (video && !entry && !videoBuffer.usesCache(source)) throw Error('此视频源无法保留分段');
    const videoURL = video ? new URL(source) : null;
    if (completeMissing && Number(videoURL?.searchParams.get('size')) > 48 * 1024 * 1024) {
      cacheStatus('仅流式播放');
      return offlineState;
    }
    const image = video ? '' : currentImageURL();
    if (!entry && !video && (post.original ? !isOriginalImage() : fullImages.size && !fullImages.has(image))) {
      throw Error(post.original ? '原图尚未加载' : '完整图片尚未加载');
    }
    if (!records.get(post.id)?.kept && !await persist(post, { type:'offline' })) {
      throw Error(storeError || '帖子信息尚未保存到本机');
    }
    if (!entry) cacheStatus('正在缓存');
    const preview = entry ? '' : await ensurePreview(remoteThumbnails, image);
    const result = await offlineRequest('save', { id:post.id, purpose, preview, image, completeMissing,
      source:videoURL?.searchParams.get('src') ?? '', token:videoBuffer?.token }, 130000);
    cacheStatus(result.items[offlinePostKey(post.id)] ? '可离线' : '未保留');
    return result;
  };
  const trackSave = (purpose, completeMissing) => {
    const job = saveCurrent(purpose, completeMissing).catch(error => {
      if (!offlineItem(post.id)) cacheStatus('缓存未完成');
      throw error;
    });
    activeSave = activeSave ? Promise.allSettled([activeSave, job]) : job;
    return job;
  };
  const rememberRecent = () => {
    const favorite = records.get(post.id)?.favorite;
    const entry = offlineItem(post.id);
    if (disposed || autoAttempted || (entry && (!favorite || entry.favorite)) ||
        (!entry && !video && post.original && !isOriginalImage()) ||
        (!favorite && offlineState?.limit === 0) || document.hidden || navigator.onLine === false ||
        (!favorite && navigator.connection?.saveData)) return;
    if (video && !favorite && automaticVideoSave) {
      if (!waitingForAutoSlot) {
        waitingForAutoSlot = true;
        automaticVideoSave.finally(() => { waitingForAutoSlot = false; rememberRecent(); });
      }
      return;
    }
    autoAttempted = true;
    const job = trackSave(favorite ? 'favorite' : 'recent', video && !favorite).catch(() => {});
    if (video && !favorite) {
      automaticVideoSave = job.finally(() => { automaticVideoSave = null; });
    }
  };
  const imageDwell = () => {
    clearTimeout(imageDwellTimer);
    if (!video && started && !document.hidden && !viewerCollapsed) imageDwellTimer = setTimeout(rememberRecent, 2000);
  };
  viewing.saveOffline = trackSave;
  viewing.cacheVisibility = () => { cachePriority(); imageDwell(); };
  let wantPlay = showFilm && (resume?.playing ?? true);
  viewing.setMediaDocked = video ? docked => {
    if (docked) media.pause();
    else if (!media.ended) requestPlayback();
  } : undefined;
  const requestPlayback = () => {
    if (disposed || viewerCollapsed || !wantPlay || scrubPreview || !media.paused) return;
    const source = media.src;
    media.play().catch(error => {
      if (error.name !== 'NotAllowedError' || disposed || viewerCollapsed || !wantPlay || scrubPreview || media.src !== source || media.muted) return;
      media.muted = true;
      media.play().catch(() => {});
    });
  };
  const attemptsLog = [];
  const trace = (url, direct, result) => {
    if (!url) return;
    const { hostname, pathname } = new URL(url);
    const kind = pathname.split('/').at(-1)?.split('.').at(-1) || '媒体';
    attemptsLog.push([hostname, kind, video ? '视频' : direct ? '浏览器直连' : '默认加载', result].join(' · '));
    if (attemptsLog.length > 12) attemptsLog.shift();
  };
  const feedback = (text = '', retry = false, diagnose = false) => {
    const signature = [text, retry, diagnose].join('|');
    if (status.dataset.message === signature) return;
    status.dataset.message = signature;
    status.replaceChildren();
    status.hidden = !text;
    status.classList.toggle('diagnostic', diagnose);
    if (text) {
      const line = document.createElement('span');
      line.textContent = text;
      status.append(line);
    }
    if (retry) {
      const button = document.createElement('button');
      button.className = 'pill';
      button.dataset.view = 'retry';
      button.textContent = '重试';
      status.append(button);
    }
    if (diagnose) {
      const link = document.createElement('a');
      link.href = video ? thumbnail || src : post.original || src;
      link.target = '_blank';
      link.rel = 'noreferrer';
      link.className = 'pill';
      link.textContent = video ? '直开封面' : post.original ? '直开原图' : '直开图片';
      status.append(link);
      const copy = document.createElement('button');
      copy.className = 'pill';
      copy.textContent = '复制诊断';
      copy.addEventListener('click', async () => {
        const report = ['e6viewer ' + update.build, '帖子列表已取得数据',
          '设备网络状态 · ' + (navigator.onLine ? '在线' : '离线'),
          '应用缓存 · ' + (navigator.serviceWorker?.controller ? '已启用' : '未接管'), ...attemptsLog].join('\n');
        try {
          await navigator.clipboard.writeText(report);
          copy.textContent = '已复制';
        } catch {
          const field = document.createElement('textarea');
          field.readOnly = true;
          field.value = report;
          field.setAttribute('aria-label', '媒体诊断');
          status.append(field);
          field.select();
          copy.textContent = '请长按复制';
        }
      });
      status.append(copy);
    }
  };
  const playbackState = () => ({
    time: pendingSeek ?? recovery?.time ?? media.currentTime ?? 0,
    playing: wantPlay
  });
  viewing.playbackPosition = video ? () => playbackState().time : undefined;
  const clearWait = (keepDiagnostic = false) => {
    waiting = false;
    cachePriority();
    clearTimeout(bufferTimer);
    clearTimeout(retryTimer);
    bufferTimer = retryTimer = undefined;
    if (!keepDiagnostic) feedback();
  };
  const stopSeekWatch = () => {
    clearTimeout(seekTimer);
    if (seekFrame !== undefined) media.cancelVideoFrameCallback(seekFrame);
    seekTimer = seekFrame = undefined;
    seekWatch = null;
  };
  const displayed = () => {
    if (started || !viewing || viewing.posts[viewing.index] !== post || !media.isConnected) return;
    started = true;
    media.classList.add('ready-media');
    if (viewing.resumeZoom) {
      const geometry = viewerZoomGeometry(pane.querySelector('.v-stage'));
      if (geometry) applyViewerZoom(geometry, constrainViewerZoom(geometry, viewing.resumeZoom));
      delete viewing.resumeZoom;
    }
    viewing.loaded = true;
    if (video) sampleEngagement();
    if (!document.hidden && !viewerCollapsed && !viewing.started) viewing.started = performance.now();
    journal('view.media-ready', viewContext());
    preloadViewerNeighbors();
  };
  const completeSeek = () => {
    pendingSeek = null;
    recovery = null;
    attempts = 0;
    clearWait();
    displayed();
  };
  const bufferedSeek = () => video && !media.error && pendingSeek !== null && bufferedAhead(media, pendingSeek) > .15;
  const queueRetry = delay => {
    if (retryTimer || document.hidden || navigator.onLine === false) return;
    retryTimer = setTimeout(() => {
      retryTimer = undefined;
      if (!document.hidden && navigator.onLine !== false && waiting && (seekWatch || !bufferedSeek())) retry();
    }, delay);
  };
  const buffering = () => {
    if (scrubPreview) return;
    if (video) sampleEngagement(true);
    const wasWaiting = waiting;
    waiting = true;
    cachePriority();
    if (seekWatch && !wasWaiting) film?.scheduleSampling();
    if (!bufferTimer && status.hidden) bufferTimer = setTimeout(() => {
      bufferTimer = undefined;
      feedback(navigator.onLine === false ? '网络已断开' : '正在缓冲', true);
    }, 900);
    if (!seekWatch) {
      const delay = retryDelays[Math.min(attempts, retryDelays.length - 1)];
      queueRetry(Math.max(bufferedSeek() ? 12000 : 5500, delay));
    }
  };
  const watchSeek = (target, { resumeBuffered = false, retriedInPlace = false } = {}) => {
    stopSeekWatch();
    const watch = { target, firstFrame: null, frameTime: null, lastFrameAt: performance.now(), stable: false };
    seekWatch = watch;
    film?.scheduleSampling();
    if (changingSource) return;
    const frameCount = () => media.getVideoPlaybackQuality?.().totalVideoFrames;
    let lastFrameCount = frameCount();
    const confirm = time => {
      if (seekWatch !== watch || media.seeking || media.readyState < 2) return;
      if (watch.firstFrame === null) {
        if (time < target - .5 || Math.abs(time - media.currentTime) > .75) return;
        watch.firstFrame = time;
      }
      if (watch.frameTime !== null && time <= watch.frameTime + .001) return;
      watch.frameTime = time;
      watch.lastFrameAt = performance.now();
      if (!watch.stable && time >= watch.firstFrame + .65) {
        watch.stable = true;
        completeSeek();
        film?.scheduleSampling();
      }
    };
    const presented = (_, { mediaTime }) => {
      seekFrame = undefined;
      confirm(mediaTime);
      if (seekWatch === watch) seekFrame = media.requestVideoFrameCallback(presented);
    };
    if (media.requestVideoFrameCallback) seekFrame = media.requestVideoFrameCallback(presented);
    const check = () => {
      if (seekWatch !== watch) return;
      if (document.hidden || navigator.onLine === false) return;
      if (!media.requestVideoFrameCallback) {
        const count = frameCount();
        if (count === undefined || count > lastFrameCount) confirm(media.currentTime);
        lastFrameCount = count;
      }
      if (seekWatch !== watch) return;
      const clockAdvanced = media.currentTime > (watch.frameTime ?? target) + .75;
      const silentFor = performance.now() - watch.lastFrameAt;
      if (resumeBuffered && !watch.stable && !retriedInPlace && !media.seeking && silentFor >= 850 &&
          bufferedAhead(media, target, 0) >= .025) {
        // Ask the current decoder for the frame again while the target is still resident.
        try {
          media.currentTime = target;
          watchSeek(target, { resumeBuffered, retriedInPlace: true });
          requestPlayback();
          return;
        } catch {}
      }
      if (silentFor >= 900 && clockAdvanced) buffering();
      else if (watch.stable && waiting && silentFor < 650) {
        clearWait();
        film?.scheduleSampling();
      }
      const backoff = retryDelays[Math.min(attempts, retryDelays.length - 1)];
      const delay = Math.max(clockAdvanced ? 3500 : 8000, backoff);
      if (silentFor >= delay) retry();
      else seekTimer = setTimeout(check, 350);
    };
    seekTimer = setTimeout(check, 350);
  };
  const loadMedia = (keepFrame = false) => {
    sampleEngagement(true);
    if (video) changingSource = true;
    stop?.();
    waiting = true;
    if (!video) {
      media.classList.remove('ready-media');
      feedback();
    }
    if (video && !keepFrame && !bufferTimer && status.hidden) bufferTimer = setTimeout(() => {
      bufferTimer = undefined;
      feedback(navigator.onLine === false ? '网络已断开' : '正在加载', true);
    }, 900);
    // Reopen the session cache before trying other sources for a repeated decoder failure.
    const keptSource = videoBuffer?.usesCache(playbackSources[0]);
    const offset = video && attempts
      ? Math.min(Math.max(0, attempts - (keptSource ? 2 : 1)), playbackSources.length - 1) : 0;
    const candidates = video
      ? [...playbackSources.slice(offset), ...playbackSources.slice(0, offset)]
      : imageSources(post, false);
    stop = watchMedia(media, candidates, {
      trace,
      rangeImage: !attempts && rangedImage ? { url:rangedImage, source:post.original } : null,
      timeout: video ? 9000 : 15000,
      imageState: (state, candidate) => {
        sampleEngagement(true);
        imageVisible = false;
        imageLoadAttempt++;
        const offline = navigator.onLine === false;
        const label = offline ? '读取本机缓存' : state === 'retrying' || attempts
          ? (candidate === post.original ? '正在重试原图' : '正在尝试备用图片')
          : (candidate === post.original ? '正在加载原图' : '正在加载图片');
        setImageLoad(imageIndicator, state, label);
      },
      loaded: () => {
        if (!video) {
          attempts = 0;
          clearWait();
          setImageLoad(imageIndicator, 'ready');
          media.classList.add('ready-media');
          displayed();
          const attempt = imageLoadAttempt;
          const current = currentImageURL();
          const full = post.original ? isOriginalImage() :
            fullImages.has(current) || fullImages.has(offlineItem(post.id)?.image) && current === offlineURL(post.id, 'image');
          if (full) {
            Promise.allSettled((media.getAnimations?.() ?? []).map(animation => animation.finished)).then(() => {
              if (disposed || attempt !== imageLoadAttempt || !media.complete || !media.naturalWidth) return;
              imageVisible = true;
              sampleEngagement();
            });
          }
          refreshViewerZoom(media.closest('.v-stage'));
          if (post.original && !isOriginalImage()) {
            const online = navigator.onLine !== false;
            const resolution = media.naturalWidth + ' × ' + media.naturalHeight;
            feedback((online ? '原图加载失败 · 预览 ' : '离线预览 · ') + resolution, online);
          }
          imageDwell();
          return;
        }
        changingSource = false;
        cachePriority();
        if (post.duration == null && Number.isFinite(media.duration) && media.duration > 0) {
          post.duration = media.duration;
          persist(post, { type:'metadata' });
        }
        const next = recovery;
        recovery = null;
        if (Number.isFinite(next?.time)) {
          pendingSeek = Number.isFinite(media.duration) ? Math.min(next.time, media.duration) : next.time;
          if (Math.abs(media.currentTime - pendingSeek) > .015) {
            try { media.currentTime = pendingSeek; } catch {}
          }
        }
        if (seekWatch) watchSeek(pendingSeek ?? seekWatch.target);
        requestPlayback();
      },
      changing: () => {
        if (video) {
          sampleEngagement(true, true);
          recovery = playbackState();
          changingSource = true;
          cachePriority();
        }
      },
      exhausted: () => {
        if (video) { recovery = playbackState(); changingSource = false; cachePriority(); }
        else setImageLoad(imageIndicator, 'idle');
        clearTimeout(bufferTimer);
        bufferTimer = undefined;
        feedback(navigator.onLine === false ? '设备离线' : '原站媒体加载失败', true, true);
        queueRetry(retryDelays[Math.min(attempts, retryDelays.length - 1)]);
      }
    });
    if (video) requestPlayback();
  };
  function retry(manual = false) {
    if (!media.isConnected) return;
    if (seekWatch && !scrubPreview && wantPlay) {
      const target = seekWatch.frameTime ?? seekWatch.target;
      clearWait();
      attempts++;
      recovery = { time: target, playing: true };
      pendingSeek = target;
      changingSource = true;
      watchSeek(target);
      loadMedia(true);
      buffering();
      return;
    }
    if (video && started && !changingSource && !media.error) {
      if (manual) {
        if (pendingSeek !== null) {
          try { media.currentTime = pendingSeek; } catch {}
        }
        if (wantPlay && media.paused) requestPlayback();
      }
      return;
    }
    clearWait(status.classList.contains('diagnostic'));
    attempts++;
    if (!video) {
      loadMedia();
      return;
    }
    recovery = playbackState();
    loadMedia(started);
    if (started) buffering();
  }
  if (video) {
    const readyToPlay = () => {
      if (scrubPreview || seekWatch || media.seeking || media.readyState < 2 || changingSource) return;
      pendingSeek = null;
      recovery = null;
      clearWait();
      displayed();
    };
    media.addEventListener('loadeddata', () => {
      readyToPlay();
      if (records.get(post.id)?.favorite) rememberRecent();
    });
    media.addEventListener('timeupdate', () => {
      if (changingSource || media.seeking || autoAttempted) return;
      let played = 0;
      for (let i = 0; i < media.played.length; i++) played += media.played.end(i) - media.played.start(i);
      if (played >= Math.min(10, media.duration * .8)) rememberRecent();
    });
    media.addEventListener('ended', rememberRecent);
    media.addEventListener('canplay', readyToPlay);
    media.addEventListener('seeked', readyToPlay);
    media.addEventListener('play', () => {
      wantPlay = true;
      if (!changingSource && media.readyState < 3) buffering();
    });
    media.addEventListener('playing', () => {
      readyToPlay();
      sampleEngagement();
    });
    media.addEventListener('ratechange', () => sampleEngagement());
    media.addEventListener('ended', () => {
      sampleEngagement(true);
      if (seekWatch?.frameTime != null) {
        stopSeekWatch();
        completeSeek();
        film?.scheduleSampling();
      }
    });
    let lastPlaybackTime = 0;
    media.addEventListener('timeupdate', () => {
      if (!media.paused && !media.seeking && !changingSource && media.currentTime > lastPlaybackTime + .15) {
        lastPlaybackTime = media.currentTime;
        if (waiting && media.readyState >= 3) readyToPlay();
        if (!waiting && !seekWatch) attempts = 0;
      }
      sampleEngagement();
    });
    media.addEventListener('pause', () => {
      sampleEngagement(true);
      if (!viewerCollapsed && !scrubPreview && media.paused && !changingSource && !media.error &&
          (seekWatch || (!media.seeking && media.readyState >= 2)) && !media.ended) {
        wantPlay = false;
        if (seekWatch) {
          stopSeekWatch();
          pendingSeek = null;
          clearWait();
          film?.scheduleSampling();
        }
      }
    });
    media.addEventListener('seeking', () => {
      sampleEngagement(true, true);
      if (scrubPreview || seekWatch || changingSource) return;
      pendingSeek = lastPlaybackTime = media.currentTime;
      if (media.readyState < 3) buffering();
    });
    media.addEventListener('waiting', () => { if (!changingSource && (wantPlay || media.seeking)) buffering(); });
    media.addEventListener('stalled', () => { if (!changingSource && media.readyState < 3 && (wantPlay || media.seeking)) buffering(); });
  } else media.fetchPriority = 'high';
  const film = showFilm ? connectFilmPlayer(pane.querySelector('.film-player'), pane.querySelector('.film-edge'), media, {
    sources,
    activeRequests: videoBuffer.requests,
    cacheStatus: videoBuffer.status,
    seekClock: () => seekWatch?.frameTime ?? seekWatch?.target,
    seekingPlayback: () => seekWatch && (!seekWatch.stable || waiting),
    onScrub(active) {
      if (active) sampleEngagement(true);
      scrubPreview = active;
      cachePriority();
      if (active) {
        stopSeekWatch();
        if (!changingSource) clearWait();
      } else sampleEngagement();
    },
    onSeek(time, { resume = wantPlay } = {}) {
      sampleEngagement(true);
      stopSeekWatch();
      if (!changingSource) clearWait();
      if (resume && time < media.duration) wantPlay = true;
      pendingSeek = time;
      if (changingSource || media.readyState === 0) {
        recovery = { time, playing:wantPlay };
      } else if (Math.abs(media.currentTime - time) >= filmSeekTolerance || media.error) {
        try { media.currentTime = time; } catch { return false; }
      } else if (media.seeking || media.readyState < 2) {
        buffering();
      } else pendingSeek = null;
      if (resume && time < media.duration) {
        pendingSeek = time;
        watchSeek(time, { resumeBuffered: bufferedAhead(media, time, 0) >= .025 });
        requestPlayback();
      }
      return true;
    }
  }) : null;
  if (videoBuffer) {
    changingSource = true;
    cachePriority();
    videoBuffer.prepare(src).then(retained => {
      if (disposed) return;
      if (retained) playbackSources = [retained, ...sources];
      loadMedia();
    });
  } else loadMedia();
  viewing.retry = () => retry(true);
  viewing.resumeOnReconnect = () => {
    if (seekWatch && !changingSource) watchSeek(seekWatch.frameTime ?? seekWatch.target);
    else if ((waiting && !scrubPreview && !bufferedSeek()) || (!video && post.original && !isOriginalImage())) {
      retry(true);
    }
  };
  cancelViewerMedia = () => {
    sampleEngagement(true);
    disposed = true;
    cachePriority();
    clearTimeout(imageDwellTimer);
    stopSeekWatch();
    film?.dispose();
    clearTimeout(bufferTimer);
    clearTimeout(retryTimer);
    changingSource = true;
    imageProgressEvents.abort();
    stop?.();
    delete viewing?.saveOffline;
    delete viewing?.cacheVisibility;
    if (videoBuffer) {
      if (activeSave) activeSave.catch(() => {}).finally(videoBuffer.close);
      else videoBuffer.close();
    }
  };
}

function updateViewerReasons() {
  if (!viewing || tab !== 'discover') return;
  const model = discoverModel();
  for (const post of viewing.posts) post.reasons = model.score(post).reasons;
  const label = pane.querySelector('.v-reasons');
  const current = viewing.posts[viewing.index].reasons;
  if (label) {
    label.hidden = !current.length;
    label.textContent = current.length ? '推荐理由 · ' + current.join('、') : '';
  }
}

function relatedPostSearches(post) {
  const tags = group => [...canonicalRules(post.tags[group] ?? [])].filter(validTag)
    .sort((a, b) => (recommendation.tagCount(a) || Infinity) - (recommendation.tagCount(b) || Infinity));
  const artists = tags('artist').filter(tag => tag !== 'unknown_artist');
  const character = tags('character')[0];
  const theme = character ?? tags('species')[0] ?? tags('copyright')[0] ?? tags('general')[0];
  const topicLabel = character ? '同角色' : theme && (post.tags.species?.length ? '同物种' : post.tags.copyright?.length ? '同作品' : '同主题');
  const results = [];
  if (theme) results.push({ label:topicLabel + (artists.length ? ' · 换画师' : ''),
    query:[theme, ...artists.slice(0, 12).map(tag => '-' + tag), '-id:' + post.id].join(' ') });
  if (artists.length && theme) results.push({ label:'同画师 · 换主题', query:artists[0] + ' -' + theme + ' -id:' + post.id });
  return results;
}

function seriesProgressKey(id) {
  return 'seriesProgress:' + savedActivityScope() + ':' + id;
}

function makeSeries(pool, postId) {
  return { pool, order:new Map(pool.ids.map((id, index) => [id, index])),
    edges:{ '-1':pool.ids.indexOf(postId) - 1, 1:pool.ids.indexOf(postId) + 1 },
    pending:new Map(), controller:new AbortController(), error:'' };
}

function seriesPostAvailable(post) {
  return post && allowed(post) && !isExcluded(post) && !records.get(post.id)?.hidden &&
    (post.original || post.sample || post.preview || post.videoSources?.length);
}

async function loadPostSeries(post, signal) {
  const detail = post.poolIds == null ? await fetchSeriesPost(post.id, signal) : post;
  signal.throwIfAborted();
  if (detail?.poolIds) post.poolIds = detail.poolIds;
  const results = await Promise.allSettled((detail?.poolIds ?? []).map(id => fetchSeriesPool(id, signal)));
  signal.throwIfAborted();
  return {
    pools:results.flatMap(result => {
      const pool = result.value;
      return pool?.ids.length > 1 && pool.ids.includes(post.id) ? [pool] : [];
    }).sort((a, b) => Number(b.category === 'series') - Number(a.category === 'series')),
    incomplete:results.some(result => result.status === 'rejected')
  };
}

function seriesHasMore(series, direction) {
  return series && series.edges[direction] >= 0 && series.edges[direction] < series.pool.ids.length;
}

async function fillViewerSeries(direction, prefetch = false) {
  const current = viewing;
  const series = current?.series;
  if (!seriesHasMore(series, direction) || viewerCollapsed || viewerClosing) return;
  const existing = series.pending.get(direction);
  if (existing) return existing;
  if (prefetch && (series.error || document.hidden || navigator.onLine === false)) return;
  const { signal } = series.controller;
  const chosenRating = rating;
  const pending = Promise.resolve().then(async () => {
    series.error = '';
    updateViewerNavigation();
    // Keep requests small so the next page can render as soon as its metadata arrives.
    for (let batchNumber = 0; batchNumber < (prefetch ? 1 : 3) && seriesHasMore(series, direction); batchNumber++) {
      const ids = [];
      let offset = series.edges[direction];
      while (offset >= 0 && offset < series.pool.ids.length && ids.length < 12) {
        ids.push(series.pool.ids[offset]);
        offset += direction;
      }
      const known = new Map(ids.flatMap(id => {
        const post = localPost(id);
        return post ? [[id, post]] : [];
      }));
      const missing = ids.filter(id => !known.has(id));
      if (missing.length) {
        const result = await fetchPosts('id:' + missing.join(','), 1, chosenRating, { signal, limit:missing.length });
        signal.throwIfAborted();
        for (const post of result.posts) if (series.order.has(post.id)) known.set(post.id, post);
        if ((result.stale || result.local) && missing.some(id => !known.has(id))) {
          // Keep the first unavailable offset so a later retry can still fill the gap.
          offset = series.edges[direction];
          for (const id of ids) {
            if (!known.has(id)) break;
            offset += direction;
          }
          if (offset === series.edges[direction]) throw Error('系列后续帖子待联网加载');
        }
      }
      if (viewing !== current || chosenRating !== rating) return;
      const currentId = current.posts[current.index].id;
      const loaded = new Set(current.posts.map(post => post.id));
      const additions = ids.slice(0, Math.abs(offset - series.edges[direction])).flatMap(id => {
        const post = known.get(id);
        return !loaded.has(id) && seriesPostAvailable(post) ? [post] : [];
      });
      series.edges[direction] = offset;
      current.posts.push(...additions);
      current.posts.sort((a, b) => series.order.get(a.id) - series.order.get(b.id));
      current.index = current.posts.findIndex(post => post.id === currentId);
      if (additions.length) {
        preloadViewerNeighbors();
        if (viewerGesture?.axis === 'x' && viewerGesture.previewDirection === direction && !viewerGesture.hasNeighbor) {
          viewerGesture.hasNeighbor = showNeighbor(direction);
        }
        return;
      }
    }
  }).catch(error => {
    if (!signal.aborted && viewing === current) series.error = error.message || '系列加载失败，点按重试';
  }).finally(() => {
    series.pending.delete(direction);
    if (viewing === current) updateViewerNavigation();
  });
  series.pending.set(direction, pending);
  return pending;
}

function warmViewerSeries() {
  if (!viewing?.series || viewerCollapsed || viewerClosing) return;
  for (const direction of [1, -1]) {
    if (nextViewerIndex(direction) === -1) void fillViewerSeries(direction, true);
  }
}

function nextViewerIndex(direction, from = viewing.index) {
  for (let index = from + direction; index >= 0 && index < viewing.posts.length; index += direction) {
    if (viewing.originTab === 'history' || !isExcluded(viewing.posts[index])) return index;
  }
  return -1;
}

function viewerListAttached(current) {
  if (!current?.list || tab !== current.originTab) return false;
  if (tab !== 'discover') return lists[tab] === current.list;
  return expandedScene === current.scene && (activeSceneSearch()?.list ?? lists.discover) === current.list;
}

function detachedViewerList(current) {
  if (!current || (current.sourceRating ?? rating) !== rating) return;
  if (current.continuation) return current.continuation;
  if (!current.list) return;
  const list = current.list;
  const lane = list.lanes?.find(item => item.id === current.scene);
  const query = list.search ?? lane?.query;
  if (query == null) return;
  const stale = list.stale.values().next().value;
  const page = stale || (list.error && !lane ? list.failedPage : 0) || lane?.page || list.page + 1;
  return { query, lane, page, customOrder:list.customOrder,
    more:Boolean((lane?.more ?? list.more) || list.error || stale), error:'', loading:false };
}

function viewerCanLoadMore() {
  const current = viewing;
  const list = current?.list;
  if (!list && !current?.continuation) return false;
  if (!current.continuation && viewerListAttached(current)) {
    return Boolean((current.scene ? sceneAvailable(current.scene) : list.more) || list.error || list.loading || list.stale.size);
  }
  const detached = detachedViewerList(current);
  return Boolean(detached?.more || detached?.loading || detached?.error);
}

function requestViewerPage(retry = false) {
  const current = viewing;
  if (!current?.list && !current?.continuation) return;
  if (current.continuation || !viewerListAttached(current)) {
    const detached = detachedViewerList(current);
    if (!detached || detached.loading || !detached.more && !detached.error) return;
    current.continuation = detached;
    const controller = new AbortController();
    detached.controller = controller;
    detached.loading = true;
    detached.error = '';
    updateViewerNavigation();
    const chosenRating = current.sourceRating ?? rating;
    void fetchPosts(detached.query, detached.page, chosenRating, { signal:controller.signal, force:retry })
      .then(result => {
        if (viewing !== current || controller.signal.aborted || rating !== chosenRating) return;
        const ids = new Set(current.posts.map(post => post.id));
        const recommendationFeed = current.originTab === 'discover';
        const candidates = recommendationFeed ? filterDiscoveryCandidates(result.posts, ids).candidates :
          (current.sourceUnread ? unseenSavedUpdates(result.posts) : result.posts)
            .filter(post => !ids.has(post.id) && !isExcluded(post) && !records.get(post.id)?.hidden);
        if (recommendationFeed && detached.lane && !detached.customOrder) {
          const lane = detached.lane;
          current.posts.push(...rankScene(candidates, lane, discoverModel()).map(({ post, ...trace }) => ({
            ...post, reasons:[...new Set(trace.support?.flatMap(seed => seed.matches.map(match => match.name)))].slice(0, 3)
          })));
        } else current.posts.push(...candidates);
        if (result.local || result.stale) detached.error = '下一批待联网加载';
        else {
          detached.page++;
          detached.more = result.more && detached.page <= 750;
        }
        updateExtendedViewer();
      }).catch(error => {
        if (!controller.signal.aborted && viewing === current) detached.error = error.message || '下一批加载失败';
      }).finally(() => {
        if (controller.signal.aborted || viewing !== current) return;
        detached.loading = false;
        if (!detached.more && !detached.error) viewing.nextOnLoad = null;
        updateViewerNavigation();
        loadAheadInViewer();
        scheduleSessionSave();
      });
    return;
  }
  const { list } = current;
  if (list.loading) return;
  const page = retry ? list.stale.values().next().value || (list.error ? list.failedPage : 0) : 0;
  void load(tab, page);
}

function loadAheadInViewer() {
  const current = viewing;
  if (!current || !current.pageBudget || viewerCollapsed || viewerClosing || document.hidden || !viewerCanLoadMore()) return;
  const state = current.continuation ?? (viewerListAttached(current) ? current.list : detachedViewerList(current));
  if (state?.loading || state?.error || state?.stale?.size) return;
  let index = current.index;
  for (let count = 0; count < viewerLookahead; count++) {
    index = nextViewerIndex(1, index);
    if (index !== -1) continue;
    current.pageBudget--;
    requestViewerPage();
    return;
  }
}

function extendViewer() {
  if (!viewerListAttached(viewing) || viewing.continuation) return;
  const shown = new Set(viewing.posts.map(post => post.id));
  const posts = displayPosts();
  viewing.posts.push(...(viewing.scene ? scenePosts(viewing.scene, posts) : posts).filter(post => !shown.has(post.id)));
  updateExtendedViewer();
}

function updateExtendedViewer() {
  preloadViewerNeighbors();
  if (viewerGesture?.axis === 'x' && viewerGesture.previewDirection === 1 && !viewerGesture.hasNeighbor) {
    viewerGesture.hasNeighbor = showNeighbor(1);
  }
  if (viewing.nextOnLoad === viewing.index && nextViewerIndex(1) !== -1 && !viewerGesture && !viewerCollapsed && !viewerClosing) {
    viewing.nextOnLoad = null;
    advance(1);
  } else updateViewerNavigation();
}

function updateViewerNavigation() {
  if (!viewing) return;
  const position = pane.querySelector('.v-top .value');
  const previous = pane.querySelector('[data-view="previous"]');
  const next = pane.querySelector('[data-view="next"]');
  if (position) {
    let index = viewing.index + 1;
    let total = viewing.posts.length;
    if (viewing.originTab !== 'history' && hasExclusions()) {
      viewing.posts.forEach((post, offset) => {
        if (offset === viewing.index || !isExcluded(post)) return;
        total--;
        if (offset < viewing.index) index--;
      });
    }
    const series = viewing.series;
    position.textContent = series
      ? (series.order.get(viewing.posts[viewing.index].id) + 1) + ' / ' + series.pool.ids.length
      : index + ' / ' + total;
    if (series) position.title = series.pool.title;
  }
  if (previous) previous.disabled = nextViewerIndex(-1) === -1 && !seriesHasMore(viewing.series, -1);
  if (next) {
    const atEdge = nextViewerIndex(1) === -1;
    next.disabled = atEdge && !viewerCanLoadMore() && !seriesHasMore(viewing.series, 1);
    const label = atEdge && (viewing.continuation?.error || viewing.list?.error) ? '重试加载下一批' : '下一帖';
    next.title = label;
    next.setAttribute('aria-label', label);
  }
  const status = pane.querySelector('.v-pagination-state');
  if (status) {
    const waiting = viewing.nextOnLoad === viewing.index && nextViewerIndex(1) === -1;
    const paging = viewing.continuation ?? viewing.list;
    status.textContent = viewing.series ? viewing.series.error ||
      (viewing.series.pending.size ? '正在加载系列' : '') : !waiting ? '' : paging?.loading ? '正在加载下一批' :
      paging?.error || paging?.stale?.size ? '下一批加载失败，滑动重试' :
      !viewing.pageBudget && viewerCanLoadMore() ? '滑动继续查找' : '';
  }
}

async function advance(direction, velocity = 0) {
  if (!viewerActive() || viewerClosing || viewerPaging) return;
  let index = nextViewerIndex(direction);
  if (index === -1 && seriesHasMore(viewing.series, direction)) {
    const seriesView = viewing;
    void settleViewerOffset(viewerOffset, 0);
    await fillViewerSeries(direction);
    if (viewing !== seriesView || !viewerActive() || viewerClosing || viewerPaging) return;
    index = nextViewerIndex(direction);
  }
  if (index === -1) {
    settleViewerOffset(viewerOffset, 0);
    if (direction > 0 && viewerCanLoadMore()) {
      viewing.nextOnLoad = viewing.index;
      viewing.pageBudget = viewerPageBudget - 1;
      requestViewerPage(true);
      updateViewerNavigation();
    }
    return;
  }
  const stage = pane.querySelector('.v-stage');
  const current = viewing;
  const nextId = current.posts[index].id;
  viewing.sampleEngagement?.(true);
  if (stage && !viewerReducedMotion.matches) {
    viewerPaging = true;
    showNeighbor(direction);
    await settleViewerOffset(viewerOffset, -direction * stage.clientWidth, { stiffness:370, damping:36, velocity });
    if (!dialog.open || viewing !== current || viewerCollapsed || viewerClosing) return;
  }
  viewerPaging = false;
  viewerOffset.jump(0);
  resetViewerZoom();
  viewing.nextOnLoad = null;
  settleView(true);
  viewing.index = current.posts.findIndex(post => post.id === nextId);
  viewing.via = direction > 0 ? 'next' : 'previous';
  beginPost();
}
function openPost(id, relatedPosts, scene, via = 'tile', series) {
  const posts = relatedPosts ?? (scene ? scenePosts(scene) : displayPosts());
  const index = posts?.findIndex(post => post.id === id) ?? -1;
  if (index < 0) return;
  if (viewing) {
    settleView(true);
    viewing.series?.controller.abort();
    viewing.continuation?.controller.abort();
  }
  if (!viewing || viewerCollapsed) viewerReturnFocus = document.activeElement;
  viewerCollapsed = false;
  resetViewerMotion();
  retainViewerPrefetch();
  viewing = { posts, index, list:relatedPosts ? undefined : tab === 'discover' ? activeSceneSearch()?.list ?? lists.discover : lists[tab], related:Boolean(relatedPosts), scene, via, originTab:tab, sourceRating:rating, sourceUnread:unread, series };
  beginPost();
  showViewerDrawer();
  if (!viewerReducedMotion.matches) {
    drawerOffset.jump(Math.min(72, dialog.clientHeight * .12));
    void settleDock();
  }
  viewing.sampleEngagement?.();
}

function restoreViewer(saved) {
  if (!Number.isSafeInteger(saved?.post) || (tab === 'settings' && !saved.docked)) return;
  const related = Array.isArray(saved.related);
  const scene = tab === 'discover' && lists.discover.lanes?.some(lane => lane.id === saved.scene)
    ? saved.scene : undefined;
  const posts = related ? saved.related.map(localPost).filter(Boolean) : scene ? scenePosts(scene) : displayPosts();
  let index = posts.findIndex(post => post.id === saved.post);
  if (index < 0) {
    // Opening a post can remove it from the unread or recommended list.
    const post = localPost(saved.post);
    if (!post || !allowed(post) || (tab !== 'history' && isExcluded(post))) return;
    index = posts.findIndex(item => item.id < post.id);
    if (index < 0) index = posts.length;
    posts.splice(index, 0, post);
  }
  const zoom = saved.zoom;
  const resumeZoom = zoom?.scale > 1 && zoom.scale <= 6 && Number.isFinite(zoom.x) &&
    Number.isFinite(zoom.y) ? zoom : undefined;
  viewing = { posts, index, list:related ? undefined : lists[tab], related, scene, resumeZoom, pageBudget:viewerPageBudget,
    originTab:tabOrder.includes(saved.originTab) ? saved.originTab : tab, docked:saved.docked === true,
    sourceRating:rating, sourceUnread:saved.sourceUnread ?? unread, visit:crypto.randomUUID() };
  const continuation = saved.continuation;
  if (typeof continuation?.query === 'string' && Number.isInteger(continuation.page) &&
      continuation.page > 0 && continuation.page <= 750 && continuation.more === true) {
    viewing.continuation = { ...continuation, error:'', loading:false };
  }
  journal('view.resume', { ...viewContext(), position:index + 1, snapshot:postSnapshot(posts[index]) });
  const time = Number.isFinite(saved.time) && saved.time > 0 ? saved.time : 0;
  viewerCollapsed = saved.collapsed === true;
  renderViewer({ time, playing:false });
  showViewerDrawer();
  if (viewerCollapsed) drawerOffset.jump(viewerDockOffset());
  if (!viewerCollapsed && saved.information === true) setViewerInformation(true);
  if (sourceId === 'e621' && Number.isSafeInteger(saved.seriesId)) {
    const current = viewing;
    const post = posts[index];
    void fetchSeriesPool(saved.seriesId).then(pool => {
      if (viewing !== current || !pool?.ids.includes(post.id)) return;
      current.series = makeSeries(pool, post.id);
      current.posts = [post];
      current.index = 0;
      updateViewerNavigation();
      warmViewerSeries();
    }).catch(() => {});
  }
  viewing.sampleEngagement?.();
  loadAheadInViewer();
}

async function importFile(file) {
  if (!file) return;
  try {
    const data = JSON.parse(await file.text());
    const posts = Array.isArray(data) ? data : data?.posts;
    if (!Array.isArray(posts)) throw Error('请选择包含 posts 数组的 JSON');
    let valid = 0;
    for (const raw of posts) {
      const post = normalize(raw);
      if (post) { imported.set(post.id, post); valid++; }
    }
    if (!valid) throw Error('文件中没有可用帖子');
    notify('已导入 ' + valid + ' 条');
    submitSearch('');
    lists.browse.posts = filterImported();
    refreshResults();
  } catch (error) { notify(error.message); }
}
async function exportBackup() {
  await ready;
  if (!db || !recordsLoaded) { notify('无法读取本机数据'); return; }
  const backup = {
    version:2, source:sourceId, exportedAt:new Date().toISOString(),
    records:[...records.values()].map(backupRecord).filter(Boolean),
    savedSearches:readSavedSearches(),
    tagRules:{
      ...Object.fromEntries(Object.keys(tagRules).map(key => [key, [...readTagRule(key)]])),
      [disabledTagSetting]:[...readTagRule(disabledTagSetting)],
      [tagExpressionSetting]:readTagExpressions(getSetting(tagExpressionSetting, [])).map(tagExpressionData)
    }
  };
  const blob = new Blob([JSON.stringify(backup, null, 2)], { type:'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = sourceId + '-backup-' + backup.exportedAt.slice(0, 10) + '.json';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 3000);
}

function backupSettings(data) {
  if (data.version === 1) return {};
  if (!Array.isArray(data.savedSearches) || !Object.hasOwn(data, 'tagRules') || !data.tagRules) {
    throw Error('备份缺少搜索或标签规则');
  }
  const savedSearches = readSavedSearches();
  const signature = entry => JSON.stringify([entry.query, restoreFilters(entry.filters), entry.unread === true]);
  const known = new Set(savedSearches.map(signature));
  for (const entry of data.savedSearches) {
    if (typeof entry?.query !== 'string' || typeof entry.name !== 'string') throw Error('备份中的搜索格式无效');
    const key = signature(entry);
    if (known.has(key)) continue;
    known.add(key);
    savedSearches.push({ id:crypto.randomUUID(), name:(entry.name.trim() || describeSavedSearch(entry)).slice(0, 48),
      query:entry.query, filters:restoreFilters(entry.filters), unread:entry.unread === true });
  }
  const settings = { savedSearches };
  for (const key of Object.keys(tagRules)) {
    const incoming = data.tagRules[key];
    if (!Array.isArray(incoming) || !incoming.every(validTag)) throw Error('备份中的标签规则格式无效');
    settings[key] = [...new Set([...readTagRule(key), ...incoming.map(tag => tag.toLowerCase())])];
  }
  if (Object.hasOwn(data.tagRules, disabledTagSetting)) {
    const incoming = data.tagRules[disabledTagSetting];
    if (!Array.isArray(incoming) || !incoming.every(validTag)) throw Error('备份中的停用标签格式无效');
    settings[disabledTagSetting] = [...new Set([...readTagRule(disabledTagSetting), ...incoming.map(tag => tag.toLowerCase())])];
  }
  if (Object.hasOwn(data.tagRules, tagExpressionSetting)) {
    const incoming = data.tagRules[tagExpressionSetting];
    if (!Array.isArray(incoming)) throw Error('备份中的排除表达式格式无效');
    try { incoming.forEach(parseTagExpression); }
    catch { throw Error('备份中的标签表达式格式无效'); }
    const stored = getSetting(tagExpressionSetting, []);
    const current = Array.isArray(stored) ? stored : [];
    settings[tagExpressionSetting] = readTagExpressions([...current, ...incoming]).map(tagExpressionData);
  }
  return settings;
}

function refreshAfterBackup() {
  recommendationVersion++;
  reset('discover');
  for (const name of ['browse','history','discover']) refreshResults(name);
  if (tab === 'discover') load(tab);
  if (tab === 'settings') refreshStorageUsage();
}

async function restoreBackup(file) {
  if (!file || restoringBackup) return;
  restoringBackup = true;
  const applied = [];
  try {
    const data = JSON.parse(await file.text());
    if (![1,2].includes(data?.version) || !Array.isArray(data?.records)) throw Error('请选择 e6viewer 导出的备份 JSON');
    const backupSource = data.source ?? (data.version === 1 ? 'e621' : '');
    if (backupSource !== sourceId) {
      if (!Object.hasOwn(sources, backupSource)) throw Error('无法识别备份的数据来源');
      throw Error('此备份来自 ' + sources[backupSource].name + '，请切换到对应来源后恢复');
    }
    const entries = data.records.map(backupRecord);
    if (entries.some(entry => !entry) || new Set(entries.map(entry => entry.id)).size !== entries.length) {
      throw Error('备份中的浏览记录格式无效');
    }
    await ready;
    if (!db || !recordsLoaded) throw Error('无法打开本机数据库');
    const settings = backupSettings(data);
    for (const [key, value] of Object.entries(settings)) {
      const storageKey = 'gallery.' + key + sourceSuffix;
      const previous = localStorage.getItem(storageKey);
      const next = JSON.stringify(value);
      if (previous === next) continue;
      localStorage.setItem(storageKey, next);
      applied.push({ storageKey, previous, next });
    }
    const restored = await restoreBackupRecords(db, entries);
    for (const record of restored) records.set(record.id, record);
    applied.length = 0;
    syncSingleTagRules();
    syncTagExpressions();
    recordChannel?.postMessage({ restored });
    if (viewing) recommendationChanged = true;
    else refreshAfterBackup();
    notify('备份已恢复 · 合并 ' + restored.length + ' 条记录');
  } catch (error) {
    for (const { storageKey, previous, next } of applied.reverse()) {
      try {
        if (localStorage.getItem(storageKey) !== next) continue;
        if (previous === null) localStorage.removeItem(storageKey);
        else localStorage.setItem(storageKey, previous);
      } catch {}
    }
    notify('恢复失败：' + error.message);
  } finally {
    restoringBackup = false;
  }
}

dockChrome.on('change', progress => tabs.style.setProperty('--chrome-progress', progress));
chromeProgress.on('change', updateSearchChrome);
searchFocus.on('change', updateSearchChrome);
chromeReducedMotion.addEventListener('change', syncPageChrome);
tabViewport.addEventListener('scroll', event => {
  if (event.target !== screen) return;
  scheduleSessionSave();
  if (chromeScrollFrame) return;
  chromeScrollFrame = requestAnimationFrame(() => {
    chromeScrollFrame = 0;
    syncPageChrome();
  });
}, { capture:true, passive:true });
tabViewport.addEventListener('focusin', event => {
  if (event.target.matches('#search input, #history-search input')) setSearchFocus(true);
});
tabViewport.addEventListener('focusout', event => {
  if (event.target.matches('#search input, #history-search input')) setSearchFocus(false);
});
tabs.addEventListener('click', event => {
  const next = event.target.closest('[data-tab]')?.dataset.tab;
  if (next) changeTab(next);
});
window.visualViewport?.addEventListener('resize', syncFilterViewport);
window.visualViewport?.addEventListener('scroll', syncFilterViewport);
savedSearchDialog.addEventListener('click', event => {
  const button = event.target.closest('[data-saved-action]');
  const action = button?.dataset.savedAction;
  if (event.target === savedSearchDialog || action === 'close') {
    savedSearchDialog.close();
    return;
  }
  if (!action) return;
  if (action === 'refresh') {
    checkSavedActivity(true);
    return;
  }
  const entries = readSavedSearches();
  const index = entries.findIndex(entry => entry.id === button.dataset.savedId);
  if (index === -1) return;
  const entry = entries[index];
  if (action === 'apply') {
    savedSearchDialog.close();
    searchFilters = restoreFilters(entry.filters);
    unread = entry.unread === true;
    setSetting('unread', unread);
    submitSearch(entry.query);
    screen.querySelector('[data-action="saved-searches"]')?.focus({ preventScroll:true });
  } else if (action === 'updates') {
    const state = savedActivity.get(entry.id);
    if (!state?.query || savedActivityScope() !== savedActivityKey) return;
    savedSearchDialog.close();
    searchFilters = { ...emptyFilters };
    unread = true;
    currentSavedUpdate = { id:entry.id, query:mapSearchTags(state.query, recommendation.canonical), scope:savedActivityKey, latest:state.latest };
    submitSearch(state.query, 'saved-updates');
  } else if (action === 'remove') {
    entries.splice(index, 1);
    if (!setSetting('savedSearches', entries)) return;
    savedActivity.delete(entry.id);
    renderSavedSearches();
    refreshSavedActivityLabels();
    const next = savedSearchDialog.querySelectorAll('.saved-search-remove')[Math.min(index, entries.length - 1)];
    (next ?? savedSearchDialog.querySelector('#saved-search-title')).focus({ preventScroll:true });
  }
});
savedSearchDialog.addEventListener('submit', event => {
  event.preventDefault();
  const entries = readSavedSearches();
  const name = event.target.elements.name.value.trim();
  const existing = entries.find(entry => entry.query === criteria && entry.unread === unread &&
    Object.keys(emptyFilters).every(key => entry.filters?.[key] === searchFilters[key]));
  if (existing && !name) {
    savedSearchDialog.close();
    notify('这组搜索已保存');
    return;
  }
  const entry = { id:existing?.id ?? crypto.randomUUID(), query:criteria, filters:searchFilters, unread };
  entry.name = name || describeSavedSearch(entry).slice(0, 48);
  const next = [entry, ...entries.filter(item => item.id !== entry.id)];
  if (setSetting('savedSearches', next)) {
    savedSearchDialog.close();
    notify('搜索已保存');
    checkSavedActivity(true);
  }
});
filterDialog.addEventListener('click', event => {
  const action = event.target.closest('[data-filter-action]')?.dataset.filterAction;
  if (event.target === filterDialog || action === 'close') filterDialog.close();
  if (action === 'reset') {
    const form = event.target.form;
    for (const [name, value] of Object.entries(emptyFilters)) form.elements[name].value = value;
    form.querySelector('#search-date-range').hidden = true;
    refreshSearchRanges.forEach(refresh => refresh());
    form.querySelector('.search-filter-error').textContent = '';
    scheduleSessionSave();
  }
});
filterDialog.addEventListener('input', event => {
  const form = event.target.form;
  if (event.target.name === 'period') {
    const custom = event.target.value === 'custom';
    form.querySelector('#search-date-range').hidden = !custom;
  }
  form.querySelector('.search-filter-error').textContent = '';
  scheduleSessionSave();
});
filterDialog.addEventListener('change', scheduleSessionSave);
filterDialog.addEventListener('close', scheduleSessionSave);
filterDialog.addEventListener('submit', event => {
  event.preventDefault();
  applySearchFilters(event.target);
});
tabViewport.addEventListener('submit', event => {
  if (!screen.contains(event.target)) return;
  if (event.target.id === 'source-account-form') {
    event.preventDefault();
    connectSourceAccount(event.target);
    return;
  }
  if (event.target.id === 'history-search') {
    event.preventDefault();
    applyHistorySearch(event.target.elements.tags, true);
    event.target.elements.tags.blur();
    return;
  }
  if (event.target.id === 'scene-search') {
    event.preventDefault();
    submitSceneSearch(new FormData(event.target).get('tags'));
    return;
  }
  if (event.target.id !== 'search') return;
  event.preventDefault();
  submitSearch(new FormData(event.target).get('tags'));
});
tabViewport.addEventListener('input', event => {
  if (event.target.matches('#history-search [name="tags"]')) {
    applyHistorySearch(event.target);
    return;
  }
  if (event.target.matches('#scene-search [name="tags"]') && sceneSearch) {
    sceneSearch.draft = event.target.value;
    updateSceneSearch();
  } else if (event.target.matches('#search [name="tags"]')) rememberSearchDraft(event.target.value);
});
tabViewport.addEventListener('change', event => {
  if (!screen.contains(event.target)) return;
  if (event.target.matches('[data-source-picker]')) return compareSource(event.target);
  if (event.target.matches('[data-default-source-picker]')) {
    const next = event.target.value;
    if (!Object.hasOwn(sources, next)) return;
    try { localStorage.setItem(sourceSetting, next); }
    catch { notify('无法保存默认站点'); event.target.value = getDefaultSource(); }
    return;
  }
  if (event.target.id === 'import-file' || event.target.id === 'backup-file') {
    const input = event.target;
    const file = input.files[0];
    input.value = '';
    if (input.id === 'backup-file') restoreBackup(file);
    else importFile(file);
  }
  if (event.target.id === 'offline-limit') {
    offlineWorking = true;
    const limit = Number(event.target.value);
    syncSettingsStorage();
    offlineRequest('configure', { limit }).catch(error => notify(error.message)).finally(() => {
      offlineWorking = false;
      refreshStorageUsage();
    });
  }
  if (event.target.id !== 'rating') return;
  rating = event.target.value;
  setSetting('rating', rating);
  for (const name of Object.keys(lists)) {
    reset(name);
    refreshResults(name);
  }
  refreshResults('history');
});
tabViewport.addEventListener('click', async event => {
  if (!screen.contains(event.target)) return;
  if (handleTagClick(event)) return;
  const button = event.target.closest('button');
  if (!button) return;
  const { action, post, ruleKind, ruleId } = button.dataset;
  if (action?.startsWith('discovery-feed-')) return categorySwipe.select(discoveryFeedOrder.indexOf(action.slice(15)));
  if (action === 'scene-enter') return changeScene(button.closest('[data-scene]').dataset.scene);
  if (action === 'scene-back') return changeScene(undefined);
  if (action === 'history-search-filters') return openSearchFilters(historyFilters, 'history');
  if (action === 'scene-search-filters' && sceneSearch) return openSearchFilters(sceneSearch.filters, sceneSearch);
  if (action === 'scene-search-clear' && sceneSearch) return submitSceneSearch('');
  if (action === 'tag-rules-menu') {
    const show = button.getAttribute('aria-expanded') !== 'true';
    return showTagRulesMenu(show, event.detail === 0);
  }
  if (action === 'tag-rules-edit' || action === 'tag-rules-done') {
    return setTagRulesEditing(action === 'tag-rules-edit', true);
  }
  if (action === 'tag-rule-add-single' || action === 'tag-rule-add-expression') {
    showTagRulesMenu(false, true);
    return openTagRuleEditor(action === 'tag-rule-add-single' ? 'single' : 'expression');
  }
  if (action === 'tag-rule-edit') return openTagRuleEditor(ruleKind, ruleId);
  if (action === 'tag-rule-delete') return deleteTagRule(ruleKind, ruleId);
  if (post) {
    if (tab === 'discover' && button.querySelector('img')?.naturalWidth) noteExposure(button);
    const scene = button.closest('.discovery-scene')?.dataset.scene;
    if (scene) journal(expandedScene ? 'scene.post.open' : 'scene.preview.open', { ...viewContext(), scene, post:Number(post), position:button._exposurePosition });
    return openPost(Number(post), undefined, scene);
  }
  if (action?.startsWith('settings-')) openSettingsPage(action.slice(9));
  if (action === 'disconnect-account') {
    const id = accountPages[settingsPage];
    try {
      localStorage.removeItem(accountStorageKey(id));
    } catch {
      notify('未能清除设备上的账号状态，请重试。');
      return;
    }
    if (id === 'e621') {
      try { sessionStorage.removeItem(accountStorageKey(id)); } catch {}
    }
    applySourceAccount(id, undefined);
    renderSettings();
    screen.querySelector('#source-account-form input')?.focus({ preventScroll:true });
  }
  if (action === 'show-offline') {
    if (historyMode !== 'offline') historyCategoryTabs.switchTo(() => setHistoryMode('offline'));
    changeTab('history');
  }
  if (action === 'refresh-storage' && !storageScan) refreshOffline().then(refreshStorageUsage);
  if (action === 'clear-offline') {
    offlineWorking = true;
    syncSettingsStorage();
    offlineRequest('clear').then(() => notify('普通缓存已清理'), error => notify(error.message)).finally(() => {
      offlineWorking = false;
      refreshStorageUsage();
    });
  }
  if (action === 'check') { checkUpdates(true); void syncTags(true); }
  if (action === 'tag-sync') void syncTags(true);
  if (action === 'tag-import') {
    const input = document.createElement('input');
    input.type='file'; input.multiple=true; input.accept='.gz';
    input.onchange=()=>{ if(input.files.length) void syncTags(true,Array.from(input.files)); };
    input.click();
  }
  if (action === 'apply') applyUpdate();
  if (action === 'export') exportBackup();
  if (action === 'export-discovery') {
    button.disabled = true;
    try {
      const blob = await discoveryLog.exportEvents();
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = sourceId + '-browsing-events.ndjson';
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 3000);
    } catch { notify('无法导出浏览情境'); }
    finally { button.disabled = false; }
  }
  if (action === 'restore-backup' && !restoringBackup) $('#backup-file').click();
  if (action === 'import') $('#import-file').click();
  if (action === 'more') {
    lists[tab].tagFillPages = 0;
    load(tab, lists[tab].local && navigator.onLine === false ? 0 : lists[tab].stale.values().next().value || 0);
  }
  if (action === 'refresh') {
    if (navigator.onLine === false) notify('联网后可刷新推荐');
    else maintainDiscovery(true);
  }
  if (action === 'discover-preferences') openRecommendationLab();
  if (action === 'search-filters') openSearchFilters();
  if (action === 'saved-searches') {
    renderSavedSearches();
    syncFilterViewport();
    savedSearchDialog.showModal();
    refreshSavedActivityLabels();
    checkSavedActivity();
  }
  if (button.dataset.clearFilter) clearSearchFilter(button.dataset.clearFilter);
  if (action === 'unread') {
    unread = !unread;
    lists.browse.tagFillPages = 0;
    setSetting('unread', unread);
    button.setAttribute('aria-pressed', unread);
    refreshResults();
  }
  if (action === 'history-search-clear') {
    const input = button.form.elements.tags;
    input.value = '';
    input.focus({ preventScroll:true });
    applyHistorySearch(input, true);
    return;
  }
  if (action?.startsWith('history-')) {
    categorySwipe.select(historyModes.findIndex(([mode]) => mode === action.slice(8)));
  }
});
tabViewport.addEventListener('click', event => {
  if (event.target.closest('[data-settings-back]')) openSettingsPage('');
});
document.addEventListener('pointerdown', event => {
  if (!event.target.closest('.tag-rule-tools')) showTagRulesMenu(false);
});
document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && $('#tag-rule-menu')?.hidden === false) {
    event.preventDefault();
    showTagRulesMenu(false, true);
  }
});
tagRuleDialog.addEventListener('click', event => {
  if (event.target === tagRuleDialog || event.target.closest('[data-rule-editor-close]')) tagRuleDialog.close();
});
tagRuleDialog.addEventListener('input', event => {
  if (event.target.form) checkTagRuleDraft(event.target.form, { composing:event.isComposing });
});
tagRuleDialog.addEventListener('compositionend', event => {
  if (event.target.form) checkTagRuleDraft(event.target.form);
});
tagRuleDialog.addEventListener('submit', event => {
  event.preventDefault();
  updateTagRuleEditor(event.target);
});
tagRuleDialog.addEventListener('close', () => {
  disposeRuleSuggestions?.();
  disposeRuleSuggestions = undefined;
  tagRuleEditor = undefined;
  tagRuleDialog.replaceChildren();
  if (tab === 'settings' && settingsPage === 'tags' &&
      (document.activeElement === document.body || document.activeElement === tagRuleDialog)) {
    $(editingTagRules ? '[data-action="tag-rules-done"]' : '[data-action="tag-rules-menu"]')?.focus({ preventScroll:true });
  }
});

function setHistoryMode(mode) {
  historyMode = mode;
  for (const button of screens.history.querySelectorAll('.category-button')) {
    button.setAttribute('aria-pressed', button.dataset.action === 'history-' + mode);
  }
  refreshCategoryView('history', historyPanel());
}

function selectHistoryMode(index) {
  rememberScroll();
  flushTileVisibility();
  setHistoryMode(historyModes[index][0]);
  restoreScroll();
  resumeExposure();
  scheduleSessionSave();
  if (historyMode === 'offline' && !offlineState) refreshOffline();
}

const historyModeOrder = historyModes.map(([mode]) => mode);
const categorySwipe = mountCategorySwipe(tabViewport, () => {
  const panel = activeCategoryPanel(screen);
  if (tab === 'history') return {
    panel, tabs:historyCategoryTabs, count:historyModes.length, keys:historyModeOrder,
    scrollTop:index => positions['history:' + historyModeOrder[index]]?.top ?? 0,
    index:historyModeOrder.indexOf(historyMode), select:selectHistoryMode
  };
  if (tab === 'discover' && !expandedScene) return {
    panel, tabs:discoveryCategoryTabs, count:discoveryFeedOrder.length, keys:discoveryFeedOrder,
    scrollTop:index => positions['discover:' + discoveryFeedOrder[index]]?.top ?? 0,
    index:discoveryFeedOrder.indexOf(discoveryFeed), select:index => changeDiscoveryFeed(discoveryFeedOrder[index])
  };
}, chromeReducedMotion, cancelTagPress, () => {
  if (tab !== 'discover' || expandedScene) return;
  const panel = activeCategoryPanel(screen);
  if (!panel) return;
  // Let the final position paint before starting any deferred work for the feed.
  requestAnimationFrame(() => setTimeout(() => {
    if (tab !== 'discover' || expandedScene || panel.hidden || categorySwipe.moving) return;
    if (discoveryRenderPending || panel._resultsStamp !== resultsStamp('discover')) {
      refreshResults('discover', false);
    } else {
      disconnectPagination();
      updateDiscoveryStatus(panel, Boolean(panel.querySelector('.discovery-scene:not([hidden])')));
      resumeExposure();
    }
    pumpThumbnails();
    maintainDiscovery();
    scheduleDiscoveryWarm();
  }, 0));
});

function cancelTagPress() {
  clearTimeout(tagPress?.timer);
  tagPress = null;
}

function closeTagMenu(restoreFocus = false) {
  if (!tagMenu) return;
  const state = tagMenu;
  const { anchor, controller, dragAnimation, stopDragUpdates, relatedImageCleanups } = state;
  tagMenu = null;
  controller.abort();
  relatedImageCleanups.forEach(cleanup => cleanup());
  dragAnimation?.stop();
  tagDialog.classList.remove('tag-menu-exiting');
  state.stopExitUpdates?.();
  state.exitAnimation?.stop();
  state.backdropAnimation?.stop();
  stopDragUpdates();
  tagDialog.style.removeProperty('--tag-backdrop-opacity');
  tagDialog.close();
  viewing?.sampleEngagement?.();
  tagDialog.replaceChildren();
  anchor.setAttribute('aria-expanded', 'false');
  if (restoreFocus && anchor.isConnected) anchor.focus({ preventScroll:true });
}

function dismissTagMenu({ restoreFocus = true, swipe = false, afterClose } = {}) {
  const state = tagMenu;
  if (!state || state.dismissPending) return;
  const finish = () => {
    if (tagMenu !== state) return;
    closeTagMenu(restoreFocus);
    afterClose?.();
  };
  if (viewerReducedMotion.matches) {
    finish();
    return;
  }

  state.dismissPending = true;
  state.gesture = null;
  state.dragAnimation?.stop();
  const options = { duration:.24, ease:[.25,.65,.35,1] };
  if (swipe) {
    state.dragAnimation = animate(state.dragOffset, Math.max(state.dragOffset.get(), state.dragTravel), options);
    state.dragAnimation.then(finish);
    return;
  }

  const popover = tagDialog.querySelector('.tag-popover');
  const { transform, opacity } = getComputedStyle(popover);
  const backdropOpacity = Number(getComputedStyle(tagDialog, '::backdrop').opacity);
  const offset = state.dragOffset.get();
  const progress = motionValue(0);
  state.stopExitUpdates = progress.on('change', value => {
    tagDialog.style.setProperty('--tag-backdrop-opacity', backdropOpacity * (1 - value));
  });
  tagDialog.style.setProperty('--tag-backdrop-opacity', backdropOpacity);
  tagDialog.classList.add('tag-menu-exiting');
  popover.classList.remove('tag-popover-enter');
  const { x, y } = state.entryOffset;
  state.exitAnimation = animate(popover, {
    transform:[transform, 'translate(' + x + 'px, ' + (y - offset) + 'px) scale(.14)'],
    opacity:[Number(opacity), 0]
  }, options);
  state.backdropAnimation = animate(progress, 1, options);
  state.exitAnimation.then(finish);
}

function openTagMenu(anchor, point) {
  if (tagMenu?.anchor === anchor) return;
  closeTagMenu();
  flushTileVisibility();
  const tag = anchor.dataset.tag.toLowerCase();
  const controller = new AbortController();
  const state = { anchor, controller, tag, feedbackPost:dialog.contains(anchor) ? viewing?.posts[viewing.index] : null, url:wikiURL(tag), dragOffset:motionValue(0), relatedImageCleanups:[] };
  tagMenu = state;
  viewing?.sampleEngagement?.(true);
  tagDialog.innerHTML = '<div class="tag-backdrop-hit" aria-hidden="true"></div>' +
    '<div class="tag-popover"><section class="tag-wiki"><header class="tag-wiki-header">' +
    '<div><span class="tag-wiki-source">' + currentSource.name + ' Wiki</span><h2 id="tag-menu-title">' + escape(tag.replaceAll('_', ' ')) +
    '</h2></div><button type="button" class="tag-wiki-close" data-wiki="close" aria-label="关闭 Wiki" autofocus>' +
    icon('close') + '</button></header>' +
    '<div class="tag-wiki-scroll" tabindex="0" aria-label="Wiki 正文"><p class="tag-wiki-status" aria-live="polite"></p>' +
    '<article class="tag-wiki-body" lang="en"></article><section class="tag-related" aria-labelledby="tag-related-title">' +
    '<header><h3 id="tag-related-title">相关帖子</h3><button type="button" data-wiki="search">查看全部</button></header>' +
    '<p class="tag-related-status sub" aria-live="polite"></p><div class="tag-related-grid" hidden></div></section></div>' +
    '<div class="tag-wiki-tools"><a data-wiki="google" target="_blank" rel="noreferrer" hidden>Google 网页翻译</a>' +
    '<button type="button" data-wiki="translate" disabled>译成中文</button></div></section>' +
    '<div class="tag-actions"><button type="button" class="pill" data-wiki="search">搜索此标签</button>' +
    tagFeedbackButtons(state) + tagRuleButtons(tag) + '<a class="pill" data-wiki="original" target="_blank" rel="noreferrer">在 ' + currentSource.name + ' 打开 Wiki</a>' +
    '<p class="tag-rule-status sub" role="status" hidden></p></div></div>';

  const bounds = anchor.getBoundingClientRect();
  const origin = point ?? { x:bounds.left + bounds.width / 2, y:bounds.top + bounds.height / 2 };
  const popover = tagDialog.querySelector('.tag-popover');
  anchor.setAttribute('aria-expanded', 'true');
  tagDialog.showModal();
  const box = popover.getBoundingClientRect();
  state.dragTravel = tagDialog.clientHeight - box.top + 16;
  state.stopDragUpdates = state.dragOffset.on('change', value => {
    const y = Math.max(0, value);
    popover.style.setProperty('--tag-drag-y', y + 'px');
    tagDialog.style.setProperty('--tag-backdrop-opacity', Math.max(0, 1 - y / state.dragTravel));
  });
  state.entryOffset = { x:origin.x - box.left - box.width / 2, y:origin.y - box.top - box.height / 2 };
  popover.style.setProperty('--tag-start-x', state.entryOffset.x + 'px');
  popover.style.setProperty('--tag-start-y', state.entryOffset.y + 'px');
  popover.classList.add('tag-popover-enter');
  loadTagWiki(state);
  loadTagRelated(state);
}

function tagFeedbackButtons({ tag, feedbackPost }) {
  if (!feedbackPost) return '';
  const selected = tagFeedback[feedbackPost.id + ':' + tag]?.direction;
  return [[1, '喜欢这张里的元素'], [-1, '不喜欢这张里的元素']].map(([direction, label]) =>
    '<button class="pill" data-tag-feedback="' + direction + '" aria-pressed="' +
    (selected === direction) + '">' + label + '</button>').join('');
}

function applyTagFeedback(state, direction) {
  const { feedbackPost:post, tag } = state;
  if (!post) return;
  const key = post.id + ':' + tag;
  const next = { ...tagFeedback };
  if (next[key]?.direction === direction) {
    delete next[key];
    direction = 0;
  } else next[key] = { post:post.id, tag, direction };
  try { localStorage.setItem(feedbackKey, JSON.stringify(next)); }
  catch { notify('无法保存标签反馈'); return; }
  tagFeedback = next;
  journal('tag.feedback', { ...viewContext(), tag, direction, snapshot:postSnapshot(post) });
  for (const item of tagDialog.querySelectorAll('[data-tag-feedback]')) {
    item.setAttribute('aria-pressed', Number(item.dataset.tagFeedback) === direction);
  }
}

async function loadTagRelated(state) {
  const status = tagDialog.querySelector('.tag-related-status');
  status.textContent = '正在读取相关帖子…';
  try {
    const result = await fetchPosts(state.tag + ' order:score', 1, rating, { signal:state.controller.signal });
    if (tagMenu !== state) return;
    state.relatedCandidates = result.posts;
    state.relatedLocal = result.local || navigator.onLine === false;
    renderTagRelated(state);
  } catch (error) {
    if (tagMenu !== state) return;
    const local = error instanceof SourceAccountError ? null : searchLocalPosts(state.tag + ' order:score', rating);
    if (local?.posts.length) {
      state.relatedCandidates = local.posts;
      state.relatedLocal = true;
      renderTagRelated(state);
      return;
    }
    const retry = document.createElement('button');
    retry.type = 'button';
    retry.dataset.wiki = 'retry-related';
    retry.textContent = '重试';
    status.replaceChildren((error instanceof SourceAccountError ? error.message : '暂时无法读取相关帖子。') + ' ', retry);
  }
}

function renderTagRelated(state) {
  const status = tagDialog.querySelector('.tag-related-status');
  const grid = tagDialog.querySelector('.tag-related-grid');
  state.relatedImageCleanups.splice(0).forEach(cleanup => cleanup());
  state.relatedPosts = state.relatedCandidates.filter(post =>
    allowed(post) && !isExcluded(post) && !records.get(post.id)?.hidden &&
    (post.preview || post.sample || post.original || post.videoSources?.length)).slice(0, 6);
  grid.hidden = !state.relatedPosts.length;
  status.textContent = grid.hidden ? '当前筛选条件下暂无相关帖子。' : state.relatedLocal ? '本机相关帖子' : '';
  grid.replaceChildren();
  for (const post of state.relatedPosts) {
    const tile = document.createElement('button');
    tile.type = 'button';
    tile.className = 'tag-related-post';
    tile.dataset.relatedPost = post.id;
    tile.setAttribute('aria-label', '预览相关帖子 ' + post.id);
    tile.innerHTML = icon(isVideo(post) ? 'play' : 'browse');
    grid.append(tile);
    const sources = imageSources(post, true);
    if (!sources.length) continue;
    tile.insertAdjacentHTML('beforeend', imageLoadMarkup());
    const indicator = tile.querySelector('.image-load');
    const image = document.createElement('img');
    image.alt = '';
    image.fetchPriority = 'low';
    image.decoding = 'async';
    image.draggable = false;
    tile.prepend(image);
    state.relatedImageCleanups.push(watchMedia(image, sources, {
      timeout: 10000,
      imageState: state => setImageLoad(indicator, state),
      loaded: () => {
        setImageLoad(indicator, 'ready');
        tile.classList.add('has-thumbnail');
      },
      exhausted: () => {
        setImageLoad(indicator, 'idle');
        image.remove();
      }
    }));
  }
}

async function loadTagWiki(state) {
  const status = tagDialog.querySelector('.tag-wiki-status');
  const article = tagDialog.querySelector('.tag-wiki-body');
  const translate = tagDialog.querySelector('[data-wiki="translate"]');
  const original = tagDialog.querySelector('[data-wiki="original"]');
  const google = tagDialog.querySelector('[data-wiki="google"]');
  status.textContent = '正在读取 Wiki…';
  original.href = state.url.href;
  google.href = googleWikiURL(state.url);
  google.hidden = true;
  try {
    const page = await fetchWiki(state.tag, state.controller.signal);
    if (tagMenu !== state) return;
    if (page) state.url = wikiURL(state.tag, page.id);
    original.href = state.url.href;
    google.href = googleWikiURL(state.url);
    if (!page?.body.trim()) {
      status.textContent = '这个标签暂无 Wiki 正文。';
      return;
    }
    renderWiki(page.body, article);
    state.page = page;
    state.source = wikiTranslationSource(article);
    status.textContent = '';
    translate.disabled = !state.source;
  } catch (error) {
    if (tagMenu !== state) return;
    status.textContent = error instanceof SourceAccountError ? error.message
      : navigator.onLine === false ? '此 Wiki 尚未保存到本机。' : 'Wiki 暂时无法读取。';
    const retry = document.createElement('button');
    retry.type = 'button';
    retry.dataset.wiki = 'retry';
    retry.textContent = '重试';
    status.append(' ', retry);
    google.hidden = false;
  }
}

async function showTagTranslation(state, button) {
  const article = tagDialog.querySelector('.tag-wiki-body');
  const scroll = tagDialog.querySelector('.tag-wiki-scroll');
  const status = tagDialog.querySelector('.tag-wiki-status');
  const google = tagDialog.querySelector('[data-wiki="google"]');
  if (state.showingChinese) {
    renderWiki(state.page.body, article);
    article.lang = 'en';
    state.showingChinese = false;
    button.textContent = '译成中文';
    status.textContent = '';
    scroll.scrollTop = 0;
    return;
  }
  button.disabled = true;
  button.textContent = '翻译中…';
  status.textContent = '';
  try {
    const translated = await translateWiki(state.page, state.source, state.controller.signal, (preview, done, total) => {
      if (tagMenu !== state) return;
      renderWiki(preview, article, true);
      article.lang = 'zh-CN';
      state.showingChinese = true;
      status.textContent = '翻译中 ' + done + ' / ' + total;
    });
    if (tagMenu !== state) return;
    renderWiki(translated, article, true);
    article.lang = 'zh-CN';
    state.showingChinese = true;
    google.hidden = true;
    status.textContent = '机器翻译';
  } catch {
    if (tagMenu !== state) return;
    status.textContent = navigator.onLine === false ? '此译文尚未保存到本机。' : (state.showingChinese ? '部分内容未能翻译。' : '暂时无法获取译文。');
    const retry = document.createElement('button');
    retry.type = 'button';
    retry.dataset.wiki = 'retry-translation';
    retry.textContent = '重试';
    status.append(' ', retry);
    google.hidden = false;
  } finally {
    if (tagMenu === state) {
      button.disabled = false;
      button.textContent = state.showingChinese ? '查看原文' : '译成中文';
    }
  }
}

function isTagBackdrop(target) {
  return target === tagDialog || target.classList.contains('tag-backdrop-hit');
}

tagDialog.addEventListener('contextmenu', event => event.preventDefault());

tagDialog.addEventListener('pointerdown', event => {
  const state = tagMenu;
  if (!state || state.dismissPending || !event.isPrimary || event.button !== 0) return;
  const target = event.target;
  const actions = target.closest('.tag-actions');
  state.suppressClick = false;
  state.backdropDown = isTagBackdrop(target);
  const scrollable = target.closest('.tag-wiki-scroll') || (actions && actions.scrollHeight > actions.clientHeight + 1);
  state.gesture = {
    id:event.pointerId, x:event.clientX, y:event.clientY, lastY:event.clientY,
    lastAt:event.timeStamp, velocity:0, started:false, offset:0, canDismiss:!scrollable
  };
});

tagDialog.addEventListener('pointermove', event => {
  const state = tagMenu;
  const gesture = state?.gesture;
  if (gesture?.id !== event.pointerId) return;
  const dy = event.clientY - gesture.y;
  if (!gesture.started) {
    const dx = Math.abs(event.clientX - gesture.x);
    if (Math.max(Math.abs(dy), dx) < 8) return;
    state.suppressClick = true;
    if (!gesture.canDismiss || dy <= dx) {
      state.gesture = null;
      return;
    }
    gesture.started = true;
    state.dragAnimation?.stop();
    gesture.offset = Math.max(0, state.dragOffset.get());
    tagDialog.setPointerCapture(event.pointerId);
  }
  const elapsed = event.timeStamp - gesture.lastAt;
  if (elapsed > 0) {
    gesture.velocity = Math.max(-2, Math.min(2, (event.clientY - gesture.lastY) / elapsed));
  }
  gesture.lastAt = event.timeStamp;
  gesture.lastY = event.clientY;
  state.dragOffset.set(Math.max(0, gesture.offset + dy - 8));
});

function settleTagDrag(event) {
  const state = tagMenu;
  const gesture = state?.gesture;
  if (gesture?.id !== event.pointerId) return;
  state.gesture = null;
  if (!gesture.started) return;
  const velocity = event.timeStamp - gesture.lastAt < 85 ? gesture.velocity : 0;
  const offset = state.dragOffset.get();
  const available = tagDialog.clientHeight - gesture.y;
  const threshold = Math.max(22, Math.min(88, (available - 8) * .7));
  const dismiss = event.type === 'pointerup' &&
    (offset >= threshold || (offset >= Math.min(26, threshold * .6) && velocity > .55));
  if (dismiss) dismissTagMenu({ swipe:true });
  else if (viewerReducedMotion.matches) state.dragOffset.jump(0);
  else {
    state.dragAnimation = animate(state.dragOffset, 0, {
      type:'spring', stiffness:460, damping:39, velocity:velocity * 1000, restDelta:.5
    });
  }
}

tagDialog.addEventListener('pointerup', settleTagDrag);
tagDialog.addEventListener('pointercancel', settleTagDrag);
tagDialog.addEventListener('lostpointercapture', event => {
  if (event.target === tagDialog) settleTagDrag(event);
});
tagDialog.addEventListener('cancel', event => {
  event.preventDefault();
  dismissTagMenu();
});
tagDialog.addEventListener('click', event => {
  const state = tagMenu;
  if (!state) return;
  if (state.dismissPending || (state.suppressClick && event.detail)) {
    event.preventDefault();
    return;
  }
  const dismiss = state.backdropDown && isTagBackdrop(event.target);
  state.backdropDown = false;
  const button = event.target.closest('button');
  const action = button?.dataset.wiki;
  if (dismiss || action === 'close') dismissTagMenu();
  else if (action === 'retry') loadTagWiki(state);
  else if (action === 'retry-related') loadTagRelated(state);
  else if (button?.dataset.relatedPost) {
    const id = Number(button.dataset.relatedPost);
    dismissTagMenu({ restoreFocus:false, afterClose:() => openPost(id, state.relatedPosts) });
  } else if (action === 'retry-translation') {
    state.showingChinese = false;
    showTagTranslation(state, tagDialog.querySelector('[data-wiki="translate"]'));
  } else if (action === 'translate') showTagTranslation(state, button);
  else if (action === 'search') {
    dismissTagMenu({ restoreFocus:false, afterClose:() => {
      if (dialog.contains(state.anchor)) collapseViewer();
      submitSearch(state.tag, 'tag');
    } });
  } else if (button?.dataset.tagFeedback) {
    applyTagFeedback(state, Number(button.dataset.tagFeedback));
  } else if (button?.dataset.tagRule) {
    const key = button.dataset.tagRule;
    if (toggleTagRule(key, state.tag)) {
      const buttons = tagDialog.querySelectorAll('[data-tag-rule]');
      const tag = recommendation.canonical(state.tag);
      for (const item of buttons) {
        const tags = item.dataset.tagRule === 'excludedTags' ? excludedTags : ignoredTags;
        item.setAttribute('aria-pressed', canonicalRules(tags).has(tag));
      }
      if (tagMenu === state && state.relatedCandidates) renderTagRelated(state);
    } else {
      const status = tagDialog.querySelector('.tag-rule-status');
      status.textContent = '无法保存设置';
      status.hidden = false;
    }
  }
});

function selectionEditor(node) {
  const element = node instanceof Element ? node : node?.parentElement;
  return element?.closest('input, textarea') ??
    (element?.isContentEditable ? element.closest('[contenteditable]') : null);
}

document.addEventListener('selectstart', event => {
  if (!selectionEditor(event.target)) event.preventDefault();
}, true);
document.addEventListener('selectionchange', () => {
  const selection = document.getSelection();
  if (!selection || selection.isCollapsed) return;
  const editor = selectionEditor(selection.anchorNode);
  if (!editor || editor !== selectionEditor(selection.focusNode)) selection.removeAllRanges();
});

for (const host of [tabViewport, dialog]) {
  host.addEventListener('pointerdown', event => {
    if (!event.isPrimary) {
      cancelTagPress();
      return;
    }
    heldTag = null;
    cancelTagPress();
    const anchor = event.target.closest('[data-tag]');
    if (!anchor || event.button !== 0) return;
    const { pointerId, clientX, clientY } = event;
    const timer = setTimeout(() => {
      if (!anchor.isConnected) return;
      heldTag = anchor;
      openTagMenu(anchor, { x:clientX, y:clientY });
    }, 500);
    tagPress = { pointerId, clientX, clientY, timer };
  });
  host.addEventListener('pointermove', event => {
    if (tagPress?.pointerId === event.pointerId &&
        Math.hypot(event.clientX - tagPress.clientX, event.clientY - tagPress.clientY) > 10) cancelTagPress();
  });
  for (const type of ['pointerup', 'pointercancel', 'pointerleave']) {
    host.addEventListener(type, event => {
      if (tagPress?.pointerId === event.pointerId) cancelTagPress();
    });
  }
  host.addEventListener('contextmenu', event => {
    const anchor = event.target.closest('[data-tag]');
    if (!anchor) return;
    event.preventDefault();
    if (tagPress) heldTag = anchor;
    cancelTagPress();
    openTagMenu(anchor, event.detail || event.clientX || event.clientY ? { x:event.clientX, y:event.clientY } : undefined);
  });
  host.addEventListener('keydown', event => {
    const anchor = event.target.closest('[data-tag]');
    if (anchor && (event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10'))) {
      event.preventDefault();
      openTagMenu(anchor);
    }
  });
  host.addEventListener('scroll', event => {
    if (event.target !== screen && !event.target.closest?.('.v-details')) return;
    closeTagMenu();
    cancelTagPress();
  }, true);
}
window.addEventListener('resize', () => closeTagMenu());
function backFromViewer() {
  if (viewerCollapsed) expandViewer();
  else if (informationOpen) setViewerInformation(false, 0, true);
  else closeViewer();
}
document.addEventListener('keydown', event => {
  if (event.key !== 'Escape' || !dialog.open || document.querySelector('dialog[open]:modal')) return;
  event.preventDefault();
  backFromViewer();
});
dialog.addEventListener('close', () => {
  if (dialog.open) return;
  viewerCollapsed = false;
  shell.inert = false;
  if (viewerReturnFocus?.isConnected && !viewerReturnFocus.closest('[inert]')) {
    viewerReturnFocus.focus({ preventScroll:true });
  }
  viewerReturnFocus = null;
  resetViewerMotion();
  closeTagMenu();
  cancelTagPress();
  heldTag = null;
  settleView();
  cancelViewerMedia?.();
  retainViewerPrefetch();
  postDetails?.dispose();
  postDetails = null;
  resetViewerInformation();
  viewing?.series?.controller.abort();
  viewing?.continuation?.controller.abort();
  viewing = null;
  resumeExposure();
  pane.replaceChildren();
  if (recommendationChanged) {
    recommendationChanged = false;
    reset('discover');
    if (tab === 'discover') load('discover');
  }
  refreshResults();
  scheduleSessionSave();
});
function handleTagClick(event) {
  const button = event.target.closest('button');
  const anchor = button?.dataset.tag ? button : null;
  if (anchor && heldTag === anchor && event.detail) {
    heldTag = null;
    return true;
  }
  if (tagMenu) return true;
  if (!anchor) return false;
  const post = viewing?.posts[viewing.index];
  const origin = post?.tags.artist.includes(anchor.dataset.tag) ? 'artist' : 'tag';
  if (dialog.contains(anchor)) collapseViewer();
  submitSearch(anchor.dataset.tag, origin);
  return true;
}

dialog.addEventListener('click', async event => {
  if (handleTagClick(event)) return;
  const button = event.target.closest('button');
  if (!button || !viewing) return;
  const action = button.dataset.view;
  if (action === 'close') {
    void closeViewer();
    return;
  }
  const post = viewing.posts[viewing.index];
  if (action === 'related-search') {
    collapseViewer();
    searchFilters = { ...emptyFilters };
    submitSearch(button.dataset.query, 'related');
    return;
  }
  if (action === 'series') {
    const parent = viewing;
    const poolId = Number(button.dataset.poolId);
    if (!Number.isSafeInteger(poolId) || poolId < 1) return;
    button.disabled = true;
    try {
      const pool = await fetchSeriesPool(poolId);
      if (viewing !== parent || !button.isConnected || viewerCollapsed || viewerClosing || parent.posts[parent.index].id !== post.id) return;
      if (!pool?.ids.includes(post.id)) throw Error('该系列已不可用');
      const saved = getSetting(seriesProgressKey(poolId), 0);
      const resume = pool.ids.includes(saved) && saved !== post.id ? localPost(saved) ?? await fetchSeriesPost(saved) : null;
      if (viewing !== parent || !button.isConnected || viewerCollapsed || viewerClosing || parent.posts[parent.index].id !== post.id) return;
      const start = seriesPostAvailable(resume) ? resume : post;
      openPost(start.id, [start], undefined, 'series', makeSeries(pool, start.id));
    } catch (error) {
      if (viewing === parent) notify(error.message || '无法打开系列');
    } finally {
      button.disabled = false;
    }
    return;
  }
  if (action === 'drawer') {
    if (event.detail && performance.now() < skipDrawerClickUntil) return;
    if (viewerCollapsed) expandViewer();
    else dismissViewer();
  }
  if (action === 'previous') advance(-1);
  if (action === 'next') advance(1);
  if (action === 'retry') viewing.retry?.();
  if (action === 'info') setViewerInformation(!informationOpen, 0, button.classList.contains('post-info-handle'));
  if (action === 'zoom') toggleViewerZoom();
  if (action === 'download') {
    button.disabled = true;
    const saved = !!offlineItem(post.id)?.manual;
    const job = saved ? offlineRequest('unpin', { id:post.id, purpose:'manual' }) : viewing.saveOffline?.('manual');
    if (!saved) {
      navigator.storage?.persist?.().catch(() => {});
      notify('正在保存到本机…');
    }
    try {
      if (!job) throw Error('媒体仍在加载');
      await job;
      const label = saved ? '离线保存' : '移除手动离线保存';
      button.setAttribute('aria-pressed', String(!saved));
      button.setAttribute('aria-label', label);
      button.title = label;
      if (button.isConnected || !dialog.open) notify(saved ? '已移除手动离线保存' : '已保存到本机');
    } catch (error) { if (button.isConnected || !dialog.open) notify(error.message); }
    finally { button.disabled = false; }
  }
  if (action === 'recommend-less') {
    button.disabled = true;
    const record = await persist(post, { type:'recommend-less' });
    if (record) {
      if (viewing) updateViewerReasons();
      else refreshResults('discover');
      if (button.isConnected) {
        button.setAttribute('aria-pressed', String(record.recommendLess));
        button.textContent = record.recommendLess ? '撤销减少类似推荐' : '减少类似推荐';
        notify(record.recommendLess ? '将减少类似推荐' : '已撤销推荐反馈');
      }
    }
    button.disabled = false;
  }
  if (action === 'heart' || action === 'hide') {
    button.disabled = true;
    const type = action === 'heart' ? 'favorite' : 'hide';
    const record = await persist(post, { type });
    if (record && type === 'favorite') {
      updateViewerReasons();
      const job = record.favorite && button.isConnected ? viewing?.saveOffline?.('favorite') :
        !record.favorite ? offlineRequest('unpin', { id:post.id, purpose:'favorite' }) : null;
      job?.catch(() => { if (record.favorite) notify('已收藏。媒体待缓存，可重新打开或手动保存。'); });
    }
    if (record && button.isConnected) button.setAttribute('aria-pressed', !!record[type === 'hide' ? 'hidden' : 'favorite']);
    button.disabled = false;
  }
});
dialog.addEventListener('keydown', event => {
  if (tagMenu || viewerCollapsed) return;
  if (event.target instanceof HTMLVideoElement || event.target.closest('.film-player, .film-edge, .v-details')) return;
  if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
    event.preventDefault();
    advance(event.key === 'ArrowLeft' ? -1 : 1);
  }
});
const viewerReducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
const viewerOffset = motionValue(0);
const drawerOffset = motionValue(0);
const informationOffset = motionValue(0);
let informationOpen = false;
let informationAnimation;
let informationLayer;
let informationToolbar;
let informationFooter;
let informationLimit = 0;
let viewerMediaCovered = false;
function syncViewerMediaCoverage() {
  const covered = viewerCollapsed || informationOffset.get() > .5 || Math.abs(viewerOffset.get()) > .5 || drawerOffset.get() > .5;
  if (covered === viewerMediaCovered) return;
  viewerMediaCovered = covered;
  viewing?.sampleEngagement?.(covered);
}
const currentInformationVelocity = () => Math.max(-1800, Math.min(1800, informationOffset.getVelocity()));
informationOffset.on('change', height => {
  syncViewerMediaCoverage();
  const reveal = Math.max(0, height);
  if (informationLayer) informationLayer.style.transform = 'translate3d(0,' + (informationLimit - reveal) + 'px,0)';
  if (informationToolbar) informationToolbar.style.transform = reveal ? 'translate3d(0,' + -reveal + 'px,0)' : '';
});

function informationHeight() {
  return Math.max(0, Math.min(560, dialog.clientHeight * .55, dialog.clientHeight - 140));
}

function resetViewerInformation() {
  informationAnimation?.stop();
  informationFooter?.disconnect();
  informationOpen = false;
  informationOffset.jump(0);
  informationLayer = informationToolbar = null;
}

function setViewerInformation(open, velocity = 0, focusControl = false) {
  const details = pane.querySelector('.v-details');
  const control = pane.querySelector('.v-controls [data-view="info"]');
  if (!details || viewerClosing) return;
  informationOpen = open;
  viewing?.sampleEngagement?.(open);
  scheduleSessionSave();
  const restoreFocus = focusControl || (!open && details.contains(document.activeElement));
  details.inert = !open;
  control.setAttribute('aria-pressed', String(open));
  control.setAttribute('aria-expanded', String(open));
  if (restoreFocus) control.focus({ preventScroll:true });
  if (open) postDetails?.open();
  informationAnimation?.stop();
  informationLimit = informationHeight();
  const target = open ? informationLimit : 0;
  if (viewerReducedMotion.matches) informationOffset.jump(target);
  else informationAnimation = animate(informationOffset, target, {
    type:'spring', stiffness:open ? 245 : 285, damping:open ? 26 : 31, restSpeed:6, restDelta:.25, velocity
  });
}
let viewerAnimation;
let zoomAnimation;
let viewerGesture;
let suppressFilmToolbarClick = false;
let lastViewerTap;
let viewerClosing = false;
let viewerReturnFocus;
let drawerDrag;
let drawerAnimating = false;
let drawerTransition = 0;
let skipDrawerClickUntil = 0;
let viewerPaging = false;
const viewerPointers = new Map();
const originalZoom = { scale:1, x:0, y:0 };
let viewerZoom = originalZoom;
let zoomGesture;
viewerOffset.on('change', x => {
  pane.style.setProperty('--viewer-x', x + 'px');
  syncViewerMediaCoverage();
});
drawerOffset.on('change', drawViewerDrawer);

function viewerDockOffset() {
  const bounds = dialog.getBoundingClientRect();
  const nav = tabs.getBoundingClientRect();
  const top = pane.offsetTop;
  const bottom = nav.top + nav.height / 2 - bounds.top;
  return Math.max(0, bottom - top - 44);
}

function drawViewerDrawer(offset) {
  syncViewerMediaCoverage();
  const y = Math.max(0, offset);
  const dock = viewerDockOffset();
  const compact = viewing?.docked ? Math.max(0, Math.min(1, (y - dock + 104) / 104)) : 0;
  const clip = compact ? Math.max(0, pane.offsetHeight - dock - 44) : 0;
  pane.style.setProperty('--drawer-y', y + 'px');
  pane.style.setProperty('--drawer-clip', clip * compact + 'px');
  pane.style.setProperty('--drawer-bottom-radius', compact * 17 + 'px');
  pane.style.setProperty('--drawer-compact', compact);
  dialog.style.setProperty('--drawer-dim', Math.max(0, .68 * (1 - y / Math.max(1, dock))));
}

function syncViewerDrawerAccessibility() {
  dialog.toggleAttribute('data-collapsed', viewerCollapsed);
  dialog.setAttribute('aria-modal', String(!viewerCollapsed));
  shell.inert = dialog.open && !viewerCollapsed;
  for (const child of pane.children) child.inert = viewerCollapsed && !child.classList.contains('v-top');
  const grip = pane.querySelector('.v-grip');
  grip?.setAttribute('aria-label', viewerCollapsed ? '继续查看帖子 #' + viewing.posts[viewing.index].id : '收起帖子');
  const status = pane.querySelector('.v-top-status');
  if (status) status.inert = viewerCollapsed;
}

function showViewerDrawer() {
  if (!dialog.open) dialog.show();
  syncViewerDrawerAccessibility();
  drawViewerDrawer(drawerOffset.get());
  if (!viewerCollapsed) pane.querySelector('.v-grip')?.focus({ preventScroll:true });
  else if (dialog.contains(document.activeElement)) screen.querySelector('.page-title')?.focus({ preventScroll:true });
}

async function settleDock(velocity = 0) {
  const transition = ++drawerTransition;
  drawerAnimating = true;
  await settleViewerOffset(drawerOffset, viewerCollapsed ? viewerDockOffset() : 0, {
    stiffness:viewerCollapsed ? 300 : 275, damping:32, velocity
  });
  if (transition !== drawerTransition) return;
  drawerAnimating = false;
  if (viewerCollapsed) drawerOffset.jump(viewerDockOffset());
}

function collapseViewer(velocity = 0) {
  if (!dialog.open || viewerCollapsed || viewerClosing) return;
  closeTagMenu();
  settleView();
  setViewerInformation(false);
  viewing.docked = true;
  viewing.nextOnLoad = null;
  viewerPaging = false;
  viewerOffset.jump(0);
  viewerCollapsed = true;
  viewing.setMediaDocked?.(true);
  viewing.cacheVisibility?.();
  syncViewerDrawerAccessibility();
  if (dialog.contains(document.activeElement)) {
    screen.querySelector('.page-title')?.focus({ preventScroll:true });
  }
  resumeExposure();
  refreshResults();
  retryVisibleThumbnails();
  scheduleSessionSave();
  void settleDock(velocity);
}

function expandViewer(velocity = 0) {
  if (!dialog.open || !viewerCollapsed || viewerClosing) return;
  pauseExposure();
  viewerCollapsed = false;
  syncViewerDrawerAccessibility();
  pane.querySelector('.v-grip')?.focus({ preventScroll:true });
  if (viewing.loaded && !document.hidden) viewing.started = performance.now();
  viewing.setMediaDocked?.(false);
  viewing.cacheVisibility?.();
  preloadViewerNeighbors();
  warmViewerSeries();
  loadAheadInViewer();
  updateViewerNavigation();
  scheduleSessionSave();
  void settleDock(velocity);
}

function dismissViewer(velocity = 0) {
  if (viewing?.docked) collapseViewer(velocity);
  else void closeViewer(velocity);
}

function settleViewerOffset(value, target, options = {}) {
  viewerAnimation?.stop();
  if (viewerReducedMotion.matches) {
    value.jump(target);
    return Promise.resolve();
  }
  viewerAnimation = animate(value, target, {
    type:'spring', stiffness:420, damping:40, restDelta:.5, ...options
  });
  return viewerAnimation;
}

function resetViewerMotion() {
  viewerAnimation?.stop();
  drawerTransition++;
  drawerAnimating = false;
  drawerDrag = viewerEdgeDrag = null;
  resetViewerZoom();
  viewerOffset.jump(0);
  drawerOffset.jump(0);
  viewerGesture = lastViewerTap = null;
  viewerClosing = viewerPaging = false;
}

function resetViewerZoom() {
  zoomAnimation?.stop();
  viewerZoom = originalZoom;
  zoomGesture = null;
  viewerPointers.clear();
}

async function closeViewer(velocity = 0) {
  if (!dialog.open || viewerClosing) return;
  viewerClosing = true;
  drawerDrag = viewerEdgeDrag = null;
  viewing?.sampleEngagement?.(true);
  closeTagMenu();
  await settleViewerOffset(drawerOffset, dialog.clientHeight + 12, { stiffness:390, damping:38, velocity });
  if (dialog.open && viewerClosing) dialog.close();
}

function showNeighbor(direction) {
  const stage = pane.querySelector('.v-stage');
  const index = nextViewerIndex(direction);
  let preview = stage.querySelector('.v-page-preview');
  if (index === -1) { preview?.remove(); return false; }
  if (preview?.dataset.index === String(index)) return true;
  preview?.remove();
  preview = document.createElement('div');
  preview.className = 'v-page-preview';
  preview.dataset.index = index;
  preview.setAttribute('aria-hidden', 'true');
  preview.style.setProperty('--viewer-side', direction * 100 + '%');
  const post = viewing.posts[index];
  const warm = viewerPrefetch.get(imageSources(post, false)[0]);
  const thumbnail = imageSources(post, true)[0];
  if (warm?.ready || thumbnail) {
    const cover = warm?.ready ? warm.image.cloneNode() : new Image();
    cover.alt = '';
    cover.draggable = false;
    if (!warm?.ready) cover.src = thumbnail;
    preview.append(cover);
  }
  stage.append(preview);
  return true;
}

function viewerZoomGeometry(stage) {
  const layer = stage?.querySelector('.v-media');
  const media = layer?.querySelector('.v-image,video');
  const width = media?.videoWidth || media?.naturalWidth;
  const height = media?.videoHeight || media?.naturalHeight;
  if (!width || !height) return null;
  const bounds = stage.getBoundingClientRect();
  const fit = Math.min(bounds.width / width, bounds.height / height);
  return { layer, bounds, image:media instanceof HTMLImageElement, width:width * fit, height:height * fit };
}

function constrainViewerZoom(geometry, { x, y, scale }) {
  const limitX = Math.max(0, (geometry.width * scale - geometry.bounds.width) / 2);
  const limitY = Math.max(0, (geometry.height * scale - geometry.bounds.height) / 2);
  return { scale, x:Math.max(-limitX, Math.min(limitX, x)), y:Math.max(-limitY, Math.min(limitY, y)) };
}

function applyViewerZoom(geometry, zoom) {
  viewerZoom = zoom;
  const { scale, x, y } = zoom;
  const { layer } = geometry;
  const translate = 'translate3d(' + x + 'px,' + y + 'px,0)';
  if (geometry.image) {
    // Size the image before compositing so zoom can use the original pixels.
    layer.style.setProperty('--image-zoom-size', scale * 100 + '%');
    layer.style.setProperty('--image-zoom-inset', (1 - scale) * 50 + '%');
    layer.style.transform = x || y ? translate : '';
  } else {
    layer.style.transform = translate + ' scale(' + scale + ')';
  }
  const enlarged = scale > 1.001;
  if (layer.dataset.zoomed !== String(enlarged)) {
    layer.dataset.zoomed = enlarged;
    pane.querySelector('[data-view="zoom"]')?.setAttribute('aria-pressed', enlarged);
  }
}

function viewerPoint({ x, y }, { bounds }) {
  return { x:x - bounds.left - bounds.width / 2, y:y - bounds.top - bounds.height / 2 };
}

function toggleViewerZoom(point) {
  if (viewerCollapsed || viewerPaging || viewerClosing) return;
  const geometry = viewerZoomGeometry(pane.querySelector('.v-stage'));
  if (!geometry) return;
  const start = viewerZoom;
  const scale = start.scale > 1.001 ? 1 : 2.5;
  journal('view.zoom', { ...viewContext(), scale, via:point ? 'gesture' : 'button' });
  const focus = point ? viewerPoint(point, geometry) : { x:0, y:0 };
  const end = constrainViewerZoom(geometry, { scale, x:-focus.x * scale, y:-focus.y * scale });
  zoomAnimation?.stop();
  if (viewerReducedMotion.matches) applyViewerZoom(geometry, end);
  else zoomAnimation = animate(0, 1, {
    type:'spring', stiffness:420, damping:37,
    onUpdate(progress) {
      const blend = Math.max(0, Math.min(1, progress));
      applyViewerZoom(geometry, constrainViewerZoom(geometry, {
        scale:start.scale + (end.scale - start.scale) * blend,
        x:start.x + (end.x - start.x) * blend,
        y:start.y + (end.y - start.y) * blend
      }));
    },
    onComplete() { applyViewerZoom(geometry, end); }
  });
}

function viewerContacts(geometry) {
  const [first, second] = viewerPointers.values();
  if (!second) return { center:viewerPoint(first, geometry), spread:0 };
  return {
    center:viewerPoint({ x:(first.x + second.x) / 2, y:(first.y + second.y) / 2 }, geometry),
    spread:Math.max(1, Math.hypot(second.x - first.x, second.y - first.y))
  };
}

function beginViewerTransform(stage, origin) {
  const geometry = viewerZoomGeometry(stage);
  if (!geometry) return;
  zoomAnimation?.stop();
  const contacts = origin ? { center:viewerPoint(origin, geometry), spread:0 } : viewerContacts(geometry);
  zoomGesture = { geometry, start:viewerZoom, ...contacts };
}

function updateViewerTransform() {
  const { geometry, start, center:origin, spread:initialSpread } = zoomGesture;
  const { center, spread } = viewerContacts(geometry);
  const scale = initialSpread ? Math.max(1, Math.min(6, start.scale * spread / initialSpread)) : start.scale;
  const ratio = scale / start.scale;
  applyViewerZoom(geometry, constrainViewerZoom(geometry, {
    scale, x:center.x - (origin.x - start.x) * ratio, y:center.y - (origin.y - start.y) * ratio
  }));
}

pane.addEventListener('pointerdown', event => {
  const grip = event.target.closest('.v-grip');
  if (!grip || !event.isPrimary || event.button !== 0 || viewerClosing || viewerPaging || viewerGesture) return;
  skipDrawerClickUntil = 0;
  drawerDrag = { pointer:event.pointerId, x:event.clientX, y:event.clientY, lastY:event.clientY, at:performance.now() };
  grip.setPointerCapture(event.pointerId);
});

pane.addEventListener('pointermove', event => {
  const drag = drawerDrag;
  if (drag?.pointer !== event.pointerId) return;
  const dy = event.clientY - drag.y;
  if (drag.start == null) {
    const dx = event.clientX - drag.x;
    if (Math.max(Math.abs(dx), Math.abs(dy)) < 7) return;
    skipDrawerClickUntil = performance.now() + 450;
    if (Math.abs(dx) > Math.abs(dy)) {
      drawerDrag = null;
      return;
    }
    drawerTransition++;
    drawerAnimating = false;
    viewerAnimation?.stop();
    drag.start = drawerOffset.get();
  }
  const now = performance.now();
  drag.velocity = (event.clientY - drag.lastY) / Math.max(8, now - drag.at) * 1000;
  drag.at = now;
  drag.lastY = event.clientY;
  if (viewerReducedMotion.matches) return;
  const end = viewerCollapsed ? viewerDockOffset() : dialog.clientHeight;
  const position = drag.start + dy;
  drawerOffset.set(position > end ? end + (position - end) * .14 : Math.max(0, position));
});

function finishDrawerDrag(event) {
  const drag = drawerDrag;
  if (drag?.pointer !== event.pointerId) return;
  drawerDrag = null;
  if (drag.start == null) return;
  skipDrawerClickUntil = performance.now() + 450;
  const direction = viewerCollapsed ? -1 : 1;
  const travel = (event.clientY - drag.y) * direction;
  const velocity = performance.now() - drag.at < 105 ? Math.max(-1800, Math.min(1800, drag.velocity)) : 0;
  if (event.type === 'pointerup' && (travel > 66 || (travel > 18 && velocity * direction > 420))) {
    if (viewerCollapsed) expandViewer(velocity);
    else dismissViewer(velocity);
  } else void settleDock(velocity);
}
for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) pane.addEventListener(type, finishDrawerDrag);

let viewerEdgeDrag;
viewerBackEdge.addEventListener('pointerdown', event => {
  if (!event.isPrimary || event.button !== 0 || viewerClosing || viewerPaging || drawerDrag) return;
  viewerEdgeDrag = { pointer:event.pointerId, x:event.clientX, y:event.clientY, at:performance.now() };
  viewerBackEdge.setPointerCapture(event.pointerId);
});
viewerBackEdge.addEventListener('pointermove', event => {
  const drag = viewerEdgeDrag;
  if (drag?.pointer !== event.pointerId || drag.axis) return;
  const dx = event.clientX - drag.x;
  const dy = Math.abs(event.clientY - drag.y);
  if (Math.max(Math.abs(dx), dy) >= 9) drag.axis = dx > dy * 1.15 ? 'back' : 'other';
});
viewerBackEdge.addEventListener('pointerup', event => {
  const drag = viewerEdgeDrag;
  if (drag?.pointer !== event.pointerId) return;
  viewerEdgeDrag = null;
  const distance = event.clientX - drag.x;
  if (drag.axis === 'back' && (distance >= 65 || (distance >= 34 && performance.now() - drag.at < 240))) backFromViewer();
});
for (const type of ['pointercancel', 'lostpointercapture']) {
  viewerBackEdge.addEventListener(type, () => { viewerEdgeDrag = null; });
}

const resizeViewerDock = () => {
  if (!dialog.open || viewerClosing) return;
  if (viewerCollapsed && !drawerAnimating && !drawerDrag) drawerOffset.jump(viewerDockOffset());
  drawViewerDrawer(drawerOffset.get());
};
new ResizeObserver(resizeViewerDock).observe(tabs);
window.addEventListener('resize', resizeViewerDock);

pane.addEventListener('pointerdown', event => {
  if (event.isPrimary) suppressFilmToolbarClick = false;
  const filmHost = event.target.closest('.film-edge');
  const toolbar = event.target.closest('.film-player');
  const stage = event.target.closest('.v-stage') || (toolbar && pane.querySelector('.v-stage'));
  if (viewerCollapsed || drawerAnimating || drawerDrag || !stage || (!toolbar && event.target.closest('button,a,input')) || viewerClosing || viewerPaging) return;
  if (event.button !== 0 || viewerPointers.size >= 2 || (!event.isPrimary && !viewerPointers.size)) return;
  if (viewerPointers.size && (event.pointerType !== 'touch' || filmHost || toolbar ||
    viewerGesture?.filmHost || viewerGesture?.toolbar)) return;
  const capture = filmHost || toolbar || stage;
  viewerPointers.set(event.pointerId, { x:event.clientX, y:event.clientY });
  if (!toolbar) {
    capture.setPointerCapture(event.pointerId);
    viewerAnimation?.stop();
  }
  if (viewerPointers.size === 2) {
    viewerGesture = lastViewerTap = null;
    viewerOffset.jump(0);
    drawerOffset.jump(0);
    setViewerInformation(informationOpen);
    beginViewerTransform(stage);
    return;
  }
  const pan = viewerZoom.scale > 1.001;
  viewerGesture = {
    stage, capture, filmHost, toolbar, pointer:event.pointerId, x:event.clientX, y:event.clientY, at:performance.now(),
    pan, startInfo:informationOffset.get(),
    startX:viewerOffset.get(), startY:drawerOffset.get(), axis:null, distance:0, speed:0,
    lastPoint:null, lastAt:performance.now()
  };
});
function captureToolbarDrag(gesture, event) {
  if (!gesture.toolbar) return;
  suppressFilmToolbarClick = true;
  gesture.capture.setPointerCapture(event.pointerId);
  viewerAnimation?.stop();
  gesture.startX = viewerOffset.get();
  gesture.startY = drawerOffset.get();
  event.preventDefault();
}

pane.addEventListener('pointermove', event => {
  if (!viewerPointers.has(event.pointerId)) return;
  viewerPointers.set(event.pointerId, { x:event.clientX, y:event.clientY });
  const gesture = viewerGesture;
  if (gesture?.pan && !gesture.axis && Math.hypot(event.clientX - gesture.x, event.clientY - gesture.y) >= 6) {
    gesture.axis = 'pan';
    captureToolbarDrag(gesture, event);
    beginViewerTransform(gesture.stage, gesture);
  }
  if (zoomGesture && (!gesture || gesture.axis === 'pan')) {
    lastViewerTap = null;
    updateViewerTransform();
    return;
  }
  if (gesture?.pan) return;
  if (gesture?.pointer !== event.pointerId) return;
  const x = event.clientX - gesture.x;
  const y = event.clientY - gesture.y;
  if (!gesture.axis) {
    if (Math.max(Math.abs(x), Math.abs(y)) < 9) return;
    captureToolbarDrag(gesture, event);
    const vertical = gesture.startY > 1 || (Math.abs(gesture.startX) <= 1 && Math.abs(y) > Math.abs(x) * 1.12);
    if (!vertical) gesture.axis = 'x';
    else if (gesture.filmHost) gesture.axis = 'film';
    else if (gesture.startY <= 1 && (informationOpen || gesture.startInfo > 1 || y < 0)) {
      gesture.axis = 'info';
      informationAnimation?.stop();
      gesture.startInfo = informationOffset.get();
      informationLimit = informationHeight();
      gesture.infoDrag = createDrawerDrag(gesture.startInfo, informationLimit);
    } else gesture.axis = 'y';
    lastViewerTap = null;
  }
  if (gesture.axis === 'film') return;
  const start = gesture.axis === 'x' ? gesture.startX : gesture.axis === 'info' ? gesture.startInfo : gesture.startY;
  const point = start + (gesture.axis === 'x' ? x : gesture.axis === 'info' ? -y : y);
  const now = performance.now();
  gesture.speed = (point - (gesture.lastPoint ?? start)) /
    Math.max(8, now - gesture.lastAt);
  gesture.lastAt = now;
  gesture.lastPoint = point;
  gesture.distance = point;
  if (viewerReducedMotion.matches) return;
  if (gesture.axis === 'x') {
    const direction = point < 0 ? 1 : -1;
    if (gesture.previewDirection !== direction) {
      gesture.previewDirection = direction;
      gesture.hasNeighbor = showNeighbor(direction);
    }
    viewerOffset.set(gesture.hasNeighbor ? point : point * .22);
  } else if (gesture.axis === 'info') informationOffset.set(gesture.infoDrag.position(-y));
  else drawerOffset.set(Math.max(0, point));
});

function finishViewerGesture(pointer, apply, event) {
  if (!viewerPointers.delete(pointer)) return;
  const gesture = viewerGesture;
  const stage = pane.querySelector('.v-stage');
  const capture = gesture?.pointer === pointer ? gesture.capture : stage;
  if (capture?.hasPointerCapture(pointer)) capture.releasePointerCapture(pointer);
  if (zoomGesture) {
    if (viewerPointers.size) beginViewerTransform(stage);
    else zoomGesture = null;
  }
  if (gesture?.pointer !== pointer) return;
  viewerGesture = null;
  if (!gesture.axis && !gesture.filmHost && !gesture.toolbar && apply && performance.now() - gesture.at < 300) {
    event.preventDefault();
    const tap = { x:event.clientX, y:event.clientY, at:performance.now() };
    if (lastViewerTap && tap.at - lastViewerTap.at < 320 &&
        Math.hypot(tap.x - lastViewerTap.x, tap.y - lastViewerTap.y) < 36) {
      lastViewerTap = null;
      toggleViewerZoom(tap);
    } else lastViewerTap = tap;
  }
  if (gesture.pan || gesture.axis === 'film' || (gesture.toolbar && !gesture.axis)) return;
  const velocity = performance.now() - gesture.lastAt < 110 ? gesture.speed : 0;
  if (gesture.axis === 'info') {
    const travel = gesture.distance - gesture.startInfo;
    const commit = apply && (Math.abs(travel) >= Math.min(90, informationHeight() * .25) ||
      (Math.abs(travel) > 18 && velocity * Math.sign(travel) > .5));
    setViewerInformation(commit ? travel > 0 : informationOpen, apply && velocity ? currentInformationVelocity() : 0);
    return;
  }
  let dismissDistance = Math.min(130, gesture.stage.clientHeight * .2);
  if (gesture.toolbar && gesture.axis === 'y') {
    // The toolbar starts near the bottom, with less room for a downward drag.
    const room = dialog.getBoundingClientRect().bottom - gesture.y;
    dismissDistance = Math.min(dismissDistance, Math.max(32, room * .65));
  }
  if (apply && gesture.axis === 'x' &&
      (Math.abs(gesture.distance) >= Math.min(96, gesture.stage.clientWidth * .2) ||
       Math.abs(gesture.distance) > 22 && velocity * Math.sign(gesture.distance) > .55)) {
    advance(gesture.distance < 0 ? 1 : -1, velocity * 1000);
  } else if (apply && gesture.axis === 'y' &&
      (gesture.distance >= dismissDistance ||
       gesture.distance > 32 && velocity > .65)) dismissViewer(velocity * 1000);
  else {
    const value = gesture.axis === 'y' || drawerOffset.get() > 0 ? drawerOffset : viewerOffset;
    settleViewerOffset(value, 0, { velocity:velocity * 1000 });
  }
}

pane.addEventListener('pointerup', event => finishViewerGesture(event.pointerId, true, event));
pane.addEventListener('pointercancel', event => finishViewerGesture(event.pointerId, false));
pane.addEventListener('lostpointercapture', event => {
  const gesture = viewerGesture;
  if (gesture?.pointer === event.pointerId && event.target !== gesture.capture) return;
  finishViewerGesture(event.pointerId, false);
});
pane.addEventListener('pointerleave', event => {
  if (viewerGesture?.toolbar && !viewerGesture.axis) finishViewerGesture(event.pointerId, false);
});
pane.addEventListener('click', event => {
  if (!suppressFilmToolbarClick || !event.detail || !event.target.closest('.film-player')) return;
  suppressFilmToolbarClick = false;
  event.preventDefault();
  event.stopPropagation();
}, true);
function refreshViewerZoom(stage) {
  if (viewerZoom.scale <= 1.001 || viewerPaging || viewerClosing) return;
  const geometry = viewerZoomGeometry(stage);
  if (!geometry) return;
  zoomAnimation?.stop();
  applyViewerZoom(geometry, constrainViewerZoom(geometry, viewerZoom));
  if (zoomGesture && viewerPointers.size) beginViewerTransform(stage);
}
window.addEventListener('resize', () => {
  if (informationOpen && viewerGesture?.axis !== 'info') setViewerInformation(true);
  refreshViewerZoom(pane.querySelector('.v-stage'));
  maintainDiscovery();
});
pane.addEventListener('contextmenu', event => {
  if (event.target.closest('.v-media')) event.preventDefault();
});
pane.addEventListener('dragstart', event => {
  if (event.target.closest('.v-stage')) event.preventDefault();
});
document.addEventListener('visibilitychange', () => {
  journal('app.visibility', { ...viewContext(), hidden:document.hidden });
  if (document.hidden) { saveSession(); pauseExposure(); }
  else resumeExposure();
  if (viewing?.cacheVisibility) viewing.cacheVisibility();
  else navigator.serviceWorker?.controller?.postMessage({ command:'video-playback-priority', busy:document.hidden });
  if (document.hidden) { settleView(); retainViewerPrefetch(); }
  else {
    if (viewerActive() && viewing.loaded && !viewing.started) viewing.started = performance.now();
    viewing?.sampleEngagement?.();
    viewing?.resumeOnReconnect?.();
    preloadViewerNeighbors();
    loadAheadInViewer();
    if (tab === 'settings' || tab === 'history') refreshOffline();
    if (tab === 'settings') refreshStorageUsage();
    pumpThumbnails();
    retryVisibleThumbnails();
    if (tab === 'discover' && expandedScene) activatePagination('discover');
    else maintainDiscovery();
    checkSavedActivity();
  }
});
window.addEventListener('pagehide', event => {
  saveSession();
  flushTileVisibility();
  settleView();
  if (!event.persisted) cancelViewerMedia?.();
});
function recoverList(force = false) {
  const list = tab === 'discover' ? activeSceneSearch()?.list ?? lists.discover : lists[tab];
  if (navigator.onLine === false || document.hidden || !list || list.loading) return;
  const page = list.stale.values().next().value || (list.error ? list.failedPage : 0);
  if (page && (force || (list.retryCount ?? 0) <= 4 && Date.now() >= list.retryAt)) load(tab, page);
}
window.addEventListener('offline', () => {
  viewing?.cacheVisibility?.();
  retainViewerPrefetch();
});
window.addEventListener('online', () => {
  if (tab === 'discover') {
    ensureTaxonomy().then(() => refreshResults('discover'));
    maintainDiscovery();
  }
  viewing?.cacheVisibility?.();
  viewing?.resumeOnReconnect?.();
  recoverList(true);
  preloadViewerNeighbors();
  loadAheadInViewer();
  for (const tile of thumbRetries) {
    tile._retryCount = 0;
    tile._retryAt = Date.now();
  }
  retryVisibleThumbnails();
  warmViewerSeries();
  checkSavedActivity();
});
setInterval(() => {
  if (!document.hidden) viewing?.sampleEngagement?.();
  retryVisibleThumbnails();
  recoverList();
  maintainDiscovery(false, false);
}, 1500);
setInterval(() => {
  if (viewing?.playbackPosition && !document.hidden) scheduleSessionSave();
  if (viewing?.started && !document.hidden && performance.now() - viewing.started > 15000) {
    settleView();
    viewing.started = performance.now();
    viewing.sampleEngagement?.();
  }
}, 5000);
async function restoreOnOpen() {
  await Promise.all([restoreDiscoveryCache(), ready]);
  if (restoredSession && !showUpdateOnOpen) {
    restoreLists();
  }
  if (tab === 'discover' && !showUpdateOnOpen) {
    restoreSceneIntent(sourceHandoff ? sourceHandoff.scene : restoredSession?.scene, Boolean(sourceHandoff));
  }
  if (sourceHandoff) delete positions[scrollKey()];
  for (const name of tabOrder) {
    if (name === tab) continue;
    mountScreen(name, screens[name]);
    refreshResults(name);
  }
  render();
  browseToolbar ??= screens.browse.querySelector('.browse-toolbar');
  connectBrowseSearch();
  setupTabPager();
  window.addEventListener('storage', event => {
    if (event.storageArea !== localStorage) return;
    const changed = Object.values(accountPages).filter(id => event.key === null || event.key === accountStorageKey(id));
    if (!changed.length) return;
    for (const id of changed) applySourceAccount(id, readSourceAccount(id, localStorage));
    if (!settingsPage || changed.includes(accountPages[settingsPage])) renderSettings(screens.settings);
  });
  if (!showUpdateOnOpen && !sourceHandoff) {
    if (restoredSession?.accountScope === sourceRequestAccount()?.scope) restoreViewer(restoredSession?.viewer);
    if (['browse', 'history'].includes(tab) && !dialog.open && restoredSession?.filterDraft) {
      openSearchFilters(restoreFilters(restoredSession.filterDraft), tab === 'history' ? 'history' : undefined);
    }
  }
  sessionStarted = true;
  scheduleSessionSave();
  if (tab === 'discover' && expandedScene && sceneSearch) {
    submitSceneSearch(sceneSearch.query, sceneSearch.filters, true);
  } else if (tab === 'discover') maintainDiscovery(Boolean(sourceHandoff?.tab === 'discover' && !sourceHandoff.scene));
  else if (lists[tab] && !lists[tab].page) load(tab);
  else if (lists[tab]) recoverList();
  if (sourceId === 'e621') setTimeout(ensureTaxonomy, 1000);
  setTimeout(checkSavedActivity, 1600);
}
window.addEventListener('tag-snapshot-progress',()=>{ if (settingsPage==='update') updatePanel(); });
if(sourceId==='e621') {
  setTimeout(()=>syncTags(),1200);
  window.addEventListener('online',()=>syncTags());
  let lastOpen=new Date().toDateString();
  document.addEventListener('visibilitychange',()=>{
    const current=new Date().toDateString();
    if(!document.hidden && current!==lastOpen) {lastOpen=current;void syncTags();}
  });
}
restoreOnOpen();
if (tab === 'settings') refreshStorageUsage();
if (navigator.serviceWorker?.controller) refreshOffline();
navigator.serviceWorker?.addEventListener('controllerchange', refreshOffline);
startUpdates(state => {
  const hadReady = !!update.ready;
  const wasUpdating = ['checking','download'].includes(update.status);
  update = { ...state };
  if (hadReady !== !!update.ready) renderTabs();
  if (tab === 'settings' && wasUpdating && ['current','ready','error'].includes(update.status)) refreshStorageUsage();
  updatePanel();
});

recommendationDialog.addEventListener('close', () => {
  recommendationLab?.dispose();
  recommendationLab = null;
  resumeExposure();
  if (tab === 'discover' && !viewerActive()) refreshResults('discover');
});
