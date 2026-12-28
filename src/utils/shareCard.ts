import type { TechStackInfo } from '../engine/techStack';
import type { GraphData, GraphNode } from '../engine/types';
import { LANGUAGE_COLORS, LANGUAGE_LABELS } from '../renderer/colors';

export type ShareCardFormat = 'landscape' | 'square' | 'mobile';

export interface ShareCardOptions {
  format: ShareCardFormat;
  repoName: string;
  repoSource: 'demo' | 'local' | 'github';
  graph: GraphData;
  techStack: TechStackInfo;
  sourceCanvas: HTMLCanvasElement | null;
  renderSnapshot?: (width: number, height: number, dpr?: number) => HTMLCanvasElement | null;
  includeDiagnostics?: boolean;
  generatedAt?: Date;
}

export interface ShareCardSpec {
  width: number;
  height: number;
  scale: number;
  label: string;
  shortLabel: string;
}

export const SHARE_CARD_SPECS: Record<ShareCardFormat, ShareCardSpec> = {
  landscape: {
    width: 1200,
    height: 630,
    scale: 2,
    label: '1200×630 Landscape',
    shortLabel: '1200×630',
  },
  square: {
    width: 1080,
    height: 1080,
    scale: 2,
    label: '1080×1080 Square',
    shortLabel: '1080×1080',
  },
  mobile: {
    width: 540,
    height: 960,
    scale: 2,
    label: '1080×1920 Mobile',
    shortLabel: '1080×1920',
  },
};

const PALETTE = {
  bg: '#080a0f',
  bgTop: '#0b0e15',
  viewportBg: '#06080d',
  surfaceTag: 'rgba(255, 255, 255, 0.045)',
  line: 'rgba(255, 255, 255, 0.09)',
  lineStrong: 'rgba(255, 255, 255, 0.16)',
  lineTick: 'rgba(255, 255, 255, 0.24)',
  textPrimary: '#f4f6fa',
  textSecondary: '#b4bccb',
  textMuted: '#788296',
  textFaint: '#576073',
  warnCycle: '#e57385',
  warnGod: '#d9b566',
  okDot: '#63b897',
};

const FONT_SANS = `'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif`;
const FONT_MONO = `'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, monospace`;

const SOURCE_LABELS: Record<ShareCardOptions['repoSource'], string> = {
  github: 'GitHub',
  local: 'Local',
  demo: 'Demo',
};

const CATEGORY_DOT_COLORS: Record<string, string> = {
  framework: '#9eb4d4',
  ui: '#89b4b8',
  data: '#b5a8cc',
  build: '#a6aebc',
  test: '#89b39f',
  infra: '#bfa98a',
};

function formatCompactNumber(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1).replace(/\.0$/, '')}M`;
  if (n >= 10_000) return `${(n / 1_000).toFixed(1).replace(/\.0$/, '')}k`;
  return n.toLocaleString('en-US');
}

function formatDateStamp(date: Date): string {
  const months = [
    'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
    'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
  ];
  return `${months[date.getMonth()]} ${date.getDate()}, ${date.getFullYear()}`;
}

function getSafeFilenameSlug(repoName: string): string {
  const slug = repoName
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
  return slug || 'repository';
}

function getTopHubs(graph: GraphData, limit = 3): GraphNode[] {
  return [...graph.nodes]
    .sort((a, b) => {
      const degA = a.fanIn + a.fanOut;
      const degB = b.fanIn + b.fanOut;
      if (degB !== degA) return degB - degA;
      if (b.fanIn !== a.fanIn) return b.fanIn - a.fanIn;
      return b.loc - a.loc;
    })
    .slice(0, limit);
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

function truncateText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string {
  if (ctx.measureText(text).width <= maxWidth) return text;
  const ellipsis = '…';
  const ellW = ctx.measureText(ellipsis).width;
  if (maxWidth <= ellW) return ellipsis;
  let lo = 0;
  let hi = text.length;
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    if (ctx.measureText(text.slice(0, mid)).width + ellW <= maxWidth) {
      lo = mid;
    } else {
      hi = mid - 1;
    }
  }
  return text.slice(0, lo) + ellipsis;
}

function wrapTitleLines(
  ctx: CanvasRenderingContext2D,
  title: string,
  maxWidth: number,
  maxLines: number
): string[] {
  if (ctx.measureText(title).width <= maxWidth) return [title];

  // Prefer breaking cleanly after "/" for owner/repo slugs or "-" / "_" boundaries.
  const slashIdx = title.indexOf('/');
  if (slashIdx > 0 && slashIdx < title.length - 1 && maxLines >= 2) {
    const owner = title.slice(0, slashIdx + 1);
    const repo = title.slice(slashIdx + 1);
    if (ctx.measureText(owner).width <= maxWidth) {
      const rest = truncateText(ctx, repo, maxWidth);
      return [owner, rest];
    }
  }

  const tokens = title.split(/([\-_.\s/])/).filter(Boolean);
  const lines: string[] = [];
  let current = '';

  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i];
    const candidate = current + token;
    if (ctx.measureText(candidate).width <= maxWidth || !current) {
      current = candidate;
    } else {
      lines.push(current.trimEnd());
      if (lines.length === maxLines - 1) {
        const remaining = tokens.slice(i).join('');
        lines.push(truncateText(ctx, remaining.trimStart(), maxWidth));
        return lines;
      }
      current = token.trimStart();
    }
  }

  if (current) lines.push(truncateText(ctx, current.trimEnd(), maxWidth));
  return lines.slice(0, maxLines);
}

function drawOrbitGlyph(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  r: number
): void {
  ctx.save();
  ctx.strokeStyle = PALETTE.textSecondary;
  ctx.lineWidth = 1.25;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.stroke();

  ctx.fillStyle = PALETTE.textPrimary;
  ctx.beginPath();
  ctx.arc(cx, cy, Math.max(1.5, r * 0.28), 0, Math.PI * 2);
  ctx.fill();

  const orbX = cx + Math.cos(-Math.PI * 0.22) * r;
  const orbY = cy + Math.sin(-Math.PI * 0.22) * r;
  ctx.fillStyle = PALETTE.bg;
  ctx.beginPath();
  ctx.arc(orbX, orbY, 2.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = PALETTE.textPrimary;
  ctx.beginPath();
  ctx.arc(orbX, orbY, 1.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawRegistrationMarks(
  ctx: CanvasRenderingContext2D,
  fx: number,
  fy: number,
  fw: number,
  fh: number
): void {
  const tick = 8;
  ctx.save();
  ctx.strokeStyle = PALETTE.lineTick;
  ctx.lineWidth = 1;
  const corners: Array<[number, number, number, number]> = [
    [fx, fy, -1, -1],
    [fx + fw, fy, 1, -1],
    [fx, fy + fh, -1, 1],
    [fx + fw, fy + fh, 1, 1],
  ];
  for (const [cx, cy, dx, dy] of corners) {
    ctx.beginPath();
    ctx.moveTo(cx + dx * tick, cy);
    ctx.lineTo(cx, cy);
    ctx.lineTo(cx, cy + dy * tick);
    ctx.stroke();
  }
  ctx.restore();
}

function drawGalaxyViewport(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  sourceCanvas: HTMLCanvasElement | null,
  renderSnapshot: ShareCardOptions['renderSnapshot'],
  graph: GraphData,
  seamSide: 'left' | 'top'
): void {
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();

  ctx.fillStyle = PALETTE.viewportBg;
  ctx.fillRect(x, y, w, h);

  // Prefer tight-fitted purpose-built codebase snapshot (exact aspect ratio, zero starfield clutter)
  const snapshotCanvas = renderSnapshot ? renderSnapshot(Math.round(w), Math.round(h), 2) : null;
  const hasSnapshot =
    snapshotCanvas !== null && snapshotCanvas.width > 0 && snapshotCanvas.height > 0;
  const hasLiveCanvas =
    !hasSnapshot && sourceCanvas !== null && sourceCanvas.width > 0 && sourceCanvas.height > 0;

  if (hasSnapshot && snapshotCanvas) {
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(snapshotCanvas, x, y, w, h);

    // Whisper-light seam blend so nodes near the edges stay vivid & sharp
    if (seamSide === 'left') {
      const leftGrad = ctx.createLinearGradient(x, 0, x + 22, 0);
      leftGrad.addColorStop(0, 'rgba(8, 10, 15, 0.35)');
      leftGrad.addColorStop(1, 'rgba(8, 10, 15, 0)');
      ctx.fillStyle = leftGrad;
      ctx.fillRect(x, y, 22, h);
    } else {
      const topGrad = ctx.createLinearGradient(0, y, 0, y + 22);
      topGrad.addColorStop(0, 'rgba(8, 10, 15, 0.35)');
      topGrad.addColorStop(1, 'rgba(8, 10, 15, 0)');
      ctx.fillStyle = topGrad;
      ctx.fillRect(x, y, w, 22);
    }
  } else if (hasLiveCanvas && sourceCanvas) {
    const srcW = sourceCanvas.width;
    const srcH = sourceCanvas.height;
    const srcAspect = srcW / srcH;
    const dstAspect = w / h;

    // Fallback cover crop centered on live canvas
    let drawW: number;
    let drawH: number;
    if (srcAspect > dstAspect) {
      drawH = h;
      drawW = h * srcAspect;
    } else {
      drawW = w;
      drawH = w / srcAspect;
    }
    const drawX = x + (w - drawW) * 0.5;
    const drawY = y + (h - drawH) * 0.5;

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(sourceCanvas, drawX, drawY, drawW, drawH);

    if (seamSide === 'left') {
      const leftGrad = ctx.createLinearGradient(x, 0, x + 48, 0);
      leftGrad.addColorStop(0, 'rgba(8, 10, 15, 0.52)');
      leftGrad.addColorStop(1, 'rgba(8, 10, 15, 0)');
      ctx.fillStyle = leftGrad;
      ctx.fillRect(x, y, 48, h);
    } else {
      const topGrad = ctx.createLinearGradient(0, y, 0, y + 40);
      topGrad.addColorStop(0, 'rgba(8, 10, 15, 0.52)');
      topGrad.addColorStop(1, 'rgba(8, 10, 15, 0)');
      ctx.fillStyle = topGrad;
      ctx.fillRect(x, y, w, 40);
    }
  } else {
    // Minimal architectural dot-constellation fallback if canvas isn't available yet.
    const step = 36;
    ctx.fillStyle = 'rgba(255, 255, 255, 0.045)';
    for (let gx = x + step; gx < x + w - 12; gx += step) {
      for (let gy = y + step; gy < y + h - 12; gy += step) {
        ctx.fillRect(gx, gy, 1, 1);
      }
    }

    const sampleNodes = graph.nodes.slice(0, 32);
    const cx = x + w * 0.5;
    const cy = y + h * 0.5;
    const maxR = Math.min(w, h) * 0.36;
    const pts = sampleNodes.map((node, i) => {
      const angle = (i / Math.max(1, sampleNodes.length)) * Math.PI * 2 + (i % 3) * 0.25;
      const dist = maxR * (0.28 + ((i * 37) % 100) / 145);
      return {
        node,
        px: cx + Math.cos(angle) * dist,
        py: cy + Math.sin(angle) * dist,
      };
    });

    ctx.strokeStyle = 'rgba(255, 255, 255, 0.09)';
    ctx.lineWidth = 1;
    for (let i = 0; i < pts.length; i++) {
      const next = pts[(i * 3 + 1) % pts.length];
      ctx.beginPath();
      ctx.moveTo(pts[i].px, pts[i].py);
      ctx.lineTo(next.px, next.py);
      ctx.stroke();
    }

    for (const pt of pts) {
      const r = Math.min(6, Math.max(2.2, 1.8 + Math.sqrt(pt.node.fanIn + pt.node.fanOut)));
      ctx.fillStyle = LANGUAGE_COLORS[pt.node.language] || '#94a3c8';
      ctx.beginPath();
      ctx.arc(pt.px, pt.py, r, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Quiet inset caption inside viewport corner.
  const caption = hasSnapshot || hasLiveCanvas ? 'DEPENDENCY GRAPH' : 'DEPENDENCY MAP';
  ctx.font = `500 9.5px ${FONT_MONO}`;
  const capW = ctx.measureText(caption).width;
  const tagPadX = 8;
  const tagW = capW + tagPadX * 2;
  const tagH = 20;
  const tagX = x + w - tagW - 14;
  const tagY = y + h - tagH - 14;

  drawRoundedRect(ctx, tagX, tagY, tagW, tagH, 4);
  ctx.fillStyle = 'rgba(8, 10, 15, 0.72)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.1)';
  ctx.lineWidth = 1;
  ctx.stroke();

  ctx.fillStyle = 'rgba(226, 232, 240, 0.72)';
  ctx.textBaseline = 'middle';
  ctx.fillText(caption, tagX + tagPadX, tagY + tagH * 0.5 + 0.5);

  ctx.restore();
}

function drawMasthead(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  repoSource: ShareCardOptions['repoSource'],
  extraRight?: string
): number {
  const glyphSize = 6.5;
  drawOrbitGlyph(ctx, x + glyphSize, y + 10, glyphSize);

  ctx.save();
  ctx.font = `600 11px ${FONT_SANS}`;
  ctx.fillStyle = PALETTE.textMuted;
  ctx.textBaseline = 'middle';
  drawTrackedText(ctx, 'REPO GALAXY', x + glyphSize * 2 + 9, y + 10.5, 1.8);

  const sourceLabel = SOURCE_LABELS[repoSource].toUpperCase();
  ctx.font = `500 9.5px ${FONT_MONO}`;
  const tagTextW = ctx.measureText(sourceLabel).width;
  const tagW = tagTextW + 14;
  const tagH = 20;
  const tagX = x + width - tagW;
  const tagY = y;

  drawRoundedRect(ctx, tagX, tagY, tagW, tagH, 4);
  ctx.fillStyle = PALETTE.surfaceTag;
  ctx.fill();
  ctx.strokeStyle = PALETTE.line;
  ctx.lineWidth = 1;
  ctx.stroke();

  ctx.fillStyle = PALETTE.textSecondary;
  ctx.fillText(sourceLabel, tagX + 7, tagY + tagH * 0.5 + 0.5);

  if (extraRight) {
    ctx.font = `400 10.5px ${FONT_MONO}`;
    const exW = ctx.measureText(extraRight).width;
    ctx.fillStyle = PALETTE.textFaint;
    ctx.fillText(extraRight, tagX - exW - 14, y + 10.5);
  }
  ctx.restore();

  return y + 20;
}

function drawTrackedText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  tracking: number
): void {
  let cursor = x;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    ctx.fillText(ch, cursor, y);
    cursor += ctx.measureText(ch).width + tracking;
  }
}

interface StatCell {
  label: string;
  value: string;
  dotColor?: string;
}

function getStatCells(
  graph: GraphData,
  techStack: TechStackInfo,
  includeDiagnostics: boolean
): StatCell[] {
  const { stats } = graph;
  const fourth: StatCell = includeDiagnostics
    ? {
        label: 'Cycles',
        value: formatCompactNumber(stats.cycleCount),
        dotColor: stats.cycleCount > 0 ? PALETTE.warnCycle : PALETTE.okDot,
      }
    : {
        label: 'Languages',
        value: formatCompactNumber(techStack.languages.length),
      };

  return [
    { label: 'Files', value: formatCompactNumber(stats.totalFiles) },
    { label: 'Dependencies', value: formatCompactNumber(stats.totalEdges) },
    { label: 'Lines of Code', value: formatCompactNumber(stats.totalLoc) },
    fourth,
  ];
}

function drawSectionLabel(
  ctx: CanvasRenderingContext2D,
  label: string,
  x: number,
  y: number,
  rightNote?: string,
  width?: number
): number {
  ctx.save();
  ctx.font = `500 9.5px ${FONT_SANS}`;
  ctx.fillStyle = PALETTE.textFaint;
  ctx.textBaseline = 'top';
  drawTrackedText(ctx, label.toUpperCase(), x, y, 1.3);

  if (rightNote && width !== undefined) {
    ctx.font = `400 10px ${FONT_MONO}`;
    const rw = ctx.measureText(rightNote).width;
    ctx.fillStyle = PALETTE.textMuted;
    ctx.fillText(rightNote, x + width - rw, y - 0.5);
  }
  ctx.restore();
  return y + 17;
}

function drawLanguageBar(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  techStack: TechStackInfo,
  maxLegendItems: number
): number {
  const langs = techStack.languages;
  if (langs.length === 0) return y;

  const barH = 6;
  const gap = 2;
  const totalCount = langs.reduce((acc, l) => acc + l.count, 0) || 1;
  const visible = langs.slice(0, 6);
  const availableW = w - gap * Math.max(0, visible.length - 1);

  let cursorX = x;
  for (let i = 0; i < visible.length; i++) {
    const item = visible[i];
    const isLast = i === visible.length - 1;
    const rawW = isLast ? x + w - cursorX : Math.max(4, (item.count / totalCount) * availableW);
    const segW = Math.max(2, Math.min(rawW, x + w - cursorX));
    ctx.fillStyle = LANGUAGE_COLORS[item.language] || '#94a3c8';
    drawRoundedRect(ctx, cursorX, y, segW, barH, 2);
    ctx.fill();
    cursorX += segW + gap;
  }

  // Legend row(s) wrapping cleanly.
  let lx = x;
  let ly = y + barH + 10;
  ctx.save();
  ctx.textBaseline = 'middle';
  const lineHeight = 17;

  const legendItems = langs.slice(0, maxLegendItems);
  for (const item of legendItems) {
    const name = LANGUAGE_LABELS[item.language] || item.language.toUpperCase();
    const pct = item.percent >= 1 ? `${Math.round(item.percent)}%` : '<1%';

    ctx.font = `500 10.5px ${FONT_SANS}`;
    const nameW = ctx.measureText(name).width;
    ctx.font = `400 10px ${FONT_MONO}`;
    const pctW = ctx.measureText(pct).width;
    const itemW = 6 + 5 + nameW + 5 + pctW;

    if (lx > x && lx + itemW > x + w) {
      lx = x;
      ly += lineHeight;
    }

    ctx.fillStyle = LANGUAGE_COLORS[item.language] || '#94a3c8';
    ctx.beginPath();
    ctx.arc(lx + 3, ly + 5, 2.75, 0, Math.PI * 2);
    ctx.fill();

    ctx.font = `500 10.5px ${FONT_SANS}`;
    ctx.fillStyle = PALETTE.textSecondary;
    ctx.fillText(name, lx + 11, ly + 5.5);

    ctx.font = `400 10px ${FONT_MONO}`;
    ctx.fillStyle = PALETTE.textMuted;
    ctx.fillText(pct, lx + 11 + nameW + 4.5, ly + 5.5);

    lx += itemW + 14;
  }

  ctx.restore();
  return ly + 15;
}

function drawTechStackTags(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  techStack: TechStackInfo,
  maxTags: number,
  maxBottomY?: number
): number {
  const tags = techStack.stack.slice(0, maxTags);
  if (tags.length === 0) return y;

  let tx = x;
  let ty = y;
  let lastBottom = y;
  const tagH = 22;
  const gapX = 6;
  const gapY = 6;

  ctx.save();
  ctx.font = `500 10.5px ${FONT_SANS}`;
  ctx.textBaseline = 'middle';

  for (const tag of tags) {
    const labelW = ctx.measureText(tag.name).width;
    const tagW = 8 + 4 + 6 + labelW + 9;
    if (tx > x && tx + tagW > x + w) {
      tx = x;
      ty += tagH + gapY;
    }
    if (maxBottomY !== undefined && ty + tagH > maxBottomY) break;
    if (tx + tagW > x + w && tx === x) continue;

    drawRoundedRect(ctx, tx, ty, tagW, tagH, 5);
    ctx.fillStyle = PALETTE.surfaceTag;
    ctx.fill();
    ctx.strokeStyle = PALETTE.line;
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.fillStyle = CATEGORY_DOT_COLORS[tag.category] || '#9aa4b6';
    ctx.beginPath();
    ctx.arc(tx + 10, ty + tagH * 0.5, 2.2, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = PALETTE.textPrimary;
    ctx.fillText(tag.name, tx + 18, ty + tagH * 0.5 + 0.5);

    lastBottom = ty + tagH;
    tx += tagW + gapX;
  }

  ctx.restore();
  return lastBottom;
}

function drawHubList(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  hubs: GraphNode[],
  includeDiagnostics: boolean
): number {
  let cy = y;
  const rowH = 26;
  ctx.save();
  ctx.textBaseline = 'middle';

  for (let i = 0; i < hubs.length; i++) {
    const node = hubs[i];
    if (i > 0) {
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.05)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(x, cy);
      ctx.lineTo(x + w, cy);
      ctx.stroke();
    }

    const totalLinks = node.fanIn + node.fanOut;
    const metric = `${totalLinks} ${totalLinks === 1 ? 'link' : 'links'}`;
    ctx.font = `400 10px ${FONT_MONO}`;
    const metricW = ctx.measureText(metric).width;

    // Indicator dot: restrained diagnostic color when enabled, otherwise subtle language dot.
    const dotColor =
      includeDiagnostics && node.inCycle
        ? PALETTE.warnCycle
        : includeDiagnostics && node.isGod
          ? PALETTE.warnGod
          : LANGUAGE_COLORS[node.language] || '#94a3c8';

    ctx.fillStyle = dotColor;
    ctx.beginPath();
    ctx.arc(x + 3.5, cy + rowH * 0.5, 2.5, 0, Math.PI * 2);
    ctx.fill();

    const maxPathW = w - 16 - metricW - 12;
    ctx.font = `500 11px ${FONT_MONO}`;
    ctx.fillStyle = PALETTE.textPrimary;
    const nameStr = truncateText(ctx, node.name, maxPathW * 0.58);
    ctx.fillText(nameStr, x + 13, cy + rowH * 0.5 + 0.5);

    const nameW = ctx.measureText(nameStr).width;
    const remainingW = maxPathW - nameW - 8;
    if (remainingW > 40 && node.dir) {
      ctx.font = `400 10px ${FONT_MONO}`;
      ctx.fillStyle = PALETTE.textFaint;
      const dirStr = truncateText(ctx, node.dir, remainingW);
      ctx.fillText(dirStr, x + 13 + nameW + 8, cy + rowH * 0.5 + 0.5);
    }

    ctx.font = `400 10px ${FONT_MONO}`;
    ctx.fillStyle = PALETTE.textMuted;
    ctx.fillText(metric, x + w - metricW, cy + rowH * 0.5 + 0.5);

    cy += rowH;
  }

  ctx.restore();
  return cy;
}

function renderLandscape(ctx: CanvasRenderingContext2D, opts: ShareCardOptions): void {
  const { width, height } = SHARE_CARD_SPECS.landscape;
  const includeDiagnostics = opts.includeDiagnostics ?? true;
  const generatedAt = opts.generatedAt ?? new Date();

  const margin = 28;
  const fx = margin;
  const fy = margin;
  const fw = width - margin * 2;
  const fh = height - margin * 2;

  const splitX = 492;
  const padX = 28;
  const cx = fx + padX;
  const cw = splitX - fx - padX * 2;

  // Enlarged live codebase viewport on right side (~59% width).
  drawGalaxyViewport(
    ctx,
    splitX,
    fy,
    fx + fw - splitX,
    fh,
    opts.sourceCanvas,
    opts.renderSnapshot,
    opts.graph,
    'left'
  );

  // Architectural outer frame + vertical divider.
  ctx.strokeStyle = PALETTE.line;
  ctx.lineWidth = 1;
  ctx.strokeRect(fx + 0.5, fy + 0.5, fw - 1, fh - 1);
  ctx.beginPath();
  ctx.moveTo(splitX + 0.5, fy);
  ctx.lineTo(splitX + 0.5, fy + fh);
  ctx.stroke();

  drawRegistrationMarks(ctx, fx, fy, fw, fh);

  // Editorial Left Column
  let y = fy + 28;
  y = drawMasthead(ctx, cx, y, cw, opts.repoSource);

  // Title
  y += 20;
  const titleFontSize = opts.repoName.length > 26 ? 29 : opts.repoName.length > 18 ? 33 : 37;
  ctx.save();
  ctx.font = `700 ${titleFontSize}px ${FONT_SANS}`;
  ctx.fillStyle = PALETTE.textPrimary;
  ctx.textBaseline = 'top';
  const titleLines = wrapTitleLines(ctx, opts.repoName, cw, 2);
  const titleLH = titleFontSize * 1.12;
  for (const line of titleLines) {
    ctx.fillText(line, cx, y);
    y += titleLH;
  }
  ctx.restore();

  // Horizontal rule
  y += 18;
  ctx.strokeStyle = PALETTE.line;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(fx, y + 0.5);
  ctx.lineTo(splitX, y + 0.5);
  ctx.stroke();

  // 2×2 Architectural Stats Grid
  const cells = getStatCells(opts.graph, opts.techStack, includeDiagnostics);
  const rowH = 56;
  const halfW = (splitX - fx) / 2;

  ctx.save();
  // Vertical center divider
  ctx.strokeStyle = PALETTE.line;
  ctx.beginPath();
  ctx.moveTo(fx + halfW + 0.5, y);
  ctx.lineTo(fx + halfW + 0.5, y + rowH * 2);
  ctx.stroke();
  // Mid horizontal divider
  ctx.beginPath();
  ctx.moveTo(fx, y + rowH + 0.5);
  ctx.lineTo(splitX, y + rowH + 0.5);
  ctx.stroke();
  // Bottom horizontal divider
  ctx.beginPath();
  ctx.moveTo(fx, y + rowH * 2 + 0.5);
  ctx.lineTo(splitX, y + rowH * 2 + 0.5);
  ctx.stroke();

  ctx.textBaseline = 'top';
  for (let i = 0; i < 4; i++) {
    const col = i % 2;
    const row = Math.floor(i / 2);
    const cellX = fx + col * halfW + (col === 0 ? padX : 22);
    const cellY = y + row * rowH + 11;
    const cell = cells[i];

    ctx.font = `500 9.5px ${FONT_SANS}`;
    ctx.fillStyle = PALETTE.textFaint;
    drawTrackedText(ctx, cell.label.toUpperCase(), cellX, cellY, 1.1);

    ctx.font = `600 20px ${FONT_MONO}`;
    ctx.fillStyle = PALETTE.textPrimary;
    let valX = cellX;
    if (cell.dotColor) {
      ctx.fillStyle = cell.dotColor;
      ctx.beginPath();
      ctx.arc(cellX + 3.5, cellY + 25.5, 3, 0, Math.PI * 2);
      ctx.fill();
      valX += 12;
      ctx.fillStyle = PALETTE.textPrimary;
    }
    ctx.fillText(cell.value, valX, cellY + 15);
  }
  ctx.restore();

  y += rowH * 2 + 18;

  // Languages
  y = drawSectionLabel(ctx, 'Languages', cx, y, `${opts.techStack.languages.length} detected`, cw);
  y = drawLanguageBar(ctx, cx, y, cw, opts.techStack, 4);

  // Tech Stack (compact row if present)
  if (opts.techStack.stack.length > 0 && y < fy + fh - 155) {
    y += 14;
    y = drawSectionLabel(ctx, 'Stack', cx, y);
    y = drawTechStackTags(ctx, cx, y, cw, opts.techStack, 5, fy + fh - 96);
  }

  // Core Hubs (anchored cleanly above colophon)
  const colophonY = fy + fh - 34;
  const hubs = getTopHubs(opts.graph, 3);
  const diagNote =
    includeDiagnostics && opts.graph.stats.godCount > 0
      ? `${opts.graph.stats.godCount} god ${opts.graph.stats.godCount === 1 ? 'file' : 'files'}`
      : undefined;
  const hubsNeededH = 17 + hubs.length * 26;
  const hubsStartY = Math.max(y + 14, colophonY - hubsNeededH - 16);

  if (hubs.length > 0 && hubsStartY + 42 < colophonY) {
    let hy = drawSectionLabel(ctx, 'Core Hubs', cx, hubsStartY, diagNote, cw);
    const maxHubsToDraw = Math.max(1, Math.min(hubs.length, Math.floor((colophonY - 12 - hy) / 26)));
    drawHubList(ctx, cx, hy, cw, hubs.slice(0, maxHubsToDraw), includeDiagnostics);
  }

  // Bottom Colophon
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.06)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(fx, colophonY - 1.5);
  ctx.lineTo(splitX, colophonY - 1.5);
  ctx.stroke();

  ctx.save();
  ctx.font = `400 10px ${FONT_MONO}`;
  ctx.fillStyle = PALETTE.textFaint;
  ctx.textBaseline = 'middle';
  const leftMeta = 'ARCHITECTURE SNAPSHOT';
  ctx.fillText(leftMeta, cx, colophonY + 17);
  const dateStr = formatDateStamp(generatedAt);
  const dateW = ctx.measureText(dateStr).width;
  ctx.fillText(dateStr, cx + cw - dateW, colophonY + 17);
  ctx.restore();
}

function renderSquare(ctx: CanvasRenderingContext2D, opts: ShareCardOptions): void {
  const { width, height } = SHARE_CARD_SPECS.square;
  const includeDiagnostics = opts.includeDiagnostics ?? true;
  const generatedAt = opts.generatedAt ?? new Date();

  const margin = 36;
  const fx = margin;
  const fy = margin;
  const fw = width - margin * 2;
  const fh = height - margin * 2;
  const padX = 38;
  const cx = fx + padX;
  const cw = fw - padX * 2;

  const headerSplitY = 418;
  const footerH = 42;
  const footerY = fy + fh - footerH;

  // Enlarged bottom codebase viewport (~1008×584).
  drawGalaxyViewport(
    ctx,
    fx,
    headerSplitY,
    fw,
    footerY - headerSplitY,
    opts.sourceCanvas,
    opts.renderSnapshot,
    opts.graph,
    'top'
  );

  // Outer architectural frame + structural dividers
  ctx.strokeStyle = PALETTE.line;
  ctx.lineWidth = 1;
  ctx.strokeRect(fx + 0.5, fy + 0.5, fw - 1, fh - 1);

  ctx.beginPath();
  ctx.moveTo(fx, headerSplitY + 0.5);
  ctx.lineTo(fx + fw, headerSplitY + 0.5);
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(fx, footerY + 0.5);
  ctx.lineTo(fx + fw, footerY + 0.5);
  ctx.stroke();

  drawRegistrationMarks(ctx, fx, fy, fw, fh);

  // Top Editorial Header
  let y = fy + 32;
  y = drawMasthead(ctx, cx, y, cw, opts.repoSource, formatDateStamp(generatedAt));

  // Title
  y += 26;
  const titleFontSize = opts.repoName.length > 30 ? 38 : opts.repoName.length > 22 ? 44 : 50;
  ctx.save();
  ctx.font = `700 ${titleFontSize}px ${FONT_SANS}`;
  ctx.fillStyle = PALETTE.textPrimary;
  ctx.textBaseline = 'top';
  const titleLines = wrapTitleLines(ctx, opts.repoName, cw, 2);
  const titleLH = titleFontSize * 1.1;
  for (const line of titleLines) {
    ctx.fillText(line, cx, y);
    y += titleLH;
  }
  ctx.restore();

  // Horizontal Stats Band (4 columns)
  const statsY = Math.max(y + 16, fy + 148);
  const statsH = 68;
  const colW = fw / 4;
  const cells = getStatCells(opts.graph, opts.techStack, includeDiagnostics);

  ctx.strokeStyle = PALETTE.line;
  ctx.beginPath();
  ctx.moveTo(fx, statsY + 0.5);
  ctx.lineTo(fx + fw, statsY + 0.5);
  ctx.moveTo(fx, statsY + statsH + 0.5);
  ctx.lineTo(fx + fw, statsY + statsH + 0.5);
  ctx.stroke();

  ctx.save();
  ctx.textBaseline = 'top';
  for (let i = 0; i < 4; i++) {
    if (i > 0) {
      ctx.strokeStyle = PALETTE.line;
      ctx.beginPath();
      ctx.moveTo(fx + i * colW + 0.5, statsY);
      ctx.lineTo(fx + i * colW + 0.5, statsY + statsH);
      ctx.stroke();
    }
    const cellX = fx + i * colW + (i === 0 ? padX : 24);
    const cellY = statsY + 15;
    const cell = cells[i];

    ctx.font = `500 9.5px ${FONT_SANS}`;
    ctx.fillStyle = PALETTE.textFaint;
    drawTrackedText(ctx, cell.label.toUpperCase(), cellX, cellY, 1.2);

    ctx.font = `600 26px ${FONT_MONO}`;
    let valX = cellX;
    if (cell.dotColor) {
      ctx.fillStyle = cell.dotColor;
      ctx.beginPath();
      ctx.arc(cellX + 4, cellY + 32, 3.5, 0, Math.PI * 2);
      ctx.fill();
      valX += 14;
    }
    ctx.fillStyle = PALETTE.textPrimary;
    ctx.fillText(cell.value, valX, cellY + 18);
  }
  ctx.restore();

  // Lower Editorial Split: Languages + Stack (left) | Core Hubs (right)
  const lowerY = statsY + statsH + 18;
  const colGap = 40;
  const leftColW = (cw - colGap) * 0.52;
  const rightColX = cx + leftColW + colGap;
  const rightColW = cw - leftColW - colGap;

  let ly = drawSectionLabel(
    ctx,
    'Languages',
    cx,
    lowerY,
    `${opts.techStack.languages.length} total`,
    leftColW
  );
  ly = drawLanguageBar(ctx, cx, ly, leftColW, opts.techStack, 5);

  if (opts.techStack.stack.length > 0 && ly < headerSplitY - 56) {
    ly += 16;
    ly = drawSectionLabel(ctx, 'Stack', cx, ly);
    drawTechStackTags(ctx, cx, ly, leftColW, opts.techStack, 6, headerSplitY - 18);
  }

  const diagNote =
    includeDiagnostics && opts.graph.stats.godCount > 0
      ? `${opts.graph.stats.godCount} god ${opts.graph.stats.godCount === 1 ? 'file' : 'files'}`
      : undefined;
  const ry = drawSectionLabel(ctx, 'Core Hubs', rightColX, lowerY, diagNote, rightColW);
  drawHubList(ctx, rightColX, ry, rightColW, getTopHubs(opts.graph, 4), includeDiagnostics);

  // Subtle colophon footer bar
  ctx.save();
  ctx.font = `400 10px ${FONT_MONO}`;
  ctx.fillStyle = PALETTE.textFaint;
  ctx.textBaseline = 'middle';
  ctx.fillText('ARCHITECTURE SNAPSHOT', cx, footerY + footerH * 0.5 + 0.5);

  const rightFooter = includeDiagnostics
    ? `${opts.graph.stats.cycleCount} ${opts.graph.stats.cycleCount === 1 ? 'cycle' : 'cycles'} · ${opts.graph.stats.godCount} god ${opts.graph.stats.godCount === 1 ? 'file' : 'files'} · ${opts.graph.stats.orphanCount} ${opts.graph.stats.orphanCount === 1 ? 'orphan' : 'orphans'}`
    : `${opts.graph.stats.topDirs.length} top-level modules`;
  const rfW = ctx.measureText(rightFooter).width;
  ctx.fillText(rightFooter, cx + cw - rfW, footerY + footerH * 0.5 + 0.5);
  ctx.restore();
}

function renderMobile(ctx: CanvasRenderingContext2D, opts: ShareCardOptions): void {
  const { width, height } = SHARE_CARD_SPECS.mobile;
  const includeDiagnostics = opts.includeDiagnostics ?? true;
  const generatedAt = opts.generatedAt ?? new Date();

  const margin = 22;
  const fx = margin;
  const fy = margin;
  const fw = width - margin * 2;
  const fh = height - margin * 2;
  const padX = 26;
  const cx = fx + padX;
  const cw = fw - padX * 2;

  const viewportTopY = fy + 250;
  const viewportH = 420;
  const viewportBottomY = viewportTopY + viewportH;
  const footerH = 38;
  const footerY = fy + fh - footerH;

  // Enlarged middle hero: live codebase graph (~496×420 logical, 992×840 px @ 2×)
  drawGalaxyViewport(
    ctx,
    fx,
    viewportTopY,
    fw,
    viewportH,
    opts.sourceCanvas,
    opts.renderSnapshot,
    opts.graph,
    'top'
  );

  // Outer architectural frame + horizontal dividers
  ctx.strokeStyle = PALETTE.line;
  ctx.lineWidth = 1;
  ctx.strokeRect(fx + 0.5, fy + 0.5, fw - 1, fh - 1);

  ctx.beginPath();
  ctx.moveTo(fx, viewportTopY + 0.5);
  ctx.lineTo(fx + fw, viewportTopY + 0.5);
  ctx.moveTo(fx, viewportBottomY + 0.5);
  ctx.lineTo(fx + fw, viewportBottomY + 0.5);
  ctx.moveTo(fx, footerY + 0.5);
  ctx.lineTo(fx + fw, footerY + 0.5);
  ctx.stroke();

  drawRegistrationMarks(ctx, fx, fy, fw, fh);

  // Top Masthead + Title
  let y = fy + 22;
  y = drawMasthead(ctx, cx, y, cw, opts.repoSource, formatDateStamp(generatedAt));

  y += 22;
  const titleFontSize = opts.repoName.length > 26 ? 28 : opts.repoName.length > 18 ? 32 : 36;
  ctx.save();
  ctx.font = `700 ${titleFontSize}px ${FONT_SANS}`;
  ctx.fillStyle = PALETTE.textPrimary;
  ctx.textBaseline = 'top';
  const titleLines = wrapTitleLines(ctx, opts.repoName, cw, 2);
  const titleLH = titleFontSize * 1.12;
  for (const line of titleLines) {
    ctx.fillText(line, cx, y);
    y += titleLH;
  }
  ctx.restore();

  // 2×2 Tabular Stats Grid
  const statsY = viewportTopY - 110;
  const rowH = 52;
  const colW = fw / 2;
  const cells = getStatCells(opts.graph, opts.techStack, includeDiagnostics);

  ctx.strokeStyle = PALETTE.line;
  ctx.beginPath();
  ctx.moveTo(fx, statsY + 0.5);
  ctx.lineTo(fx + fw, statsY + 0.5);
  ctx.moveTo(fx, statsY + rowH + 0.5);
  ctx.lineTo(fx + fw, statsY + rowH + 0.5);
  ctx.moveTo(fx + colW + 0.5, statsY);
  ctx.lineTo(fx + colW + 0.5, viewportTopY);
  ctx.stroke();

  ctx.save();
  ctx.textBaseline = 'top';
  for (let i = 0; i < 4; i++) {
    const col = i % 2;
    const row = Math.floor(i / 2);
    const cellX = fx + col * colW + (col === 0 ? padX : 20);
    const cellY = statsY + row * rowH + 10;
    const cell = cells[i];

    ctx.font = `500 9px ${FONT_SANS}`;
    ctx.fillStyle = PALETTE.textFaint;
    drawTrackedText(ctx, cell.label.toUpperCase(), cellX, cellY, 1.15);

    ctx.font = `600 20px ${FONT_MONO}`;
    let valX = cellX;
    if (cell.dotColor) {
      ctx.fillStyle = cell.dotColor;
      ctx.beginPath();
      ctx.arc(cellX + 3.5, cellY + 25.5, 3, 0, Math.PI * 2);
      ctx.fill();
      valX += 12;
    }
    ctx.fillStyle = PALETTE.textPrimary;
    ctx.fillText(cell.value, valX, cellY + 15);
  }
  ctx.restore();

  // Bottom Editorial Details: Languages, Stack, Core Hubs
  let by = viewportBottomY + 16;
  by = drawSectionLabel(
    ctx,
    'Languages',
    cx,
    by,
    `${opts.techStack.languages.length} detected`,
    cw
  );
  by = drawLanguageBar(ctx, cx, by, cw, opts.techStack, 4);

  if (opts.techStack.stack.length > 0 && by < footerY - 96) {
    by += 10;
    by = drawSectionLabel(ctx, 'Stack', cx, by);
    by = drawTechStackTags(ctx, cx, by, cw, opts.techStack, 6, footerY - 58);
  }

  const hubs = getTopHubs(opts.graph, 2);
  const diagNote =
    includeDiagnostics && opts.graph.stats.godCount > 0
      ? `${opts.graph.stats.godCount} god ${opts.graph.stats.godCount === 1 ? 'file' : 'files'}`
      : undefined;
  const maxHubs = Math.max(0, Math.min(hubs.length, Math.floor((footerY - 10 - (by + 24)) / 24)));
  if (maxHubs > 0) {
    const hy = drawSectionLabel(ctx, 'Core Hubs', cx, by + 8, diagNote, cw);
    drawHubList(ctx, cx, hy, cw, hubs.slice(0, maxHubs), includeDiagnostics);
  }

  // Footer colophon
  ctx.save();
  ctx.font = `400 9.5px ${FONT_MONO}`;
  ctx.fillStyle = PALETTE.textFaint;
  ctx.textBaseline = 'middle';
  ctx.fillText('REPO GALAXY', cx, footerY + footerH * 0.5 + 0.5);

  const rightFooter = includeDiagnostics
    ? `${opts.graph.stats.cycleCount} cycles · ${opts.graph.stats.orphanCount} orphans`
    : `${opts.graph.stats.topDirs.length} modules`;
  const rfw = ctx.measureText(rightFooter).width;
  ctx.fillText(rightFooter, cx + cw - rfw, footerY + footerH * 0.5 + 0.5);
  ctx.restore();
}

export function renderShareCard(
  canvas: HTMLCanvasElement,
  opts: ShareCardOptions
): void {
  const spec = SHARE_CARD_SPECS[opts.format];
  const pixelW = spec.width * spec.scale;
  const pixelH = spec.height * spec.scale;

  if (canvas.width !== pixelW) canvas.width = pixelW;
  if (canvas.height !== pixelH) canvas.height = pixelH;

  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  ctx.save();
  ctx.scale(spec.scale, spec.scale);

  // Matte obsidian backdrop with subtle vertical tonal shift (monochrome, no neon wash).
  const bgGrad = ctx.createLinearGradient(0, 0, 0, spec.height);
  bgGrad.addColorStop(0, PALETTE.bgTop);
  bgGrad.addColorStop(0.6, PALETTE.bg);
  bgGrad.addColorStop(1, '#07090d');
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, spec.width, spec.height);

  if (opts.format === 'landscape') {
    renderLandscape(ctx, opts);
  } else if (opts.format === 'square') {
    renderSquare(ctx, opts);
  } else {
    renderMobile(ctx, opts);
  }

  ctx.restore();
}

async function waitForFonts(): Promise<void> {
  if (typeof document !== 'undefined' && 'fonts' in document) {
    try {
      await document.fonts.ready;
    } catch {
      // Proceed with fallback system fonts if font loading rejects.
    }
  }
}

async function renderToBlob(opts: ShareCardOptions): Promise<Blob> {
  await waitForFonts();
  const offscreen = document.createElement('canvas');
  renderShareCard(offscreen, opts);

  return new Promise<Blob>((resolve, reject) => {
    offscreen.toBlob(
      (blob) => {
        if (blob) resolve(blob);
        else reject(new Error('Could not encode share card image.'));
      },
      'image/png',
      1
    );
  });
}

export async function downloadShareCardPng(opts: ShareCardOptions): Promise<string> {
  const blob = await renderToBlob(opts);
  const url = URL.createObjectURL(blob);
  const safeName = getSafeFilenameSlug(opts.repoName);
  const suffix = opts.format === 'landscape' ? '' : `-${opts.format}`;
  const filename = `repo-galaxy-card-${safeName}${suffix}.png`;

  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();

  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  return filename;
}

export async function copyShareCardToClipboard(
  opts: ShareCardOptions
): Promise<{ ok: boolean; message: string }> {
  if (
    typeof ClipboardItem === 'undefined' ||
    !navigator.clipboard ||
    typeof navigator.clipboard.write !== 'function'
  ) {
    return {
      ok: false,
      message: 'Clipboard image copy is unsupported in this browser — use Download PNG instead.',
    };
  }

  try {
    const blob = await renderToBlob(opts);
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
    return {
      ok: true,
      message: 'Share card copied to clipboard.',
    };
  } catch {
    return {
      ok: false,
      message: 'Could not copy image to clipboard — try Download PNG instead.',
    };
  }
}
