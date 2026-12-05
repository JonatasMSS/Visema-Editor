import test from 'node:test';
import assert from 'node:assert/strict';
import {summarize} from './summary.mjs';

const id = (number) => `segmento_${String(number).padStart(5, '0')}`;
const range = (author, from, to) => ({author, from: id(from), to: id(to)});
const now = new Date('2026-12-05T12:00:00.000Z');
const old = '2026-10-01T09:00:00.000Z';

test('conta só os clipes do disco e ignora marcas de clipes que não existem', () => {
  const summary = summarize({
    ids: [id(1), id(2), id(3)],
    done: {[id(1)]: old, [id(7)]: old},
    assignments: [],
    now,
  });
  assert.deepEqual(summary, {
    total: 3, done: 1, remaining: 2, lastWeek: 0, people: [], unassigned: {total: 3, done: 1},
  });
});

test('lista cada pessoa uma vez, ordena por concluídos e desempata pelo nome', () => {
  const summary = summarize({
    ids: Array.from({length: 11}, (_, index) => id(index + 1)),
    done: {
      [id(1)]: '2026-12-05T11:00:00.000Z',
      [id(2)]: old,
      [id(4)]: '2026-12-01T08:00:00.000Z',
      [id(5)]: old,
      [id(7)]: '2026-12-04T00:00:00.000Z',
      [id(9)]: '2026-12-05T10:00:00.000Z',
      [id(50)]: '2026-12-05T10:00:00.000Z',
    },
    assignments: [range('bia', 1, 3), range('ana', 4, 6), range('caio', 7, 8), range('bia', 10, 10), range('davi', 20, 30)],
    now,
  });
  assert.deepEqual(summary, {
    total: 11,
    done: 6,
    remaining: 5,
    lastWeek: 4,
    people: [
      {author: 'ana', total: 3, done: 2, lastWeek: 1},
      {author: 'bia', total: 4, done: 2, lastWeek: 1},
      {author: 'caio', total: 2, done: 1, lastWeek: 1},
      {author: 'davi', total: 0, done: 0, lastWeek: 0},
    ],
    unassigned: {total: 2, done: 1},
  });
});

test('os últimos 7 dias começam exatamente 7 dias antes de agora e terminam agora', () => {
  const marks = {
    [id(1)]: '2026-11-28T12:00:00.000Z',
    [id(2)]: '2026-11-28T11:59:59.999Z',
    [id(3)]: '2026-12-05T12:00:00.000Z',
    [id(4)]: '2026-12-05T12:00:00.001Z',
    [id(5)]: 'data inválida',
  };
  const ids = Object.keys(marks);
  const summary = summarize({ids, done: marks, assignments: [range('ana', 1, 5)], now});
  assert.equal(summary.done, 5);
  assert.equal(summary.lastWeek, 2);
  assert.equal(summary.people[0].lastWeek, 2);
});
