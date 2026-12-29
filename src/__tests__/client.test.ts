import { createOpenAPIClient } from '../client';

const definition = {
  openapi: '3.0.0',
  info: { title: 'test', version: '1.0.0' },
  servers: [{ url: 'http://localhost' }],
  paths: {
    '/ping': {
      get: {
        operationId: 'ping',
        responses: { 200: { description: 'ok' } },
      },
    },
  },
};

describe('createOpenAPIClient', () => {
  it('registers response unwrapper when withResponse=false without custom interceptors', () => {
    const client = createOpenAPIClient(definition, { withResponse: false });
    const handlers = (client as any).interceptors.response.handlers;
    expect(handlers.length).toBeGreaterThanOrEqual(1);
  });

  it('withResponse=true and no custom interceptors attaches no response handler', () => {
    const client = createOpenAPIClient(definition, { withResponse: true });
    const handlers = (client as any).interceptors.response.handlers;
    expect(handlers.length).toBe(0);
  });

  it('unwraps per interceptor when custom interceptors present', () => {
    const client = createOpenAPIClient(definition, {
      withResponse: false,
      responseInterceptors: [{ onFulfilled: (res) => res }],
    });
    const handlers = (client as any).interceptors.response.handlers;
    expect(handlers.length).toBe(1);
    expect(handlers[0].fulfilled({ data: { ok: true } })).toEqual({ ok: true });
  });
});
