# umi-plugin-openapi-client-axios

一条配置为 umi4 项目集成 openapi-client-axios：自动下载/转换接口文档并生成类型，提供客户端工厂。

要求 Node >= 18（构建期管线使用全局 `fetch`）。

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
  // transform: true,  // operationId 重写 / path 参数下沉 / 清理 examples
},
```

dev/build 启动时自动执行：下载（内容不变则跳过）→ transform → 生成 `openapi.ts`。产物自动登记到项目 `.gitignore`。

手动强制刷新：`max openapi-client`（传 `update` 参数也可）。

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

注意 `OpenAPIClient` 需从 `openapi-client-axios` 以值导入或 `import type` 引入（示例中补 `import type { OpenAPIClient } from 'openapi-client-axios'`）。
