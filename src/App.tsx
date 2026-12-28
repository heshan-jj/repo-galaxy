import { FolderUp } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BlastHud } from './components/BlastHud';
import { CommandPalette, type PaletteCommand } from './components/CommandPalette';
import { FilterPanel } from './components/FilterPanel';
import { GraphCanvas, type GraphCanvasHandle } from './components/GraphCanvas';
import { InspectorDrawer } from './components/InspectorDrawer';
import { ShareCardModal } from './components/ShareCardModal';
import { SourceModal } from './components/SourceModal';
import { TopBar } from './components/TopBar';
import { buildGraph, computeBlastRadius } from './engine/graph';
import { normalizePath } from './engine/parser';
import { detectTechStack } from './engine/techStack';
import { DEMO_FILES, DEMO_REPO_NAME } from './loaders/demoRepo';
import { loadFromDataTransfer, type LoadedRepo } from './loaders/localLoader';
import { BLAST_COLORS } from './renderer/colors';
import type { ColorMode, HoverPayload, SizeMode } from './renderer/GalaxyRenderer';

const INITIAL_REPO: LoadedRepo = {
  name: DEMO_REPO_NAME,
  source: 'demo',
  files: DEMO_FILES,
  meta: `${DEMO_FILES.length} files`,
};

export default function App() {
  const canvasRef = useRef<GraphCanvasHandle | null>(null);
  const [repo, setRepo] = useState<LoadedRepo>(INITIAL_REPO);
  const [sizeMode, setSizeMode] = useState<SizeMode>('connections');
  const [colorMode, setColorMode] = useState<ColorMode>('dir');
  const [highlightCycles, setHighlightCycles] = useState(true);
  const [showOrphans, setShowOrphans] = useState(true);
  const [showTests, setShowTests] = useState(true);
  const [filterCollapsed, setFilterCollapsed] = useState(false);

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [hoverInfo, setHoverInfo] = useState<HoverPayload | null>(null);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [sourceOpen, setSourceOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [windowDragging, setWindowDragging] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const dragDepthRef = useRef(0);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => {
      setToast((prev) => (prev === msg ? null : prev));
    }, 2800);
  }, []);

  const graph = useMemo(() => buildGraph(repo.files), [repo.files]);
  const techStack = useMemo(() => detectTechStack(repo.files, graph), [repo.files, graph]);

  const fileContentMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const f of repo.files) {
      map.set(normalizePath(f.path), f.content);
    }
    return map;
  }, [repo.files]);

  const allExts = useMemo(
    () => Array.from(new Set(graph.nodes.map((n) => n.ext || '(none)'))).sort(),
    [graph.nodes]
  );

  const [activeDirs, setActiveDirs] = useState<Set<string>>(() => new Set(graph.stats.topDirs));
  const [activeExts, setActiveExts] = useState<Set<string>>(() => new Set(allExts));

  // Reset filters cleanly whenever a new repo loads
  useEffect(() => {
    setActiveDirs(new Set(graph.stats.topDirs));
    setActiveExts(new Set(allExts));
    setSelectedId(null);
    setHoverInfo(null);
  }, [graph.stats.topDirs, allExts]);

  const visibleIds = useMemo(() => {
    const set = new Set<string>();
    for (const n of graph.nodes) {
      if (!activeDirs.has(n.topDir)) continue;
      if (!activeExts.has(n.ext || '(none)')) continue;
      if (!showOrphans && n.isOrphan) continue;
      if (!showTests && n.isTest) continue;
      set.add(n.id);
    }
    return set;
  }, [graph.nodes, activeDirs, activeExts, showOrphans, showTests]);

  const blast = useMemo(
    () => (selectedId ? computeBlastRadius(graph, selectedId) : null),
    [graph, selectedId]
  );

  const selectedNode = selectedId ? graph.nodeMap[selectedId] ?? null : null;

  const handleLoadedRepo = useCallback(
    (next: LoadedRepo) => {
      setRepo(next);
      showToast(
        next.truncated
          ? `Loaded ${next.name} (${next.files.length} files, capped at 1,500)`
          : `Loaded ${next.name} (${next.files.length} files)`
      );
    },
    [showToast]
  );

  const handleJumpToNode = useCallback((id: string) => {
    setSelectedId(id);
    canvasRef.current?.focusNode(id);
  }, []);

  const handleExportPng = useCallback(() => {
    canvasRef.current?.exportPng();
    showToast('Exported high-resolution PNG snapshot.');
  }, [showToast]);

  // Global keyboard shortcuts: Ctrl/Cmd+K & Esc
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPaletteOpen((prev) => !prev);
      } else if (e.key === 'Escape' && !paletteOpen && !sourceOpen && !shareOpen) {
        setSelectedId(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [paletteOpen, sourceOpen, shareOpen]);

  // Window-wide drag-and-drop folder loading
  useEffect(() => {
    const onDragEnter = (e: DragEvent) => {
      if (sourceOpen || !e.dataTransfer?.types.includes('Files')) return;
      e.preventDefault();
      dragDepthRef.current++;
      setWindowDragging(true);
    };
    const onDragOver = (e: DragEvent) => {
      if (sourceOpen) return;
      if (e.dataTransfer?.types.includes('Files')) e.preventDefault();
    };
    const onDragLeave = () => {
      dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
      if (dragDepthRef.current === 0) setWindowDragging(false);
    };
    const onDrop = async (e: DragEvent) => {
      if (sourceOpen || !e.dataTransfer) return;
      e.preventDefault();
      dragDepthRef.current = 0;
      setWindowDragging(false);
      const loaded = await loadFromDataTransfer(e.dataTransfer);
      if (loaded.files.length > 0) {
        handleLoadedRepo(loaded);
      } else {
        showToast('No supported source files found in dropped item.');
      }
    };

    window.addEventListener('dragenter', onDragEnter);
    window.addEventListener('dragover', onDragOver);
    window.addEventListener('dragleave', onDragLeave);
    window.addEventListener('drop', onDrop);
    return () => {
      window.removeEventListener('dragenter', onDragEnter);
      window.removeEventListener('dragover', onDragOver);
      window.removeEventListener('dragleave', onDragLeave);
      window.removeEventListener('drop', onDrop);
    };
  }, [sourceOpen, handleLoadedRepo, showToast]);

  const toggleDir = (dir: string) => {
    setActiveDirs((prev) => {
      const next = new Set(prev);
      if (next.has(dir)) next.delete(dir);
      else next.add(dir);
      return next;
    });
  };

  const toggleExt = (ext: string) => {
    setActiveExts((prev) => {
      const next = new Set(prev);
      if (next.has(ext)) next.delete(ext);
      else next.add(ext);
      return next;
    });
  };

  const paletteCommands = useMemo<PaletteCommand[]>(
    () => [
      {
        id: 'source',
        label: 'Load GitHub Repo or Local Folder...',
        hint: 'Source',
        action: () => setSourceOpen(true),
      },
      {
        id: 'fit',
        label: 'Fit Graph to Screen',
        hint: 'View',
        action: () => canvasRef.current?.fitToScreen(),
      },
      {
        id: 'export',
        label: 'Export Graph as High-Res PNG',
        hint: 'Export',
        action: handleExportPng,
      },
      {
        id: 'share',
        label: 'Download Social Share Card',
        hint: 'Share',
        action: () => setShareOpen(true),
      },
      {
        id: 'size',
        label: `Size Nodes by ${sizeMode === 'loc' ? 'Connections' : 'LOC'}`,
        hint: 'Encoding',
        action: () => setSizeMode((m) => (m === 'loc' ? 'connections' : 'loc')),
      },
      {
        id: 'color',
        label: `Color Nodes by ${colorMode === 'dir' ? 'Language' : 'Directory'}`,
        hint: 'Encoding',
        action: () => setColorMode((m) => (m === 'dir' ? 'language' : 'dir')),
      },
      {
        id: 'orphans',
        label: showOrphans ? 'Hide Orphan Files' : 'Show Orphan Files',
        hint: 'Filter',
        action: () => setShowOrphans((v) => !v),
      },
      {
        id: 'tests',
        label: showTests ? 'Hide Test Files' : 'Show Test Files',
        hint: 'Filter',
        action: () => setShowTests((v) => !v),
      },
      {
        id: 'cycles',
        label: highlightCycles ? 'Disable Cycle Highlighting' : 'Highlight Circular Dependencies',
        hint: 'Diagnostics',
        action: () => setHighlightCycles((v) => !v),
      },
      {
        id: 'clear',
        label: 'Clear Selection / Exit Blast-Radius Mode',
        hint: 'Esc',
        action: () => setSelectedId(null),
      },
    ],
    [sizeMode, colorMode, showOrphans, showTests, highlightCycles, handleExportPng]
  );

  // Keep floating center pills visually centered inside the unobstructed galaxy corridor
  const leftInset = filterCollapsed ? 0 : 258;
  const rightInset = selectedNode ? 446 : 0;
  const centerShiftPx = (leftInset - rightInset) / 2;

  return (
    <div className="app-shell">
      <main
        className="app-workspace"
        style={{ '--center-shift': `${centerShiftPx}px` } as React.CSSProperties}
      >
        <GraphCanvas
          ref={canvasRef}
          graph={graph}
          repoName={repo.name}
          sizeMode={sizeMode}
          colorMode={colorMode}
          highlightCycles={highlightCycles}
          visibleIds={visibleIds}
          selectedId={selectedId}
          blast={blast}
          onSelect={setSelectedId}
          onHover={setHoverInfo}
        />

        <TopBar
          repoName={repo.name}
          repoSource={repo.source}
          stats={graph.stats}
          sizeMode={sizeMode}
          colorMode={colorMode}
          onSizeModeChange={setSizeMode}
          onColorModeChange={setColorMode}
          onOpenSource={() => setSourceOpen(true)}
          onFit={() => canvasRef.current?.fitToScreen()}
          onExportPng={handleExportPng}
          onOpenShare={() => setShareOpen(true)}
          onOpenPalette={() => setPaletteOpen(true)}
        />

        <FilterPanel
          graph={graph}
          techStack={techStack}
          collapsed={filterCollapsed}
          onToggleCollapse={() => setFilterCollapsed((v) => !v)}
          colorMode={colorMode}
          activeDirs={activeDirs}
          onToggleDir={toggleDir}
          onResetDirs={() => setActiveDirs(new Set(graph.stats.topDirs))}
          activeExts={activeExts}
          onToggleExt={toggleExt}
          onResetExts={() => setActiveExts(new Set(allExts))}
          showOrphans={showOrphans}
          onToggleOrphans={() => setShowOrphans((v) => !v)}
          showTests={showTests}
          onToggleTests={() => setShowTests((v) => !v)}
          highlightCycles={highlightCycles}
          onToggleHighlightCycles={() => setHighlightCycles((v) => !v)}
          selectedId={selectedId}
          onJumpToNode={handleJumpToNode}
        />

        {selectedNode && blast && (
          <BlastHud node={selectedNode} blast={blast} onClear={() => setSelectedId(null)} />
        )}

        {selectedNode && blast && (
          <InspectorDrawer
            node={selectedNode}
            content={fileContentMap.get(selectedNode.id) ?? ''}
            graph={graph}
            blast={blast}
            onSelectNode={handleJumpToNode}
            onClose={() => setSelectedId(null)}
          />
        )}

        <div className="canvas-legend">
          {selectedNode ? (
            <>
              <span className="legend-item">
                <span className="color-dot" style={{ background: BLAST_COLORS.origin }} /> Origin
              </span>
              <span className="legend-item">
                <span className="color-dot" style={{ background: BLAST_COLORS.upstream }} /> Upstream
              </span>
              <span className="legend-item">
                <span className="color-dot" style={{ background: BLAST_COLORS.hop1 }} /> Hop 1
              </span>
              <span className="legend-item">
                <span className="color-dot" style={{ background: BLAST_COLORS.hop2 }} /> Hop 2
              </span>
              <span className="legend-item">
                <span className="color-dot" style={{ background: BLAST_COLORS.hop3Plus }} /> Hop 3+
              </span>
            </>
          ) : (
            <>
              <span className="legend-item">
                <span
                  className="color-dot"
                  style={{
                    border: `1.5px solid ${BLAST_COLORS.god}`,
                    background: 'transparent',
                  }}
                />
                God File
              </span>
              <span className="legend-item">
                <span
                  className="color-dot"
                  style={{
                    border: `1.5px solid ${BLAST_COLORS.cycle}`,
                    background: 'transparent',
                  }}
                />
                Cycle
              </span>
              <span className="legend-hint">
                Click a file to trace impact · Drop a folder to analyze
              </span>
            </>
          )}
        </div>
      </main>

      {hoverInfo && (
        <div
          key={hoverInfo.node.id}
          className="hover-tooltip"
          style={{
            left: Math.min(window.innerWidth - 336, hoverInfo.screenX + 16),
            top: Math.min(window.innerHeight - 78, hoverInfo.screenY + 16),
          }}
        >
          <div className="hover-tooltip-path">{hoverInfo.node.path}</div>
          <div className="hover-tooltip-meta">
            <span>{hoverInfo.node.loc} LOC</span>
            <span style={{ color: 'var(--status-danger)' }}>{hoverInfo.node.fanIn} in</span>
            <span style={{ color: 'var(--accent)' }}>{hoverInfo.node.fanOut} out</span>
            {hoverInfo.node.isGod && <span style={{ color: 'var(--status-warn)' }}>God</span>}
            {hoverInfo.node.inCycle && <span style={{ color: 'var(--status-danger)' }}>Cycle</span>}
            {hoverInfo.node.isOrphan && <span>Orphan</span>}
          </div>
        </div>
      )}

      {paletteOpen && (
        <CommandPalette
          nodes={graph.nodes}
          commands={paletteCommands}
          onSelectNode={handleJumpToNode}
          onClose={() => setPaletteOpen(false)}
        />
      )}

      {sourceOpen && (
        <SourceModal onLoaded={handleLoadedRepo} onClose={() => setSourceOpen(false)} />
      )}

      {shareOpen && (
        <ShareCardModal
          repoName={repo.name}
          repoSource={repo.source}
          graph={graph}
          techStack={techStack}
          getCanvas={() => canvasRef.current?.getCanvas() ?? null}
          renderSnapshot={(w, h, dpr) => canvasRef.current?.renderCardSnapshot(w, h, dpr) ?? null}
          onClose={() => setShareOpen(false)}
          onToast={showToast}
        />
      )}

      {windowDragging && (
        <div className="drag-overlay">
          <FolderUp size={32} style={{ color: 'var(--accent)' }} />
          <div style={{ fontSize: 16, fontWeight: 600 }}>Drop repository folder to analyze</div>
          <div className="hint-text">100% client-side · ignores node_modules, .git, dist, build, .next, venv</div>
        </div>
      )}

      {toast && (
        <div key={toast} className="toast">
          <span className="toast-dot" />
          <span>{toast}</span>
        </div>
      )}
    </div>
  );
}
