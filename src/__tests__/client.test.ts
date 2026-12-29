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
  it('withResponse=false and no custom interceptors registers the bare unwrapper', () => {
    const client = createOpenAPIClient(definition, { withResponse: false });
    const handlers = (client as any).interceptors.response.handlers;
    expect(handlers.length).toBe(1);
    expect(handlers[0].fulfilled({ data: { ok: true } })).toEqual({ ok: true });
  });

  it('withResponse=true and no custom interceptors attaches no response handler', () => {
    const client = createOpenAPIClient(definition, { withResponse: true });
    const handlers = (client as any).interceptors.response.handlers;
    expect(handlers.length).toBe(0);
  });

  it('withResponse=false with 1 custom interceptor keeps handler untouched + trailing unwrap', () => {
    const client = createOpenAPIClient(definition, {
      withResponse: false,
      responseInterceptors: [{ onFulfilled: (res) => res }],
    });
    const handlers = (client as any).interceptors.response.handlers;
    expect(handlers.length).toBe(2);
    // custom handler receives the full AxiosResponse, unwrap happens once at the end
    const afterCustom = handlers[0].fulfilled({ data: { ok: true } });
    expect(afterCustom).toEqual({ data: { ok: true } });
    expect(handlers[1].fulfilled(afterCustom)).toEqual({ ok: true });
  });

  it('withResponse=false with 2 custom interceptors unwraps exactly once', () => {
    const client = createOpenAPIClient(definition, {
      withResponse: false,
      responseInterceptors: [
        { onFulfilled: (res) => res },
        { onFulfilled: (res) => res },
      ],
    });
    const handlers = (client as any).interceptors.response.handlers;
    expect(handlers.length).toBe(3);
    // walk the chain manually: each custom handler gets an AxiosResponse, unwrap only at the end
    const step1 = handlers[0].fulfilled({ data: { ok: true } });
    expect(step1).toEqual({ data: { ok: true } });
    const step2 = handlers[1].fulfilled(step1);
    expect(step2).toEqual({ data: { ok: true } });
    expect(handlers[2].fulfilled(step2)).toEqual({ ok: true });
  });
});
