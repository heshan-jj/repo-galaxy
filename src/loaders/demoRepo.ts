import type { SourceFile } from '../engine/types';

function file(path: string, content: string): SourceFile {
  const trimmed = content.replace(/^\n/, '');
  return { path, content: trimmed, size: trimmed.length };
}

export const DEMO_REPO_NAME = 'nexus-cloud-platform';

export const DEMO_FILES: SourceFile[] = [
  file(
    'tsconfig.json',
    `{
  "compilerOptions": {
    "baseUrl": ".",
    "paths": {
      "@nexus/core/*": ["packages/core/src/*"],
      "@nexus/ui/*": ["packages/ui/src/*"],
      "@/*": ["apps/web/src/*"]
    }
  }
}`
  ),
  file(
    'package.json',
    `{
  "name": "nexus-cloud-platform",
  "dependencies": {
    "react": "^18.3.1",
    "react-dom": "^18.3.1"
  },
  "devDependencies": {
    "vite": "^6.0.3",
    "vitest": "^2.1.8",
    "typescript": "^5.6.3"
  }
}`
  ),
  file(
    'services/engine/Cargo.toml',
    `[package]
name = "nexus-engine"
version = "0.1.0"
[dependencies]
serde = "1.0"
tokio = "1.40"`
  ),
  file(
    'services/gateway/go.mod',
    `module github.com/nexus/gateway

go 1.22`
  ),

  // --- packages/core ---
  file(
    'packages/core/src/types.ts',
    `export type Role = 'owner' | 'admin' | 'member' | 'viewer';

export interface TelemetryEvent {
  id: string;
  ts: number;
  kind: 'deploy' | 'alert' | 'metric' | 'audit';
  severity: 'info' | 'warn' | 'critical';
  payload: Record<string, unknown>;
}

export interface ServiceNode {
  id: string;
  name: string;
  region: string;
  status: 'healthy' | 'degraded' | 'offline';
  latencyMs: number;
  version: string;
}

export interface UserSession {
  userId: string;
  email: string;
  role: Role;
  token: string;
  expiresAt: number;
}

export interface DeploymentPlan {
  id: string;
  serviceId: string;
  targetVersion: string;
  canaryPercent: number;
  createdBy: string;
}

export interface ApiResponse<T> {
  data: T;
  requestId: string;
  durationMs: number;
}

export interface AlertRule {
  id: string;
  metric: string;
  threshold: number;
  windowSec: number;
  enabled: boolean;
}`
  ),
  file(
    'packages/core/src/constants.ts',
    `export const DEFAULT_TIMEOUT_MS = 12_000;
export const MAX_RETRY_ATTEMPTS = 3;
export const STREAM_HEARTBEAT_MS = 15_000;
export const REGIONS = ['us-east-1', 'us-west-2', 'eu-central-1', 'ap-southeast-1'] as const;
export const SEVERITY_ORDER = { info: 0, warn: 1, critical: 2 } as const;
export const API_PREFIX = '/api/v2';`
  ),
  file(
    'packages/core/src/errors.ts',
    `import type { ApiResponse } from './types';

export class NexusError extends Error {
  constructor(
    public readonly code: string,
    message: string,
    public readonly status = 500,
    public readonly requestId?: string
  ) {
    super(message);
    this.name = 'NexusError';
  }
}

export function isRetryableError(err: unknown): boolean {
  if (err instanceof NexusError) {
    return err.status === 429 || err.status >= 500;
  }
  return err instanceof TypeError;
}

export function unwrapResponse<T>(res: ApiResponse<T>): T {
  if (!res || typeof res !== 'object') {
    throw new NexusError('INVALID_PAYLOAD', 'Unexpected response envelope', 502);
  }
  return res.data;
}`
  ),
  file(
    'packages/core/src/format.ts',
    `import { SEVERITY_ORDER } from './constants';
import type { TelemetryEvent } from './types';

export function formatLatency(ms: number): string {
  if (ms < 1000) return \`\${Math.round(ms)}ms\`;
  return \`\${(ms / 1000).toFixed(2)}s\`;
}

export function formatTimestamp(ts: number): string {
  return new Date(ts).toISOString().replace('T', ' ').slice(0, 19);
}

export function sortEvents(events: TelemetryEvent[]): TelemetryEvent[] {
  return [...events].sort(
    (a, b) => SEVERITY_ORDER[b.severity] - SEVERITY_ORDER[a.severity] || b.ts - a.ts
  );
}`
  ),
  // Circular dependency #1: state.ts <-> events.ts
  file(
    'packages/core/src/events.ts',
    `import { getCurrentSession } from './state';
import type { TelemetryEvent } from './types';

type Listener = (event: TelemetryEvent) => void;

const listeners = new Set<Listener>();

export function subscribeEvents(fn: Listener): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function emitEvent(event: TelemetryEvent): void {
  const session = getCurrentSession();
  const enriched: TelemetryEvent = {
    ...event,
    payload: { ...event.payload, actor: session?.email ?? 'system' },
  };
  for (const fn of listeners) fn(enriched);
}`
  ),
  file(
    'packages/core/src/state.ts',
    `import { emitEvent } from './events';
import type { ServiceNode, UserSession } from './types';

interface CoreState {
  session: UserSession | null;
  services: Map<string, ServiceNode>;
}

const state: CoreState = {
  session: null,
  services: new Map(),
};

export function getCurrentSession(): UserSession | null {
  return state.session;
}

export function setSession(session: UserSession | null): void {
  state.session = session;
  emitEvent({
    id: crypto.randomUUID(),
    ts: Date.now(),
    kind: 'audit',
    severity: 'info',
    payload: { action: session ? 'login' : 'logout' },
  });
}

export function upsertService(node: ServiceNode): void {
  state.services.set(node.id, node);
}`
  ),
  file(
    'packages/core/src/index.ts',
    `export * from './types';
export * from './constants';
export * from './errors';
export * from './format';
export * from './events';
export * from './state';`
  ),

  // --- packages/ui ---
  file(
    'packages/ui/src/tokens.ts',
    `export const palette = {
  bg: '#06090f',
  surface: '#0c111a',
  border: '#1c2536',
  text: '#eef2f7',
  cyan: '#38bdf8',
  rose: '#f43f5e',
  amber: '#eab308',
  emerald: '#10b981',
} as const;

export const spacing = [0, 4, 8, 12, 16, 24, 32] as const;`
  ),
  file(
    'packages/ui/src/Badge.tsx',
    `import React from 'react';
import { palette } from './tokens';

interface BadgeProps {
  label: string;
  tone?: 'info' | 'warn' | 'critical' | 'ok';
}

export function Badge({ label, tone = 'info' }: BadgeProps) {
  const color =
    tone === 'critical'
      ? palette.rose
      : tone === 'warn'
        ? palette.amber
        : tone === 'ok'
          ? palette.emerald
          : palette.cyan;
  return <span style={{ color, border: \`1px solid \${color}\` }}>{label}</span>;
}`
  ),
  file(
    'packages/ui/src/Card.tsx',
    `import React from 'react';
import { palette } from './tokens';

export function Card({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section style={{ background: palette.surface, border: \`1px solid \${palette.border}\` }}>
      <header>{title}</header>
      <div>{children}</div>
    </section>
  );
}`
  ),
  file(
    'packages/ui/src/DataTable.tsx',
    `import React from 'react';
import { palette } from './tokens';

export function DataTable<T extends { id: string }>({
  rows,
  renderRow,
}: {
  rows: T[];
  renderRow: (row: T) => React.ReactNode;
}) {
  return (
    <table style={{ color: palette.text, borderColor: palette.border }}>
      <tbody>
        {rows.map((row) => (
          <tr key={row.id}>{renderRow(row)}</tr>
        ))}
      </tbody>
    </table>
  );
}`
  ),
  file(
    'packages/ui/src/Sparkline.tsx',
    `import React from 'react';
import { palette } from './tokens';

export function Sparkline({ points, color = palette.cyan }: { points: number[]; color?: string }) {
  const max = Math.max(1, ...points);
  const d = points
    .map((p, i) => \`\${i === 0 ? 'M' : 'L'}\${i * 8},\${24 - (p / max) * 20}\`)
    .join(' ');
  return (
    <svg width={points.length * 8} height={24}>
      <path d={d} stroke={color} fill="none" strokeWidth={1.5} />
    </svg>
  );
}`
  ),
  file(
    'packages/ui/src/index.ts',
    `export { Badge } from './Badge';
export { Card } from './Card';
export { DataTable } from './DataTable';
export { Sparkline } from './Sparkline';
export { palette, spacing } from './tokens';`
  ),

  // --- apps/web ---
  file(
    'apps/web/src/api/client.ts',
    `import {
  API_PREFIX,
  DEFAULT_TIMEOUT_MS,
  MAX_RETRY_ATTEMPTS,
  NexusError,
  getCurrentSession,
  isRetryableError,
  unwrapResponse,
} from '@nexus/core/index';
import type { ApiResponse } from '@nexus/core/types';

export async function apiRequest<T>(path: string, init: RequestInit = {}): Promise<T> {
  const session = getCurrentSession();
  let lastErr: unknown;

  for (let attempt = 0; attempt < MAX_RETRY_ATTEMPTS; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), DEFAULT_TIMEOUT_MS);
    try {
      const res = await fetch(\`\${API_PREFIX}\${path}\`, {
        ...init,
        signal: controller.signal,
        headers: {
          'Content-Type': 'application/json',
          ...(session ? { Authorization: \`Bearer \${session.token}\` } : {}),
          ...init.headers,
        },
      });
      if (!res.ok) {
        throw new NexusError(\`HTTP_\${res.status}\`, res.statusText, res.status);
      }
      const envelope = (await res.json()) as ApiResponse<T>;
      return unwrapResponse(envelope);
    } catch (err) {
      lastErr = err;
      if (!isRetryableError(err)) throw err;
    } finally {
      clearTimeout(timer);
    }
  }
  throw lastErr;
}`
  ),
  file(
    'apps/web/src/api/services.ts',
    `import { apiRequest } from './client';
import type { ServiceNode } from '@nexus/core/types';

export function listServices(): Promise<ServiceNode[]> {
  return apiRequest<ServiceNode[]>('/services');
}

export function getServiceById(id: string): Promise<ServiceNode> {
  return apiRequest<ServiceNode>(\`/services/\${encodeURIComponent(id)}\`);
}

export function restartService(id: string): Promise<{ accepted: boolean }> {
  return apiRequest('/services/restart', {
    method: 'POST',
    body: JSON.stringify({ id }),
  });
}`
  ),
  file(
    'apps/web/src/api/deployments.ts',
    `import { apiRequest } from './client';
import type { DeploymentPlan } from '@nexus/core/types';

export function listDeployments(): Promise<DeploymentPlan[]> {
  return apiRequest<DeploymentPlan[]>('/deployments');
}

export function triggerCanary(plan: Omit<DeploymentPlan, 'id'>): Promise<DeploymentPlan> {
  return apiRequest<DeploymentPlan>('/deployments', {
    method: 'POST',
    body: JSON.stringify(plan),
  });
}`
  ),
  file(
    'apps/web/src/api/alerts.ts',
    `import { apiRequest } from './client';
import type { AlertRule } from '@nexus/core/types';

export function fetchAlertRules(): Promise<AlertRule[]> {
  return apiRequest<AlertRule[]>('/alerts/rules');
}

export function toggleAlertRule(id: string, enabled: boolean): Promise<AlertRule> {
  return apiRequest<AlertRule>(\`/alerts/rules/\${id}\`, {
    method: 'PATCH',
    body: JSON.stringify({ enabled }),
  });
}`
  ),
  file(
    'apps/web/src/api/stream.ts',
    `import { STREAM_HEARTBEAT_MS, emitEvent } from '@nexus/core/index';
import type { TelemetryEvent } from '@nexus/core/types';

export function openTelemetryStream(url: string): () => void {
  const ws = new WebSocket(url);
  const heartbeat = setInterval(() => {
    if (ws.readyState === WebSocket.OPEN) ws.send('ping');
  }, STREAM_HEARTBEAT_MS);

  ws.onmessage = (msg) => {
    const evt = JSON.parse(msg.data) as TelemetryEvent;
    emitEvent(evt);
  };

  return () => {
    clearInterval(heartbeat);
    ws.close();
  };
}`
  ),
  // Circular dependency #2 (3-file cycle): useTelemetry -> useAlerts -> useNotifications -> useTelemetry
  file(
    'apps/web/src/hooks/useTelemetry.ts',
    `import { useEffect, useState } from 'react';
import { sortEvents, subscribeEvents } from '@nexus/core/index';
import type { TelemetryEvent } from '@nexus/core/types';
import { openTelemetryStream } from '@/api/stream';
import { useAlerts } from './useAlerts';

export function useTelemetry(endpoint: string) {
  const [events, setEvents] = useState<TelemetryEvent[]>([]);
  const { evaluateEvent } = useAlerts();

  useEffect(() => {
    const stopStream = openTelemetryStream(endpoint);
    const unsub = subscribeEvents((evt) => {
      evaluateEvent(evt);
      setEvents((prev) => sortEvents([evt, ...prev]).slice(0, 120));
    });
    return () => {
      unsub();
      stopStream();
    };
  }, [endpoint, evaluateEvent]);

  return events;
}`
  ),
  file(
    'apps/web/src/hooks/useAlerts.ts',
    `import { useCallback, useEffect, useState } from 'react';
import type { AlertRule, TelemetryEvent } from '@nexus/core/types';
import { fetchAlertRules } from '@/api/alerts';
import { useNotifications } from './useNotifications';

export function useAlerts() {
  const [rules, setRules] = useState<AlertRule[]>([]);
  const { pushCritical } = useNotifications();

  useEffect(() => {
    void fetchAlertRules().then(setRules);
  }, []);

  const evaluateEvent = useCallback(
    (evt: TelemetryEvent) => {
      if (evt.severity === 'critical') {
        pushCritical(\`Critical \${evt.kind}: \${evt.id}\`);
      }
    },
    [pushCritical]
  );

  return { rules, evaluateEvent };
}`
  ),
  file(
    'apps/web/src/hooks/useNotifications.ts',
    `import { useCallback, useState } from 'react';
import { useTelemetry } from './useTelemetry';

export function useNotifications() {
  const [messages, setMessages] = useState<string[]>([]);
  // Accidental back-edge creating a 3-node hook cycle
  const recent = useTelemetry('/ws/notify');

  const pushCritical = useCallback((msg: string) => {
    setMessages((prev) => [msg, ...prev].slice(0, 10));
  }, []);

  return { messages, count: recent.length, pushCritical };
}`
  ),
  file(
    'apps/web/src/hooks/useServices.ts',
    `import { useEffect, useState } from 'react';
import type { ServiceNode } from '@nexus/core/types';
import { upsertService } from '@nexus/core/state';
import { listServices } from '@/api/services';

export function useServices() {
  const [services, setServices] = useState<ServiceNode[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    listServices()
      .then((items) => {
        items.forEach(upsertService);
        setServices(items);
      })
      .finally(() => setLoading(false));
  }, []);

  return { services, loading };
}`
  ),
  file(
    'apps/web/src/pages/OverviewPage.tsx',
    `import React from 'react';
import { Card, Sparkline, Badge } from '@nexus/ui/index';
import { formatLatency } from '@nexus/core/format';
import { useServices } from '@/hooks/useServices';
import { useTelemetry } from '@/hooks/useTelemetry';

export function OverviewPage() {
  const { services } = useServices();
  const events = useTelemetry('/ws/telemetry');
  const latencies = services.map((s) => s.latencyMs);

  return (
    <main>
      <Card title="Cluster Latency">
        <Sparkline points={latencies} />
        <span>{formatLatency(latencies[0] ?? 0)}</span>
      </Card>
      <Card title="Active Events">
        <Badge label={\`\${events.length} events\`} tone={events.length > 5 ? 'warn' : 'ok'} />
      </Card>
    </main>
  );
}`
  ),
  file(
    'apps/web/src/pages/ServicesPage.tsx',
    `import React from 'react';
import { Badge, Card, DataTable } from '@nexus/ui/index';
import { formatLatency } from '@nexus/core/format';
import { useServices } from '@/hooks/useServices';
import { restartService } from '@/api/services';

export function ServicesPage() {
  const { services } = useServices();

  return (
    <Card title="Managed Services">
      <DataTable
        rows={services}
        renderRow={(svc) => (
          <>
            <td>{svc.name}</td>
            <td>{formatLatency(svc.latencyMs)}</td>
            <td>
              <Badge label={svc.status} tone={svc.status === 'healthy' ? 'ok' : 'critical'} />
            </td>
            <td>
              <button onClick={() => void restartService(svc.id)}>Restart</button>
            </td>
          </>
        )}
      />
    </Card>
  );
}`
  ),
  file(
    'apps/web/src/pages/DeploymentsPage.tsx',
    `import React, { useEffect, useState } from 'react';
import { Card, DataTable } from '@nexus/ui/index';
import type { DeploymentPlan } from '@nexus/core/types';
import { listDeployments, triggerCanary } from '@/api/deployments';

export function DeploymentsPage() {
  const [plans, setPlans] = useState<DeploymentPlan[]>([]);

  useEffect(() => {
    void listDeployments().then(setPlans);
  }, []);

  return (
    <Card title="Canary Rollouts">
      <button
        onClick={() =>
          void triggerCanary({
            serviceId: 'api-core',
            targetVersion: '2.14.0',
            canaryPercent: 10,
            createdBy: 'ops-bot',
          })
        }
      >
        Start Canary
      </button>
      <DataTable rows={plans} renderRow={(p) => <td>{p.targetVersion}</td>} />
    </Card>
  );
}`
  ),
  file(
    'apps/web/src/pages/AlertsPage.tsx',
    `import React from 'react';
import { Badge, Card } from '@nexus/ui/index';
import { formatTimestamp } from '@nexus/core/format';
import { useAlerts } from '@/hooks/useAlerts';
import { toggleAlertRule } from '@/api/alerts';

export function AlertsPage() {
  const { rules } = useAlerts();

  return (
    <Card title="Alert Policies">
      {rules.map((r) => (
        <div key={r.id}>
          <span>{r.metric}</span>
          <Badge label={r.enabled ? 'ON' : 'OFF'} tone={r.enabled ? 'ok' : 'info'} />
          <span>{formatTimestamp(Date.now())}</span>
          <button onClick={() => void toggleAlertRule(r.id, !r.enabled)}>Toggle</button>
        </div>
      ))}
    </Card>
  );
}`
  ),
  file(
    'apps/web/src/App.tsx',
    `import React from 'react';
import { OverviewPage } from './pages/OverviewPage';
import { ServicesPage } from './pages/ServicesPage';
import { DeploymentsPage } from './pages/DeploymentsPage';
import { AlertsPage } from './pages/AlertsPage';

export function App() {
  return (
    <div>
      <OverviewPage />
      <ServicesPage />
      <DeploymentsPage />
      <AlertsPage />
    </div>
  );
}`
  ),
  file(
    'apps/web/src/main.tsx',
    `import React from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';

createRoot(document.getElementById('root')!).render(<App />);`
  ),

  // --- services/api (Python) ---
  file(
    'services/api/config.py',
    `import os

DATABASE_URL = os.getenv("DATABASE_URL", "postgresql://localhost/nexus")
REDIS_URL = os.getenv("REDIS_URL", "redis://localhost:6379")
TOKEN_TTL_SECONDS = 3600
ENVIRONMENT = os.getenv("NEXUS_ENV", "production")`
  ),
  file(
    'services/api/db.py',
    `from .config import DATABASE_URL

class ConnectionPool:
    def __init__(self, dsn: str):
        self.dsn = dsn

    def query(self, sql: str):
        return []

pool = ConnectionPool(DATABASE_URL)`
  ),
  file(
    'services/api/schemas.py',
    `from dataclasses import dataclass

@dataclass
class ServiceRecord:
    id: str
    name: str
    region: str
    latency_ms: float

@dataclass
class DeploymentRecord:
    id: str
    service_id: str
    version: str
    canary_percent: int`
  ),
  file(
    'services/api/routes/services.py',
    `from ..db import pool
from ..schemas import ServiceRecord

def list_services():
    rows = pool.query("SELECT id, name, region, latency_ms FROM services")
    return [ServiceRecord(*r) for r in rows]`
  ),
  file(
    'services/api/routes/deployments.py',
    `from ..db import pool
from ..schemas import DeploymentRecord

def create_deployment(service_id: str, version: str, canary: int):
    pool.query("INSERT INTO deployments VALUES (...)")
    return DeploymentRecord("dep-1", service_id, version, canary)`
  ),
  file(
    'services/api/main.py',
    `from .config import ENVIRONMENT
from .routes import services, deployments

def bootstrap():
    return {
        "env": ENVIRONMENT,
        "services": services.list_services,
        "deploy": deployments.create_deployment,
    }`
  ),

  // --- services/gateway (Go) ---
  file(
    'services/gateway/internal/config/config.go',
    `package config

type Settings struct {
    ListenAddr string
    Upstream   string
}

func Load() Settings {
    return Settings{ListenAddr: ":8080", Upstream: "http://localhost:9000"}
}`
  ),
  file(
    'services/gateway/internal/proxy/proxy.go',
    `package proxy

import (
    "net/http"
    "github.com/nexus/gateway/internal/config"
)

func NewHandler(cfg config.Settings) http.Handler {
    return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
        w.WriteHeader(http.StatusOK)
    })
}`
  ),
  file(
    'services/gateway/cmd/main.go',
    `package main

import (
    "net/http"
    "github.com/nexus/gateway/internal/config"
    "github.com/nexus/gateway/internal/proxy"
)

func main() {
    cfg := config.Load()
    handler := proxy.NewHandler(cfg)
    _ = http.ListenAndServe(cfg.ListenAddr, handler)
}`
  ),

  // --- services/engine (Rust) ---
  file(
    'services/engine/src/metrics.rs',
    `pub struct Sample {
    pub name: String,
    pub value: f64,
}

pub fn percentile(values: &mut [f64], p: f64) -> f64 {
    if values.is_empty() { return 0.0; }
    values.sort_by(|a, b| a.partial_cmp(b).unwrap());
    let idx = ((values.len() - 1) as f64 * p) as usize;
    values[idx]
}`
  ),
  file(
    'services/engine/src/pipeline.rs',
    `use crate::metrics::{percentile, Sample};

pub fn summarize(samples: &[Sample]) -> f64 {
    let mut vals: Vec<f64> = samples.iter().map(|s| s.value).collect();
    percentile(&mut vals, 0.95)
}`
  ),
  file(
    'services/engine/src/lib.rs',
    `pub mod metrics;
pub mod pipeline;

use crate::pipeline::summarize;

pub fn health_score() -> f64 {
    summarize(&[])
}`
  ),

  // --- scripts & orphans ---
  file(
    'scripts/legacy-seed.ts',
    `// Legacy one-off migration script — no longer referenced by the app.
const SEED_REGIONS = ['us-east-1', 'eu-west-1'];

export function printSeedSql() {
  for (const r of SEED_REGIONS) {
    console.log(\`INSERT INTO regions (name) VALUES ('\${r}');\`);
  }
}`
  ),
  file(
    'scripts/old-benchmark.py',
    `# Standalone benchmark kept for historical comparison.
import time

def run(iterations=1000):
    t0 = time.perf_counter()
    sum(range(iterations))
    return time.perf_counter() - t0`
  ),

  // --- tests ---
  file(
    'tests/format.test.ts',
    `import { formatLatency, sortEvents } from '@nexus/core/format';
import { NexusError, isRetryableError } from '@nexus/core/errors';

export function verifyCore() {
  const err = new NexusError('RATE', 'Too many', 429);
  return formatLatency(240) === '240ms' && isRetryableError(err) && sortEvents([]).length === 0;
}`
  ),
  file(
    'tests/client.test.ts',
    `import { apiRequest } from '@/api/client';

export function verifyClient() {
  return typeof apiRequest === 'function';
}`
  ),
];
