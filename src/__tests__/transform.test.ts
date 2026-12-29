import { pathToOperationId, transformDocument } from '../transform';

// 返回 any：transformDocument 会在 doc 上动态写入 operationId/parameters，
// 窄字面量类型会让断言报 TS2339
function makeDoc(): any {
  return {
    openapi: '3.0.0',
    info: { title: 't', version: '1' },
    paths: {
      '/pets/{petId}.json': {
        parameters: [{ $ref: '#/components/parameters/PageParam' }],
        get: {
          responses: { 200: { description: 'ok' } },
        },
        post: {
          parameters: [{ name: 'PageParam', in: 'query', schema: { type: 'integer' } }],
          responses: {
            200: {
              description: 'ok',
              content: {
                'application/json': {
                  schema: { type: 'object' },
                  examples: { demo: { value: { a: 1 } } },
                },
              },
            },
          },
        },
      },
    },
    components: {
      parameters: {
        PageParam: { name: 'page', in: 'query', schema: { type: 'integer' } },
      },
    },
  };
}

describe('pathToOperationId', () => {
  it('斜杠/连字符转下划线、去花括号、去 .json 后缀、去首下划线', () => {
    expect(pathToOperationId('/pets/{petId}.json')).toBe('pets_petId');
    expect(pathToOperationId('/a-b/{c}/')).toBe('a_b_c_');
  });
});

describe('transformDocument', () => {
  it('重写 operationId 为 path_method', () => {
    const doc = makeDoc();
    transformDocument(doc);
    expect(doc.paths['/pets/{petId}.json'].get.operationId).toBe('pets_petId_get');
    expect(doc.paths['/pets/{petId}.json'].post.operationId).toBe('pets_petId_post');
  });

  it('path 级参数下沉并解析 $ref', () => {
    const doc = makeDoc();
    transformDocument(doc);
    const params = doc.paths['/pets/{petId}.json'].get.parameters;
    expect(params).toHaveLength(1);
    expect(params[0].name).toBe('page');
    expect(params[0].in).toBe('query');
  });

  it('operation 与 path 级参数按 in:name 去重，path 级在前', () => {
    const doc = makeDoc();
    transformDocument(doc);
    const params = doc.paths['/pets/{petId}.json'].post.parameters;
    // 源脚本按解析后的 in:name 去重：path 级 $ref 解析为 name=page，
    // operation 级 name=PageParam 未解析，二者 key 不同故都保留
    expect(params).toHaveLength(2);
    expect(params[0].name).toBe('page');
    expect(params[1].name).toBe('PageParam');
  });

  it('递归删除 examples', () => {
    const doc = makeDoc();
    transformDocument(doc);
    expect(JSON.stringify(doc)).not.toContain('examples');
  });

  it('无 paths 时原样返回不抛错', () => {
    const doc = { openapi: '3.0.0', info: { title: 't', version: '1' } };
    expect(transformDocument(doc)).toBe(doc);
  });

  it('对已转换文档幂等', () => {
    const once = transformDocument(makeDoc());
    expect(transformDocument(structuredClone(once))).toEqual(once);
  });
});
