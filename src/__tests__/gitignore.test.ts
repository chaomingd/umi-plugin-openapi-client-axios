import fs from 'fs';
import os from 'os';
import { join } from 'path';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { ensureGitignored } from '../gitignore';

let root: string;
beforeEach(() => {
  root = fs.mkdtempSync(join(os.tmpdir(), 'ogi-'));
});
afterEach(() => {
  fs.rmSync(root, { recursive: true, force: true });
});

it('追加缺失条目', () => {
  fs.writeFileSync(join(root, '.gitignore'), 'node_modules\n');
  const missing = ensureGitignored(root, [
    join(root, 'src/api/openapi.json'),
    join(root, 'src/api/openapi.ts'),
  ]);
  expect(missing).toHaveLength(2);
  const content = fs.readFileSync(join(root, '.gitignore'), 'utf8');
  expect(content).toContain('src/api/openapi.json');
  expect(content).toContain('src/api/openapi.ts');
  expect(content).toContain('umi-plugin-openapi-client-axios');
});

it('已登记（含父目录登记）则跳过', () => {
  fs.writeFileSync(join(root, '.gitignore'), 'src/api\n');
  const missing = ensureGitignored(root, [join(root, 'src/api/openapi.json')]);
  expect(missing).toHaveLength(0);
  expect(fs.readFileSync(join(root, '.gitignore'), 'utf8')).toBe('src/api\n');
});

it('无 .gitignore 不创建文件', () => {
  const missing = ensureGitignored(root, [join(root, 'src/api/openapi.json')]);
  expect(missing).toHaveLength(0);
  expect(fs.existsSync(join(root, '.gitignore'))).toBe(false);
});
