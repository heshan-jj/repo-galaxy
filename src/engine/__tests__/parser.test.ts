import { describe, expect, it } from 'vitest';
import {
  createResolverContext,
  parseImports,
  resolveImport,
  shouldIgnorePath,
} from '../parser';
import type { SourceFile } from '../types';

const makeFile = (path: string, content: string): SourceFile => ({
  path,
  content,
  size: content.length,
});

describe('shouldIgnorePath', () => {
  it('ignores build artifacts, dependencies, and binary files', () => {
    expect(shouldIgnorePath('node_modules/react/index.js')).toBe(true);
    expect(shouldIgnorePath('.git/config')).toBe(true);
    expect(shouldIgnorePath('apps/web/dist/main.js')).toBe(true);
    expect(shouldIgnorePath('services/api/.venv/lib/foo.py')).toBe(true);
    expect(shouldIgnorePath('assets/logo.png')).toBe(true);
    expect(shouldIgnorePath('src/index.ts')).toBe(false);
    expect(shouldIgnorePath('services/engine/src/lib.rs')).toBe(false);
  });
});

describe('parseImports and resolveImport', () => {
  it('parses and resolves JS/TS relative, index, alias, require, and dynamic imports while ignoring comments', () => {
    const files: SourceFile[] = [
      makeFile(
        'tsconfig.json',
        JSON.stringify({
          compilerOptions: {
            baseUrl: '.',
            paths: {
              '@core/*': ['packages/core/src/*'],
            },
          },
        })
      ),
      makeFile(
        'apps/web/src/app.tsx',
        [
          '// import ghost from "./ghost";',
          '/* export { nope } from "./nope"; */',
          'import React from "react";',
          'import { helper } from "./utils";',
          'import { Core } from "@core/core";',
          'import { Button } from "@/components/Button";',
          'export { format } from "./fmt.js";',
          'const cfg = require("./config");',
          'const lazy = () => import("./lazy/panel");',
        ].join('\n')
      ),
      makeFile('apps/web/src/utils/index.ts', 'export const helper = 1;'),
      makeFile('apps/web/src/components/Button.tsx', 'export const Button = () => null;'),
      makeFile('apps/web/src/fmt.ts', 'export const format = () => "";'),
      makeFile('apps/web/src/config.js', 'module.exports = {};'),
      makeFile('apps/web/src/lazy/panel.tsx', 'export default function Panel() { return null; }'),
      makeFile('packages/core/src/core.ts', 'export class Core {}'),
    ];

    const imports = parseImports(files[1]);
    const specs = imports.map((i) => i.specifier);
    expect(specs).toContain('react');
    expect(specs).toContain('./utils');
    expect(specs).toContain('@core/core');
    expect(specs).toContain('@/components/Button');
    expect(specs).toContain('./fmt.js');
    expect(specs).toContain('./config');
    expect(specs).toContain('./lazy/panel');
    expect(specs).not.toContain('./ghost');
    expect(specs).not.toContain('./nope');

    const ctx = createResolverContext(files);
    expect(resolveImport('apps/web/src/app.tsx', './utils', ctx)).toBe(
      'apps/web/src/utils/index.ts'
    );
    expect(resolveImport('apps/web/src/app.tsx', '@core/core', ctx)).toBe(
      'packages/core/src/core.ts'
    );
    expect(resolveImport('apps/web/src/app.tsx', '@/components/Button', ctx)).toBe(
      'apps/web/src/components/Button.tsx'
    );
    expect(resolveImport('apps/web/src/app.tsx', './fmt.js', ctx)).toBe('apps/web/src/fmt.ts');
    expect(resolveImport('apps/web/src/app.tsx', './config', ctx)).toBe('apps/web/src/config.js');
    expect(resolveImport('apps/web/src/app.tsx', './lazy/panel', ctx)).toBe(
      'apps/web/src/lazy/panel.tsx'
    );
    expect(resolveImport('apps/web/src/app.tsx', 'react', ctx)).toBeNull();
  });

  it('parses and resolves Python relative and package imports', () => {
    const files: SourceFile[] = [
      makeFile(
        'services/api/routes/users.py',
        [
          '# from .ignored import x',
          'from ..db import session',
          'from . import auth',
          'import services.api.schemas',
        ].join('\n')
      ),
      makeFile('services/api/db.py', 'session = None'),
      makeFile('services/api/routes/auth.py', 'def verify(): pass'),
      makeFile('services/api/schemas.py', 'class User: pass'),
    ];

    const imports = parseImports(files[0]);
    const ctx = createResolverContext(files);
    const resolved = imports.map((i) => resolveImport(files[0].path, i.specifier, ctx));
    expect(resolved).toEqual([
      'services/api/db.py',
      'services/api/routes/auth.py',
      'services/api/schemas.py',
    ]);
  });

  it('parses and resolves Go module imports', () => {
    const files: SourceFile[] = [
      makeFile('services/gateway/go.mod', 'module github.com/acme/gateway\n\ngo 1.22\n'),
      makeFile(
        'services/gateway/cmd/main.go',
        [
          'package main',
          'import (',
          '  "fmt"',
          '  "github.com/acme/gateway/internal/router"',
          ')',
        ].join('\n')
      ),
      makeFile('services/gateway/internal/router/router.go', 'package router\n'),
    ];

    const imports = parseImports(files[1]);
    const ctx = createResolverContext(files);
    expect(imports.map((i) => i.specifier)).toEqual([
      'fmt',
      'github.com/acme/gateway/internal/router',
    ]);
    expect(
      resolveImport('services/gateway/cmd/main.go', 'github.com/acme/gateway/internal/router', ctx)
    ).toBe('services/gateway/internal/router/router.go');
    expect(resolveImport('services/gateway/cmd/main.go', 'fmt', ctx)).toBeNull();
  });

  it('parses and resolves Rust mod and use crate/super imports', () => {
    const files: SourceFile[] = [
      makeFile(
        'services/engine/src/lib.rs',
        ['mod parser;', 'pub mod graph;', 'use crate::parser::Token;'].join('\n')
      ),
      makeFile('services/engine/src/parser.rs', 'pub struct Token;'),
      makeFile(
        'services/engine/src/graph/mod.rs',
        ['use super::parser::Token;', 'use crate::graph::score;'].join('\n')
      ),
      makeFile('services/engine/src/graph/score.rs', 'pub fn run() {}'),
    ];

    const ctx = createResolverContext(files);
    const libImports = parseImports(files[0]);
    expect(libImports.map((i) => resolveImport(files[0].path, i.specifier, ctx, i.kind))).toEqual([
      'services/engine/src/parser.rs',
      'services/engine/src/graph/mod.rs',
      'services/engine/src/parser.rs',
    ]);

    const graphImports = parseImports(files[2]);
    expect(graphImports.map((i) => resolveImport(files[2].path, i.specifier, ctx, i.kind))).toEqual(
      ['services/engine/src/parser.rs', 'services/engine/src/graph/score.rs']
    );
  });

  it('parses and resolves Kotlin and Java package/symbol/nested imports', () => {
    const files: SourceFile[] = [
      makeFile(
        'app/src/main/java/com/mudal/tracker/data/Repository.kt',
        [
          'package com.mudal.tracker.data',
          '// import com.mudal.tracker.ignored.Ghost',
          'import com.mudal.tracker.domain.Transaction',
          'import com.mudal.tracker.domain.Money.Currency',
          'import com.mudal.tracker.utils.*',
          'import com.mudal.tracker.domain.formatAmount as fmt',
          'class TransactionRepository {}',
        ].join('\n')
      ),
      makeFile(
        'app/src/main/java/com/mudal/tracker/domain/Models.kt',
        [
          'package com.mudal.tracker.domain',
          'data class Transaction(val id: String)',
          'sealed class Money { object Currency : Money() }',
          'fun formatAmount(value: Long): String = value.toString()',
        ].join('\n')
      ),
      makeFile(
        'app/src/main/java/com/mudal/tracker/data/Helper.java',
        [
          'package com.mudal.tracker.data;',
          'import com.mudal.tracker.domain.Transaction;',
          'public class Helper {}',
        ].join('\n')
      ),
    ];

    const ktImports = parseImports(files[0]);
    expect(ktImports.map((i) => i.specifier)).toEqual([
      'com.mudal.tracker.domain.Transaction',
      'com.mudal.tracker.domain.Money.Currency',
      'com.mudal.tracker.utils.*',
      'com.mudal.tracker.domain.formatAmount',
    ]);

    const ctx = createResolverContext(files);
    expect(
      ktImports.map((i) => resolveImport(files[0].path, i.specifier, ctx))
    ).toEqual([
      'app/src/main/java/com/mudal/tracker/domain/Models.kt',
      'app/src/main/java/com/mudal/tracker/domain/Models.kt',
      null,
      'app/src/main/java/com/mudal/tracker/domain/Models.kt',
    ]);

    const javaImports = parseImports(files[2]);
    expect(resolveImport(files[2].path, javaImports[0].specifier, ctx)).toBe(
      'app/src/main/java/com/mudal/tracker/domain/Models.kt'
    );
  });

  it('parses and resolves Rust cross-crate workspace and multiline use imports', () => {
    const files: SourceFile[] = [
      makeFile('crates/kool-cpu-core/Cargo.toml', '[package]\nname = "kool-cpu-core"\n'),
      makeFile('crates/kool-cpu-core/src/lib.rs', 'pub struct Telemetry;'),
      makeFile('crates/kool-cpu-backend/Cargo.toml', '[package]\nname = "kool-cpu-backend"\n'),
      makeFile(
        'crates/kool-cpu-backend/src/lib.rs',
        ['pub mod linux;', 'use kool_cpu_core::Telemetry;'].join('\n')
      ),
      makeFile('crates/kool-cpu-backend/src/linux.rs', 'pub fn read() {}'),
      makeFile(
        'crates/kool-cpu-gui/src/main.rs',
        [
          'mod settings;',
          'use kool_cpu_backend::native_backend;',
          'use kool_cpu_core::{',
          '    AutoAction,',
          '    Telemetry,',
          '};',
          'use std::thread;',
        ].join('\n')
      ),
      makeFile('crates/kool-cpu-gui/src/settings.rs', 'pub struct Settings;'),
    ];

    const ctx = createResolverContext(files);
    const guiImports = parseImports(files[5]);
    const resolved = guiImports.map((i) => resolveImport(files[5].path, i.specifier, ctx, i.kind));
    expect(resolved).toEqual([
      'crates/kool-cpu-gui/src/settings.rs',
      'crates/kool-cpu-backend/src/lib.rs',
      'crates/kool-cpu-core/src/lib.rs',
      'crates/kool-cpu-core/src/lib.rs',
      null,
    ]);
  });
});
