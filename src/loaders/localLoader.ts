import { isConfigFile, isSupportedSourceFile, normalizePath } from '../engine/parser';
import type { SourceFile } from '../engine/types';

const MAX_FILE_BYTES = 512 * 1024;
const MAX_FILES = 1500;

export interface LoadedRepo {
  name: string;
  source: 'demo' | 'local' | 'github';
  files: SourceFile[];
  truncated?: boolean;
  meta?: string;
}

export interface LoadProgress {
  phase: string;
  current: number;
  total: number;
}

function shouldKeep(path: string, size: number): boolean {
  if (size > MAX_FILE_BYTES) return false;
  return isSupportedSourceFile(path) || isConfigFile(path);
}

function stripRootFolder(paths: string[]): string[] {
  if (paths.length === 0) return paths;
  const firstSlash = paths[0].indexOf('/');
  if (firstSlash === -1) return paths;
  const rootPrefix = paths[0].slice(0, firstSlash + 1);
  if (paths.every((p) => p.startsWith(rootPrefix))) {
    return paths.map((p) => p.slice(rootPrefix.length));
  }
  return paths;
}

async function readTextFile(file: File): Promise<string | null> {
  try {
    const buffer = await file.arrayBuffer();
    const bytes = new Uint8Array(buffer);
    // Quick binary check: look for NUL bytes in first 2KB
    const sample = Math.min(bytes.length, 2048);
    for (let i = 0; i < sample; i++) {
      if (bytes[i] === 0) return null;
    }
    return new TextDecoder('utf-8', { fatal: false }).decode(bytes);
  } catch {
    return null;
  }
}

export async function loadFromFileList(
  fileList: FileList,
  onProgress?: (progress: LoadProgress) => void
): Promise<LoadedRepo> {
  const candidates: Array<{ file: File; rawPath: string }> = [];
  let folderName = 'local-repo';

  for (let i = 0; i < fileList.length; i++) {
    const file = fileList[i];
    const rel = normalizePath((file as File & { webkitRelativePath?: string }).webkitRelativePath || file.name);
    if (i === 0 && rel.includes('/')) {
      folderName = rel.split('/')[0];
    }
    if (shouldKeep(rel, file.size)) {
      candidates.push({ file, rawPath: rel });
    }
  }

  const truncated = candidates.length > MAX_FILES;
  const limited = candidates.slice(0, MAX_FILES);
  const cleanPaths = stripRootFolder(limited.map((c) => c.rawPath));
  const files: SourceFile[] = [];

  for (let i = 0; i < limited.length; i++) {
    if (i % 15 === 0 || i === limited.length - 1) {
      onProgress?.({ phase: 'Reading local files', current: i + 1, total: limited.length });
    }
    const content = await readTextFile(limited[i].file);
    if (content === null) continue;
    files.push({ path: cleanPaths[i], content, size: limited[i].file.size });
  }

  return {
    name: folderName,
    source: 'local',
    files,
    truncated,
    meta: `${files.length} files`,
  };
}

interface FsEntry {
  isFile: boolean;
  isDirectory: boolean;
  name: string;
  fullPath: string;
  file?: (cb: (f: File) => void, err?: (e: DOMException) => void) => void;
  createReader?: () => { readEntries: (cb: (entries: FsEntry[]) => void, err?: (e: DOMException) => void) => void };
}

function readAllDirectoryEntries(entry: FsEntry): Promise<FsEntry[]> {
  return new Promise((resolve) => {
    if (!entry.createReader) {
      resolve([]);
      return;
    }
    const reader = entry.createReader();
    const collected: FsEntry[] = [];
    const readBatch = () => {
      reader.readEntries(
        (batch) => {
          if (batch.length === 0) {
            resolve(collected);
          } else {
            collected.push(...batch);
            readBatch();
          }
        },
        () => resolve(collected)
      );
    };
    readBatch();
  });
}

function entryToFile(entry: FsEntry): Promise<File | null> {
  return new Promise((resolve) => {
    if (!entry.file) {
      resolve(null);
      return;
    }
    entry.file(
      (f) => resolve(f),
      () => resolve(null)
    );
  });
}

export async function loadFromDataTransfer(
  dataTransfer: DataTransfer,
  onProgress?: (progress: LoadProgress) => void
): Promise<LoadedRepo> {
  // MUST synchronously capture webkitGetAsEntry() before any await!
  const rootEntries: FsEntry[] = [];
  const items = dataTransfer.items;
  if (items) {
    for (let i = 0; i < items.length; i++) {
      const item = items[i] as DataTransferItem & { webkitGetAsEntry?: () => FsEntry | null };
      const entry = item.webkitGetAsEntry?.();
      if (entry) rootEntries.push(entry);
    }
  }

  const folderName =
    rootEntries.length === 1 && rootEntries[0].isDirectory ? rootEntries[0].name : 'dropped-folder';

  const fileEntries: Array<{ entry: FsEntry; path: string }> = [];
  const ignoredSegs = new Set([
    'node_modules', '.git', 'dist', 'build', '.next', 'venv', '.venv', '__pycache__', 'target', 'vendor',
  ]);

  async function walk(entry: FsEntry, prefix: string) {
    if (fileEntries.length >= MAX_FILES * 2) return;
    if (entry.isDirectory) {
      if (ignoredSegs.has(entry.name)) return;
      const children = await readAllDirectoryEntries(entry);
      const nextPrefix = prefix ? `${prefix}/${entry.name}` : entry.name;
      for (const child of children) {
        await walk(child, nextPrefix);
      }
    } else if (entry.isFile) {
      const rel = normalizePath(prefix ? `${prefix}/${entry.name}` : entry.name);
      if (isSupportedSourceFile(rel) || isConfigFile(rel)) {
        fileEntries.push({ entry, path: rel });
      }
    }
  }

  onProgress?.({ phase: 'Scanning dropped folder', current: 0, total: 1 });
  for (const entry of rootEntries) {
    await walk(entry, '');
  }

  const truncated = fileEntries.length > MAX_FILES;
  const limited = fileEntries.slice(0, MAX_FILES);
  const cleanPaths = stripRootFolder(limited.map((e) => e.path));
  const files: SourceFile[] = [];

  for (let i = 0; i < limited.length; i++) {
    if (i % 15 === 0 || i === limited.length - 1) {
      onProgress?.({ phase: 'Reading files', current: i + 1, total: limited.length });
    }
    const f = await entryToFile(limited[i].entry);
    if (!f || !shouldKeep(limited[i].path, f.size)) continue;
    const content = await readTextFile(f);
    if (content === null) continue;
    files.push({ path: cleanPaths[i], content, size: f.size });
  }

  return {
    name: folderName,
    source: 'local',
    files,
    truncated,
    meta: `${files.length} files`,
  };
}
