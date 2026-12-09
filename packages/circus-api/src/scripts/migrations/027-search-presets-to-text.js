import * as mongo from 'mongodb';

/*
 * Rewrites the saved search presets from the state of the old condition
 * editor (`{ name, condition: '<JSON>' }`) into search queries
 * (`{ name, query: 'modality:CT age:40..60' }`).
 * The writing of values follows `printSearchQuery` of circus-api-schema;
 * a migration cannot import it.
 */

const escapePart = part => part.replace(/[\\*"]/g, c => '\\' + c);

const printValue = written =>
  written === '' || /[\s(),]|\.\./.test(written) || /^[<>=.]|\.$/.test(written)
    ? `"${written}"`
    : written;

/** A value matched as is (`*` is a character, not a wildcard) */
const literal = value => printValue(escapePart(String(value)));

/** A value matched with wildcards before and/or after it */
const pattern = (value, before, after) =>
  printValue(
    (before ? '*' : '') + escapePart(String(value)) + (after ? '*' : '')
  );

const units = { day: 'd', week: 'w', month: 'mo', year: 'y' };

/** A date: `YYYY-MM-DD`, or `[n, unit]` relative to today */
const date = value => {
  if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value))
    return value;
  if (Array.isArray(value) && Number.isInteger(value[0]) && units[value[1]]) {
    const [n, unit] = value;
    if (n === 0) return 'today';
    return `${n < 0 ? '-' : '+'}${Math.abs(n)}${units[unit]}`;
  }
  throw new Error(`invalid date ${JSON.stringify(value)}`);
};

const shortKeys = { tags: 'tag' };
const shortKey = key => shortKeys[key] ?? key.replace(/^patientInfo\./, '');

const dateKeys = ['seriesDate', 'createdAt', 'updatedAt', 'finishedAt'];

const selectKeys = ['modality', 'sex', 'status', 'pluginId'];

const isNumber = v => typeof v === 'number' && !Number.isNaN(v);

/** The terms of the basic tab, all joined by AND */
const basicTerms = basic => {
  const terms = [];
  for (const [key, val] of Object.entries(basic ?? {})) {
    if (val === null || val === undefined || val === '') continue;
    // "all" meant no condition only in the select boxes
    if (val === 'all' && selectKeys.includes(key)) continue;
    if (key === 'age') {
      const { min, max } = val;
      if (isNumber(min) && isNumber(max))
        terms.push(`age:${literal(min)}..${literal(max)}`);
      else if (isNumber(min)) terms.push(`age:>=${literal(min)}`);
      else if (isNumber(max)) terms.push(`age:<=${literal(max)}`);
    } else if (dateKeys.includes(key)) {
      const from = val.from ? date(val.from) : null;
      const to = val.to ? date(val.to) : null;
      if (from && to) terms.push(`${key}:${from}..${to}`);
      else if (from) terms.push(`${key}:>=${from}`);
      else if (to) terms.push(`${key}:<=${to}`);
    } else if (key === 'tags') {
      if (!Array.isArray(val)) throw new Error('invalid tags');
      for (const tag of val) terms.push(`tag:${literal(tag)}`);
    } else if (selectKeys.includes(key)) {
      if (typeof val !== 'string') throw new Error(`invalid ${key}`);
      terms.push(`${key}:${literal(val)}`);
    } else {
      // The other text boxes matched values containing the text
      if (typeof val !== 'string') throw new Error(`invalid ${key}`);
      terms.push(`${shortKey(key)}:${pattern(val, true, true)}`);
    }
  }
  return terms;
};

/** A node of the advanced tab; `top` is the AND at the top level */
const advancedNode = (node, top = false) => {
  for (const type of ['$and', '$or']) {
    if (!(type in node)) continue;
    const all = node[type].map(m => advancedNode(m));
    // An empty member matched everything, so an OR with one did, too
    if (type === '$or' && all.includes(null)) return null;
    const members = all.filter(Boolean);
    if (members.length === 0) return null;
    if (members.length === 1) return members[0];
    if (type === '$and')
      return top ? members.join(' ') : `(${members.join(' ')})`;
    return `(${members.join(' OR ')})`;
  }
  const { keyName, op, value } = node;
  if (typeof keyName !== 'string') throw new Error('invalid condition');
  // A value not chosen was left out of the JSON and matched everything
  if (value === undefined || value === null) return null;
  const key = shortKey(keyName);
  const v = dateKeys.includes(keyName) ? date(value) : value;
  const written = dateKeys.includes(keyName) ? v : literal(v);
  switch (op) {
    case '==':
      return `${key}:${written}`;
    case '!=':
      return `-${key}:${written}`;
    case '>':
    case '<':
    case '>=':
    case '<=':
      return `${key}:${op}${written}`;
    case '^=':
      return `${key}:${pattern(value, false, true)}`;
    case '$=':
      return `${key}:${pattern(value, true, false)}`;
    case '*=':
      return `${key}:${pattern(value, true, true)}`;
  }
  throw new Error(`invalid operator ${op}`);
};

/**
 * Converts the state of the old condition editor into a search query.
 * @param {any} condition
 * @returns {string}
 */
export const conditionToQuery = condition => {
  if (!condition || typeof condition !== 'object')
    throw new Error('invalid condition');
  const parts = [];
  if (condition.type === 'basic') {
    parts.push(...basicTerms(condition.basic));
  } else if (condition.type === 'advanced') {
    const text = advancedNode(condition.advanced ?? { $and: [] }, true);
    if (text) parts.push(text);
  } else {
    throw new Error('invalid condition type');
  }
  // Cases: the projects chosen apart from the tabs
  if (Array.isArray(condition.projects) && condition.projects.length)
    parts.push(`projectId:${condition.projects.map(literal).join(',')}`);
  return parts.join(' ');
};

const presetKeys = [
  'seriesSearchPresets',
  'caseSearchPresets',
  'pluginJobSearchPresets'
];

/**
 * Presets that cannot be converted are removed, as they would make the
 * preferences invalid; they are written to the log to be made again.
 * @param {mongo.Db} db
 */
export async function up(db) {
  const users = db.collection('users');
  const cursor = users.find({
    $or: presetKeys.map(key => ({ [`preferences.${key}`]: { $exists: true } }))
  });
  while (await cursor.hasNext()) {
    const user = await cursor.next();
    const $set = {};
    for (const key of presetKeys) {
      const presets = user.preferences?.[key];
      if (!Array.isArray(presets)) continue;
      let changed = false;
      const converted = presets.flatMap(preset => {
        if (typeof preset?.query === 'string') return [preset];
        try {
          if (typeof preset?.name !== 'string') throw new Error('no name');
          const condition =
            typeof preset.condition === 'string'
              ? JSON.parse(preset.condition)
              : preset.condition;
          const query = conditionToQuery(condition);
          changed = true;
          return [{ name: preset.name, query }];
        } catch (err) {
          console.warn(
            `Removed the preset "${preset?.name}" (${key}) of ` +
              `${user.userEmail}, which could not be converted ` +
              `(${err.message}): ${JSON.stringify(preset)}`
          );
          changed = true;
          return [];
        }
      });
      if (changed) $set[`preferences.${key}`] = converted;
    }
    if (Object.keys($set).length)
      await users.updateOne({ _id: user._id }, { $set });
  }
}
