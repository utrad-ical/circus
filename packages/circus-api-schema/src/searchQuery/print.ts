import type { SearchNode, SearchPattern, SearchTerm } from './ast.ts';

/** Escapes the characters that have a meaning in a value */
const escapePart = (part: string) => part.replace(/[\\*"]/g, c => '\\' + c);

/**
 * Whether the written value needs quotes: it is empty, has characters
 * that end an unquoted value, has ".." or a "." that could join one
 * in a range, or starts like a comparison.
 */
const needsQuotes = (written: string) =>
  written === '' || /[\s(),]|\.\./.test(written) || /^[<>=.]|\.$/.test(written);

const printValue = (written: string) =>
  needsQuotes(written) ? `"${written}"` : written;

const printPattern = (pattern: SearchPattern) =>
  printValue(pattern.map(escapePart).join('*'));

const printSingle = (value: string) => printValue(escapePart(value));

const printTerm = (term: SearchTerm) => {
  switch (term.op) {
    case 'match':
      return `${term.key}:${term.values.map(printPattern).join(',')}`;
    case 'range':
      return `${term.key}:${printSingle(term.min)}..${printSingle(term.max)}`;
    default:
      return `${term.key}:${term.op}${printSingle(term.value)}`;
  }
};

/** How tightly each type binds; parentheses are added for looser ones */
const precedence = (node: SearchNode) =>
  node.type === 'or' ? 1 : node.type === 'and' ? 2 : 3;

const printNode = (node: SearchNode, minPrecedence: number): string => {
  const text = (() => {
    switch (node.type) {
      case 'term':
        return printTerm(node);
      case 'not':
        return '-' + printNode(node.operand, 3);
      case 'and':
        return node.operands.map(o => printNode(o, 2)).join(' ');
      case 'or':
        return node.operands.map(o => printNode(o, 1)).join(' OR ');
    }
  })();
  return precedence(node) < minPrecedence ? `(${text})` : text;
};

/**
 * Writes a search condition as text, in a fixed form:
 * `parseSearchQuery(printSearchQuery(node))` equals `node`
 * if `node` is valid (see `searchNode`).
 */
export const printSearchQuery = (node: SearchNode | null): string =>
  node ? printNode(node, 1) : '';
