import type { GraphData, Language, SourceFile } from './types';

export type TechCategory = 'framework' | 'ui' | 'data' | 'build' | 'test' | 'infra';

export interface TechItem {
  name: string;
  category: TechCategory;
}

export interface LanguageShare {
  language: Language;
  count: number;
  percent: number;
}

export interface TechStackInfo {
  languages: LanguageShare[];
  stack: TechItem[];
}

const CATEGORY_ORDER: Record<TechCategory, number> = {
  framework: 0,
  ui: 1,
  data: 2,
  build: 3,
  test: 4,
  infra: 5,
};

const NPM_RULES: Array<[string, TechItem]> = [
  ['next', { name: 'Next.js', category: 'framework' }],
  ['nuxt', { name: 'Nuxt', category: 'framework' }],
  ['react', { name: 'React', category: 'framework' }],
  ['vue', { name: 'Vue', category: 'framework' }],
  ['svelte', { name: 'Svelte', category: 'framework' }],
  ['astro', { name: 'Astro', category: 'framework' }],
  ['@angular/core', { name: 'Angular', category: 'framework' }],
  ['express', { name: 'Express', category: 'framework' }],
  ['fastify', { name: 'Fastify', category: 'framework' }],
  ['@nestjs/core', { name: 'NestJS', category: 'framework' }],
  ['hono', { name: 'Hono', category: 'framework' }],
  ['electron', { name: 'Electron', category: 'framework' }],
  ['@tauri-apps/api', { name: 'Tauri', category: 'framework' }],
  ['@tauri-apps/cli', { name: 'Tauri', category: 'framework' }],
  ['tailwindcss', { name: 'Tailwind CSS', category: 'ui' }],
  ['d3', { name: 'D3', category: 'ui' }],
  ['d3-force', { name: 'D3', category: 'ui' }],
  ['three', { name: 'Three.js', category: 'ui' }],
  ['prisma', { name: 'Prisma', category: 'data' }],
  ['@prisma/client', { name: 'Prisma', category: 'data' }],
  ['drizzle-orm', { name: 'Drizzle', category: 'data' }],
  ['@supabase/supabase-js', { name: 'Supabase', category: 'data' }],
  ['graphql', { name: 'GraphQL', category: 'data' }],
  ['vite', { name: 'Vite', category: 'build' }],
  ['vitest', { name: 'Vitest', category: 'test' }],
  ['jest', { name: 'Jest', category: 'test' }],
  ['@playwright/test', { name: 'Playwright', category: 'test' }],
  ['playwright', { name: 'Playwright', category: 'test' }],
];

const PATTERN_RULES: Array<{ file: RegExp; pattern: RegExp; item: TechItem }> = [
  // Rust / Cargo / Tauri
  { file: /cargo\.toml$/i, pattern: /./, item: { name: 'Cargo', category: 'build' } },
  { file: /cargo\.toml$/i, pattern: /\btauri\b/i, item: { name: 'Tauri', category: 'framework' } },
  { file: /tauri\.conf\.json$/i, pattern: /./, item: { name: 'Tauri', category: 'framework' } },
  { file: /cargo\.toml$/i, pattern: /\btokio\b/i, item: { name: 'Tokio', category: 'framework' } },
  { file: /cargo\.toml$/i, pattern: /\baxum\b/i, item: { name: 'Axum', category: 'framework' } },
  { file: /cargo\.toml$/i, pattern: /\bactix-web\b/i, item: { name: 'Actix', category: 'framework' } },
  { file: /cargo\.toml$/i, pattern: /\bserde\b/i, item: { name: 'Serde', category: 'data' } },
  { file: /cargo\.toml$/i, pattern: /\bsqlx\b/i, item: { name: 'SQLx', category: 'data' } },
  { file: /cargo\.toml$/i, pattern: /\bclap\b/i, item: { name: 'Clap', category: 'build' } },

  // Kotlin / Java / Android / Gradle
  { file: /(?:build\.gradle(?:\.kts)?|libs\.versions\.toml)$/i, pattern: /./, item: { name: 'Gradle', category: 'build' } },
  { file: /(?:build\.gradle(?:\.kts)?|libs\.versions\.toml)$/i, pattern: /com\.android\.|androidx\./i, item: { name: 'Android', category: 'framework' } },
  { file: /(?:build\.gradle(?:\.kts)?|libs\.versions\.toml)$/i, pattern: /compose/i, item: { name: 'Jetpack Compose', category: 'ui' } },
  { file: /(?:build\.gradle(?:\.kts)?|libs\.versions\.toml)$/i, pattern: /androidx\.room|room-runtime|room-ktx/i, item: { name: 'Room', category: 'data' } },
  { file: /(?:build\.gradle(?:\.kts)?|libs\.versions\.toml)$/i, pattern: /hilt/i, item: { name: 'Hilt', category: 'framework' } },
  { file: /(?:build\.gradle(?:\.kts)?|libs\.versions\.toml)$/i, pattern: /ktor/i, item: { name: 'Ktor', category: 'framework' } },
  { file: /(?:build\.gradle(?:\.kts)?|libs\.versions\.toml)$/i, pattern: /kotlinx-coroutines|coroutines/i, item: { name: 'Coroutines', category: 'framework' } },
  { file: /(?:build\.gradle(?:\.kts)?|libs\.versions\.toml)$/i, pattern: /sqlcipher/i, item: { name: 'SQLCipher', category: 'data' } },
  { file: /(?:build\.gradle(?:\.kts)?|libs\.versions\.toml)$/i, pattern: /spring-boot/i, item: { name: 'Spring Boot', category: 'framework' } },

  // Python
  { file: /(?:pyproject\.toml|requirements\.txt)$/i, pattern: /\bfastapi\b/i, item: { name: 'FastAPI', category: 'framework' } },
  { file: /(?:pyproject\.toml|requirements\.txt)$/i, pattern: /\bdjango\b/i, item: { name: 'Django', category: 'framework' } },
  { file: /(?:pyproject\.toml|requirements\.txt)$/i, pattern: /\bflask\b/i, item: { name: 'Flask', category: 'framework' } },
  { file: /(?:pyproject\.toml|requirements\.txt)$/i, pattern: /\bpydantic\b/i, item: { name: 'Pydantic', category: 'data' } },
  { file: /(?:pyproject\.toml|requirements\.txt)$/i, pattern: /\bsqlalchemy\b/i, item: { name: 'SQLAlchemy', category: 'data' } },
  { file: /(?:pyproject\.toml|requirements\.txt)$/i, pattern: /\b(?:torch|pytorch)\b/i, item: { name: 'PyTorch', category: 'data' } },
  { file: /(?:pyproject\.toml|requirements\.txt)$/i, pattern: /\bpandas\b/i, item: { name: 'Pandas', category: 'data' } },
  { file: /(?:pyproject\.toml|requirements\.txt)$/i, pattern: /\bpytest\b/i, item: { name: 'Pytest', category: 'test' } },

  // Go
  { file: /go\.mod$/i, pattern: /./, item: { name: 'Go Modules', category: 'build' } },
  { file: /go\.mod$/i, pattern: /github\.com\/gin-gonic\/gin/i, item: { name: 'Gin', category: 'framework' } },
  { file: /go\.mod$/i, pattern: /github\.com\/labstack\/echo/i, item: { name: 'Echo', category: 'framework' } },
  { file: /go\.mod$/i, pattern: /github\.com\/gofiber\/fiber/i, item: { name: 'Fiber', category: 'framework' } },
  { file: /go\.mod$/i, pattern: /google\.golang\.org\/grpc/i, item: { name: 'gRPC', category: 'data' } },

  // Swift
  { file: /package\.swift$/i, pattern: /./, item: { name: 'SwiftPM', category: 'build' } },
  { file: /\.swift$/i, pattern: /^\s*import\s+SwiftUI\b/m, item: { name: 'SwiftUI', category: 'ui' } },
  { file: /\.swift$/i, pattern: /^\s*import\s+UIKit\b/m, item: { name: 'UIKit', category: 'ui' } },

  // Infra
  { file: /(?:^|\/)dockerfile$/i, pattern: /./, item: { name: 'Docker', category: 'infra' } },
];

export function detectTechStack(files: SourceFile[], graph: GraphData): TechStackInfo {
  const total = Math.max(1, graph.stats.totalFiles);
  const languages: LanguageShare[] = Object.entries(graph.stats.languages)
    .filter(([, count]) => count > 0)
    .map(([lang, count]) => ({
      language: lang as Language,
      count,
      percent: (count / total) * 100,
    }))
    .sort((a, b) => b.count - a.count);

  const detected = new Map<string, TechItem>();
  const add = (item: TechItem) => {
    if (!detected.has(item.name)) detected.set(item.name, item);
  };

  for (const file of files) {
    const base = file.path.slice(file.path.lastIndexOf('/') + 1).toLowerCase();

    if (base === 'package.json') {
      try {
        const pkg = JSON.parse(file.content) as {
          dependencies?: Record<string, string>;
          devDependencies?: Record<string, string>;
        };
        const deps = { ...pkg.dependencies, ...pkg.devDependencies };
        for (const [depName, item] of NPM_RULES) {
          if (depName in deps) add(item);
        }
      } catch {
        // Ignore malformed package.json
      }
      continue;
    }

    for (const rule of PATTERN_RULES) {
      if (rule.file.test(file.path) && rule.pattern.test(file.content)) {
        add(rule.item);
      }
    }
  }

  const stack = Array.from(detected.values())
    .sort((a, b) => CATEGORY_ORDER[a.category] - CATEGORY_ORDER[b.category] || a.name.localeCompare(b.name))
    .slice(0, 14);

  return { languages, stack };
}
