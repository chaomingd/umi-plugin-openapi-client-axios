# 独立 CLI 实现计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 为 umi-plugin-openapi-client-axios 增加独立命令行用法（读 `openapi-client.config.ts` + 参数覆盖），与 umi 插件用法共存且行为同源。

**Architecture:** `src/bin.ts`（parseCliArgs 纯函数 + runCli 胶水，`require.main === module` 守卫）复用现有 `runPipeline`/`ensureGitignored`；`src/config.ts` 导出 `defineConfig`/`OpenapiClientConfig`（`./config` 子导出，配置文件 IDE 提示）；`bin/openapi-client.js` 手写 shebang 薄壳。TS 配置加载用 jiti。

**Tech Stack:** TypeScript / jiti 2 / jest（preset `umi/test`, target node）/ father（cjs bundless）

**Spec:** `docs/specs/2026-12-29-standalone-cli-design.md`（已提交，以它为准）

**执行者必读**

- 包管理 `corepack pnpm@10.18.3`；测试 `corepack pnpm@10.18.3 test`（jest，**禁止 vitest import 与测试文件内 `import type`**；jest globals 直接用；umi jest 环境无 `jest.stubGlobal`）；构建 `corepack pnpm@10.18.3 build`。
- 分支 feat/openapi-client（HEAD 5c5cf81），工作树应干净。
- 现有 `src/index.ts` 里有一个本地 `interface OpenapiClientConfig`（Task 1 会把它挪到 `src/config.ts`，index.ts 改为 import type，行为零变化）。
- 现有 21 个测试必须始终通过。

---

### Task 1: config.ts（defineConfig + 类型收敛）

**Files:**
- Create: `src/config.ts`
- Modify: `src/index.ts`（仅改 import，行为零变化）
- Modify: `package.json`（exports 加 `./config`）

- [ ] **Step 1: 实现 `src/config.ts`**

```ts
export interface OpenapiClientConfig {
  /** http(s):// 远端地址，或本地文件路径 */
  docsUrl: string;
  /** 转换后 json 输出位置，默认 'src/api/openapi.json' */
  docsPath?: string;
  /** 类型文件输出位置，默认 'src/api/openapi.ts' */
  typesPath?: string;
  /** 默认 true；关闭则跳过 operationId 重写等转换 */
  transform?: boolean;
}

/** 供 openapi-client.config.ts 获得类型提示的恒等助手 */
export function defineConfig(config: OpenapiClientConfig) {
  return config;
}
```

- [ ] **Step 2: 修改 `src/index.ts`** —— 删除本地 `interface OpenapiClientConfig {...}` 定义，改为：

```ts
import type { OpenapiClientConfig } from './config';
```

其余代码不动（`api.config.openapiClient as OpenapiClientConfig | undefined` 处的类型引用自动生效）。

- [ ] **Step 3: `package.json` exports 增加 `./config`**

```json
"./config": {
  "types": "./dist/cjs/config.d.ts",
  "require": "./dist/cjs/config.js",
  "default": "./dist/cjs/config.js"
}
```

- [ ] **Step 4: 验证** —— `corepack pnpm@10.18.3 test`（21 通过）+ `corepack pnpm@10.18.3 build`（新增 `dist/cjs/config.js` + `.d.ts`）+ `node -e "console.log(typeof require('./dist/cjs/config.js').defineConfig)"` → `function`

- [ ] **Step 5: Commit**

```bash
git add src/config.ts src/index.ts package.json
git commit -m "feat: extract defineConfig and OpenapiClientConfig as ./config subpath"
```

---

### Task 2: bin.ts + bin 壳 + 测试 + README

**Files:**
- Create: `src/bin.ts`
- Create: `bin/openapi-client.js`
- Create: `src/__tests__/bin.test.ts`
- Modify: `package.json`（bin 双别名、files 加 "bin"、deps 加 jiti）
- Modify: `README.md`（CLI 一节）

- [ ] **Step 1: 安装 jiti**

```bash
corepack pnpm@10.18.3 add jiti
```

- [ ] **Step 2: 写失败测试 `src/__tests__/bin.test.ts`**（jest globals；无 vitest import；无 `import type`）

```ts
import { spawnSync } from 'child_process';
import fs from 'fs';
import os from 'os';
import { join } from 'path';
import { parseCliArgs } from '../bin';

const BIN = join(__dirname, '../../bin/openapi-client.js');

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

describe('parseCliArgs', () => {
  it('解析键值对与布尔开关', () => {
    const { flags, help } = parseCliArgs([
      '--docs-url', 'u',
      '--docs-path', 'd',
      '--types-path', 't',
      '--no-transform',
      '--force',
    ]);
    expect(flags).toEqual({ docsUrl: 'u', docsPath: 'd', typesPath: 't', transform: false, force: true });
    expect(help).toBe(false);
  });

  it('识别 --help 与 -h', () => {
    expect(parseCliArgs(['--help']).help).toBe(true);
    expect(parseCliArgs(['-h']).help).toBe(true);
  });

  it('未知参数被忽略', () => {
    expect(parseCliArgs(['--wat', 'x'])).toEqual({ flags: {}, help: false });
  });
});

describe('CLI e2e', () => {
  it('配置文件驱动全流程 + 二次运行命中缓存', () => {
    const root = fs.mkdtempSync(join(os.tmpdir(), 'cli-'));
    const source = join(root, 'docs.json');
    fs.writeFileSync(source, JSON.stringify(makeDoc()));
    fs.writeFileSync(
      join(root, 'openapi-client.config.ts'),
      `export default { docsUrl: ${JSON.stringify(source)} };\n`,
    );
    const first = spawnSync('node', [BIN], { cwd: root, encoding: 'utf8' });
    expect(first.status).toBe(0);
    expect(first.stdout).toContain('docs updated');
    expect(fs.readFileSync(join(root, 'src/api/openapi.json'), 'utf8')).toContain('pets_get');
    expect(fs.readFileSync(join(root, 'src/api/openapi.ts'), 'utf8')).toContain('export interface OperationMethods');
    const second = spawnSync('node', [BIN], { cwd: root, encoding: 'utf8' });
    expect(second.status).toBe(0);
    expect(second.stdout).toContain('types skipped');
    fs.rmSync(root, { recursive: true, force: true });
  });

  it('--docs-url 覆盖且 --force 重跑', () => {
    const root = fs.mkdtempSync(join(os.tmpdir(), 'cli-'));
    const source = join(root, 'docs.json');
    fs.writeFileSync(source, JSON.stringify(makeDoc()));
    const first = spawnSync('node', [BIN, '--docs-url', source], { cwd: root, encoding: 'utf8' });
    expect(first.status).toBe(0);
    const second = spawnSync('node', [BIN, '--docs-url', source, '--force'], { cwd: root, encoding: 'utf8' });
    expect(second.status).toBe(0);
    expect(second.stdout).toContain('types unchanged'); // force 重跑 typegen，产物一致故不写盘
    fs.rmSync(root, { recursive: true, force: true });
  });

  it('无配置且无 --docs-url → 退出码 1 与 stderr 提示', () => {
    const root = fs.mkdtempSync(join(os.tmpdir(), 'cli-'));
    const run = spawnSync('node', [BIN], { cwd: root, encoding: 'utf8' });
    expect(run.status).toBe(1);
    expect(run.stderr).toContain('docsUrl');
    fs.rmSync(root, { recursive: true, force: true });
  });
});
```

- [ ] **Step 3: 运行确认失败** —— `corepack pnpm@10.18.3 test` → bin 套件 FAIL（模块/壳不存在），现有 21 个测试仍通过。

- [ ] **Step 4: 实现 `src/bin.ts`**

```ts
import fs from 'fs';
import { createJiti } from 'jiti';
import { resolve } from 'path';
import { ensureGitignored } from './gitignore';
import { runPipeline } from './pipeline';

interface CliConfig {
  docsUrl?: string;
  docsPath?: string;
  typesPath?: string;
  transform?: boolean;
  force?: boolean;
}

const USAGE = `用法: openapi-client [options]

Options:
  --docs-url <v>     接口文档地址（http(s):// 或本地路径；默认读 openapi-client.config.ts）
  --docs-path <v>    转换后 json 输出路径（默认 src/api/openapi.json）
  --types-path <v>   类型文件输出路径（默认 src/api/openapi.ts）
  --no-transform     关闭 transform
  --force            无视缓存强制重跑
  -h, --help         显示帮助
`;

export function parseCliArgs(argv: string[]): { flags: CliConfig; help: boolean } {
  const flags: CliConfig = {};
  let help = false;
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    const next = argv[i + 1];
    switch (arg) {
      case '--docs-url':
        flags.docsUrl = next;
        i++;
        break;
      case '--docs-path':
        flags.docsPath = next;
        i++;
        break;
      case '--types-path':
        flags.typesPath = next;
        i++;
        break;
      case '--no-transform':
        flags.transform = false;
        break;
      case '--force':
        flags.force = true;
        break;
      case '--help':
      case '-h':
        help = true;
        break;
      default:
        break; // 未知参数忽略
    }
  }
  return { flags, help };
}

function loadConfigFile(cwd: string): CliConfig {
  const configPath = resolve(cwd, 'openapi-client.config.ts');
  if (!fs.existsSync(configPath)) return {};
  const jiti = createJiti(__filename);
  return jiti(configPath) as CliConfig;
}

export async function runCli(argv: string[], cwd: string = process.cwd()): Promise<number> {
  const { flags, help } = parseCliArgs(argv);
  if (help) {
    console.log(USAGE);
    return 0;
  }
  const fileConfig = loadConfigFile(cwd);
  const config: CliConfig = {
    docsUrl: flags.docsUrl ?? fileConfig.docsUrl,
    docsPath: flags.docsPath ?? fileConfig.docsPath,
    typesPath: flags.typesPath ?? fileConfig.typesPath,
    transform: flags.transform ?? fileConfig.transform ?? true,
    force: flags.force ?? false,
  };
  if (!config.docsUrl) {
    console.error('未找到 docsUrl：请提供 openapi-client.config.ts 或使用 --docs-url 参数');
    return 1;
  }
  const docsPath = resolve(cwd, config.docsPath || 'src/api/openapi.json');
  const typesPath = resolve(cwd, config.typesPath || 'src/api/openapi.ts');
  const result = await runPipeline({
    docsUrl: config.docsUrl,
    docsPath,
    typesPath,
    transform: config.transform,
    force: config.force,
  });
  console.log(
    `openapi-client: docs ${result.docsWritten ? 'updated' : 'unchanged'}, types ${
      result.typesSkipped ? 'skipped' : result.typesWritten ? 'updated' : 'unchanged'
    }`,
  );
  if (result.docsWritten || result.typesWritten) {
    const isRemote = /^https?:\/\//.test(config.docsUrl);
    // 本地源与 docsPath 同文件时不应把源文件 ignore 掉
    const sourceLocalPath = isRemote ? null : resolve(cwd, config.docsUrl);
    const targets = [docsPath, typesPath].filter((target) => target !== sourceLocalPath);
    ensureGitignored(cwd, targets);
  }
  return 0;
}

if (require.main === module) {
  runCli(process.argv.slice(2))
    .then((code) => {
      process.exitCode = code;
    })
    .catch((err: unknown) => {
      console.error(err instanceof Error ? err.message : err);
      process.exitCode = 1;
    });
}
```

注意：`runPipeline` 的 `transform` 参数类型是 `boolean | undefined`（默认 true），直接传 `config.transform`（可能 undefined）即可。

- [ ] **Step 5: 创建壳 `bin/openapi-client.js`**

```js
#!/usr/bin/env node
'use strict';
require('../dist/cjs/bin.js');
```

- [ ] **Step 6: `package.json`** —— 增加（exports 的 `./config` 已在 Task 1 加好）：

```json
"bin": {
  "openapi-client-axios": "bin/openapi-client.js",
  "openapi-client": "bin/openapi-client.js"
},
"files": [
  "dist",
  "bin"
]
```

（`files` 原值是 `["dist"]`，改为上面数组。）

- [ ] **Step 7: 测试与构建全绿** —— `corepack pnpm@10.18.3 test`（28 通过：21 现有 + 3 parseCliArgs + 4 e2e——若 e2e 用例数与计划有出入以实际为准，报告注明）+ `corepack pnpm@10.18.3 build`（新增 `dist/cjs/bin.js`）+ 手工冒烟：

```bash
cd "$(mktemp -d)" && printf '{"openapi":"3.0.0","info":{"title":"x","version":"1"},"paths":{"/pets":{"get":{"operationId":"pets_get","responses":{"200":{"description":"ok"}}}}},"components":{"schemas":{"Pet":{"type":"object","properties":{"id":{"type":"string"}}}}}}' > docs.json
node /Users/chaomingd/workspace/单元测试项目/umi-plugin-openapi-client-axios/bin/openapi-client.js --docs-url docs.json
ls src/api/   # 应出现 openapi.json 与 openapi.ts
node /Users/chaomingd/workspace/单元测试项目/umi-plugin-openapi-client-axios/bin/openapi-client.js --help
```

预期：第一条输出 `docs updated`，`ls` 有产物；`--help` 打印用法退出码 0。冒烟目录用完即弃，不要留在仓库。

- [ ] **Step 8: README 增加 CLI 一节**（放在「配置」与「使用」之间）：

```markdown
## 独立 CLI（不依赖 umi）

除 umi 插件外，也可作为独立命令行工具使用。在项目根目录放 `openapi-client.config.ts`：

```ts
import { defineConfig } from 'umi-plugin-openapi-client-axios/config';

export default defineConfig({
  docsUrl: 'http://host:5200/api-docs.json', // http(s):// 或本地路径
  // docsPath: 'src/api/openapi.json',
  // typesPath: 'src/api/openapi.ts',
  // transform: true,
});
```

执行（本地调试用 `node node_modules/umi-plugin-openapi-client-axios/bin/openapi-client.js`，全局/依赖安装后可直接 `openapi-client`）：

```bash
openapi-client            # 读取配置执行，产物自动登记 .gitignore
openapi-client --force    # 无视缓存强制重跑
openapi-client --docs-url http://host:5200/api-docs.json --no-transform
openapi-client --help
```

命令行参数优先于配置文件；无配置文件时必须用 `--docs-url`。
```

- [ ] **Step 9: Commit**

```bash
git add src/bin.ts src/__tests__/bin.test.ts bin package.json README.md pnpm-lock.yaml
git commit -m "feat: standalone CLI (openapi-client.config.ts + flag overrides)"
```

---

### Task 3: 全量验证

**Files:** 无新增

- [ ] **Step 1: 两种用法共存回归** —— `corepack pnpm@10.18.3 test`（全绿）+ `corepack pnpm@10.18.3 build`（dist/cjs 含 bin/config 及全部 .d.ts）+ `node -e "console.log(typeof require('./dist/cjs/index.js').default)"` → `function`（插件入口不受影响）
- [ ] **Step 2: jiti 加载 TS 配置冒烟**（真实 TS 语法，含 defineConfig import）：

```bash
cd "$(mktemp -d)"
printf '{"openapi":"3.0.0","info":{"title":"x","version":"1"},"paths":{"/pets":{"get":{"operationId":"pets_get","responses":{"200":{"description":"ok"}}}}},"components":{"schemas":{"Pet":{"type":"object","properties":{"id":{"type":"string"}}}}}}' > docs.json
cat > openapi-client.config.ts <<'EOF'
import { defineConfig } from 'umi-plugin-openapi-client-axios/config';
export default defineConfig({ docsUrl: './docs.json' });
EOF
node --experimental-vm-modules -e "
const { createRequire } = require('module');
" 2>/dev/null; node /Users/chaomingd/workspace/单元测试项目/umi-plugin-openapi-client-axios/bin/openapi-client.js
ls src/api/
```

注意：该冒烟在插件仓库外的 tmp 目录执行，`umi-plugin-openapi-client-axios/config` 的 import 需要 jiti 能解析到包——tmp 下无 node_modules，**预期这条 import 解析失败**；失败则改用不带 defineConfig import 的配置（`export default { docsUrl: './docs.json' }`）重跑确认 CLI 本身正常，并把「裸 tmp 无法解析包 import」记为已知限制（真实项目中有 node_modules，不受影响），报告中注明即可，不要为此增加解析逻辑。

- [ ] **Step 3: Commit（如有遗留改动）**

```bash
git add -A && git commit -m "chore: standalone CLI verified"
```

（无改动则跳过并说明。）

---

## Self-Review 结果

- Spec 覆盖：配置文件 jiti 加载（Task 2 Step 4）、参数覆盖与优先级（parseCliArgs + 合并逻辑 + e2e 覆盖用例）、bin 双别名 + shebang 壳（Step 5/6）、`./config` 导出（Task 1）、行为同源（runCli 复用 runPipeline/ensureGitignored + 同款日志行）、index.ts 零改动（Task 1 仅挪类型）、错误路径（无 docsUrl → 退出码 1，e2e 覆盖）。
- 无占位符；命名一致（OpenapiClientConfig/CliConfig/parseCliArgs/runCli/USAGE 跨任务一致）。
- 已知限制已标注：裸 tmp 目录下配置文件 import 包名无法解析（真实项目不受影响），jiti 加载 .ts 配置本身在 e2e 中真实验证。
