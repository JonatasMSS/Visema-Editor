import test from 'node:test';
import assert from 'node:assert/strict';
import {donePercent} from './percent.js';

test('só mostra 100% concluído quando tudo está concluído', () => {
  assert.equal(donePercent(2130, 2131), 99);
  assert.equal(donePercent(2131, 2131), 100);
});

test('o que falta só mostra 0% quando tudo está concluído', () => {
  assert.equal(100 - donePercent(2130, 2131), 1);
  assert.equal(100 - donePercent(2131, 2131), 0);
});

test('não erra o arredondamento por ponto flutuante', () => {
  assert.equal(donePercent(7, 100), 7);
  assert.equal(donePercent(0, 0), 0);
});
