# Visema Studio

Editor local de segmentos audiovisuais para datasets compostos por um vídeo, um áudio e uma transcrição textual com o mesmo nome-base.

O projeto trabalha diretamente com a estrutura atual de `dataset_root`: cada `segmento_XXXXX.mp4` é associado ao `segmento_XXXXX.wav` e ao `segmento_XXXXX.txt`. A interface permite localizar e visualizar o segmento, reproduzir vídeo e áudio em sincronia, editar a transcrição, remover trechos pela linha do tempo e excluir o trio completo.

> **Atenção:** o editor altera arquivos do dataset. Antes de substituir ou excluir conteúdo, ele cria uma cópia de segurança local, mas ainda é recomendável manter um backup externo do dataset.

## Sumário

- [Funcionalidades](#funcionalidades)
- [Organização dos arquivos](#organização-dos-arquivos)
- [Tecnologias e decisões](#tecnologias-e-decisões)
- [Requisitos](#requisitos)
- [Instalação e execução](#instalação-e-execução)
- [Como usar](#como-usar)
- [Como o corte funciona](#como-o-corte-funciona)
- [Como o texto é sincronizado](#como-o-texto-é-sincronizado)
- [Salvamento, histórico e exclusão](#salvamento-histórico-e-exclusão)
- [Labels (CSVs)](#labels-csvs)
- [Juntar rotulagens da equipe](#juntar-rotulagens-da-equipe)
- [Configuração](#configuração)
- [Scripts disponíveis](#scripts-disponíveis)
- [API local](#api-local)
- [Estrutura do projeto](#estrutura-do-projeto)
- [Testes](#testes)
- [Limitações conhecidas](#limitações-conhecidas)
- [Solução de problemas](#solução-de-problemas)
- [Possíveis evoluções](#possíveis-evoluções)

## Funcionalidades

### Biblioteca de segmentos

- Lista os arquivos `.mp4` existentes em `dataset_root/ptbr/ptbr_video_seg24s`.
- Exibe 48 segmentos por página.
- Permite pesquisar pelo identificador ou por um trecho da transcrição.
- Mostra uma prévia textual de cada segmento.
- Solicita confirmação antes de trocar de segmento quando existem alterações não salvas.

### Acompanhamento de progresso

- O botão **Marcar como concluído**, no topo do editor, registra que o segmento já foi revisado; clicar de novo em **Concluído** o devolve para os pendentes.
- Segmentos concluídos aparecem na biblioteca com um ✓ e um selo **CONCLUÍDO** no preview.
- As abas **Pendentes**, **Concluídos** e **Todos** filtram a biblioteca e mostram quantos itens há em cada situação. A aba inicial é **Pendentes**, então o editor abre direto no próximo segmento não revisado; a última aba escolhida fica lembrada no navegador.
- O contador `concluídos / total` e a barra abaixo do título mostram o avanço geral.
- Marcar como concluído com alterações ainda não salvas pede confirmação.
- O registro fica em `dataset_root/.progress.json` (`{"done": {"segmento_00001": "<data ISO>"}}`), sobrevive a recarregamentos e pode ser editado ou apagado manualmente. Excluir um clipe remove também a marcação dele.

### Preview sincronizado

- Exibe o vídeo do arquivo `.mp4`.
- Reproduz o áudio do arquivo `.wav` simultaneamente.
- Corrige diferenças perceptíveis entre as posições do vídeo e do áudio durante a reprodução.
- Permite pausar, avançar ou retroceder um segundo ou um único quadro.
- Mostra a posição como timecode `MM:SS:QQ` (minutos, segundos, quadros) e o número do quadro.
- Indica com um ponto verde quando o quadro pintado pelo navegador é exatamente o quadro do cursor.
- Permite navegar pelo clipe arrastando o cursor da linha do tempo.
- Permite ajustar o volume do WAV sem alterar o arquivo original.
- Durante a prévia, ignora os intervalos já marcados para remoção.

O sistema usa o WAV como fonte de áudio. O MP4 esperado pelo dataset pode conter apenas a faixa de vídeo.

### Edição da transcrição

- O texto completo pode ser editado diretamente.
- O editor mostra a quantidade atual de palavras.
- Ao remover um intervalo audiovisual, tenta remover as palavras correspondentes àquele momento.
- A edição é salva em UTF-8 no arquivo `.txt` associado, normalizada como no dataset original: maiúsculas, NFC e espaços simples.
- A transcrição não pode ficar vazia; para descartar o segmento, use **Excluir clipe**.

### Labels sincronizados

- Salvar recalcula os tokens SentencePiece do texto e o número de quadros do vídeo e atualiza a linha do segmento no CSV de labels.
- Excluir o clipe remove a linha correspondente do CSV.
- `npm run labels` reprocessa todos os CSVs de uma vez. Detalhes em [Labels (CSVs)](#labels-csvs).

### Linha do tempo por blocos

Inspirada no CapCut, a linha do tempo trabalha em quadros inteiros: o cursor, as divisões e os cortes sempre caem numa fronteira de quadro.

| Ferramenta | Atalho | Efeito |
| --- | --- | --- |
| Dividir | `Ctrl+B` | Divide o bloco sob o cursor; o quadro atual passa a ser o primeiro do bloco da direita. |
| Excluir à esquerda | `Q` | Remove do início do bloco até o quadro anterior ao cursor. |
| Excluir à direita | `W` | Remove do quadro atual até o fim do bloco. |
| Excluir selecionado | `Delete` / `Backspace` | Remove o bloco selecionado (clique num bloco para selecioná-lo). |
| Desfazer / Refazer | `Ctrl+Z` / `Ctrl+Shift+Z` ou `Ctrl+Y` | Navega pelo histórico de edições. |

Navegação:

- arraste o cursor (alça branca), a régua ou um bloco para percorrer o vídeo; a imagem acompanha o arraste;
- `←` / `→` voltam ou avançam um quadro; com `Shift`, um segundo;
- `Home` / `End` vão ao primeiro ou ao último quadro;
- `Espaço` reproduz ou pausa;
- `Ctrl` + roda do mouse, ou o controle de zoom, ampliam a linha do tempo até o modo **Quadro a quadro**, em que cada quadro aparece como uma célula e o quadro atual fica destacado.

Os atalhos ficam desativados enquanto o foco está na transcrição.

Dividir um bloco não altera a mídia por si só: blocos adjacentes são fundidos ao salvar.

### Corte de segmentos

- Permite remover mais de um trecho antes de salvar.
- Exibe quais partes serão mantidas e quais serão removidas.
- Mostra as durações totais mantida e removida.
- Impede remover todos os quadros de um segmento. Para remover tudo, deve-se usar **Excluir clipe**.

### Exclusão completa

A opção **Excluir clipe** fica no menu **⋯** do cabeçalho do preview, longe dos botões de uso frequente, e pede confirmação. Ela remove em conjunto:

- `segmento_XXXXX.mp4`;
- `segmento_XXXXX.wav`;
- `segmento_XXXXX.txt`.

Depois da exclusão, o editor abre o segmento seguinte da lista.

## Como usar

### 1. Selecionar um segmento

1. Abra o editor no navegador.
2. Escolha um item na biblioteca lateral.
3. Use a busca para localizá-lo pelo nome ou pelo conteúdo do TXT.
4. Aguarde o carregamento do vídeo, áudio e transcrição.

### 2. Revisar o conteúdo

1. Use o botão de reprodução para iniciar MP4 e WAV juntos.
2. Arraste o cursor da linha do tempo ou clique na régua para navegar.
3. Use `−1s` e `+1s` para ajustes rápidos, e `◂` / `▸` (ou as setas do teclado) para andar quadro a quadro.
4. Corrija a transcrição diretamente no campo de texto quando necessário.

### 3. Remover trechos

1. Posicione o cursor no início ou no fim do trecho indesejado.
2. Use `Ctrl+B` para dividir o bloco, `Q` / `W` para excluir à esquerda ou à direita do cursor, ou selecione um bloco e pressione `Delete`.
3. Repita quantas vezes forem necessárias.

O corte ainda não é gravado no disco nessa etapa: a interface apenas atualiza a prévia, os blocos e a transcrição em memória. A linha do tempo representa:

- verde: blocos mantidos, numerados e com sua duração;
- vermelho hachurado: trechos removidos;
- contorno branco grosso: bloco selecionado;
- linha branca com alça: cursor de reprodução.

### 4. Desfazer um corte

Use **Desfazer** para voltar ao estado anterior à última divisão ou remoção, e **Refazer** para reaplicá-la.

O histórico de desfazer:

- existe apenas na memória da página;
- mantém no máximo 20 estados;
- cobre divisões e remoções ainda não salvas;
- não registra cada caractere digitado;
- é reiniciado ao carregar ou salvar o segmento;
- não desfaz um salvamento concluído.

Para reverter um salvamento concluído, restaure manualmente uma versão de `.history`.

### 5. Salvar

1. Clique em **Salvar alterações**.
2. Confira a duração que será removida.
3. Confirme a operação.
4. Aguarde o término do FFmpeg.

Depois do salvamento:

- MP4, WAV e TXT continuam com seus nomes originais;
- MP4 e WAV passam a conter somente os trechos mantidos;
- a linha do segmento no CSV de labels recebe os novos tokens e o novo número de quadros;
- a versão anterior do trio e da linha do CSV é preservada em `.history`;
- o segmento é recarregado com sua nova duração e o texto normalizado.

Se somente o texto foi alterado, o FFmpeg não é executado e apenas o TXT e os tokens são atualizados. Mesmo assim, uma cópia do trio anterior é armazenada no histórico.

### 6. Excluir o segmento inteiro

1. Clique no botão **⋯** no canto do cabeçalho do preview.
2. Escolha **Excluir clipe…**.
3. Confirme a exclusão do MP4, WAV e TXT.
4. O trio deixa de aparecer na biblioteca, sua linha é removida do CSV de labels e o editor abre o próximo segmento.

Os arquivos e a linha do CSV são copiados para `.trash` antes de serem removidos.

## Como o corte funciona

O backend recebe uma lista ordenada dos intervalos que devem ser mantidos. Os limites são convertidos para quadros inteiros com a taxa de quadros lida pelo `ffprobe`, e intervalos adjacentes são fundidos. Para cada intervalo:

1. o vídeo é recortado com `trim=start_frame=…:end_frame=…`, por índice de quadro e sem depender de arredondamento de tempo;
2. seus timestamps são reiniciados com `setpts`;
3. os trechos de vídeo são concatenados;
4. o WAV é processado separadamente com `atrim` e `asetpts`;
5. os trechos de áudio são concatenados na mesma ordem.

O vídeo final usa:

```text
codec: libx264
CRF: 18
preset: medium
áudio incorporado no MP4: removido
faststart: habilitado
```

O áudio final usa WAV PCM de 16 bits (`pcm_s16le`).

Os cortes são reencodificados. Isso permite respeitar tempos que não coincidem com keyframes, mas consome CPU e não preserva o fluxo de vídeo bit a bit.

## Como o texto é sincronizado

Os TXT atuais não contêm timestamps de palavras. Portanto, o editor não sabe o instante exato em que cada palavra foi pronunciada.

Ao remover um intervalo, ele faz uma estimativa:

1. separa a transcrição atual em palavras;
2. distribui as palavras uniformemente pela duração ainda mantida;
3. estima o instante central de cada palavra;
4. remove as palavras cujo instante estimado está no intervalo excluído.

Essa associação é somente proporcional. Ela serve como ponto de partida para revisão humana, mas não substitui alinhamento forçado, timestamps por palavra ou uma nova transcrição automática.

Se a fala tiver pausas longas, mudanças de velocidade ou palavras concentradas em parte do clipe, o texto removido pode não corresponder exatamente ao áudio cortado. Revise o TXT antes de salvar.

## Salvamento, histórico e exclusão

### Histórico de salvamento

Antes de substituir os arquivos ativos, o backend copia o trio original e a linha do segmento no CSV de labels para:

```text
dataset_root/.history/<data-e-hora>/<identificador>/
```

Exemplo:

```text
dataset_root/.history/2026-09-24T15-10-02-115Z/segmento_00001/
├── segmento_00001.mp4
├── segmento_00001.wav
├── segmento_00001.txt
└── ptbr_train_transcript_lengths_seg24s.csv   # só a linha deste segmento
```

O CSV do snapshot tem o nome do CSV de origem, o que indica o split do segmento. Cada salvamento cria uma pasta. O editor não elimina versões antigas automaticamente.

### Lixeira de exclusão

Antes de excluir completamente, o backend copia o trio e a linha do CSV de labels para:

```text
dataset_root/.trash/<data-e-hora>/<identificador>/
```

Depois remove MP4, WAV e TXT dos diretórios ativos e a linha do CSV.

### Restauração manual

Ainda não existe restauração na interface. Para recuperar uma versão:

1. pare o servidor;
2. localize a versão em `.history` ou `.trash`;
3. confirme que os três arquivos pertencem ao mesmo snapshot;
4. copie MP4 e WAV para `ptbr/ptbr_video_seg24s`;
5. copie o TXT para `ptbr/ptbr_text_seg24s`;
6. recoloque a linha do CSV do snapshot no CSV de mesmo nome em `labels` (substituindo a linha atual do segmento, se houver);
7. reinicie o servidor e confira com `npm run labels -- --check`.

Se já existirem arquivos ativos com o mesmo nome, preserve uma cópia deles antes da restauração.

### Substituição dos arquivos

Cada arquivo é substituído por meio de um arquivo temporário no mesmo diretório. O original passa brevemente a usar o sufixo `.replacing`; depois o resultado recebe o nome original.

Essa proteção é individual. O conjunto MP4/WAV/TXT não usa uma única transação de filesystem. Uma falha extrema entre as três substituições pode deixar arquivos de versões diferentes nos diretórios ativos. O snapshot em `.history` permite recuperar manualmente essa situação.

## Labels (CSVs)

Os CSVs de `dataset_root/labels` são lidos pelo Auto-AVSR no treino. Não têm cabeçalho e cada linha contém:

```text
ptbr,ptbr_video_seg24s/segmento_00001.mp4,597,174 3 28 424 …
│    │                                    │   └─ IDs SentencePiece da transcrição
│    │                                    └───── número de quadros do MP4 (25 fps)
│    └────────────────────────────────────────── caminho do MP4 relativo a ptbr/
└─────────────────────────────────────────────── dataset
```

O split (treino, validação ou teste) é dado pelo CSV em que a linha está.

### Atualização automática no editor

| Operação | MP4 | WAV | TXT | CSV de labels |
| --- | --- | --- | --- | --- |
| Editar somente o texto | Mantido | Mantido | Atualizado | Tokens recalculados |
| Remover um intervalo | Recortado | Recortado | Atualizado | Tokens e quadros recalculados |
| Excluir o clipe | Removido | Removido | Removido | Linha removida |

Os tokens são gerados como no notebook de preparação do dataset (`TextTransform` do Auto-AVSR): o texto é normalizado (NFC, espaços simples, maiúsculas), dividido em peças pelo SentencePiece `unigram5000_pt` e cada peça é convertida no ID de `unigram5000_pt_units.txt`. O modelo e as unidades ficam em `tokenizer/` e são executados no próprio Node (WebAssembly), sem Python. Recalcular os 686 TXTs do dataset local reproduz exatamente os IDs gravados nos CSVs originais.

O número de quadros gravado é o do MP4 recortado; antes de substituir os arquivos, o backend confere que o vídeo gerado tem exatamente os quadros mantidos.

O editor não cria linhas novas: se um segmento não constar de nenhum CSV, mídia e texto são salvos e a interface avisa que os labels não foram encontrados.

### Reprocessamento em lote

```powershell
npm run labels -- --check   # só relata divergências; sai com código 1 se houver
npm run labels              # regrava tokens e quadros de todas as linhas
npm run labels -- --prune   # também remove linhas cujo MP4 ou TXT não existe
```

O script percorre todas as linhas dos CSVs, tokeniza novamente cada TXT e lê o número de quadros de cada MP4 com `ffprobe`. Ele também informa clipes que não constam de nenhum CSV, sem adicioná-los, já que o split seria desconhecido.

Linhas sem arquivos só são removidas com `--prune`, porque uma cópia parcial do dataset deixaria órfãs todas as linhas dos clipes ausentes. Antes de regravar, os CSVs anteriores são copiados para `.history/<data-e-hora>/labels/`.

Use o reprocessamento após editar arquivos fora do editor, restaurar snapshots ou trocar o tokenizer. Rode-o com o editor parado: um salvamento feito durante o reprocessamento pode ser sobrescrito.

## Juntar rotulagens da equipe

A equipe divide os clipes do mesmo dataset e cada pessoa rotula a sua parte no próprio computador, com o editor. O dataset não vai para o GitHub. Para juntar o trabalho, cada pessoa gera um pacote pequeno só com o que mudou e uma pessoa, o coordenador, aplica todos os pacotes num único dataset.

### Divisão dos clipes

A divisão fica em `merge/assignments.json`. Cada faixa inclui as duas pontas e vale pelo número do segmento. Alguns números não existem no dataset, por isso as faixas têm menos de 500 clipes.

| Pessoa | Faixa | Clipes |
| --- | --- | --- |
| humberto | `segmento_00001` a `segmento_00500` | 492 |
| jonatas | `segmento_00501` a `segmento_01000` | 475 |
| khatly | `segmento_01001` a `segmento_01500` | 478 |
| campelo | `segmento_01501` a `segmento_02000` | 477 |
| ninguém | `segmento_02001` a `segmento_02217` | 209 |

### O que cada pessoa faz

1. Feche o editor (Ctrl+C no terminal do `npm run dev`).
2. Atualize o projeto e gere o pacote com o seu nome da tabela acima:

   ```bash
   git pull
   npm ci
   npm run export -- --author humberto
   ```

   Se o seu dataset fica fora da pasta do projeto, defina antes o mesmo [`DATASET_ROOT`](#dataset_root) que você usa no `npm run dev`.
3. O comando cria, na pasta do projeto, a pasta `rotulagem-<nome>-<data>-<hora>` e mostra quantos clipes têm texto editado, mídia cortada, foram excluídos ou só revisados.
4. Compacte essa pasta em `.zip` e envie ao coordenador pelo Google Drive, por e-mail ou como preferir.

O pacote leva um `manifest.json` com o estado de cada clipe que você tocou e, em `files/`, só os arquivos que mudaram. Um clipe que você salvou no editor entra mesmo que tenha voltado ao original, para que o coordenador também desfaça a versão que você mandou antes. Um clipe com texto editado ocupa menos de 1 KB. Um clipe cortado leva o MP4 e o WAV novos, perto de 1 MB. O export lê o dataset inteiro para achar as mudanças, inclusive TXTs editados fora do editor, e leva de alguns segundos a poucos minutos.

O export avisa ou para nestes casos:

- **Clipes fora da sua faixa.** Você alterou ou concluiu clipes de outra pessoa. O pacote é criado, mas confira se foi engano.
- **Nome fora da divisão.** O comando para, para evitar erros de digitação como `humbreto`. Use `--force` só se o nome estiver certo.
- **Dataset incompleto.** Se mais de 10% dos clipes originais não existirem, o comando para. Confira se o `DATASET_ROOT` aponta para o dataset certo. Use `--force` só se as exclusões forem reais.
- **Clipe incompleto.** Se um clipe tem só parte dos arquivos (falta o MP4, o WAV ou o TXT), o comando para e lista os clipes, mesmo com `--force`. Recupere o arquivo que falta, que pode estar como `<arquivo>.replacing` na mesma pasta ou em `.history`, e exporte de novo. Para descartar o clipe, exclua os três arquivos.
- **Nenhum clipe concluído.** As primeiras versões do editor não tinham o botão Concluído. Nesse caso só os clipes alterados entram no pacote.

Use `--out <pasta>` para gravar o pacote em outra pasta.

### O que o coordenador faz

1. Rode `git pull` e `npm ci` e feche o editor.
2. Descompacte os pacotes recebidos. Para ver o que aconteceria sem gravar nada, use `--check`. Com vários pacotes, cada um é simulado sobre o dataset atual, sem contar o que os anteriores mudariam.

   ```bash
   npm run import -- ../pacotes/rotulagem-humberto-20261204-1909 --check
   ```

3. Importe os pacotes, um ou vários de uma vez:

   ```bash
   npm run import -- ../pacotes/rotulagem-humberto-20261204-1909 ../pacotes/rotulagem-khatly-20261205-1030
   ```

4. Confira os labels e o andamento:

   ```bash
   npm run labels -- --check
   npm run status
   ```

Para cada pacote, o import mostra quantos clipes foram aplicados e quantos já estavam presentes, os conflitos e os erros com os identificadores, e os clipes fora da faixa da pessoa. Clipes fora da faixa também são aplicados, porque a regra de conflito já protege o trabalho dos outros. O comando sai com código 1 quando há conflito, erro ou pacote recusado.

O que o import faz com cada clipe:

- **Aplica** a versão do pacote quando o clipe do coordenador ainda é o original ou a versão que a mesma pessoa enviou antes. Antes de substituir, mede quadros e tokens da versão nova e guarda a versão atual em `.history` (ou em `.trash`, se o pacote exclui o clipe), como o editor faz. Se a medição falhar, por exemplo sem o FFprobe, o clipe vira erro e não é alterado. Depois atualiza a linha do CSV de labels, marca o clipe como concluído com a data em que a pessoa concluiu e registra a pessoa no mapa de rotulagem.
- **Não faz nada** quando o clipe já está igual ao do pacote. Importar o mesmo pacote duas vezes não altera nenhum arquivo.
- **Volta ao original** um clipe que a pessoa desfez no editor. O pacote não leva esses arquivos, porque são os originais. O import usa a cópia do original que o próprio coordenador guardou em `.history` ou `.trash`, conferida pelo sha256. Sem essa cópia, o clipe vira erro e não é alterado.
- **Ignora** a versão de um pacote mais antigo quando a mesma pessoa já mandou uma mais nova.
- **Nunca desmarca** um clipe concluído.
- **Confere o sha256** de cada arquivo do pacote antes de usá-lo. Um arquivo danificado, por exemplo num download incompleto, vira erro e o clipe não é alterado.

O pacote inteiro é recusado quando foi gerado com outro `merge/baseline.json`. Se o import parar no meio (falta de energia, Ctrl+C), rode o mesmo comando de novo. Ele termina o que faltou.

Se o coordenador também rotula no mesmo dataset em que junta os pacotes, ele exporta o próprio pacote e o importa no próprio dataset antes de importar os pacotes dos outros. Repita isso antes de cada nova leva de pacotes. Os clipes dele aparecem como já presentes e o import só registra o nome dele no mapa. Sem esse passo, um clipe que ele editou ou concluiu aparece como conflito quando outro pacote o traz.

### Conflitos

Conflito quer dizer que o clipe no dataset do coordenador já foi mudado por outra pessoa (por outro pacote ou pelo próprio coordenador) e o pacote traz uma versão diferente. Também é conflito quando outra pessoa só tinha marcado o clipe como concluído, ou quando o coordenador concluiu o clipe no próprio dataset sem ter importado o próprio pacote. Em todos os casos, duas pessoas trabalharam no mesmo clipe. O import não mexe no clipe e mostra o identificador.

#### Resolver um conflito

1. Compare as duas versões. A atual abre no editor. A do pacote está em `files/` dentro da pasta do pacote, só com os arquivos que mudaram.
2. Para manter a versão atual, não faça nada. O conflito volta a aparecer sempre que esse pacote for importado, e o import continua pulando o clipe.
3. Para ficar com a versão do pacote, feche o editor e importe o pacote de novo com `--replace` e os identificadores, separados por vírgula. Use `--replace` com um pacote por vez.

   ```bash
   npm run import -- ../pacotes/rotulagem-khatly-20261205-1030 --replace segmento_01234,segmento_01240
   ```

   Nesses clipes, a versão da outra pessoa passa a contar como conhecida, como o original. O import aplica a versão do pacote e guarda a anterior em `.history`, inclusive quando a outra pessoa só tinha revisado o clipe (concluído sem mudar nada) ou quando foi o coordenador quem o concluiu. Restaurar o original não resolvia esse caso, porque o clipe revisado já é o original. O mapa passa a apontar para a pessoa do pacote e a marca de concluído fica. A partir daí, quem mostra o conflito é o pacote da outra pessoa.

Se o próprio coordenador mudou os arquivos do clipe, o conflito continua mesmo com `--replace`, porque essa versão não está em nenhum pacote. Importe antes o pacote do coordenador, como em [O que o coordenador faz](#o-que-o-coordenador-faz), ou volte o clipe ao original com a cópia mais antiga em `.history`, como em [Restauração manual](#restauração-manual).

### Mapa de rotulagem e `npm run status`

O import registra em `dataset_root/.merge.json`, um clipe por linha, quem definiu o estado atual de cada clipe: a pessoa, a data do export, a data do import e o sha256 dos arquivos que ela mandou. O arquivo é gravado de forma atômica, como o `.progress.json`. Não o edite à mão.

`npm run status` lê o mapa, o `.progress.json` e a divisão e mostra, para cada pessoa:

- **Faixa:** quantos clipes ela tem, quantos estão concluídos ou excluídos e o percentual tratado.
- **Importados:** quantos clipes vieram dos pacotes dela, separados em editados, excluídos e só revisados, e quantos estão concluídos.

No fim aparecem os clipes fora da divisão e os clipes que ainda não têm dono no mapa.

```text
humberto (segmento_00001 a segmento_00500)
  faixa de 492 clipes: concluídos 3, excluídos 1, tratados 1%
  importados 5: editados 3, excluídos 1, só revisados 1, concluídos 3
```

### Baseline

`merge/baseline.json` guarda o sha256 do MP4, do WAV e do TXT de cada clipe do dataset original, um clipe por linha. É com ele que o export descobre o que cada pessoa mudou e que o import separa o original da edição de outra pessoa. Ele foi gerado uma vez com `npm run baseline` a partir do dataset extraído do zip original e está no Git. Não o regere: pacotes feitos com outro baseline são recusados. O comando não sobrescreve o arquivo sem `--force`.

### Regras

- Rotule só os clipes da sua faixa. Um clipe trabalhado por duas pessoas vira conflito.
- Não apague o `.progress.json` do seu dataset. É dele que vem a lista de clipes concluídos.
- Exporte de novo quando quiser. Cada pacote leva todo o seu trabalho até aquele momento, então o coordenador pode importar só o mais recente.
- Os pacotes são cumulativos. Importar um pacote antigo depois de um novo não desfaz nada.
- Feche o editor antes de exportar ou importar.

## Configuração

### `DATASET_ROOT`

Por padrão, o backend procura o dataset em `<pasta-do-projeto>/dataset_root`.

Para usar outro diretório, defina `DATASET_ROOT` antes de iniciar:

```powershell
$env:DATASET_ROOT = "D:\datasets\meu_dataset"
npm run dev
```

Em Bash:

```bash
DATASET_ROOT=/dados/meu_dataset npm run dev
```

O diretório ainda precisa conter as subpastas fixas:

```text
labels
ptbr/ptbr_video_seg24s
ptbr/ptbr_text_seg24s
```

### `SP_MODEL` e `SP_UNITS`

Caminhos do modelo SentencePiece e da tabela de unidades. Por padrão, `tokenizer/unigram5000_pt.model` e `tokenizer/unigram5000_pt_units.txt`. Troque-os apenas junto com o tokenizer usado no treino.

### `PORT`

A porta padrão é `4173`.

```powershell
$env:PORT = "5000"
npm run dev
```

Em Bash:

```bash
PORT=5000 npm run dev
```

## Scripts disponíveis

| Comando | Descrição |
| --- | --- |
| `npm run dev` | Inicia Express e Vite em desenvolvimento |
| `npm run build` | Gera a interface otimizada em `dist` |
| `npm start` | Serve a API e o conteúdo já compilado |
| `npm test` | Executa os testes da lógica de edição |
| `npm run labels` | Reprocessa os CSVs de labels (`--check`, `--prune`) |
| `npm run baseline` | Grava `merge/baseline.json` a partir do dataset original (`--force` para regravar) |
| `npm run export -- --author <nome>` | Cria o pacote com a sua rotulagem (`--out`, `--force`) |
| `npm run import -- <pacote>...` | Aplica pacotes no dataset do coordenador (`--check` só simula, `--replace <id>,...` resolve conflitos a favor do pacote) |
| `npm run status` | Mostra o andamento de cada pessoa e o mapa de rotulagem |

## API local

A interface usa uma API HTTP fornecida pelo próprio servidor.

### Listar segmentos

```http
GET /api/clips?page=1&limit=48&query=termo
```

| Parâmetro | Padrão | Limites | Descrição |
| --- | --- | --- | --- |
| `page` | `1` | mínimo `1` | Página solicitada |
| `limit` | `48` | de `12` a `100` | Itens por página |
| `query` | vazio | — | Busca no identificador e nos TXTs |

Resposta resumida:

```json
{
  "items": [{"id": "segmento_00001", "text": "Início da transcrição..."}],
  "page": 1,
  "pages": 45,
  "total": 2131
}
```

### Ler um segmento

```http
GET /api/clips/segmento_00001
```

```json
{
  "id": "segmento_00001",
  "text": "Transcrição completa",
  "duration": 23.88,
  "fps": 25,
  "frames": 597
}
```

### Marcar como concluído

```http
PUT /api/clips/segmento_00001/done
Content-Type: application/json

{"done": true}
```

```json
{"id": "segmento_00001", "done": true, "doneAt": "2026-10-01T23:15:00.000Z"}
```

A listagem aceita `status=pending|done|all`, inclui `done` em cada item e devolve `doneCount` e `clipCount` (totais sem filtro). A leitura de um segmento também traz `done` e `doneAt`.

### Acessar a mídia

```http
GET /media/segmento_00001/video
GET /media/segmento_00001/audio
```

### Salvar texto e intervalos mantidos

```http
POST /api/clips/segmento_00001/save
Content-Type: application/json
```

```json
{
  "text": "Texto revisado",
  "ranges": [
    {"start": 0, "end": 4.5},
    {"start": 7.2, "end": 12.8}
  ]
}
```

Os intervalos representam as partes **mantidas**, não as removidas. Precisam ser válidos, não podem se sobrepor e são processados em ordem cronológica.

Resposta:

```json
{"ok": true, "duration": 10.1, "labels": "updated"}
```

O texto é normalizado antes de ser salvo e não pode ficar vazio. `labels` vale `"missing"` quando o segmento não consta de nenhum CSV.

### Excluir o trio

```http
DELETE /api/clips/segmento_00001
```

```json
{
  "ok": true,
  "recoverableAt": ".../dataset_root/.trash/.../segmento_00001",
  "labels": "removed"
}
```

### Erros

Em caso de falha, a API normalmente responde com status `400`, `404` ou `409`:

```json
{"error": "Descrição do problema"}
```

O status `409` indica que o mesmo segmento já está sendo processado.

## Estrutura do projeto

```text
.
├── index.html             # entrada HTML
├── package.json           # dependências e scripts
├── package-lock.json      # versões das dependências
├── merge/
│   ├── baseline.json      # sha256 dos arquivos do dataset original
│   └── assignments.json   # faixa de clipes de cada pessoa
├── server/
│   ├── index.mjs          # API, FFmpeg, histórico e servidor
│   ├── config.mjs         # caminhos do dataset e do tokenizer
│   ├── dataset.mjs        # caminhos do trio, snapshot e substituição de arquivos
│   ├── merge.mjs          # export, import e andamento das rotulagens da equipe
│   ├── merge-cli.mjs      # npm run baseline, export, import e status
│   ├── merge.test.mjs     # testes da junção das rotulagens
│   ├── media.mjs          # leitura de duração e quadros com ffprobe
│   ├── labels.mjs         # tokenização e edição das linhas dos CSVs
│   ├── labels.test.mjs    # testes de tokenização e dos CSVs
│   ├── rebuild-labels.mjs # reprocessamento em lote (npm run labels)
│   ├── progress.mjs       # registro de segmentos concluídos (.progress.json)
│   └── progress.test.mjs  # testes do registro de progresso
├── tokenizer/             # SentencePiece unigram5000_pt (.model e _units.txt)
├── vite.config.js         # configuração do Vite/React
├── src/
│   ├── App.jsx            # interface e fluxo principal
│   ├── Timeline.jsx       # linha do tempo: blocos, régua, cursor e zoom
│   ├── useFramePlayer.js  # reprodução e busca quadro a quadro (vídeo + WAV)
│   ├── timeline.js        # operações de blocos em quadros e timecode
│   ├── timeline.test.js   # testes da lógica de quadros e blocos
│   ├── transcript.js      # remoção proporcional das palavras de um trecho cortado
│   ├── transcript.test.js # teste da remoção de palavras
│   ├── main.jsx           # inicialização do React
│   └── styles.css         # apresentação visual
├── dataset_root/          # dados locais; ignorados pelo Git
└── dist/                  # build; ignorado pelo Git
```

## Testes

```powershell
npm test
```

O `npm test` encontra sozinho todo arquivo `*.test.js` e `*.test.mjs` do projeto. Os testes confirmam que cortar um intervalo remove as palavras estimadas dentro dele, e cobrem a lógica de quadros: ida e volta tempo → quadro em várias taxas, divisão, exclusão à esquerda/direita, exclusão de bloco, fusão de blocos adjacentes, timecode e régua. Os testes de labels conferem a normalização, comparam a tokenização com uma linha real do CSV original e cobrem a atualização e remoção de linhas, inclusive com gravações simultâneas.

Os testes da junção das rotulagens montam datasets temporários com bytes falsos no lugar da mídia e cobrem o export (texto editado, mídia cortada, exclusão, clipe só concluído, clipes fora da faixa, dataset incompleto, clipe com arquivo faltando) e o import: aplicação com histórico, labels, progresso e mapa, reimportação sem nenhuma alteração, conflito entre duas pessoas, alteração do coordenador preservada, resolução de conflito pelo original e com `--replace`, clipe concluído pelo coordenador, pacote mais novo e mais antigo da mesma pessoa em qualquer ordem, edição desfeita de volta ao original, falha na medição, exclusão para `.trash`, arquivo corrompido, clipe incompleto no manifest, importação interrompida no meio, baseline diferente e datas de conclusão preservadas.

A precisão quadro a quadro também foi conferida num navegador real com uma cópia isolada de um segmento a 25 fps: os pixels exibidos após setas, arraste e cliques com zoom foram comparados com os quadros extraídos pelo FFmpeg; a reprodução atravessou um trecho removido sem exibir quadros dele; e o MP4 salvo continha exatamente os quadros mantidos.

Para verificar o bundle de produção:

```powershell
npm run build
```

Durante o desenvolvimento inicial, o fluxo de integração foi validado com uma cópia isolada de um segmento: dois intervalos foram concatenados, MP4 e WAV terminaram com a mesma duração, o TXT foi atualizado, o histórico foi criado e a exclusão conjunta foi confirmada.

## Limitações conhecidas

### Alinhamento textual aproximado

Não há timestamps por palavra. A remoção textual é proporcional e pode selecionar palavras diferentes das realmente pronunciadas. A revisão humana é necessária.

### Labels de segmentos fora dos CSVs

O editor só atualiza linhas existentes. Um segmento ausente de todos os CSVs não ganha linha nova, porque o split dele é desconhecido. Consulte [Labels (CSVs)](#labels-csvs).

### Formato de dataset fixo

As subpastas `ptbr/ptbr_video_seg24s` e `ptbr/ptbr_text_seg24s`, as extensões e o prefixo `segmento_` estão definidos no backend. Não há tela de importação.

### Um trio por segmento

Não há múltiplas faixas, legendas, imagens, efeitos, transições ou sobreposições. O editor trabalha com um MP4, um WAV e um TXT por identificador.

### Sem reordenação

Os trechos mantidos continuam em ordem cronológica. Não é possível arrastar e reordenar partes.

### Codec de saída fixo

O vídeo sempre é recodificado em H.264 com `libx264`; o áudio, em PCM de 16 bits. A interface não oferece outros codecs ou contêineres.

### MP4 final sem áudio incorporado

O backend usa `-an` ao gerar o MP4. O áudio final existe apenas no WAV associado, conforme a organização atual do dataset.

### Duração baseada no MP4

A duração de referência vem do MP4. O editor pressupõe que o WAV está alinhado e tem duração compatível; não verifica divergências automaticamente.

### Sem waveform ou miniaturas

A linha do tempo representa blocos mantidos, removidos e selecionados, sem miniaturas do vídeo.

### Linha do tempo em tempo de origem

Os blocos ficam na posição original do clipe e os trechos removidos continuam visíveis como lacunas; diferentemente do CapCut, os blocos seguintes não se deslocam para preencher o espaço. A reprodução pula as lacunas.

### Desfazer limitado

**Desfazer** cobre cortes ainda não salvos, não cada alteração textual. Depois de salvar, a reversão depende do histórico em disco.

### Restauração manual

`.history` e `.trash` são acessíveis apenas pelo filesystem. Não há seletor de versões na interface.

### Crescimento do armazenamento

Não existe limpeza automática. Cada salvamento copia o trio para `.history`, e cada exclusão mantém uma cópia em `.trash`. O uso de disco pode crescer rapidamente.

### Operação não transacional entre os três arquivos

MP4, WAV e TXT são substituídos individualmente. Uma interrupção entre as substituições pode exigir restauração manual.

Se o processo cair entre as duas renomeações de um arquivo, o anterior fica como `<arquivo>.replacing` e o nome original some. O export recusa o clipe incompleto e, no import, o clipe aparece como conflito. Para corrigir, renomeie `<arquivo>.replacing` de volta para o nome original.

### Processamento local e bloqueio em memória

O servidor impede um segundo salvamento do mesmo identificador enquanto o primeiro está em andamento. O bloqueio não é persistente e desaparece ao reiniciar o processo.

### Pesquisa sem índice

A busca textual lê transcrições para encontrar correspondências. Isso atende alguns milhares de segmentos, mas pode ficar lento em datasets muito grandes.

### Sem autenticação

A API não possui login ou autorização. Foi criada para uso local. Não exponha a porta à internet ou a uma rede não confiável.

### Uso por uma pessoa

Não existe controle de colaboração entre navegadores, usuários ou várias instâncias do servidor. Para dividir o trabalho entre várias pessoas, cada uma usa o próprio dataset e o coordenador junta os pacotes, como em [Juntar rotulagens da equipe](#juntar-rotulagens-da-equipe).

### Sem gerenciamento de splits e metadados

O editor não move segmentos entre treino, validação e teste.

### Cobertura de testes pequena

A lógica central possui teste automatizado, mas interface, API completa e combinações de codecs ainda não têm uma suíte abrangente.

## Solução de problemas

### FFmpeg ou FFprobe não encontrado

Um sintoma comum é `spawn ffmpeg ENOENT`. Instale o FFmpeg, adicione seus executáveis ao `PATH`, reabra o terminal e confirme:

```powershell
ffmpeg -version
ffprobe -version
```

### O segmento aparece, mas não abre

A biblioteca é formada pelos MP4. Confirme que o trio existe com o mesmo nome-base:

```text
ptbr/ptbr_video_seg24s/segmento_XXXXX.mp4
ptbr/ptbr_video_seg24s/segmento_XXXXX.wav
ptbr/ptbr_text_seg24s/segmento_XXXXX.txt
```

Confira também as permissões de leitura.

### O salvamento falha

Verifique:

- se FFmpeg e FFprobe estão no `PATH`;
- se há espaço para o arquivo temporário e o snapshot;
- se o processo tem permissão de escrita;
- se MP4, WAV e TXT ainda existem;
- se outro salvamento está em andamento;
- se os arquivos não estão bloqueados por outro programa.

Os originais só começam a ser substituídos depois que os resultados temporários foram gerados com sucesso.

### O áudio não acompanha o vídeo

O editor pressupõe que os arquivos começam no mesmo instante. Confira as durações:

```powershell
ffprobe -v error -show_entries format=duration -of default=nw=1:nk=1 "caminho\segmento_00001.mp4"
ffprobe -v error -show_entries format=duration -of default=nw=1:nk=1 "caminho\segmento_00001.wav"
```

Divergências existentes na origem não são corrigidas automaticamente.

### A porta já está em uso

```powershell
$env:PORT = "4174"
npm run dev
```

Depois acesse `http://localhost:4174`.

### A página de produção não abre

Gere `dist` antes de usar `npm start`:

```powershell
npm run build
npm start
```

### O texto removido não corresponde à fala

Esse comportamento pode ocorrer sem timestamps. Reproduza o resultado, revise o TXT manualmente e só então salve.

### O dataset ocupa cada vez mais espaço

Revise `dataset_root/.history` e `dataset_root/.trash`. Remova apenas snapshots dispensáveis e mantenha um backup externo antes da limpeza.

## Possíveis evoluções

Recursos que não existem atualmente, mas podem ser adicionados se o fluxo exigir:

- timestamps por palavra com alinhamento forçado;
- visualização da forma de onda;
- handles arrastáveis para entrada e saída;
- restauração de snapshots pela interface;
- limpeza configurável de histórico e lixeira;
- comparação automática das durações de MP4 e WAV;
- fila persistente de processamento;
- suporte a outros diretórios, idiomas e nomes;
- importação de segmentos;
- testes de API e interface;
- autenticação para uso fora da máquina local.

Esses itens não fazem parte da versão atual.

## Licença

Nenhuma licença de distribuição foi definida neste repositório. Antes de redistribuir o projeto ou o dataset, adicione uma licença apropriada e confirme os direitos de uso das mídias e transcrições.
