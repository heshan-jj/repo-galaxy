import { forwardRef, useEffect, useImperativeHandle, useRef } from 'react';
import type { BlastRadiusResult, GraphData } from '../engine/types';
import {
  GalaxyRenderer,
  type ColorMode,
  type HoverPayload,
  type SizeMode,
} from '../renderer/GalaxyRenderer';

export interface GraphCanvasHandle {
  fitToScreen: () => void;
  focusNode: (id: string) => void;
  exportPng: () => void;
  getCanvas: () => HTMLCanvasElement | null;
  renderCardSnapshot: (width: number, height: number, dpr?: number) => HTMLCanvasElement | null;
}

interface GraphCanvasProps {
  graph: GraphData;
  repoName: string;
  sizeMode: SizeMode;
  colorMode: ColorMode;
  highlightCycles: boolean;
  visibleIds: Set<string>;
  selectedId: string | null;
  blast: BlastRadiusResult | null;
  onSelect: (id: string | null) => void;
  onHover: (payload: HoverPayload | null) => void;
}

export const GraphCanvas = forwardRef<GraphCanvasHandle, GraphCanvasProps>(function GraphCanvas(
  {
    graph,
    repoName,
    sizeMode,
    colorMode,
    highlightCycles,
    visibleIds,
    selectedId,
    blast,
    onSelect,
    onHover,
  },
  ref
) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const rendererRef = useRef<GalaxyRenderer | null>(null);
  const callbacksRef = useRef({ onSelect, onHover });
  callbacksRef.current = { onSelect, onHover };

  useImperativeHandle(ref, () => ({
    fitToScreen: () => rendererRef.current?.fitToScreen(),
    focusNode: (id: string) => rendererRef.current?.focusNode(id),
    exportPng: () => rendererRef.current?.exportPng(),
    getCanvas: () => canvasRef.current,
    renderCardSnapshot: (width: number, height: number, dpr = 2) =>
      rendererRef.current?.renderCardSnapshot(width, height, dpr) ?? null,
  }));

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const renderer = new GalaxyRenderer(
      canvas,
      {
        sizeMode,
        colorMode,
        highlightCycles,
        visibleIds,
        selectedId,
        blast,
        repoName,
      },
      {
        onSelect: (id) => callbacksRef.current.onSelect(id),
        onHover: (payload) => callbacksRef.current.onHover(payload),
      }
    );
    rendererRef.current = renderer;

    const ro = new ResizeObserver(() => renderer.resize());
    if (containerRef.current) ro.observe(containerRef.current);

    return () => {
      ro.disconnect();
      renderer.dispose();
      rendererRef.current = null;
    };
    // Mount once
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    rendererRef.current?.setGraph(graph);
  }, [graph]);

  useEffect(() => {
    rendererRef.current?.updateOptions({
      sizeMode,
      colorMode,
      highlightCycles,
      visibleIds,
      selectedId,
      blast,
      repoName,
    });
  }, [sizeMode, colorMode, highlightCycles, visibleIds, selectedId, blast, repoName]);

  return (
    <div ref={containerRef} className="canvas-container">
      <canvas ref={canvasRef} />
    </div>
  );
});
