import { FileCode, Search, Zap } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { GraphNode } from '../engine/types';
import { fuzzyScore } from '../utils/fuzzy';

export interface PaletteCommand {
  id: string;
  label: string;
  hint?: string;
  action: () => void;
}

interface CommandPaletteProps {
  nodes: GraphNode[];
  commands: PaletteCommand[];
  onSelectNode: (id: string) => void;
  onClose: () => void;
}

type PaletteItem =
  | { kind: 'command'; key: string; command: PaletteCommand; score: number }
  | { kind: 'file'; key: string; node: GraphNode; score: number };

export function CommandPalette({ nodes, commands, onSelectNode, onClose }: CommandPaletteProps) {
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  useEffect(() => {
    const activeEl = listRef.current?.querySelector('.palette-item.active');
    activeEl?.scrollIntoView({ block: 'nearest' });
  }, [activeIndex]);

  const items = useMemo<PaletteItem[]>(() => {
    const out: PaletteItem[] = [];
    for (const cmd of commands) {
      const s = fuzzyScore(query, cmd.label);
      if (s !== null) {
        out.push({ kind: 'command', key: `cmd:${cmd.id}`, command: cmd, score: s + 40 });
      }
    }
    for (const node of nodes) {
      const nameScore = fuzzyScore(query, node.name);
      const pathScore = fuzzyScore(query, node.path);
      const best =
        nameScore !== null && pathScore !== null
          ? Math.max(nameScore + 30, pathScore)
          : nameScore !== null
            ? nameScore + 30
            : pathScore;
      if (best !== null) {
        out.push({ kind: 'file', key: `file:${node.id}`, node, score: best });
      }
    }
    out.sort((a, b) => b.score - a.score);
    return out.slice(0, 40);
  }, [query, nodes, commands]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  const execute = (item: PaletteItem | undefined) => {
    if (!item) return;
    if (item.kind === 'command') {
      item.command.action();
    } else {
      onSelectNode(item.node.id);
    }
    onClose();
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      onClose();
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIndex((prev) => Math.min(items.length - 1, prev + 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex((prev) => Math.max(0, prev - 1));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      execute(items[activeIndex]);
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        className="palette-card"
        onClick={(e) => e.stopPropagation()}
        onKeyDown={handleKeyDown}
        role="dialog"
        aria-label="Command palette"
      >
        <div className="palette-input-row">
          <Search size={15} style={{ color: 'var(--text-muted)', flexShrink: 0 }} />
          <input
            ref={inputRef}
            className="palette-input"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search files, jump to node, or run a command..."
          />
          <span className="kbd">ESC</span>
        </div>

        <div ref={listRef} className="palette-results">
          {items.length === 0 ? (
            <div className="empty-note" style={{ padding: '18px 12px', textAlign: 'center' }}>
              No matching files or commands.
            </div>
          ) : (
            items.map((item, idx) => (
              <button
                key={item.key}
                className={`palette-item ${idx === activeIndex ? 'active' : ''}`}
                onMouseEnter={() => setActiveIndex(idx)}
                onClick={() => execute(item)}
              >
                {item.kind === 'command' ? (
                  <>
                    <span className="palette-item-main">
                      <Zap size={13} style={{ color: 'var(--accent)', flexShrink: 0 }} />
                      <span>{item.command.label}</span>
                    </span>
                    {item.command.hint && (
                      <span className="palette-item-sub">{item.command.hint}</span>
                    )}
                  </>
                ) : (
                  <>
                    <span className="palette-item-main">
                      <FileCode size={13} style={{ color: 'var(--text-muted)', flexShrink: 0 }} />
                      <span className="mono" style={{ color: 'var(--text-primary)' }}>
                        {item.node.name}
                      </span>
                      <span className="palette-item-sub">{item.node.dir}</span>
                    </span>
                    <span className="palette-item-sub" style={{ flexShrink: 0 }}>
                      {item.node.fanIn}↓ {item.node.fanOut}↑ · {item.node.loc}L
                    </span>
                  </>
                )}
              </button>
            ))
          )}
        </div>

        <div className="palette-footer">
          <span>
            <span className="kbd">↑↓</span> navigate
          </span>
          <span>
            <span className="kbd">↵</span> select
          </span>
          <span>
            <span className="kbd">esc</span> close
          </span>
        </div>
      </div>
    </div>
  );
}
