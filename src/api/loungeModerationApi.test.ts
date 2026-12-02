import assert from 'node:assert/strict';
import test from 'node:test';
import {availableActions,reasonLabel} from './loungeModerationApi';

const report=(resolution:'ACTIONED'|'DISMISSED'|null)=>({reason:'SPAM' as const,createdAt:'2026-12-02T00:00:00Z',resolution,resolvedAt:null});

test('actions follow the entry state', () => {
  assert.deepEqual(availableActions({state:'PUBLIC',restorable:false,reports:[report(null)]}),['HIDE','DISMISS','DELETE','PURGE']);
  assert.deepEqual(availableActions({state:'PUBLIC',restorable:false,reports:[report('DISMISSED')]}),['HIDE','DELETE','PURGE']);
  assert.deepEqual(availableActions({state:'HIDDEN',restorable:false,reports:[]}),['UNHIDE','DELETE','PURGE']);
  assert.deepEqual(availableActions({state:'DELETED',restorable:true,reports:[]}),['RESTORE','PURGE']);
  assert.deepEqual(availableActions({state:'DELETED',restorable:false,reports:[]}),['PURGE']);
  assert.deepEqual(availableActions({state:'PURGED',restorable:false,reports:[]}),[]);
});

test('reason labels reuse the report form wording', () => {
  assert.equal(reasonLabel('INAPPROPRIATE_PHOTO'),'사진이 부적절해요');
  assert.equal(reasonLabel('UNKNOWN'),'UNKNOWN');
});
