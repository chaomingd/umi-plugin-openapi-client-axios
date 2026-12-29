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
