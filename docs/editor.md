# Como o editor funciona

Referência do que o editor faz com os arquivos do dataset. O uso do dia a dia está no [README](../README.md#rotular-um-clipe). A API HTTP está em [api.md](api.md).

## Dataset

O editor espera esta estrutura dentro de `DATASET_ROOT`, que por padrão é `dataset_root/` na raiz do projeto:

```text
labels/                      CSVs de treino, validação e teste
ptbr/ptbr_video_seg24s/      segmento_XXXXX.mp4 e segmento_XXXXX.wav
ptbr/ptbr_text_seg24s/       segmento_XXXXX.txt
.progress.json               clipes concluídos
.history/                    versões anteriores, uma pasta por salvamento
.trash/                      clipes excluídos
```

Os nomes das pastas estão em `server/config.mjs`. As extensões e o prefixo `segmento_` estão fixos no código do servidor. A biblioteca lista os `.mp4`. Um clipe só abre se o `.wav` e o `.txt` com o mesmo nome também existirem.

O MP4 tem só vídeo. O áudio vem do WAV. A duração de referência é a do MP4, e o editor não confere se o WAV tem a mesma duração.

## Variáveis de ambiente

| Variável | Padrão | Uso |
| --- | --- | --- |
| `DATASET_ROOT` | `<projeto>/dataset_root` | Pasta do dataset |
| `PORT` | `4173` | Porta do servidor |
| `SP_MODEL` | `tokenizer/unigram5000_pt.model` | Modelo SentencePiece |
| `SP_UNITS` | `tokenizer/unigram5000_pt_units.txt` | Tabela de unidades |

Troque `SP_MODEL` e `SP_UNITS` só junto com o tokenizer usado no treino.

## Progresso

O editor abre na tela **Início**. Ela mostra quanto do dataset falta concluir, os totais de clipes concluídos e pendentes, os clipes marcados como concluídos nos últimos 7 dias e um ranking por pessoa. Os números são recalculados sempre que a tela abre.

O ranking conta cada clipe para a pessoa dona da faixa em `merge/assignments.json`, porque o `.progress.json` não guarda quem marcou o clipe. Clicar numa pessoa abre o editor com o filtro **Responsável** dessa pessoa. A porcentagem concluída é arredondada para baixo. Assim a tela só mostra 100% concluído, e 0% faltando, quando todos os clipes estão concluídos.

A tela conta o `.progress.json` deste computador. O trabalho das outras pessoas só entra depois do `npm run import`, que mantém a data original de cada marca.

Voltar para o **Início** não descarta as alterações não salvas. A aba **Editor** mostra um ponto verde enquanto houver alterações não salvas. O endereço http://localhost:4173/#editor abre o editor direto.

O botão **Marcar como concluído** grava o clipe em `dataset_root/.progress.json` com a data. Clicar de novo em **Concluído** devolve o clipe para os pendentes. Excluir um clipe remove a marca.

As abas **Pendentes**, **Concluídos** e **Todos** filtram a biblioteca. A aba inicial é **Pendentes**. O filtro **Responsável** limita a lista à faixa de uma pessoa em `merge/assignments.json`, e o contador, a barra e as abas passam a contar só essa faixa. O navegador lembra a aba e o responsável escolhidos.

## Linha do tempo

A linha do tempo trabalha em quadros inteiros. O cursor, as divisões e os cortes caem sempre numa fronteira de quadro. O timecode é `MM:SS:QQ`, com minutos, segundos e quadros.

Os blocos ficam na posição original do clipe. Um trecho removido continua visível como lacuna hachurada, e a reprodução pula as lacunas. Dividir um bloco não muda a mídia. Blocos vizinhos são fundidos ao salvar.

O ponto verde ao lado do número do quadro indica que o quadro mostrado pelo navegador é o quadro do cursor. `Ctrl` com a roda do mouse, ou o controle de zoom, amplia a linha do tempo até mostrar um quadro por célula.

Desfazer guarda até 20 estados na memória da página. Ele cobre divisões e cortes, não cada letra digitada. Carregar ou salvar o clipe zera o histórico. Depois de salvar, só a restauração manual volta a versão anterior.

## Corte

O servidor recebe os trechos mantidos, em segundos. Ele converte os limites para quadros com a taxa lida pelo `ffprobe` e funde os trechos vizinhos. Depois:

1. corta o vídeo por índice de quadro com `trim=start_frame=…:end_frame=…` e reinicia os tempos com `setpts`.
2. corta o WAV com `atrim` e `asetpts`, usando os mesmos limites em segundos.
3. concatena os trechos de vídeo e os de áudio na mesma ordem.

O vídeo sai em H.264 (`libx264`, CRF 18, preset `medium`, `faststart`) e sem faixa de áudio (`-an`). O áudio sai em WAV PCM de 16 bits (`pcm_s16le`). O vídeo é sempre recodificado, por isso o corte não precisa cair num keyframe.

Antes de trocar os arquivos, o servidor confere que o MP4 gerado tem exatamente o número de quadros mantidos.

Se só o texto mudou, o FFmpeg não roda. O servidor grava o TXT e recalcula os tokens.

## Texto ao cortar

Os TXTs não têm o tempo de cada palavra. Ao cortar um trecho, o editor:

1. separa a transcrição em palavras.
2. distribui as palavras por igual na duração mantida.
3. apaga as palavras cujo instante central cai no trecho cortado.

A estimativa erra quando a fala tem pausas longas ou muda de ritmo. A pessoa precisa conferir o texto antes de salvar. A lógica fica em `src/transcript.js`.

O texto salvo é normalizado como no dataset original: maiúsculas, NFC e espaços simples, em UTF-8. O texto não pode ficar vazio. Para descartar o clipe, use **Excluir clipe**.

## Salvar e excluir

| Operação | MP4 | WAV | TXT | CSV de labels |
| --- | --- | --- | --- | --- |
| Editar só o texto | Mantido | Mantido | Atualizado | Tokens recalculados |
| Cortar um trecho | Cortado | Cortado | Atualizado | Tokens e quadros recalculados |
| Excluir o clipe | Removido | Removido | Removido | Linha removida |

Antes de salvar, o servidor copia o MP4, o WAV, o TXT e a linha do clipe no CSV para `dataset_root/.history/<data-e-hora>/<identificador>/`. O CSV copiado tem o nome do CSV de origem, que indica o split.

Antes de excluir, o servidor faz a mesma cópia em `dataset_root/.trash/<data-e-hora>/<identificador>/`.

Nenhuma das duas pastas é limpa sozinha. Cada salvamento copia o clipe inteiro, então o uso de disco cresce. O export usa `.history` para achar os clipes salvos no editor, por isso a pasta precisa ficar até o fim da rotulagem.

O servidor bloqueia um segundo salvamento ou exclusão do mesmo clipe enquanto o primeiro roda e responde `409`. O bloqueio fica na memória e some quando o servidor reinicia.

### Troca dos arquivos

Cada arquivo é trocado em duas renomeações. O original vira `<arquivo>.replacing`, o arquivo novo recebe o nome original e o `.replacing` é apagado. A troca é segura para cada arquivo, mas não para o trio. Se o processo cair entre dois arquivos, o clipe fica com arquivos de versões diferentes. Se cair entre as duas renomeações, o arquivo fica só como `<arquivo>.replacing`. Nesse caso, renomeie o arquivo de volta. O export recusa um clipe incompleto, e o import mostra esse clipe como conflito.

### Restauração manual

A interface não restaura versões. Para recuperar uma versão:

1. pare o servidor.
2. ache a versão em `.history` ou `.trash` e confira que os três arquivos são da mesma pasta.
3. copie o MP4 e o WAV para `ptbr/ptbr_video_seg24s/`.
4. copie o TXT para `ptbr/ptbr_text_seg24s/`.
5. ponha a linha do CSV copiado no CSV de mesmo nome em `labels/`, no lugar da linha atual do clipe.
6. rode `npm run labels -- --check`.

Guarde uma cópia dos arquivos ativos antes de sobrescrever.

## Labels

Os CSVs em `dataset_root/labels/` são lidos pelo Auto-AVSR no treino. Eles não têm cabeçalho. Cada linha é:

```text
ptbr,ptbr_video_seg24s/segmento_00001.mp4,597,174 3 28 424 …
```

Os campos são o dataset, o caminho do MP4 a partir de `ptbr/`, o número de quadros do MP4 a 25 fps e os IDs SentencePiece da transcrição. O split é o CSV em que a linha está.

Os tokens seguem o `TextTransform` do Auto-AVSR. O texto é normalizado, dividido em peças pelo SentencePiece `unigram5000_pt` e cada peça vira o ID de `unigram5000_pt_units.txt`. O tokenizer roda no Node via WebAssembly, sem Python. `npm run labels -- --check` sobre os 2131 clipes do dataset não encontra nenhuma diferença com os CSVs originais.

O editor não cria linhas. Se um clipe não está em nenhum CSV, a mídia e o texto são salvos e a interface avisa, porque o split do clipe é desconhecido.

### `npm run labels`

| Comando | O que faz |
| --- | --- |
| `npm run labels -- --check` | Lista as diferenças e sai com código 1 se houver alguma |
| `npm run labels` | Recalcula tokens e quadros de todas as linhas |
| `npm run labels -- --prune` | Também remove as linhas cujo MP4 ou TXT não existe |

O script também lista os clipes que não estão em nenhum CSV, sem criar linhas. Linhas sem arquivo só saem com `--prune`, porque uma cópia parcial do dataset deixaria órfãs as linhas dos clipes ausentes. Antes de regravar, os CSVs vão para `.history/<data-e-hora>/labels/`.

Rode o script com o editor parado, porque um salvamento durante o reprocessamento pode ser sobrescrito. Use o script depois de editar arquivos fora do editor, restaurar uma versão ou trocar o tokenizer.

## Limites conhecidos

- O editor trabalha com um MP4, um WAV e um TXT por clipe. Não há várias faixas, legendas ou efeitos.
- Os trechos mantidos ficam na ordem original. Não dá para reordenar.
- O codec de saída é fixo.
- A linha do tempo não mostra forma de onda nem miniaturas.
- A busca lê os TXTs a cada consulta, sem índice.
- A API não tem login. Não exponha a porta fora da máquina.
- Não há controle de várias pessoas no mesmo dataset. Cada pessoa usa o próprio dataset, e o coordenador junta os pacotes como em [juntar-rotulagens.md](juntar-rotulagens.md).
- O editor não move clipes entre treino, validação e teste.

## Problemas

- **O salvamento falha.** Confira se o FFmpeg está no `PATH`, se há espaço em disco para o arquivo temporário e a cópia em `.history`, se o processo pode gravar na pasta e se outro programa está com o arquivo aberto. Os originais só são trocados depois que os arquivos novos foram gerados.
- **O áudio não acompanha o vídeo.** Compare as durações com `ffprobe -v error -show_entries format=duration -of default=nw=1:nk=1 <arquivo>` no MP4 e no WAV. O editor não corrige diferenças que já vêm da origem.
- **`npm start` não abre a página.** Rode `npm run build` antes. `npm start` serve a interface compilada em `dist/`.
