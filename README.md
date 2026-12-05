# Visema Studio

Editor para revisar os clipes do dataset de leitura labial em português. Cada clipe tem um vídeo (`.mp4`), um áudio (`.wav`) e uma transcrição (`.txt`). No editor você corrige o texto, corta trechos ruins e marca o clipe como concluído.

O dataset tem 2131 clipes divididos entre quatro pessoas. Cada pessoa rotula a sua parte no próprio computador e manda um pacote com o que fez. O campelo junta todos os pacotes num dataset só.

## Preparar o computador

Instale antes:

- Node.js 20.19 ou mais novo.
- FFmpeg, com `ffmpeg` e `ffprobe` no `PATH`. Confira com `ffmpeg -version`.

Depois prepare o projeto:

1. Clone o repositório e instale as dependências.

   ```bash
   git clone https://github.com/JonatasMSS/Visema-Editor.git
   cd Visema-Editor
   npm ci
   ```

2. Baixe o zip do dataset no Google Drive da equipe.
3. Extraia o zip na pasta `dataset_root/` do projeto. Ela precisa ficar com as pastas `labels/`, `ptbr/ptbr_video_seg24s/` e `ptbr/ptbr_text_seg24s/`.
4. Suba o editor com `npm run dev`.
5. Abra http://localhost:4173 no navegador.

Se o dataset ficar em outra pasta, aponte para ela com `DATASET_ROOT` antes de cada comando. No PowerShell:

```powershell
$env:DATASET_ROOT = "D:\datasets\visema"
npm run dev
```

No Bash, use `DATASET_ROOT=/caminho/do/dataset npm run dev`.

## Quem rotula o quê

A divisão fica em `merge/assignments.json`. As faixas incluem o primeiro e o último clipe. Alguns números não existem no dataset, por isso nenhuma faixa tem 500 clipes.

| Pessoa | Clipes | Quantidade |
| --- | --- | --- |
| humberto | `segmento_00001` a `segmento_00500` | 492 |
| jonatas | `segmento_00501` a `segmento_01000` | 475 |
| khatly | `segmento_01001` a `segmento_01500` | 478 |
| campelo | `segmento_01501` a `segmento_02000` | 477 |

Os 209 clipes de `segmento_02001` a `segmento_02217` ainda não têm dono.

## Rotular um clipe

O editor abre na tela **Início**, que mostra quanto do dataset falta rotular e quanto cada pessoa já concluiu. Clique no seu nome no ranking para ir direto aos seus clipes.

![Tela Início com o progresso do dataset e o ranking de quem já rotulou](docs/imagens/inicio.png)

1. No filtro **Responsável**, escolha o seu nome. A lista passa a mostrar só os seus clipes, e o contador e a barra mostram o seu progresso. O editor lembra a escolha.
2. Abra um clipe na lista e assista. `Espaço` toca e pausa.
3. Corrija a transcrição no campo de texto.
4. Se um trecho do vídeo não serve, corte esse trecho na linha do tempo. Os atalhos estão na tabela abaixo.
5. Clique em **Salvar alterações**. O editor corta o vídeo e o áudio e atualiza o texto e o CSV de labels.
6. Clique em **Marcar como concluído**.

Marque como concluído também os clipes que já estavam certos e que você não mudou. Um clipe que não foi alterado nem marcado não entra no seu pacote.

Para descartar um clipe inteiro, abra o menu **⋯** no topo do vídeo e escolha **Excluir clipe**.

Os TXTs não têm o tempo de cada palavra. Quando você corta um trecho, o editor apaga as palavras daquele trecho por estimativa. Confira o texto antes de salvar.

| Atalho | O que faz |
| --- | --- |
| `Espaço` | Toca ou pausa |
| `←` e `→` | Volta ou avança um quadro. Com `Shift`, um segundo |
| `Ctrl+B` | Divide o bloco no cursor |
| `Q` | Apaga do começo do bloco até o cursor |
| `W` | Apaga do cursor até o fim do bloco |
| `Delete` | Apaga o bloco selecionado |
| `Ctrl+Z` e `Ctrl+Shift+Z` | Desfaz e refaz |

Os atalhos não funcionam enquanto o cursor está no campo de texto.

Antes de salvar ou excluir, o editor guarda a versão anterior em `dataset_root/.history` ou `dataset_root/.trash`. Não apague essas pastas enquanto a rotulagem não terminar.

## Mandar a sua rotulagem para o campelo

Isso vale para khatly, humberto e jonatas. Mande quando quiser, quantas vezes quiser. Cada pacote leva todo o seu trabalho até aquele momento, então o campelo só usa o mais recente.

1. Pare o editor com `Ctrl+C` no terminal do `npm run dev`.
2. Atualize o projeto.

   ```bash
   git pull
   npm ci
   ```

3. Gere o pacote com o seu nome. Rode só a linha com o seu nome.

   ```bash
   npm run export -- --author khatly
   npm run export -- --author humberto
   npm run export -- --author jonatas
   ```

4. O comando cria a pasta `rotulagem-<nome>-<data>-<hora>` dentro do projeto e mostra quantos clipes entraram no pacote.
5. Compacte essa pasta em `.zip`.
6. Suba o zip no Google Drive da equipe e avise o campelo.

Um clipe com texto editado ocupa menos de 1 KB no pacote. Um clipe cortado ocupa perto de 1 MB, porque leva o vídeo e o áudio novos.

Se o export parar com uma mensagem, os casos e o que fazer em cada um estão em [docs/juntar-rotulagens.md](docs/juntar-rotulagens.md#o-que-o-export-confere).

Três regras evitam retrabalho:

- Rotule só os clipes da sua faixa. Se duas pessoas mexem no mesmo clipe, o segundo pacote a chegar fica com esse clipe de fora até o campelo decidir qual versão vale.
- Não apague `dataset_root/.progress.json`. Esse arquivo guarda quais clipes você concluiu.
- Feche o editor antes de rodar o export.

## Juntar os pacotes (campelo)

1. Pare o editor e rode `git pull` e `npm ci`.
2. Antes de cada leva de pacotes, exporte e importe o seu próprio pacote. Sem isso, um clipe que você mexeu aparece como conflito quando outro pacote traz o mesmo clipe.
3. Extraia os zips recebidos e simule o import com `--check`. Nada é gravado.

   ```bash
   npm run import -- ../pacotes/rotulagem-khatly-20261205-1030 --check
   ```

4. Importe os pacotes. Pode passar vários de uma vez.

   ```bash
   npm run import -- ../pacotes/rotulagem-khatly-20261205-1030 ../pacotes/rotulagem-humberto-20261205-1100
   ```

5. Confira o resultado com `npm run labels -- --check` e `npm run status`.

O import pode ser repetido. Importar o mesmo pacote duas vezes não muda nada, e um import interrompido termina quando você roda o mesmo comando de novo. Conflitos e a opção `--replace` estão em [docs/juntar-rotulagens.md](docs/juntar-rotulagens.md#conflitos).

## Problemas comuns

- **`spawn ffmpeg ENOENT` ao salvar.** O FFmpeg não está no `PATH`. Instale, reabra o terminal e confira com `ffmpeg -version`.
- **A porta 4173 já está em uso.** Outro editor está aberto. Feche esse editor ou suba em outra porta. No PowerShell, rode `$env:PORT = "4174"` antes do `npm run dev`. No Bash, rode `PORT=4174 npm run dev`. Depois abra http://localhost:4174.
- **O clipe aparece na lista, mas não abre.** Falta o `.wav` em `ptbr/ptbr_video_seg24s/` ou o `.txt` em `ptbr/ptbr_text_seg24s/` com o mesmo nome do `.mp4`.

## Comandos

| Comando | O que faz |
| --- | --- |
| `npm run dev` | Sobe o editor em http://localhost:4173 |
| `npm run export -- --author <nome>` | Gera o seu pacote de rotulagem |
| `npm run import -- <pacote>...` | Aplica pacotes no dataset do campelo |
| `npm run status` | Mostra o andamento de cada pessoa |
| `npm run labels -- --check` | Confere se os CSVs de labels batem com os clipes |
| `npm test` | Roda os testes |

A documentação técnica fica em [`docs/`](docs). O [`AGENTS.md`](AGENTS.md) é o ponto de partida para quem mexe no código.
