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
