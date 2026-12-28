import {
  forceCenter,
  forceCollide,
  forceLink,
  forceManyBody,
  forceSimulation,
  type Simulation,
  type SimulationLinkDatum,
  type SimulationNodeDatum,
} from 'd3-force';
import type { BlastRadiusResult, GraphData, GraphNode } from '../engine/types';
import {
  BLAST_COLORS,
  getDownstreamColor,
  getTopDirColor,
  hexToRgb,
  LANGUAGE_COLORS,
  rgba,
} from './colors';

export type SizeMode = 'loc' | 'connections';
export type ColorMode = 'dir' | 'language';

export interface RendererOptions {
  sizeMode: SizeMode;
  colorMode: ColorMode;
  highlightCycles: boolean;
  visibleIds: Set<string>;
  selectedId: string | null;
  blast: BlastRadiusResult | null;
  repoName: string;
}

interface SimNode extends SimulationNodeDatum {
  id: string;
  data: GraphNode;
  x: number;
  y: number;
  radius: number;
  baseColor: string;
  // Animation state
  phase: number;
  entranceDelay: number;
  displayAlpha: number;
  displayGlow: number;
  displayRing: number;
  labelAlpha: number;
}

interface SimLink extends SimulationLinkDatum<SimNode> {
  source: SimNode;
  target: SimNode;
  curveFactor: number; // deterministic signed curvature multiplier
}

interface CometParticle {
  link: SimLink;
  t: number;
  speed: number;
  color: string;
  direction: 1 | -1; // 1 = source->target, -1 = target->source
  tailLength: number;
  headSize: number;
  isHover?: boolean;
}

interface Shockwave {
  nodeId: string;
  age: number;
  duration: number;
  maxRadius: number;
  color: string;
  lineWidth: number;
}

interface Star {
  nx: number; // normalized [0, 1)
  ny: number; // normalized [0, 1)
  size: number;
  alpha: number;
  twinkleSpeed: number;
  phase: number;
  parallax: number;
  color: string;
  glint: boolean;
}

interface ClusterCloud {
  dir: string;
  color: string;
  x: number;
  y: number;
  minY: number;
  radius: number;
  phase: number;
  count: number;
}

export interface HoverPayload {
  node: GraphNode;
  screenX: number;
  screenY: number;
}

interface Callbacks {
  onSelect: (id: string | null) => void;
  onHover: (payload: HoverPayload | null) => void;
}

function hashString(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function computeRadius(node: GraphNode, sizeMode: SizeMode, totalNodes = 0): number {
  const large = totalNodes > 250;
  const maxR = large ? 13 : 20;
  const minR = large ? 3.8 : 4.8;
  if (sizeMode === 'connections') {
    const deg = node.fanIn + node.fanOut;
    return Math.min(maxR, Math.max(minR, minR + Math.sqrt(deg) * (large ? 2.1 : 3.1)));
  }
  return Math.min(maxR, Math.max(minR, (large ? 3.4 : 4.1) + Math.sqrt(Math.max(1, node.loc)) * (large ? 0.42 : 0.65)));
}

function easeOutBack(t: number): number {
  if (t <= 0) return 0;
  if (t >= 1) return 1;
  const c1 = 1.45;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
}

function easeOutCubic(t: number): number {
  return 1 - Math.pow(1 - Math.max(0, Math.min(1, t)), 3);
}

function getEdgeControlPoint(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  curveFactor: number
): { cx: number; cy: number; dist: number } {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const dist = Math.hypot(dx, dy);
  if (dist < 1) return { cx: (x1 + x2) * 0.5, cy: (y1 + y2) * 0.5, dist: 0 };
  const mx = (x1 + x2) * 0.5;
  const my = (y1 + y2) * 0.5;
  const offset = Math.min(64, Math.max(8, dist * 0.145)) * curveFactor;
  const nx = -dy / dist;
  const ny = dx / dist;
  return { cx: mx + nx * offset, cy: my + ny * offset, dist };
}

function evalQuadBezier(
  x1: number,
  y1: number,
  cx: number,
  cy: number,
  x2: number,
  y2: number,
  t: number
): { x: number; y: number } {
  const mt = 1 - t;
  return {
    x: mt * mt * x1 + 2 * mt * t * cx + t * t * x2,
    y: mt * mt * y1 + 2 * mt * t * cy + t * t * y2,
  };
}

function drawCurvedArrowhead(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  x2: number,
  y2: number,
  targetRadius: number,
  size: number
) {
  const dx = x2 - cx;
  const dy = y2 - cy;
  const dist = Math.hypot(dx, dy);
  if (dist < targetRadius + 4) return;
  const ux = dx / dist;
  const uy = dy / dist;
  const tipX = x2 - ux * (targetRadius + 3.2);
  const tipY = y2 - uy * (targetRadius + 3.2);
  const px = -uy;
  const py = ux;

  ctx.beginPath();
  ctx.moveTo(tipX, tipY);
  ctx.lineTo(tipX - ux * size + px * (size * 0.52), tipY - uy * size + py * (size * 0.52));
  ctx.lineTo(tipX - ux * (size * 0.72), tipY - uy * (size * 0.72));
  ctx.lineTo(tipX - ux * size - px * (size * 0.52), tipY - uy * size - py * (size * 0.52));
  ctx.closePath();
  ctx.fill();
}

function traceRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

export class GalaxyRenderer {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private callbacks: Callbacks;
  private graph: GraphData | null = null;
  private options: RendererOptions;

  private sim: Simulation<SimNode, SimLink> | null = null;
  private simNodes: SimNode[] = [];
  private simLinks: SimLink[] = [];
  private simNodeMap = new Map<string, SimNode>();
  private cycleEdgeKeys = new Set<string>();
  private blastParticles: CometParticle[] = [];
  private hoverParticles: CometParticle[] = [];
  private shockwaves: Shockwave[] = [];
  private clusterClouds: ClusterCloud[] = [];
  private stars: Star[] = [];

  // Cached offscreen glow sprites for blazing 60fps additive blooms
  private glowSpriteCache = new Map<string, HTMLCanvasElement>();

  // Camera transform: world -> screen = world * scale + tx/ty
  private tx = 0;
  private ty = 0;
  private scale = 1;
  private targetTx = 0;
  private targetTy = 0;
  private targetScale = 1;
  private width = 800;
  private height = 600;
  private dpr = 1;

  // Interaction state
  private hoveredId: string | null = null;
  private isPanning = false;
  private dragNode: SimNode | null = null;
  private pointerDownPos = { x: 0, y: 0 };
  private lastPointer = { x: 0, y: 0 };
  private hasMoved = false;

  // Timing & animation state
  private rafId: number | null = null;
  private needsFitAfterWarm = false;
  private lastFrameTs = 0;
  private elapsed = 0;
  private entranceElapsed = 0;
  private blastBlend = 0;
  private clusterRefreshTimer = 0;
  private reducedMotion = false;
  private lastSelectedId: string | null = null;

  constructor(canvas: HTMLCanvasElement, options: RendererOptions, callbacks: Callbacks) {
    this.canvas = canvas;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('2D canvas context unavailable');
    this.ctx = ctx;
    this.options = options;
    this.callbacks = callbacks;

    this.reducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    this.initStarfield();
    this.resize();
    this.bindEvents();
    this.startLoop();
  }

  private initStarfield() {
    const rand = mulberry32(0x9e3779b9);
    const tints = ['#dbeafe', '#e0e7ff', '#f1f5f9', '#cffafe', '#fce7f3', '#fef3c7'];
    this.stars = [];

    // Far dust layer (subtle depth)
    for (let i = 0; i < 130; i++) {
      this.stars.push({
        nx: rand(),
        ny: rand(),
        size: 0.45 + rand() * 0.75,
        alpha: 0.14 + rand() * 0.24,
        twinkleSpeed: 0.5 + rand() * 1.1,
        phase: rand() * Math.PI * 2,
        parallax: 0.025,
        color: tints[Math.floor(rand() * 3)],
        glint: false,
      });
    }

    // Mid star layer
    for (let i = 0; i < 70; i++) {
      this.stars.push({
        nx: rand(),
        ny: rand(),
        size: 0.8 + rand() * 1.15,
        alpha: 0.22 + rand() * 0.36,
        twinkleSpeed: 0.9 + rand() * 1.6,
        phase: rand() * Math.PI * 2,
        parallax: 0.055,
        color: tints[Math.floor(rand() * tints.length)],
        glint: false,
      });
    }

    // Near delicate glint stars
    for (let i = 0; i < 18; i++) {
      this.stars.push({
        nx: rand(),
        ny: rand(),
        size: 1.2 + rand() * 1.1,
        alpha: 0.42 + rand() * 0.34,
        twinkleSpeed: 1.1 + rand() * 1.8,
        phase: rand() * Math.PI * 2,
        parallax: 0.095,
        color: tints[Math.floor(rand() * tints.length)],
        glint: i % 2 === 0,
      });
    }
  }

  private getGlowSprite(color: string): HTMLCanvasElement {
    const cached = this.glowSpriteCache.get(color);
    if (cached) return cached;

    const size = 96;
    const off = document.createElement('canvas');
    off.width = size;
    off.height = size;
    const octx = off.getContext('2d');
    if (octx) {
      const { r, g, b } = hexToRgb(color);
      const half = size / 2;
      const grad = octx.createRadialGradient(half, half, 0, half, half, half);
      grad.addColorStop(0, `rgba(${r}, ${g}, ${b}, 0.95)`);
      grad.addColorStop(0.22, `rgba(${r}, ${g}, ${b}, 0.58)`);
      grad.addColorStop(0.5, `rgba(${r}, ${g}, ${b}, 0.19)`);
      grad.addColorStop(0.78, `rgba(${r}, ${g}, ${b}, 0.04)`);
      grad.addColorStop(1, `rgba(${r}, ${g}, ${b}, 0)`);
      octx.fillStyle = grad;
      octx.fillRect(0, 0, size, size);
    }
    this.glowSpriteCache.set(color, off);
    return off;
  }

  public setGraph(graph: GraphData) {
    this.graph = graph;
    this.sim?.stop();

    const topDirs = graph.stats.topDirs;
    const clusterTargets = new Map<string, { x: number; y: number }>();
    const ringRadius = Math.max(190, Math.min(1300, Math.sqrt(graph.nodes.length) * 46));
    topDirs.forEach((dir, i) => {
      if (topDirs.length === 1) {
        clusterTargets.set(dir, { x: 0, y: 0 });
        return;
      }
      const angle = (i / Math.max(1, topDirs.length)) * Math.PI * 2 - Math.PI / 2;
      clusterTargets.set(dir, {
        x: Math.cos(angle) * ringRadius,
        y: Math.sin(angle) * ringRadius,
      });
    });

    this.cycleEdgeKeys.clear();
    for (const chain of graph.cycles) {
      for (let i = 0; i < chain.length - 1; i++) {
        this.cycleEdgeKeys.add(`${chain[i]}=>${chain[i + 1]}`);
      }
    }

    // Clone node objects so GraphData remains strictly immutable
    this.simNodes = graph.nodes.map((n, idx) => {
      const anchor = clusterTargets.get(n.topDir) ?? { x: 0, y: 0 };
      const jitterAngle = (idx * 2.39996) % (Math.PI * 2);
      const jitterR = 22 + (idx % 7) * 15;
      const h = hashString(n.id);
      return {
        id: n.id,
        data: n,
        x: anchor.x + Math.cos(jitterAngle) * jitterR,
        y: anchor.y + Math.sin(jitterAngle) * jitterR,
        radius: computeRadius(n, this.options.sizeMode, graph.nodes.length),
        baseColor: this.getNodeColor(n),
        phase: (h % 1000) * 0.00628,
        entranceDelay: 0,
        displayAlpha: 0.94,
        displayGlow: 0.55,
        displayRing: 0,
        labelAlpha: 0,
      };
    });

    this.simNodeMap.clear();
    for (const sn of this.simNodes) this.simNodeMap.set(sn.id, sn);

    // Track reciprocal pairs so opposite edges curve apart gracefully
    const edgeSet = new Set<string>();
    for (const edge of graph.edges) {
      edgeSet.add(`${edge.source}=>${edge.target}`);
    }

    this.simLinks = [];
    for (const edge of graph.edges) {
      const source = this.simNodeMap.get(edge.source);
      const target = this.simNodeMap.get(edge.target);
      if (!source || !target) continue;
      const hasReverse = edgeSet.has(`${edge.target}=>${edge.source}`);
      const h = hashString(`${edge.source}|${edge.target}`);
      let curveFactor: number;
      if (hasReverse) {
        curveFactor = 1.18;
      } else {
        const sign = h % 2 === 0 ? 1 : -1;
        curveFactor = sign * (0.65 + ((h >>> 4) % 100) / 170);
      }
      this.simLinks.push({ source, target, curveFactor });
    }

    const nodeCount = this.simNodes.length;
    const chargeStrength = nodeCount > 500 ? -115 : nodeCount > 150 ? -180 : -260;
    const linkDistance = nodeCount > 500 ? 50 : 72;

    const clusterForce = (alpha: number) => {
      const strength = 0.08 * alpha;
      for (const sn of this.simNodes) {
        const anchor = clusterTargets.get(sn.data.topDir);
        if (!anchor) continue;
        sn.vx = (sn.vx ?? 0) + (anchor.x - sn.x) * strength;
        sn.vy = (sn.vy ?? 0) + (anchor.y - sn.y) * strength;
      }
    };

    this.sim = forceSimulation<SimNode>(this.simNodes)
      .force(
        'link',
        forceLink<SimNode, SimLink>(this.simLinks)
          .id((d) => d.id)
          .distance(linkDistance)
          .strength(0.32)
      )
      .force('charge', forceManyBody<SimNode>().strength(chargeStrength).theta(0.9))
      .force('center', forceCenter(0, 0).strength(0.05))
      .force('cluster', clusterForce)
      .force(
        'collide',
        forceCollide<SimNode>()
          .radius((d) => d.radius + 9)
          .iterations(1)
      )
      .alphaDecay(nodeCount > 500 ? 0.045 : 0.025);

    const warmupTicks = nodeCount > 600 ? 90 : nodeCount > 150 ? 120 : 160;
    this.sim.stop();
    for (let i = 0; i < warmupTicks; i++) {
      this.sim.tick();
    }
    this.sim.alpha(0.08).restart();

    // Assign radial stagger delay so the galaxy blossoms outward beautifully
    let maxDist = 1;
    for (const sn of this.simNodes) {
      const d = Math.hypot(sn.x, sn.y);
      if (d > maxDist) maxDist = d;
    }
    for (const sn of this.simNodes) {
      const normDist = Math.hypot(sn.x, sn.y) / maxDist;
      const jitter = ((hashString(sn.id) % 100) / 100) * 0.14;
      sn.entranceDelay = normDist * 0.34 + jitter;
    }

    this.entranceElapsed = this.reducedMotion ? 10 : 0;
    this.shockwaves = [];
    this.lastSelectedId = this.options.selectedId;
    this.rebuildClusterClouds();

    this.needsFitAfterWarm = true;
    this.fitToScreen(true);
    this.rebuildBlastParticles();
    this.rebuildHoverParticles();
    if (this.options.selectedId) {
      this.spawnShockwaveBurst(this.options.selectedId);
    }
  }

  public updateOptions(next: RendererOptions) {
    const sizeChanged = next.sizeMode !== this.options.sizeMode;
    const colorChanged = next.colorMode !== this.options.colorMode;
    const visibleChanged = next.visibleIds !== this.options.visibleIds;
    const selectionChanged =
      next.selectedId !== this.options.selectedId || next.blast !== this.options.blast;
    const newlySelected = next.selectedId !== null && next.selectedId !== this.lastSelectedId;

    this.options = next;

    if (sizeChanged || colorChanged) {
      for (const sn of this.simNodes) {
        if (sizeChanged) sn.radius = computeRadius(sn.data, next.sizeMode, this.simNodes.length);
        if (colorChanged) sn.baseColor = this.getNodeColor(sn.data);
      }
      if (sizeChanged && this.sim) {
        this.sim.force(
          'collide',
          forceCollide<SimNode>()
            .radius((d) => d.radius + 9)
            .iterations(1)
        );
        this.sim.alpha(0.25).restart();
      }
    }

    if (colorChanged || visibleChanged) {
      this.rebuildClusterClouds();
    }

    if (selectionChanged || visibleChanged) {
      this.rebuildBlastParticles();
      this.rebuildHoverParticles();
    }

    if (selectionChanged) {
      this.lastSelectedId = next.selectedId;
      if (newlySelected && next.selectedId) {
        this.spawnShockwaveBurst(next.selectedId);
      }
    }
  }

  private getNodeColor(node: GraphNode): string {
    if (this.options.colorMode === 'language') {
      return LANGUAGE_COLORS[node.language];
    }
    return getTopDirColor(node.topDir, this.graph?.stats.topDirs ?? []);
  }

  private rebuildClusterClouds() {
    const groups = new Map<string, SimNode[]>();
    for (const sn of this.simNodes) {
      if (!this.options.visibleIds.has(sn.id)) continue;
      const list = groups.get(sn.data.topDir);
      if (list) list.push(sn);
      else groups.set(sn.data.topDir, [sn]);
    }

    const clouds: ClusterCloud[] = [];
    for (const [dir, nodes] of groups) {
      if (nodes.length === 0) continue;
      let sx = 0;
      let sy = 0;
      for (const n of nodes) {
        sx += n.x;
        sy += n.y;
      }
      const cx = sx / nodes.length;
      const cy = sy / nodes.length;

      let maxR = 60;
      let minY = cy;
      for (const n of nodes) {
        const d = Math.hypot(n.x - cx, n.y - cy) + n.radius;
        if (d > maxR) maxR = d;
        const topEdge = n.y - n.radius;
        if (topEdge < minY) minY = topEdge;
      }

      let color = getTopDirColor(dir, this.graph?.stats.topDirs ?? []);
      if (this.options.colorMode === 'language') {
        const counts = new Map<string, number>();
        let bestCount = 0;
        for (const n of nodes) {
          const c = (counts.get(n.baseColor) ?? 0) + 1;
          counts.set(n.baseColor, c);
          if (c > bestCount) {
            bestCount = c;
            color = n.baseColor;
          }
        }
      }

      clouds.push({
        dir,
        color,
        x: cx,
        y: cy,
        minY,
        radius: Math.min(340, maxR * 1.48 + 48),
        phase: (hashString(dir) % 1000) * 0.00628,
        count: nodes.length,
      });
    }
    this.clusterClouds = clouds;
  }

  private spawnShockwaveBurst(nodeId: string) {
    if (this.reducedMotion) return;
    const sn = this.simNodeMap.get(nodeId);
    if (!sn) return;
    const baseR = sn.radius;

    this.shockwaves.push(
      {
        nodeId,
        age: 0,
        duration: 0.95,
        maxRadius: baseR + 125,
        color: BLAST_COLORS.origin,
        lineWidth: 2.2,
      },
      {
        nodeId,
        age: -0.14,
        duration: 1.25,
        maxRadius: baseR + 195,
        color: BLAST_COLORS.hop1,
        lineWidth: 1.8,
      },
      {
        nodeId,
        age: -0.28,
        duration: 1.45,
        maxRadius: baseR + 255,
        color: BLAST_COLORS.upstream,
        lineWidth: 1.4,
      }
    );
  }

  private rebuildBlastParticles() {
    this.blastParticles = [];
    const { selectedId, blast } = this.options;
    if (!selectedId || !blast) return;

    const upSet = blast.upstream;
    const downSet = blast.downstream;

    for (const link of this.simLinks) {
      const sId = link.source.id;
      const tId = link.target.id;

      // Downstream impact flows from origin/dependency -> dependent (reverse of import edge)
      const isDownEdge =
        (tId === selectedId && downSet.has(sId)) ||
        (downSet.has(tId) && downSet.has(sId) && downSet.get(sId)! > downSet.get(tId)!);

      if (isDownEdge) {
        const depth = downSet.get(sId) ?? 1;
        const color = getDownstreamColor(depth);
        const count = depth === 1 ? 2 : 1;
        for (let i = 0; i < count; i++) {
          this.blastParticles.push({
            link,
            t: (i / count + Math.random() * 0.25) % 1,
            speed: depth === 1 ? 0.44 : 0.36,
            color,
            direction: -1,
            tailLength: depth === 1 ? 0.22 : 0.16,
            headSize: depth === 1 ? 3.2 : 2.5,
          });
        }
        continue;
      }

      // Upstream dependency flows from origin -> imported dependency
      const isUpEdge =
        (sId === selectedId && upSet.has(tId)) ||
        (upSet.has(sId) && upSet.has(tId) && upSet.get(tId)! > upSet.get(sId)!);

      if (isUpEdge) {
        this.blastParticles.push({
          link,
          t: Math.random(),
          speed: 0.34,
          color: BLAST_COLORS.upstream,
          direction: 1,
          tailLength: 0.17,
          headSize: 2.5,
        });
      }
    }
  }

  private rebuildHoverParticles() {
    this.hoverParticles = [];
    if (!this.hoveredId || (this.options.selectedId && this.options.blast)) return;
    const hId = this.hoveredId;

    for (const link of this.simLinks) {
      const sId = link.source.id;
      const tId = link.target.id;
      if (sId !== hId && tId !== hId) continue;
      if (!this.options.visibleIds.has(sId) || !this.options.visibleIds.has(tId)) continue;

      const outgoing = sId === hId;
      this.hoverParticles.push({
        link,
        t: Math.random() * 0.6,
        speed: 0.48,
        color: outgoing ? BLAST_COLORS.upstream : BLAST_COLORS.hop1,
        direction: outgoing ? 1 : -1,
        tailLength: 0.2,
        headSize: 2.4,
        isHover: true,
      });
    }
  }

  public resize() {
    const rect = this.canvas.parentElement?.getBoundingClientRect();
    const w = Math.max(100, Math.floor(rect?.width ?? window.innerWidth));
    const h = Math.max(100, Math.floor(rect?.height ?? window.innerHeight));
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.width = w;
    this.height = h;
    this.canvas.width = w * this.dpr;
    this.canvas.height = h * this.dpr;
    this.canvas.style.width = `${w}px`;
    this.canvas.style.height = `${h}px`;

    if (this.needsFitAfterWarm && this.simNodes.length > 0) {
      this.fitToScreen(true);
      this.needsFitAfterWarm = false;
    }
  }

  private getCenterShiftPx(): number {
    const workspace = this.canvas.closest('.app-workspace') as HTMLElement | null;
    if (!workspace) return 0;
    const raw = getComputedStyle(workspace).getPropertyValue('--center-shift').trim();
    const parsed = parseFloat(raw);
    return Number.isFinite(parsed) ? parsed : 0;
  }

  public fitToScreen(instant = false) {
    const visibleNodes = this.simNodes.filter((n) => this.options.visibleIds.has(n.id));
    const list = visibleNodes.length > 0 ? visibleNodes : this.simNodes;
    if (list.length === 0) return;

    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    for (const n of list) {
      minX = Math.min(minX, n.x - n.radius);
      maxX = Math.max(maxX, n.x + n.radius);
      minY = Math.min(minY, n.y - n.radius);
      maxY = Math.max(maxY, n.y + n.radius);
    }

    const shiftX = this.getCenterShiftPx();
    const availW = Math.max(260, this.width - Math.abs(shiftX) * 2);
    const padX = Math.max(88, availW * 0.12);
    const padY = Math.max(96, this.height * 0.14);
    const bw = Math.max(120, maxX - minX);
    const bh = Math.max(120, maxY - minY);
    const scaleX = (availW - padX * 2) / bw;
    const scaleY = (this.height - padY * 2) / bh;
    const nextScale = Math.max(0.18, Math.min(2.2, Math.min(scaleX, scaleY)));
    const cx = (minX + maxX) / 2;
    const cy = (minY + maxY) / 2;
    const nextTx = this.width / 2 + shiftX - cx * nextScale;
    const nextTy = this.height / 2 - cy * nextScale;

    this.targetScale = nextScale;
    this.targetTx = nextTx;
    this.targetTy = nextTy;

    if (instant || this.reducedMotion) {
      this.scale = nextScale;
      this.tx = nextTx;
      this.ty = nextTy;
    }
  }

  public focusNode(id: string) {
    const sn = this.simNodeMap.get(id);
    if (!sn) return;

    const applyFocus = () => {
      const targetNode = this.simNodeMap.get(id);
      if (!targetNode) return;
      const shiftX = this.getCenterShiftPx();
      const nextScale = Math.min(2.4, Math.max(this.targetScale, 1.04));
      this.targetScale = nextScale;
      this.targetTx = this.width / 2 + shiftX - targetNode.x * nextScale;
      this.targetTy = this.height / 2 - targetNode.y * nextScale;

      if (this.reducedMotion) {
        this.scale = this.targetScale;
        this.tx = this.targetTx;
        this.ty = this.targetTy;
      }
    };

    applyFocus();
    // Re-sample --center-shift after React commits any newly opened Inspector/Filter rails
    requestAnimationFrame(() => {
      if (this.canvas.isConnected && !this.isPanning && this.options.selectedId === id) {
        applyFocus();
      }
    });
  }

  public exportPng() {
    const outScale = 2;
    const off = document.createElement('canvas');
    off.width = this.width * outScale;
    off.height = this.height * outScale;
    const octx = off.getContext('2d');
    if (!octx) return;

    this.drawScene(octx, this.width, this.height, outScale, 0, true);

    // Subtle editorial watermark
    octx.save();
    octx.setTransform(outScale, 0, 0, outScale, 0, 0);
    octx.font = '500 12px "Inter", system-ui, -apple-system, sans-serif';
    octx.fillStyle = 'rgba(226, 232, 240, 0.72)';
    const stats = this.graph?.stats;
    const label = stats
      ? `Repo Galaxy  ·  ${this.options.repoName}  ·  ${stats.totalFiles} files  ·  ${stats.totalEdges} links`
      : `Repo Galaxy  ·  ${this.options.repoName}`;
    octx.fillText(label, 20, this.height - 18);
    octx.restore();

    const safeName = this.options.repoName.replace(/[^a-z0-9-_]+/gi, '-').toLowerCase();
    const link = document.createElement('a');
    link.download = `repo-galaxy-${safeName || 'graph'}.png`;
    link.href = off.toDataURL('image/png');
    link.click();
  }

  /**
   * Renders a purpose-built, tight-framed high-DPI snapshot of the codebase graph
   * for social share cards (no random background starfield dots, enlarged nodes,
   * crisp curved edges, and collision-culled filename pills).
   */
  public renderCardSnapshot(width: number, height: number, dpr = 2): HTMLCanvasElement {
    const w = Math.max(120, Math.round(width));
    const h = Math.max(120, Math.round(height));
    const off = document.createElement('canvas');
    off.width = w * dpr;
    off.height = h * dpr;
    const ctx = off.getContext('2d');
    if (!ctx) return off;

    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // Clean matte dark backdrop (no decorative starfield so every dot is a real file)
    const bgGrad = ctx.createRadialGradient(w * 0.5, h * 0.48, 0, w * 0.5, h * 0.5, Math.hypot(w, h) * 0.62);
    bgGrad.addColorStop(0, '#0b1020');
    bgGrad.addColorStop(0.65, '#070a12');
    bgGrad.addColorStop(1, '#05070d');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, w, h);

    const visibleNodes = this.simNodes.filter((n) => this.options.visibleIds.has(n.id));
    const nodes = visibleNodes.length > 0 ? visibleNodes : this.simNodes;
    if (nodes.length === 0) {
      ctx.restore();
      return off;
    }

    const visibleSet = new Set(nodes.map((n) => n.id));
    const largeRepo = nodes.length > 250;

    // Tight bounding box around real graph nodes
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    for (const sn of nodes) {
      const nr = sn.radius * 1.4;
      if (sn.x - nr < minX) minX = sn.x - nr;
      if (sn.x + nr > maxX) maxX = sn.x + nr;
      if (sn.y - nr < minY) minY = sn.y - nr;
      if (sn.y + nr > maxY) maxY = sn.y + nr;
    }

    const padX = Math.max(38, w * 0.085);
    const padY = Math.max(40, h * 0.095);
    const bw = Math.max(80, maxX - minX);
    const bh = Math.max(80, maxY - minY);
    const fitScale = Math.max(
      0.18,
      Math.min(2.6, Math.min((w - padX * 2) / bw, (h - padY * 2) / bh))
    );
    const cxWorld = (minX + maxX) * 0.5;
    const cyWorld = (minY + maxY) * 0.5;
    const tx = w * 0.5 - cxWorld * fitScale;
    const ty = h * 0.5 - cyWorld * fitScale;

    // Ensure cluster cloud positions are fresh
    this.rebuildClusterClouds();

    ctx.save();
    ctx.translate(tx, ty);
    ctx.scale(fitScale, fitScale);

    // 1. Soft cluster nebula clouds (subtle architectural grouping)
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    for (const cloud of this.clusterClouds) {
      const r = cloud.radius * 1.05;
      const grad = ctx.createRadialGradient(cloud.x, cloud.y, 0, cloud.x, cloud.y, r);
      grad.addColorStop(0, rgba(cloud.color, 0.14));
      grad.addColorStop(0.55, rgba(cloud.color, 0.05));
      grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(cloud.x, cloud.y, r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    // 2. Curved orbital edges — crisp and clearly legible
    const invScale = 1 / Math.max(0.45, fitScale);
    ctx.beginPath();
    for (const link of this.simLinks) {
      if (!visibleSet.has(link.source.id) || !visibleSet.has(link.target.id)) continue;
      if (this.cycleEdgeKeys.has(`${link.source.id}=>${link.target.id}`)) continue;
      const { cx, cy } = getEdgeControlPoint(
        link.source.x,
        link.source.y,
        link.target.x,
        link.target.y,
        link.curveFactor
      );
      ctx.moveTo(link.source.x, link.source.y);
      ctx.quadraticCurveTo(cx, cy, link.target.x, link.target.y);
    }
    ctx.strokeStyle = largeRepo
      ? 'rgba(162, 194, 240, 0.28)'
      : 'rgba(168, 200, 245, 0.44)';
    ctx.lineWidth = (largeRepo ? 0.9 : 1.35) * invScale;
    ctx.stroke();

    // Highlighted cycle edges
    ctx.beginPath();
    let hasCycleEdge = false;
    for (const link of this.simLinks) {
      if (!visibleSet.has(link.source.id) || !visibleSet.has(link.target.id)) continue;
      if (!this.cycleEdgeKeys.has(`${link.source.id}=>${link.target.id}`)) continue;
      hasCycleEdge = true;
      const { cx, cy } = getEdgeControlPoint(
        link.source.x,
        link.source.y,
        link.target.x,
        link.target.y,
        link.curveFactor
      );
      ctx.moveTo(link.source.x, link.source.y);
      ctx.quadraticCurveTo(cx, cy, link.target.x, link.target.y);
    }
    if (hasCycleEdge) {
      ctx.strokeStyle = rgba(BLAST_COLORS.cycle, 0.78);
      ctx.lineWidth = 1.9 * invScale;
      ctx.stroke();
    }

    // 3. Punchy, legible codebase nodes
    const nodeBoost = largeRepo ? 1.18 : 1.34;
    const minWorldR = largeRepo ? 3.8 : 5.4;
    for (const sn of nodes) {
      const r = Math.max(minWorldR * invScale * 0.72, sn.radius * nodeBoost);
      const fill = sn.baseColor;

      // Controlled aura halo (never washed out)
      const auraR = r * (largeRepo ? 2.2 : 2.75);
      const sprite = this.getGlowSprite(fill);
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = largeRepo ? 0.22 : 0.34;
      ctx.drawImage(sprite, sn.x - auraR, sn.y - auraR, auraR * 2, auraR * 2);
      ctx.restore();

      // Ring indicator for god / cycle files
      if (sn.data.inCycle || sn.data.isGod) {
        const ringColor = sn.data.inCycle ? BLAST_COLORS.cycle : BLAST_COLORS.god;
        ctx.beginPath();
        ctx.arc(sn.x, sn.y, r + 3.4 * invScale, 0, Math.PI * 2);
        ctx.strokeStyle = rgba(ringColor, 0.75);
        ctx.lineWidth = 1.5 * invScale;
        ctx.stroke();
      }

      // Crisp core sphere gradient
      const coreGrad = ctx.createRadialGradient(
        sn.x - r * 0.28,
        sn.y - r * 0.28,
        r * 0.08,
        sn.x,
        sn.y,
        r
      );
      coreGrad.addColorStop(0, '#ffffff');
      coreGrad.addColorStop(0.28, fill);
      coreGrad.addColorStop(1, rgba(fill, 0.85));

      ctx.beginPath();
      ctx.arc(sn.x, sn.y, r, 0, Math.PI * 2);
      ctx.fillStyle = coreGrad;
      ctx.fill();

      ctx.lineWidth = 1.15 * invScale;
      ctx.strokeStyle = 'rgba(6, 9, 18, 0.78)';
      ctx.stroke();
    }

    ctx.restore();

    // 4. Screen-space cluster headings & collision-culled hub filename pills
    const placed: Array<{ x1: number; y1: number; x2: number; y2: number }> = [];
    const collides = (x1: number, y1: number, x2: number, y2: number) =>
      placed.some((b) => x1 < b.x2 && x2 > b.x1 && y1 < b.y2 && y2 > b.y1);

    if (this.clusterClouds.length > 1) {
      ctx.font = '600 9.5px "Inter", system-ui, -apple-system, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'bottom';
      for (const cloud of this.clusterClouds) {
        const sx = cloud.x * fitScale + tx;
        const sy = cloud.minY * fitScale + ty - 12;
        if (sx < 36 || sx > w - 36 || sy < 18 || sy > h - 14) continue;
        const label = cloud.dir === '.' ? 'ROOT' : cloud.dir.toUpperCase();
        const tw = ctx.measureText(label).width;
        if (collides(sx - tw / 2 - 4, sy - 13, sx + tw / 2 + 4, sy + 2)) continue;
        placed.push({ x1: sx - tw / 2 - 4, y1: sy - 13, x2: sx + tw / 2 + 4, y2: sy + 2 });
        ctx.fillStyle = rgba(cloud.color, 0.78);
        ctx.fillText(label, sx, sy);
      }
    }

    // Top key filename pills (god / cycle / highest coupling)
    const ranked = [...nodes].sort((a, b) => {
      const scoreA = (a.data.isGod ? 1000 : 0) + (a.data.inCycle ? 500 : 0) + (a.data.fanIn + a.data.fanOut) * 10 + a.data.loc * 0.01;
      const scoreB = (b.data.isGod ? 1000 : 0) + (b.data.inCycle ? 500 : 0) + (b.data.fanIn + b.data.fanOut) * 10 + b.data.loc * 0.01;
      return scoreB - scoreA;
    });

    const maxLabels = w < 600 ? 10 : 15;
    let drawnLabels = 0;
    ctx.font = '500 10px "JetBrains Mono", ui-monospace, monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    for (const sn of ranked) {
      if (drawnLabels >= maxLabels) break;
      const sx = sn.x * fitScale + tx;
      const sr = Math.max(minWorldR * 0.72, sn.radius * nodeBoost * fitScale);
      const sy = sn.y * fitScale + ty + sr + 10;
      const text = sn.data.name;
      const tw = ctx.measureText(text).width;
      const pw = tw + 11;
      const ph = 17;
      const px = sx - pw * 0.5;
      const py = sy - ph * 0.5;
      if (px < 8 || px + pw > w - 8 || py < 8 || py + ph > h - 8) continue;
      if (collides(px - 4, py - 3, px + pw + 4, py + ph + 3)) continue;
      placed.push({ x1: px - 4, y1: py - 3, x2: px + pw + 4, y2: py + ph + 3 });

      traceRoundedRect(ctx, px, py, pw, ph, 4);
      ctx.fillStyle = 'rgba(7, 10, 18, 0.88)';
      ctx.fill();
      ctx.strokeStyle = sn.data.inCycle
        ? rgba(BLAST_COLORS.cycle, 0.55)
        : sn.data.isGod
          ? rgba(BLAST_COLORS.god, 0.55)
          : rgba(sn.baseColor, 0.35);
      ctx.lineWidth = 0.9;
      ctx.stroke();

      ctx.fillStyle = '#edf1f8';
      ctx.fillText(text, sx, sy + 0.5);
      drawnLabels++;
    }

    ctx.restore();
    return off;
  }

  private screenToWorld(sx: number, sy: number) {
    return {
      x: (sx - this.tx) / this.scale,
      y: (sy - this.ty) / this.scale,
    };
  }

  private hitTest(sx: number, sy: number): SimNode | null {
    const { x, y } = this.screenToWorld(sx, sy);
    const pad = Math.max(4, 6 / this.scale);
    for (let i = this.simNodes.length - 1; i >= 0; i--) {
      const sn = this.simNodes[i];
      if (!this.options.visibleIds.has(sn.id)) continue;
      const dx = x - sn.x;
      const dy = y - sn.y;
      const hitR = sn.radius + pad;
      if (dx * dx + dy * dy <= hitR * hitR) return sn;
    }
    return null;
  }

  private handlePointerDown = (e: PointerEvent) => {
    const rect = this.canvas.getBoundingClientRect();
    const sx = e.clientX - rect.left;
    const sy = e.clientY - rect.top;
    this.pointerDownPos = { x: sx, y: sy };
    this.lastPointer = { x: sx, y: sy };
    this.hasMoved = false;

    const hit = this.hitTest(sx, sy);
    if (hit && e.button === 0) {
      this.dragNode = hit;
      hit.fx = hit.x;
      hit.fy = hit.y;
      this.sim?.alphaTarget(0.2).restart();
    } else {
      this.isPanning = true;
      // Lock camera target to current position for crisp 1:1 dragging
      this.targetTx = this.tx;
      this.targetTy = this.ty;
      this.targetScale = this.scale;
    }
    this.canvas.setPointerCapture(e.pointerId);
  };

  private handlePointerMove = (e: PointerEvent) => {
    const rect = this.canvas.getBoundingClientRect();
    const sx = e.clientX - rect.left;
    const sy = e.clientY - rect.top;
    const dx = sx - this.lastPointer.x;
    const dy = sy - this.lastPointer.y;
    this.lastPointer = { x: sx, y: sy };

    if (Math.hypot(sx - this.pointerDownPos.x, sy - this.pointerDownPos.y) > 4) {
      this.hasMoved = true;
    }

    if (this.dragNode) {
      const w = this.screenToWorld(sx, sy);
      this.dragNode.fx = w.x;
      this.dragNode.fy = w.y;
      this.callbacks.onHover(null);
      return;
    }

    if (this.isPanning) {
      this.tx += dx;
      this.ty += dy;
      this.targetTx = this.tx;
      this.targetTy = this.ty;
      this.canvas.style.cursor = 'grabbing';
      this.callbacks.onHover(null);
      return;
    }

    const hit = this.hitTest(sx, sy);
    if (hit) {
      if (this.hoveredId !== hit.id) {
        this.hoveredId = hit.id;
        this.rebuildHoverParticles();
      }
      this.canvas.style.cursor = 'pointer';
      this.callbacks.onHover({ node: hit.data, screenX: e.clientX, screenY: e.clientY });
    } else {
      if (this.hoveredId !== null) {
        this.hoveredId = null;
        this.hoverParticles = [];
        this.callbacks.onHover(null);
      }
      this.canvas.style.cursor = 'grab';
    }
  };

  private handlePointerUp = (e: PointerEvent) => {
    const rect = this.canvas.getBoundingClientRect();
    const sx = e.clientX - rect.left;
    const sy = e.clientY - rect.top;

    if (this.dragNode) {
      this.dragNode.fx = null;
      this.dragNode.fy = null;
      this.sim?.alphaTarget(0);
      if (!this.hasMoved) {
        this.callbacks.onSelect(this.dragNode.id);
      }
      this.dragNode = null;
    } else if (this.isPanning) {
      this.isPanning = false;
      this.canvas.style.cursor = 'grab';
      if (!this.hasMoved) {
        const hit = this.hitTest(sx, sy);
        this.callbacks.onSelect(hit ? hit.id : null);
      }
    }

    try {
      this.canvas.releasePointerCapture(e.pointerId);
    } catch {
      // ignore if already released
    }
  };

  private handleWheel = (e: WheelEvent) => {
    e.preventDefault();
    const rect = this.canvas.getBoundingClientRect();
    const sx = e.clientX - rect.left;
    const sy = e.clientY - rect.top;

    // Gentle proportional wheel zoom toward pointer around target transform
    const delta = Math.max(-180, Math.min(180, e.deltaY));
    const zoomFactor = Math.exp(-delta * 0.00145);
    const nextScale = Math.max(0.12, Math.min(4.5, this.targetScale * zoomFactor));
    const wx = (sx - this.targetTx) / this.targetScale;
    const wy = (sy - this.targetTy) / this.targetScale;
    this.targetScale = nextScale;
    this.targetTx = sx - wx * nextScale;
    this.targetTy = sy - wy * nextScale;

    if (this.reducedMotion) {
      this.scale = this.targetScale;
      this.tx = this.targetTx;
      this.ty = this.targetTy;
    }
  };

  private bindEvents() {
    this.canvas.addEventListener('pointerdown', this.handlePointerDown);
    this.canvas.addEventListener('pointermove', this.handlePointerMove);
    this.canvas.addEventListener('pointerup', this.handlePointerUp);
    this.canvas.addEventListener('pointercancel', this.handlePointerUp);
    this.canvas.addEventListener('wheel', this.handleWheel, { passive: false });
  }

  private startLoop() {
    const loop = (ts: number) => {
      const dt = this.lastFrameTs ? Math.min(0.05, (ts - this.lastFrameTs) / 1000) : 0.016;
      this.lastFrameTs = ts;
      this.drawScene(this.ctx, this.width, this.height, this.dpr, dt, false);
      this.rafId = requestAnimationFrame(loop);
    };
    this.rafId = requestAnimationFrame(loop);
  }

  private drawBackdrop(ctx: CanvasRenderingContext2D, width: number, height: number) {
    // Deep nocturnal cosmos radial gradient
    const cx = width * 0.52;
    const cy = height * 0.45;
    const outerR = Math.hypot(width, height) * 0.65;
    const bg = ctx.createRadialGradient(cx, cy, 0, cx, cy, outerR);
    bg.addColorStop(0, '#0a1026');
    bg.addColorStop(0.5, '#070b1a');
    bg.addColorStop(1, '#04060f');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, width, height);

    // Subtle atmospheric corner nebula washes (very low contrast so stars shine)
    const wash1 = ctx.createRadialGradient(
      width * 0.16,
      height * 0.18,
      0,
      width * 0.16,
      height * 0.18,
      Math.max(width, height) * 0.52
    );
    wash1.addColorStop(0, 'rgba(99, 102, 241, 0.09)');
    wash1.addColorStop(0.55, 'rgba(76, 29, 149, 0.03)');
    wash1.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = wash1;
    ctx.fillRect(0, 0, width, height);

    const wash2 = ctx.createRadialGradient(
      width * 0.86,
      height * 0.82,
      0,
      width * 0.86,
      height * 0.82,
      Math.max(width, height) * 0.5
    );
    wash2.addColorStop(0, 'rgba(34, 211, 238, 0.065)');
    wash2.addColorStop(0.5, 'rgba(14, 116, 144, 0.025)');
    wash2.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = wash2;
    ctx.fillRect(0, 0, width, height);

    // Multi-layer parallax twinkling starfield
    const t = this.reducedMotion ? 0 : this.elapsed;
    for (const star of this.stars) {
      let sx = (star.nx * width + this.tx * star.parallax) % width;
      let sy = (star.ny * height + this.ty * star.parallax) % height;
      if (sx < 0) sx += width;
      if (sy < 0) sy += height;

      const twinkle = 0.7 + 0.3 * Math.sin(t * star.twinkleSpeed + star.phase);
      const alpha = star.alpha * twinkle;

      ctx.fillStyle = rgba(star.color, alpha);
      ctx.beginPath();
      ctx.arc(sx, sy, star.size, 0, Math.PI * 2);
      ctx.fill();

      if (star.glint && alpha > 0.36) {
        const len = star.size * 3.1;
        ctx.strokeStyle = rgba(star.color, alpha * 0.35);
        ctx.lineWidth = 0.65;
        ctx.beginPath();
        ctx.moveTo(sx - len, sy);
        ctx.lineTo(sx + len, sy);
        ctx.moveTo(sx, sy - len);
        ctx.lineTo(sx, sy + len);
        ctx.stroke();
      }
    }
  }

  private drawNebulaClouds(
    ctx: CanvasRenderingContext2D,
    hasBlast: boolean,
    selectedId: string | null
  ) {
    const t = this.reducedMotion ? 0 : this.elapsed;
    const nebulaDim = 1 - this.blastBlend * 0.72;

    ctx.save();
    ctx.globalCompositeOperation = 'screen';

    for (const cloud of this.clusterClouds) {
      const breathe = 1 + Math.sin(t * 0.42 + cloud.phase) * 0.055;
      const driftX = Math.cos(t * 0.18 + cloud.phase) * 5;
      const driftY = Math.sin(t * 0.22 + cloud.phase) * 5;
      const r = cloud.radius * breathe;
      const alphaBase = (cloud.count >= 4 ? 0.125 : 0.09) * nebulaDim;

      const grad = ctx.createRadialGradient(
        cloud.x + driftX,
        cloud.y + driftY,
        0,
        cloud.x + driftX,
        cloud.y + driftY,
        r
      );
      grad.addColorStop(0, rgba(cloud.color, alphaBase));
      grad.addColorStop(0.42, rgba(cloud.color, alphaBase * 0.48));
      grad.addColorStop(0.76, rgba(cloud.color, alphaBase * 0.12));
      grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(cloud.x + driftX, cloud.y + driftY, r, 0, Math.PI * 2);
      ctx.fill();

      // Secondary wispy offset puff for organic nebula texture
      const ox = cloud.x + Math.cos(cloud.phase * 2.1) * (r * 0.22) - driftX * 0.6;
      const oy = cloud.y + Math.sin(cloud.phase * 1.7) * (r * 0.18) + driftY * 0.6;
      const r2 = r * 0.64;
      const grad2 = ctx.createRadialGradient(ox, oy, 0, ox, oy, r2);
      grad2.addColorStop(0, rgba(cloud.color, alphaBase * 0.55));
      grad2.addColorStop(0.6, rgba(cloud.color, alphaBase * 0.14));
      grad2.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = grad2;
      ctx.beginPath();
      ctx.arc(ox, oy, r2, 0, Math.PI * 2);
      ctx.fill();
    }

    // Soft radiant spotlight behind the selected Blast-Radius origin
    if (hasBlast && selectedId) {
      const origin = this.simNodeMap.get(selectedId);
      if (origin) {
        const pulse = 1 + Math.sin(t * 1.4) * 0.08;
        const glowR = (origin.radius * 5.2 + 120) * pulse;
        const grad = ctx.createRadialGradient(origin.x, origin.y, 0, origin.x, origin.y, glowR);
        grad.addColorStop(0, rgba(BLAST_COLORS.origin, 0.22 * this.blastBlend));
        grad.addColorStop(0.28, rgba(BLAST_COLORS.hop1, 0.16 * this.blastBlend));
        grad.addColorStop(0.62, rgba(BLAST_COLORS.upstream, 0.06 * this.blastBlend));
        grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(origin.x, origin.y, glowR, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    ctx.restore();
  }

  private drawCometParticles(
    ctx: CanvasRenderingContext2D,
    particles: CometParticle[],
    visibleIds: Set<string>,
    dt: number,
    isExport: boolean
  ) {
    if (particles.length === 0) return;

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';

    const tailSegments = 7;
    for (const p of particles) {
      const src = p.link.source;
      const dst = p.link.target;
      if (!visibleIds.has(src.id) || !visibleIds.has(dst.id)) continue;

      if (!isExport && !this.reducedMotion) {
        p.t = (p.t + dt * p.speed) % 1;
      }

      const { cx, cy } = getEdgeControlPoint(src.x, src.y, dst.x, dst.y, p.link.curveFactor);
      const scaleInv = 1 / Math.max(0.62, this.scale);
      const headT = p.direction === 1 ? p.t : 1 - p.t;

      // Fading curved comet tail
      let prev = evalQuadBezier(src.x, src.y, cx, cy, dst.x, dst.y, headT);
      for (let i = 1; i <= tailSegments; i++) {
        const frac = i / tailSegments;
        const backOffset = p.tailLength * frac;
        const segT = p.direction === 1 ? p.t - backOffset : 1 - (p.t - backOffset);
        if (segT < 0 || segT > 1) break;

        const curr = evalQuadBezier(src.x, src.y, cx, cy, dst.x, dst.y, segT);
        const segAlpha = (1 - frac) * (1 - frac) * (p.isHover ? 0.65 : 0.85);
        ctx.strokeStyle = rgba(p.color, segAlpha);
        ctx.lineWidth = Math.max(0.8, p.headSize * (1 - frac * 0.68) * 1.15) * scaleInv;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(prev.x, prev.y);
        ctx.lineTo(curr.x, curr.y);
        ctx.stroke();
        prev = curr;
      }

      // Soft bloom around comet head + hot ivory core
      const headPos = evalQuadBezier(src.x, src.y, cx, cy, dst.x, dst.y, headT);
      const haloSize = p.headSize * 6.5 * scaleInv;
      ctx.globalAlpha = p.isHover ? 0.72 : 0.92;
      ctx.drawImage(
        this.getGlowSprite(p.color),
        headPos.x - haloSize / 2,
        headPos.y - haloSize / 2,
        haloSize,
        haloSize
      );

      ctx.globalAlpha = 1;
      ctx.fillStyle = '#fffaf5';
      ctx.beginPath();
      ctx.arc(headPos.x, headPos.y, Math.max(1.4, p.headSize * 0.62) * scaleInv, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  }

  private drawShockwaves(
    ctx: CanvasRenderingContext2D,
    hasBlast: boolean,
    selectedId: string | null,
    dt: number
  ) {
    // Advance one-shot selection shockwaves
    for (let i = this.shockwaves.length - 1; i >= 0; i--) {
      const sw = this.shockwaves[i];
      sw.age += dt;
      if (sw.age >= sw.duration) {
        this.shockwaves.splice(i, 1);
      }
    }

    if (this.shockwaves.length === 0 && !(hasBlast && selectedId && !this.reducedMotion)) return;

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const scaleInv = 1 / Math.max(0.65, this.scale);

    for (const sw of this.shockwaves) {
      if (sw.age < 0) continue;
      const sn = this.simNodeMap.get(sw.nodeId);
      if (!sn) continue;
      const p = sw.age / sw.duration;
      const eased = easeOutCubic(p);
      const r = sn.radius + (sw.maxRadius - sn.radius) * eased;
      const alpha = (1 - p) * (1 - p) * 0.62;

      ctx.strokeStyle = rgba(sw.color, alpha);
      ctx.lineWidth = sw.lineWidth * (1 - p * 0.55) * scaleInv;
      ctx.beginPath();
      ctx.arc(sn.x, sn.y, r, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Gentle continuous ambient ripple around active origin node
    if (hasBlast && selectedId && !this.reducedMotion) {
      const origin = this.simNodeMap.get(selectedId);
      if (origin) {
        for (let k = 0; k < 2; k++) {
          const cycle = ((this.elapsed * 0.34 + k * 0.5) % 1);
          const eased = easeOutCubic(cycle);
          const r = origin.radius + 8 + eased * 68;
          const alpha = (1 - cycle) * (1 - cycle) * 0.34 * this.blastBlend;
          ctx.strokeStyle = rgba(k === 0 ? BLAST_COLORS.origin : BLAST_COLORS.hop1, alpha);
          ctx.lineWidth = 1.45 * scaleInv;
          ctx.beginPath();
          ctx.arc(origin.x, origin.y, r, 0, Math.PI * 2);
          ctx.stroke();
        }
      }
    }

    ctx.restore();
  }

  private drawScene(
    ctx: CanvasRenderingContext2D,
    width: number,
    height: number,
    dpr: number,
    dt: number,
    isExport: boolean
  ) {
    if (!isExport) {
      this.elapsed += dt;
      this.entranceElapsed += dt;

      // Smooth buttery camera interpolation toward target transform
      if (!this.isPanning) {
        const camLerp = this.reducedMotion ? 1 : 1 - Math.exp(-9.5 * dt);
        this.tx += (this.targetTx - this.tx) * camLerp;
        this.ty += (this.targetTy - this.ty) * camLerp;
        this.scale += (this.targetScale - this.scale) * camLerp;
      }

      // Periodically refresh cluster nebula positions while simulation settles or drags
      this.clusterRefreshTimer += dt;
      if (this.dragNode || this.clusterRefreshTimer > 0.25) {
        this.clusterRefreshTimer = 0;
        if (this.dragNode || (this.sim && this.sim.alpha() > 0.01) || this.clusterClouds.length === 0) {
          this.rebuildClusterClouds();
        }
      }
    }

    const { selectedId, blast, visibleIds, highlightCycles } = this.options;
    const hasBlast = Boolean(selectedId && blast);
    const upSet = blast?.upstream;
    const downSet = blast?.downstream;
    const manyNodes = this.simNodes.length > 400;

    // Smooth global blast blend (for nebula dimming & passive edges)
    const targetBlastBlend = hasBlast ? 1 : 0;
    const blendLerp = isExport || this.reducedMotion ? 1 : 1 - Math.exp(-8 * dt);
    this.blastBlend += (targetBlastBlend - this.blastBlend) * blendLerp;

    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // 1. Deep-space cosmos backdrop + twinkling parallax starfield
    this.drawBackdrop(ctx, width, height);

    ctx.translate(this.tx, this.ty);
    ctx.scale(this.scale, this.scale);

    // 2. Soft breathing radial nebula clouds behind directory clusters
    this.drawNebulaClouds(ctx, hasBlast, selectedId);

    // 3. Subtle constellation cluster labels (floating cleanly above each nebula)
    const showClusterLabels = this.scale < 1.35 && this.blastBlend < 0.75;
    if (showClusterLabels && this.clusterClouds.length > 1) {
      const clusterAlpha =
        Math.max(0, Math.min(1, (1.35 - this.scale) / 0.55)) *
        (1 - this.blastBlend) *
        0.38;
      if (clusterAlpha > 0.02) {
        const fontSize = Math.max(9.5, Math.min(13.5, 11.5 / Math.max(0.55, Math.sqrt(this.scale))));
        ctx.save();
        ctx.font = `600 ${fontSize}px "Inter", system-ui, -apple-system, sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'bottom';
        for (const cloud of this.clusterClouds) {
          const text = cloud.dir === '.' ? 'ROOT' : cloud.dir.toUpperCase();
          ctx.fillStyle = rgba(cloud.color, clusterAlpha);
          ctx.fillText(text, cloud.x, cloud.minY - 14);
        }
        ctx.restore();
      }
    }

    // 4. Curved orbital edges
    const activeLinks: Array<{ link: SimLink; color: string; width: number; alpha: number }> = [];
    const passiveEdgeBaseAlpha = manyNodes ? 0.14 : 0.24;
    const passiveEdgeAlpha = passiveEdgeBaseAlpha * (1 - this.blastBlend * 0.76);

    ctx.lineWidth = (manyNodes ? 0.75 : 1.05) / Math.max(0.52, this.scale);
    ctx.beginPath();
    for (const link of this.simLinks) {
      const sId = link.source.id;
      const tId = link.target.id;
      if (!visibleIds.has(sId) || !visibleIds.has(tId)) continue;

      if (hasBlast && upSet && downSet) {
        const isDownEdge =
          (tId === selectedId && downSet.has(sId)) ||
          (downSet.has(tId) && downSet.has(sId) && downSet.get(sId)! > downSet.get(tId)!);
        if (isDownEdge) {
          const depth = downSet.get(sId) ?? 1;
          activeLinks.push({
            link,
            color: getDownstreamColor(depth),
            width: depth === 1 ? 2.2 : 1.55,
            alpha: depth === 1 ? 0.92 : 0.72,
          });
          continue;
        }
        const isUpEdge =
          (sId === selectedId && upSet.has(tId)) ||
          (upSet.has(sId) && upSet.has(tId) && upSet.get(tId)! > upSet.get(sId)!);
        if (isUpEdge) {
          activeLinks.push({
            link,
            color: BLAST_COLORS.upstream,
            width: 1.75,
            alpha: 0.84,
          });
          continue;
        }
      } else if (highlightCycles && this.cycleEdgeKeys.has(`${sId}=>${tId}`)) {
        activeLinks.push({
          link,
          color: BLAST_COLORS.cycle,
          width: 1.85,
          alpha: 0.85,
        });
        continue;
      } else if (this.hoveredId && (sId === this.hoveredId || tId === this.hoveredId)) {
        activeLinks.push({
          link,
          color: sId === this.hoveredId ? BLAST_COLORS.upstream : BLAST_COLORS.hop1,
          width: 1.65,
          alpha: 0.88,
        });
        continue;
      }

      // Passive base curved orbital edge batched into a single path for 60fps
      const { cx, cy } = getEdgeControlPoint(
        link.source.x,
        link.source.y,
        link.target.x,
        link.target.y,
        link.curveFactor
      );
      ctx.moveTo(link.source.x, link.source.y);
      ctx.quadraticCurveTo(cx, cy, link.target.x, link.target.y);
    }
    ctx.strokeStyle = `rgba(148, 178, 226, ${passiveEdgeAlpha})`;
    ctx.stroke();

    // Highlighted curved orbital edges with luminous outer aura + curved arrowhead
    const showArrows = this.scale >= 0.42 || hasBlast;
    const arrowSize = Math.max(5.8, 7.6 / Math.max(0.6, this.scale));
    for (const item of activeLinks) {
      const { link, color, width: lw, alpha } = item;
      const { cx, cy } = getEdgeControlPoint(
        link.source.x,
        link.source.y,
        link.target.x,
        link.target.y,
        link.curveFactor
      );
      const scaledW = lw / Math.max(0.65, this.scale * 0.85);

      ctx.save();
      // Outer soft glow line
      ctx.globalCompositeOperation = 'lighter';
      ctx.strokeStyle = rgba(color, alpha * 0.28);
      ctx.lineWidth = scaledW * 3.1;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(link.source.x, link.source.y);
      ctx.quadraticCurveTo(cx, cy, link.target.x, link.target.y);
      ctx.stroke();

      // Crisp luminous core line
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = alpha;
      ctx.strokeStyle = color;
      ctx.fillStyle = color;
      ctx.lineWidth = scaledW;
      ctx.beginPath();
      ctx.moveTo(link.source.x, link.source.y);
      ctx.quadraticCurveTo(cx, cy, link.target.x, link.target.y);
      ctx.stroke();

      if (showArrows) {
        drawCurvedArrowhead(
          ctx,
          cx,
          cy,
          link.target.x,
          link.target.y,
          link.target.radius,
          arrowSize
        );
      }
      ctx.restore();
    }

    // 5. Glowing comet trails flowing along blast-radius & hovered arcs
    this.drawCometParticles(ctx, this.blastParticles, visibleIds, dt, isExport);
    if (!hasBlast) {
      this.drawCometParticles(ctx, this.hoverParticles, visibleIds, dt, isExport);
    }

    // 6. Expanding blast-radius shockwaves
    this.drawShockwaves(ctx, hasBlast, selectedId, dt);

    // 7. Luminous celestial nodes with organic breathing & smooth entrance
    const t = this.reducedMotion ? 0 : this.elapsed;
    const nodeLerp = isExport || this.reducedMotion ? 1 : 1 - Math.exp(-9.5 * dt);

    for (const sn of this.simNodes) {
      if (!visibleIds.has(sn.id)) continue;

      const isOrigin = sn.id === selectedId;
      const isHover = sn.id === this.hoveredId;
      const upDepth = upSet?.get(sn.id);
      const downDepth = downSet?.get(sn.id);

      let fill = sn.baseColor;
      let targetAlpha = 0.96;
      let targetGlow = sn.data.isGod ? 0.95 : 0.56;
      let ringColor: string | null = null;
      let targetRing = 0;
      let ringWidth = 1.5;

      if (hasBlast) {
        if (isOrigin) {
          fill = BLAST_COLORS.origin;
          targetAlpha = 1;
          targetGlow = 1.55;
          ringColor = BLAST_COLORS.origin;
          targetRing = 0.85;
          ringWidth = 2.4;
        } else if (downDepth !== undefined) {
          fill = getDownstreamColor(downDepth);
          targetAlpha = downDepth === 1 ? 1 : downDepth === 2 ? 0.94 : 0.88;
          targetGlow = downDepth === 1 ? 1.25 : 0.88;
          ringColor = fill;
          targetRing = downDepth === 1 ? 0.65 : 0.35;
          ringWidth = downDepth === 1 ? 1.8 : 1.3;
        } else if (upDepth !== undefined) {
          fill = BLAST_COLORS.upstream;
          targetAlpha = 0.94;
          targetGlow = 0.92;
          ringColor = BLAST_COLORS.upstream;
          targetRing = 0.45;
          ringWidth = 1.4;
        } else {
          targetAlpha = 0.14;
          targetGlow = 0.08;
        }
      } else {
        if (highlightCycles && sn.data.inCycle) {
          ringColor = BLAST_COLORS.cycle;
          targetRing = 0.68;
          targetGlow = 0.98;
          ringWidth = 2.0;
        } else if (sn.data.isGod) {
          ringColor = BLAST_COLORS.god;
          targetRing = 0.55;
          targetGlow = 0.92;
          ringWidth = 1.75;
        }
      }

      if (isHover && !isOrigin) {
        ringColor = '#fffaf5';
        ringWidth = 2;
        targetAlpha = 1;
        targetGlow = Math.max(targetGlow, 1.3);
        targetRing = Math.max(targetRing, 0.85);
      }

      // Smoothly interpolate visual emphasis
      sn.displayAlpha += (targetAlpha - sn.displayAlpha) * nodeLerp;
      sn.displayGlow += (targetGlow - sn.displayGlow) * nodeLerp;
      sn.displayRing += (targetRing - sn.displayRing) * nodeLerp;

      // Spring entrance scale-in on repo load
      const localEntrance = (this.entranceElapsed - sn.entranceDelay) / 0.58;
      const entranceScale = isExport || this.reducedMotion ? 1 : easeOutBack(localEntrance);
      if (entranceScale <= 0.01) continue;

      // Gentle organic breathing
      const breatheAmp = isOrigin ? 0.055 : isHover ? 0.045 : sn.data.isGod ? 0.038 : 0.025;
      const breathe = 1 + Math.sin(t * (isOrigin ? 2.6 : 1.7) + sn.phase) * breatheAmp;
      const r = sn.radius * entranceScale * breathe * (isHover ? 1.12 : 1);

      const alpha = sn.displayAlpha * Math.min(1, localEntrance * 1.6 + 0.05);

      ctx.save();
      ctx.globalAlpha = Math.max(0, Math.min(1, alpha));

      // Outer luminous aura bloom via cached offscreen sprite
      if (sn.displayGlow > 0.05 && (!manyNodes || sn.displayGlow > 0.4 || !hasBlast)) {
        const largeRepo = this.simNodes.length > 250;
        const glowRadius = r * ((largeRepo ? 2.4 : 3.2) + sn.displayGlow * (largeRepo ? 1.0 : 1.6));
        const sprite = this.getGlowSprite(fill);
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = Math.min(0.95, alpha * Math.min(0.85, sn.displayGlow * (largeRepo ? 0.34 : 0.48)));
        ctx.drawImage(sprite, sn.x - glowRadius, sn.y - glowRadius, glowRadius * 2, glowRadius * 2);
        ctx.restore();
      }

      // Delicate breathing halo ring on origin / hover / god / cycle / hop1
      if (ringColor && sn.displayRing > 0.04) {
        const ringPulse = Math.sin(t * 2.4 + sn.phase) * 1.3;
        ctx.beginPath();
        ctx.arc(sn.x, sn.y, r + (isOrigin ? 6.5 : 4.2) + ringPulse, 0, Math.PI * 2);
        ctx.strokeStyle = rgba(ringColor, sn.displayRing * alpha * 0.78);
        ctx.lineWidth = ringWidth / Math.max(0.62, this.scale);
        ctx.stroke();
      }

      // Jewel-tone luminous core gradient
      const hiX = sn.x - r * 0.3;
      const hiY = sn.y - r * 0.3;
      const coreGrad = ctx.createRadialGradient(hiX, hiY, r * 0.06, sn.x, sn.y, r);
      coreGrad.addColorStop(0, '#fffdf9');
      coreGrad.addColorStop(0.28, fill);
      coreGrad.addColorStop(0.88, fill);
      coreGrad.addColorStop(1, rgba(fill, 0.72));

      ctx.beginPath();
      ctx.arc(sn.x, sn.y, r, 0, Math.PI * 2);
      ctx.fillStyle = coreGrad;
      ctx.fill();

      // Subtle crisp dark edge only for clean contrast against bright neighbors
      ctx.lineWidth = (isOrigin ? 1.6 : 0.85) / Math.max(0.6, this.scale);
      ctx.strokeStyle = isOrigin ? 'rgba(255, 255, 255, 0.85)' : 'rgba(6, 10, 22, 0.55)';
      ctx.stroke();

      // Crisp inner specular highlight glint
      if (r >= 4.2) {
        ctx.fillStyle = 'rgba(255, 255, 255, 0.78)';
        ctx.beginPath();
        ctx.arc(sn.x - r * 0.28, sn.y - r * 0.28, Math.max(0.9, r * 0.22), 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.restore();
    }

    // Return to screen space for razor-sharp, collision-culled editorial pill labels
    ctx.restore();
    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // 8. Screen-space priority-sorted floating pill labels with bounding-box collision culling
    const labelFontSize = 10.5;
    ctx.font = `500 ${labelFontSize}px "Inter", system-ui, -apple-system, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    const pillH = 19;
    const padX = 7.5;
    const pillRadius = pillH / 2;
    const labelLerp = isExport || this.reducedMotion ? 1 : 1 - Math.exp(-11 * dt);

    interface LabelCandidate {
      sn: SimNode;
      priority: number;
      sx: number;
      sy: number;
      px: number;
      py: number;
      pillW: number;
      isOrigin: boolean;
      isHover: boolean;
      inBlast: boolean;
      accent: string;
    }

    const candidates: LabelCandidate[] = [];
    for (const sn of this.simNodes) {
      if (!visibleIds.has(sn.id)) {
        sn.labelAlpha = 0;
        continue;
      }
      const isOrigin = sn.id === selectedId;
      const isHover = sn.id === this.hoveredId;
      const downDepth = downSet?.get(sn.id);
      const upDepth = upSet?.get(sn.id);
      const inBlast = hasBlast && (isOrigin || upDepth !== undefined || downDepth !== undefined);

      const eligible = hasBlast
        ? inBlast &&
          (isOrigin ||
            isHover ||
            (downDepth ?? 99) <= 2 ||
            (upDepth ?? 99) === 1 ||
            this.scale >= 0.75)
        : isHover ||
          sn.data.isGod ||
          (this.scale >= 0.95 && !manyNodes) ||
          this.scale >= 1.35 ||
          (!manyNodes && this.simNodes.length <= 80 && this.scale >= 0.52);

      if (!eligible) {
        sn.labelAlpha += (0 - sn.labelAlpha) * labelLerp;
        continue;
      }

      const sx = sn.x * this.scale + this.tx;
      const sy = sn.y * this.scale + this.ty;
      const screenR = sn.radius * this.scale;
      const label = sn.data.name;
      const pillW = ctx.measureText(label).width + padX * 2;
      const px = sx - pillW / 2;
      const py = sy + screenR + 6;

      // Skip off-screen labels early
      if (px + pillW < -20 || px > width + 20 || py + pillH < -20 || py > height + 20) {
        sn.labelAlpha += (0 - sn.labelAlpha) * labelLerp;
        continue;
      }

      const degree = sn.data.fanIn + sn.data.fanOut;
      let priority = degree * 10;
      if (isOrigin) priority = 100000;
      else if (isHover) priority = 95000;
      else if (hasBlast && downDepth === 1) priority = 80000 + degree * 10;
      else if (hasBlast && upDepth === 1) priority = 75000 + degree * 10;
      else if (hasBlast && downDepth === 2) priority = 60000 + degree * 10;
      else if (hasBlast && inBlast) priority = 52000 + degree * 10;
      else if (sn.data.isGod) priority = 48000 + degree * 10;
      else if (highlightCycles && sn.data.inCycle) priority = 44000 + degree * 10;

      const accent = isOrigin
        ? BLAST_COLORS.origin
        : isHover
          ? '#e0f2fe'
          : hasBlast && downDepth !== undefined
            ? getDownstreamColor(downDepth)
            : hasBlast && upDepth !== undefined
              ? BLAST_COLORS.upstream
              : sn.data.isGod
                ? BLAST_COLORS.god
                : highlightCycles && sn.data.inCycle
                  ? BLAST_COLORS.cycle
                  : sn.baseColor;

      candidates.push({ sn, priority, sx, sy, px, py, pillW, isOrigin, isHover, inBlast, accent });
    }

    // Sort highest-priority labels first and reject overlapping bounding boxes
    candidates.sort((a, b) => b.priority - a.priority);
    const placed: Array<{ x1: number; y1: number; x2: number; y2: number }> = [];
    const padBoxX = 5;
    const padBoxY = 4;

    const acceptedSet = new Set<SimNode>();
    for (const c of candidates) {
      const x1 = c.px - padBoxX;
      const y1 = c.py - padBoxY;
      const x2 = c.px + c.pillW + padBoxX;
      const y2 = c.py + pillH + padBoxY;

      let collides = false;
      if (!c.isOrigin && !c.isHover) {
        for (const b of placed) {
          if (x1 < b.x2 && x2 > b.x1 && y1 < b.y2 && y2 > b.y1) {
            collides = true;
            break;
          }
        }
      }

      if (collides) {
        c.sn.labelAlpha += (0 - c.sn.labelAlpha) * labelLerp;
        continue;
      }

      placed.push({ x1, y1, x2, y2 });
      acceptedSet.add(c.sn);
      c.sn.labelAlpha += (1 - c.sn.labelAlpha) * labelLerp;
    }

    // Draw accepted labels back-to-front so origin & hover always sit on top
    for (let i = candidates.length - 1; i >= 0; i--) {
      const c = candidates[i];
      if (!acceptedSet.has(c.sn) && c.sn.labelAlpha < 0.04) continue;
      if (c.sn.labelAlpha < 0.03) continue;

      ctx.save();
      ctx.globalAlpha = c.sn.labelAlpha;

      // Soft colored ambient glow behind origin & hover pills
      if (c.isOrigin || c.isHover) {
        const gSize = Math.max(c.pillW * 0.9, 44);
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = c.sn.labelAlpha * (c.isOrigin ? 0.34 : 0.25);
        const sprite = this.getGlowSprite(c.accent);
        ctx.drawImage(
          sprite,
          c.sx - gSize,
          c.py + pillH / 2 - gSize * 0.52,
          gSize * 2,
          gSize * 1.04
        );
        ctx.restore();
      }

      // Frosted obsidian pill body
      traceRoundedRect(ctx, c.px, c.py, c.pillW, pillH, pillRadius);
      ctx.fillStyle = c.isOrigin
        ? 'rgba(15, 22, 42, 0.92)'
        : c.isHover
          ? 'rgba(13, 20, 38, 0.9)'
          : 'rgba(7, 11, 24, 0.78)';
      ctx.fill();

      // Delicate luminous hairline border
      ctx.lineWidth = c.isOrigin || c.isHover ? 1.1 : 0.75;
      ctx.strokeStyle =
        c.isOrigin || c.isHover
          ? rgba(c.accent, 0.68)
          : c.inBlast
            ? rgba(c.accent, 0.38)
            : 'rgba(255, 255, 255, 0.13)';
      ctx.stroke();

      // Label text
      ctx.fillStyle = c.isOrigin
        ? '#ffffff'
        : c.isHover
          ? '#f8fafc'
          : c.inBlast
            ? '#eef2ff'
            : 'rgba(226, 232, 240, 0.92)';
      ctx.fillText(c.sn.data.name, c.sx, c.py + pillH / 2 + 0.5);

      ctx.restore();
    }

    ctx.restore();
  }

  public dispose() {
    if (this.rafId !== null) cancelAnimationFrame(this.rafId);
    this.sim?.stop();
    this.glowSpriteCache.clear();
    this.canvas.removeEventListener('pointerdown', this.handlePointerDown);
    this.canvas.removeEventListener('pointermove', this.handlePointerMove);
    this.canvas.removeEventListener('pointerup', this.handlePointerUp);
    this.canvas.removeEventListener('pointercancel', this.handlePointerUp);
    this.canvas.removeEventListener('wheel', this.handleWheel);
  }
}
