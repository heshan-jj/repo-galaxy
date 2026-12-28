<p align="center">
  <img src="./docs/banner.svg" alt="Repo Galaxy — Codebase Architecture & Blast-Radius Visualizer" width="100%" />
</p>

<p align="center">
  <a href="https://repogalaxy.vercel.app/"><img alt="Live Demo" src="https://img.shields.io/badge/Live%20Demo-repogalaxy.vercel.app-0e1015?style=flat-square&logo=vercel&logoColor=white&labelColor=0e1015&color=5e9ef7" /></a>
  <img alt="React 18" src="https://img.shields.io/badge/React-18-161922?style=flat-square&logo=react&logoColor=61DAFB&labelColor=0e1015" />
  <img alt="TypeScript" src="https://img.shields.io/badge/TypeScript-Strict-161922?style=flat-square&logo=typescript&logoColor=3178C6&labelColor=0e1015" />
  <img alt="Vite" src="https://img.shields.io/badge/Vite-6-161922?style=flat-square&logo=vite&logoColor=646CFF&labelColor=0e1015" />
  <img alt="Vitest" src="https://img.shields.io/badge/Tests-16%2F16%20passing-161922?style=flat-square&logo=vitest&logoColor=6E9F18&labelColor=0e1015" />
  <img alt="Zero Backend" src="https://img.shields.io/badge/Backend-None%20(100%25%20Client)-161922?style=flat-square&labelColor=0e1015" />
</p>

**Repo Galaxy** ([repogalaxy.vercel.app](https://repogalaxy.vercel.app/)) is an interactive, zero-backend codebase architecture and blast-radius visualizer built with React, TypeScript, Vite, and a 60fps Canvas force-directed renderer. Drop any local folder or paste a public GitHub URL to map dependencies, spot circular chains and god files, trace exact change impact, inspect source imports, and export editorial share cards.

<p align="center">
  <img src="./docs/galaxy-overview.png" alt="Repo Galaxy overview showing cluster nebulae, Tech Stack breakdown, and floating controls" width="100%" />
</p>

---

## Features

### 1. Zero-Backend Input Modes
- **Instant Demo** — Loads a realistic multi-language monorepo (`nexus-cloud-platform`) immediately on launch.
- **Local Folder Drop / Picker** — Drag-and-drop a directory onto the window or pick one via folder selector. Runs 100% locally with zero rate limits, ignoring `node_modules`, `.git`, `dist`, `build`, `.next`, `venv`, and binary files.
- **Public GitHub Repo URL** — Paste `owner/repo` or any GitHub URL. Fetches the file tree in a single Git Trees API call and downloads source files concurrently with progress feedback and an optional Personal Access Token input for higher API limits.

<p align="center">
  <img src="./docs/source-modal.png" alt="Source modal supporting GitHub URL, Local Folder, and Instant Demo" width="76%" />
</p>

### 2. Multi-Language Static Analysis & Tech Stack Detection
Parses real imports client-side across **10 languages/extensions** with zero server round-trips:
- **JS / TS / JSX / TSX** — relative paths, extensionless imports, index files, `require()`, dynamic `import()`, `@/` & `~/` aliases, and `tsconfig.json` / `jsconfig.json` path mappings.
- **Python** — relative (`from ..db import ...`) and package imports.
- **Go** — single and block `import (...)` resolved against `go.mod` module prefixes.
- **Rust** — `mod foo;`, multiline `use` blocks, and cross-crate workspace imports resolved via `Cargo.toml`.
- **Kotlin / Java** — package + top-level symbol indexing (`class`, `interface`, `object`, `data class`, `sealed class`, `fun`), nested member peeling, and automatic Android architectural layer clustering (`data`, `ui`, `presentation`, `domain`).
- **Swift** — module and declaration imports.
- **Automatic Tech Stack** — Detects language distribution plus frameworks, UI libraries, databases, build tools, and test runners from `package.json`, `Cargo.toml`, `build.gradle(.kts)`, `libs.versions.toml`, `pyproject.toml`, `requirements.txt`, `go.mod`, `Package.swift`, `tauri.conf.json`, and `Dockerfile`.

### 3. Blast-Radius Mode & Code Diagnostics
Click any file to isolate its dependency neighborhood:
- **Upstream Dependencies** — Everything the selected file imports (direct and transitive).
- **Downstream Blast Radius** — Everything that could break if the file changes, color-coded by hop depth (`H1`, `H2`, `H3+`) with an exact **impact percentage**, expanding shockwave ripples, and curved comet-trail flow particles.
- **Graph Diagnostics** — Detects **circular dependencies** (Tarjan's SCC algorithm with clickable chains), **god files** (highest coupling/centrality), and **orphan files** (zero connections).
- **Inspector Drawer** — Shows LOC, size, fan-in, fan-out, impact %, clickable incoming/outgoing links, circular dependency chains, and a syntax-highlighted source viewer with import lines highlighted.

| Blast-Radius Impact | Source Inspector (Imports Highlighted) |
| :---: | :---: |
| <img src="./docs/blast-radius.png" alt="Blast-Radius mode with hop-coded arcs and Inspector Relations tab" /> | <img src="./docs/code-inspector.png" alt="Inspector Drawer Source tab showing highlighted import lines" /> |

### 4. Downloadable Social Share Cards
Export a crisp 2× high-DPI editorial PNG poster for X, LinkedIn, GitHub, or mobile stories right from the **Share** button or `Ctrl/Cmd + K`:
- **1200×630 Landscape** (`2400×1260 px` @ 2×)
- **1080×1080 Square** (`2160×2160 px` @ 2×)
- **1080×1920 Mobile (9:16)** (`1080×1920 px` @ 2×)
- Purpose-built tight-framed codebase graph snapshot (enlarged nodes, crisp curved edges, cluster headings, collision-culled hub labels, no random starfield clutter) paired with tabular metrics, proportional language bar, Tech Stack tags, core hubs, optional `Cycles & God Files` toggle, **Copy Image**, and **Download PNG**.

<p align="center">
  <img src="./docs/share-card.png" alt="Editorial Social Share Card preview modal (1200x630 Landscape)" width="88%" />
</p>

---

## Architecture

The static analyzer, graph algorithms, loaders, renderer, and UI are cleanly separated so the engine has zero React or DOM dependencies:

```mermaid
flowchart LR
  subgraph Loaders["Input Loaders (src/loaders/)"]
    D["demoRepo.ts"]
    L["localLoader.ts"]
    G["githubLoader.ts"]
  end

  subgraph Engine["Pure TS Engine (src/engine/)"]
    P["parser.ts<br/>Imports & Aliases"]
    GR["graph.ts<br/>Tarjan SCC & Blast BFS"]
    TS["techStack.ts<br/>Manifest Detection"]
  end

  subgraph View["Visualization & UI"]
    R["GalaxyRenderer.ts<br/>60fps Canvas + d3-force"]
    SC["shareCard.ts<br/>2x PNG Poster"]
    UI["React UI + Command Palette<br/>Inspector + Filters"]
  end

  Loaders --> P
  P --> GR
  Loaders --> TS
  GR --> R
  GR --> UI
  TS --> UI
  R --> SC
  UI --> SC
```

---

## Quick Start

```bash
git clone https://github.com/heshan-jj/repo-galaxy.git
cd repo-galaxy
npm install
npm run dev
```

### Scripts

| Command | Description |
| :--- | :--- |
| `npm run dev` | Start the Vite development server |
| `npm test` | Run unit tests (import resolver, blast-radius BFS, cycle detection, tech stack) |
| `npm run build` | Type-check (`tsc --noEmit`) and build the production bundle |
| `npm run preview` | Preview the production build locally |

---

## Keyboard Shortcuts

| Shortcut | Action |
| :--- | :--- |
| `Ctrl/Cmd + K` | Open Command Palette (fuzzy-jump to files or toggle views) |
| `Esc` | Clear Blast-Radius selection or close active modal |
| `Scroll` | Zoom to cursor |
| `Drag Node` | Reposition node interactively |
| `Drag Canvas` | Pan across the galaxy |

---

## Tech Stack

- **UI**: React 18, TypeScript (strict), Lucide Icons
- **Graph Layout**: `d3-force` (Barnes-Hut charge simulation with cluster attraction) + HTML5 Canvas 2D
- **Build & Test**: Vite 6, Vitest
