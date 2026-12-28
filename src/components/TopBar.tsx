import { Camera, FolderOpen, Maximize2, Orbit, Search, Share2 } from 'lucide-react';
import type { GraphStats } from '../engine/types';
import type { ColorMode, SizeMode } from '../renderer/GalaxyRenderer';

interface TopBarProps {
  repoName: string;
  repoSource: 'demo' | 'local' | 'github';
  stats: GraphStats;
  sizeMode: SizeMode;
  colorMode: ColorMode;
  onSizeModeChange: (mode: SizeMode) => void;
  onColorModeChange: (mode: ColorMode) => void;
  onOpenSource: () => void;
  onFit: () => void;
  onExportPng: () => void;
  onOpenShare: () => void;
  onOpenPalette: () => void;
}

export function TopBar({
  repoName,
  repoSource,
  stats,
  sizeMode,
  colorMode,
  onSizeModeChange,
  onColorModeChange,
  onOpenSource,
  onFit,
  onExportPng,
  onOpenShare,
  onOpenPalette,
}: TopBarProps) {
  return (
    <header className="topbar">
      <div className="topbar-left">
        <div className="brand">
          <div className="brand-mark">
            <Orbit size={13} />
          </div>
          <span className="brand-title">Repo Galaxy</span>
        </div>

        <button className="source-btn" onClick={onOpenSource} title="Switch repository source">
          <FolderOpen size={13} />
          <span className="source-btn-name mono">{repoName}</span>
          <span className="source-tag">{repoSource}</span>
        </button>
      </div>

      <div className="topbar-center">
        <div className="telemetry-strip">
          <div className="metric-chip">
            <span className="metric-chip-label">Files</span>
            <span className="metric-chip-value">{stats.totalFiles}</span>
          </div>
          <div className="metric-chip">
            <span className="metric-chip-label">Edges</span>
            <span className="metric-chip-value">{stats.totalEdges}</span>
          </div>
          <div className="metric-chip">
            <span className="metric-chip-label">LOC</span>
            <span className="metric-chip-value">{stats.totalLoc.toLocaleString()}</span>
          </div>
          <div className={`metric-chip ${stats.cycleCount > 0 ? 'warn' : ''}`}>
            <span className="metric-chip-label">Cycles</span>
            <span className="metric-chip-value">{stats.cycleCount}</span>
          </div>
          <div className={`metric-chip ${stats.godCount > 0 ? 'gold' : ''}`}>
            <span className="metric-chip-label">God</span>
            <span className="metric-chip-value">{stats.godCount}</span>
          </div>
          <div className="metric-chip muted">
            <span className="metric-chip-label">Orphans</span>
            <span className="metric-chip-value">{stats.orphanCount}</span>
          </div>
        </div>
      </div>

      <div className="topbar-right">
        <div className="segmented" role="group" aria-label="Node size encoding">
          <span className="segmented-label">Size</span>
          <button
            className={`segmented-btn ${sizeMode === 'loc' ? 'active' : ''}`}
            onClick={() => onSizeModeChange('loc')}
          >
            LOC
          </button>
          <button
            className={`segmented-btn ${sizeMode === 'connections' ? 'active' : ''}`}
            onClick={() => onSizeModeChange('connections')}
          >
            Links
          </button>
        </div>

        <div className="segmented" role="group" aria-label="Node color encoding">
          <span className="segmented-label">Color</span>
          <button
            className={`segmented-btn ${colorMode === 'dir' ? 'active' : ''}`}
            onClick={() => onColorModeChange('dir')}
          >
            Dir
          </button>
          <button
            className={`segmented-btn ${colorMode === 'language' ? 'active' : ''}`}
            onClick={() => onColorModeChange('language')}
          >
            Lang
          </button>
        </div>

        <button className="icon-btn" onClick={onFit} title="Fit graph to screen">
          <Maximize2 size={13} />
          <span>Fit</span>
        </button>

        <button className="icon-btn" onClick={onExportPng} title="Export high-res PNG">
          <Camera size={13} />
          <span>PNG</span>
        </button>

        <button
          className="icon-btn accent-btn"
          onClick={onOpenShare}
          title="Download social share card"
        >
          <Share2 size={13} />
          <span>Share</span>
        </button>

        <button
          className="icon-btn"
          onClick={onOpenPalette}
          title="Command Palette (Ctrl/Cmd + K)"
        >
          <Search size={13} />
          <span className="kbd">⌘K</span>
        </button>
      </div>
    </header>
  );
}
