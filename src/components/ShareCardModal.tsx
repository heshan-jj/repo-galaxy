import { Check, Copy, Download, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { TechStackInfo } from '../engine/techStack';
import type { GraphData } from '../engine/types';
import {
  copyShareCardToClipboard,
  downloadShareCardPng,
  renderShareCard,
  SHARE_CARD_SPECS,
  type ShareCardFormat,
} from '../utils/shareCard';

export interface ShareCardModalProps {
  repoName: string;
  repoSource: 'demo' | 'local' | 'github';
  graph: GraphData;
  techStack: TechStackInfo;
  getCanvas: () => HTMLCanvasElement | null;
  renderSnapshot?: (width: number, height: number, dpr?: number) => HTMLCanvasElement | null;
  onClose: () => void;
  onToast: (msg: string) => void;
}

export function ShareCardModal({
  repoName,
  repoSource,
  graph,
  techStack,
  getCanvas,
  renderSnapshot,
  onClose,
  onToast,
}: ShareCardModalProps) {
  const [format, setFormat] = useState<ShareCardFormat>('landscape');
  const [includeDiagnostics, setIncludeDiagnostics] = useState(true);
  const [copyState, setCopyState] = useState<'idle' | 'busy' | 'copied'>('idle');
  const [downloading, setDownloading] = useState(false);
  const previewRef = useRef<HTMLCanvasElement | null>(null);
  const copyResetRef = useRef<number | null>(null);

  const spec = SHARE_CARD_SPECS[format];
  const outputSize = useMemo(
    () => `${spec.width * spec.scale} × ${spec.height * spec.scale} px`,
    [spec]
  );

  // Close on Escape
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [onClose]);

  useEffect(() => {
    return () => {
      if (copyResetRef.current !== null) window.clearTimeout(copyResetRef.current);
    };
  }, []);

  // Re-render live 2× preview canvas whenever inputs change or fonts finish loading.
  useEffect(() => {
    let active = true;
    const draw = () => {
      if (!active || !previewRef.current) return;
      renderShareCard(previewRef.current, {
        format,
        repoName,
        repoSource,
        graph,
        techStack,
        sourceCanvas: getCanvas(),
        renderSnapshot,
        includeDiagnostics,
      });
    };

    draw();

    if (typeof document !== 'undefined' && 'fonts' in document) {
      document.fonts.ready.then(draw).catch(() => {
        // Initial draw remains visible if fonts fail.
      });
    }

    return () => {
      active = false;
    };
  }, [format, repoName, repoSource, graph, techStack, getCanvas, renderSnapshot, includeDiagnostics]);

  const handleCopy = async () => {
    if (copyState === 'busy') return;
    setCopyState('busy');
    const result = await copyShareCardToClipboard({
      format,
      repoName,
      repoSource,
      graph,
      techStack,
      sourceCanvas: getCanvas(),
      renderSnapshot,
      includeDiagnostics,
    });
    onToast(result.message);
    if (result.ok) {
      setCopyState('copied');
      if (copyResetRef.current !== null) window.clearTimeout(copyResetRef.current);
      copyResetRef.current = window.setTimeout(() => setCopyState('idle'), 1800);
    } else {
      setCopyState('idle');
    }
  };

  const handleDownload = async () => {
    if (downloading) return;
    setDownloading(true);
    try {
      const filename = await downloadShareCardPng({
        format,
        repoName,
        repoSource,
        graph,
        techStack,
        sourceCanvas: getCanvas(),
        renderSnapshot,
        includeDiagnostics,
      });
      onToast(`Downloaded ${filename}`);
    } catch {
      onToast('Could not export share card PNG.');
    } finally {
      setDownloading(false);
    }
  };

  return (
    <div
      className="modal-backdrop"
      onClick={onClose}
      style={{ alignItems: 'center', paddingTop: 24, paddingBottom: 24 }}
    >
      <div
        className="modal-card"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label="Share card preview"
        style={{
          width: 860,
          maxWidth: 'calc(100vw - 32px)',
          maxHeight: 'calc(100vh - 48px)',
          display: 'flex',
          flexDirection: 'column',
          background: '#0b0e14',
          borderColor: 'rgba(255, 255, 255, 0.1)',
          borderRadius: 12,
        }}
      >
        <div
          className="modal-header"
          style={{
            background: '#0e1118',
            padding: '13px 16px 13px 20px',
            borderBottom: '1px solid rgba(255, 255, 255, 0.08)',
          }}
        >
          <span className="modal-title" style={{ fontSize: 14, fontWeight: 600 }}>
            Share Card
          </span>
          <button
            type="button"
            className="panel-header-btn"
            onClick={onClose}
            aria-label="Close share card modal"
            title="Close (Esc)"
          >
            <X size={16} />
          </button>
        </div>

        <div
          className="modal-body"
          style={{
            padding: 16,
            gap: 14,
            overflow: 'hidden',
            display: 'flex',
            flexDirection: 'column',
          }}
        >
          {/* Controls bar */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              flexWrap: 'wrap',
              gap: 10,
            }}
          >
            <div
              role="tablist"
              aria-label="Card format"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 2,
                padding: 3,
                borderRadius: 8,
                background: '#07090d',
                border: '1px solid rgba(255, 255, 255, 0.08)',
              }}
            >
              {(['landscape', 'square', 'mobile'] as const).map((key) => {
                const active = format === key;
                return (
                  <button
                    key={key}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setFormat(key)}
                    style={{
                      border: 'none',
                      borderRadius: 6,
                      padding: '5px 11px',
                      fontSize: 11.5,
                      fontWeight: 500,
                      letterSpacing: '-0.005em',
                      background: active ? 'rgba(255, 255, 255, 0.1)' : 'transparent',
                      color: active ? '#f4f6fa' : '#8590a5',
                      transition: 'background 150ms ease, color 150ms ease',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {SHARE_CARD_SPECS[key].label}
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              aria-pressed={includeDiagnostics}
              onClick={() => setIncludeDiagnostics((prev) => !prev)}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 8,
                height: 30,
                padding: '0 11px',
                borderRadius: 8,
                border: `1px solid ${includeDiagnostics ? 'rgba(255, 255, 255, 0.14)' : 'rgba(255, 255, 255, 0.07)'}`,
                background: includeDiagnostics ? 'rgba(255, 255, 255, 0.05)' : 'transparent',
                color: includeDiagnostics ? '#e8ecf4' : '#8590a5',
                fontSize: 11.5,
                fontWeight: 500,
                transition: 'background 150ms ease, border-color 150ms ease, color 150ms ease',
                whiteSpace: 'nowrap',
              }}
            >
              <span
                aria-hidden="true"
                style={{
                  width: 6,
                  height: 6,
                  borderRadius: '50%',
                  background: includeDiagnostics ? '#e8ecf4' : 'rgba(255, 255, 255, 0.22)',
                  transition: 'background 150ms ease',
                }}
              />
              Cycles &amp; God Files
            </button>
          </div>

          {/* Framed high-DPI preview stage */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              padding: 16,
              borderRadius: 10,
              background: '#050609',
              border: '1px solid rgba(255, 255, 255, 0.07)',
              minHeight: 280,
              overflow: 'hidden',
            }}
          >
            <canvas
              ref={previewRef}
              aria-label={`Preview of ${spec.label} share card for ${repoName}`}
              style={{
                display: 'block',
                maxWidth: '100%',
                maxHeight: 'min(54vh, 460px)',
                width: 'auto',
                height: 'auto',
                aspectRatio: `${spec.width} / ${spec.height}`,
                borderRadius: 4,
                border: '1px solid rgba(255, 255, 255, 0.08)',
              }}
            />
          </div>

          {/* Footer actions */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              flexWrap: 'wrap',
              gap: 10,
              paddingTop: 2,
            }}
          >
            <span
              className="mono"
              style={{
                fontSize: 11,
                color: '#788296',
                letterSpacing: '0.01em',
              }}
            >
              {outputSize} · PNG · 2×
            </span>

            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <button
                type="button"
                className="secondary-btn"
                onClick={handleCopy}
                disabled={copyState === 'busy'}
                style={{
                  height: 34,
                  padding: '0 14px',
                  borderRadius: 8,
                  fontSize: 12,
                  borderColor: 'rgba(255, 255, 255, 0.12)',
                  background: 'rgba(255, 255, 255, 0.04)',
                  color: '#e6eaf2',
                }}
              >
                {copyState === 'copied' ? <Check size={14} /> : <Copy size={14} />}
                {copyState === 'copied'
                  ? 'Copied'
                  : copyState === 'busy'
                    ? 'Copying…'
                    : 'Copy Image'}
              </button>

              <button
                type="button"
                className="primary-btn"
                onClick={handleDownload}
                disabled={downloading}
                style={{
                  height: 34,
                  padding: '0 15px',
                  borderRadius: 8,
                  fontSize: 12,
                  fontWeight: 600,
                  background: '#f2f4f8',
                  borderColor: '#f2f4f8',
                  color: '#080a0f',
                  boxShadow: 'none',
                }}
              >
                <Download size={14} />
                {downloading ? 'Exporting…' : 'Download PNG'}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
