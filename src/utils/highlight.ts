import type { Language } from '../engine/types';

export type TokenKind = 'plain' | 'keyword' | 'string' | 'comment' | 'number' | 'type' | 'punct';

export interface TokenSpan {
  kind: TokenKind;
  text: string;
}

const JS_KEYWORDS = new Set([
  'import', 'export', 'from', 'default', 'as', 'const', 'let', 'var', 'function',
  'return', 'if', 'else', 'for', 'while', 'switch', 'case', 'break', 'continue',
  'try', 'catch', 'finally', 'throw', 'new', 'class', 'extends', 'implements',
  'interface', 'type', 'enum', 'async', 'await', 'void', 'typeof', 'instanceof',
  'true', 'false', 'null', 'undefined', 'this', 'super', 'readonly', 'public',
  'private', 'protected', 'static', 'require', 'in', 'of',
]);

const PY_KEYWORDS = new Set([
  'from', 'import', 'as', 'def', 'class', 'return', 'if', 'elif', 'else', 'for',
  'while', 'in', 'not', 'and', 'or', 'try', 'except', 'finally', 'raise', 'with',
  'pass', 'True', 'False', 'None', 'lambda', 'yield', 'async', 'await', 'self',
]);

const GO_KEYWORDS = new Set([
  'package', 'import', 'func', 'return', 'type', 'struct', 'interface', 'var',
  'const', 'if', 'else', 'for', 'range', 'switch', 'case', 'default', 'defer',
  'go', 'chan', 'select', 'map', 'nil', 'true', 'false', 'make', 'new',
]);

const RS_KEYWORDS = new Set([
  'use', 'mod', 'pub', 'fn', 'let', 'mut', 'const', 'struct', 'enum', 'impl',
  'trait', 'return', 'if', 'else', 'match', 'for', 'in', 'while', 'loop', 'crate',
  'super', 'self', 'Self', 'as', 'where', 'true', 'false', 'async', 'await', 'move',
]);

const KT_KEYWORDS = new Set([
  'package', 'import', 'fun', 'val', 'var', 'class', 'interface', 'object', 'data',
  'sealed', 'enum', 'override', 'open', 'abstract', 'private', 'protected', 'internal',
  'public', 'return', 'if', 'else', 'when', 'for', 'in', 'while', 'try', 'catch',
  'finally', 'throw', 'suspend', 'companion', 'typealias', 'is', 'as', 'null', 'true',
  'false', 'this', 'super', 'by', 'lateinit', 'inline',
]);

const JAVA_KEYWORDS = new Set([
  'package', 'import', 'class', 'interface', 'enum', 'record', 'extends', 'implements',
  'public', 'private', 'protected', 'static', 'final', 'abstract', 'void', 'return',
  'if', 'else', 'switch', 'case', 'for', 'while', 'try', 'catch', 'finally', 'throw',
  'throws', 'new', 'null', 'true', 'false', 'this', 'super', 'instanceof', 'var',
]);

const SWIFT_KEYWORDS = new Set([
  'import', 'func', 'let', 'var', 'class', 'struct', 'enum', 'protocol', 'extension',
  'public', 'private', 'internal', 'fileprivate', 'open', 'static', 'override', 'return',
  'if', 'else', 'guard', 'switch', 'case', 'for', 'in', 'while', 'try', 'catch', 'throw',
  'throws', 'async', 'await', 'nil', 'true', 'false', 'self', 'Self', 'super', 'typealias',
]);

function getKeywords(lang: Language): Set<string> {
  if (lang === 'py') return PY_KEYWORDS;
  if (lang === 'go') return GO_KEYWORDS;
  if (lang === 'rs') return RS_KEYWORDS;
  if (lang === 'kt') return KT_KEYWORDS;
  if (lang === 'java') return JAVA_KEYWORDS;
  if (lang === 'swift') return SWIFT_KEYWORDS;
  return JS_KEYWORDS;
}

export function tokenizeLine(line: string, lang: Language): TokenSpan[] {
  const spans: TokenSpan[] = [];
  const keywords = getKeywords(lang);
  const isPy = lang === 'py';
  let i = 0;

  while (i < line.length) {
    const ch = line[i];

    // Comments
    if ((isPy && ch === '#') || (!isPy && ch === '/' && line[i + 1] === '/')) {
      spans.push({ kind: 'comment', text: line.slice(i) });
      break;
    }

    // Strings
    if (ch === '"' || ch === "'" || (!isPy && ch === '`')) {
      let j = i + 1;
      while (j < line.length) {
        if (line[j] === '\\') {
          j += 2;
          continue;
        }
        if (line[j] === ch) {
          j++;
          break;
        }
        j++;
      }
      spans.push({ kind: 'string', text: line.slice(i, j) });
      i = j;
      continue;
    }

    // Numbers
    if (/\d/.test(ch) && (i === 0 || !/[a-zA-Z_$]/.test(line[i - 1]))) {
      let j = i + 1;
      while (j < line.length && /[\d._xXa-fA-F]/.test(line[j])) j++;
      spans.push({ kind: 'number', text: line.slice(i, j) });
      i = j;
      continue;
    }

    // Identifiers / keywords / types
    if (/[a-zA-Z_$]/.test(ch)) {
      let j = i + 1;
      while (j < line.length && /[a-zA-Z0-9_$]/.test(line[j])) j++;
      const word = line.slice(i, j);
      if (keywords.has(word)) {
        spans.push({ kind: 'keyword', text: word });
      } else if (/^[A-Z][a-zA-Z0-9]*$/.test(word) && word.length > 1) {
        spans.push({ kind: 'type', text: word });
      } else {
        spans.push({ kind: 'plain', text: word });
      }
      i = j;
      continue;
    }

    // Punctuation operators
    if (/[{}()[\].,;:=<>+\-*/!?&|]/.test(ch)) {
      spans.push({ kind: 'punct', text: ch });
      i++;
      continue;
    }

    // Plain whitespace / other
    let j = i + 1;
    while (
      j < line.length &&
      !/[a-zA-Z0-9_$"'`#/{}()[\].,;:=<>+\-*/!?&|]/.test(line[j])
    ) {
      j++;
    }
    spans.push({ kind: 'plain', text: line.slice(i, j) });
    i = j;
  }

  return spans;
}
