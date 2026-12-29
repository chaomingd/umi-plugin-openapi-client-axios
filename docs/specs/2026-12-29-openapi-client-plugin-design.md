# umi-plugin-openapi-client-axios 设计

日期：2026-12-29

## 背景

utest-pro-agent 中 OpenAPI 客户端集成链路为分散脚本 + 手工运行时封装：

1. `scripts/download-api-docs.js` — 从 `API_DOCS_URL` 下载 openapi.json
2. `scripts/transform-operation.js` — 重写 operationId（`pathToOperationId(path) + '_' + method`）、path 级参数下沉到 operation、清理 `examples`
3. `npx openapicmd typegen` — 生成 `src/api/openapi.ts` 类型
4. `src/api/index.ts` — `OpenAPIClientAxios` 客户端 + 业务拦截器

本插件把 1–3 收敛为 umi 配置驱动的构建期管道，并为 4 提供薄运行时工厂，使任意 umi4 项目通过一条配置集成 openapi-client-axios。

## 配置

```ts
// .umirc.ts
plugins: ['umi-plugin-openapi-client-axios'],
openapiClient: {
  docsUrl: string;                 // 必填；http(s):// 远端地址或本地文件路径
  docsPath?: string;               // 转换后 json 输出位置，默认 'src/api/openapi.json'
  typesPath?: string;              // 类型文件输出位置，默认 'src/api/openapi.ts'
  server?: { url: string; description?: string; variables?: object }; // withServer 参数
  axiosConfigDefaults?: object;    // 透传 OpenAPIClientAxios 构造参数
  transform?: boolean;             // 默认 true；关闭则仅原样下载 + typegen
};
```

### docsUrl 双形态

- `http://` / `https://` 开头 → 远端下载。
- 其余一律视为本地文件路径（相对 umi 项目 cwd），直接读取，跳过下载环节，不涉及网络。
- 本地路径形态下没有「远端内容比对」缓存问题：源文件内容变化自然反映到 json，管道按 docsPath 与源文件内容是否一致决定是否重跑 transform/typegen。

## 构建期行为

### onStart（dev / build 触发）

管道顺序：

1. **获取文档**：docsUrl 为远端时 fetch，与 docsPath 现有内容比对，一致则跳过写盘；不一致（或本地文件不存在）写入。docsUrl 为本地路径时读取该文件。
2. **transform**（`transform !== false`）：移植 transform-operation.js 逻辑——operationId 重写、path 级参数下沉（含 `#/components/parameters/` $ref 解析、按 `in:name` 去重）、递归删除 `examples`。
3. **typegen**：调用 `openapi-client-axios-typegen` 的 `generateTypesForDocument(document)`，按 openapicmd `typegen` 命令的拼装方式组装（clientImports + schemaTypes + rootLevelAliases + clientOperationTypes，含 `Components` namespace 与 `OperationMethods`），输出到 typesPath，保证与 utest-pro-agent 现有 `openapi.ts` drop-in 兼容。

缓存判定：docsPath 的 json 内容未变化 → 第 2、3 步整体跳过（按内容比对，非 mtime）。transform 被关闭时同理。

### 命令

`max openapi-client update` — 注册 umi 命令，无视缓存强制执行完整管道。dev server 运行中改动配置不热更新，重跑 dev 或执行该命令刷新。

### 失败行为

- docsUrl 未配置 → 插件不激活，仅提示。
- 远端下载失败 / 本地路径不存在 / json 解析失败 → 明确报错并中断启动（不静默降级，避免覆盖或丢失本地文件）。

### .gitignore 自动登记

插件激活且完成首次生成后，确保 docsPath 与 typesPath 已登记在项目 `.gitignore` 中（逐条检查，缺失则追加，注释标记来源）；项目无 `.gitignore` 时静默跳过，不自动创建。docsPath 若与 docsUrl 本地路径同文件（无转换输出场景）则跳过该条。

## 运行时

包根导出：

```ts
createOpenAPIClient(definition, {
  server?, axiosConfigDefaults?,
  requestInterceptors?: AxiosRequestInterceptor[],
  responseInterceptors?: { onFulfilled?, onRejected? }[],
})
```

- `OpenAPIClientAxios` 薄封装：withServer → initSync → 按序注册拦截器 → 返回 client。
- 应用侧 `src/api/index.ts` 改为 import 工厂，传入业务拦截器（token 注入、空参数过滤、错误提示、401 跳转均留在应用侧）。
- 类型工具（`OverwriteOperationMethods` / `GetClientResponse` / `ExtractPromise` 泛型实现）由包导出，应用针对生成的 `OperationMethods` 实例化。
- 不做 umi runtime 注入（addImports / alias），应用普通 import 即可。

## 不做的事

- 不生成应用侧 `src/api/index.ts` 整文件。
- 不内置 token / message / 登录跳转等业务逻辑。
- 不做 json watch 热更新。
- 不支持多份 openapi 文档（单配置单文档；需要时后续再加数组形态）。

## 依赖

- 运行时：`openapi-client-axios`（peer，应用项目自带）、`axios`（peer）。
- 插件依赖：`openapi-client-axios-typegen`（typegen 编程 API）、`axios` 或原生 fetch（Node 18+ 用原生 fetch）。

## 验收标准

1. 在 umi4 项目中配置 `docsUrl`（远端与本地路径两种形态）后 `dev`，`docsPath` / `typesPath` 自动生成，内容与 utest-pro-agent 手工链路产物一致（transform 后 operationId、参数下沉行为相同）。
2. 二次启动（文档未变）不再重新生成；生成的 docsPath / typesPath 自动出现在项目 `.gitignore` 中。
3. `max openapi-client update` 强制刷新成功。
4. 应用以 `createOpenAPIClient` 替换 utest-pro-agent 中手写 `createClient`，拦截器行为等价。
