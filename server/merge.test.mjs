import test from 'node:test';
import assert from 'node:assert/strict';
import {execFile} from 'node:child_process';
import {createHash} from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {promisify} from 'node:util';
import {datasetPaths, root} from './config.mjs';
import {pathsFor, snapshot} from './dataset.mjs';
import {createLabelsStore} from './labels.mjs';
import {exportPackage, importPackage, ownerOf, readAssignments, readBaseline, status, writeBaseline} from './merge.mjs';
import {createProgressStore} from './progress.mjs';

const ids = Array.from({length: 12}, (_, index) => `segmento_${String(index + 1).padStart(5, '0')}`);
const [c1, c2, c3, c4, c5, c6, , c8, , , , c12] = ids;
const csv = 'ptbr_train_transcript_lengths_seg24s.csv';

const original = (id) => ({mp4: `mp4 original ${id}`, wav: `wav original ${id}`, txt: `TEXTO ${id}`});
const fakeMeasure = async ({video, text}) => ({
  frames: (await fs.readFile(video)).length,
  tokens: (await fs.readFile(text, 'utf8')).trim(),
});

async function createDataset(root) {
  const dataset = datasetPaths(root);
  await Promise.all([dataset.videoDir, dataset.textDir, dataset.labelsDir].map((dir) => fs.mkdir(dir, {recursive: true})));
  for (const id of ids) {
    for (const [kind, content] of Object.entries(original(id))) await write(dataset, id, kind, content);
  }
  const rows = ids.map((id) => `ptbr,ptbr_video_seg24s/${id}.mp4,${original(id).mp4.length},${original(id).txt}`);
  await fs.writeFile(path.join(dataset.labelsDir, csv), `${rows.join('\n')}\n`);
  return dataset;
}

const fileOf = (dataset, id, kind) => path.join(kind === 'txt' ? dataset.textDir : dataset.videoDir, `${id}.${kind}`);
const write = (dataset, id, kind, content) => fs.writeFile(fileOf(dataset, id, kind), content);
const read = (dataset, id, kind) => fs.readFile(fileOf(dataset, id, kind), 'utf8').catch(() => null);
const removeClip = (dataset, id) => Promise.all(['mp4', 'wav', 'txt'].map((kind) => fs.rm(fileOf(dataset, id, kind))));
const markDone = (dataset, id, at) => createProgressStore(dataset.progressFile).setDone(id, true, at);
const progress = (dataset) => createProgressStore(dataset.progressFile).load();
const labelRow = async (dataset, id) => (await createLabelsStore(dataset.labelsDir, {folder: 'ptbr_video_seg24s'}).find(id))?.line ?? null;
const ledger = async (dataset) => JSON.parse(await fs.readFile(dataset.ledgerFile, 'utf8')).clips;
const snapshots = (dir) => fs.readdir(dir).catch(() => []);
// Como o editor: guarda o trio atual em .history antes de gravar os arquivos novos.
async function editorSave(dataset, id, contents) {
  await snapshot(id, pathsFor(dataset, id), dataset.historyDir, null);
  for (const [kind, content] of Object.entries(contents)) await write(dataset, id, kind, content);
}

async function contentAndMtimes(dir) {
  const entries = {};
  for (const entry of await fs.readdir(dir, {recursive: true, withFileTypes: true})) {
    if (!entry.isFile()) continue;
    const file = path.join(entry.parentPath, entry.name);
    const [content, stat] = await Promise.all([fs.readFile(file), fs.stat(file)]);
    entries[path.relative(dir, file)] = `${createHash('sha256').update(content).digest('hex')} ${stat.mtimeMs}`;
  }
  return entries;
}

async function setup() {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'visema-merge-'));
  const baselineFile = path.join(dir, 'baseline.json');
  await writeBaseline(baselineFile, await createDataset(path.join(dir, 'original')));
  const assignmentsFile = path.join(dir, 'assignments.json');
  await fs.writeFile(assignmentsFile, JSON.stringify({format: 1, assignments: [
    {author: 'alice', from: 'segmento_00001', to: 'segmento_00006'},
    {author: 'bruno', from: 'segmento_00007', to: 'segmento_00012'},
  ]}));
  const baseline = await readBaseline(baselineFile);
  const assignments = await readAssignments(assignmentsFile);
  let minute = 0;
  return {
    dir,
    baseline,
    assignments,
    dataset: (name) => createDataset(path.join(dir, name)),
    async exportFrom(dataset, author, options = {}) {
      minute += 1;
      return exportPackage({dataset, baseline, assignments, author, out: path.join(dir, 'pacotes'), now: new Date(2026, 0, 1, 10, minute), ...options});
    },
    importInto: (dataset, packageDir, options = {}) => importPackage({dataset, baseline, assignments, packageDir, measure: fakeMeasure, ...options}),
  };
}

const manifestOf = async (packageDir) => JSON.parse(await fs.readFile(path.join(packageDir, 'manifest.json'), 'utf8'));

test('exporta só os clipes editados, cortados, excluídos ou concluídos, com os arquivos que mudaram', async () => {
  const ctx = await setup();
  const alice = await ctx.dataset('alice');
  await write(alice, c1, 'txt', 'TEXTO CORRIGIDO');
  await write(alice, c2, 'mp4', 'mp4 cortado');
  await write(alice, c2, 'wav', 'wav cortado');
  await write(alice, c2, 'txt', 'TEXTO CORTADO');
  await removeClip(alice, c3);
  await markDone(alice, c4, '2026-01-01T09:00:00.000Z');

  const result = await ctx.exportFrom(alice, 'alice');
  assert.equal(path.basename(result.dir), 'rotulagem-alice-20260101-1001');
  assert.deepEqual({text: result.text, media: result.media, deleted: result.deleted, reviewed: result.reviewed}, {text: 2, media: 1, deleted: 1, reviewed: 1});

  const manifest = await manifestOf(result.dir);
  assert.equal(manifest.author, 'alice');
  assert.equal(manifest.baseline, ctx.baseline.digest);
  assert.deepEqual(Object.keys(manifest.clips), [c1, c2, c3, c4]);
  assert.deepEqual(manifest.clips[c3].result, {mp4: null, wav: null, txt: null});
  assert.equal(manifest.clips[c4].doneAt, '2026-01-01T09:00:00.000Z');
  assert.deepEqual((await fs.readdir(path.join(result.dir, 'files'))).sort(), [
    `${c1}.txt`, `${c2}.mp4`, `${c2}.txt`, `${c2}.wav`,
  ]);
  assert.equal(await fs.readFile(path.join(result.dir, 'files', `${c1}.txt`), 'utf8'), 'TEXTO CORRIGIDO');
});

test('a exportação para quando o dataset parece incompleto, salvo com --force', async () => {
  const ctx = await setup();
  const partial = await ctx.dataset('parcial');
  await removeClip(partial, c1);
  await removeClip(partial, c2);
  await assert.rejects(ctx.exportFrom(partial, 'alice'), /incompleto/);
  assert.deepEqual(await snapshots(path.join(ctx.dir, 'pacotes')), []);
  assert.equal((await ctx.exportFrom(partial, 'alice', {force: true})).deleted, 2);
});

test('a divisão de clipes recusa nome desconhecido e aponta clipes fora da faixa', async () => {
  const ctx = await setup();
  const alice = await ctx.dataset('alice');
  await write(alice, c1, 'txt', 'NA FAIXA');
  await write(alice, c8, 'txt', 'FORA DA FAIXA');
  await assert.rejects(ctx.exportFrom(alice, 'alcie'), /divisão/);

  const exported = await ctx.exportFrom(alice, 'alice');
  assert.deepEqual(exported.outside, [c8]);
  const coordinator = await ctx.dataset('coordenador');
  const report = await ctx.importInto(coordinator, exported.dir);
  assert.deepEqual(report.outside, [c8]);
  assert.deepEqual(report.applied, [c1, c8], 'clipes fora da faixa também são aplicados');
});

test('o responsável vem da faixa inclusiva comparada pelo número do segmento', () => {
  const assignments = [
    {author: 'ana', from: 'segmento_00001', to: 'segmento_00500'},
    {author: 'bia', from: 'segmento_00601', to: 'segmento_00700'},
  ];
  assert.equal(ownerOf(assignments, 'segmento_00001'), 'ana');
  assert.equal(ownerOf(assignments, 'segmento_00500'), 'ana');
  assert.equal(ownerOf(assignments, 'segmento_00099'), 'ana');
  assert.equal(ownerOf(assignments, 'segmento_99'), 'ana', 'sem zeros à esquerda continua na faixa');
  assert.equal(ownerOf(assignments, 'segmento_00601'), 'bia');
  assert.equal(ownerOf(assignments, 'segmento_00700'), 'bia');
  assert.equal(ownerOf(assignments, 'segmento_00550'), null, 'buraco entre faixas');
  assert.equal(ownerOf(assignments, 'segmento_00000'), null);
  assert.equal(ownerOf(assignments, 'segmento_00701'), null);
  assert.equal(ownerOf([], 'segmento_00001'), null);
});

test('a divisão recusa faixas sobrepostas ou invertidas', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'visema-assignments-'));
  const file = path.join(dir, 'assignments.json');
  const read = async (assignments) => {
    await fs.writeFile(file, JSON.stringify({format: 1, assignments}));
    return readAssignments(file);
  };
  await assert.rejects(read([
    {author: 'bia', from: 'segmento_00401', to: 'segmento_00600'},
    {author: 'ana', from: 'segmento_00001', to: 'segmento_00500'},
  ]), /sobrepostas.*ana.*bia/);
  await assert.rejects(read([{author: 'ana', from: 'segmento_00500', to: 'segmento_00001'}]), /Faixa inválida/);
  await assert.rejects(read([{author: 123, from: 'segmento_00001', to: 'segmento_00500'}]), /Faixa inválida/);
  assert.equal((await read([
    {author: 'ana', from: 'segmento_00001', to: 'segmento_00500'},
    {author: 'bia', from: 'segmento_00501', to: 'segmento_01000'},
  ])).length, 2, 'faixas vizinhas não se sobrepõem');
  await readAssignments(path.join(root, 'merge', 'assignments.json'));
  await fs.rm(dir, {recursive: true, force: true});
});

test('importa arquivos, histórico, labels, progresso e mapa de rotulagem', async () => {
  const ctx = await setup();
  const alice = await ctx.dataset('alice');
  await write(alice, c1, 'txt', 'TEXTO CORRIGIDO');
  await write(alice, c2, 'mp4', 'mp4 cortado');
  await write(alice, c2, 'wav', 'wav cortado');
  await write(alice, c2, 'txt', 'TEXTO CORTADO');
  await markDone(alice, c1, '2026-01-01T09:00:00.000Z');
  await markDone(alice, c4, '2026-01-01T09:30:00.000Z');
  const {dir} = await ctx.exportFrom(alice, 'alice');

  const coordinator = await ctx.dataset('coordenador');
  const report = await ctx.importInto(coordinator, dir);
  assert.deepEqual({applied: report.applied, current: report.current, conflicts: report.conflicts, errors: report.errors},
    {applied: [c1, c2], current: [c4], conflicts: [], errors: []});

  for (const id of [c1, c2]) {
    for (const kind of ['mp4', 'wav', 'txt']) assert.equal(await read(coordinator, id, kind), await read(alice, id, kind));
  }
  const [stamp] = await snapshots(coordinator.historyDir);
  const saved = path.join(coordinator.historyDir, stamp, c1);
  assert.equal(await fs.readFile(path.join(saved, `${c1}.txt`), 'utf8'), original(c1).txt);
  assert.equal(await fs.readFile(path.join(saved, csv), 'utf8'), `ptbr,ptbr_video_seg24s/${c1}.mp4,${original(c1).mp4.length},${original(c1).txt}\n`);

  assert.equal(await labelRow(coordinator, c1), `ptbr,ptbr_video_seg24s/${c1}.mp4,${original(c1).mp4.length},TEXTO CORRIGIDO`);
  assert.equal(await labelRow(coordinator, c2), `ptbr,ptbr_video_seg24s/${c2}.mp4,${'mp4 cortado'.length},TEXTO CORTADO`);
  assert.deepEqual(await progress(coordinator), {[c1]: '2026-01-01T09:00:00.000Z', [c4]: '2026-01-01T09:30:00.000Z'});
  const map = await ledger(coordinator);
  assert.deepEqual(Object.keys(map), [c1, c2, c4]);
  assert.ok(Object.values(map).every((entry) => entry.author === 'alice'));

  const summary = await status({dataset: coordinator, baseline: ctx.baseline, assignments: ctx.assignments});
  const aliceStatus = summary.authors.find((entry) => entry.author === 'alice');
  assert.deepEqual(
    {assigned: aliceStatus.assigned, assignedDone: aliceStatus.assignedDone, edited: aliceStatus.edited, reviewed: aliceStatus.reviewed, done: aliceStatus.done},
    {assigned: 6, assignedDone: 2, edited: 2, reviewed: 1, done: 2},
  );
  assert.equal(summary.unowned, 9);
});

test('importar o mesmo pacote de novo não altera nada', async () => {
  const ctx = await setup();
  const alice = await ctx.dataset('alice');
  await write(alice, c1, 'txt', 'TEXTO CORRIGIDO');
  await removeClip(alice, c3);
  await markDone(alice, c4, '2026-01-01T09:30:00.000Z');
  const {dir} = await ctx.exportFrom(alice, 'alice');
  const coordinator = await ctx.dataset('coordenador');
  await ctx.importInto(coordinator, dir);

  const before = await contentAndMtimes(coordinator.datasetRoot);
  const again = await ctx.importInto(coordinator, dir);
  assert.deepEqual({applied: again.applied, current: again.current}, {applied: [], current: [c1, c3, c4]});
  assert.deepEqual(await contentAndMtimes(coordinator.datasetRoot), before);
});

test('a exclusão vai para .trash e remove a linha dos labels', async () => {
  const ctx = await setup();
  const alice = await ctx.dataset('alice');
  await removeClip(alice, c3);
  const {dir} = await ctx.exportFrom(alice, 'alice');
  const coordinator = await ctx.dataset('coordenador');
  assert.deepEqual((await ctx.importInto(coordinator, dir)).applied, [c3]);

  assert.deepEqual(await Promise.all(['mp4', 'wav', 'txt'].map((kind) => read(coordinator, c3, kind))), [null, null, null]);
  assert.equal(await labelRow(coordinator, c3), null);
  const [stamp] = await snapshots(coordinator.trashDir);
  assert.deepEqual((await fs.readdir(path.join(coordinator.trashDir, stamp, c3))).sort(), [csv, `${c3}.mp4`, `${c3}.txt`, `${c3}.wav`]);
  assert.deepEqual(await snapshots(coordinator.historyDir), []);
});

test('duas pessoas no mesmo clipe: a segunda é conflito e a primeira fica', async () => {
  const ctx = await setup();
  const alice = await ctx.dataset('alice');
  const bruno = await ctx.dataset('bruno');
  await write(alice, c5, 'txt', 'VERSÃO DA ALICE');
  await markDone(alice, c6, '2026-01-01T09:00:00.000Z');
  await write(bruno, c5, 'txt', 'VERSÃO DO BRUNO');
  await write(bruno, c6, 'txt', 'BRUNO EDITOU O QUE A ALICE REVISOU');
  await write(bruno, c8, 'txt', 'CLIPE DO BRUNO');
  const fromAlice = await ctx.exportFrom(alice, 'alice');
  const fromBruno = await ctx.exportFrom(bruno, 'bruno');

  const coordinator = await ctx.dataset('coordenador');
  await ctx.importInto(coordinator, fromAlice.dir);
  const report = await ctx.importInto(coordinator, fromBruno.dir);
  assert.deepEqual(report.conflicts, [c5, c6]);
  assert.deepEqual(report.applied, [c8]);
  assert.equal(await read(coordinator, c5, 'txt'), 'VERSÃO DA ALICE');
  assert.equal(await read(coordinator, c6, 'txt'), original(c6).txt);
  const map = await ledger(coordinator);
  assert.equal(map[c5].author, 'alice');
  assert.equal(map[c6].author, 'alice');
  assert.equal(map[c8].author, 'bruno');
});

test('o que o coordenador mudou no próprio dataset não é sobrescrito', async () => {
  const ctx = await setup();
  const alice = await ctx.dataset('alice');
  await write(alice, c2, 'txt', 'VERSÃO DA ALICE');
  await write(alice, c3, 'mp4', 'mp4 da alice');
  const {dir} = await ctx.exportFrom(alice, 'alice');

  const coordinator = await ctx.dataset('coordenador');
  await write(coordinator, c2, 'txt', 'O COORDENADOR MUDOU');
  await write(coordinator, c3, 'wav', 'wav do coordenador');
  const report = await ctx.importInto(coordinator, dir);
  assert.deepEqual(report.conflicts, [c2, c3]);
  assert.equal(await read(coordinator, c2, 'txt'), 'O COORDENADOR MUDOU');
  assert.equal(await read(coordinator, c3, 'mp4'), original(c3).mp4);
});

test('restaurar o original resolve o conflito a favor do pacote', async () => {
  const ctx = await setup();
  const alice = await ctx.dataset('alice');
  const bruno = await ctx.dataset('bruno');
  await write(alice, c5, 'txt', 'VERSÃO DA ALICE');
  await write(bruno, c5, 'txt', 'VERSÃO DO BRUNO');
  const fromAlice = await ctx.exportFrom(alice, 'alice');
  const fromBruno = await ctx.exportFrom(bruno, 'bruno');
  const coordinator = await ctx.dataset('coordenador');
  await ctx.importInto(coordinator, fromAlice.dir);
  assert.deepEqual((await ctx.importInto(coordinator, fromBruno.dir)).conflicts, [c5]);

  const [stamp] = await snapshots(coordinator.historyDir);
  await fs.copyFile(path.join(coordinator.historyDir, stamp, c5, `${c5}.txt`), fileOf(coordinator, c5, 'txt'));
  assert.deepEqual((await ctx.importInto(coordinator, fromBruno.dir)).applied, [c5]);
  assert.equal(await read(coordinator, c5, 'txt'), 'VERSÃO DO BRUNO');
  assert.equal((await ledger(coordinator))[c5].author, 'bruno');
  assert.deepEqual((await ctx.importInto(coordinator, fromAlice.dir)).conflicts, [c5], 'o pacote da alice agora é que conflita');
});

test('a mesma pessoa reexporta com uma edição mais nova e ela é aplicada', async () => {
  const ctx = await setup();
  const alice = await ctx.dataset('alice');
  await write(alice, c1, 'txt', 'PRIMEIRA VERSÃO');
  const first = await ctx.exportFrom(alice, 'alice');
  const coordinator = await ctx.dataset('coordenador');
  await ctx.importInto(coordinator, first.dir);

  await write(alice, c1, 'txt', 'SEGUNDA VERSÃO');
  await write(alice, c1, 'mp4', 'mp4 cortado depois');
  const second = await ctx.exportFrom(alice, 'alice');
  assert.deepEqual((await ctx.importInto(coordinator, second.dir)).applied, [c1]);
  assert.equal(await read(coordinator, c1, 'txt'), 'SEGUNDA VERSÃO');
  assert.equal(await read(coordinator, c1, 'mp4'), 'mp4 cortado depois');
  assert.equal(await labelRow(coordinator, c1), `ptbr,ptbr_video_seg24s/${c1}.mp4,${'mp4 cortado depois'.length},SEGUNDA VERSÃO`);
  assert.equal((await snapshots(coordinator.historyDir)).length, 2);
  assert.deepEqual((await ctx.importInto(coordinator, first.dir)).outdated, [c1], 'o pacote antigo não volta a versão');
  assert.equal(await read(coordinator, c1, 'txt'), 'SEGUNDA VERSÃO');
});

test('arquivo corrompido no pacote é recusado e o clipe fica intacto', async () => {
  const ctx = await setup();
  const alice = await ctx.dataset('alice');
  await write(alice, c1, 'txt', 'TEXTO CORRIGIDO');
  await write(alice, c2, 'txt', 'OUTRO TEXTO');
  const {dir} = await ctx.exportFrom(alice, 'alice');
  await fs.writeFile(path.join(dir, 'files', `${c1}.txt`), 'TEXTO ADULTERADO');
  const coordinator = await ctx.dataset('coordenador');

  const before = await contentAndMtimes(coordinator.datasetRoot);
  const checked = await ctx.importInto(coordinator, dir, {check: true});
  assert.deepEqual(checked.errors.map(({id}) => id), [c1]);
  assert.deepEqual(await contentAndMtimes(coordinator.datasetRoot), before, '--check não grava nada');

  const report = await ctx.importInto(coordinator, dir);
  assert.deepEqual(report.errors.map(({id}) => id), [c1]);
  assert.deepEqual(report.applied, [c2]);
  assert.equal(await read(coordinator, c1, 'txt'), original(c1).txt);
  assert.equal(await labelRow(coordinator, c1), `ptbr,ptbr_video_seg24s/${c1}.mp4,${original(c1).mp4.length},${original(c1).txt}`);
  assert.deepEqual(Object.keys(await ledger(coordinator)), [c2]);
  assert.deepEqual(await fs.readdir(coordinator.textDir).then((names) => names.filter((name) => name.startsWith('.'))), []);
});

test('uma importação interrompida no meio termina na execução seguinte', async () => {
  const ctx = await setup();
  const alice = await ctx.dataset('alice');
  await write(alice, c2, 'mp4', 'mp4 cortado');
  await write(alice, c2, 'wav', 'wav cortado');
  await write(alice, c2, 'txt', 'TEXTO CORTADO');
  await write(alice, c4, 'txt', 'TEXTO NOVO');
  const {dir} = await ctx.exportFrom(alice, 'alice');

  // c2 parou entre os arquivos (só o TXT novo). c4 parou depois dos arquivos, antes dos labels e do mapa.
  const coordinator = await ctx.dataset('coordenador');
  await write(coordinator, c2, 'txt', 'TEXTO CORTADO');
  await write(coordinator, c4, 'txt', 'TEXTO NOVO');

  const report = await ctx.importInto(coordinator, dir);
  assert.deepEqual({applied: report.applied, current: report.current, conflicts: report.conflicts}, {applied: [c2], current: [c4], conflicts: []});
  for (const kind of ['mp4', 'wav', 'txt']) assert.equal(await read(coordinator, c2, kind), await read(alice, c2, kind));
  assert.equal(await labelRow(coordinator, c2), `ptbr,ptbr_video_seg24s/${c2}.mp4,${'mp4 cortado'.length},TEXTO CORTADO`);
  assert.equal(await labelRow(coordinator, c4), `ptbr,ptbr_video_seg24s/${c4}.mp4,${original(c4).mp4.length},TEXTO NOVO`);
  assert.deepEqual(Object.keys(await ledger(coordinator)), [c2, c4]);
});

test('pacote gerado com outro baseline é recusado inteiro', async () => {
  const ctx = await setup();
  const alice = await ctx.dataset('alice');
  await write(alice, c1, 'txt', 'TEXTO CORRIGIDO');
  const {dir} = await ctx.exportFrom(alice, 'alice');

  const other = await ctx.dataset('outro');
  await write(other, c12, 'txt', 'OUTRO DATASET');
  const otherBaseline = await writeBaseline(path.join(ctx.dir, 'outro-baseline.json'), other);
  const coordinator = await ctx.dataset('coordenador');
  const before = await contentAndMtimes(coordinator.datasetRoot);
  await assert.rejects(
    importPackage({dataset: coordinator, baseline: otherBaseline, assignments: ctx.assignments, packageDir: dir, measure: fakeMeasure}),
    /outro baseline/,
  );
  assert.deepEqual(await contentAndMtimes(coordinator.datasetRoot), before);
});

test('datas de conclusão são mantidas e nunca desmarcadas', async () => {
  const ctx = await setup();
  const alice = await ctx.dataset('alice');
  await write(alice, c1, 'txt', 'TEXTO CORRIGIDO');
  await markDone(alice, c4, '2026-01-02T00:00:00.000Z');
  await markDone(alice, c5, '2026-01-02T00:00:00.000Z');
  const {dir} = await ctx.exportFrom(alice, 'alice');

  const coordinator = await ctx.dataset('coordenador');
  await markDone(coordinator, c1, '2025-12-01T00:00:00.000Z');
  await markDone(coordinator, c4, '2025-12-01T00:00:00.000Z');
  await ctx.importInto(coordinator, dir);
  assert.deepEqual(await progress(coordinator), {
    [c1]: '2025-12-01T00:00:00.000Z',
    [c4]: '2025-12-01T00:00:00.000Z',
    [c5]: '2026-01-02T00:00:00.000Z',
  });
});

test('um pacote intermediário que chega depois do mais novo da mesma pessoa é ignorado', async () => {
  const ctx = await setup();
  const alice = await ctx.dataset('alice');
  await write(alice, c1, 'txt', 'VERSÃO A');
  const first = await ctx.exportFrom(alice, 'alice');
  await write(alice, c1, 'txt', 'VERSÃO B');
  const second = await ctx.exportFrom(alice, 'alice');
  await write(alice, c1, 'txt', 'VERSÃO A');
  const third = await ctx.exportFrom(alice, 'alice');

  const coordinator = await ctx.dataset('coordenador');
  await ctx.importInto(coordinator, first.dir);
  assert.deepEqual((await ctx.importInto(coordinator, third.dir)).current, [c1]);
  const late = await ctx.importInto(coordinator, second.dir);
  assert.deepEqual({applied: late.applied, outdated: late.outdated}, {applied: [], outdated: [c1]});
  assert.equal(await read(coordinator, c1, 'txt'), 'VERSÃO A');
});

test('a exportação para e lista os clipes com só parte dos arquivos, mesmo com --force', async () => {
  const ctx = await setup();
  const alice = await ctx.dataset('alice');
  await write(alice, c1, 'txt', 'TEXTO CORRIGIDO');
  await fs.rm(fileOf(alice, c2, 'wav'));
  await fs.rm(fileOf(alice, c4, 'txt'));
  await assert.rejects(ctx.exportFrom(alice, 'alice'), new RegExp(`${c2}, ${c4}`));
  await assert.rejects(ctx.exportFrom(alice, 'alice', {force: true}), new RegExp(`${c2}, ${c4}`));
  assert.deepEqual(await snapshots(path.join(ctx.dir, 'pacotes')), []);
});

test('pacote com clipe incompleto é recusado inteiro e não apaga o arquivo do coordenador', async () => {
  const ctx = await setup();
  const alice = await ctx.dataset('alice');
  await write(alice, c1, 'txt', 'TEXTO CORRIGIDO');
  await markDone(alice, c2, '2026-01-01T09:00:00.000Z');
  const {dir} = await ctx.exportFrom(alice, 'alice');
  const manifest = await manifestOf(dir);
  manifest.clips[c2].result.wav = null;
  await fs.writeFile(path.join(dir, 'manifest.json'), JSON.stringify(manifest));

  const coordinator = await ctx.dataset('coordenador');
  const before = await contentAndMtimes(coordinator.datasetRoot);
  await assert.rejects(ctx.importInto(coordinator, dir, {check: true}), new RegExp(c2));
  await assert.rejects(ctx.importInto(coordinator, dir), new RegExp(c2));
  assert.deepEqual(await contentAndMtimes(coordinator.datasetRoot), before);
});

async function revertAfterImport(ctx) {
  const alice = await ctx.dataset('alice');
  await editorSave(alice, c1, {mp4: 'mp4 cortado', txt: 'TEXTO CORTADO'});
  const edited = await ctx.exportFrom(alice, 'alice');
  const coordinator = await ctx.dataset('coordenador');
  assert.deepEqual((await ctx.importInto(coordinator, edited.dir)).applied, [c1]);
  await editorSave(alice, c1, {mp4: original(c1).mp4, txt: original(c1).txt});
  const reverted = await ctx.exportFrom(alice, 'alice');
  return {coordinator, reverted};
}

test('uma edição desfeita no editor volta o clipe do coordenador ao original', async () => {
  const ctx = await setup();
  const {coordinator, reverted} = await revertAfterImport(ctx);

  const checked = await ctx.importInto(coordinator, reverted.dir, {check: true});
  assert.deepEqual({applied: checked.applied, errors: checked.errors}, {applied: [c1], errors: []});
  const report = await ctx.importInto(coordinator, reverted.dir);
  assert.deepEqual({applied: report.applied, errors: report.errors}, {applied: [c1], errors: []});
  for (const kind of ['mp4', 'wav', 'txt']) assert.equal(await read(coordinator, c1, kind), original(c1)[kind]);
  assert.equal(await labelRow(coordinator, c1), `ptbr,ptbr_video_seg24s/${c1}.mp4,${original(c1).mp4.length},${original(c1).txt}`);
  assert.deepEqual((await ctx.importInto(coordinator, reverted.dir)).current, [c1]);
});

test('sem cópia do original no coordenador, a edição desfeita vira erro e o clipe fica intacto', async () => {
  const ctx = await setup();
  const {coordinator, reverted} = await revertAfterImport(ctx);
  await fs.rm(coordinator.historyDir, {recursive: true});

  const before = await contentAndMtimes(coordinator.datasetRoot);
  assert.deepEqual((await ctx.importInto(coordinator, reverted.dir, {check: true})).errors.map(({id}) => id), [c1]);
  const report = await ctx.importInto(coordinator, reverted.dir);
  assert.deepEqual({applied: report.applied, errors: report.errors.map(({id}) => id)}, {applied: [], errors: [c1]});
  assert.deepEqual(await contentAndMtimes(coordinator.datasetRoot), before);
});

test('uma falha ao medir quadros e tokens deixa arquivos, labels e mapa intactos', async () => {
  const ctx = await setup();
  const alice = await ctx.dataset('alice');
  await write(alice, c1, 'txt', 'TEXTO CORRIGIDO');
  await write(alice, c2, 'mp4', 'mp4 cortado');
  await write(alice, c2, 'wav', 'wav cortado');
  const {dir} = await ctx.exportFrom(alice, 'alice');
  const coordinator = await ctx.dataset('coordenador');

  const before = await contentAndMtimes(coordinator.datasetRoot);
  const measure = async () => { throw new Error('ffprobe não encontrado'); };
  const report = await ctx.importInto(coordinator, dir, {measure});
  assert.deepEqual({applied: report.applied, errors: report.errors}, {
    applied: [],
    errors: [{id: c1, message: 'ffprobe não encontrado'}, {id: c2, message: 'ffprobe não encontrado'}],
  });
  assert.deepEqual(await contentAndMtimes(coordinator.datasetRoot), before);

  assert.deepEqual((await ctx.importInto(coordinator, dir)).applied, [c1, c2], 'a próxima importação aplica tudo');
  assert.equal(await labelRow(coordinator, c2), `ptbr,ptbr_video_seg24s/${c2}.mp4,${'mp4 cortado'.length},${original(c2).txt}`);
});

test('--replace aplica o pacote sobre o clipe que outra pessoa só revisou', async () => {
  const ctx = await setup();
  const alice = await ctx.dataset('alice');
  const bruno = await ctx.dataset('bruno');
  await markDone(alice, c6, '2026-01-01T09:00:00.000Z');
  await write(alice, c5, 'txt', 'VERSÃO DA ALICE');
  await write(bruno, c5, 'txt', 'VERSÃO DO BRUNO');
  await write(bruno, c6, 'txt', 'VERSÃO DO BRUNO');
  const fromAlice = await ctx.exportFrom(alice, 'alice');
  const fromBruno = await ctx.exportFrom(bruno, 'bruno');
  const coordinator = await ctx.dataset('coordenador');
  await ctx.importInto(coordinator, fromAlice.dir);
  await write(coordinator, c5, 'txt', 'O COORDENADOR MUDOU');
  assert.deepEqual((await ctx.importInto(coordinator, fromBruno.dir)).conflicts, [c5, c6]);

  const report = await ctx.importInto(coordinator, fromBruno.dir, {replace: [c5, c6]});
  assert.deepEqual({applied: report.applied, conflicts: report.conflicts}, {applied: [c6], conflicts: [c5]},
    'a mudança do coordenador, fora das versões conhecidas, continua em conflito');
  assert.equal(await read(coordinator, c6, 'txt'), 'VERSÃO DO BRUNO');
  assert.equal(await read(coordinator, c5, 'txt'), 'O COORDENADOR MUDOU');
  assert.equal(await labelRow(coordinator, c6), `ptbr,ptbr_video_seg24s/${c6}.mp4,${original(c6).mp4.length},VERSÃO DO BRUNO`);
  assert.equal((await ledger(coordinator))[c6].author, 'bruno');
  assert.deepEqual(await progress(coordinator), {[c6]: '2026-01-01T09:00:00.000Z'});
  assert.deepEqual((await ctx.importInto(coordinator, fromAlice.dir)).conflicts, [c5, c6], 'o pacote da alice agora é que conflita');
});

test('um clipe sem dono que o coordenador concluiu é conflito, salvo com --replace', async () => {
  const ctx = await setup();
  const alice = await ctx.dataset('alice');
  await write(alice, c1, 'txt', 'TEXTO DA ALICE');
  await write(alice, c2, 'txt', 'OUTRO TEXTO DA ALICE');
  const {dir} = await ctx.exportFrom(alice, 'alice');
  const coordinator = await ctx.dataset('coordenador');
  await markDone(coordinator, c1, '2025-12-01T00:00:00.000Z');

  const report = await ctx.importInto(coordinator, dir);
  assert.deepEqual({applied: report.applied, conflicts: report.conflicts}, {applied: [c2], conflicts: [c1]});
  assert.equal(await read(coordinator, c1, 'txt'), original(c1).txt);
  assert.deepEqual((await ctx.importInto(coordinator, dir, {replace: [c1]})).applied, [c1]);
  assert.equal(await read(coordinator, c1, 'txt'), 'TEXTO DA ALICE');
  assert.deepEqual(await progress(coordinator), {[c1]: '2025-12-01T00:00:00.000Z'});
});

test('o import recusa --replace com identificador inválido ou com mais de um pacote', async () => {
  const cli = path.join(root, 'server', 'merge-cli.mjs');
  const run = (...args) => promisify(execFile)(process.execPath, [cli, 'import', ...args]);
  await assert.rejects(run('pacote', '--replace', 'segmento_00001,01234'), {code: 1, stderr: /"01234"/});
  await assert.rejects(run('pacote-a', 'pacote-b', '--replace', 'segmento_00001'), {code: 1, stderr: /um pacote por vez/});
});
