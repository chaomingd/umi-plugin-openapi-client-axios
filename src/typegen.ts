import { generateTypesForDocument } from 'openapi-client-axios-typegen';

/**
 * 拼装顺序与 openapicmd `typegen`（client 模式 + type-aliases）一致：
 * clientImports + schemaTypes + clientOperationTypes(含 Client) + rootLevelAliases
 */
export async function generateOpenapiTypes(document: object): Promise<string> {
  const [clientImports, schemaTypes, operationTypings, , rootLevelAliases] =
    await generateTypesForDocument(document as any, {
      transformOperationName: (name: string) => name,
    });
  // 逐字节对齐 openapicmd `typegen` 的 oclif 输出：每段前 this.log('\n' + s)，
  // 其 rootLevelAliases 自带前导 '\n'（即三段间共两个空行），末尾补换行
  return (
    [clientImports, schemaTypes, operationTypings].filter(Boolean).join('\n\n') +
    (rootLevelAliases ? `\n\n\n${rootLevelAliases}` : '') +
    '\n'
  );
}
