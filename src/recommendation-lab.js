import { sceneRanking as params, themeGroupLabels } from './discovery-scenes.js';
import { imagePreference, videoPreference } from './media-engagement.js';

export function mountRecommendationLab(dialog, { escape, icon, snapshot, openPost, scene }) {
  const integer = value => Number.isFinite(value) ? value.toLocaleString('zh-CN') : '—';
  const decimal = value => Number.isFinite(value) ? String(Number(value.toPrecision(9))) : '—';
  const points = value => Number.isFinite(value) ? (value * 100).toFixed(2) : '—';
  const tag = name => escape(name ?? '—');
  const number = (label, value) => '<div><dt>' + label + '</dt><dd>' + value + '</dd></div>';
  let selected = scene;

  dialog.innerHTML = '<div class="search-filter-sheet recommendation-sheet">' +
    '<header class="search-filter-header"><h2 id="recommendation-title">推荐调试</h2>' +
    '<button type="button" class="icon-button" data-debug-close aria-label="关闭">' + icon('close') +
    '</button></header><div class="search-filter-body"><div class="recommendation-debug"></div></div></div>';
  const body = dialog.querySelector('.recommendation-debug');

  const percent = value => Number.isFinite(value) ? (value * 100).toFixed(1) + '%' : '—';
  const gap = value => Number.isFinite(value) ? (value > 0 ? '+' : '') + (value * 100).toFixed(1) + ' 个百分点' : '—';
  const formula = expression => '<code class="debug-query">' + escape(expression) + '</code>';
  const note = message => '<p class="sub">' + escape(message) + '</p>';
  const date = value => value ? new Date(value).toLocaleString('zh-CN') : '无浏览时间';
  const outcome = row => !row?.qualified ? '先验回退' : row.difference > 0 ? '曝光对照' : '正反馈均分差 ≤ 0，淘汰';

  function renderCandidates(decision) {
    if (!decision.candidates?.length) return '';
    return '<details><summary>候选标签（前 ' + integer(decision.candidates.length) + ' 个，共 ' + integer(decision.total) +
      ' 个，按原始分排序）</summary><div class="debug-table"><table><thead><tr><th scope="col">标签</th><th scope="col">类别</th><th scope="col">支持画师</th>' +
      '<th scope="col">e621 帖子</th><th scope="col">先验分</th><th scope="col">收缩后正反馈均分差</th><th scope="col">处理结果</th>' +
      '</tr></thead><tbody>' + decision.candidates.map(row => '<tr><th scope="row"><code>' + tag(row.tag) +
      '</code></th><td>' + tag(themeGroupLabels[row.group]) + '</td><td>' + integer(row.creators) + '</td><td>' + integer(row.count) + '</td>' +
      '<td>' + decimal(row.prior) + '</td><td>' + decimal(row.comparison?.difference) +
      '</td><td>' + outcome(row.comparison) + '</td></tr>').join('') + '</tbody></table></div></details>';
  }

  function specificityFormula(decision) {
    return formula(decision.count > 0
      ? '特异性 = 1 ÷ (1 + √(帖子数 ÷ ' + params.specificityScale + ')) = 1 ÷ (1 + √(' +
        decision.count + ' ÷ ' + params.specificityScale + ')) = ' + decimal(decision.specificity)
      : '特异性 = ' + params.defaultSpecificity + '（无可用的正帖子数）');
  }

  function renderEvidence(decision) {
    const row = decision.comparison;
    return '<dl class="debug-values">' + number('入选依据', outcome(row)) +
      number('支持作品', integer(decision.support)) + number('支持画师', integer(decision.creators)) +
      number('收藏作品', integer(decision.favorites)) + number('有效停留的图片', integer(decision.images)) +
      number('有效播放的视频', integer(decision.videos)) + number('跨画师支持总分', decimal(decision.creatorSupport)) +
      number('标签特异性', decimal(decision.specificity)) + number('先验分', decimal(decision.prior)) +
      number('可用浏览样本', decision.hasEvidence ? integer(decision.exposureCount) : '日志读取失败') +
      (row ? number('可比较情境', integer(row.groups) + ' 组 · ' + integer(row.artists) + ' 位画师') +
        number('带标签', row.withPositive + '/' + row.with + ' 次有正反馈 · 均分 ' + percent(row.withRate)) +
        number('无标签', row.withoutPositive + '/' + row.without + ' 次有正反馈 · 均分 ' + percent(row.withoutRate)) +
        number('收缩后的正反馈均分差', gap(row.difference)) : '') + '</dl>';
  }

  function renderComparison(row) {
    return '<details><summary>曝光对照算式与门槛</summary>' +
      note('按浏览情境和画师分组，组内有、无标签各至少 ' + params.minGroupSide + ' 次曝光。表中的均分按组加权。') +
      formula('组权重 w = 带标签曝光数 × 无标签曝光数 ÷ 组内曝光数') +
      formula('组内均分 = 该组同侧正反馈分数之和 ÷ 该组同侧曝光数') +
      formula('收缩后均分差 = Σ[w × (组内带标签均分 − 组内无标签均分)] ÷ (Σw + ' +
        params.shrinkage + ')' + (row ? ' = (' + decimal(row.withWeighted) + ' − ' + decimal(row.withoutWeighted) +
        ') ÷ (' + decimal(row.weight) + ' + ' + params.shrinkage + ') = ' + decimal(row.difference) : '')) +
      '<dl class="debug-values">' + number('总权重 ≥ ' + params.minWeight, decimal(row?.weight ?? 0)) +
      number('两侧正反馈合计 ≥ ' + params.minPositive, integer(row ? row.withPositive + row.withoutPositive : 0)) +
      number('对照画师数 ≥ ' + params.minArtists, integer(row?.artists ?? 0)) + '</dl>' +
      note(!row ? '没有满足组内样本门槛的对照情境，采用先验分。' :
        row.qualified ? '三项门槛均通过，正反馈均分差大于 0 才入选。' : '至少一项门槛未通过，采用先验分。') +
      '</details>';
  }

  function renderNeighbor(decision) {
    const other = decision.neighbor;
    if (!other) return '';
    const first = decision.position === 1;
    const ahead = first ? decision : other;
    const behind = first ? other : decision;
    const leader = first ? '当前栏目' : '前一位';
    const artist = decision.ranking === 'artist';
    let reason;
    let values;
    if (decision.ranking === 'theme') {
      const observed = ahead.comparison?.qualified;
      const otherObserved = behind.comparison?.qualified;
      reason = observed && !otherObserved ? leader + '通过了曝光门槛' :
        observed && otherObserved && ahead.comparison.difference !== behind.comparison.difference
          ? leader + '的正反馈均分差更高' : ahead.prior !== behind.prior ? leader + '的先验分更高' : '同分，按标签名排序';
      values = '先验分 ' + decimal(other.prior) + ' · ' + outcome(other.comparison) +
        (other.comparison?.qualified ? ' ' + decimal(other.comparison.difference) : '');
    } else {
      reason = artist && ahead.pinned ? leader + '是当前画师，优先展示' :
        ahead.priority !== behind.priority ? leader + '的优先分更高' :
        artist && ahead.latest !== behind.latest ? '同分，' + leader + '的浏览时间更近' : '同分，按标签名排序';
      values = '优先分 ' + decimal(other.priority) + (artist ? ' · ' + date(other.latest) : '');
    }
    if (ahead.categoryPosition !== undefined && ahead.categoryPosition < behind.categoryPosition) {
      reason = leader + '的类内名次更高，因此在更早一轮展示';
    }
    return '<dl class="debug-values">' + number(first ? '后一位' : '前一位', '<code>' + tag(other.tag) + '</code> · ' +
      (other.group ? tag(themeGroupLabels[other.group]) + '第 ' + integer(other.categoryPosition) + ' · ' : '') + escape(values)) +
      '</dl>' + note(reason + '。');
  }

  function renderRanking(decision) {
    const { ranking, sample, priority } = decision;
    if (ranking === 'artist') {
      const weight = params.artistFavoriteWeight;
      return '<dl class="debug-values">' + number('当前画师优先', decision.pinned ? '是' : '否') +
        number('收藏作品', integer(decision.favorites)) + number('打开作品', integer(decision.opened)) +
        number('最近浏览', date(decision.latest)) + '</dl>' +
        formula('画师优先分 = ' + weight + ' × ln(1 + 收藏作品数) + ln(1 + 打开作品数) = ' +
          weight + ' × ln(1 + ' + decision.favorites + ') + ln(1 + ' + decision.opened + ') = ' + decimal(priority)) +
        note('依次比较是否为当前画师、优先分、最近浏览时间、标签名。收藏和打开按不同作品计数。') +
        renderNeighbor(decision);
    }
    if (ranking === 'theme') {
      return renderEvidence(decision) + specificityFormula(decision) +
        formula('先验分 = ln(1 + 跨画师支持总分) × 特异性 = ln(1 + ' + decimal(decision.creatorSupport) +
          ') × ' + decimal(decision.specificity) + ' = ' + decimal(decision.prior)) +
        note('至少有 ' + params.minThemeSupport + ' 件作品提供正反馈才进入候选。每位画师取其作品中最高的一次反馈分，再跨画师求和。曝光对照达标且均分差为正的标签优先按差值排序，其余按先验分排序，同分按标签名。展示时，每轮各取一个类别的最高剩余候选，轮内沿用原始排序。') +
        '<details><summary>作品正反馈算式</summary>' +
        note('单件作品取收藏、有效图片停留和有效视频播放中的最高分。横滑经过、打开、搜索都记 0 分。') +
        formula('收藏 = 1 分；视频实际播放超过 ' + videoPreference.minimum + ' 秒 = ' + videoPreference.weight + ' 分') +
        formula('图片有效停留 t > ' + imagePreference.minimum + ' 秒时得分 = ' + imagePreference.initial +
          ' + (' + imagePreference.limit + ' − ' + imagePreference.initial + ') × ln(min(t, ' + imagePreference.maximum +
          ') ÷ ' + imagePreference.minimum + ') ÷ ln(' + imagePreference.maximum + ' ÷ ' + imagePreference.minimum + ')') +
        '</details>' +
        renderNeighbor(decision) + renderComparison(decision.comparison) + renderCandidates(decision);
    }
    if (ranking === 'exploreArtist' || ranking === 'exploreTheme') {
      const theme = ranking === 'exploreTheme';
      return '<dl class="debug-values">' + number('本批支持作品', integer(sample)) +
        (theme ? number('标签权重', decimal(decision.weight)) : '') + '</dl>' +
        (theme ? specificityFormula(decision) : '') +
        formula('探索优先分 = ln(1 + 本批支持作品数)' + (theme ? ' × 特异性 × 标签权重' : '') +
          ' = ln(1 + ' + sample + ')' + (theme ? ' × ' + decimal(decision.specificity) + ' × ' + decimal(decision.weight) : '') +
          ' = ' + decimal(priority)) +
        note('探索栏目追加展示，每批按优先分降序，分数并列时按标签名。' +
          (theme ? '标签至少需 ' + params.minExploreThemePosts + ' 件本批作品支持。每轮各取一个类别的最高剩余候选。' : '')) +
        renderNeighbor(decision);
    }
    return (decision.opened !== undefined ? '<dl class="debug-values">' +
      number('打开作品', integer(decision.opened)) + number('收藏作品', integer(decision.favorites)) +
      number('画师优先分', decimal(priority)) + '</dl>' : '') +
      (decision.rule ? note(decision.rule) : '') +
      (decision.prior !== undefined ? renderEvidence(decision) + renderCandidates(decision) : '') +
      (decision.prior !== undefined || priority !== undefined ? note('这是缓存中的栏目，刷新推荐后可查看完整排名算式。') : '');
  }

  function renderBatch(batch) {
    const filters = batch.filters;
    return '<details><summary>第 ' + batch.round + ' 批 · ' +
      (batch.error ? '查询失败' : integer(batch.kept) + ' / ' + integer(batch.received) + ' 张入选') +
      '</summary><p class="sub">查询第 ' + batch.page + ' 页' + (batch.origin ? ' · ' + escape(batch.origin) : '') +
      '</p><code class="debug-query">' + tag(batch.query) + '</code>' +
      (batch.error ? '<p class="sub">' + escape(batch.error) + '</p>' : filters ?
        '<dl class="debug-values">' + number('已入选', integer(filters.duplicate)) +
        number('排除设置', integer(filters.excluded)) + number('无可显示媒体', integer(filters.unavailable)) +
        number('看过、已反馈、重复图或分级不符', integer(filters.unseen)) + '</dl>' : '') + '</details>';
  }

  function renderPost(post, position) {
    const trace = post.recommendation.trace;
    const scored = Number.isFinite(trace?.total);
    const terms = scored ? '<dl class="debug-values">' + number('正反馈作品相似度', points(trace.positive)) +
      number('少推荐扣分', points(trace.penalty)) + number('社区评分', points(trace.quality)) +
      trace.explicit.map(item => number('标签反馈 · ' + tag(item.tag), points(item.value))).join('') +
      (trace.exposure ? number('曝光调整', points(trace.exposure)) : '') + number('总分', points(trace.total)) + '</dl>' : '';
    const support = scored && trace.support.length ? '<ul class="debug-support">' + trace.support.map(seed =>
      '<li>#' + seed.id + (seed.evidence ? ' · ' + escape(seed.evidence) + (seed.seconds ? ' ' + seed.seconds.toFixed(1) + ' 秒' : '') +
        ' · 反馈权重 ' + decimal(seed.strength) : '') + ' · 加权相似度 ' + points(seed.value) + ' · ' +
      seed.matches.map(match => tag(match.name) + (match.exact ? '' : '（上位）')).join('、') + '</li>').join('') + '</ul>' : '';
    return '<details><summary>' + (position ? '第 ' + position + ' 张' : '已离开当前展示') + ' · #' + post.id +
      (scored ? ' · ' + points(trace.total) + ' 分' : '') + '</summary>' +
      (trace ? '<p class="sub">第 ' + post.recommendation.round + ' 批 · 召回第 ' + trace.queryPosition +
        ' 位' + (scored ? ' → 分数第 ' + trace.scorePosition + ' 位' : '') + ' → 批内第 ' + trace.finalPosition +
        ' 位 · ' + escape(trace.placement) + (trace.feature ? '（' + tag(trace.feature) + '）' : '') + '</p>' :
        '<p class="sub">本机导入顺序。</p>') +
      terms + support + '<button class="pill" type="button" data-debug-post="' + post.id + '">查看图片</button></details>';
  }

  function renderCategoryAudit(audit, lanes, visible) {
    if (!audit) return '';
    const groups = Object.entries(themeGroupLabels);
    const rows = groups.map(([group, label]) => {
      const row = audit[group];
      const related = lanes.filter(lane => lane.decision?.group === group);
      const searched = related.filter(lane => lane.started || lane.batches?.length);
      const ids = new Set(related.map(lane => lane.id));
      const count = new Set(visible.filter(post => ids.has(post.recommendation?.scene)).map(post => post.id)).size;
      return '<tr><th scope="row">' + label + '</th>' +
        [row?.supported, row?.insufficient, row?.rejected, row?.admitted,
          searched.length, count].map(value => '<td>' + integer(value) + '</td>').join('') + '</tr>';
    });
    return '<section><h3>标签类别概况</h3><div class="debug-table"><table><thead><tr>' +
      ['类别','有正反馈','作品不足','对照未过','个人候选','已查询栏目','当前未看帖']
        .map(label => '<th scope="col">' + label + '</th>').join('') +
      '</tr></thead><tbody>' + rows.join('') + '</tbody></table></div>' +
      note('候选按正反馈统计。已查询栏目包含近期探索与查询失败的栏目，未看帖按当前已载入结果去重。') + '</section>';
  }

  function refresh() {
    const { lanes, posts, visible, loading, error, audit, auditLanes, auditVisible } = snapshot();
    const overview = renderCategoryAudit(audit, auditLanes ?? lanes, auditVisible ?? visible);
    const section = lanes.find(lane => lane.id === selected) ?? lanes[0];
    if (!section) {
      body.innerHTML = overview + '<p class="sub" role="status">' + (loading ? '正在生成栏目…' :
        escape(error || '推荐页加载后，这里会显示栏目和图片的计算过程。')) + '</p>';
      return;
    }
    selected = section.id;
    const decision = section.decision ?? {};
    const positions = new Map(visible.filter(post => post.recommendation?.scene === selected)
      .map((post, index) => [post.id, index + 1]));
    const items = posts.filter(post => post.recommendation?.scene === selected);
    const expanded = new Set([...body.querySelectorAll('details[open][data-debug-key]')].map(item => item.dataset.debugKey));
    body.innerHTML = overview + '<label class="debug-lane">栏目<select aria-label="栏目">' + lanes.map(lane =>
      '<option value="' + escape(lane.id) + '"' + (lane.id === selected ? ' selected' : '') + '>' +
      escape(lane.label) + '</option>').join('') + '</select></label>' +
      '<section><h3>栏目如何选出</h3><dl class="debug-values">' +
      number('来源', escape(decision.source ?? '暂无依据')) +
      (decision.position ? number(decision.ranking?.startsWith('explore') ? '探索批次排名' : '栏目排名',
        '第 ' + decision.position + ' 位') : '') +
      (decision.tag ? number('标签', '<code>' + tag(decision.tag) + '</code>') +
        number('标签计数来源', escape(decision.countSource ?? '暂不可用')) +
        number('e621 快照帖子数', integer(decision.count)) : '') +
      (decision.group ? number('标签类别', tag(themeGroupLabels[decision.group])) +
        number('类内名次', integer(decision.categoryPosition)) + number('原始分名次', integer(decision.scorePosition)) : '') +
      (decision.excludedArtist ? number('查询排除的画师', tag(decision.excludedArtist)) : '') + '</dl>' +
      (decision.ranking && decision.rule ? note(decision.rule) : '') +
      renderRanking(decision) + '</section>' +
      '<section><h3>查询与过滤</h3><code class="debug-query">' + tag(section.query) + '</code>' +
      (!section.batches?.length ? '<p class="sub">等待首次查询。</p>' : [...section.batches].reverse().map(renderBatch).join('')) +
      '</section><section><h3>图片排序 <small>' + positions.size + ' 张仍可展示</small></h3>' +
      (items.length ? items.map(post => renderPost(post, positions.get(post.id))).join('') : '<p class="sub">该栏目尚无入选图片。</p>') + '</section>';
    for (const [index, details] of [...body.querySelectorAll('details')].entries()) {
      details.dataset.debugKey = selected + ':' + index;
      details.open = expanded.has(details.dataset.debugKey);
    }
  }

  function click(event) {
    if (event.target === dialog || event.target.closest('[data-debug-close]')) dialog.close();
    const item = event.target.closest('[data-debug-post]');
    if (item) openPost(Number(item.dataset.debugPost), selected);
  }
  function change(event) {
    if (!event.target.matches('.debug-lane select')) return;
    selected = event.target.value;
    refresh();
    body.querySelector('select')?.focus({ preventScroll:true });
  }
  dialog.addEventListener('click', click);
  body.addEventListener('change', change);
  refresh();
  return { refresh, dispose:() => {
    dialog.removeEventListener('click', click);
    body.removeEventListener('change', change);
  } };
}
