import { X } from 'lucide-react';
import type { BlastRadiusResult, GraphNode } from '../engine/types';
import { BLAST_COLORS } from '../renderer/colors';

interface BlastHudProps {
  node: GraphNode;
  blast: BlastRadiusResult;
  onClear: () => void;
}

export function BlastHud({ node, blast, onClear }: BlastHudProps) {
  let hop1 = 0;
  let hop2 = 0;
  let hop3 = 0;
  for (const depth of blast.downstream.values()) {
    if (depth === 1) hop1++;
    else if (depth === 2) hop2++;
    else hop3++;
  }

  return (
    <div key={node.id} className="blast-hud" role="status">
      <span className="blast-hud-dot" aria-hidden="true" />
      <span className="blast-hud-file" title={node.path}>
        {node.name}
      </span>
      <span className="blast-divider" />
      <span className="blast-stat">
        <span className="blast-impact">
          {blast.impactPercent.toFixed(1)}% · {blast.impactCount}
        </span>
      </span>
      <span className="blast-hop">
        <span className="color-dot" style={{ background: BLAST_COLORS.upstream }} />
        <span>Up {blast.upstream.size}</span>
      </span>
      <span className="blast-hop">
        <span className="color-dot" style={{ background: BLAST_COLORS.hop1 }} />
        <span>H1 {hop1}</span>
      </span>
      <span className="blast-hop">
        <span className="color-dot" style={{ background: BLAST_COLORS.hop2 }} />
        <span>H2 {hop2}</span>
      </span>
      {hop3 > 0 && (
        <span className="blast-hop">
          <span className="color-dot" style={{ background: BLAST_COLORS.hop3Plus }} />
          <span>H3+ {hop3}</span>
        </span>
      )}
      <button className="blast-clear" onClick={onClear} title="Clear selection (Esc)">
        <X size={12} />
        <span>Esc</span>
      </button>
    </div>
  );
}
