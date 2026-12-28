import { describe, expect, it } from 'vitest';
import { buildGraph, computeBlastRadius, detectCycles } from '../graph';
import type { SourceFile } from '../types';

const makeFile = (path: string, content: string): SourceFile => ({
  path,
  content,
  size: content.length,
});

describe('detectCycles', () => {
  it('returns no cycles for a DAG', () => {
    const adj = new Map<string, string[]>([
      ['a', ['b', 'c']],
      ['b', ['d']],
      ['c', ['d']],
      ['d', []],
    ]);
    expect(detectCycles(['a', 'b', 'c', 'd'], adj)).toEqual([]);
  });

  it('detects 2-node, 3-node, and disjoint cycles', () => {
    const adj = new Map<string, string[]>([
      ['a', ['b']],
      ['b', ['a']],
      ['c', ['d']],
      ['d', ['e']],
      ['e', ['c']],
      ['x', []],
    ]);
    const cycles = detectCycles(['a', 'b', 'c', 'd', 'e', 'x'], adj);
    expect(cycles.length).toBe(2);
    const sizes = cycles.map((c) => c.length - 1).sort();
    expect(sizes).toEqual([2, 3]);
    for (const chain of cycles) {
      expect(chain[0]).toBe(chain[chain.length - 1]);
    }
  });
});

describe('buildGraph and computeBlastRadius', () => {
  it('computes upstream/downstream hop depths, exact impact %, orphans, and god files', () => {
    // Chain & diamond:
    //   core <- svcA <- page1
    //   core <- svcB <- page1
    //   svcA <- page2
    //   core -> base
    //   orphan (isolated)
    const files: SourceFile[] = [
      makeFile('src/base.ts', 'export const BASE = 1;'),
      makeFile('src/core.ts', 'import { BASE } from "./base";\nexport const CORE = BASE;'),
      makeFile('src/svcA.ts', 'import { CORE } from "./core";\nexport const A = CORE;'),
      makeFile('src/svcB.ts', 'import { CORE } from "./core";\nexport const B = CORE;'),
      makeFile(
        'src/page1.ts',
        'import { A } from "./svcA";\nimport { B } from "./svcB";\nexport const P1 = A + B;'
      ),
      makeFile('src/page2.ts', 'import { A } from "./svcA";\nexport const P2 = A;'),
      makeFile('src/orphan.ts', 'export const UNUSED = true;'),
    ];

    const graph = buildGraph(files);
    expect(graph.stats.totalFiles).toBe(7);
    expect(graph.stats.orphanCount).toBe(1);
    expect(graph.orphans).toEqual(['src/orphan.ts']);
    expect(graph.stats.cycleCount).toBe(0);
    // core has fanIn=2, fanOut=1 (deg 3); page1 has fanIn=0, fanOut=2. Neither >=4 so 0 god files.
    expect(graph.godFiles.length).toBe(0);

    const blast = computeBlastRadius(graph, 'src/core.ts');
    expect(blast.upstream.get('src/base.ts')).toBe(1);
    expect(blast.upstream.size).toBe(1);

    expect(blast.downstream.get('src/svcA.ts')).toBe(1);
    expect(blast.downstream.get('src/svcB.ts')).toBe(1);
    expect(blast.downstream.get('src/page1.ts')).toBe(2);
    expect(blast.downstream.get('src/page2.ts')).toBe(2);
    expect(blast.downstream.has('src/orphan.ts')).toBe(false);
    expect(blast.impactCount).toBe(4);
    expect(blast.maxDownstreamDepth).toBe(2);
    // 4 affected out of 6 other files = 66.666...%
    expect(blast.impactPercent).toBeCloseTo((4 / 6) * 100, 4);
  });

  it('flags god files when coupling >= 4 and marks cycle members', () => {
    const files: SourceFile[] = [
      makeFile('src/hub.ts', 'export const HUB = 1;'),
      makeFile('src/c1.ts', 'import { HUB } from "./hub";\nimport "./c2";\nexport const C1 = HUB;'),
      makeFile('src/c2.ts', 'import { HUB } from "./hub";\nimport "./c1";\nexport const C2 = HUB;'),
      makeFile('src/c3.ts', 'import { HUB } from "./hub";\nexport const C3 = HUB;'),
      makeFile('src/c4.ts', 'import { HUB } from "./hub";\nexport const C4 = HUB;'),
    ];

    const graph = buildGraph(files);
    expect(graph.godFiles).toContain('src/hub.ts');
    expect(graph.nodeMap['src/hub.ts'].isGod).toBe(true);
    expect(graph.nodeMap['src/c1.ts'].inCycle).toBe(true);
    expect(graph.nodeMap['src/c2.ts'].inCycle).toBe(true);
    expect(graph.nodeMap['src/c3.ts'].inCycle).toBe(false);
  });

  it('clusters standard Android Kotlin layers by package instead of collapsing into app', () => {
    const files: SourceFile[] = [
      makeFile(
        'app/src/main/java/com/mudal/tracker/data/Repo.kt',
        'package com.mudal.tracker.data\nimport com.mudal.tracker.domain.Model\nclass Repo'
      ),
      makeFile(
        'app/src/main/java/com/mudal/tracker/domain/Model.kt',
        'package com.mudal.tracker.domain\ndata class Model(val id: String)'
      ),
      makeFile(
        'app/src/test/java/com/mudal/tracker/RepoTest.kt',
        'package com.mudal.tracker\nimport com.mudal.tracker.data.Repo\nclass RepoTest'
      ),
    ];

    const graph = buildGraph(files);
    expect(graph.nodeMap['app/src/main/java/com/mudal/tracker/data/Repo.kt'].topDir).toBe('data');
    expect(graph.nodeMap['app/src/main/java/com/mudal/tracker/domain/Model.kt'].topDir).toBe(
      'domain'
    );
    expect(graph.nodeMap['app/src/test/java/com/mudal/tracker/RepoTest.kt'].topDir).toBe('tests');
    expect(graph.nodeMap['app/src/test/java/com/mudal/tracker/RepoTest.kt'].isTest).toBe(true);
    expect(graph.stats.totalEdges).toBe(2);
  });

  it('clusters workspace crates/packages by subproject name', () => {
    const files: SourceFile[] = [
      makeFile('crates/kool-cpu-core/Cargo.toml', '[package]\nname = "kool-cpu-core"\n'),
      makeFile('crates/kool-cpu-core/src/lib.rs', 'pub struct Core;'),
      makeFile('crates/kool-cpu-gui/src/main.rs', 'use kool_cpu_core::Core;'),
      makeFile('packages/ui/src/Button.tsx', 'export const Button = () => null;'),
    ];

    const graph = buildGraph(files);
    expect(graph.nodeMap['crates/kool-cpu-core/src/lib.rs'].topDir).toBe('kool-cpu-core');
    expect(graph.nodeMap['crates/kool-cpu-gui/src/main.rs'].topDir).toBe('kool-cpu-gui');
    expect(graph.nodeMap['packages/ui/src/Button.tsx'].topDir).toBe('ui');
    expect(graph.stats.totalEdges).toBe(1);
  });
});
