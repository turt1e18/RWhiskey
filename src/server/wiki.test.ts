import test from "node:test";
import assert from "node:assert/strict";
import { isOperator } from "./wiki";

process.env.API_BASE_URL = "http://be.test";
const me = (body: unknown, status = 200) => (async (url: string | URL | Request, init?: RequestInit) => {
  assert.equal(String(url), "http://be.test/api/auth/me");
  assert.equal(new Headers(init?.headers).get("Cookie"), "SESSION=abc");
  return new Response(JSON.stringify(body), { status });
}) as typeof fetch;

test("U-4 only a BE-confirmed operator may revalidate", async () => {
  assert.equal(await isOperator(null, me({ operator: true })), false);                  // no cookie: BE not even asked
  assert.equal(await isOperator("SESSION=abc", me({ authenticated: true, operator: false })), false);
  assert.equal(await isOperator("SESSION=abc", me({ authenticated: false }, 401)), false);
  assert.equal(await isOperator("SESSION=abc", (async () => { throw new Error("down"); }) as typeof fetch), false);
  assert.equal(await isOperator("SESSION=abc", me({ authenticated: true, operator: true })), true);
});
