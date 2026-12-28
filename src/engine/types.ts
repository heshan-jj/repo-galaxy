export type Language =
  | 'ts'
  | 'tsx'
  | 'js'
  | 'jsx'
  | 'py'
  | 'go'
  | 'rs'
  | 'kt'
  | 'java'
  | 'swift'
  | 'other';

export interface SourceFile {
  path: string;
  content: string;
  size: number;
}

export interface ParsedImport {
  specifier: string;
  line: number; // 1-indexed
  kind?: 'mod' | 'use';
}

export interface ImportEdge {
  source: string;
  target: string;
  rawSpecifier: string;
  line: number;
}

export interface GraphNode {
  id: string;
  name: string;
  path: string;
  dir: string;
  topDir: string;
  ext: string;
  language: Language;
  loc: number;
  size: number;
  fanIn: number;
  fanOut: number;
  isTest: boolean;
  isOrphan: boolean;
  isGod: boolean;
  inCycle: boolean;
  importLines: number[];
}

export interface GraphStats {
  totalFiles: number;
  totalEdges: number;
  totalLoc: number;
  cycleCount: number;
  godCount: number;
  orphanCount: number;
  languages: Record<string, number>;
  topDirs: string[];
}

export interface GraphData {
  nodes: GraphNode[];
  edges: ImportEdge[];
  cycles: string[][];
  godFiles: string[];
  orphans: string[];
  nodeMap: Record<string, GraphNode>;
  stats: GraphStats;
}

export interface BlastRadiusResult {
  origin: string;
  upstream: Map<string, number>; // nodeId -> min hop depth (>= 1)
  downstream: Map<string, number>; // nodeId -> min hop depth (>= 1)
  impactCount: number;
  impactPercent: number;
  maxDownstreamDepth: number;
}
