import { FolderUp, Github, Sparkles, Upload, X } from 'lucide-react';
import { useRef, useState } from 'react';
import { DEMO_FILES, DEMO_REPO_NAME } from '../loaders/demoRepo';
import { loadFromGitHub } from '../loaders/githubLoader';
import {
  loadFromDataTransfer,
  loadFromFileList,
  type LoadedRepo,
  type LoadProgress,
} from '../loaders/localLoader';

interface SourceModalProps {
  onLoaded: (repo: LoadedRepo) => void;
  onClose: () => void;
}

type Tab = 'github' | 'local' | 'demo';

export function SourceModal({ onLoaded, onClose }: SourceModalProps) {
  const [tab, setTab] = useState<Tab>('github');
  const [repoInput, setRepoInput] = useState('');
  const [token, setToken] = useState('');
  const [loading, setLoading] = useState(false);
  const [progress, setProgress] = useState<LoadProgress | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const abortRef = useRef<AbortController | null>(null);
  const folderInputRef = useRef<HTMLInputElement | null>(null);

  const handleLoadGitHub = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    const controller = new AbortController();
    abortRef.current = controller;
    try {
      const repo = await loadFromGitHub(repoInput, {
        token: token.trim() || undefined,
        signal: controller.signal,
        onProgress: setProgress,
      });
      onLoaded(repo);
      onClose();
    } catch (err) {
      if ((err as Error).name !== 'AbortError') {
        setError((err as Error).message || 'Failed to load repository.');
      }
    } finally {
      setLoading(false);
      setProgress(null);
      abortRef.current = null;
    }
  };

  const handlePickFolder = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    setError(null);
    setLoading(true);
    try {
      const repo = await loadFromFileList(files, setProgress);
      if (repo.files.length === 0) {
        setError(
          'No supported source files (JS/TS, Python, Go, Rust, Kotlin, Java, Swift) found in folder.'
        );
      } else {
        onLoaded(repo);
        onClose();
      }
    } catch (err) {
      setError((err as Error).message || 'Failed to read folder.');
    } finally {
      setLoading(false);
      setProgress(null);
      e.target.value = '';
    }
  };

  const handleDrop = async (e: React.DragEvent) => {
    e.preventDefault();
    setDragging(false);
    setError(null);
    setLoading(true);
    try {
      const repo = await loadFromDataTransfer(e.dataTransfer, setProgress);
      if (repo.files.length === 0) {
        setError('No supported source files found in dropped folder.');
      } else {
        onLoaded(repo);
        onClose();
      }
    } catch (err) {
      setError((err as Error).message || 'Failed to read dropped folder.');
    } finally {
      setLoading(false);
      setProgress(null);
    }
  };

  const handleLoadDemo = () => {
    onLoaded({
      name: DEMO_REPO_NAME,
      source: 'demo',
      files: DEMO_FILES,
      meta: `${DEMO_FILES.length} files`,
    });
    onClose();
  };

  const handleCancel = () => {
    abortRef.current?.abort();
    setLoading(false);
    setProgress(null);
  };

  const pct =
    progress && progress.total > 0 ? Math.min(100, (progress.current / progress.total) * 100) : 0;

  return (
    <div className="modal-backdrop" onClick={() => !loading && onClose()}>
      <div className="modal-card" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Load repository">
        <div className="modal-header">
          <span className="modal-title">Load Repository</span>
          <button
            className="panel-header-btn"
            onClick={() => (loading ? handleCancel() : onClose())}
            title="Close"
          >
            <X size={16} />
          </button>
        </div>

        <div className="modal-body">
          <div className="source-tabs">
            <button
              className={`source-tab ${tab === 'github' ? 'active' : ''}`}
              onClick={() => {
                setTab('github');
                setError(null);
              }}
              disabled={loading}
            >
              <Github size={14} />
              GitHub URL
            </button>
            <button
              className={`source-tab ${tab === 'local' ? 'active' : ''}`}
              onClick={() => {
                setTab('local');
                setError(null);
              }}
              disabled={loading}
            >
              <FolderUp size={14} />
              Local Folder
            </button>
            <button
              className={`source-tab ${tab === 'demo' ? 'active' : ''}`}
              onClick={() => {
                setTab('demo');
                setError(null);
              }}
              disabled={loading}
            >
              <Sparkles size={14} />
              Instant Demo
            </button>
          </div>

          {tab === 'github' && (
            <form
              key="github"
              className="tab-pane-fade"
              onSubmit={handleLoadGitHub}
              style={{ display: 'flex', flexDirection: 'column', gap: 12 }}
            >
              <div>
                <label className="field-label" htmlFor="gh-repo">
                  Public GitHub Repo or URL
                </label>
                <input
                  id="gh-repo"
                  className="text-input"
                  value={repoInput}
                  onChange={(e) => setRepoInput(e.target.value)}
                  placeholder="facebook/react or https://github.com/owner/repo"
                  disabled={loading}
                  autoFocus
                />
              </div>
              <div>
                <label className="field-label" htmlFor="gh-token">
                  GitHub Personal Access Token (optional — avoids rate limits)
                </label>
                <input
                  id="gh-token"
                  className="text-input"
                  type="password"
                  value={token}
                  onChange={(e) => setToken(e.target.value)}
                  placeholder="ghp_... (stays strictly in your browser memory)"
                  disabled={loading}
                />
              </div>
              <div className="hint-text">
                Fetches the file tree in a single Git Trees API call, then downloads supported
                JS/TS, Python, Go, Rust, Kotlin, Java, and Swift source files concurrently (max
                1,500 files).
              </div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
                {loading ? (
                  <button type="button" className="secondary-btn" onClick={handleCancel}>
                    Cancel
                  </button>
                ) : (
                  <button type="submit" className="primary-btn" disabled={!repoInput.trim()}>
                    Analyze Repository
                  </button>
                )}
              </div>
            </form>
          )}

          {tab === 'local' && (
            <div key="local" className="tab-pane-fade" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div
                className={`dropzone ${dragging ? 'dragging' : ''}`}
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragging(true);
                }}
                onDragLeave={() => setDragging(false)}
                onDrop={handleDrop}
              >
                <Upload size={22} style={{ color: 'var(--accent)' }} />
                <div style={{ fontWeight: 500 }}>Drag & drop a repository folder here</div>
                <div className="hint-text">
                  Analyzed 100% locally in your browser · zero rate limits · skips{' '}
                  <span className="mono">node_modules</span>, <span className="mono">.git</span>,{' '}
                  <span className="mono">dist</span>, <span className="mono">build</span>,{' '}
                  <span className="mono">.next</span>, <span className="mono">venv</span>
                </div>
                <button
                  type="button"
                  className="primary-btn"
                  style={{ marginTop: 6 }}
                  onClick={() => folderInputRef.current?.click()}
                  disabled={loading}
                >
                  Choose Folder
                </button>
                <input
                  ref={folderInputRef}
                  type="file"
                  style={{ display: 'none' }}
                  multiple
                  // @ts-expect-error webkitdirectory is standard in Chromium/Safari/Firefox
                  webkitdirectory=""
                  onChange={handlePickFolder}
                />
              </div>
            </div>
          )}

          {tab === 'demo' && (
            <div key="demo" className="tab-pane-fade" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div className="progress-box">
                <div style={{ fontWeight: 600 }} className="mono">
                  {DEMO_REPO_NAME}
                </div>
                <div className="hint-text">
                  Realistic multi-language monorepo featuring TypeScript, React/TSX, Python, Go, and
                  Rust services, <span className="mono">@/</span> path aliases, 2 intentional
                  circular dependency chains, god files, orphan scripts, and test files.
                </div>
              </div>
              <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                <button type="button" className="primary-btn" onClick={handleLoadDemo}>
                  Load Demo Repository
                </button>
              </div>
            </div>
          )}

          {progress && (
            <div className="progress-box">
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11 }}>
                <span>{progress.phase}</span>
                <span className="mono">{Math.round(pct)}%</span>
              </div>
              <div className="progress-track">
                <div className="progress-fill" style={{ width: `${pct}%` }} />
              </div>
            </div>
          )}

          {error && <div className="error-box">{error}</div>}
        </div>
      </div>
    </div>
  );
}
