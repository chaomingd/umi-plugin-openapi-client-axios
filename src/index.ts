import { resolve } from 'path';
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
