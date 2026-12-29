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

注意 `OpenAPIClient` 需从 `openapi-client-axios` 以值导入或 `import type` 引入（示例中补 `import type { OpenAPIClient } from 'openapi-client-axios'`）。
