import path from 'node:path';
import {fileURLToPath} from 'node:url';

export const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

export function datasetPaths(datasetRoot) {
  return {
    datasetRoot,
    videoDir: path.join(datasetRoot, 'ptbr', 'ptbr_video_seg24s'),
    textDir: path.join(datasetRoot, 'ptbr', 'ptbr_text_seg24s'),
    labelsDir: path.join(datasetRoot, 'labels'),
    historyDir: path.join(datasetRoot, '.history'),
    trashDir: path.join(datasetRoot, '.trash'),
    progressFile: path.join(datasetRoot, '.progress.json'),
    ledgerFile: path.join(datasetRoot, '.merge.json'),
  };
}

export const dataset = datasetPaths(path.resolve(process.env.DATASET_ROOT || path.join(root, 'dataset_root')));
export const {datasetRoot, videoDir, textDir, labelsDir, historyDir, trashDir} = dataset;

export const baselineFile = path.join(root, 'merge', 'baseline.json');
export const assignmentsFile = path.join(root, 'merge', 'assignments.json');

// SentencePiece usado na criação do dataset (auto_avsr_pt/saida_tokenizer).
export const tokenizerFiles = {
  model: path.resolve(process.env.SP_MODEL || path.join(root, 'tokenizer', 'unigram5000_pt.model')),
  units: path.resolve(process.env.SP_UNITS || path.join(root, 'tokenizer', 'unigram5000_pt_units.txt')),
};
