import { validTag } from './model.js';

export const maxTagExpressionLength = 512;

const operators = new Map([
  ['且', '&&'], ['或', '||'], ['非', '!'], ['（', '('], ['）', ')']
]);
const lexer = /\s+|&&|\|\||[!()且或非（）]|"[^"]*(?:"|$)|[^\s&|!()且或非（）"]+|./gus;
const bareTag = /^[^\s&|!()且或非（）"]+$/u;

export const tagExpressionModes = { require:'必须包含', exclude:'排除', disabled:'不启用' };

export function tagExpressionSpans(value) {
  return Array.from(value.matchAll(lexer), ({ 0:text, index:start }) => {
    const end = start + text.length;
    if (!text.trim()) return { text, start, end, kind:'space' };
    const operator = operators.get(text) ?? text;
    if (operator === '(' || operator === ')') return { text, start, end, kind:'group', operator };
    if (['&&', '||', '!'].includes(operator)) return { text, start, end, kind:'operator', operator };
    const quoted = text.length > 1 && text.startsWith('"') && text.endsWith('"');
    const tag = quoted ? text.slice(1, -1) : text;
    return validTag(tag) && (quoted || bareTag.test(tag))
      ? { text, start, end, kind:'tag', tag:tag.toLowerCase() }
      : { text, start, end, kind:'invalid' };
  });
}

function syntaxError(message, token) {
  const error = new Error(message);
  if (token) error.span = { start:token.start, end:token.end };
  return error;
}

export function activeExpressionTag({ value, selectionStart, selectionEnd }) {
  if (selectionStart !== selectionEnd) return null;
  for (const { 0:part, index:start } of value.matchAll(lexer)) {
    const end = start + part.length;
    if (selectionStart <= start || selectionStart > end) continue;
    const quoted = part.startsWith('"');
    if (!quoted && !bareTag.test(part)) return null;
    const nameStart = start + Number(quoted);
    const nameEnd = end - Number(quoted && part.length > 1 && part.endsWith('"'));
    const term = value.slice(nameStart, Math.min(selectionStart, nameEnd)).toLowerCase();
    return validTag(term) ? { start, end, term, quoted } : null;
  }
  return null;
}

export function formatExpressionTag(name, { quoted }) {
  return !quoted && bareTag.test(name) ? name : '"' + name + '"';
}

export function compileTagExpression(value, mode = 'exclude') {
  if (!Object.hasOwn(tagExpressionModes, mode)) throw Error('请选择规则状态');
  if (typeof value !== 'string' || !value.trim()) throw Error('请输入标签表达式');
  if (value.length > maxTagExpressionLength) throw Error('表达式最多 512 个字符');
  const expression = value.trim();
  const tokens = tagExpressionSpans(value).filter(token => token.kind !== 'space');
  const invalid = tokens.find(token => token.kind === 'invalid');
  if (invalid) {
    throw syntaxError('无法识别「' + invalid.text + '」', invalid);
  }

  let index = 0;
  function take(operator) {
    if (tokens[index]?.operator !== operator) return false;
    index++;
    return true;
  }

  function term() {
    if (take('!')) {
      const match = term();
      return hasTag => !match(hasTag);
    }
    const token = tokens[index];
    if (take('(')) {
      const match = disjunction();
      if (!take(')')) throw syntaxError('缺少右括号', token);
      return match;
    }
    const tag = token?.tag;
    if (!tag) throw syntaxError('此处需要标签或括号', token ?? tokens[index - 1]);
    index++;
    return hasTag => hasTag(tag);
  }

  function conjunction() {
    const terms = [term()];
    while (take('&&')) terms.push(term());
    return terms.length === 1 ? terms[0] : hasTag => terms.every(match => match(hasTag));
  }

  function disjunction() {
    const groups = [conjunction()];
    while (take('||')) groups.push(conjunction());
    return groups.length === 1 ? groups[0] : hasTag => groups.some(match => match(hasTag));
  }

  const match = disjunction();
  const extra = tokens[index];
  if (extra) {
    const message = extra.operator === ')' ? '这个右括号没有对应的左括号' : '标签之间缺少运算符';
    throw syntaxError(message, extra);
  }
  const key = JSON.stringify(tokens.map(({ tag, operator }) => tag ? { tag } : { operator }));
  return { expression, mode, match, key };
}

export function parseTagExpression(value) {
  return typeof value === 'string' ? compileTagExpression(value) : compileTagExpression(value?.expression, value?.mode);
}

export const tagExpressionData = ({ expression, mode }) => ({ expression, mode });

export function readTagExpressions(values) {
  const rules = new Map();
  if (!Array.isArray(values)) return [];
  for (const value of values) {
    try {
      const rule = parseTagExpression(value);
      if (!rules.has(rule.key)) rules.set(rule.key, rule);
    } catch {}
  }
  return [...rules.values()];
}
