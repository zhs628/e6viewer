const themes = [
  ['subject', '主体与数量'],
  ['appearance', '外观与解剖'],
  ['clothing', '服饰与配饰'],
  ['expression', '表情与视线'],
  ['action', '动作、姿势与互动'],
  ['setting', '场景与道具'],
  ['camera', '视角、构图与画风'],
  ['narrative', '叙事、声音与剪辑'],
  ['body_state', '身体状态与体液'],
  ['other', '其他通用']
];
const ids = new Set(themes.map(([id]) => id));

export function groupGeneralTags(tags, index) {
  const lists = new Map(themes.map(([id]) => [id, []]));
  for (const tag of tags) {
    const matches = Object.hasOwn(index, tag) && Array.isArray(index[tag])
      ? [...new Set(index[tag].map(id => id === 'pose' ? 'action' : id).filter(id => id !== 'other' && ids.has(id)))] : [];
    for (const id of matches.length ? matches : ['other']) lists.get(id).push(tag);
  }
  return themes.flatMap(([id, label]) => {
    const tags = lists.get(id);
    return tags.length ? [{ id, label, type:'general', tags }] : [];
  });
}
