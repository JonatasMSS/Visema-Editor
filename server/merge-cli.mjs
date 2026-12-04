import {existsSync} from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';
import {parseArgs} from 'node:util';
import {assignmentsFile, baselineFile, dataset, tokenizerFiles} from './config.mjs';
import {idPattern} from './dataset.mjs';
import {loadTokenizer, normalizeTranscript} from './labels.mjs';
import {probeVideo} from './media.mjs';
import {exportPackage, importPackage, listIds as list, readAssignments, readBaseline, status, writeBaseline} from './merge.mjs';

const [command, ...rest] = process.argv.slice(2);
let options;
let positionals;
// O npm roda o script na raiz do projeto. Caminhos relativos valem a partir de onde o comando foi digitado.
const resolve = (file) => path.resolve(process.env.INIT_CWD ?? process.cwd(), file);
const megabytes = (bytes) => `${(bytes / 1024 / 1024).toFixed(1)} MB`;

let encode;
async function measure({video, text}) {
  encode ??= await loadTokenizer(tokenizerFiles);
  const [{frames}, transcript] = await Promise.all([probeVideo(video), fs.readFile(text, 'utf8')]);
  return {frames, tokens: encode(normalizeTranscript(transcript))};
}

async function runBaseline() {
  if (existsSync(baselineFile) && !options.force) {
    throw new Error(`${baselineFile} já existe. Ele identifica o dataset original de toda a equipe e não deve mudar. Use --force para regravar.`);
  }
  const {clips, digest} = await writeBaseline(baselineFile, dataset);
  console.log(`Baseline gravado em ${baselineFile}: ${Object.keys(clips).length} clipes de ${dataset.datasetRoot}.`);
  console.log(`Identificador: ${digest}`);
}

async function runExport() {
  if (!options.author) throw new Error('Informe o seu nome: npm run export -- --author <nome>');
  const result = await exportPackage({
    dataset,
    baseline: await readBaseline(baselineFile),
    assignments: await readAssignments(assignmentsFile),
    author: options.author.toLowerCase(),
    out: resolve(options.out ?? '.'),
    force: options.force,
  });
  console.log(`Pacote criado: ${result.dir}`);
  console.log(`${result.clips} clipes, ${megabytes(result.bytes)} de arquivos.`);
  console.log(`  texto editado: ${result.text}`);
  console.log(`  mídia cortada: ${result.media}`);
  console.log(`  excluídos: ${result.deleted}`);
  console.log(`  só revisados: ${result.reviewed}`);
  if (result.outside.length) console.log(`Atenção: ${result.outside.length} clipe(s) fora da sua faixa: ${list(result.outside)}.`);
  if (result.notInBaseline.length) console.log(`Ignorados (não fazem parte do dataset original): ${list(result.notInBaseline)}.`);
  if (result.noDoneMarkers) {
    console.log('Atenção: nenhum clipe está marcado como concluído. Se a sua versão do editor não tinha esse botão, '
      + 'só os clipes alterados entraram no pacote.');
  }
  console.log('Compacte a pasta em .zip e envie para quem vai juntar as rotulagens.');
}

async function runImport() {
  if (!positionals.length) throw new Error('Informe a pasta do pacote: npm run import -- <pacote> [<pacote>...]');
  const replace = (options.replace ?? []).flatMap((value) => value.split(',')).map((id) => id.trim()).filter(Boolean);
  for (const id of replace) {
    if (!idPattern.test(id)) throw new Error(`Identificador inválido em --replace: "${id}". Use, por exemplo, segmento_01234.`);
  }
  // Com dois pacotes, o segundo também substituiria a versão que o primeiro acabou de aplicar.
  if (replace.length && positionals.length > 1) throw new Error('Use --replace com um pacote por vez.');
  console.log(options.check
    ? 'Simulação (--check): nada será gravado.'
    : 'Pare o editor (npm run dev) antes de importar: a importação altera os arquivos do dataset.');
  const baseline = await readBaseline(baselineFile);
  const assignments = await readAssignments(assignmentsFile);
  let failed = false;
  for (const packageDir of positionals.map(resolve)) {
    console.log(`\n${path.basename(packageDir)}`);
    try {
      const report = await importPackage({dataset, baseline, assignments, packageDir, measure, check: options.check, replace});
      console.log(`  ${options.check ? 'seriam aplicados' : 'aplicados'}: ${report.applied.length}`);
      console.log(`  já presentes: ${report.current.length}`);
      if (report.outdated.length) console.log(`  ignorados, ${report.author} já enviou versão mais nova: ${list(report.outdated)}`);
      console.log(`  conflitos: ${report.conflicts.length}${report.conflicts.length ? ` (${list(report.conflicts)})` : ''}`);
      console.log(`  erros: ${report.errors.length}`);
      for (const {id, message} of report.errors) console.log(`    ${id}: ${message}`);
      if (report.outside.length) console.log(`  fora da faixa de ${report.author}: ${list(report.outside)}`);
      if (report.missingLabels.length) console.log(`  sem linha nos CSVs de labels: ${list(report.missingLabels)}`);
      failed ||= report.conflicts.length > 0 || report.errors.length > 0;
    } catch (error) {
      console.log(`  recusado: ${error.message}`);
      failed = true;
    }
  }
  if (failed) {
    console.log('\nHá conflitos, erros ou pacotes recusados. Os clipes afetados não foram alterados. Veja "Resolver um conflito" no README.');
    process.exitCode = 1;
  }
}

async function runStatus() {
  const result = await status({
    dataset,
    baseline: await readBaseline(baselineFile),
    assignments: await readAssignments(assignmentsFile),
  });
  console.log(`Dataset: ${dataset.datasetRoot}`);
  for (const author of result.authors) {
    const ranges = author.ranges.map(({from, to}) => `${from} a ${to}`).join(', ') || 'sem faixa';
    const percent = author.assigned ? Math.round((author.assignedHandled / author.assigned) * 100) : 0;
    console.log(`\n${author.author} (${ranges})`);
    console.log(`  faixa de ${author.assigned} clipes: concluídos ${author.assignedDone}, excluídos ${author.assignedDeleted}, tratados ${percent}%`);
    console.log(`  importados ${author.owned}: editados ${author.edited}, excluídos ${author.deleted}, `
      + `só revisados ${author.reviewed}, concluídos ${author.done}`);
  }
  const {unassigned} = result;
  console.log(`\nClipes fora da divisão: ${unassigned.length}${unassigned.length ? ` (${unassigned[0]} a ${unassigned.at(-1)})` : ''}`);
  console.log(`Clipes sem dono no mapa de rotulagem: ${result.unowned}`);
}

const commands = {baseline: runBaseline, export: runExport, import: runImport, status: runStatus};
try {
  ({values: options, positionals} = parseArgs({
    args: rest,
    allowPositionals: true,
    options: {
      author: {type: 'string'}, out: {type: 'string'}, force: {type: 'boolean'}, check: {type: 'boolean'},
      replace: {type: 'string', multiple: true},
    },
  }));
  if (!commands[command]) throw new Error(`Comando desconhecido: ${command}. Use baseline, export, import ou status.`);
  await commands[command]();
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
