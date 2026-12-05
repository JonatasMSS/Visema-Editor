# Juntar as rotulagens da equipe

Referência do export, do import e do mapa de rotulagem. O passo a passo para as pessoas está no [README](../README.md#mandar-a-sua-rotulagem-para-o-campelo). O código fica em `server/merge.mjs` e a linha de comando em `server/merge-cli.mjs`.

Cada pessoa rotula a própria faixa num dataset local. O dataset não vai para o Git. O export gera um pacote só com o que mudou. O coordenador aplica os pacotes num único dataset com o import.

## Arquivos

| Arquivo | Conteúdo |
| --- | --- |
| `merge/assignments.json` | Faixas de clipes por pessoa, `{"format": 1, "assignments": [{"author", "from", "to"}]}`. As faixas incluem as duas pontas e são comparadas pelo número do segmento. O editor usa o mesmo arquivo no filtro **Responsável**. |
| `merge/baseline.json` | sha256 do MP4, do WAV e do TXT de cada clipe do dataset original. |
| `dataset_root/.progress.json` | Clipes concluídos e a data, `{"done": {"segmento_00001": "<data ISO>"}}`. |
| `dataset_root/.merge.json` | Mapa de rotulagem do coordenador. Para cada clipe, quem definiu o estado atual, a data do export, a data do import e o sha256 dos arquivos. |

Um nome de pessoa aceita só `[a-z0-9-]`.

## O pacote

`npm run export -- --author <nome>` cria `rotulagem-<nome>-<AAAAMMDD>-<HHMM>` na pasta do projeto. `--out <pasta>` grava em outra pasta. As pastas `rotulagem-*` estão no `.gitignore`.

O pacote tem:

- `manifest.json`, com o estado final de cada clipe que a pessoa tocou.
- `files/`, só com os arquivos que mudaram em relação ao baseline.

Entram no pacote os clipes com arquivo diferente do baseline, os clipes excluídos, os clipes concluídos e os clipes salvos no editor. O export acha os clipes salvos pelas pastas em `dataset_root/.history`. Um clipe salvo que voltou ao original também entra, para que o coordenador desfaça a versão que a pessoa mandou antes.

O export lê o dataset inteiro e calcula o sha256 de cada arquivo. TXTs editados fora do editor também entram. Um clipe só com texto editado ocupa menos de 1 KB. Um clipe cortado leva o MP4 e o WAV novos, perto de 1 MB.

Os pacotes são cumulativos. Cada um leva todo o trabalho da pessoa até aquele momento.

## O que o export confere

| Caso | O que acontece |
| --- | --- |
| Clipes fora da faixa da pessoa | O pacote é criado e o comando lista os clipes. |
| Nome fora de `merge/assignments.json` | O comando para. `--force` aceita o nome. |
| Mais de 10% dos clipes do baseline sumiram | O comando para, porque o `DATASET_ROOT` deve estar errado. `--force` aceita se as exclusões forem reais. |
| Clipe com só parte dos arquivos | O comando para e lista os clipes, mesmo com `--force`. O arquivo que falta pode estar como `<arquivo>.replacing` na mesma pasta ou em `.history`. Para descartar o clipe, apague os três arquivos. |
| Nenhum clipe concluído | O pacote é criado com os clipes alterados e o comando avisa. As primeiras versões do editor não tinham o botão **Concluído**. |
| Clipe que não está no baseline | O clipe é ignorado e listado. |

## O import

`npm run import -- <pacote> [<pacote>...]` aplica os pacotes no dataset do coordenador, um de cada vez, na ordem dada. `--check` simula sem gravar. Com vários pacotes e `--check`, cada um é simulado sobre o dataset atual, sem os efeitos dos anteriores.

O pacote inteiro é recusado quando foi gerado com outro `merge/baseline.json`.

Para cada clipe do pacote:

| Estado do clipe no coordenador | O que o import faz |
| --- | --- |
| Original, ou a versão que a mesma pessoa mandou antes | Aplica a versão do pacote. |
| Igual à versão do pacote | Nada. Importar o mesmo pacote duas vezes não muda nenhum arquivo. |
| A pessoa desfez a edição e o clipe voltou ao original | Restaura o original a partir da cópia que o coordenador tem em `.history` ou `.trash`, conferida pelo sha256. Sem essa cópia, o clipe vira erro. |
| A mesma pessoa já mandou um pacote mais novo | Ignora a versão mais antiga. |
| Outra pessoa ou o coordenador mudou ou concluiu o clipe | Conflito. O clipe não é alterado. |

Ao aplicar uma versão, o import:

1. confere o sha256 de cada arquivo do pacote. Um arquivo danificado vira erro e o clipe não muda.
2. mede os quadros com `ffprobe` e calcula os tokens da versão nova. Se a medição falhar, o clipe vira erro e não muda.
3. guarda a versão atual em `.history`, ou em `.trash` quando o pacote exclui o clipe.
4. substitui os arquivos.
5. atualiza a linha do CSV de labels.
6. marca o clipe como concluído com a data em que a pessoa concluiu. O import nunca desmarca um clipe concluído.
7. registra a pessoa em `.merge.json`.

Clipes fora da faixa da pessoa também são aplicados. A regra de conflito já protege o trabalho dos outros. O relatório lista esses clipes.

O import pode ser repetido. Se ele parar no meio, rodar o mesmo comando termina o que faltou.

O comando sai com código 1 quando há conflito, erro ou pacote recusado.

### O coordenador também rotula

Se o coordenador rotula no mesmo dataset em que junta os pacotes, ele exporta o próprio pacote e o importa no próprio dataset antes de cada leva de pacotes. O import registra o nome dele no mapa e os clipes dele aparecem como já presentes. Sem esse passo, um clipe que ele editou ou concluiu vira conflito quando outro pacote traz o mesmo clipe.

## Conflitos

Um conflito acontece quando duas pessoas trabalharam no mesmo clipe. São três casos:

- Outro pacote já mudou o clipe e este pacote traz uma versão diferente.
- Outra pessoa só marcou o clipe como concluído.
- O coordenador concluiu ou mudou o clipe sem importar o próprio pacote.

O import não altera o clipe e mostra o identificador.

### Resolver um conflito

1. Compare as duas versões. A versão atual abre no editor. A versão do pacote está em `files/`, dentro da pasta do pacote.
2. Para manter a versão atual, não faça nada. O conflito aparece de novo a cada import desse pacote, e o clipe continua de fora.
3. Para ficar com a versão do pacote, feche o editor e importe o pacote de novo com `--replace` e os identificadores separados por vírgula. Use `--replace` com um pacote por vez.

   ```bash
   npm run import -- ../pacotes/rotulagem-khatly-20261205-1030 --replace segmento_01234,segmento_01240
   ```

Com `--replace`, a versão da outra pessoa passa a contar como conhecida, como o original. O import aplica a versão do pacote e guarda a anterior em `.history`. Isso também vale quando a outra pessoa só revisou o clipe ou quando o coordenador concluiu o clipe. O mapa passa a apontar para a pessoa do pacote e a marca de concluído continua. Daí em diante, o conflito aparece no pacote da outra pessoa.

Se o coordenador mudou os arquivos do clipe, o conflito continua mesmo com `--replace`, porque essa versão não está em nenhum pacote. Importe antes o pacote do coordenador ou volte o clipe ao original com a cópia mais antiga em `.history`, como em [restauração manual](editor.md#restauração-manual).

## `npm run status`

O comando lê `.merge.json`, `.progress.json` e `merge/assignments.json`. Para cada pessoa, mostra:

- a faixa: quantos clipes, quantos concluídos ou excluídos e o percentual tratado.
- os clipes importados dos pacotes dela: editados, excluídos, só revisados e concluídos.

No fim, mostra os clipes fora da divisão e os clipes sem dono no mapa.

```text
humberto (segmento_00001 a segmento_00500)
  faixa de 492 clipes: concluídos 3, excluídos 1, tratados 1%
  importados 5: editados 3, excluídos 1, só revisados 1, concluídos 3
```

`.merge.json` é gravado de forma atômica, como `.progress.json`. Não edite o arquivo à mão.

## Baseline

`merge/baseline.json` foi gerado uma vez com `npm run baseline`, a partir do dataset extraído do zip original, e está no Git. O export usa o baseline para achar o que cada pessoa mudou. O import usa o baseline para separar o original da edição de outra pessoa.

Não gere o baseline de novo. Pacotes feitos com outro baseline são recusados. O comando não sobrescreve o arquivo sem `--force`.
