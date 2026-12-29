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
  return [clientImports, schemaTypes, operationTypings, rootLevelAliases]
    .filter(Boolean)
    .join('\n\n');
}
