import test from 'node:test';
import assert from 'node:assert/strict';
import {removeTranscriptForRange} from './transcript.js';

test('remove as palavras proporcionais ao intervalo cortado', () => {
  assert.equal(
    removeTranscriptForRange('um dois três quatro cinco seis sete oito nove dez', [{start: 0, end: 10}], 4, 6),
    'um dois três quatro sete oito nove dez',
  );
});
