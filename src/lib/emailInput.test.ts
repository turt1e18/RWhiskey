import { test } from 'node:test';
import assert from 'node:assert/strict';
import { emailInputProblem } from './emailInput';

test('accepts ordinary addresses, including surrounding spaces', () => {
  for (const ok of ['a@b.co', ' name.kim+tag@naver.com ', 'x@mail.example.co.kr']) assert.equal(emailInputProblem(ok), null);
});

test('rejects blank and malformed input with Korean guidance', () => {
  assert.equal(emailInputProblem('  '), '이메일을 입력해 주세요.');
  for (const bad of ['name', 'name@', 'name@naver', 'name@naver,com', 'na me@naver.com', 'a@@b.com', 'a@b..com', 'a@.com'])
    assert.match(emailInputProblem(bad) ?? '', /형식/, bad);
});
