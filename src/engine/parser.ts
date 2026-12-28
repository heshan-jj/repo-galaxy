import type { Language, ParsedImport, SourceFile } from './types';

const IGNORED_DIRS = new Set([
  'node_modules',
  '.git',
  'dist',
  'build',
  '.next',
  'venv',
  '.venv',
  '__pycache__',
  'target',
  'vendor',
  '.cache',
  'coverage',
  '.turbo',
  '.output',
  '.nuxt',
  'out',
]);

const BINARY_EXTS = new Set([
  'png', 'jpg', 'jpeg', 'gif', 'webp', 'ico', 'svg', 'bmp', 'avif',
  'woff', 'woff2', 'ttf', 'eot', 'otf',
  'mp3', 'wav', 'ogg', 'mp4', 'webm', 'mov', 'avi',
  'zip', 'tar', 'gz', 'bz2', '7z', 'rar',
  'pdf', 'doc', 'docx', 'xls', 'xlsx', 'ppt', 'pptx',
  'exe', 'dll', 'so', 'dylib', 'bin', 'wasm', 'pyc', 'class', 'o', 'a',
  'lock', 'map', 'sqlite', 'db', 'ico', 'dmg', 'iso',
]);

const JS_TS_EXTS = ['.ts', '.tsx', '.js', '.jsx', '.mts', '.mjs', '.cts', '.cjs'];
const INDEX_FILES = ['index.ts', 'index.tsx', 'index.js', 'index.jsx', 'index.mts', 'index.mjs'];

export interface AliasRule {
  prefix: string; // e.g. "@/"
  targets: string[]; // repo-relative target prefixes e.g. ["src/"]
  baseDir: string; // directory where tsconfig lives
}

export interface ResolverContext {
  fileSet: Set<string>;
  aliases: AliasRule[];
  goModule: string | null;
  srcRoots: string[]; // repo-relative dirs ending in "/src" or "src"
  jvmSymbolMap: Map<string, string>; // "pkg.Symbol" or "pkg.FileStem" -> file path
  rustCrateMap: Map<string, string>; // normalized crate name -> repo-relative src dir
}

export function normalizePath(rawPath: string): string {
  const normalized = rawPath.replace(/\\/g, '/').replace(/^\.\//, '');
  const parts = normalized.split('/');
  const out: string[] = [];
  for (const part of parts) {
    if (!part || part === '.') continue;
    if (part === '..') {
      if (out.length > 0 && out[out.length - 1] !== '..') {
        out.pop();
      } else {
        out.push('..');
      }
    } else {
      out.push(part);
    }
  }
  return out.join('/');
}

export function dirname(filePath: string): string {
  const idx = filePath.lastIndexOf('/');
  return idx === -1 ? '' : filePath.slice(0, idx);
}

export function joinPath(base: string, rel: string): string {
  if (!base) return normalizePath(rel);
  return normalizePath(`${base}/${rel}`);
}

export function getExtension(filePath: string): string {
  const base = filePath.slice(filePath.lastIndexOf('/') + 1);
  const dot = base.lastIndexOf('.');
  if (dot <= 0) return '';
  return base.slice(dot + 1).toLowerCase();
}

export function shouldIgnorePath(rawPath: string): boolean {
  const norm = rawPath.replace(/\\/g, '/');
  const segments = norm.split('/');
  for (let i = 0; i < segments.length - 1; i++) {
    if (IGNORED_DIRS.has(segments[i])) return true;
  }
  const fileName = segments[segments.length - 1];
  if (!fileName) return true;
  if (IGNORED_DIRS.has(fileName)) return true;
  if (fileName.endsWith('.min.js') || fileName.endsWith('.min.css') || fileName.endsWith('.d.ts')) {
    return true;
  }
  const ext = getExtension(fileName);
  if (ext && BINARY_EXTS.has(ext)) return true;
  return false;
}

export function detectLanguage(filePath: string): Language {
  const ext = getExtension(filePath);
  switch (ext) {
    case 'ts':
    case 'mts':
    case 'cts':
      return 'ts';
    case 'tsx':
      return 'tsx';
    case 'js':
    case 'mjs':
    case 'cjs':
      return 'js';
    case 'jsx':
      return 'jsx';
    case 'py':
      return 'py';
    case 'go':
      return 'go';
    case 'rs':
      return 'rs';
    case 'kt':
    case 'kts':
      return 'kt';
    case 'java':
      return 'java';
    case 'swift':
      return 'swift';
    default:
      return 'other';
  }
}

export function isSupportedSourceFile(filePath: string): boolean {
  if (shouldIgnorePath(filePath)) return false;
  if (/\.gradle\.kts$/i.test(filePath)) return false;
  return detectLanguage(filePath) !== 'other';
}

const CONFIG_FILENAMES = new Set([
  'tsconfig.json',
  'jsconfig.json',
  'go.mod',
  'cargo.toml',
  'package.json',
  'build.gradle',
  'build.gradle.kts',
  'libs.versions.toml',
  'pyproject.toml',
  'requirements.txt',
  'package.swift',
  'tauri.conf.json',
  'dockerfile',
]);

export function isConfigFile(filePath: string): boolean {
  const base = filePath.slice(filePath.lastIndexOf('/') + 1).toLowerCase();
  return CONFIG_FILENAMES.has(base);
}

export function isTestFile(filePath: string): boolean {
  const norm = filePath.toLowerCase();
  const base = norm.slice(norm.lastIndexOf('/') + 1);
  return (
    norm.includes('/__tests__/') ||
    norm.includes('/tests/') ||
    norm.includes('/test/') ||
    norm.includes('/androidtest/') ||
    norm.startsWith('tests/') ||
    /\.(test|spec)\.[a-z0-9]+$/.test(base) ||
    /^test_.*\.py$/.test(base) ||
    /_test\.(py|go|rs)$/.test(base) ||
    /(?:test|tests|spec)\.(kt|java|swift)$/.test(base)
  );
}

/**
 * Strips comments while preserving line count and string literals (approximate but fast & safe).
 */
function stripCommentsPreservingLines(code: string, style: 'c' | 'py'): string {
  const out: string[] = [];
  let i = 0;
  const len = code.length;
  let inString: string | null = null;
  let inTriple = false;

  while (i < len) {
    const ch = code[i];
    const next = code[i + 1];

    if (inString) {
      out.push(ch);
      if (ch === '\\' && i + 1 < len) {
        out.push(code[i + 1]);
        i += 2;
        continue;
      }
      if (inTriple) {
        if (code.slice(i, i + 3) === inString) {
          out.push(code[i + 1], code[i + 2]);
          i += 3;
          inString = null;
          inTriple = false;
          continue;
        }
      } else if (ch === inString) {
        inString = null;
      }
      i++;
      continue;
    }

    if (style === 'c') {
      if (ch === '/' && next === '/') {
        while (i < len && code[i] !== '\n') i++;
        continue;
      }
      if (ch === '/' && next === '*') {
        i += 2;
        while (i < len && !(code[i] === '*' && code[i + 1] === '/')) {
          if (code[i] === '\n') out.push('\n');
          i++;
        }
        i += 2;
        continue;
      }
      if (ch === '"' || ch === "'" || ch === '`') {
        inString = ch;
        out.push(ch);
        i++;
        continue;
      }
    } else {
      if (ch === '#') {
        while (i < len && code[i] !== '\n') i++;
        continue;
      }
      if (ch === '"' || ch === "'") {
        const tri = code.slice(i, i + 3);
        if (tri === '"""' || tri === "'''") {
          inString = tri;
          inTriple = true;
          out.push(tri);
          i += 3;
          continue;
        }
        inString = ch;
        out.push(ch);
        i++;
        continue;
      }
    }

    out.push(ch);
    i++;
  }

  return out.join('');
}

function lineNumberAt(text: string, index: number): number {
  let line = 1;
  for (let i = 0; i < index && i < text.length; i++) {
    if (text.charCodeAt(i) === 10) line++;
  }
  return line;
}

export function parseImports(file: SourceFile): ParsedImport[] {
  const lang = detectLanguage(file.path);
  const results: ParsedImport[] = [];
  if (lang === 'other') return results;

  if (lang === 'ts' || lang === 'tsx' || lang === 'js' || lang === 'jsx') {
    const clean = stripCommentsPreservingLines(file.content, 'c');
    const seen = new Set<string>();
    const push = (specifier: string, index: number) => {
      const spec = specifier.trim();
      if (!spec) return;
      const line = lineNumberAt(clean, index);
      const key = `${line}:${spec}`;
      if (!seen.has(key)) {
        seen.add(key);
        results.push({ specifier: spec, line });
      }
    };

    const patterns = [
      // import ... from 'spec' or export ... from 'spec' (handles multiline imports)
      /\b(?:import|export)\s+(?:type\s+)?(?:[\s\S]*?\s+from\s+)?['"]([^'"]+)['"]/g,
      // require('spec')
      /\brequire\s*\(\s*['"]([^'"]+)['"]\s*\)/g,
      // dynamic import('spec')
      /\bimport\s*\(\s*['"]([^'"]+)['"]\s*\)/g,
    ];

    for (const re of patterns) {
      re.lastIndex = 0;
      let match: RegExpExecArray | null;
      while ((match = re.exec(clean)) !== null) {
        // Avoid matching `import` inside a larger expression for the first pattern if it wasn't a statement start
        if (re === patterns[0]) {
          const prevChar = match.index > 0 ? clean[match.index - 1] : '\n';
          if (/[a-zA-Z0-9_$.]/.test(prevChar)) continue;
          // Guard against side-effect regex overmatching `export const x = 'foo'`
          const matchedText = match[0];
          const isFromForm = /\sfrom\s+['"]/.test(matchedText);
          const isSideEffect = /^import\s+['"]/.test(matchedText);
          if (!isFromForm && !isSideEffect) continue;
        }
        push(match[1], match.index);
      }
    }
    return results.sort((a, b) => a.line - b.line);
  }

  if (lang === 'py') {
    const clean = stripCommentsPreservingLines(file.content, 'py');
    const lines = clean.split('\n');
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      const fromMatch = line.match(/^\s*from\s+(\.*[\w.]*)\s+import\s+([^\n#]+)/);
      if (fromMatch) {
        const mod = fromMatch[1].trim();
        const imported = fromMatch[2].trim();
        // If `from . import foo, bar`, emit `.foo` and `.bar` as well as `.`
        if (/^\.+$/.test(mod)) {
          const names = imported
            .replace(/[()]/g, '')
            .split(',')
            .map((s) => s.trim().split(/\s+as\s+/)[0].trim())
            .filter((s) => s && s !== '*');
          for (const name of names) {
            results.push({ specifier: `${mod}${name}`, line: i + 1 });
          }
        } else if (mod) {
          results.push({ specifier: mod, line: i + 1 });
        }
        continue;
      }

      const impMatch = line.match(/^\s*import\s+([\w.,\s]+)/);
      if (impMatch) {
        const items = impMatch[1]
          .split(',')
          .map((s) => s.trim().split(/\s+as\s+/)[0].trim())
          .filter(Boolean);
        for (const item of items) {
          if (/^[\w.]+$/.test(item)) {
            results.push({ specifier: item, line: i + 1 });
          }
        }
      }
    }
    return results;
  }

  if (lang === 'go') {
    const clean = stripCommentsPreservingLines(file.content, 'c');
    // Block imports: import ( ... )
    const blockRe = /\bimport\s*\(([\s\S]*?)\)/g;
    let m: RegExpExecArray | null;
    while ((m = blockRe.exec(clean)) !== null) {
      const bodyStart = m.index + m[0].indexOf('(') + 1;
      const body = m[1];
      const strRe = /"([^"]+)"/g;
      let sm: RegExpExecArray | null;
      while ((sm = strRe.exec(body)) !== null) {
        results.push({
          specifier: sm[1],
          line: lineNumberAt(clean, bodyStart + sm.index),
        });
      }
    }
    // Single imports: import [alias] "pkg"
    const singleRe = /^\s*import\s+(?:[.\w_]+\s+)?"([^"]+)"/gm;
    while ((m = singleRe.exec(clean)) !== null) {
      results.push({
        specifier: m[1],
        line: lineNumberAt(clean, m.index),
      });
    }
    return results.sort((a, b) => a.line - b.line);
  }

  if (lang === 'rs') {
    const clean = stripCommentsPreservingLines(file.content, 'c');
    const lines = clean.split('\n');
    for (let i = 0; i < lines.length; i++) {
      const modMatch = lines[i].match(/^\s*(?:pub(?:\([^)]*\))?\s+)?mod\s+([a-zA-Z_]\w*)\s*;/);
      if (modMatch) {
        results.push({ specifier: modMatch[1], line: i + 1, kind: 'mod' });
      }
    }

    // Match single-line & multiline `use` statements (including workspace/external crates)
    const useRe = /(?:^|\n|;)[ \t]*(?:pub(?:\([^)]*\))?\s+)?use\s+([a-zA-Z_][\s\S]*?);/g;
    let um: RegExpExecArray | null;
    while ((um = useRe.exec(clean)) !== null) {
      const useOffset = um.index + um[0].indexOf('use');
      const line = lineNumberAt(clean, useOffset);
      const expr = um[1].replace(/\s+/g, ' ').trim();
      const brace = expr.match(/^(.*?)::\s*\{([\s\S]*)\}$/);
      if (brace) {
        const base = brace[1].replace(/\s+/g, '').trim();
        const items = brace[2]
          .split(',')
          .map((s) => s.replace(/\s+/g, ' ').trim().split(/\s+as\s+/)[0].trim())
          .filter((s) => s && s !== '*' && s !== 'self');
        for (const item of items) {
          results.push({ specifier: `${base}::${item.replace(/\s+/g, '')}`, line, kind: 'use' });
        }
        if (items.length === 0 && base) {
          results.push({ specifier: base, line, kind: 'use' });
        }
      } else {
        const cleaned = expr.split(/\s+as\s+/)[0].replace(/\s+/g, '').trim();
        if (cleaned) results.push({ specifier: cleaned, line, kind: 'use' });
      }
    }

    return results.sort((a, b) => a.line - b.line);
  }

  if (lang === 'kt' || lang === 'java') {
    const clean = stripCommentsPreservingLines(file.content, 'c');
    const lines = clean.split('\n');
    for (let i = 0; i < lines.length; i++) {
      const m = lines[i].match(/^\s*import\s+(?:static\s+)?([a-zA-Z0-9_.*]+)\s*(?:;|as\s+[A-Za-z_]\w*)?/);
      if (m) {
        results.push({ specifier: m[1].trim(), line: i + 1 });
      }
    }
    return results;
  }

  if (lang === 'swift') {
    const clean = stripCommentsPreservingLines(file.content, 'c');
    const lines = clean.split('\n');
    for (let i = 0; i < lines.length; i++) {
      const m = lines[i].match(
        /^\s*(?:@[\w()]+\s+)*import\s+(?:(?:typealias|struct|class|enum|protocol|let|var|func)\s+)?([a-zA-Z0-9_.]+)/
      );
      if (m) {
        results.push({ specifier: m[1].trim(), line: i + 1 });
      }
    }
    return results;
  }

  return results;
}

function stripJsonComments(raw: string): string {
  return raw
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/^\s*\/\/.*$/gm, '')
    .replace(/,\s*([}\]])/g, '$1');
}

export function buildAliasMap(files: SourceFile[]): {
  aliases: AliasRule[];
  goModule: string | null;
} {
  const aliases: AliasRule[] = [];
  let goModule: string | null = null;

  for (const file of files) {
    const base = file.path.slice(file.path.lastIndexOf('/') + 1).toLowerCase();
    if (base === 'tsconfig.json' || base === 'jsconfig.json') {
      try {
        const parsed = JSON.parse(stripJsonComments(file.content)) as {
          compilerOptions?: { baseUrl?: string; paths?: Record<string, string[]> };
        };
        const paths = parsed.compilerOptions?.paths;
        const baseUrl = parsed.compilerOptions?.baseUrl ?? '.';
        const configDir = dirname(file.path);
        if (paths && typeof paths === 'object') {
          for (const [pattern, targetList] of Object.entries(paths)) {
            if (!Array.isArray(targetList)) continue;
            const prefix = pattern.replace(/\*$/, '');
            const targets = targetList.map((t) =>
              joinPath(joinPath(configDir, baseUrl), t.replace(/\*$/, ''))
            );
            aliases.push({ prefix, targets, baseDir: configDir });
          }
        }
      } catch {
        // Ignore malformed tsconfig
      }
    } else if (base === 'go.mod') {
      const m = file.content.match(/^\s*module\s+([^\s]+)/m);
      if (m) goModule = m[1].trim();
    }
  }

  // Sort longer prefixes first for accurate matching
  aliases.sort((a, b) => b.prefix.length - a.prefix.length);
  return { aliases, goModule };
}

export function createResolverContext(files: SourceFile[]): ResolverContext {
  const fileSet = new Set<string>();
  const srcRootSet = new Set<string>();
  const jvmSymbolMap = new Map<string, string>();
  const rustCrateMap = new Map<string, string>();

  const jvmDeclRe =
    /^(?:(?:public|private|protected|internal|abstract|open|final|data|sealed|enum|value|annotation|inline|suspend|static)\s+)*(?:class|interface|object|typealias|fun|record)\s+(?:<[^>]+>\s*)?(?:[A-Za-z0-9_?<>.*]+\.)?([A-Za-z_]\w*)/gm;

  for (const f of files) {
    const norm = normalizePath(f.path);
    fileSet.add(norm);
    const parts = norm.split('/');
    for (let i = 0; i < parts.length - 1; i++) {
      if (parts[i] === 'src') {
        srcRootSet.add(parts.slice(0, i + 1).join('/'));
      }
    }

    const lang = detectLanguage(norm);
    if (lang === 'kt' || lang === 'java') {
      const pkgMatch = f.content.match(/^\s*package\s+([a-zA-Z0-9_.]+)/m);
      if (pkgMatch) {
        const pkg = pkgMatch[1].trim();
        const fileName = parts[parts.length - 1];
        const stem = fileName.replace(/\.(kt|kts|java)$/i, '');
        const stemKey = `${pkg}.${stem}`;
        if (!jvmSymbolMap.has(stemKey)) jvmSymbolMap.set(stemKey, norm);

        const clean = stripCommentsPreservingLines(f.content, 'c');
        jvmDeclRe.lastIndex = 0;
        let dm: RegExpExecArray | null;
        while ((dm = jvmDeclRe.exec(clean)) !== null) {
          const symKey = `${pkg}.${dm[1]}`;
          if (!jvmSymbolMap.has(symKey)) jvmSymbolMap.set(symKey, norm);
        }
      }
    }
  }

  // Populate Rust crate map from Cargo.toml [package] name
  for (const f of files) {
    const norm = normalizePath(f.path);
    if (norm.toLowerCase().endsWith('cargo.toml')) {
      const pkgSection = f.content.match(/\[package\]([\s\S]*?)(?:\n\[|$)/);
      const nameMatch = pkgSection?.[1].match(/^\s*name\s*=\s*"([^"]+)"/m);
      if (nameMatch) {
        const crateName = nameMatch[1].trim().replace(/-/g, '_');
        const srcDir = joinPath(dirname(norm), 'src');
        if (fileSet.has(joinPath(srcDir, 'lib.rs')) || fileSet.has(joinPath(srcDir, 'main.rs'))) {
          rustCrateMap.set(crateName, srcDir);
        }
      }
    }
  }

  // Infer crate names from .../src/lib.rs or .../src/main.rs if Cargo.toml wasn't present
  for (const norm of fileSet) {
    if (norm.endsWith('/src/lib.rs') || norm.endsWith('/src/main.rs')) {
      const srcDir = dirname(norm);
      const crateDir = dirname(srcDir);
      const folder = crateDir.slice(crateDir.lastIndexOf('/') + 1);
      if (folder) {
        const crateName = folder.replace(/-/g, '_');
        if (!rustCrateMap.has(crateName)) {
          rustCrateMap.set(crateName, srcDir);
        }
      }
    }
  }

  const { aliases, goModule } = buildAliasMap(files);
  return {
    fileSet,
    aliases,
    goModule,
    srcRoots: Array.from(srcRootSet),
    jvmSymbolMap,
    rustCrateMap,
  };
}

function tryJsTsCandidate(candidate: string, fileSet: Set<string>): string | null {
  const norm = normalizePath(candidate);
  if (fileSet.has(norm)) return norm;

  // Handle TS ESM imports ending in .js -> .ts/.tsx
  if (norm.endsWith('.js') || norm.endsWith('.jsx') || norm.endsWith('.mjs')) {
    const stem = norm.replace(/\.(js|jsx|mjs)$/, '');
    for (const ext of ['.ts', '.tsx', '.mts', '.js', '.jsx']) {
      const alt = `${stem}${ext}`;
      if (fileSet.has(alt)) return alt;
    }
  }

  for (const ext of JS_TS_EXTS) {
    const withExt = `${norm}${ext}`;
    if (fileSet.has(withExt)) return withExt;
  }

  for (const idx of INDEX_FILES) {
    const idxPath = `${norm}/${idx}`;
    if (fileSet.has(idxPath)) return idxPath;
  }

  return null;
}

function findNearestSrcRoot(sourcePath: string, srcRoots: string[]): string[] {
  const dir = dirname(sourcePath);
  const matched: string[] = [];
  for (const root of srcRoots) {
    const parent = dirname(root);
    if (!parent || dir === parent || dir.startsWith(`${parent}/`)) {
      matched.push(root);
    }
  }
  matched.sort((a, b) => b.length - a.length);
  return [...matched, ...srcRoots.filter((r) => !matched.includes(r))];
}

function findRustCrateRoot(sourcePath: string, fileSet: Set<string>): string {
  let dir = dirname(sourcePath);
  while (true) {
    if (fileSet.has(joinPath(dir, 'lib.rs')) || fileSet.has(joinPath(dir, 'main.rs'))) {
      return dir;
    }
    if (!dir) break;
    dir = dirname(dir);
  }
  const parts = sourcePath.split('/');
  const srcIdx = parts.lastIndexOf('src');
  if (srcIdx !== -1) return parts.slice(0, srcIdx + 1).join('/');
  return '';
}

function findGoFilesInDir(dir: string, sourcePath: string, fileSet: Set<string>): string | null {
  const prefix = dir ? `${dir}/` : '';
  const candidates: string[] = [];
  for (const f of fileSet) {
    if (f === sourcePath) continue;
    if (f.startsWith(prefix) && !f.slice(prefix.length).includes('/') && f.endsWith('.go')) {
      if (!f.endsWith('_test.go')) candidates.push(f);
    }
  }
  if (candidates.length === 0) return null;
  candidates.sort();
  return candidates[0];
}

export function resolveImport(
  sourcePath: string,
  specifier: string,
  ctx: ResolverContext,
  kind?: 'mod' | 'use'
): string | null {
  const normSource = normalizePath(sourcePath);
  const lang = detectLanguage(normSource);
  const srcDir = dirname(normSource);

  if (lang === 'ts' || lang === 'tsx' || lang === 'js' || lang === 'jsx') {
    // Strip query strings like `?raw` or `?url`
    const spec = specifier.split('?')[0].split('#')[0];
    if (!spec) return null;

    if (spec.startsWith('./') || spec.startsWith('../') || spec === '.' || spec === '..') {
      return tryJsTsCandidate(joinPath(srcDir, spec), ctx.fileSet);
    }

    // Check tsconfig / jsconfig aliases (prefer nearest config dir)
    const matchingAliases = ctx.aliases
      .filter((a) => spec.startsWith(a.prefix))
      .sort((a, b) => {
        const aInScope = !a.baseDir || normSource.startsWith(`${a.baseDir}/`) ? 1 : 0;
        const bInScope = !b.baseDir || normSource.startsWith(`${b.baseDir}/`) ? 1 : 0;
        if (aInScope !== bInScope) return bInScope - aInScope;
        return b.prefix.length - a.prefix.length;
      });

    for (const rule of matchingAliases) {
      const rest = spec.slice(rule.prefix.length);
      for (const target of rule.targets) {
        const found = tryJsTsCandidate(joinPath(target, rest), ctx.fileSet);
        if (found) return found;
      }
    }

    // Default `@/` and `~/` aliases -> nearest `src/` or repo root
    if (spec.startsWith('@/') || spec.startsWith('~/')) {
      const rest = spec.slice(2);
      const roots = findNearestSrcRoot(normSource, ctx.srcRoots);
      for (const root of roots) {
        const found = tryJsTsCandidate(joinPath(root, rest), ctx.fileSet);
        if (found) return found;
      }
      const rootFallback = tryJsTsCandidate(rest, ctx.fileSet);
      if (rootFallback) return rootFallback;
    }

    return null;
  }

  if (lang === 'py') {
    if (specifier.startsWith('.')) {
      const dotsMatch = specifier.match(/^(\.+)(.*)$/);
      if (!dotsMatch) return null;
      const dots = dotsMatch[1].length;
      const rest = dotsMatch[2].replace(/\./g, '/');
      let base = srcDir;
      for (let i = 1; i < dots; i++) base = dirname(base);
      const target = rest ? joinPath(base, rest) : base;
      const pyFile = `${target}.py`;
      if (ctx.fileSet.has(pyFile)) return pyFile;
      const initFile = joinPath(target, '__init__.py');
      if (ctx.fileSet.has(initFile)) return initFile;
      return null;
    }

    const relPath = specifier.replace(/\./g, '/');
    const candidates = [relPath];
    // Also try walking up parent directories (supports `services/api/app/...` layouts)
    let dir = srcDir;
    while (dir) {
      candidates.push(joinPath(dir, relPath));
      dir = dirname(dir);
    }

    for (const cand of candidates) {
      if (ctx.fileSet.has(`${cand}.py`)) return `${cand}.py`;
      if (ctx.fileSet.has(joinPath(cand, '__init__.py'))) return joinPath(cand, '__init__.py');
      // Try dropping the final symbol (e.g., `from pkg.mod import func` or `import pkg.sub`)
      const parent = dirname(cand);
      if (parent && parent !== '.') {
        if (ctx.fileSet.has(`${parent}.py`)) return `${parent}.py`;
      }
    }
    return null;
  }

  if (lang === 'go') {
    if (ctx.goModule && (specifier === ctx.goModule || specifier.startsWith(`${ctx.goModule}/`))) {
      const sub = specifier.slice(ctx.goModule.length).replace(/^\//, '');
      // Try repo root first, then alongside go.mod directories
      const hit = findGoFilesInDir(sub, normSource, ctx.fileSet);
      if (hit) return hit;
      for (const f of ctx.fileSet) {
        if (f.endsWith('/go.mod')) {
          const modDir = dirname(f);
          const nestedHit = findGoFilesInDir(joinPath(modDir, sub), normSource, ctx.fileSet);
          if (nestedHit) return nestedHit;
        }
      }
    }
    // Fallback: match package suffix directory inside repo
    const cleanSpec = specifier.replace(/^\.\//, '');
    if (cleanSpec.includes('/') || cleanSpec.startsWith('.')) {
      const parts = cleanSpec.split('/').filter(Boolean);
      const lastTwo = parts.slice(-2).join('/');
      for (const f of ctx.fileSet) {
        if (!f.endsWith('.go') || f.endsWith('_test.go') || f === normSource) continue;
        const d = dirname(f);
        if (d === cleanSpec || d.endsWith(`/${cleanSpec}`) || (lastTwo && d.endsWith(`/${lastTwo}`))) {
          return f;
        }
      }
    }
    return null;
  }

  if (lang === 'rs') {
    if (kind === 'mod') {
      const direct = joinPath(srcDir, `${specifier}.rs`);
      if (ctx.fileSet.has(direct)) return direct;
      const modRs = joinPath(srcDir, `${specifier}/mod.rs`);
      if (ctx.fileSet.has(modRs)) return modRs;
      return null;
    }

    const segments = specifier.split('::').filter(Boolean);
    if (segments.length === 0) return null;
    let baseDir = findRustCrateRoot(normSource, ctx.fileSet);
    let idx = 0;
    let isExternalWorkspaceCrate = false;
    if (segments[0] === 'crate') {
      idx = 1;
    } else if (segments[0] === 'self') {
      baseDir = srcDir;
      idx = 1;
    } else if (segments[0] === 'super') {
      baseDir = dirname(srcDir);
      idx = 1;
      while (segments[idx] === 'super') {
        baseDir = dirname(baseDir);
        idx++;
      }
    } else if (ctx.rustCrateMap.has(segments[0])) {
      baseDir = ctx.rustCrateMap.get(segments[0])!;
      idx = 1;
      isExternalWorkspaceCrate = true;
    } else {
      return null;
    }

    const rest = segments.slice(idx);
    // Try longest matching prefix down to 1 segment (since trailing segment may be a type/fn)
    for (let len = rest.length; len >= 1; len--) {
      const sub = rest.slice(0, len).join('/');
      const rsFile = joinPath(baseDir, `${sub}.rs`);
      if (ctx.fileSet.has(rsFile) && rsFile !== normSource) return rsFile;
      const modRs = joinPath(baseDir, `${sub}/mod.rs`);
      if (ctx.fileSet.has(modRs) && modRs !== normSource) return modRs;
    }
    if (isExternalWorkspaceCrate) {
      const libRs = joinPath(baseDir, 'lib.rs');
      if (ctx.fileSet.has(libRs) && libRs !== normSource) return libRs;
      const mainRs = joinPath(baseDir, 'main.rs');
      if (ctx.fileSet.has(mainRs) && mainRs !== normSource) return mainRs;
    }
    return null;
  }

  if (lang === 'kt' || lang === 'java') {
    if (!specifier || specifier.endsWith('.*')) return null;
    let candidate = specifier;
    while (candidate.includes('.')) {
      const hit = ctx.jvmSymbolMap.get(candidate);
      if (hit && hit !== normSource) return hit;
      const lastDot = candidate.lastIndexOf('.');
      if (lastDot <= 0) break;
      candidate = candidate.slice(0, lastDot);
    }
    return null;
  }

  return null;
}
