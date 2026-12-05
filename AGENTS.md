# Visema Studio para agentes

O Visema Studio é um editor local para revisar os clipes de um dataset de leitura labial em português. Cada clipe tem MP4, WAV e TXT com o mesmo nome. O editor corta vídeo e áudio, corrige o texto e mantém os CSVs de labels do Auto-AVSR em sincronia. A equipe divide os clipes e junta o trabalho com pacotes de export e import.

O `README.md` é para as pessoas que rotulam. Mantenha o README curto. Detalhe técnico vai para `docs/`.

## Documentação

- [docs/editor.md](docs/editor.md) explica o dataset, o corte, o texto, o histórico, os labels e os limites do editor.
- [docs/juntar-rotulagens.md](docs/juntar-rotulagens.md) explica o export, o import, os conflitos, o mapa de rotulagem e o baseline.
- [docs/api.md](docs/api.md) é a referência da API HTTP.

## Código

```text
server/
	index.mjs           API, corte com FFmpeg e servidor Express com Vite
	config.mjs          caminhos do dataset, do baseline, da divisão e do tokenizer
	dataset.mjs         caminhos do trio, cópia para .history e .trash, troca de arquivos
	labels.mjs          tokenização SentencePiece e edição das linhas dos CSVs
	progress.mjs        clipes concluídos em .progress.json
	summary.mjs         totais e ranking por pessoa da tela inicial
	media.mjs           duração e quadros com ffprobe
	merge.mjs           export, import, status e responsável de cada clipe
	merge-cli.mjs       npm run baseline, export, import e status
	rebuild-labels.mjs  npm run labels
src/
	App.jsx             interface, fluxo principal e troca entre a tela inicial e o editor
	Home.jsx            tela inicial com o progresso do dataset e o ranking
	api.js              chamada à API que devolve a mensagem de erro do servidor
	percent.js          porcentagem concluída, arredondada para baixo
	Timeline.jsx        linha do tempo
	timeline.js         operações de blocos em quadros e timecode
	transcript.js       remoção das palavras de um trecho cortado
	useFramePlayer.js   reprodução quadro a quadro de vídeo e WAV
merge/
	assignments.json    faixa de clipes de cada pessoa
	baseline.json       sha256 dos arquivos do dataset original
tokenizer/            SentencePiece unigram5000_pt
```

## Comandos

| Comando | Uso |
| --- | --- |
| `npm ci` | Instala as dependências. Não troque o gerenciador de pacotes. |
| `npm run dev` | Sobe o servidor com o Vite em http://localhost:4173 |
| `npm test` | Roda `node --test`, que acha todo `*.test.js` e `*.test.mjs` |
| `npm run build` | Gera a interface em `dist/` |
| `npm run labels -- --check` | Confere os CSVs de labels contra os clipes |

O projeto usa Node com ESM, React 19, Vite e Express 5. Não há linter nem CI. Rode `npm test` e `npm run build` antes de entregar uma mudança.

## Regras

- O editor altera o dataset. Toda operação que troca ou apaga um arquivo guarda a versão anterior em `.history` ou `.trash` e mantém em sincronia a linha do CSV de labels e o `.progress.json`.
- O vídeo é cortado por índice de quadro. Não troque o corte por tempo.
- Não gere `merge/baseline.json` de novo. Pacotes de outro baseline são recusados.
- Uma mudança de comportamento ou correção de bug vem com teste em `node --test`.
- Não commite `dataset_root/`, `dist/`, pastas `rotulagem-*` nem cópias do dataset.
- A interface, o README, a documentação e os comentários do código são em português. Commits, branches e PRs são em inglês, no formato `<type>(<scope>): <description>`.
- Comentário no código explica uma regra que o código não mostra, como uma regra de quadro, de corte ou de sincronia. Não narre o que o código faz.
