import { describe, expect, it } from 'vitest';
import { buildGraph } from '../graph';
import { detectTechStack } from '../techStack';
import type { SourceFile } from '../types';

const makeFile = (path: string, content: string): SourceFile => ({
  path,
  content,
  size: content.length,
});

describe('detectTechStack', () => {
  it('detects Rust + Tauri + Serde + Cargo stack', () => {
    const files: SourceFile[] = [
      makeFile(
        'crates/app/Cargo.toml',
        '[package]\nname = "kool-cpu-gui"\n[dependencies]\ntauri = "2"\nserde = "1"\n'
      ),
      makeFile('crates/app/tauri.conf.json', '{}'),
      makeFile('crates/app/src/main.rs', 'fn main() {}'),
    ];
    const info = detectTechStack(files, buildGraph(files));
    const names = info.stack.map((s) => s.name);
    expect(names).toContain('Tauri');
    expect(names).toContain('Serde');
    expect(names).toContain('Cargo');
    expect(info.languages[0]).toMatchObject({ language: 'rs', count: 1, percent: 100 });
  });

  it('detects Kotlin Android + Jetpack Compose + Room stack', () => {
    const files: SourceFile[] = [
      makeFile(
        'app/build.gradle.kts',
        'plugins { id("com.android.application") }\ndependencies { implementation(libs.androidx.compose.ui); implementation(libs.androidx.room.ktx) }'
      ),
      makeFile('app/src/main/java/com/mudal/tracker/Main.kt', 'class Main'),
      makeFile('ios/App.swift', 'import SwiftUI\nstruct AppView {}'),
    ];
    const info = detectTechStack(files, buildGraph(files));
    const names = info.stack.map((s) => s.name);
    expect(names).toContain('Android');
    expect(names).toContain('Jetpack Compose');
    expect(names).toContain('Room');
    expect(names).toContain('Gradle');
    expect(names).toContain('SwiftUI');
    expect(info.languages).toHaveLength(2);
    expect(info.languages[0].percent).toBeCloseTo(50, 1);
  });

  it('detects React + Vite + Tailwind + Vitest from package.json', () => {
    const files: SourceFile[] = [
      makeFile(
        'package.json',
        JSON.stringify({
          dependencies: { react: '^18.3.0', 'd3-force': '^3.0.0' },
          devDependencies: { vite: '^6.0.0', tailwindcss: '^3.4.0', vitest: '^2.1.0' },
        })
      ),
      makeFile('src/App.tsx', 'export function App() { return null; }'),
    ];
    const info = detectTechStack(files, buildGraph(files));
    const names = info.stack.map((s) => s.name);
    expect(names).toEqual(expect.arrayContaining(['React', 'Tailwind CSS', 'D3', 'Vite', 'Vitest']));
  });
});
