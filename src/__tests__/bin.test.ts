import { spawnSync } from 'child_process';
import fs from 'fs';
import os from 'os';
import { join } from 'path';
import { parseCliArgs } from '../bin';

const BIN = join(__dirname, '../../bin/openapi-client.js');
// e2e 依赖 dist 构建产物；fresh clone 未 build 时跳过并在 jest 汇总中可见
const maybeE2E = fs.existsSync(BIN) ? describe : describe.skip;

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

maybeE2E('CLI e2e', () => {
  it('配置文件驱动全流程 + 二次运行命中缓存', () => {
    const root = fs.mkdtempSync(join(os.tmpdir(), 'cli-'));
    const source = join(root, 'docs.json');
    fs.writeFileSync(source, JSON.stringify(makeDoc()));
    fs.writeFileSync(
      join(root, 'openapi-client.config.ts'),
      `export default { docsUrl: ${JSON.stringify(source)} };\n`,
    );
    const first = spawnSync('node', [BIN], { cwd: root, encoding: 'utf8', timeout: 30000 });
    expect(first.status).toBe(0);
    expect(first.stdout).toContain('docs updated');
    expect(fs.readFileSync(join(root, 'src/api/openapi.json'), 'utf8')).toContain('pets_get');
    expect(fs.readFileSync(join(root, 'src/api/openapi.ts'), 'utf8')).toContain('export interface OperationMethods');
    const second = spawnSync('node', [BIN], { cwd: root, encoding: 'utf8', timeout: 30000 });
    expect(second.status).toBe(0);
    expect(second.stdout).toContain('types skipped');
    fs.rmSync(root, { recursive: true, force: true });
  });

  it('--docs-url 覆盖且 --force 重跑', () => {
    const root = fs.mkdtempSync(join(os.tmpdir(), 'cli-'));
    const source = join(root, 'docs.json');
    fs.writeFileSync(source, JSON.stringify(makeDoc()));
    const first = spawnSync('node', [BIN, '--docs-url', source], { cwd: root, encoding: 'utf8', timeout: 30000 });
    expect(first.status).toBe(0);
    const second = spawnSync('node', [BIN, '--docs-url', source, '--force'], { cwd: root, encoding: 'utf8', timeout: 30000 });
    expect(second.status).toBe(0);
    expect(second.stdout).toContain('types unchanged'); // force 重跑 typegen，产物一致故不写盘
    fs.rmSync(root, { recursive: true, force: true });
  });

  it('无配置且无 --docs-url → 退出码 1 与 stderr 提示', () => {
    const root = fs.mkdtempSync(join(os.tmpdir(), 'cli-'));
    const run = spawnSync('node', [BIN], { cwd: root, encoding: 'utf8', timeout: 30000 });
    expect(run.status).toBe(1);
    expect(run.stderr).toContain('docsUrl');
    fs.rmSync(root, { recursive: true, force: true });
  });
});
