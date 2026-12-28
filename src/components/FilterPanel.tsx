import { ChevronLeft, SlidersHorizontal } from 'lucide-react';
import type { TechStackInfo } from '../engine/techStack';
import type { GraphData } from '../engine/types';
import { getTopDirColor, LANGUAGE_COLORS, LANGUAGE_LABELS } from '../renderer/colors';
import type { ColorMode } from '../renderer/GalaxyRenderer';

const CATEGORY_DOT_COLOR: Record<string, string> = {
  framework: '#5e9ef7',
  ui: '#a78bfa',
  data: '#4ba892',
  build: '#d9b252',
  test: '#6fb37d',
  infra: '#e39b66',
};

interface FilterPanelProps {
  graph: GraphData;
  techStack: TechStackInfo;
  collapsed: boolean;
  onToggleCollapse: () => void;
  colorMode: ColorMode;
  activeDirs: Set<string>;
  onToggleDir: (dir: string) => void;
  onResetDirs: () => void;
  activeExts: Set<string>;
  onToggleExt: (ext: string) => void;
  onResetExts: () => void;
  showOrphans: boolean;
  onToggleOrphans: () => void;
  showTests: boolean;
  onToggleTests: () => void;
  highlightCycles: boolean;
  onToggleHighlightCycles: () => void;
  selectedId: string | null;
  onJumpToNode: (id: string) => void;
}

export function FilterPanel({
  graph,
  techStack,
  collapsed,
  onToggleCollapse,
  colorMode,
  activeDirs,
  onToggleDir,
  onResetDirs,
  activeExts,
  onToggleExt,
  onResetExts,
  showOrphans,
  onToggleOrphans,
  showTests,
  onToggleTests,
  highlightCycles,
  onToggleHighlightCycles,
  selectedId,
  onJumpToNode,
}: FilterPanelProps) {
  if (collapsed) {
    return (
      <aside className="filter-rail collapsed">
        <div className="panel-header" style={{ borderBottom: 'none', gap: 8 }}>
          <button
            className="panel-header-btn"
            onClick={onToggleCollapse}
            title="Expand filters"
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 6,
              color: 'var(--text-primary)',
              padding: '2px 4px',
            }}
          >
            <SlidersHorizontal size={13} style={{ color: 'var(--text-secondary)' }} />
            <span style={{ fontSize: 12, fontWeight: 500 }}>Filters</span>
          </button>
        </div>
      </aside>
    );
  }

  const allExts = Array.from(new Set(graph.nodes.map((n) => n.ext || '(none)'))).sort();

  return (
    <aside className="filter-rail">
      <div className="panel-header">
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 7 }}>
          <SlidersHorizontal size={13} style={{ color: 'var(--text-secondary)' }} />
          Filters
        </span>
        <button className="panel-header-btn" onClick={onToggleCollapse} title="Collapse panel">
          <ChevronLeft size={15} />
        </button>
      </div>

      <div className="filter-scroll">
        {/* Tech Stack */}
        {(techStack.languages.length > 0 || techStack.stack.length > 0) && (
          <div>
            <div className="filter-section-title">
              <span>Tech Stack</span>
            </div>
            {techStack.languages.length > 0 && (
              <>
                <div className="lang-bar" role="img" aria-label="Language breakdown">
                  {techStack.languages.map((l) => (
                    <span
                      key={l.language}
                      className="lang-bar-seg"
                      style={{
                        width: `${Math.max(2, l.percent)}%`,
                        background: LANGUAGE_COLORS[l.language],
                      }}
                      title={`${LANGUAGE_LABELS[l.language]} ${l.percent.toFixed(1)}% (${l.count})`}
                    />
                  ))}
                </div>
                <div className="lang-legend">
                  {techStack.languages.slice(0, 5).map((l) => (
                    <span key={l.language} className="lang-legend-item">
                      <span
                        className="color-dot"
                        style={{ background: LANGUAGE_COLORS[l.language] }}
                      />
                      <span>{LANGUAGE_LABELS[l.language]}</span>
                      <span className="lang-pct">{Math.round(l.percent)}%</span>
                    </span>
                  ))}
                </div>
              </>
            )}
            {techStack.stack.length > 0 && (
              <div className="pill-list" style={{ marginTop: 6 }}>
                {techStack.stack.map((item) => {
                  const c = CATEGORY_DOT_COLOR[item.category] ?? '#7dd3fc';
                  return (
                    <span
                      key={item.name}
                      className="stack-pill"
                      title={item.category}
                    >
                      <span className="color-dot" style={{ background: c }} />
                      <span>{item.name}</span>
                    </span>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* Visibility Toggles */}
        <div>
          <div className="filter-section-title">
            <span>Visibility</span>
          </div>
          <div className="toggle-list">
            <button className="toggle-row" onClick={onToggleOrphans}>
              <span className="toggle-row-label">
                <span>Show Orphans</span>
                <span className="toggle-count">{graph.stats.orphanCount}</span>
              </span>
              <span className={`toggle-indicator ${showOrphans ? 'on' : ''}`} />
            </button>
            <button className="toggle-row" onClick={onToggleTests}>
              <span className="toggle-row-label">
                <span>Show Tests</span>
              </span>
              <span className={`toggle-indicator ${showTests ? 'on' : ''}`} />
            </button>
            <button className="toggle-row" onClick={onToggleHighlightCycles}>
              <span className="toggle-row-label">
                <span>Highlight Cycles</span>
                <span className="toggle-count">{graph.stats.cycleCount}</span>
              </span>
              <span className={`toggle-indicator ${highlightCycles ? 'on' : ''}`} />
            </button>
          </div>
        </div>

        {/* Directories */}
        <div>
          <div className="filter-section-title">
            <span>
              Folders <span className="filter-count">{graph.stats.topDirs.length}</span>
            </span>
            {activeDirs.size < graph.stats.topDirs.length && (
              <button className="link-btn" onClick={onResetDirs}>
                Reset
              </button>
            )}
          </div>
          <div className="pill-list">
            {graph.stats.topDirs.map((dir) => {
              const active = activeDirs.has(dir);
              const color = getTopDirColor(dir, graph.stats.topDirs);
              return (
                <button
                  key={dir}
                  className={`pill ${active ? '' : 'inactive'}`}
                  onClick={() => onToggleDir(dir)}
                  title={`Toggle ${dir}`}
                >
                  {colorMode === 'dir' && (
                    <span className="color-dot" style={{ background: color }} />
                  )}
                  <span>{dir}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Extensions */}
        <div>
          <div className="filter-section-title">
            <span>
              Extensions <span className="filter-count">{allExts.length}</span>
            </span>
            {activeExts.size < allExts.length && (
              <button className="link-btn" onClick={onResetExts}>
                Reset
              </button>
            )}
          </div>
          <div className="pill-list">
            {allExts.map((ext) => {
              const active = activeExts.has(ext);
              const sample = graph.nodes.find((n) => (n.ext || '(none)') === ext);
              const langColor = sample ? LANGUAGE_COLORS[sample.language] : '#94a3b8';
              const langLabel = sample ? LANGUAGE_LABELS[sample.language] : ext;
              return (
                <button
                  key={ext}
                  className={`pill ${active ? '' : 'inactive'}`}
                  onClick={() => onToggleExt(ext)}
                  title={langLabel}
                >
                  <span className="color-dot" style={{ background: langColor }} />
                  <span>{ext}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* God Files */}
        <div>
          <div className="filter-section-title">
            <span>
              God Files <span className="filter-count">{graph.godFiles.length}</span>
            </span>
          </div>
          {graph.godFiles.length === 0 ? (
            <div className="empty-note">None above coupling threshold.</div>
          ) : (
            <div className="diag-list">
              {graph.godFiles.map((id) => {
                const node = graph.nodeMap[id];
                return (
                  <button
                    key={id}
                    className={`diag-item ${selectedId === id ? 'selected' : ''}`}
                    onClick={() => onJumpToNode(id)}
                    title={id}
                  >
                    <span className="diag-item-name">{node.name}</span>
                    <span className="diag-badge god">{node.fanIn + node.fanOut}</span>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Circular Dependencies */}
        <div>
          <div className="filter-section-title">
            <span>
              Circular Deps <span className="filter-count">{graph.cycles.length}</span>
            </span>
          </div>
          {graph.cycles.length === 0 ? (
            <div className="empty-note">No circular dependencies detected.</div>
          ) : (
            <div className="diag-list">
              {graph.cycles.map((chain, idx) => {
                const target = chain[0];
                const label = chain
                  .slice(0, -1)
                  .map((p) => p.slice(p.lastIndexOf('/') + 1))
                  .join(' → ');
                return (
                  <button
                    key={`${target}-${idx}`}
                    className={`diag-item ${selectedId === target ? 'selected' : ''}`}
                    onClick={() => onJumpToNode(target)}
                    title={chain.join(' → ')}
                  >
                    <span className="diag-item-name">{label}</span>
                    <span className="diag-badge cycle">{chain.length - 1}</span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </aside>
  );
}
