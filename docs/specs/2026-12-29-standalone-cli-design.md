# umi-plugin-openapi-client-axios 独立 CLI 设计

日期：2026-12-29（补充 spec，基于 [插件主设计](2026-12-29-openapi-client-plugin-design.md)）

## 目标

包在 umi 插件用法之外，支持独立命令行用法（不依赖 umi 项目），两种用法共存且行为同源。

## 配置来源

1. **配置文件**：CLI 默认读取 cwd 下 `openapi-client.config.ts` 的 default 导出，形状与插件 `openapiClient` 配置一致：

   ```ts
   // openapi-client.config.ts
   import { defineConfig } from 'umi-plugin-openapi-client-axios/config';
   export default defineConfig({
     docsUrl: 'http://host:5200/api-docs.json', // http(s):// 或本地路径
     // docsPath: 'src/api/openapi.json',
     // typesPath: 'src/api/openapi.ts',
     // transform: true,
   });
   ```

   TS 文件加载使用 `jiti`（新增 dependencies，单依赖方案）。文件缺失不算错误——此时必须用参数提供 `--docs-url`，否则报错退出。

2. **命令行参数**（覆盖配置文件）：

   | 参数 | 说明 |
   | --- | --- |
   | `--docs-url <v>` | 覆盖配置文件 docsUrl |
   | `--docs-path <v>` | 覆盖输出 json 路径（默认 `src/api/openapi.json`） |
   | `--types-path <v>` | 覆盖输出类型路径（默认 `src/api/openapi.ts`） |
   | `--no-transform` | 关闭 transform（默认开） |
   | `--force` | 无视缓存强制重跑 |
   | `--help` / `-h` | 打印用法退出 |

   合并优先级：CLI 参数 > 配置文件 > 默认值。手写参数解析（约 20 行，`--key value` 形式 + 布尔开关），不引 commander。

## 入口与产物

- `src/bin.ts`：CLI 逻辑。`parseCliArgs(argv)` 为纯函数（可 jest 直测）；执行入口由 `require.main === module` 守卫。
- `bin/openapi-client.js`：手写 shebang 薄壳（`#!/usr/bin/env node` + `require('../dist/cjs/bin.js')`）——father bundless 不保证保留 shebang。
- `package.json`：`"bin": { "openapi-client-axios": "bin/openapi-client.js", "openapi-client": "bin/openapi-client.js" }`（双别名）；`files` 增加 `"bin"`；`dependencies` 增加 `jiti`。
- `src/config.ts` + exports `./config`：导出 `defineConfig`（恒等函数）与 `OpenapiClientConfig` 类型，供配置文件获得 IDE 类型提示。

## 行为

`runCli` 与插件 `update()` 完全同源：调用同一个 `runPipeline`（内容比对缓存，`--force` 跳过）与 `ensureGitignored`（同样的本地源同路径守卫），路径一律相对 cwd 解析；输出与插件同款日志行（stdout）；错误输出 stderr 并退出码 1。

**`src/index.ts`（umi 插件入口）零改动**——插件用法不受影响。

## 测试

- `parseCliArgs` 纯函数用例：键值对、布尔开关、`--no-transform`、未知参数忽略、`--help`。
- e2e：tmp 目录写入 fixture openapi json + `openapi-client.config.ts`，`node bin/openapi-client.js` 真实执行，断言 docs/types 产物生成；再次执行断言缓存命中（typesSkipped）。
- 错误路径：无配置文件且无 `--docs-url` → 非零退出码 + stderr 提示。

## 不做

- 不读 `.umirc.ts`（umi 配置为 TS 项目文件，插件外加载成本高）
- 不做交互式 prompt、不做子命令
- 不改插件入口行为
