import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {listClipIds} from './dataset.mjs';

test('lista só os clipes, sem os MP4 temporários de um salvamento em andamento', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'visema-dataset-'));
  for (const name of ['segmento_00002.mp4', 'segmento_00001.mp4', 'segmento_00001.wav', '.segmento_00001-123-456.mp4', 'segmento_00001.mp4.replacing']) {
    await fs.writeFile(path.join(dir, name), '');
  }
  assert.deepEqual(await listClipIds(dir), ['segmento_00001', 'segmento_00002']);
});
