# umi-plugin-openapi-client-axios 实现计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 把 utest-pro-agent 的 OpenAPI 链路（下载 → transform → typegen → 客户端工厂）封装成 umi4 插件，一条配置完成集成。

**Architecture:** 插件入口 `src/index.ts`（umi describe/onStart/registerCommand），管道逻辑 `src/pipeline.ts`（下载/缓存/写盘）+ `src/transform.ts`（operationId 重写等纯函数）+ `src/typegen.ts`（generateTypesForDocument 拼装）。浏览器侧运行时工厂独立入口 `src/client.ts`，经 `umi-plugin-openapi-client-axios/client` 导出。测试用 vitest，构建用 father（仅 CJS）。

**Tech Stack:** TypeScript / father 4 / vitest / openapi-client-axios-typegen 7.8.0 / openapi-client-axios ^7

**Spec:** `docs/specs/2026-12-29-openapi-client-plugin-design.md`（已提交，以它为准）

**关键背景（执行者必读）**

- `generateTypesForDocument(document, { transformOperationName: (name) => name })` 返回**数组** `[imports, schemaTypes, operationTypings, banner(''), rootLevelAliases]`（已实测确认）。拼装 = `[imports, schemaTypes, operationTypings, rootLevelAliases].filter(Boolean).join('\n\n')`，与 openapicmd `typegen`（client 模式 + type-aliases 默认开）输出同构。
- 插件运行在应用项目里，`api.cwd` 是应用根；写产物路径一律 `resolve(api.cwd, ...)`。
- 包管理用 `corepack pnpm@10.18.3`（仓库已有 pnpm-lock.yaml；pnpm 12 处理不了 workspace patch 的坑见 utest-pro-agent 记忆，本仓库无 patch 但统一用 10.18.3 保险）。
- transform 逻辑移植自 `utest-pro-agent/scripts/transform-operation.js`，参考实现在 `/Users/chaomingd/workspace/单元测试项目/utest-pro-agent/scripts/transform-operation.js`。

---

### Task 1: 工程基建（构建 + 测试跑通）

**Files:**
- Create: `.fatherrc.ts`
- Create: `.gitignore`
- Modify: `package.json`
- Install: `vitest`（devDep）、`axios`（devDep，client.ts 类型用）

- [ ] **Step 1: 写 `.fatherrc.ts`**

```ts
export default {
  platform: 'node',
  cjs: { output: 'cjs' },
};
```

- [ ] **Step 2: 更新 `package.json`**

scripts 与导出、依赖改为（保留现有 author/license/files 字段）：

```json
{
  "name": "umi-plugin-openapi-client-axios",
  "version": "0.0.1",
  "main": "dist/cjs/index.js",
  "types": "dist/cjs/index.d.ts",
  "exports": {
    ".": {
      "types": "./dist/cjs/index.d.ts",
      "require": "./dist/cjs/index.js",
      "default": "./dist/cjs/index.js"
    },
    "./client": {
      "types": "./dist/cjs/client.d.ts",
      "require": "./dist/cjs/client.js",
      "default": "./dist/cjs/client.js"
    }
  },
  "scripts": {
    "dev": "father dev",
    "build": "father build",
    "test": "vitest run"
  },
  "dependencies": {
    "openapi-client-axios": "^7.9.1",
    "openapi-client-axios-typegen": "^7.8.0"
  },
  "devDependencies": {
    "@types/node": "^18.15.11",
    "axios": "^1.7.0",
    "father": "^4.1.8",
    "typescript": "^5.0.3",
    "umi": "^4.7.50",
    "vitest": "^3.0.0"
  }
}
```

注意：`umi-plugin-openapi-client-axios/client` 运行时在浏览器 bundle 中被引用，openapi-client-axios 作为插件 dependencies 打进去（应用 bundler 可解析），不搞 peerDependencies 姿势。先删除 package.json 里 `"authors"` 字段（格式错误的嵌套对象，npm 不认）。

- [ ] **Step 3: 安装依赖并加插件仓库 `.gitignore`**

```bash
corepack pnpm@10.18.3 install
```

`.gitignore`:

```
node_modules
dist
```

- [ ] **Step 4: 构建冒烟**

`src/index.ts` 暂时保持 umi 脚手架空插件，新增临时 `src/client.ts` 占位：

```ts
export function createOpenAPIClient() {
  return null;
}
```

运行：`corepack pnpm@10.18.3 build`
预期：`dist/cjs/index.js`、`dist/cjs/index.d.ts`、`dist/cjs/client.js`、`dist/cjs/client.d.ts` 均生成。
若 d.ts 缺失：在 `.fatherrc.ts` 的 cjs 配置里补 `"dts": true`？——不对，father 4 无此键；改用 `esm: { output: 'es' }` + `cjs: { output: 'cjs' }` 双产物再试；仍不行则报出来讨论，不要瞎猜配置键。

- [ ] **Step 5: 测试冒烟**

临时 `src/__tests__/smoke.test.ts`：

```ts
import { expect, it } from 'vitest';

it('vitest works', () => {
  expect(1 + 1).toBe(2);
});
```

运行：`corepack pnpm@10.18.3 test`
预期：1 passed。确认后删除该冒烟测试文件。

- [ ] **Step 6: Commit**

```bash
git add -A && git commit -m "chore: build & test scaffolding (father cjs + vitest)"
```

---

### Task 2: transform.ts（移植 transform-operation.js）

**Files:**
- Create: `src/transform.ts`
- Test: `src/__tests__/transform.test.ts`

- [ ] **Step 1: 写失败测试 `src/__tests__/transform.test.ts`**

```ts
import { describe, expect, it } from 'vitest';
import { pathToOperationId, transformDocument } from '../transform';

function makeDoc() {
  return {
    openapi: '3.0.0',
    info: { title: 't', version: '1' },
    paths: {
      '/pets/{petId}.json': {
        parameters: [{ $ref: '#/components/parameters/PageParam' }],
        get: {
          responses: { 200: { description: 'ok' } },
        },
        post: {
          parameters: [{ name: 'PageParam', in: 'query', schema: { type: 'integer' } }],
          responses: {
            200: {
              description: 'ok',
              content: {
                'application/json': {
                  schema: { type: 'object' },
                  examples: { demo: { value: { a: 1 } } },
                },
              },
            },
          },
        },
      },
    },
    components: {
      parameters: {
        PageParam: { name: 'page', in: 'query', schema: { type: 'integer' } },
      },
    },
  };
}

describe('pathToOperationId', () => {
  it('斜杠/连字符转下划线、去花括号、去 .json 后缀、去首下划线', () => {
    expect(pathToOperationId('/pets/{petId}.json')).toBe('pets_petId');
    expect(pathToOperationId('/a-b/{c}/')).toBe('a_b_c_');
  });
});

describe('transformDocument', () => {
  it('重写 operationId 为 path_method', () => {
    const doc = makeDoc();
    transformDocument(doc);
    expect(doc.paths['/pets/{petId}.json'].get.operationId).toBe('pets_petId_get');
    expect(doc.paths['/pets/{petId}.json'].post.operationId).toBe('pets_petId_post');
  });

  it('path 级参数下沉并解析 $ref', () => {
    const doc = makeDoc();
    transformDocument(doc);
    const params = doc.paths['/pets/{petId}.json'].get.parameters;
    expect(params).toHaveLength(1);
    expect(params[0].name).toBe('page');
    expect(params[0].in).toBe('query');
  });

  it('operation 与 path 级重复参数按 in:name 去重，path 级在前', () => {
    const doc = makeDoc();
    transformDocument(doc);
    const params = doc.paths['/pets/{petId}.json'].post.parameters;
    expect(params).toHaveLength(1);
    expect(params[0].name).toBe('page');
  });

  it('递归删除 examples', () => {
    const doc = makeDoc();
    transformDocument(doc);
    expect(JSON.stringify(doc)).not.toContain('examples');
  });

  it('无 paths 时原样返回不抛错', () => {
    const doc = { openapi: '3.0.0', info: { title: 't', version: '1' } };
    expect(transformDocument(doc)).toBe(doc);
  });
});
```

- [ ] **Step 2: 运行确认失败**

运行：`corepack pnpm@10.18.3 test`
预期：FAIL（`Cannot find module '../transform'`）。

- [ ] **Step 3: 实现 `src/transform.ts`**

```ts
const HTTP_METHODS = ['get', 'put', 'post', 'delete', 'options', 'head', 'patch', 'trace'] as const;

// 移植自 utest-pro-agent/scripts/transform-operation.js，行为保持逐字节一致
export function pathToOperationId(path: string) {
  let id = path.replace('.json', '').replace(/[/-]/g, '_').replace(/[{}]/g, '');
  if (id.startsWith('_')) {
    id = id.substring(1);
  }
  return id;
}

function cleanExamples(obj: unknown) {
  if (typeof obj !== 'object' || obj === null) return;
  for (const key in obj as Record<string, unknown>) {
    if (key === 'examples') {
      delete (obj as Record<string, unknown>)[key];
    } else {
      cleanExamples((obj as Record<string, unknown>)[key]);
    }
  }
}

export function transformDocument(doc: any) {
  cleanExamples(doc);
  const paths = doc.paths;
  if (!paths) return doc;
  for (const path in paths) {
    if (!Object.prototype.hasOwnProperty.call(paths, path)) continue;
    const methods = paths[path];
    const pathParameters = methods.parameters || [];
    for (const method of HTTP_METHODS) {
      if (!Object.prototype.hasOwnProperty.call(methods, method)) continue;
      const operation = methods[method];
      operation.operationId = `${pathToOperationId(path)}_${method}`;
      // typegen 只读 operation 级 parameters，path 级需下沉
      if (pathParameters.length) {
        const resolveParameter = (parameter: any) =>
          parameter.$ref?.startsWith('#/components/parameters/')
            ? doc.components?.parameters?.[parameter.$ref.split('/').pop()] || parameter
            : parameter;
        const parameters = (operation.parameters || []).map(resolveParameter);
        const parameterKey = (parameter: any) => `${parameter.in}:${parameter.name}`;
        const keys = new Set(parameters.map(parameterKey));
        operation.parameters = [
          ...pathParameters
            .map(resolveParameter)
            .filter((parameter: any) => !keys.has(parameterKey(parameter))),
          ...parameters,
        ];
      }
    }
  }
  return doc;
}
```

注意 `pathToOperationId('/pets/{petId}.json')` 的实际值：`/pets/{petId}.json` → 去 `.json` → `/pets/{petId}` → `[/-]→_` → `_pets_{petId}` → 去花括号 → `_pets_$petId`？不对——`[{}]` 不在替换集里，`.replace(/[{}]/g, '')` 删花括号得 `_pets_petId`，首 `_` 去掉 → `pets_petId`。与断言一致。但注意 makeDoc 里期望 post 的 operationId 是 `pets_petId_post`——正确。若测试断言与实现有出入，以移植源脚本语义为准修断言。

- [ ] **Step 4: 运行测试通过**

运行：`corepack pnpm@10.18.3 test`
预期：transform 全部 PASS。

- [ ] **Step 5: Commit**

```bash
git add src/transform.ts src/__tests__/transform.test.ts
git commit -m "feat: port transform-operation logic as pure function"
```

---

### Task 3: gitignore.ts（产物自动登记）

**Files:**
- Create: `src/gitignore.ts`
- Test: `src/__tests__/gitignore.test.ts`

- [ ] **Step 1: 写失败测试 `src/__tests__/gitignore.test.ts`**

```ts
import fs from 'fs';
import os from 'os';
import { join } from 'path';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { ensureGitignored } from '../gitignore';

let root: string;
beforeEach(() => {
  root = fs.mkdtempSync(join(os.tmpdir(), 'ogi-'));
});
afterEach(() => {
  fs.rmSync(root, { recursive: true, force: true });
});

it('追加缺失条目', () => {
  fs.writeFileSync(join(root, '.gitignore'), 'node_modules\n');
  const missing = ensureGitignored(root, [
    join(root, 'src/api/openapi.json'),
    join(root, 'src/api/openapi.ts'),
  ]);
  expect(missing).toHaveLength(2);
  const content = fs.readFileSync(join(root, '.gitignore'), 'utf8');
  expect(content).toContain('src/api/openapi.json');
  expect(content).toContain('src/api/openapi.ts');
  expect(content).toContain('umi-plugin-openapi-client-axios');
});

it('已登记（含父目录登记）则跳过', () => {
  fs.writeFileSync(join(root, '.gitignore'), 'src/api\n');
  const missing = ensureGitignored(root, [join(root, 'src/api/openapi.json')]);
  expect(missing).toHaveLength(0);
  expect(fs.readFileSync(join(root, '.gitignore'), 'utf8')).toBe('src/api\n');
});

it('无 .gitignore 不创建文件', () => {
  const missing = ensureGitignored(root, [join(root, 'src/api/openapi.json')]);
  expect(missing).toHaveLength(0);
  expect(fs.existsSync(join(root, '.gitignore'))).toBe(false);
});
```

- [ ] **Step 2: 运行确认失败**

运行：`corepack pnpm@10.18.3 test`
预期：gitignore 测试 FAIL（模块不存在），transform 测试仍 PASS。

- [ ] **Step 3: 实现 `src/gitignore.ts`**

```ts
import fs from 'fs';
import { join, relative, sep } from 'path';

const SOURCE_COMMENT = '# generated by umi-plugin-openapi-client-axios';

function toGitignorePath(projectRoot: string, target: string) {
  return relative(projectRoot, target).split(sep).join('/');
}

function isListed(content: string, projectRoot: string, target: string) {
  const relPath = toGitignorePath(projectRoot, target);
  return content.split('\n').some((rawLine) => {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) return false;
    const dir = line.endsWith('/') ? line : `${line}/`;
    return line === relPath || `${relPath}/`.startsWith(dir);
  });
}

/**
 * 确保目标路径登记在项目 .gitignore；文件不存在时不创建。
 * @returns 本次实际追加的条目（相对路径）
 */
export function ensureGitignored(projectRoot: string, targets: string[]) {
  const gitignorePath = join(projectRoot, '.gitignore');
  if (!fs.existsSync(gitignorePath)) return [];
  let content = fs.readFileSync(gitignorePath, 'utf8');
  const missing = targets.filter((target) => !isListed(content, projectRoot, target));
  if (!missing.length) return [];
  content = `${content.replace(/\n*$/, '\n')}${SOURCE_COMMENT}\n${missing
    .map((target) => toGitignorePath(projectRoot, target))
    .join('\n')}\n`;
  fs.writeFileSync(gitignorePath, content);
  return missing.map((target) => toGitignorePath(projectRoot, target));
}
```

- [ ] **Step 4: 运行测试通过**

运行：`corepack pnpm@10.18.3 test`
预期：全部 PASS。

- [ ] **Step 5: Commit**

```bash
git add src/gitignore.ts src/__tests__/gitignore.test.ts
git commit -m "feat: auto-register generated artifacts in project .gitignore"
```

---

### Task 4: typegen.ts + pipeline.ts（生成管道）

**Files:**
- Create: `src/typegen.ts`
- Create: `src/pipeline.ts`
- Test: `src/__tests__/pipeline.test.ts`

- [ ] **Step 1: 写失败测试 `src/__tests__/pipeline.test.ts`**

```ts
import fs from 'fs';
import os from 'os';
import { join } from 'path';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { runPipeline } from '../pipeline';

let root: string;
beforeEach(() => {
  root = fs.mkdtempSync(join(os.tmpdir(), 'pipe-'));
});
afterEach(() => {
  fs.rmSync(root, { recursive: true, force: true });
  vi.unstubAllGlobals();
});

function makeDoc() {
  return {
    openapi: '3.0.0',
    info: { title: 'x', version: '1' },
    paths: {
      '/pets': {
        get: { operationId: 'pets_get', responses: { 200: { description: 'ok' } } },
      },
    },
    components: { schemas: { Pet: { type: 'object', properties: { id: { type: 'string' } } } } },
  };
}

it('本地源：生成 docs + types，types 含拼装结构', async () => {
  const source = join(root, 'docs.json');
  fs.writeFileSync(source, JSON.stringify(makeDoc()));
  const docsPath = join(root, 'src/api/openapi.json');
  const typesPath = join(root, 'src/api/openapi.ts');
  const result = await runPipeline({ docsUrl: source, docsPath, typesPath });
  expect(result.docsWritten).toBe(true);
  expect(result.typesWritten).toBe(true);
  expect(result.typesSkipped).toBe(false);
  const types = fs.readFileSync(typesPath, 'utf8');
  expect(types).toContain("} from 'openapi-client-axios'");
  expect(types).toContain('export interface OperationMethods');
  expect(types).toContain('export type Client = OpenAPIClient<OperationMethods, PathsDictionary>');
  expect(types).toContain('export type Pet = Components.Schemas.Pet;');
});

it('未变化时跳过 typegen', async () => {
  const source = join(root, 'docs.json');
  fs.writeFileSync(source, JSON.stringify(makeDoc()));
  const options = {
    docsUrl: source,
    docsPath: join(root, 'src/api/openapi.json'),
    typesPath: join(root, 'src/api/openapi.ts'),
  };
  await runPipeline(options);
  const second = await runPipeline(options);
  expect(second.docsWritten).toBe(false);
  expect(second.typesSkipped).toBe(true);
  expect(second.typesWritten).toBe(false);
});

it('force 强制重跑 typegen', async () => {
  const source = join(root, 'docs.json');
  fs.writeFileSync(source, JSON.stringify(makeDoc()));
  const options = {
    docsUrl: source,
    docsPath: join(root, 'src/api/openapi.json'),
    typesPath: join(root, 'src/api/openapi.ts'),
  };
  await runPipeline(options);
  fs.rmSync(options.typesPath);
  const result = await runPipeline({ ...options, force: true });
  expect(result.typesSkipped).toBe(false);
  expect(result.typesWritten).toBe(true);
});

it('typesPath 缺失但 docs 未变时仍重建 types', async () => {
  const source = join(root, 'docs.json');
  fs.writeFileSync(source, JSON.stringify(makeDoc()));
  const options = {
    docsUrl: source,
    docsPath: join(root, 'src/api/openapi.json'),
    typesPath: join(root, 'src/api/openapi.ts'),
  };
  await runPipeline(options);
  fs.rmSync(options.typesPath);
  const result = await runPipeline(options);
  expect(result.typesSkipped).toBe(false);
  expect(result.typesWritten).toBe(true);
});

it('非法 json 抛错且不覆盖本地文件', async () => {
  const source = join(root, 'docs.json');
  fs.writeFileSync(source, 'not-json{{{');
  const docsPath = join(root, 'src/api/openapi.json');
  fs.writeFileSync(docsPath, '{"old": true}');
  await expect(
    runPipeline({ docsUrl: source, docsPath, typesPath: join(root, 't.ts') }),
  ).rejects.toThrow();
  expect(fs.readFileSync(docsPath, 'utf8')).toBe('{"old": true}');
});

it('远端 docsUrl 走 fetch', async () => {
  const fetchMock = vi.fn(async () => ({
    ok: true,
    status: 200,
    statusText: 'OK',
    text: async () => JSON.stringify(makeDoc()),
  }));
  vi.stubGlobal('fetch', fetchMock);
  const result = await runPipeline({
    docsUrl: 'http://example.com/api-docs.json',
    docsPath: join(root, 'src/api/openapi.json'),
    typesPath: join(root, 'src/api/openapi.ts'),
  });
  expect(fetchMock).toHaveBeenCalledTimes(1);
  expect(result.docsWritten).toBe(true);
});

it('远端下载失败抛错', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => ({ ok: false, status: 404, statusText: 'Not Found' })),
  );
  await expect(
    runPipeline({
      docsUrl: 'http://example.com/api-docs.json',
      docsPath: join(root, 'src/api/openapi.json'),
      typesPath: join(root, 't.ts'),
    }),
  ).rejects.toThrow(/404/);
});
```

- [ ] **Step 2: 运行确认失败**

运行：`corepack pnpm@10.18.3 test`
预期：pipeline 测试 FAIL（模块不存在）。

- [ ] **Step 3: 实现 `src/typegen.ts`**

```ts
import { generateTypesForDocument } from 'openapi-client-axios-typegen';

/**
 * 拼装顺序与 openapicmd `typegen`（client 模式 + type-aliases）一致：
 * clientImports + schemaTypes + clientOperationTypes(含 Client) + rootLevelAliases
 */
export async function generateOpenapiTypes(document: object): Promise<string> {
  const [clientImports, schemaTypes, operationTypings, , rootLevelAliases] =
    await generateTypesForDocument(document as any, {
      transformOperationName: (name: string) => name,
    });
  return [clientImports, schemaTypes, operationTypings, rootLevelAliases]
    .filter(Boolean)
    .join('\n\n');
}
```

- [ ] **Step 4: 实现 `src/pipeline.ts`**

```ts
import fs from 'fs';
import { dirname } from 'path';
import { transformDocument } from './transform';
import { generateOpenapiTypes } from './typegen';

export interface PipelineOptions {
  /** http(s):// 远端地址，或本地文件路径 */
  docsUrl: string;
  /** 转换后 json 输出路径（绝对） */
  docsPath: string;
  /** 类型文件输出路径（绝对） */
  typesPath: string;
  /** 默认 true */
  transform?: boolean;
  /** 无视缓存强制重跑 */
  force?: boolean;
}

export interface PipelineResult {
  docsWritten: boolean;
  typesWritten: boolean;
  typesSkipped: boolean;
}

async function download(url: string) {
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`下载失败：${res.status} ${res.statusText} (${url})`);
  }
  return res.text();
}

export async function runPipeline(options: PipelineOptions): Promise<PipelineResult> {
  const { docsUrl, docsPath, typesPath, transform = true, force = false } = options;

  const sourceText = /^https?:\/\//.test(docsUrl)
    ? await download(docsUrl)
    : fs.readFileSync(docsUrl, 'utf8');
  // 先校验合法性再写盘，避免把坏内容覆盖到本地
  const doc = JSON.parse(sourceText);

  const processed = transform
    ? JSON.stringify(transformDocument(JSON.parse(sourceText)), null, 2)
    : sourceText;

  const existingDocs = fs.existsSync(docsPath) ? fs.readFileSync(docsPath, 'utf8') : null;
  const docsWritten = existingDocs !== processed;
  if (docsWritten) {
    fs.mkdirSync(dirname(docsPath), { recursive: true });
    fs.writeFileSync(docsPath, processed);
  }

  if (!force && !docsWritten && fs.existsSync(typesPath)) {
    return { docsWritten, typesWritten: false, typesSkipped: true };
  }

  const types = await generateOpenapiTypes(JSON.parse(processed));
  const existingTypes = fs.existsSync(typesPath) ? fs.readFileSync(typesPath, 'utf8') : null;
  const typesWritten = existingTypes !== types;
  if (typesWritten) {
    fs.mkdirSync(dirname(typesPath), { recursive: true });
    fs.writeFileSync(typesPath, types);
  }
  return { docsWritten, typesWritten, typesSkipped: false };
}
```

- [ ] **Step 5: 运行测试通过**

运行：`corepack pnpm@10.18.3 test`
预期：全部 PASS。若 typegen 输出拼装断言失败，打印实际 `types` 内容核对结构与本任务开头描述的数组语义是否一致，再修拼装。

- [ ] **Step 6: Commit**

```bash
git add src/typegen.ts src/pipeline.ts src/__tests__/pipeline.test.ts
git commit -m "feat: download/transform/typegen pipeline with content-based cache"
```

---

### Task 5: 插件入口 + 运行时工厂

**Files:**
- Create: `src/client.ts`（替换 Task 1 占位）
- Create: `src/index.ts`（替换脚手架空壳）
- Create: `README.md`（若脚手架已有则重写）

- [ ] **Step 1: 实现 `src/client.ts`**

```ts
import OpenAPIClientAxios, { type OpenAPIClient } from 'openapi-client-axios';
import type {
  AxiosRequestConfig,
  AxiosResponse,
  InternalAxiosRequestConfig,
} from 'axios';

type AnyObject = Record<string, any>;

export interface CreateClientOptions {
  server?: { url: string; description?: string; variables?: AnyObject };
  baseURLVariables?: AnyObject;
  axiosConfigDefaults?: AxiosRequestConfig;
  /** false 时 client 调用直接返回 data（对应 utest-pro-agent 的 withResponse=false） */
  withResponse?: boolean;
  requestInterceptors?: Array<
    (config: InternalAxiosRequestConfig) => InternalAxiosRequestConfig | Promise<InternalAxiosRequestConfig>
  >;
  responseInterceptors?: Array<{
    onFulfilled?: (response: AxiosResponse) => AxiosResponse;
    onRejected?: (error: any) => any;
  }>;
}

export function createOpenAPIClient(
  definition: AnyObject,
  options: CreateClientOptions = {},
): OpenAPIClient<AnyObject, AnyObject> {
  const {
    server,
    baseURLVariables,
    axiosConfigDefaults,
    withResponse = true,
    requestInterceptors = [],
    responseInterceptors = [],
  } = options;
  const instance = new OpenAPIClientAxios({
    definition: definition as any,
    baseURLVariables: baseURLVariables ?? {},
    axiosConfigDefaults,
  });
  if (server) {
    instance.withServer(server as any);
  }
  const client = instance.initSync();
  requestInterceptors.forEach((interceptor) => {
    client.interceptors.request.use(interceptor as any);
  });
  responseInterceptors.forEach(({ onFulfilled, onRejected }) => {
    client.interceptors.response.use(
      ((response: AxiosResponse) => {
        const handled = onFulfilled ? onFulfilled(response) : response;
        return withResponse ? handled : (handled as AxiosResponse).data;
      }) as any,
      onRejected,
    );
  });
  return client as unknown as OpenAPIClient<AnyObject, AnyObject>;
}

export type ExtractPromise<T> = T extends Promise<infer U> ? U : T;

export type OverwriteOperationMethods<T extends object> = {
  [P in keyof T]: (
    ...args: Parameters<T[P]>
  ) => Promise<ExtractPromise<ReturnType<T[P]>>['data']>;
};

export type GetClientResponse<T extends object, K extends keyof T> =
  ExtractPromise<ReturnType<OverwriteOperationMethods<T>[K]>>;

export type GetClientRequiredResponse<T extends object, K extends keyof T> =
  Required<GetClientResponse<T, K>>;
```

- [ ] **Step 2: 实现 `src/index.ts`**

```ts
import { join, resolve } from 'path';
import type { IApi } from 'umi';
import { ensureGitignored } from './gitignore';
import { runPipeline } from './pipeline';

interface OpenapiClientConfig {
  docsUrl: string;
  docsPath?: string;
  typesPath?: string;
  server?: object;
  axiosConfigDefaults?: object;
  transform?: boolean;
}

export default (api: IApi) => {
  api.describe({
    key: 'openapiClient',
    config: {
      schema: (Joi) =>
        Joi.object({
          docsUrl: Joi.string().required(),
          docsPath: Joi.string(),
          typesPath: Joi.string(),
          server: Joi.object(),
          axiosConfigDefaults: Joi.object(),
          transform: Joi.boolean(),
        }).unknown(),
    },
  });

  const update = async (force: boolean) => {
    const config = api.config.openapiClient as OpenapiClientConfig | undefined;
    if (!config?.docsUrl) return;
    const docsPath = resolve(api.cwd, config.docsPath || 'src/api/openapi.json');
    const typesPath = resolve(api.cwd, config.typesPath || 'src/api/openapi.ts');
    const result = await runPipeline({
      docsUrl: config.docsUrl,
      docsPath,
      typesPath,
      transform: config.transform !== false,
      force,
    });
    api.logger.info(
      `openapi-client: docs ${result.docsWritten ? 'updated' : 'unchanged'}, types ${
        result.typesSkipped ? 'skipped' : result.typesWritten ? 'updated' : 'unchanged'
      }`,
    );
    if (result.docsWritten || result.typesWritten) {
      const isRemote = /^https?:\/\//.test(config.docsUrl);
      // docsPath 与本地源同文件时不应把源文件 ignore 掉
      const sourceLocalPath = isRemote ? null : resolve(api.cwd, config.docsUrl);
      const targets = [docsPath, typesPath].filter((target) => target !== sourceLocalPath);
      ensureGitignored(api.cwd, targets);
    }
  };

  api.onStart(() => update(false));

  api.registerCommand({ name: 'openapi-client', fn: () => update(true) });
};
```

说明：命令名注册为 `openapi-client`（umi4 命令无子命令概念），`max openapi-client update` 与 `max openapi-client` 均可触发强制刷新。

- [ ] **Step 3: 重写 `README.md`**

````markdown
# umi-plugin-openapi-client-axios

一条配置为 umi4 项目集成 openapi-client-axios：自动下载/转换接口文档并生成类型，提供客户端工厂。

## 安装

```bash
pnpm add umi-plugin-openapi-client-axios openapi-client-axios
```

## 配置

```ts
// .umirc.ts
plugins: ['umi-plugin-openapi-client-axios'],
openapiClient: {
  // http(s):// 远端地址或本地文件路径
  docsUrl: 'http://host:5200/api-docs.json',
  // docsPath: 'src/api/openapi.json',   // 默认
  // typesPath: 'src/api/openapi.ts',   // 默认
  server: { url: `${BASE_URL}api/v2` },
  // axiosConfigDefaults: { adapter: 'fetch' },
  // transform: true,  // operationId 重写 / path 参数下沉 / 清理 examples
},
```

dev/build 启动时自动执行：下载（内容不变则跳过）→ transform → 生成 `openapi.ts`。产物自动登记到项目 `.gitignore`。

手动强制刷新：`max openapi-client`（传 `update` 参数也可）。

## 使用

```ts
// src/api/index.ts
import { createOpenAPIClient, OverwriteOperationMethods } from 'umi-plugin-openapi-client-axios/client';
import definition from './openapi.json';
import type { OperationMethods, PathsDictionary } from './openapi';

const client = createOpenAPIClient(definition as any, {
  server: { url: `${BASE_URL}api/v2` },
  withResponse: false, // 调用直接返回 data
  requestInterceptors: [(config) => {
    config.headers.set('Authorization', getToken());
    return config;
  }],
});

type Client = OpenAPIClient<OverwriteOperationMethods<OperationMethods>, PathsDictionary>;
export const api = client as unknown as Client;
```
````

- [ ] **Step 4: 全量测试 + 构建**

运行：`corepack pnpm@10.18.3 test && corepack pnpm@10.18.3 build`
预期：测试全 PASS；`dist/cjs/{index,client,gitignore,pipeline,transform,typegen}.js` 及对应 `.d.ts` 生成。

- [ ] **Step 5: Commit**

```bash
git add src README.md
git commit -m "feat: umi plugin entry (onStart pipeline + openapi-client command) and client factory"
```

---

### Task 6: 集成验证（对照 utest-pro-agent）

**Files:** 无新增（验证 + 必要回调）

- [ ] **Step 1: typegen 输出对照真实产物**

用 utest-pro-agent 现有的（已 transform 过的）`src/api/openapi.json` 跑插件管道，产物应与其手工生成的 `src/api/openapi.ts` 一致（openapicmd 2.7.0 产物）：

```bash
node --input-type=module -e "
import { runPipeline } from '/Users/chaomingd/workspace/单元测试项目/umi-plugin-openapi-client-axios/dist/cjs/pipeline.js';
const r = await runPipeline({
  docsUrl: '/Users/chaomingd/workspace/单元测试项目/utest-pro-agent/src/api/openapi.json',
  docsPath: '/tmp/openapi-check/openapi.json',
  typesPath: '/tmp/openapi-check/openapi.ts',
});
console.log(r);
" && diff /tmp/openapi-check/openapi.ts /Users/chaomingd/workspace/单元测试项目/utest-pro-agent/src/api/openapi.ts && echo IDENTICAL
```

预期：IDENTICAL。
若 diff 非空：检查差异是否为 openapi-client-axios-typegen 7.8.0 与 openapicmd 2.7.0 内置 typegen 的版本差异。处理顺序：① 降级依赖 `openapi-client-axios-typegen@7.5.5`（对齐 openapi-client-axios 7.5.5）重试；② 仍不一致则把 openapicmd 的 `lib/typegen/typegen.js` 移植为插件内部模块（`src/typegen.ts` 改为引用本地实现），并注明来源。无论哪种，重跑本步骤直到 IDENTICAL。

- [ ] **Step 2: utest-pro-agent 真机接入**

在 utest-pro-agent 仓库：

```bash
cd /Users/chaomingd/workspace/单元测试项目/utest-pro-agent
corepack pnpm@10.18.3 add file:../umi-plugin-openapi-client-axios
```

`.umirc.ts` 的 `plugins` 数组加 `'umi-plugin-openapi-client-axios'`，并加配置（`docsUrl` 用本地路径形态指向其现有 `src/api/openapi.json`——先临时备份该文件与 `openapi.ts`）：

```ts
openapiClient: {
  docsUrl: 'src/api/openapi.json',
},
```

- [ ] **Step 3: 启动验证**

```bash
corepack pnpm@10.18.3 run dev
```

预期启动日志出现 `openapi-client: docs updated/unchanged, types updated/unchanged`；`src/api/openapi.json` 内容与备份 diff 为空（transform 幂等）；`src/api/openapi.ts` diff 为空；`.gitignore` 末尾出现两条登记。Ctrl-C 退出，再次 `pnpm run dev` 应显示 `types skipped`（缓存生效）。验证完 Ctrl-C。

- [ ] **Step 4: 命令验证**

```bash
corepack pnpm@10.18.3 exec max openapi-client
```

预期：强制重跑，`types updated`。

- [ ] **Step 5: 回滚 utest-pro-agent 的接入（接入方式等用户确认后再固化）**

```bash
cd /Users/chaomingd/workspace/单元测试项目/utest-pro-agent
git checkout -- .umirc.ts .gitignore
corepack pnpm@10.18.3 remove umi-plugin-openapi-client-axios
```

（产物文件如被改动用备份恢复。）本步骤刻意回滚：真机接入是否长期保留由用户决定，不擅自留在 utest-pro-agent。

- [ ] **Step 6: Commit（插件仓库）**

```bash
cd /Users/chaomingd/workspace/单元测试项目/umi-plugin-openapi-client-axios
git add -A
git commit -m "chore: integration verified against utest-pro-agent artifacts"
```

---

## Self-Review 结果

- Spec 覆盖：docsUrl 双形态（Task 4 测试覆盖远端/本地/失败）；onStart 管道 + 缓存（Task 4/5）；`max openapi-client` 命令（Task 5，措辞与 spec 的 `max openapi-client update` 兼容——umi4 命令无子命令，参数被忽略）；失败中断（Task 4 非法 json 测试 + Task 5 onStart 直接 return promise）；gitignore 登记（Task 3 + Task 5 同文件跳过）；运行时工厂与类型工具（Task 5）；drop-in 兼容验证（Task 6 diff）。
- 无占位符；类型/命名一致（PipelineOptions/PipelineResult/CreateClientOptions/ensureGitignored 各任务间一致）。
- 已知风险集中在 Task 6 Step 1 的版本兼容 diff，已给两级 fallback。
