import {existsSync} from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';

export const idPattern = /^segmento_\d+$/;

export function pathsFor({videoDir, textDir}, id) {
  if (!idPattern.test(id)) throw new Error('Identificador inválido.');
  return {
    video: path.join(videoDir, `${id}.mp4`),
    audio: path.join(videoDir, `${id}.wav`),
    text: path.join(textDir, `${id}.txt`),
  };
}

// Copia o trio e, se houver, a linha do segmento nos labels, num CSV com o nome do original.
export async function snapshot(id, files, destinationRoot, label) {
  const stamp = new Date().toISOString().replaceAll(':', '-').replaceAll('.', '-');
  const destination = path.join(destinationRoot, stamp, id);
  await fs.mkdir(destination, {recursive: true});
  for (const file of Object.values(files)) {
    if (existsSync(file)) await fs.copyFile(file, path.join(destination, path.basename(file)), fs.constants.COPYFILE_FICLONE);
  }
  if (label) await fs.writeFile(path.join(destination, path.basename(label.file)), `${label.line}\n`, 'utf8');
  return destination;
}

export async function listClipIds(videoDir) {
  const names = await fs.readdir(videoDir);
  return names
    .filter((name) => name.endsWith('.mp4'))
    .map((name) => path.basename(name, '.mp4'))
    .filter((id) => idPattern.test(id))
    .sort();
}

export async function replaceFile(temporary, target) {
  const old = `${target}.replacing`;
  await fs.rm(old, {force: true});
  if (!existsSync(target)) return fs.rename(temporary, target);
  await fs.rename(target, old);
  try {
    await fs.rename(temporary, target);
    await fs.rm(old, {force: true});
  } catch (error) {
    if (!existsSync(target)) await fs.rename(old, target);
    throw error;
  }
}

export async function mapLimit(items, limit, task) {
  const results = new Array(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const index = next++;
      results[index] = await task(items[index]);
    }
  };
  await Promise.all(Array.from({length: limit}, worker));
  return results;
}
