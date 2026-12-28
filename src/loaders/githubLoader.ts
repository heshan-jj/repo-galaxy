import { isConfigFile, isSupportedSourceFile, normalizePath } from '../engine/parser';
import type { SourceFile } from '../engine/types';
import type { LoadedRepo, LoadProgress } from './localLoader';

const MAX_FILE_BYTES = 512 * 1024;
const MAX_FILES = 1500;
const CONCURRENCY = 8;

export interface ParsedGitHubTarget {
  owner: string;
  repo: string;
  branch?: string;
}

export function parseGitHubInput(raw: string): ParsedGitHubTarget {
  const input = raw.trim().replace(/\.git$/i, '').replace(/\/+$/, '');
  if (!input) throw new Error('Enter a GitHub URL or owner/repo.');

  // Full URL: https://github.com/owner/repo(/tree/branch)?
  const urlMatch = input.match(/^https?:\/\/github\.com\/([^/\s]+)\/([^/\s]+)(?:\/tree\/(.+))?$/i);
  if (urlMatch) {
    return {
      owner: urlMatch[1],
      repo: urlMatch[2],
      branch: urlMatch[3] || undefined,
    };
  }

  // Shorthand: owner/repo or owner/repo@branch
  const shortMatch = input.match(/^([a-zA-Z0-9_.-]+)\/([a-zA-Z0-9_.-]+)(?:@(.+))?$/);
  if (shortMatch) {
    return {
      owner: shortMatch[1],
      repo: shortMatch[2],
      branch: shortMatch[3] || undefined,
    };
  }

  throw new Error('Use "owner/repo" or "https://github.com/owner/repo".');
}

interface GitTreeEntry {
  path: string;
  type: 'blob' | 'tree' | 'commit';
  sha: string;
  size?: number;
}

export async function loadFromGitHub(
  input: string,
  options: {
    token?: string;
    signal?: AbortSignal;
    onProgress?: (progress: LoadProgress) => void;
  } = {}
): Promise<LoadedRepo> {
  const { owner, repo, branch: requestedBranch } = parseGitHubInput(input);
  const { token, signal, onProgress } = options;

  const apiHeaders: Record<string, string> = {
    Accept: 'application/vnd.github+json',
  };
  if (token?.trim()) {
    apiHeaders.Authorization = `Bearer ${token.trim()}`;
  }

  const checkRateLimit = (res: Response) => {
    if (res.status === 403 && res.headers.get('x-ratelimit-remaining') === '0') {
      throw new Error(
        'GitHub API rate limit exceeded. Add a Personal Access Token or drop a local folder.'
      );
    }
  };

  // 1. Resolve default branch if omitted
  let branch = requestedBranch;
  if (!branch) {
    onProgress?.({ phase: `Fetching metadata for ${owner}/${repo}`, current: 0, total: 1 });
    const metaRes = await fetch(`https://api.github.com/repos/${owner}/${repo}`, {
      headers: apiHeaders,
      signal,
    });
    checkRateLimit(metaRes);
    if (!metaRes.ok) {
      if (metaRes.status === 404) {
        throw new Error(`Repository "${owner}/${repo}" not found or private.`);
      }
      throw new Error(`GitHub API error (${metaRes.status}).`);
    }
    const meta = (await metaRes.json()) as { default_branch: string };
    branch = meta.default_branch;
  }

  // 2. Fetch full file tree in a single Git Trees API call
  onProgress?.({ phase: `Fetching file tree (${branch})`, current: 0, total: 1 });
  const treeRes = await fetch(
    `https://api.github.com/repos/${owner}/${repo}/git/trees/${encodeURIComponent(branch)}?recursive=1`,
    { headers: apiHeaders, signal }
  );
  checkRateLimit(treeRes);
  if (!treeRes.ok) {
    throw new Error(`Failed to fetch file tree (${treeRes.status}).`);
  }

  const treeJson = (await treeRes.json()) as { tree: GitTreeEntry[]; truncated?: boolean };
  const candidates = treeJson.tree.filter((entry) => {
    if (entry.type !== 'blob') return false;
    if ((entry.size ?? 0) > MAX_FILE_BYTES) return false;
    const norm = normalizePath(entry.path);
    return isSupportedSourceFile(norm) || isConfigFile(norm);
  });

  if (candidates.length === 0) {
    throw new Error(
      'No supported source files (JS/TS, Python, Go, Rust, Kotlin, Java, Swift) found in this repo.'
    );
  }

  const truncated = Boolean(treeJson.truncated) || candidates.length > MAX_FILES;
  const targets = candidates.slice(0, MAX_FILES);
  const files: SourceFile[] = [];
  let completed = 0;
  let nextIdx = 0;

  onProgress?.({ phase: 'Downloading source files', current: 0, total: targets.length });

  const worker = async () => {
    while (true) {
      if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');
      const idx = nextIdx++;
      if (idx >= targets.length) break;
      const item = targets[idx];
      try {
        let content: string | null = null;
        if (token?.trim()) {
          const res = await fetch(
            `https://api.github.com/repos/${owner}/${repo}/git/blobs/${item.sha}`,
            {
              headers: {
                Authorization: `Bearer ${token.trim()}`,
                Accept: 'application/vnd.github.raw+json',
              },
              signal,
            }
          );
          if (res.ok) content = await res.text();
        } else {
          const encodedPath = item.path
            .split('/')
            .map((seg) => encodeURIComponent(seg))
            .join('/');
          const rawUrl = `https://raw.githubusercontent.com/${owner}/${repo}/${encodeURIComponent(branch!)}/${encodedPath}`;
          const res = await fetch(rawUrl, { signal });
          if (res.ok) content = await res.text();
        }
        if (content !== null && !content.includes('\0')) {
          files.push({
            path: normalizePath(item.path),
            content,
            size: item.size ?? content.length,
          });
        }
      } catch (err) {
        if ((err as Error).name === 'AbortError') throw err;
        // Skip individual failed files gracefully
      } finally {
        completed++;
        if (completed % 4 === 0 || completed === targets.length) {
          onProgress?.({
            phase: `Fetching files (${completed}/${targets.length})`,
            current: completed,
            total: targets.length,
          });
        }
      }
    }
  };

  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, targets.length) }, () => worker()));

  return {
    name: `${owner}/${repo}`,
    source: 'github',
    files,
    truncated,
    meta: `${branch} · ${files.length} files`,
  };
}
