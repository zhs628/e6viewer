import { sourceURL } from './model.js';

const inlineTags = {
  b:'strong', i:'em', s:'s', u:'u', sup:'sup', sub:'sub', color:'span', spoiler:'span', spoilers:'span'
};
const references = {
  post:'/posts/', thumb:'/posts/', comment:'/comments/', pool:'/pools/',
  topic:'/forum_topics/', forum:'/forum_posts/', user:'/users/', artist:'/artists/',
  wiki:'/wiki_pages/', set:'/post_sets/', blip:'/blips/', ticket:'/tickets/'
};
const inlineToken = /\\(`)|`([^`\n]+)`|\[\[([^\]\n]+)\]\]|\{\{([^}\n]+)\}\}|"([^"\n]+)":(?:\[([^\]\n]+)\]|([^\s<>]+))|<(https?:\/\/[^<>\s]+)>|(https?:\/\/[^\s<>"\[\]]+)|\b(post|thumb|comment|pool|topic|forum|user|artist|wiki|set|blip|ticket)\s+#(\d+)\b|\[(b|i|s|u|sup|sub|color|spoilers?)(?:=([^\]\n]*))?\]/gi;
const blockToken = /\[(quote|section|code)(,expanded)?(?:=([^\]\r\n]*))?\]/gi;

function linkTo(target, label) {
  try {
    if (!/^(?:https?:\/\/|\/(?!\/))/i.test(target)) return null;
    const url = sourceURL(target);
    if (!/^https?:$/.test(url.protocol) || url.username || url.password) return null;
    const link = document.createElement('a');
    link.href = url.href;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    link.textContent = label;
    return link;
  } catch { return null; }
}

function wikiLink(value) {
  const [name, label] = value.split(/\|(.*)/s);
  const [title, anchor] = name.split('#', 2);
  const slug = title.trim().replace(/\s+/g, '_').toLowerCase();
  if (!slug && anchor) {
    const link = document.createElement('a');
    link.href = '#' + encodeURIComponent(anchor);
    link.textContent = label ?? anchor;
    return link;
  }
  const url = sourceURL('/wiki_pages/show_or_new');
  url.searchParams.set('title', slug);
  if (anchor) url.hash = anchor;
  return linkTo(url.href, (label ?? title).replaceAll('_', ' '));
}

function pairedTagEnd(text, start, name) {
  if (name === 'code') return /\[\/code\]/gi.exec(text.slice(start))?.index;
  const tags = new RegExp('\\[(/?)' + name + '(?:,expanded)?(?:=[^\\]\\r\\n]*)?\\]', 'gi');
  tags.lastIndex = start;
  let depth = 1;
  for (const tag of text.matchAll(tags)) {
    depth += tag[1] ? -1 : 1;
    if (!depth) return tag.index - start;
  }
}

function safeColor(value) {
  const color = value?.toLowerCase();
  if (color && /^(?:[a-z]{1,24}|#(?:[\da-f]{3}|[\da-f]{6}))$/.test(color) && CSS.supports('color', color)) return color;
}

function addSpoiler(parent, content) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'comment-spoiler';
  button.textContent = '显示剧透';
  button.setAttribute('aria-expanded', 'false');
  content.hidden = true;
  button.addEventListener('click', () => {
    content.hidden = !content.hidden;
    button.setAttribute('aria-expanded', String(!content.hidden));
    button.textContent = content.hidden ? '显示剧透' : '隐藏剧透';
  });
  parent.append(button, content);
}

function renderInline(text, parent, depth = 0) {
  if (depth >= 16) {
    parent.append(text);
    return;
  }
  const tokens = new RegExp(inlineToken);
  let offset = 0;
  for (const match of text.matchAll(tokens)) {
    if (match.index < offset) continue;
    parent.append(text.slice(offset, match.index));
    const [raw, escaped, code, wiki, tags, label, bracketURL, namedURL, angleURL, plainURL, kind, id, open, parameter] = match;
    offset = match.index + raw.length;
    let node;
    let suffix = '';
    if (escaped) node = escaped;
    else if (code) {
      node = document.createElement('code');
      node.textContent = code;
    } else if (wiki) node = wikiLink(wiki);
    else if (tags) node = linkTo('/posts?' + new URLSearchParams({ tags:tags.trim() }), tags.trim());
    else if (angleURL || bracketURL) node = linkTo(angleURL || bracketURL, label || angleURL);
    else if (plainURL || namedURL) {
      const value = plainURL || namedURL;
      const target = value.replace(/[),.!?;:]+$/, '');
      suffix = value.slice(target.length);
      node = linkTo(target, label || target);
    } else if (kind) {
      const type = kind.toLowerCase();
      node = linkTo(references[type] + id, raw);
      if (type === 'thumb') node.dataset.commentThumb = id;
    } else if (open) {
      const name = open.toLowerCase();
      const end = pairedTagEnd(text, offset, name);
      if (end !== undefined) {
        const inner = document.createElement(inlineTags[name]);
        const color = name === 'color' && safeColor(parameter);
        if (color) inner.style.color = color;
        renderInline(text.slice(offset, offset + end), inner, depth + 1);
        offset += end + name.length + 3;
        if (name.startsWith('spoiler')) {
          addSpoiler(parent, inner);
          continue;
        }
        node = inner;
      }
    }
    parent.append(node ?? raw);
    if (node && suffix) parent.append(suffix);
  }
  parent.append(text.slice(offset));
}

function renderParagraphs(text, parent) {
  const lists = [];
  let paragraph;
  for (const line of text.split(/\r?\n/)) {
    const item = line.match(/^\s*(\*+)\s+(.*)/);
    const heading = line.match(/^h([1-6])\.\s+(.*)/i);
    if (!item) lists.length = 0;
    if (!line.trim() || item || heading) paragraph = null;
    if (!line.trim()) continue;

    if (item) {
      const level = Math.min(item[1].length, lists.length + 1);
      if (level > lists.length) {
        const list = document.createElement('ul');
        (lists.at(-1)?.lastElementChild ?? parent).append(list);
        lists.push(list);
      }
      lists.length = level;
      const li = document.createElement('li');
      renderInline(item[2], li);
      lists.at(-1).append(li);
    } else if (heading) {
      const element = document.createElement('h' + heading[1]);
      renderInline(heading[2], element);
      parent.append(element);
    } else {
      if (!paragraph) {
        paragraph = document.createElement('p');
        parent.append(paragraph);
      } else paragraph.append('\n');
      renderInline(line, paragraph);
    }
  }
}

function renderBlocks(text, parent, depth = 0) {
  if (depth >= 16) {
    renderParagraphs(text, parent);
    return;
  }
  let offset = 0;
  for (const match of text.matchAll(blockToken)) {
    if (match.index < offset) continue;
    const [raw, tag, expanded, label] = match;
    const name = tag.toLowerCase();
    const start = match.index + raw.length;
    const end = pairedTagEnd(text, start, name);
    if (end === undefined) continue;
    renderParagraphs(text.slice(offset, match.index), parent);
    const body = text.slice(start, start + end).replace(/^\r?\n|\r?\n$/g, '');
    offset = start + end + name.length + 3;
    if (name === 'code') {
      const pre = document.createElement('pre');
      const code = document.createElement('code');
      code.textContent = body;
      pre.append(code);
      parent.append(pre);
    } else {
      const block = document.createElement(name === 'quote' ? 'blockquote' : 'details');
      if (name === 'section') {
        const summary = document.createElement('summary');
        summary.textContent = label?.trim() || '展开内容';
        block.open = Boolean(expanded);
        block.append(summary);
      } else {
        const color = safeColor(label);
        if (color) block.style.borderInlineStartColor = color;
      }
      renderBlocks(body, block, depth + 1);
      parent.append(block);
    }
  }
  renderParagraphs(text.slice(offset), parent);
}

export function renderComment(body, container) {
  const content = document.createDocumentFragment();
  renderBlocks(body, content);
  container.replaceChildren(content);
}
