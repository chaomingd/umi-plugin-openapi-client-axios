import fs from 'fs';
import { dirname } from 'path';
import { transformDocument } from './transform';
import { generateOpenapiTypes } from './typegen';

export interface PipelineOptions {
  /** http(s):// 远端地址，或本地文件路径 */
  docsUrl: string;
  /** 转换后 json 输出路径（绝对） */
  docsPath: string;
  /** 类型文件输出路径（绝对） */
  typesPath: string;
  /** 默认 true */
  transform?: boolean;
  /** 无视缓存强制重跑 */
  force?: boolean;
}

export interface PipelineResult {
  docsWritten: boolean;
  typesWritten: boolean;
  typesSkipped: boolean;
}

async function download(url: string) {
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`下载失败：${res.status} ${res.statusText} (${url})`);
  }
  return res.text();
}

export async function runPipeline(options: PipelineOptions): Promise<PipelineResult> {
  const { docsUrl, docsPath, typesPath, transform = true, force = false } = options;

  const sourceText = /^https?:\/\//.test(docsUrl)
    ? await download(docsUrl)
    : fs.readFileSync(docsUrl, 'utf8');
  // 先校验合法性再写盘，避免把坏内容覆盖到本地
  JSON.parse(sourceText);

  const processed = transform
    ? JSON.stringify(transformDocument(JSON.parse(sourceText)), null, 2)
    : sourceText;

  const existingDocs = fs.existsSync(docsPath) ? fs.readFileSync(docsPath, 'utf8') : null;
  const docsWritten = existingDocs !== processed;
  if (docsWritten) {
    fs.mkdirSync(dirname(docsPath), { recursive: true });
    fs.writeFileSync(docsPath, processed);
  }

  if (!force && !docsWritten && fs.existsSync(typesPath)) {
    return { docsWritten, typesWritten: false, typesSkipped: true };
  }

  const types = await generateOpenapiTypes(JSON.parse(processed));
  const existingTypes = fs.existsSync(typesPath) ? fs.readFileSync(typesPath, 'utf8') : null;
  const typesWritten = existingTypes !== types;
  if (typesWritten) {
    fs.mkdirSync(dirname(typesPath), { recursive: true });
    fs.writeFileSync(typesPath, types);
  }
  return { docsWritten, typesWritten, typesSkipped: false };
}
