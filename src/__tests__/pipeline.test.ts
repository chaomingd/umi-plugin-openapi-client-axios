import fs from 'fs';
import os from 'os';
import { dirname, join } from 'path';
import { runPipeline } from '../pipeline';

let root: string;
const realFetch = globalThis.fetch;
beforeEach(() => {
  root = fs.mkdtempSync(join(os.tmpdir(), 'pipe-'));
});
afterEach(() => {
  fs.rmSync(root, { recursive: true, force: true });
  globalThis.fetch = realFetch;
});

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

it('本地源：生成 docs + types，types 含拼装结构', async () => {
  const source = join(root, 'docs.json');
  fs.writeFileSync(source, JSON.stringify(makeDoc()));
  const docsPath = join(root, 'src/api/openapi.json');
  const typesPath = join(root, 'src/api/openapi.ts');
  const result = await runPipeline({ docsUrl: source, docsPath, typesPath });
  expect(result.docsWritten).toBe(true);
  expect(result.typesWritten).toBe(true);
  expect(result.typesSkipped).toBe(false);
  const types = fs.readFileSync(typesPath, 'utf8');
  expect(types).toContain("} from 'openapi-client-axios'");
  expect(types).toContain('export interface OperationMethods');
  expect(types).toContain('export type Client = OpenAPIClient<OperationMethods, PathsDictionary>');
  expect(types).toContain('export type Pet = Components.Schemas.Pet;');
});

it('未变化时跳过 typegen', async () => {
  const source = join(root, 'docs.json');
  fs.writeFileSync(source, JSON.stringify(makeDoc()));
  const options = {
    docsUrl: source,
    docsPath: join(root, 'src/api/openapi.json'),
    typesPath: join(root, 'src/api/openapi.ts'),
  };
  await runPipeline(options);
  const second = await runPipeline(options);
  expect(second.docsWritten).toBe(false);
  expect(second.typesSkipped).toBe(true);
  expect(second.typesWritten).toBe(false);
});

it('force 强制重跑 typegen', async () => {
  const source = join(root, 'docs.json');
  fs.writeFileSync(source, JSON.stringify(makeDoc()));
  const options = {
    docsUrl: source,
    docsPath: join(root, 'src/api/openapi.json'),
    typesPath: join(root, 'src/api/openapi.ts'),
  };
  await runPipeline(options);
  fs.rmSync(options.typesPath);
  const result = await runPipeline({ ...options, force: true });
  expect(result.typesSkipped).toBe(false);
  expect(result.typesWritten).toBe(true);
});

it('typesPath 缺失但 docs 未变时仍重建 types', async () => {
  const source = join(root, 'docs.json');
  fs.writeFileSync(source, JSON.stringify(makeDoc()));
  const options = {
    docsUrl: source,
    docsPath: join(root, 'src/api/openapi.json'),
    typesPath: join(root, 'src/api/openapi.ts'),
  };
  await runPipeline(options);
  fs.rmSync(options.typesPath);
  const result = await runPipeline(options);
  expect(result.typesSkipped).toBe(false);
  expect(result.typesWritten).toBe(true);
});

it('非法 json 抛错且不覆盖本地文件', async () => {
  const source = join(root, 'docs.json');
  fs.writeFileSync(source, 'not-json{{{');
  const docsPath = join(root, 'src/api/openapi.json');
  fs.mkdirSync(dirname(docsPath), { recursive: true });
  fs.writeFileSync(docsPath, '{"old": true}');
  await expect(
    runPipeline({ docsUrl: source, docsPath, typesPath: join(root, 't.ts') }),
  ).rejects.toThrow();
  expect(fs.readFileSync(docsPath, 'utf8')).toBe('{"old": true}');
});

it('远端 docsUrl 走 fetch', async () => {
  const fetchMock = jest.fn(async () => ({
    ok: true,
    status: 200,
    statusText: 'OK',
    text: async () => JSON.stringify(makeDoc()),
  }));
  globalThis.fetch = fetchMock as unknown as typeof fetch;
  const result = await runPipeline({
    docsUrl: 'http://example.com/api-docs.json',
    docsPath: join(root, 'src/api/openapi.json'),
    typesPath: join(root, 'src/api/openapi.ts'),
  });
  expect(fetchMock).toHaveBeenCalledTimes(1);
  expect(result.docsWritten).toBe(true);
});

it('远端下载失败抛错', async () => {
  globalThis.fetch = jest.fn(async () => ({
    ok: false,
    status: 404,
    statusText: 'Not Found',
  })) as unknown as typeof fetch;
  await expect(
    runPipeline({
      docsUrl: 'http://example.com/api-docs.json',
      docsPath: join(root, 'src/api/openapi.json'),
      typesPath: join(root, 't.ts'),
    }),
  ).rejects.toThrow(/404/);
});
