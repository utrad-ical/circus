import type { ComponentType } from 'react';
import {
  compileSearchQuery,
  printSearchQuery,
  type SearchFields,
  type SearchNode,
  type SearchPattern,
  type SearchTerm
} from '@utrad-ical/circus-api-schema/searchQuery';

/** How a text value is matched; the wildcards (`*`) written for it */
export type TextMode = 'exact' | 'starts' | 'contains' | 'ends';

/** The options of a `select` field: value → caption */
export type FieldOptions = { [value: string]: string };

/** A field as shown in the search condition bar */
export type UiField = {
  key: string;
  label: string;
  /** The heading this field is listed under */
  category: string;
  kind: 'text' | 'select' | 'number' | 'date';
  /** For `text`: the initial way of matching */
  defaultMode?: TextMode;
  /** For `select` */
  options?: FieldOptions;
  /** For `select`: checkboxes for a few options, a dropdown for more */
  selectType?: 'dropdown' | 'checkbox';
  /** For `select`: a selector used instead of `MultiSelect` (e.g., icons) */
  selector?: ComponentType<{
    value: string[];
    onChange: (value: string[]) => void;
    noneText?: string;
  }>;
};

export type UiFields = UiField[];

/** One condition on a field; `node` is a term or `not` of a term */
export type Item = { term: SearchTerm; negated: boolean };

/**
 * A chip in the bar: an operand of the top-level AND.
 * Conditions the editors cannot show (deep nesting, `modality:C*`)
 * become `text` chips, edited as text.
 */
export type Chip =
  | ({ kind: 'term' } & Item)
  | { kind: 'group'; op: 'and' | 'or'; items: Item[]; negated: boolean }
  | { kind: 'text'; node: SearchNode };

const fieldOf = (fields: UiFields, key: string) =>
  fields.find(f => f.key === key);

const patternMode = (p: SearchPattern): TextMode | undefined => {
  if (p.length === 1) return 'exact';
  if (p.length === 2 && p[0] === '' && p[1] !== '') return 'ends';
  if (p.length === 2 && p[1] === '' && p[0] !== '') return 'starts';
  if (p.length === 3 && p[0] === '' && p[2] === '' && p[1] !== '')
    return 'contains';
  return undefined;
};

const patternText = (p: SearchPattern) => p.join('');

/** The way all the values of a text term are matched, if it is the same */
const textMode = (term: SearchTerm): TextMode | undefined => {
  if (term.op !== 'match') return undefined;
  const modes = new Set(term.values.map(patternMode));
  if (modes.size !== 1) return undefined;
  return [...modes][0];
};

const relativeDate = /^(today|[+-]\d+(d|w|mo|y))$/;
const absoluteDate = /^\d{4}-\d{2}-\d{2}$/;
const isDateValue = (v: string) => absoluteDate.test(v) || relativeDate.test(v);
const isNumberValue = (v: string) => /^-?\d+(\.\d+)?$/.test(v);

/** Whether the editor of the field can show the term */
export const isEditable = (term: SearchTerm, fields: UiFields): boolean => {
  const field = fieldOf(fields, term.key);
  if (!field) return false;
  switch (field.kind) {
    case 'text':
      // Values are edited as text separated by commas
      return (
        textMode(term) !== undefined &&
        term.op === 'match' &&
        term.values.every(p => {
          const v = patternText(p);
          // Not shown well in a single-line box
          return v !== '' && v === v.trim() && !/[,\r\n]/.test(v);
        })
      );
    case 'select':
      return (
        term.op === 'match' &&
        term.values.every(
          p => p.length === 1 && Object.hasOwn(field.options!, p[0])
        )
      );
    case 'number':
    case 'date': {
      const valid = field.kind === 'number' ? isNumberValue : isDateValue;
      if (term.op === 'match')
        return term.values.length === 1 && term.values[0].length === 1
          ? valid(term.values[0][0])
          : false;
      if (term.op === 'range') return valid(term.min) && valid(term.max);
      return valid(term.value);
    }
  }
};

const toItem = (node: SearchNode, fields: UiFields): Item | undefined => {
  const negated = node.type === 'not';
  const inner = node.type === 'not' ? node.operand : node;
  if (inner.type !== 'term' || !isEditable(inner, fields)) return undefined;
  return { term: inner, negated };
};

const toChip = (node: SearchNode, fields: UiFields): Chip => {
  const item = toItem(node, fields);
  if (item) return { kind: 'term', ...item };
  const negated = node.type === 'not';
  const inner = node.type === 'not' ? node.operand : node;
  if (inner.type === 'and' || inner.type === 'or') {
    const items = inner.operands.map(o => toItem(o, fields));
    if (items.every(i => i !== undefined))
      return { kind: 'group', op: inner.type, items, negated };
  }
  return { kind: 'text', node };
};

/** Splits a condition into chips */
export const nodeToChips = (
  node: SearchNode | null,
  fields: UiFields
): Chip[] => {
  if (!node) return [];
  const operands = node.type === 'and' ? node.operands : [node];
  return operands.map(o => toChip(o, fields));
};

const itemToNode = (item: Item): SearchNode =>
  item.negated ? { type: 'not', operand: item.term } : item.term;

/** Joins nodes, flattening those of the same type */
const join = (type: 'and' | 'or', nodes: SearchNode[]): SearchNode | null => {
  const operands = nodes.flatMap(n => (n.type === type ? n.operands : [n]));
  if (operands.length === 0) return null;
  if (operands.length === 1) return operands[0];
  return { type, operands };
};

const chipToNode = (chip: Chip): SearchNode | null => {
  switch (chip.kind) {
    case 'term':
      return itemToNode(chip);
    case 'text':
      return chip.node;
    case 'group': {
      const node = join(chip.op, chip.items.map(itemToNode));
      if (!node) return null;
      return chip.negated ? { type: 'not', operand: node } : node;
    }
  }
};

/** Joins chips into a condition; empty groups are dropped */
export const chipsToNode = (chips: Chip[]): SearchNode | null =>
  join(
    'and',
    chips.map(chipToNode).filter((n): n is SearchNode => n !== null)
  );

//
// Drafts: the state of the editor of one term
//

export type CompareOp = '=' | '>' | '>=' | '<' | '<=' | 'between';

export type Draft = {
  key: string;
  negated: boolean;
  /** `text` */
  mode: TextMode;
  /** `text`: values separated by commas */
  text: string;
  /** `select` */
  selected: string[];
  /** `number` and `date` */
  op: CompareOp;
  a: string;
  b: string;
};

export const newDraft = (field: UiField): Draft => ({
  key: field.key,
  negated: false,
  mode: field.defaultMode ?? 'exact',
  text: '',
  selected: [],
  op: field.kind === 'date' ? 'between' : '=',
  a: '',
  b: ''
});

export const itemToDraft = (item: Item, field: UiField): Draft => {
  const { term, negated } = item;
  const draft = { ...newDraft(field), negated };
  switch (term.op) {
    case 'match': {
      const values = term.values.map(patternText);
      if (field.kind === 'text')
        return { ...draft, mode: textMode(term)!, text: values.join(', ') };
      if (field.kind === 'select') return { ...draft, selected: values };
      return { ...draft, op: '=', a: values[0] };
    }
    case 'range':
      return { ...draft, op: 'between', a: term.min, b: term.max };
    default:
      // A date range may be open on one side
      if (field.kind === 'date' && term.op === '>=')
        return { ...draft, op: 'between', a: term.value };
      if (field.kind === 'date' && term.op === '<=')
        return { ...draft, op: 'between', b: term.value };
      return { ...draft, op: term.op, a: term.value };
  }
};

const toPattern = (value: string, mode: TextMode): SearchPattern =>
  mode === 'starts'
    ? [value, '']
    : mode === 'ends'
      ? ['', value]
      : mode === 'contains'
        ? ['', value, '']
        : [value];

/** Splits comma-separated values; spaces around them are not kept */
export const splitValues = (text: string) =>
  text
    .split(',')
    .map(v => v.trim())
    .filter(v => v.length > 0);

/**
 * Makes the condition of a draft.
 * @returns The condition, or an error message to show.
 */
export const draftToItem = (
  draft: Draft,
  field: UiField,
  schemaFields: SearchFields
): Item | string => {
  const { key, negated } = draft;
  let term: SearchTerm;
  if (field.kind === 'text') {
    const values = splitValues(draft.text);
    if (!values.length) return 'Enter a value.';
    term = {
      type: 'term',
      key,
      op: 'match',
      values: values.map(v => toPattern(v, draft.mode))
    };
  } else if (field.kind === 'select') {
    if (!draft.selected.length) return 'Choose at least one.';
    term = {
      type: 'term',
      key,
      op: 'match',
      values: draft.selected.map(v => [v])
    };
  } else if (field.kind === 'date' && draft.op === 'between') {
    const { a, b } = draft;
    if (!a && !b) return 'Choose a date.';
    term =
      a && b
        ? { type: 'term', key, op: 'range', min: a, max: b }
        : a
          ? { type: 'term', key, op: '>=', value: a }
          : { type: 'term', key, op: '<=', value: b };
  } else {
    const a = draft.a.trim();
    const b = draft.b.trim();
    if (!a || (draft.op === 'between' && !b))
      return field.kind === 'date' ? 'Choose a date.' : 'Enter a value.';
    term =
      draft.op === '='
        ? { type: 'term', key, op: 'match', values: [[a]] }
        : draft.op === 'between'
          ? { type: 'term', key, op: 'range', min: a, max: b }
          : { type: 'term', key, op: draft.op, value: a };
  }
  try {
    compileSearchQuery(term, schemaFields);
  } catch (err: any) {
    return err.message;
  }
  return { term, negated };
};

//
// Captions
//

const modeCaptions: Record<TextMode, string> = {
  exact: 'is',
  starts: 'starts with',
  contains: 'contains',
  ends: 'ends with'
};
export const textModes = Object.entries(modeCaptions) as [TextMode, string][];

const opCaptions: Record<string, string> = {
  '>': '>',
  '>=': '≥',
  '<': '<',
  '<=': '≤'
};

const dateCaption = (v: string) => {
  if (v === 'today') return 'today';
  const m = /^([+-])(\d+)(d|w|mo|y)$/.exec(v);
  if (!m) return v;
  const unit = { d: 'day', w: 'week', mo: 'month', y: 'year' }[m[3]]!;
  const n = Number(m[2]);
  const amount = `${n} ${unit}${n === 1 ? '' : 's'}`;
  return m[1] === '-' ? `${amount} ago` : `${amount} later`;
};

/** The parts of a chip: "Age", "≥", "40" */
export const describeTerm = (
  term: SearchTerm,
  fields: UiFields
): { field: string; op: string; value: string } => {
  const field = fieldOf(fields, term.key);
  const label = field?.label ?? term.key;
  const caption = (v: string) =>
    field?.kind === 'select'
      ? (field.options![v] ?? v)
      : field?.kind === 'date'
        ? dateCaption(v)
        : v;
  switch (term.op) {
    case 'match': {
      const values = term.values.map(p => caption(patternText(p)));
      const op = field?.kind === 'text' ? modeCaptions[textMode(term)!] : 'is';
      return { field: label, op, value: values.join(', ') };
    }
    case 'range':
      return {
        field: label,
        op: 'between',
        value: `${caption(term.min)} and ${caption(term.max)}`
      };
    default:
      return {
        field: label,
        op: opCaptions[term.op],
        value: caption(term.value)
      };
  }
};

/** The text of a chip, for `text` chips and previews */
export const chipText = (chip: Chip) => printSearchQuery(chipsToNode([chip]));
