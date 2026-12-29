const HTTP_METHODS = ['get', 'put', 'post', 'delete', 'options', 'head', 'patch', 'trace'] as const;

// 移植自 utest-pro-agent/scripts/transform-operation.js，行为保持一致
export function pathToOperationId(path: string) {
  let id = path.replace('.json', '').replace(/[/-]/g, '_').replace(/[{}]/g, '');
  if (id.startsWith('_')) {
    id = id.substring(1);
  }
  return id;
}

function cleanExamples(obj: unknown) {
  if (typeof obj !== 'object' || obj === null) return;
  for (const key in obj as Record<string, unknown>) {
    if (key === 'examples') {
      delete (obj as Record<string, unknown>)[key];
    } else {
      cleanExamples((obj as Record<string, unknown>)[key]);
    }
  }
}

export function transformDocument(doc: any) {
  cleanExamples(doc);
  const paths = doc.paths;
  if (!paths) return doc;
  for (const path in paths) {
    if (!Object.prototype.hasOwnProperty.call(paths, path)) continue;
    const methods = paths[path];
    const pathParameters = methods.parameters || [];
    for (const method of HTTP_METHODS) {
      if (!Object.prototype.hasOwnProperty.call(methods, method)) continue;
      const operation = methods[method];
      operation.operationId = `${pathToOperationId(path)}_${method}`;
      // typegen 只读 operation 级 parameters，path 级需下沉
      if (pathParameters.length) {
        const resolveParameter = (parameter: any) =>
          parameter.$ref?.startsWith('#/components/parameters/')
            ? doc.components?.parameters?.[parameter.$ref.split('/').pop()] || parameter
            : parameter;
        const parameters = (operation.parameters || []).map(resolveParameter);
        const parameterKey = (parameter: any) => `${parameter.in}:${parameter.name}`;
        const keys = new Set(parameters.map(parameterKey));
        operation.parameters = [
          ...pathParameters
            .map(resolveParameter)
            .filter((parameter: any) => !keys.has(parameterKey(parameter))),
          ...parameters,
        ];
      }
    }
  }
  return doc;
}
