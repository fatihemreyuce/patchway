import assert from 'node:assert/strict';
import { test } from 'node:test';
import { toplam } from './sepet.js';

test('adet toplama katılır', () => {
  assert.equal(toplam([{ fiyat: 10, adet: 3 }]), 36);
});
