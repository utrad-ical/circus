import type { SearchNode, SearchPattern, SearchTerm } from './ast.ts';

/** An error in the text of a search condition */
export class SearchQueryError extends Error {
  /** The position (0-based) in the text where the error was found */
  position: number;
  constructor(message: string, position: number) {
    super(`${message} (at position ${position + 1})`);
    this.name = 'SearchQueryError';
    this.position = position;
  }
}

const isSpace = (c: string | undefined) => c !== undefined && /\s/.test(c);

/** Characters that end an unquoted value */
const isValueEnd = (c: string | undefined) =>
  c === undefined || isSpace(c) || '(),"'.includes(c);

/** A value read from the text */
interface Value {
  parts: SearchPattern;
  start: number;
  /** The position of the first wildcard */
  wildcardAt?: number;
}

/**
 * Parses the text of a search condition, such as
 * `modality:CT patientName:JOHN* age:40..60`.
 * @returns The tree, or `null` if the text has no conditions.
 * @throws {SearchQueryError}
 */
export const parseSearchQuery = (text: string): SearchNode | null => {
  let pos = 0;

  const fail = (message: string, at = pos): never => {
    throw new SearchQueryError(message, at);
  };

  const skipSpaces = () => {
    while (isSpace(text[pos])) pos++;
  };

  /** Whether `AND` or `OR` is at the current position */
  const atKeyword = (word: 'AND' | 'OR') =>
    text.startsWith(word, pos) &&
    (pos + word.length === text.length ||
      isSpace(text[pos + word.length]) ||
      '()'.includes(text[pos + word.length]));

  const readValue = (): Value => {
    const start = pos;
    const parts: string[] = [''];
    let wildcardAt: number | undefined;
    const add = (c: string) => (parts[parts.length - 1] += c);
    const wildcard = () => {
      wildcardAt ??= pos - 1;
      parts.push('');
    };
    if (text[pos] === '"') {
      pos++;
      for (;;) {
        const c = text[pos];
        if (c === undefined) fail('The closing " is missing', start);
        pos++;
        if (c === '"') break;
        if (c === '\\') {
          if (pos >= text.length) fail('Nothing follows \\', pos - 1);
          add(text[pos++]);
        } else if (c === '*') wildcard();
        else add(c);
      }
      return { parts, start, wildcardAt };
    }
    while (!isValueEnd(text[pos]) && !text.startsWith('..', pos)) {
      const c = text[pos++];
      if (c === '\\') {
        if (pos >= text.length) fail('Nothing follows \\', pos - 1);
        add(text[pos++]);
      } else if (c === '*') wildcard();
      else add(c);
    }
    if (pos === start) fail('A value is expected');
    return { parts, start, wildcardAt };
  };

  /** A value used for comparison, which cannot have wildcards */
  const single = (value: Value) => {
    if (value.parts.length > 1)
      fail('A wildcard (*) cannot be used here', value.wildcardAt);
    return value.parts[0];
  };

  const atValueStart = () => !isValueEnd(text[pos]) || text[pos] === '"';

  const parseTerm = (): SearchTerm => {
    const start = pos;
    const keyMatch = /^[A-Za-z][A-Za-z0-9_]*/.exec(text.slice(pos));
    if (!keyMatch) {
      if (text[pos] === ')') fail('An unexpected ")"');
      fail('A condition like "field:value" is expected');
    }
    const key = keyMatch![0];
    pos += key.length;
    if (text[pos] !== ':') {
      if (isSpace(text[pos]) && text[pos + 1] === ':')
        fail('Remove the space before ":"', pos);
      fail(`A field name and ":" are needed, like "${key}:value"`, start);
    }
    pos++;
    if (isSpace(text[pos])) fail('Remove the space after ":"');

    let term: SearchTerm;
    const op = /^(>=|<=|>|<)/.exec(text.slice(pos))?.[0] as
      | '>='
      | '<='
      | '>'
      | '<'
      | undefined;
    if (op) {
      pos += op.length;
      term = { type: 'term', key, op, value: single(readValue()) };
    } else if (text.startsWith('..', pos)) {
      pos += 2;
      term = { type: 'term', key, op: '<=', value: single(readValue()) };
    } else {
      const first = readValue();
      if (text.startsWith('..', pos)) {
        pos += 2;
        const min = single(first);
        term = atValueStart()
          ? { type: 'term', key, op: 'range', min, max: single(readValue()) }
          : { type: 'term', key, op: '>=', value: min };
      } else {
        const values = [first.parts];
        while (text[pos] === ',') {
          pos++;
          if (isSpace(text[pos]) || pos >= text.length)
            fail('A value is expected after ","');
          values.push(readValue().parts);
        }
        term = { type: 'term', key, op: 'match', values };
      }
    }
    if (pos < text.length && !isSpace(text[pos]) && text[pos] !== ')') {
      if (text.startsWith('..', pos)) fail('".." cannot be used here');
      fail(`Put a space before "${text[pos]}"`);
    }
    return term;
  };

  const parsePrimary = (): SearchNode => {
    if (text[pos] === '(') {
      const start = pos;
      pos++;
      skipSpaces();
      if (text[pos] === ')') fail('The parentheses are empty', start);
      const node = parseOr();
      skipSpaces();
      if (text[pos] !== ')') fail('The closing ")" is missing', start);
      pos++;
      if (pos < text.length && !isSpace(text[pos]) && text[pos] !== ')')
        fail('Put a space after ")"');
      return node;
    }
    return parseTerm();
  };

  const parseUnary = (): SearchNode => {
    if (text[pos] === '-') {
      pos++;
      if (isSpace(text[pos]) || pos >= text.length)
        fail('A condition is expected right after "-"');
      return { type: 'not', operand: parseUnary() };
    }
    return parsePrimary();
  };

  /** Joins the operands, flattening those of the same type */
  const join = (type: 'and' | 'or', operands: SearchNode[]): SearchNode =>
    operands.length === 1
      ? operands[0]
      : {
          type,
          operands: operands.flatMap(o =>
            o.type === type ? (o as { operands: SearchNode[] }).operands : [o]
          )
        };

  const parseAnd = (): SearchNode => {
    const operands = [parseUnary()];
    for (;;) {
      skipSpaces();
      if (pos >= text.length || text[pos] === ')' || atKeyword('OR')) break;
      if (atKeyword('AND')) {
        pos += 3;
        skipSpaces();
        if (pos >= text.length || text[pos] === ')')
          fail('A condition is expected after AND');
      }
      operands.push(parseUnary());
    }
    return join('and', operands);
  };

  const parseOr = (): SearchNode => {
    const operands = [parseAnd()];
    for (;;) {
      skipSpaces();
      if (!atKeyword('OR')) break;
      pos += 2;
      skipSpaces();
      if (pos >= text.length || text[pos] === ')')
        fail('A condition is expected after OR');
      operands.push(parseAnd());
    }
    return join('or', operands);
  };

  skipSpaces();
  if (pos >= text.length) return null;
  if (atKeyword('AND') || atKeyword('OR'))
    fail('A condition is expected before AND or OR');
  const node = parseOr();
  skipSpaces();
  if (pos < text.length) {
    fail(text[pos] === ')' ? 'An unexpected ")"' : 'Unexpected text');
  }
  return node;
};
