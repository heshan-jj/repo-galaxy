import {
  createResolverContext,
  detectLanguage,
  dirname,
  getExtension,
  isSupportedSourceFile,
  isTestFile,
  normalizePath,
  parseImports,
  resolveImport,
} from './parser';
import type { BlastRadiusResult, GraphData, GraphNode, ImportEdge, SourceFile } from './types';

function countLines(content: string): number {
  if (!content) return 0;
  let count = 1;
  for (let i = 0; i < content.length; i++) {
    if (content.charCodeAt(i) === 10) count++;
  }
  return count;
}

/**
 * Picks a meaningful architectural cluster name for topDir so Android/JVM repos
 * cluster by layer (`data`, `ui`, `presentation`, `domain`) instead of one `app` blob.
 */
export function computeClusterDir(filePath: string): string {
  const androidLayer = filePath.match(
    /^app\/src\/(?:main|debug)\/(?:java|kotlin)\/(?:[^/]+\/){3}([^/]+)\//
  );
  if (androidLayer) return androidLayer[1];
  if (/^app\/src\/(?:test|androidTest)\//i.test(filePath)) return 'tests';
  const workspacePkg = filePath.match(
    /^(?:crates|packages|apps|services|libs|modules)\/([^/]+)\//
  );
  if (workspacePkg) return workspacePkg[1];
  return filePath.includes('/') ? filePath.split('/')[0] : '(root)';
}

/**
 * Detects circular dependencies using Tarjan's Strongly Connected Components
 * and extracts representative simple cycle chains ([A, B, ..., A]) per SCC.
 */
export function detectCycles(
  nodeIds: string[],
  adjacency: Map<string, string[]>,
  maxCycles = 40
): string[][] {
  let index = 0;
  const indices = new Map<string, number>();
  const lowlink = new Map<string, number>();
  const onStack = new Set<string>();
  const stack: string[] = [];
  const sccs: string[][] = [];

  function strongConnect(v: string) {
    indices.set(v, index);
    lowlink.set(v, index);
    index++;
    stack.push(v);
    onStack.add(v);

    const neighbors = adjacency.get(v) ?? [];
    for (const w of neighbors) {
      if (!indices.has(w)) {
        strongConnect(w);
        lowlink.set(v, Math.min(lowlink.get(v)!, lowlink.get(w)!));
      } else if (onStack.has(w)) {
        lowlink.set(v, Math.min(lowlink.get(v)!, indices.get(w)!));
      }
    }

    if (lowlink.get(v) === indices.get(v)) {
      const scc: string[] = [];
      let w: string;
      do {
        w = stack.pop()!;
        onStack.delete(w);
        scc.push(w);
      } while (w !== v);
      if (scc.length > 1) {
        sccs.push(scc);
      } else if (scc.length === 1) {
        const only = scc[0];
        if ((adjacency.get(only) ?? []).includes(only)) {
          sccs.push(scc);
        }
      }
    }
  }

  for (const id of nodeIds) {
    if (!indices.has(id)) {
      strongConnect(id);
    }
  }

  const cycles: string[][] = [];
  const seenKeys = new Set<string>();

  const canonicalKey = (cycle: string[]): string => {
    const core = cycle.slice(0, -1);
    let minIdx = 0;
    for (let i = 1; i < core.length; i++) {
      if (core[i] < core[minIdx]) minIdx = i;
    }
    return [...core.slice(minIdx), ...core.slice(0, minIdx)].join('->');
  };

  for (const scc of sccs) {
    if (cycles.length >= maxCycles) break;
    if (scc.length === 1) {
      const self = scc[0];
      cycles.push([self, self]);
      continue;
    }
    const sccSet = new Set(scc);
    const ordered = [...scc].sort();

    // Find a shortest cycle starting at each node in the SCC (bounded to stay fast on dense SCCs)
    for (const start of ordered) {
      if (cycles.length >= maxCycles) break;
      const queue: string[][] = [];
      for (const next of adjacency.get(start) ?? []) {
        if (sccSet.has(next)) {
          if (next === start) {
            queue.push([start, start]);
            break;
          }
          queue.push([start, next]);
        }
      }
      const visited = new Set<string>();
      while (queue.length > 0) {
        const path = queue.shift()!;
        const last = path[path.length - 1];
        if (last === start && path.length > 1) {
          const key = canonicalKey(path);
          if (!seenKeys.has(key)) {
            seenKeys.add(key);
            cycles.push(path);
          }
          break;
        }
        if (path.length > 8) continue;
        for (const next of adjacency.get(last) ?? []) {
          if (!sccSet.has(next)) continue;
          if (next === start) {
            const found = [...path, start];
            const key = canonicalKey(found);
            if (!seenKeys.has(key)) {
              seenKeys.add(key);
              cycles.push(found);
            }
            queue.length = 0;
            break;
          }
          if (!path.includes(next) && !visited.has(next)) {
            visited.add(next);
            queue.push([...path, next]);
          }
        }
      }
      if (cycles.length >= 1 && scc.length <= 4 && cycles.some((c) => c.length - 1 === scc.length)) {
        break;
      }
    }
  }

  return cycles;
}

export function buildGraph(files: SourceFile[]): GraphData {
  const sourceFiles = files
    .map((f) => ({ ...f, path: normalizePath(f.path) }))
    .filter((f) => isSupportedSourceFile(f.path));

  const ctx = createResolverContext(files);
  const nodeMap: Record<string, GraphNode> = {};
  const edges: ImportEdge[] = [];
  const edgeKeys = new Set<string>();
  const adjacency = new Map<string, string[]>();
  const reverseAdj = new Map<string, string[]>();
  const languages: Record<string, number> = {};
  const topDirSet = new Set<string>();
  let totalLoc = 0;

  for (const file of sourceFiles) {
    const dir = dirname(file.path);
    const topDir = computeClusterDir(file.path);
    const ext = getExtension(file.path);
    const language = detectLanguage(file.path);
    const loc = countLines(file.content);
    totalLoc += loc;
    languages[language] = (languages[language] ?? 0) + 1;
    topDirSet.add(topDir);

    nodeMap[file.path] = {
      id: file.path,
      name: file.path.slice(file.path.lastIndexOf('/') + 1),
      path: file.path,
      dir: dir || '(root)',
      topDir,
      ext: ext ? `.${ext}` : '',
      language,
      loc,
      size: file.size,
      fanIn: 0,
      fanOut: 0,
      isTest: isTestFile(file.path),
      isOrphan: false,
      isGod: false,
      inCycle: false,
      importLines: [],
    };
    adjacency.set(file.path, []);
    reverseAdj.set(file.path, []);
  }

  for (const file of sourceFiles) {
    const node = nodeMap[file.path];
    const parsed = parseImports(file);
    const importLineSet = new Set<number>();

    for (const imp of parsed) {
      importLineSet.add(imp.line);
      const target = resolveImport(file.path, imp.specifier, ctx, imp.kind);
      if (!target || !nodeMap[target] || target === file.path) continue;
      const edgeKey = `${file.path}=>${target}`;
      if (edgeKeys.has(edgeKey)) continue;
      edgeKeys.add(edgeKey);
      edges.push({
        source: file.path,
        target,
        rawSpecifier: imp.specifier,
        line: imp.line,
      });
      adjacency.get(file.path)!.push(target);
      reverseAdj.get(target)!.push(file.path);
      node.fanOut++;
      nodeMap[target].fanIn++;
    }

    node.importLines = Array.from(importLineSet).sort((a, b) => a - b);
  }

  const nodeIds = Object.keys(nodeMap).sort();
  const cycles = detectCycles(nodeIds, adjacency);
  const cycleMemberSet = new Set<string>();
  for (const chain of cycles) {
    for (const id of chain) cycleMemberSet.add(id);
  }

  const orphans: string[] = [];
  for (const id of nodeIds) {
    const node = nodeMap[id];
    node.inCycle = cycleMemberSet.has(id);
    if (node.fanIn === 0 && node.fanOut === 0) {
      node.isOrphan = true;
      orphans.push(id);
    }
  }

  // God files: highest total coupling (fanIn + fanOut >= 4), top 8% capped at 5
  const ranked = nodeIds
    .map((id) => ({ id, deg: nodeMap[id].fanIn + nodeMap[id].fanOut, fanIn: nodeMap[id].fanIn }))
    .filter((item) => item.deg >= 4)
    .sort((a, b) => b.deg - a.deg || b.fanIn - a.fanIn);

  const maxGod = Math.min(5, Math.max(1, Math.ceil(nodeIds.length * 0.08)));
  const godFiles = ranked.slice(0, maxGod).map((r) => r.id);
  for (const id of godFiles) {
    nodeMap[id].isGod = true;
  }

  const nodes = nodeIds.map((id) => nodeMap[id]);

  return {
    nodes,
    edges,
    cycles,
    godFiles,
    orphans,
    nodeMap,
    stats: {
      totalFiles: nodes.length,
      totalEdges: edges.length,
      totalLoc,
      cycleCount: cycles.length,
      godCount: godFiles.length,
      orphanCount: orphans.length,
      languages,
      topDirs: Array.from(topDirSet).sort(),
    },
  };
}

/**
 * Computes Blast-Radius via BFS from originId:
 * - upstream: nodes that origin imports (direct & transitive) with minimum hop depth
 * - downstream: nodes that depend on origin (direct & transitive) with minimum hop depth
 */
export function computeBlastRadius(graph: GraphData, originId: string): BlastRadiusResult {
  const upstream = new Map<string, number>();
  const downstream = new Map<string, number>();

  if (!graph.nodeMap[originId]) {
    return {
      origin: originId,
      upstream,
      downstream,
      impactCount: 0,
      impactPercent: 0,
      maxDownstreamDepth: 0,
    };
  }

  const forward = new Map<string, string[]>();
  const reverse = new Map<string, string[]>();
  for (const edge of graph.edges) {
    if (!forward.has(edge.source)) forward.set(edge.source, []);
    forward.get(edge.source)!.push(edge.target);
    if (!reverse.has(edge.target)) reverse.set(edge.target, []);
    reverse.get(edge.target)!.push(edge.source);
  }

  // BFS upstream (dependencies)
  const upQueue: Array<[string, number]> = [[originId, 0]];
  const upSeen = new Set<string>([originId]);
  while (upQueue.length > 0) {
    const [cur, depth] = upQueue.shift()!;
    for (const next of forward.get(cur) ?? []) {
      if (upSeen.has(next)) continue;
      upSeen.add(next);
      upstream.set(next, depth + 1);
      upQueue.push([next, depth + 1]);
    }
  }

  // BFS downstream (dependents / blast radius)
  let maxDownstreamDepth = 0;
  const downQueue: Array<[string, number]> = [[originId, 0]];
  const downSeen = new Set<string>([originId]);
  while (downQueue.length > 0) {
    const [cur, depth] = downQueue.shift()!;
    for (const next of reverse.get(cur) ?? []) {
      if (downSeen.has(next)) continue;
      downSeen.add(next);
      const nextDepth = depth + 1;
      downstream.set(next, nextDepth);
      if (nextDepth > maxDownstreamDepth) maxDownstreamDepth = nextDepth;
      downQueue.push([next, nextDepth]);
    }
  }

  const totalOthers = graph.nodes.length - 1;
  const impactCount = downstream.size;
  const impactPercent = totalOthers > 0 ? (impactCount / totalOthers) * 100 : 0;

  return {
    origin: originId,
    upstream,
    downstream,
    impactCount,
    impactPercent,
    maxDownstreamDepth,
  };
}
