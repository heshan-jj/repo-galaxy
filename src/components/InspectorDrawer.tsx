import { ArrowDownLeft, ArrowUpRight, RotateCw, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import type { BlastRadiusResult, GraphData, GraphNode } from '../engine/types';
import { getDownstreamColor, LANGUAGE_LABELS } from '../renderer/colors';
import { tokenizeLine } from '../utils/highlight';

interface InspectorDrawerProps {
  node: GraphNode;
  content: string;
  graph: GraphData;
  blast: BlastRadiusResult;
  onSelectNode: (id: string) => void;
  onClose: () => void;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes}B`;
  return `${(bytes / 1024).toFixed(1)}KB`;
}

export function InspectorDrawer({
  node,
  content,
  graph,
  blast,
  onSelectNode,
  onClose,
}: InspectorDrawerProps) {
  const [tab, setTab] = useState<'overview' | 'code'>('overview');

  const outgoing = useMemo(
    () => graph.edges.filter((e) => e.source === node.id),
    [graph.edges, node.id]
  );

  const incoming = useMemo(
    () => graph.edges.filter((e) => e.target === node.id),
    [graph.edges, node.id]
  );

  const nodeCycles = useMemo(
    () => graph.cycles.filter((chain) => chain.includes(node.id)),
    [graph.cycles, node.id]
  );

  const importLineSet = useMemo(() => new Set(node.importLines), [node.importLines]);
  const codeLines = useMemo(() => content.split('\n'), [content]);

  return (
    <aside className="inspector-drawer" aria-label="File inspector">
      <div className="inspector-header">
        <div className="inspector-title-row">
          <div style={{ minWidth: 0 }}>
            <div className="inspector-filename">{node.name}</div>
            <div className="inspector-path">{node.path}</div>
          </div>
          <button className="panel-header-btn" onClick={onClose} title="Close inspector (Esc)">
            <X size={16} />
          </button>
        </div>

        <div className="inspector-badges">
          <span className="inspector-tag">{LANGUAGE_LABELS[node.language]}</span>
          {node.isGod && <span className="diag-badge god">God File</span>}
          {node.inCycle && <span className="diag-badge cycle">Circular</span>}
          {node.isOrphan && <span className="diag-badge orphan">Orphan</span>}
          {node.isTest && <span className="inspector-tag">Test</span>}
        </div>
      </div>

      <div className="inspector-metrics">
        <div className="inspector-metric">
          <div className="inspector-metric-val">{node.loc}</div>
          <div className="inspector-metric-lbl">LOC</div>
        </div>
        <div className="inspector-metric">
          <div className="inspector-metric-val">{formatBytes(node.size)}</div>
          <div className="inspector-metric-lbl">Size</div>
        </div>
        <div className="inspector-metric">
          <div className="inspector-metric-val" style={{ color: 'var(--status-danger)' }}>
            {node.fanIn}
          </div>
          <div className="inspector-metric-lbl">Fan-In</div>
        </div>
        <div className="inspector-metric">
          <div className="inspector-metric-val" style={{ color: 'var(--accent)' }}>
            {node.fanOut}
          </div>
          <div className="inspector-metric-lbl">Fan-Out</div>
        </div>
        <div className="inspector-metric">
          <div className="inspector-metric-val" style={{ color: 'var(--status-orange)' }}>
            {blast.impactPercent.toFixed(1)}%
          </div>
          <div className="inspector-metric-lbl">Impact</div>
        </div>
      </div>

      <div className="inspector-tabs">
        <button
          className={`inspector-tab ${tab === 'overview' ? 'active' : ''}`}
          onClick={() => setTab('overview')}
        >
          Relations
        </button>
        <button
          className={`inspector-tab ${tab === 'code' ? 'active' : ''}`}
          onClick={() => setTab('code')}
        >
          Source ({node.importLines.length} imports)
        </button>
      </div>

      <div className="inspector-body">
        {tab === 'overview' ? (
          <div key="overview" className="tab-pane-fade">
            {nodeCycles.length > 0 && (
              <div className="inspector-section">
                <div className="inspector-section-title">
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, color: 'var(--status-danger)' }}>
                    <RotateCw size={12} />
                    Circular Chains
                  </span>
                  <span className="inspector-section-meta">{nodeCycles.length}</span>
                </div>
                {nodeCycles.map((chain, ci) => (
                  <div key={ci} className="cycle-chain">
                    {chain.map((id, i) => {
                      const label = graph.nodeMap[id]?.name ?? id;
                      return (
                        <span key={`${id}-${i}`} style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                          <button
                            className="cycle-node-btn"
                            onClick={() => onSelectNode(id)}
                            title={id}
                          >
                            {label}
                          </button>
                          {i < chain.length - 1 && (
                            <span style={{ color: 'var(--status-danger)', fontSize: 10 }}>→</span>
                          )}
                        </span>
                      );
                    })}
                  </div>
                ))}
              </div>
            )}

            <div className="inspector-section">
              <div className="inspector-section-title">
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                  <ArrowDownLeft size={13} style={{ color: 'var(--status-danger)' }} />
                  Incoming Dependents
                </span>
                <span className="inspector-section-meta">
                  {incoming.length} direct · {blast.impactCount} total
                </span>
              </div>
              {incoming.length === 0 ? (
                <div className="empty-note">No files depend on this file.</div>
              ) : (
                <div className="link-list">
                  {incoming.map((edge) => {
                    const target = graph.nodeMap[edge.source];
                    return (
                      <button
                        key={`${edge.source}-${edge.line}`}
                        className="node-link"
                        onClick={() => onSelectNode(edge.source)}
                        title={edge.source}
                      >
                        <span className="node-link-path">{edge.source}</span>
                        <span style={{ color: getDownstreamColor(1), fontSize: 10, flexShrink: 0 }}>
                          L{edge.line} · {target?.fanIn ?? 0}↓
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="inspector-section" style={{ borderBottom: 'none' }}>
              <div className="inspector-section-title">
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                  <ArrowUpRight size={13} style={{ color: 'var(--accent)' }} />
                  Outgoing Dependencies
                </span>
                <span className="inspector-section-meta">
                  {outgoing.length} direct · {blast.upstream.size} total
                </span>
              </div>
              {outgoing.length === 0 ? (
                <div className="empty-note">No internal imports resolved.</div>
              ) : (
                <div className="link-list">
                  {outgoing.map((edge) => (
                    <button
                      key={`${edge.target}-${edge.line}`}
                      className="node-link"
                      onClick={() => onSelectNode(edge.target)}
                      title={`${edge.rawSpecifier} → ${edge.target}`}
                    >
                      <span className="node-link-path">{edge.target}</span>
                      <span style={{ color: 'var(--accent)', fontSize: 10, flexShrink: 0 }}>
                        L{edge.line}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        ) : (
          <div key="code" className="code-viewer tab-pane-fade">
            {codeLines.map((line, idx) => {
              const lineNo = idx + 1;
              const isImport = importLineSet.has(lineNo);
              const tokens = tokenizeLine(line, node.language);
              return (
                <div key={lineNo} className={`code-line ${isImport ? 'import-line' : ''}`}>
                  <span className="code-line-num">{lineNo}</span>
                  <span className="code-line-content">
                    {tokens.length === 0
                      ? ' '
                      : tokens.map((tok, ti) =>
                          tok.kind === 'plain' ? (
                            <span key={ti}>{tok.text}</span>
                          ) : (
                            <span key={ti} className={`tok-${tok.kind}`}>
                              {tok.text}
                            </span>
                          )
                        )}
                  </span>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </aside>
  );
}
