# umi-plugin-openapi-client-axios

umi4 插件 + 独立 CLI 双用法：一条配置集成 openapi-client-axios —— 自动下载/转换接口文档、生成类型、提供浏览器侧客户端工厂 `createOpenAPIClient`。

要求 Node >= 18（构建期管线使用全局 `fetch`）。

## 安装

```bash
pnpm add umi-plugin-openapi-client-axios openapi-client-axios
```

## 产物说明（两种用法通用）

| 产物 | 默认位置 | 说明 |
| --- | --- | --- |
| 接口文档 | `src/api/openapi.json` | 转换后的 OpenAPI 文档（`docsPath` 可配） |
| 类型定义 | `src/api/openapi.ts` | 与 openapicmd `typegen` 产物逐字节兼容（`typesPath` 可配） |

管道行为：下载（仅远端地址；内容不变跳过）→ transform（operationId 重写为 `path_method`、path 级参数下沉、清理 `examples`）→ typegen。

- transform 幂等：对已转换文档再跑结果不变
- 内容比对缓存：文档未变且类型文件存在时跳过 typegen；`--force` / 插件命令可强制重跑
- 产物自动登记项目 `.gitignore`（缺失条目才追加；无 `.gitignore` 时不创建）
- 应用侧代码 `import definition from './openapi.json'` 需要 tsconfig 开启 `resolveJsonModule`（umi 项目默认已开）

## 用法一：umi 插件

```ts
// .umirc.ts
plugins: ['umi-plugin-openapi-client-axios'],
openapiClient: {
  // 必填：http(s):// 远端地址或本地文件路径
  docsUrl: 'http://host:5200/api-docs.json',
  // docsPath: 'src/api/openapi.json',   // 默认
  // typesPath: 'src/api/openapi.ts',   // 默认
  // transform: true,  // operationId 重写 / path 参数下沉 / 清理 examples
},
```

dev / build 启动时自动执行管道；手动强制刷新：

```bash
max openapi-client        # 传 update 参数也可（max openapi-client update）
```

## 用法二：独立 CLI（不依赖 umi）

命令：`ocapi`（缩写），完整名 `openapi-client` / `openapi-client-axios` 等价。本地调试可用 `node node_modules/umi-plugin-openapi-client-axios/bin/openapi-client.js`，安装依赖后也可 `pnpm exec ocapi`。

在项目根目录放 `openapi-client.config.ts`（可选）：

```ts
import { defineConfig } from 'umi-plugin-openapi-client-axios/config';

export default defineConfig({
  docsUrl: 'http://host:5200/api-docs.json', // http(s):// 或本地路径，必填
  // docsPath: 'src/api/openapi.json',
  // typesPath: 'src/api/openapi.ts',
  // transform: true,
});
```

```bash
ocapi             # 读取配置执行，产物自动登记 .gitignore
ocapi --force     # 无视缓存强制重跑
ocapi --docs-url http://host:5200/api-docs.json --no-transform
ocapi --help
```

| 参数 | 说明 |
| --- | --- |
| `--docs-url <v>` | 覆盖配置文件 docsUrl |
| `--docs-path <v>` | 覆盖 json 输出路径（默认 `src/api/openapi.json`） |
| `--types-path <v>` | 覆盖类型输出路径（默认 `src/api/openapi.ts`） |
| `--no-transform` | 关闭 transform |
| `--force` | 无视缓存强制重跑 |
| `-h, --help` | 打印用法 |

优先级：命令行参数 > 配置文件 > 默认值；无配置文件时必须用 `--docs-url`。错误退出码 1。

## 运行时客户端

生成的接口文档与类型就位后，应用侧用工厂创建客户端（业务拦截器——token 注入、错误提示、登录跳转——留在应用侧）：

```ts
// src/api/index.ts
import { createOpenAPIClient, OverwriteOperationMethods, GetClientResponse } from 'umi-plugin-openapi-client-axios/client';
import definition from './openapi.json';
import type { OperationMethods, PathsDictionary } from './openapi';
import type { OpenAPIClient } from 'openapi-client-axios';

const client = createOpenAPIClient(definition as any, {
  server: { url: `${BASE_URL}api/v2` },        // withServer
  withResponse: false,                          // 调用直接返回 data（默认 true 返回完整 AxiosResponse）
  // baseURLVariables: {},
  // axiosConfigDefaults: { adapter: 'fetch' },
  requestInterceptors: [(config) => {
    config.headers.set('Authorization', getToken());
    return config;
  }],
  // responseInterceptors: [{ onFulfilled, onRejected }],  // 自定义处理器始终收到完整 AxiosResponse
});

type Client = OpenAPIClient<OverwriteOperationMethods<OperationMethods>, PathsDictionary>;
export const api = client as unknown as Client;

// 调用：operationId 即方法名
const data = await api.pets_get({ page: 1 });

// 返回类型工具
type PetsGetResponse = GetClientResponse<OperationMethods, 'pets_get'>;
```

`createOpenAPIClient` 选项说明：

| 选项 | 说明 |
| --- | --- |
| `server` | 传给 `withServer`（`{ url, description?, variables? }`） |
| `baseURLVariables` | 传给 `OpenAPIClientAxios` 构造参数 |
| `axiosConfigDefaults` | axios 默认配置（如 Tauri 场景 `{ adapter: 'fetch' }`） |
| `withResponse` | `false` 时调用直接返回 `data`（解包在拦截器链末尾一次完成） |
| `requestInterceptors` | 请求拦截器数组 |
| `responseInterceptors` | 响应拦截器数组（`{ onFulfilled?, onRejected? }`） |

## 设计边界

- 不生成应用侧 `src/api/index.ts` 整文件（业务耦合重），只提供工厂
- 不内置 token / 错误提示 / 登录跳转等业务逻辑
- 不做 json watch 热更新（更新文档跑一次强制刷新即可）
- 单配置单文档（多文档数组形态暂不支持）
