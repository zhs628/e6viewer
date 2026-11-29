import { SourceAccountError, sourceId } from './model.js';

export const searchOrders = {
  '': '默认顺序', id_desc: '最新发布', id: '最早发布', score: '评分从高到低', score_asc: '评分从低到高',
  favcount: '收藏最多', comment_count: '评论最多', hot: '热门',
  updated: '最近更新', duration: '视频时长最长'
};
export const searchDates = {
  '': '不限时间', day: '过去 24 小时', week: '过去 7 天',
  month: '过去 30 天', year: '过去 1 年', custom: '自定义月份'
};
export const emptyFilters = { order: '', period: '', from: '', to: '', minimum: '', maximum: '' };

export const tagCategories = [
  ['通用', 'general'], [sourceId === 'floofgens' ? 'AI 创作者' : '画师', 'artist'], ['贡献者', 'contributor'],
  ['作品', 'copyright'], ['角色', 'character'], ['物种', 'species'],
  ['无效', 'invalid'], ['元标签', 'meta'], ['背景设定', 'lore']
];

const monthPattern = /^\d{4}-(0[1-9]|1[0-2])$/;
export const isMonth = value => monthPattern.test(value);
const monthIndex = value => Number(value.slice(0, 4)) * 12 + Number(value.slice(5)) - 1;
const monthText = index => Math.floor(index / 12) + '-' + String(index % 12 + 1).padStart(2, '0');
const dateEnd = month => {
  const next = monthIndex(month) + 1;
  const days = new Date(Date.UTC(Math.floor(next / 12), next % 12, 0)).getUTCDate();
  return month + '-' + days;
};
export const earliestMonth = '2007-01';
export function latestMonth() {
  const now = new Date();
  return monthText(now.getFullYear() * 12 + now.getMonth());
}

const hasRange = (from, to) => from !== '' || to !== '';
const range = (from, to) => from && to ? (from === to ? from : from + '..' + to) :
  from ? '>=' + from : '<=' + to;

export function controlledFields(filters) {
  const fields = [];
  if (filters.order) fields.push('order');
  if (filters.period) fields.push('date', 'age');
  if (hasRange(filters.minimum, filters.maximum)) fields.push('score');
  return fields;
}

// Quoted metatag values can contain spaces and other metatag names.
const queryTokens = text => text.match(/(?:[^\s"]+|"[^"]*")+/g) || [];
const metatagName = token => token.match(/^[~-]?([a-z_]+):/i)?.[1].toLowerCase();

export function mapSearchTags(query, canonical) {
  return queryTokens(query).map(token => {
    const match = /^([-~]?)([^\s:*"()]+(?:\([^\s:*"]+\))?)$/u.exec(token);
    return match ? match[1] + canonical(match[2]) : token;
  }).join(' ');
}

export function withoutMetatags(query, fields) {
  return queryTokens(query).filter(token => !fields.includes(metatagName(token))).join(' ');
}

export function savedSearchActivity(query, after) {
  const tokens = queryTokens(query);
  const idTerms = tokens.filter(token => metatagName(token) === 'id');
  if (after == null) return withoutMetatags(query, ['order', 'limit']) + ' order:id_desc';
  let choices;
  let lower = after + 1;
  let upper = Infinity;
  for (const term of idTerms) {
    if (/^id:\d+(,\d+)+$/i.test(term)) {
      const ids = term.slice(3).split(',').map(Number);
      choices = choices ? choices.filter(id => ids.includes(id)) : ids;
      continue;
    }
    const match = /^id:(?:(>=|<=|>|<)?(\d+)|(\d*)\.\.(\d*))$/i.exec(term);
    if (!match) return undefined;
    const [, op, single, first, last] = match;
    if (first !== undefined) {
      if (first) lower = Math.max(lower, Number(first));
      if (last) upper = Math.min(upper, Number(last));
    } else {
      if (op !== '<' && op !== '<=') lower = Math.max(lower, Number(single) + Number(op === '>'));
      if (op !== '>' && op !== '>=') upper = Math.min(upper, Number(single) - Number(op === '<'));
    }
  }
  if (upper < lower) return null;
  if (choices) choices = [...new Set(choices.filter(id => id >= lower && id <= upper))];
  if (choices?.length === 0) return null;
  const range = choices ? choices.join(',') : upper === Infinity ? '>=' + lower : lower === upper ? lower : lower + '..' + upper;
  return withoutMetatags(query, ['order', 'limit', 'id']) + ' id:' + range + ' order:id_desc';
}

export function withTypedFilters(query, filters) {
  const fields = queryTokens(query).map(metatagName);
  return {
    ...filters,
    ...(fields.includes('order') ? { order: '' } : {}),
    ...(fields.includes('date') || fields.includes('age') ? { period: '', from: '', to: '' } : {}),
    ...(fields.includes('score') ? { minimum: '', maximum: '' } : {})
  };
}

export function buildSearch(query, filters) {
  const terms = [query];
  if (filters.order) terms.push('order:' + filters.order);
  if (filters.period === 'custom') terms.push('date:' + range(filters.from && filters.from + '-01', filters.to && dateEnd(filters.to)));
  else if (filters.period) terms.push('date:' + filters.period);
  if (hasRange(filters.minimum, filters.maximum)) terms.push('score:' + range(filters.minimum, filters.maximum));
  return terms.filter(Boolean).join(' ');
}

export function filterSummaries(filters) {
  const { order, period, from, to, minimum, maximum } = filters;
  const summaries = [];
  if (order) summaries.push([searchOrders[order], 'order']);
  if (period) summaries.push([period !== 'custom' ? searchDates[period] :
    from && to ? (from === to ? from : from + ' 至 ' + to) : from ? from + ' 起' : '截至 ' + to, 'date']);
  if (hasRange(minimum, maximum)) summaries.push(['评分 ' + (minimum && maximum ?
    (minimum === maximum ? minimum : minimum + ' 至 ' + maximum) : minimum ? '≥ ' + minimum : '≤ ' + maximum), 'score']);
  return summaries;
}

export function activeTag(input) {
  const { value, selectionStart, selectionEnd } = input;
  if (selectionStart !== selectionEnd) return null;
  const left = value.slice(0, selectionStart).match(/\S*$/)[0];
  const right = value.slice(selectionStart).match(/^\S*/)[0];
  const prefix = left.match(/^[-~]/)?.[0] || '';
  const term = left.slice(prefix.length).toLowerCase();
  const start = selectionStart - left.length;
  const end = selectionStart + right.length;
  // Leave metatags, wildcards, and quoted search terms to manual input.
  if (!term || term.length > 128 || /[:*"()]/.test(left + right) ||
      (value.slice(0, start).match(/"/g)?.length || 0) % 2) return null;
  return { start, end, prefix, term };
}

export function rangeControl(label, lowerLabel, upperLabel) {
  return '<div class="search-range-slider" role="group" aria-label="' + label + '">' +
    '<div class="search-range-track">' +
    '<span class="search-range-rail" aria-hidden="true"><span class="search-range-fill"></span>' +
    '<span class="search-range-thumb lower"></span><span class="search-range-thumb upper"></span></span>' +
    '<input type="range" data-range-edge="lower" aria-label="' + lowerLabel + '">' +
    '<input type="range" data-range-edge="upper" aria-label="' + upperLabel + '"></div>' +
    '<div class="search-range-scale" aria-hidden="true"><span></span><span></span></div></div>';
}

export function setupSearchRange(group, exact, kind) {
  const track = group.querySelector('.search-range-track');
  const rail = group.querySelector('.search-range-rail');
  const thumbs = [...track.querySelectorAll('input')];
  const scale = group.querySelector('.search-range-scale').children;
  const month = kind === 'month';
  const format = month ? monthText : String;
  const parse = value => {
    if (!value) return null;
    if (month) return isMonth(value) ? monthIndex(value) : null;
    const number = Number(value);
    return Number.isInteger(number) && number >= -2147483648 && number <= 2147483647 ? number : null;
  };
  let min, max, values, active, pointer, grabOffset;
  let scoreStart = -100;
  let scoreEnd = 1000;

  function refresh() {
    const [lower, upper] = exact.map(field => parse(field.value));
    scoreStart = Math.min(scoreStart, lower ?? 0, upper ?? 0);
    scoreEnd = Math.max(scoreEnd, lower ?? 0, upper ?? 0);
    const start = month ? monthIndex(earliestMonth) : scoreStart;
    const end = month ? monthIndex(latestMonth()) : scoreEnd;
    min = start - 1;
    max = end + 1;
    const clamp = value => Math.min(max, Math.max(min, value));
    values = [clamp(lower ?? min), clamp(upper ?? max)];
    const percent = value => (value - min) / (max - min) * 100 + '%';
    rail.style.setProperty('--range-lower', percent(values[0]));
    rail.style.setProperty('--range-upper', percent(values[1]));
    scale[0].textContent = format(start);
    scale[1].textContent = format(end);
    thumbs.forEach((input, i) => {
      input.min = min;
      input.max = max;
      input.value = values[i];
      input.setAttribute('aria-valuetext', exact[i].value && parse(exact[i].value) !== null
        ? exact[i].value : '不限');
    });
  }

  function move(index, next) {
    const other = values[1 - index];
    const value = index === 0 ? Math.min(next, other, max - 1) : Math.max(next, other, min + 1);
    exact[index].value = value === (index === 0 ? min : max) ? '' : format(value);
    exact[index].dispatchEvent(new Event('input', { bubbles: true }));
  }

  function pointerValue(clientX, bounds) {
    const relative = Math.min(1, Math.max(0, (clientX - bounds.left) / bounds.width));
    return Math.round(min + relative * (max - min));
  }

  track.addEventListener('pointerdown', event => {
    if (pointer != null || event.button !== 0) return;
    event.preventDefault();
    const bounds = rail.getBoundingClientRect();
    const offsets = values.map(value => event.clientX - bounds.left - ((value - min) / (max - min)) * bounds.width);
    const [lower, upper] = offsets.map(Math.abs);
    active = lower === upper ? (offsets[1] < 0 ? 0 : 1) : lower < upper ? 0 : 1;
    const onThumb = Math.abs(offsets[active]) <= 14;
    grabOffset = onThumb ? offsets[active] : 0;
    pointer = event.pointerId;
    track.setPointerCapture(pointer);
    thumbs[active].focus({ preventScroll: true });
    if (!onThumb) move(active, pointerValue(event.clientX, bounds));
  });
  track.addEventListener('pointermove', event => {
    if (event.pointerId === pointer) {
      move(active, pointerValue(event.clientX - grabOffset, rail.getBoundingClientRect()));
    }
  });
  track.addEventListener('lostpointercapture', () => { pointer = undefined; });
  thumbs.forEach((input, index) => input.addEventListener('input', event => {
    event.stopPropagation();
    move(index, Number(input.value));
  }));
  exact.forEach(field => field.addEventListener('input', refresh));
  refresh();
  return () => { scoreStart = -100; scoreEnd = 1000; refresh(); };
}

export function setupTagSuggestions(form, {
  fetchTags, escape, icon, onComplete, findTag = activeTag, formatTag,
  failureMessage = '暂时无法联想标签，可直接搜索'
}) {
  const input = form.elements.tags;
  const popup = form.querySelector('.tag-suggestions');
  const results = popup.querySelector('[role="listbox"]');
  const status = popup.querySelector('[role="status"]');
  const formatCount = new Intl.NumberFormat('zh-CN');
  let controller;
  let timer;
  let entries = [];
  let selected = -1;
  let pendingToken;
  let composing = false;

  function close() {
    clearTimeout(timer);
    controller?.abort();
    pendingToken = null;
    entries = [];
    selected = -1;
    popup.hidden = true;
    results.replaceChildren();
    status.textContent = '';
    input.setAttribute('aria-expanded', 'false');
    input.removeAttribute('aria-activedescendant');
  }

  function showSuggestions(next) {
    entries = next;
    results.innerHTML = entries.map(({ name, category, count, localCount, via, narrower }, index) => {
      const [label, tone] = via ? ['别名匹配', 'general'] : narrower ? ['更具体', 'general'] : tagCategories[category] || ['未知类别', 'general'];
      const formattedCount = count == null ? localCount == null ? '' : '本机 ' + formatCount.format(localCount) :
        formatCount.format(count) + (localCount == null ? '' : ' · 本机 ' + formatCount.format(localCount));
      return '<div class="tag-suggestion" id="' + results.id + '-suggestion-' + index + '" role="option" aria-selected="false" data-index="' + index +
        '" aria-label="' + escape(name) + '，' + label + (formattedCount ? '，' + formattedCount + ' 个帖子' : '') + '">' +
        '<span class="suggestion-name">' + escape(name) + (via ? '<small>匹配 ' + escape(via) + '</small>' : '') + '</span>' +
        '<span class="suggestion-category" data-tone="' + tone + '">' + label + '</span>' +
        '<span class="suggestion-count">' + formattedCount + '</span>' +
        icon('complete') + '</div>';
    }).join('');
    status.textContent = entries.length ? '' : '没有匹配的标签';
    input.setAttribute('aria-expanded', String(!!entries.length));
  }

  function update() {
    const token = !composing && document.activeElement === input && findTag(input);
    if (token && pendingToken?.start === token.start && pendingToken.term === token.term) return;
    close();
    if (!token) return;
    pendingToken = token;
    const request = new AbortController();
    controller = request;
    timer = setTimeout(async () => {
      popup.hidden = false;
      status.textContent = '正在查找标签…';
      try {
        const next = await fetchTags(token.term, request.signal);
        if (!request.signal.aborted) showSuggestions(next);
      } catch (error) {
        if (request.signal.aborted) return;
        pendingToken = null;
        status.textContent = error instanceof SourceAccountError ? error.message
          : navigator.onLine === false ? '暂时没有可用的本机标签' : failureMessage;
      }
    }, 230);
  }

  function complete(index) {
    const token = findTag(input);
    const entry = entries[index];
    if (!entry || !token || token.start !== pendingToken?.start || token.term !== pendingToken.term) return;
    if (formatTag) {
      input.setRangeText(formatTag(entry.name, token), token.start, token.end, 'end');
    } else {
      const hasSpace = /\s/.test(input.value.charAt(token.end));
      const replacement = token.prefix + entry.name + (hasSpace ? '' : ' ');
      input.setRangeText(replacement, token.start, token.end, 'end');
      if (hasSpace) input.setSelectionRange(input.selectionEnd + 1, input.selectionEnd + 1);
    }
    onComplete(input.value);
    close();
    if (document.activeElement !== input) input.focus({ preventScroll: true });
  }

  input.addEventListener('input', update);
  input.addEventListener('focus', update);
  input.addEventListener('click', update);
  input.addEventListener('keyup', event => {
    if (['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) update();
  });
  input.addEventListener('compositionstart', () => { composing = true; close(); });
  input.addEventListener('compositionend', () => { composing = false; update(); });
  input.addEventListener('blur', close);
  results.addEventListener('mousedown', event => event.preventDefault());
  results.addEventListener('click', event => {
    const option = event.target.closest('[data-index]');
    if (option) complete(Number(option.dataset.index));
  });
  input.addEventListener('keydown', event => {
    if (event.isComposing || composing) return;
    if (event.key === 'Escape' && pendingToken) { event.preventDefault(); close(); return; }
    if (!entries.length) return;
    if (event.key === 'Enter' && selected >= 0) {
      event.preventDefault();
      complete(selected);
      return;
    }
    if (!['ArrowDown', 'ArrowUp'].includes(event.key)) return;
    event.preventDefault();
    results.children[selected]?.setAttribute('aria-selected', 'false');
    selected = event.key === 'ArrowDown' ? (selected + 1) % entries.length :
      (selected <= 0 ? entries.length - 1 : selected - 1);
    const option = results.children[selected];
    option.setAttribute('aria-selected', 'true');
    input.setAttribute('aria-activedescendant', option.id);
    const row = option.getBoundingClientRect();
    const bounds = popup.getBoundingClientRect();
    if (row.top < bounds.top) popup.scrollTop += row.top - bounds.top;
    else if (row.bottom > bounds.bottom) popup.scrollTop += row.bottom - bounds.bottom;
  });
  const viewport = window.visualViewport;
  function resize() {
    if (!viewport || popup.hidden) return;
    const below = viewport.height + viewport.offsetTop - popup.getBoundingClientRect().top;
    popup.style.setProperty('--suggestion-height', Math.max(48, below - 8) + 'px');
  }
  viewport?.addEventListener('resize', resize);
  viewport?.addEventListener('scroll', resize);
  const open = new MutationObserver(() => { if (!popup.hidden) resize(); });
  open.observe(popup, { attributes: true, attributeFilter: ['hidden'] });
  return () => {
    close();
    open.disconnect();
    viewport?.removeEventListener('resize', resize);
    viewport?.removeEventListener('scroll', resize);
  };
}
