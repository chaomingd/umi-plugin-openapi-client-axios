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
    (
      config: InternalAxiosRequestConfig,
    ) => InternalAxiosRequestConfig | Promise<InternalAxiosRequestConfig>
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
  if (!responseInterceptors.length && !withResponse) {
    client.interceptors.response.use(((response: AxiosResponse) => response.data) as any);
  }
  return client as unknown as OpenAPIClient<AnyObject, AnyObject>;
}

export type ExtractPromise<T> = T extends Promise<infer U> ? U : T;

export type OverwriteOperationMethods<T extends object> = {
  [P in keyof T]: T[P] extends (...args: any) => any
    ? (...args: Parameters<T[P]>) => Promise<ExtractPromise<ReturnType<T[P]>>['data']>
    : T[P];
};

export type GetClientResponse<T extends object, K extends keyof T> = ExtractPromise<
  ReturnType<Extract<OverwriteOperationMethods<T>[K], (...args: any) => any>>
>;

export type GetClientRequiredResponse<T extends object, K extends keyof T> = Required<
  GetClientResponse<T, K>
>;
