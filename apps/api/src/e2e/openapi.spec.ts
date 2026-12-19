import { Test } from '@nestjs/testing';
import { DocumentBuilder, OpenAPIObject, SwaggerModule } from '@nestjs/swagger';
import { AppModule } from '../app.module';
import { configureApp } from '../app.setup';

/**
 * The OpenAPI document is a deliverable. This suite fails when a route is added without proper documentation:
 * auth (Bearer), 401/403/404 where they can happen, request and response schemas, and examples on inputs.
 */
type Operation = { summary?: string; description?: string; tags?: string[]; security?: unknown[]; parameters?: { name: string; in: string }[]; requestBody?: { content: Record<string, { schema: { $ref?: string } }> }; responses: Record<string, { description?: string; content?: Record<string, { schema?: unknown }> }> };

let doc: OpenAPIObject;
const ops: { method: string; path: string; op: Operation }[] = [];

beforeAll(async () => {
  const mod = await Test.createTestingModule({ imports: [AppModule] }).compile();
  const app = mod.createNestApplication();
  configureApp(app);
  await app.init();
  doc = SwaggerModule.createDocument(app, new DocumentBuilder().setTitle('t').setVersion('1').addBearerAuth().build());
  for (const [path, item] of Object.entries(doc.paths)) for (const [method, op] of Object.entries(item as Record<string, Operation>)) ops.push({ method: method.toUpperCase(), path, op });
  await app.close();
});

const PUBLIC = new Set(['POST /auth/login', 'GET /health']);
const key = (o: { method: string; path: string }) => `${o.method} ${o.path}`;
const authenticated = () => ops.filter((o) => !PUBLIC.has(key(o)));

describe('OpenAPI document', () => {
  it('documents every route of the BFF', () => {
    expect(ops.map(key).sort()).toEqual([
      'GET /auth/me',
      'GET /contracts/{code}/timeline',
      'GET /exceptions',
      'GET /exceptions/{id}',
      'GET /exceptions/{id}/draft',
      'GET /exceptions/{id}/draft/stream',
      'GET /health',
      'POST /auth/login',
      'POST /contracts/{code}/ask',
      'POST /exceptions/{id}/decision',
      'POST /exceptions/{id}/draft/approve',
    ]);
  });

  it('every operation has a summary and a tag', () => {
    for (const o of ops) {
      expect({ route: key(o), summary: !!o.op.summary }).toEqual({ route: key(o), summary: true });
      expect({ route: key(o), tags: (o.op.tags ?? []).length > 0 }).toEqual({ route: key(o), tags: true });
    }
  });

  it('declares Bearer auth on every protected route and none on the public ones', () => {
    expect(doc.components?.securitySchemes).toMatchObject({ bearer: { type: 'http', scheme: 'bearer' } });
    for (const o of authenticated()) expect({ route: key(o), secured: (o.op.security ?? []).length > 0 }).toEqual({ route: key(o), secured: true });
    for (const o of ops.filter((x) => PUBLIC.has(key(x)))) expect(o.op.security ?? []).toEqual([]);
  });

  it('401 on every protected route (documented token failure)', () => {
    for (const o of authenticated()) expect({ route: key(o), has401: '401' in o.op.responses }).toEqual({ route: key(o), has401: true });
    expect('401' in ops.find((o) => key(o) === 'POST /auth/login')!.op.responses).toBe(true); // bad credentials
  });

  it('403 on every route whose role is checked (everything protected except /auth/me)', () => {
    for (const o of authenticated().filter((x) => key(x) !== 'GET /auth/me')) expect({ route: key(o), has403: '403' in o.op.responses }).toEqual({ route: key(o), has403: true });
  });

  it('404 on every route that addresses a resource by id or code (tenant-scoped lookup)', () => {
    for (const o of ops.filter((x) => x.path.includes('{'))) expect({ route: key(o), has404: '404' in o.op.responses }).toEqual({ route: key(o), has404: true });
  });

  it('documents the domain error codes: 409 and 422 on decisions, 409 on draft approval, 503 on Q&A', () => {
    const r = (k: string) => ops.find((o) => key(o) === k)!.op.responses;
    expect(Object.keys(r('POST /exceptions/{id}/decision'))).toEqual(expect.arrayContaining(['200', '401', '403', '404', '409', '422']));
    expect(Object.keys(r('POST /exceptions/{id}/draft/approve'))).toEqual(expect.arrayContaining(['403', '404', '409']));
    expect('503' in r('POST /contracts/{code}/ask')).toBe(true);
  });

  it('every success response declares a schema (except the SSE stream, which is text/event-stream)', () => {
    for (const o of ops) {
      const ok = Object.entries(o.op.responses).find(([c]) => /^2/.test(c))!;
      const sse = key(o) === 'GET /exceptions/{id}/draft/stream';
      const hasContent = !!ok[1].content && Object.keys(ok[1].content).length > 0;
      expect({ route: key(o), documented: sse ? true : hasContent }).toEqual({ route: key(o), documented: true });
    }
    expect(Object.keys(ops.find((o) => key(o) === 'GET /exceptions/{id}/draft/stream')!.op.responses['200'].content ?? {})).toContain('text/event-stream');
  });

  it('every POST with a body references a request schema, and its fields carry examples', () => {
    const schemas = doc.components!.schemas as Record<string, { properties?: Record<string, { example?: unknown; enum?: unknown[]; type?: string }> }>;
    const posts = ops.filter((o) => o.method === 'POST' && o.op.requestBody);
    expect(posts).toHaveLength(4);
    for (const o of posts) {
      const ref = Object.values(o.op.requestBody!.content)[0].schema.$ref!;
      const schema = schemas[ref.split('/').pop()!];
      expect({ route: key(o), schema: !!schema }).toEqual({ route: key(o), schema: true });
      for (const [name, prop] of Object.entries(schema.properties ?? {}))
        expect({ route: key(o), field: name, example: prop.example !== undefined || prop.enum !== undefined }).toEqual({ route: key(o), field: name, example: true });
    }
  });

  it('documents the listing filters as query parameters with examples', () => {
    const params = ops.find((o) => key(o) === 'GET /exceptions')!.op.parameters!.filter((p) => p.in === 'query').map((p) => p.name);
    expect(params).toEqual(expect.arrayContaining(['page', 'pageSize', 'status', 'severity', 'category', 'ruleCode', 'contractCode']));
  });

  it('exposes response schemas for the main payloads', () => {
    expect(Object.keys(doc.components!.schemas!)).toEqual(expect.arrayContaining(['LoginResponseDto', 'PagedExceptionsDto', 'ExceptionDetailDto', 'ContractTimelineDto', 'DecisionResultDto', 'AskResponseDto', 'DraftDto']));
  });
});
