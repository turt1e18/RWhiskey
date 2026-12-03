import { test } from 'node:test';
import assert from 'node:assert/strict';
import { redact, scrubEvent, scrubBreadcrumb } from './sentry';

test('redact removes query, ids and emails', () => {
  assert.equal(redact('https://turt1e18.work/notes/123/edit?token=abc#x'), 'https://turt1e18.work/notes/:id/edit');
  assert.equal(redact('/admin/contributions/9f1c2b3a-1111-2222-3333-444455556666'), '/admin/contributions/:id');
  assert.equal(redact('failed for kim.a@example.com at /api/notes/42'), 'failed for ***@*** at /api/notes/:id');
  assert.equal(redact('Cannot read properties of undefined'), 'Cannot read properties of undefined');
});

test('scrubEvent keeps only redacted url/method/user-agent and drops user and request data', () => {
  const out = scrubEvent({
    type: undefined,
    message: 'x',
    user: { email: 'a@b.co', ip_address: '1.2.3.4' },
    request: { url: 'https://turt1e18.work/notes/7?q=1', method: 'GET', cookies: { s: '1' }, headers: { 'User-Agent': 'UA/1', Cookie: 's=1', Referer: 'https://x/notes/1?t=1' }, data: '{"pw":"x"}', query_string: 'q=1' },
    exception: { values: [{ type: 'Error', value: 'bad id 55 for me@x.io /notes/55' }] },
    breadcrumbs: [{ category: 'console', message: 'secret' }, { category: 'fetch', data: { url: '/api/notes/9?x=1', status_code: 500 } }],
  } as never, {})!;
  assert.equal(out.user, undefined);
  assert.deepEqual(out.request, { url: 'https://turt1e18.work/notes/:id', method: 'GET', headers: { 'User-Agent': 'UA/1' } });
  assert.equal(out.exception!.values![0].value, 'bad id 55 for ***@*** /notes/:id');
  assert.deepEqual(out.breadcrumbs, [{ category: 'fetch', message: undefined, data: { url: '/api/notes/:id', status_code: 500 } }]);
});

test('expected failures are not sent, server errors are', () => {
  const apiError = (status: number) => Object.assign(new Error('x'), { name: 'ApiResponseError', status });
  assert.equal(scrubEvent({ type: undefined } as never, { originalException: apiError(401) }), null);
  assert.equal(scrubEvent({ type: undefined } as never, { originalException: apiError(429) }), null);
  assert.equal(scrubEvent({ type: undefined } as never, { originalException: Object.assign(new Error('a'), { name: 'AbortError' }) }), null);
  assert.notEqual(scrubEvent({ type: undefined } as never, { originalException: apiError(503) }), null);
  assert.notEqual(scrubEvent({ type: undefined } as never, { originalException: new TypeError('boom') }), null);
});

test('console breadcrumbs are dropped', () => {
  assert.equal(scrubBreadcrumb({ category: 'console', message: 'pw=1' }), null);
});
