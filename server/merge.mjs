import {createHash} from 'node:crypto';
import {createReadStream, existsSync} from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';
import {idPattern, mapLimit, pathsFor, replaceFile, snapshot} from './dataset.mjs';
import {createLabelsStore} from './labels.mjs';
import {createProgressStore} from './progress.mjs';

// Cada clipe é descrito pelo sha256 de seus três arquivos ({mp4, wav, txt}, null quando o
// arquivo não existe). O baseline guarda esses hashes no dataset original, o pacote guarda
// o estado final de cada clipe que a pessoa tocou e o mapa (.merge.json) guarda quem
// definiu o estado atual de cada clipe no dataset do coordenador.
export const kinds = ['mp4', 'wav', 'txt'];
export const authorPattern = /^[a-z0-9-]+$/;
const hashPattern = /^[0-9a-f]{64}$/;
const fileName = /^(segmento_\d+)\.(mp4|wav|txt)$/;

export const sameHashes = (a, b) => kinds.every((kind) => a[kind] === b[kind]);
export const isDeleted = (hashes) => kinds.every((kind) => hashes[kind] === null);
// Arquivo ausente só vale como exclusão do trio inteiro. Um arquivo faltando sozinho viraria a
// exclusão do arquivo válido do coordenador.
const isPartial = (hashes) => !isDeleted(hashes) && kinds.some((kind) => hashes[kind] === null);
const clipNumber = (id) => Number(id.slice('segmento_'.length));
export const ownerOf = (assignments, id) => assignments
  .find(({from, to}) => clipNumber(id) >= clipNumber(from) && clipNumber(id) <= clipNumber(to))?.author ?? null;
const inRanges = (ranges, id) => ownerOf(ranges, id) !== null;
const kindPath = (dataset, id, kind) => path.join(kind === 'txt' ? dataset.textDir : dataset.videoDir, `${id}.${kind}`);
const isMissing = (error) => error.code === 'ENOENT' || error.code === 'ENOTDIR';
export const listIds = (ids) => (ids.length > 20 ? `${ids.slice(0, 20).join(', ')} e mais ${ids.length - 20}` : ids.join(', '));

export async function hashFile(file) {
  const hash = createHash('sha256');
  try {
    for await (const chunk of createReadStream(file)) hash.update(chunk);
  } catch (error) {
    if (isMissing(error)) return null;
    throw error;
  }
  return hash.digest('hex');
}

const listDir = (dir) => fs.readdir(dir).catch((error) => {
  if (isMissing(error)) return [];
  throw error;
});

async function hashClips(dataset, ids) {
  const tasks = ids.flatMap((id) => kinds.map((kind) => [id, kind]));
  const hashes = await mapLimit(tasks, 8, ([id, kind]) => hashFile(kindPath(dataset, id, kind)));
  const clips = Object.fromEntries(ids.map((id) => [id, {}]));
  tasks.forEach(([id, kind], index) => { clips[id][kind] = hashes[index]; });
  return clips;
}

async function listClipIds(dataset) {
  const ids = new Set();
  for (const dir of [dataset.videoDir, dataset.textDir]) {
    for (const name of await listDir(dir)) {
      const match = fileName.exec(name);
      if (match) ids.add(match[1]);
    }
  }
  return [...ids].sort();
}

async function writeJsonByClip(file, fields, clips) {
  const lines = Object.entries(fields).map(([key, value]) => `  ${JSON.stringify(key)}: ${JSON.stringify(value)},`);
  const entries = Object.keys(clips).sort().map((id) => `    ${JSON.stringify(id)}: ${JSON.stringify(clips[id])}`);
  const content = ['{', ...lines, '  "clips": {', ...(entries.length ? [entries.join(',\n')] : []), '  }', '}', ''].join('\n');
  const temporary = `${file}.${process.pid}.tmp`;
  await fs.mkdir(path.dirname(file), {recursive: true});
  await fs.writeFile(temporary, content, 'utf8');
  await fs.rename(temporary, file);
}

async function readJson(file, description) {
  const raw = await fs.readFile(file, 'utf8');
  try {
    return JSON.parse(raw);
  } catch {
    throw new Error(`${description} ${file} está corrompido.`);
  }
}

// O digest depende só dos hashes, não da data de criação nem das quebras de linha do arquivo.
const baselineDigest = (clips) => createHash('sha256')
  .update(JSON.stringify(Object.keys(clips).sort().map((id) => [id, ...kinds.map((kind) => clips[id][kind])])))
  .digest('hex');

export async function writeBaseline(file, dataset, now = new Date()) {
  const ids = await listClipIds(dataset);
  const clips = await hashClips(dataset, ids);
  await writeJsonByClip(file, {format: 1, createdAt: now.toISOString()}, clips);
  return {clips, digest: baselineDigest(clips)};
}

export async function readBaseline(file) {
  const data = await readJson(file, 'O baseline');
  if (data?.format !== 1 || typeof data.clips !== 'object') throw new Error(`O baseline ${file} tem formato desconhecido.`);
  return {clips: data.clips, digest: baselineDigest(data.clips)};
}

export async function readAssignments(file) {
  const data = await readJson(file, 'A divisão');
  if (data?.format !== 1 || !Array.isArray(data.assignments)) throw new Error(`A divisão ${file} tem formato desconhecido.`);
  for (const range of data.assignments) {
    if (typeof range?.author !== 'string' || !authorPattern.test(range.author) || !idPattern.test(range.from) || !idPattern.test(range.to)
      || clipNumber(range.from) > clipNumber(range.to)) {
      throw new Error(`Faixa inválida em ${file}: ${JSON.stringify(range)}.`);
    }
  }
  // Cada clipe tem um só responsável. O editor, o export e o status dependem disso.
  const sorted = data.assignments.toSorted((a, b) => clipNumber(a.from) - clipNumber(b.from));
  for (const [index, range] of sorted.slice(1).entries()) {
    const previous = sorted[index];
    if (clipNumber(range.from) <= clipNumber(previous.to)) {
      throw new Error(`Faixas sobrepostas em ${file}: ${previous.author} (${previous.from} a ${previous.to}) e ${range.author} (${range.from} a ${range.to}).`);
    }
  }
  return data.assignments.map(({author, from, to}) => ({author, from, to}));
}

async function readLedger(file) {
  if (!existsSync(file)) return {clips: {}};
  const data = await readJson(file, 'O mapa de rotulagem');
  if (typeof data?.clips !== 'object') throw new Error(`O mapa de rotulagem ${file} tem formato desconhecido.`);
  return data;
}

const pad = (value) => String(value).padStart(2, '0');
const localStamp = (date) => `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}-${pad(date.getHours())}${pad(date.getMinutes())}`;
const changedKinds = (base, result) => kinds.filter((kind) => result[kind] !== null && result[kind] !== base[kind]);

// O editor guarda cada salvamento em .history/<data-e-hora>/<identificador>/.
async function savedInEditor(historyDir) {
  const ids = new Set();
  for (const stamp of await listDir(historyDir)) {
    for (const id of await listDir(path.join(historyDir, stamp))) ids.add(id);
  }
  return ids;
}

export async function exportPackage({dataset, baseline, assignments, author, out, force = false, now = new Date()}) {
  if (!authorPattern.test(author)) throw new Error(`Nome inválido: "${author}". Use só letras minúsculas, números e hífen.`);
  const ranges = assignments.filter((range) => range.author === author);
  if (!ranges.length && !force) {
    const known = [...new Set(assignments.map((range) => range.author))].join(', ');
    throw new Error(`"${author}" não está na divisão de clipes (${known}). Confira a grafia ou use --force.`);
  }
  const ids = Object.keys(baseline.clips).sort();
  const [found, current, done, saved] = await Promise.all([
    listClipIds(dataset),
    hashClips(dataset, ids),
    createProgressStore(dataset.progressFile).load(),
    savedInEditor(dataset.historyDir),
  ]);
  const missing = ids.filter((id) => isDeleted(current[id]));
  if (missing.length > ids.length / 10 && !force) {
    throw new Error(`${missing.length} dos ${ids.length} clipes do baseline não existem em ${dataset.datasetRoot}. `
      + 'O dataset parece incompleto ou não é o certo. Confira DATASET_ROOT ou use --force se as exclusões forem reais.');
  }
  const incomplete = ids.filter((id) => isPartial(current[id]));
  if (incomplete.length) {
    throw new Error(`Clipes com MP4, WAV ou TXT faltando: ${listIds(incomplete)}. Recupere o arquivo que falta `
      + '(um <arquivo>.replacing na mesma pasta ou a cópia em .history) e exporte de novo.');
  }

  // Um clipe salvo no editor entra mesmo que tenha voltado ao original, para desfazer no
  // coordenador a versão que a pessoa mandou antes.
  const clips = {};
  for (const id of ids) {
    const base = baseline.clips[id];
    const doneAt = done[id] ?? null;
    if (!sameHashes(base, current[id]) || doneAt || saved.has(id)) clips[id] = {base, result: current[id], doneAt};
  }

  const dir = path.join(out, `rotulagem-${author}-${localStamp(now)}`);
  if (existsSync(dir)) throw new Error(`A pasta ${dir} já existe. Aguarde um minuto e exporte de novo.`);
  const partial = `${dir}.partial`;
  await fs.rm(partial, {recursive: true, force: true});
  await fs.mkdir(path.join(partial, 'files'), {recursive: true});
  const copies = Object.entries(clips).flatMap(([id, {base, result}]) => changedKinds(base, result).map((kind) => [id, kind, result[kind]]));
  const sizes = await mapLimit(copies, 8, async ([id, kind, hash]) => {
    const copy = path.join(partial, 'files', `${id}.${kind}`);
    await fs.copyFile(kindPath(dataset, id, kind), copy, fs.constants.COPYFILE_FICLONE);
    if (await hashFile(copy) !== hash) throw new Error(`${id}.${kind} mudou durante a exportação. Pare o editor e exporte de novo.`);
    return (await fs.stat(copy)).size;
  });
  const manifest = {format: 1, author, exportedAt: now.toISOString(), baseline: baseline.digest};
  await writeJsonByClip(path.join(partial, 'manifest.json'), manifest, clips);
  await fs.rename(partial, dir);

  const entries = Object.entries(clips);
  const count = (test) => entries.filter(([, clip]) => test(clip)).length;
  return {
    dir,
    clips: entries.length,
    bytes: sizes.reduce((sum, size) => sum + size, 0),
    text: count(({base, result}) => result.txt !== null && result.txt !== base.txt),
    media: count(({base, result}) => !isDeleted(result) && (result.mp4 !== base.mp4 || result.wav !== base.wav)),
    deleted: count(({result}) => isDeleted(result)),
    reviewed: count(({base, result}) => sameHashes(base, result)),
    outside: entries.map(([id]) => id).filter((id) => !inRanges(ranges, id)),
    notInBaseline: found.filter((id) => !baseline.clips[id]),
    noDoneMarkers: !Object.keys(done).length,
  };
}

// Decide o que fazer com um clipe do pacote comparando, arquivo a arquivo, o dataset local
// com as versões conhecidas. current: já está como no pacote. outdated: a mesma pessoa já
// enviou uma versão mais nova. apply: cada arquivo local é o original, o do pacote ou o que
// o dono no mapa enviou, quando o dono é a mesma pessoa (inclusive numa importação
// interrompida no meio) ou quando o clipe está em --replace (replace).
// conflict: outra pessoa ou o coordenador mudou ou revisou o clipe. A versão de outra pessoa
// que ainda está nos arquivos é sempre conflito, mesmo que seja igual ao original (clipe só
// revisado). O mesmo vale para um clipe sem dono que o coordenador concluiu (localDone).
// --replace tira só esses dois casos: uma mudança fora das versões conhecidas continua conflito.
export function decide({base, result, local, owner, author, exportedAt, localDone = false, replace = false}) {
  if (sameHashes(local, result)) return {action: 'current', kinds: []};
  const own = owner?.author === author;
  if (own && Date.parse(owner.exportedAt) > Date.parse(exportedAt)) return {action: 'outdated', kinds: []};
  const reviewedByOther = owner ? !own && sameHashes(local, owner.result) : localDone;
  if (reviewedByOther && !replace) return {action: 'conflict', kinds: []};
  const known = (kind) => [base[kind], result[kind], own || replace ? owner?.result[kind] : undefined];
  return kinds.every((kind) => known(kind).includes(local[kind]))
    ? {action: 'apply', kinds: kinds.filter((kind) => local[kind] !== result[kind])}
    : {action: 'conflict', kinds: []};
}

const validHashes = (hashes) => hashes && typeof hashes === 'object'
  && kinds.every((kind) => hashes[kind] === null || hashPattern.test(hashes[kind]));

async function readManifest(packageDir, baseline) {
  const file = path.join(packageDir, 'manifest.json');
  if (!existsSync(file)) throw new Error(`${packageDir} não é um pacote de rotulagem (falta manifest.json).`);
  const manifest = await readJson(file, 'O manifest');
  const invalid = (reason) => new Error(`Pacote inválido (${packageDir}): ${reason}.`);
  if (manifest?.format !== 1) throw invalid('formato desconhecido');
  if (!authorPattern.test(manifest.author)) throw invalid('nome de autor inválido');
  if (Number.isNaN(Date.parse(manifest.exportedAt))) throw invalid('data de exportação inválida');
  if (manifest.baseline !== baseline.digest) {
    throw new Error(`O pacote ${path.basename(packageDir)} foi gerado com outro baseline (${String(manifest.baseline).slice(0, 12)}), `
      + `diferente do merge/baseline.json local (${baseline.digest.slice(0, 12)}). Atualize o projeto (git pull) e exporte de novo.`);
  }
  if (typeof manifest.clips !== 'object' || manifest.clips === null) throw invalid('lista de clipes ausente');
  for (const [id, clip] of Object.entries(manifest.clips)) {
    if (!baseline.clips[id] || !validHashes(clip?.base) || !sameHashes(clip.base, baseline.clips[id])) throw invalid(`${id} não confere com o baseline`);
    if (!validHashes(clip.result)) throw invalid(`hashes inválidos em ${id}`);
    if (isPartial(clip.result)) throw invalid(`${id} tem MP4, WAV ou TXT faltando`);
    if (clip.doneAt !== null && Number.isNaN(Date.parse(clip.doneAt))) throw invalid(`data de conclusão inválida em ${id}`);
  }
  return manifest;
}

// O pacote só leva os arquivos diferentes do original. Um arquivo que voltou ao original vem
// da cópia que o próprio coordenador guardou em .history ou .trash com o mesmo sha256.
async function sourceOf({dataset, packageDir, id, kind, base, result}) {
  if (result[kind] !== base[kind]) return path.join(packageDir, 'files', `${id}.${kind}`);
  for (const root of [dataset.historyDir, dataset.trashDir]) {
    for (const stamp of await listDir(root)) {
      const file = path.join(root, stamp, id, `${id}.${kind}`);
      if (await hashFile(file) === result[kind]) return file;
    }
  }
  throw new Error(`O pacote não traz ${id}.${kind} porque ele voltou ao original, e não há cópia do original em .history nem em .trash.`);
}

// Copia cada arquivo novo para um temporário ao lado do destino, confere o hash e mede
// quadros e tokens nos temporários antes de tocar no dataset, então uma falha até aqui deixa
// o clipe intacto. Depois guarda o estado atual em .history (ou .trash, se o resultado é a
// exclusão), substitui ou remove só os arquivos que diferem e atualiza a linha dos labels.
// Devolve false quando o clipe não tem linha nos CSVs.
async function applyClip({dataset, labels, measure, packageDir, id, base, result, changed}) {
  const files = pathsFor(dataset, id);
  const nonce = `${process.pid}-${Date.now()}`;
  const temporary = {};
  try {
    for (const kind of changed.filter((kind) => result[kind] !== null)) {
      const source = await sourceOf({dataset, packageDir, id, kind, base, result});
      temporary[kind] = path.join(path.dirname(kindPath(dataset, id, kind)), `.${id}-${nonce}.${kind}`);
      await fs.copyFile(source, temporary[kind], fs.constants.COPYFILE_FICLONE);
      if (await hashFile(temporary[kind]) !== result[kind]) throw new Error(`${source} não confere com o manifest.`);
    }
    const label = isDeleted(result)
      ? null
      : await measure({video: temporary.mp4 ?? files.video, audio: temporary.wav ?? files.audio, text: temporary.txt ?? files.text});
    if (changed.length) {
      await snapshot(id, files, isDeleted(result) ? dataset.trashDir : dataset.historyDir, await labels.find(id));
      for (const kind of changed) {
        if (result[kind] === null) await fs.rm(kindPath(dataset, id, kind), {force: true});
        else await replaceFile(temporary[kind], kindPath(dataset, id, kind));
      }
    }
    if (!label) {
      await labels.remove(id);
      return true;
    }
    return Boolean(await labels.update(id, label));
  } finally {
    await Promise.all(Object.values(temporary).map((file) => fs.rm(file, {force: true})));
  }
}

export async function importPackage({dataset, baseline, assignments, packageDir, measure, check = false, replace = [], now = new Date()}) {
  const manifest = await readManifest(packageDir, baseline);
  const {author, exportedAt} = manifest;
  const ranges = assignments.filter((range) => range.author === author);
  const ids = Object.keys(manifest.clips).sort();
  const local = await hashClips(dataset, ids);
  const ledger = await readLedger(dataset.ledgerFile);
  const labels = createLabelsStore(dataset.labelsDir, {folder: path.basename(dataset.videoDir)});
  const progress = createProgressStore(dataset.progressFile);
  const done = await progress.load();
  const replacing = new Set(replace);
  const report = {
    author, applied: [], current: [], outdated: [], conflicts: [], errors: [], missingLabels: [],
    outside: ids.filter((id) => !inRanges(ranges, id)),
  };

  for (const id of ids) {
    const {result, doneAt} = manifest.clips[id];
    const base = baseline.clips[id];
    const owner = ledger.clips[id];
    const decision = decide({base, result, local: local[id], owner, author, exportedAt, localDone: Boolean(done[id]), replace: replacing.has(id)});
    if (decision.action === 'conflict') { report.conflicts.push(id); continue; }
    if (decision.action === 'outdated') { report.outdated.push(id); continue; }
    try {
      if (check) {
        for (const kind of decision.kinds.filter((kind) => result[kind] !== null)) {
          const source = await sourceOf({dataset, packageDir, id, kind, base, result});
          if (await hashFile(source) !== result[kind]) throw new Error(`${source} não confere com o manifest.`);
        }
      } else {
        // Labels e mapa só ficam para trás se uma execução anterior parou depois dos arquivos.
        // Com --replace, o clipe de outra pessoa passa para quem mandou o pacote.
        const recorded = owner && sameHashes(owner.result, result) && (owner.author === author || !replacing.has(id));
        if (decision.action === 'apply' || !recorded) {
          if (!await applyClip({dataset, labels, measure, packageDir, id, base, result, changed: decision.kinds})) report.missingLabels.push(id);
        }
        if (doneAt) await progress.setDone(id, true, doneAt);
        let entry = recorded ? owner : {author, exportedAt, importedAt: now.toISOString(), result};
        // Um pacote mais novo da mesma pessoa que confirma o estado atual avança a data no mapa.
        // Sem isso, um pacote intermediário que chegasse depois voltaria uma versão antiga.
        if (recorded && owner.author === author && Date.parse(exportedAt) > Date.parse(owner.exportedAt)) entry = {...owner, exportedAt};
        if (entry !== owner) {
          ledger.clips[id] = entry;
          await writeJsonByClip(dataset.ledgerFile, {}, ledger.clips);
        }
      }
      report[decision.action === 'apply' ? 'applied' : 'current'].push(id);
    } catch (error) {
      report.errors.push({id, message: error.message});
    }
  }
  return report;
}

export async function status({dataset, baseline, assignments}) {
  const [ledger, done] = await Promise.all([readLedger(dataset.ledgerFile), createProgressStore(dataset.progressFile).load()]);
  const ids = Object.keys(baseline.clips).sort();
  const owned = Object.entries(ledger.clips);
  const authors = [...new Set([...assignments.map((range) => range.author), ...owned.map(([, entry]) => entry.author).sort()])];
  return {
    authors: authors.map((author) => {
      const ranges = assignments.filter((range) => range.author === author);
      const assigned = ids.filter((id) => inRanges(ranges, id));
      const mine = owned.filter(([, entry]) => entry.author === author);
      const kind = (test) => mine.filter(([id, entry]) => test(baseline.clips[id], entry.result)).length;
      const deleted = (id) => ledger.clips[id] && isDeleted(ledger.clips[id].result);
      return {
        author,
        ranges,
        assigned: assigned.length,
        assignedDone: assigned.filter((id) => done[id]).length,
        assignedDeleted: assigned.filter(deleted).length,
        assignedHandled: assigned.filter((id) => done[id] || deleted(id)).length,
        owned: mine.length,
        edited: kind((base, result) => !isDeleted(result) && !sameHashes(base, result)),
        deleted: kind((_base, result) => isDeleted(result)),
        reviewed: kind((base, result) => sameHashes(base, result)),
        done: mine.filter(([id]) => done[id]).length,
      };
    }),
    unassigned: ids.filter((id) => !inRanges(assignments, id)),
    unowned: ids.filter((id) => !ledger.clips[id]).length,
  };
}
