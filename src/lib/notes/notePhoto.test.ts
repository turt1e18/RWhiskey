import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkPick, fitSize, moveEarlier, parsePhotos, photoFailure } from './notePhoto';

const photo = (over: Record<string, unknown> = {}) => ({ id: '0f8fad5b-d9cb-469f-a165-70867728950e', thumbUrl: 'https://r2.example/t.jpg?X-Amz-Signature=1',
  fullUrl: 'https://r2.example/f.jpg?X-Amz-Signature=2', width: 1600, height: 1200, ...over });

test('F-01 긴 변을 1600/480에 맞추고 작은 사진은 키우지 않는다', () => {
  assert.deepEqual(fitSize(4032, 3024), { width: 1600, height: 1200 });
  assert.deepEqual(fitSize(3024, 4032), { width: 1200, height: 1600 });
  assert.deepEqual(fitSize(4032, 3024, 480), { width: 480, height: 360 });
  assert.deepEqual(fitSize(800, 600), { width: 800, height: 600 });
  assert.deepEqual(fitSize(5000, 1), { width: 1600, height: 1 });
});

test('F-02 고른 파일은 형식·크기·남은 장수를 먼저 확인한다', () => {
  const jpg = { type: 'image/jpeg', size: 3_000_000, name: 'a.jpg' };
  assert.equal(checkPick(jpg, 3), null);
  assert.equal(checkPick({ type: 'image/heic', size: 1, name: 'b.heic' }, 1), null);
  assert.equal(checkPick({ type: '', size: 1, name: 'c.JPG' }, 1), null);
  assert.match(checkPick(jpg, 0)!, /3장까지/);
  assert.match(checkPick({ type: 'application/pdf', size: 1, name: 'x.pdf' }, 3)!, /사진 파일/);
  assert.match(checkPick({ type: 'text/plain', size: 1, name: 'x.jpg.txt' }, 3)!, /사진 파일/);
  assert.match(checkPick({ ...jpg, size: 20 * 1024 * 1024 + 1 }, 3)!, /20MB/);
});

test('F-03 서버 사진 목록은 모양이 맞는 것만 남긴다', () => {
  assert.deepEqual(parsePhotos([photo()]), [photo()]);
  assert.deepEqual(parsePhotos(undefined), []);
  assert.deepEqual(parsePhotos('x'), []);
  assert.deepEqual(parsePhotos([photo({ fullUrl: 'http://r2.example/f.jpg' }), photo({ id: '' }), photo({ width: 0 }),
    photo({ thumbUrl: 'javascript:alert(1)' }), photo({ thumbUrl: 'https://u:p@r2.example/t.jpg' }), null]), []);
  assert.equal(parsePhotos([photo(), photo(), photo(), photo()]).length, 3);
});

test('F-04 서버 오류 코드를 한국어 안내로 바꾸고 모르는 코드는 기본 문구', () => {
  assert.match(photoFailure(409, 'PHOTO_ENTRY_LIMIT'), /3장까지/);
  assert.match(photoFailure(429, 'PHOTO_DAILY_LIMIT'), /내일/);
  assert.match(photoFailure(400, 'PHOTO_FORMAT'), /열 수 없어요/);
  assert.match(photoFailure(413, 'PHOTO_TOO_LARGE'), /너무 커요/);
  assert.match(photoFailure(503, 'PHOTO_STORAGE_UNAVAILABLE'), /저장소/);
  assert.match(photoFailure(null, null), /연결이 끊겨/);
  assert.match(photoFailure(401, null), /로그인/);
  assert.match(photoFailure(404, null), /기록을 찾지/);
  assert.match(photoFailure(500, 'WHATEVER'), /잠시 뒤/);
});

test('사진을 한 칸 앞으로 옮긴다', () => {
  assert.deepEqual(moveEarlier(['a', 'b', 'c'], 2), ['a', 'c', 'b']);
  assert.deepEqual(moveEarlier(['a', 'b'], 0), ['a', 'b']);
  assert.deepEqual(moveEarlier(['a'], 5), ['a']);
});
