import test from 'node:test';
import assert from 'node:assert/strict';
import {selectionAfterFilter} from './library.js';

const items = [{id: 'segmento_01001'}, {id: 'segmento_01002'}];

test('mantém o clipe aberto quando ele está na lista filtrada', () => {
  assert.equal(selectionAfterFilter({items, open: 'segmento_01002', dirty: false}), 'segmento_01002');
});

test('abre o primeiro clipe da lista quando o aberto é de outra pessoa', () => {
  assert.equal(selectionAfterFilter({items, open: 'segmento_00001', dirty: false}), 'segmento_01001');
});

test('fecha o clipe de outra pessoa quando a lista filtrada está vazia', () => {
  assert.equal(selectionAfterFilter({items: [], open: 'segmento_00001', dirty: false}), null);
});

test('mantém o clipe com alterações não salvas', () => {
  assert.equal(selectionAfterFilter({items: [], open: 'segmento_00001', dirty: true}), 'segmento_00001');
  assert.equal(selectionAfterFilter({items, open: 'segmento_00001', dirty: true}), 'segmento_00001');
});
