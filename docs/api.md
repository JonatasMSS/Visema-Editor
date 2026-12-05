# API local

O servidor em `server/index.mjs` serve a interface e esta API. Não há login. Um erro responde com `{"error": "<mensagem>"}` e status `400`, `404` ou `409`. O `409` indica que o clipe já está sendo salvo ou excluído.

## Listar clipes

```http
GET /api/clips?page=1&limit=48&status=pending&owner=campelo&query=termo
```

| Parâmetro | Padrão | Valores |
| --- | --- | --- |
| `page` | `1` | A partir de `1` |
| `limit` | `48` | De `12` a `100` |
| `status` | `all` | `pending`, `done` ou `all` |
| `owner` | todos | Um nome de `merge/assignments.json`, ou `_none` para os clipes sem responsável. Outro valor lista todos. |
| `query` | vazio | Busca no identificador e no texto do TXT |

O filtro `owner` é aplicado antes de `status` e `query`.

```json
{
	"items": [{"id": "segmento_01501", "text": "POIS ACHEI UM CANTO…", "done": false, "owner": "campelo"}],
	"page": 1,
	"pages": 10,
	"total": 477,
	"doneCount": 0,
	"clipCount": 477,
	"owners": [
		{"author": "humberto", "total": 492, "done": 0},
		{"author": null, "total": 209, "done": 0}
	]
}
```

- `text` traz os primeiros 150 caracteres do TXT.
- `owner` é `null` quando nenhuma faixa cobre o clipe.
- `total` conta os clipes depois de todos os filtros.
- `doneCount` e `clipCount` contam os clipes do responsável filtrado, sem `status` e `query`. Sem `owner`, contam o dataset inteiro.
- `owners` tem uma entrada por pessoa, na ordem de `merge/assignments.json`, e uma entrada `null` quando há clipes sem responsável. Os números ignoram todos os filtros.

## Resumo do progresso

```http
GET /api/summary
```

A tela inicial usa esta rota.

```json
{
	"total": 2131,
	"done": 490,
	"remaining": 1641,
	"lastWeek": 37,
	"people": [
		{"author": "campelo", "total": 477, "done": 210, "lastWeek": 20},
		{"author": "humberto", "total": 492, "done": 150, "lastWeek": 12},
		{"author": "jonatas", "total": 475, "done": 130, "lastWeek": 5},
		{"author": "khatly", "total": 478, "done": 0, "lastWeek": 0}
	],
	"unassigned": {"total": 209, "done": 0}
}
```

- `total` conta os `.mp4` do dataset, como `GET /api/clips`.
- `done` conta os clipes marcados em `.progress.json`. Uma marca de clipe que não existe no disco não conta.
- `remaining` é `total` menos `done`.
- `lastWeek` conta as marcas com data entre 7 dias antes da consulta e o momento da consulta.
- `people` tem uma entrada por pessoa de `merge/assignments.json`, mesmo sem nenhum clipe concluído. Cada clipe conta para a pessoa dona da faixa, como no filtro `owner`. A lista vem ordenada por `done`, do maior para o menor, e pelo nome em caso de empate.
- `unassigned` conta os clipes que nenhuma faixa cobre.

## Ler um clipe

```http
GET /api/clips/segmento_01501
```

```json
{
	"id": "segmento_01501",
	"text": "Transcrição completa",
	"duration": 23.88,
	"fps": 25,
	"frames": 597,
	"done": false,
	"doneAt": null,
	"owner": "campelo"
}
```

Responde `404` se faltar o MP4, o WAV ou o TXT.

## Marcar como concluído

```http
PUT /api/clips/segmento_01501/done
Content-Type: application/json

{"done": true}
```

```json
{"id": "segmento_01501", "done": true, "doneAt": "2026-12-05T13:15:00.000Z"}
```

## Mídia

```http
GET /media/segmento_01501/video
GET /media/segmento_01501/audio
```

`video` devolve o MP4 e `audio` devolve o WAV.

## Salvar

```http
POST /api/clips/segmento_01501/save
Content-Type: application/json

{"text": "Texto revisado", "ranges": [{"start": 0, "end": 4.5}, {"start": 7.2, "end": 12.8}]}
```

`ranges` lista os trechos mantidos, em segundos. O servidor converte os limites para quadros, ordena e funde os trechos vizinhos. Trechos sobrepostos ou uma lista vazia respondem `400`. O texto é normalizado e não pode ficar vazio.

```json
{"ok": true, "duration": 10.1, "labels": "updated"}
```

`labels` é `"missing"` quando o clipe não está em nenhum CSV.

## Excluir

```http
DELETE /api/clips/segmento_01501
```

```json
{"ok": true, "recoverableAt": "<dataset>/.trash/<data-e-hora>/segmento_01501", "labels": "removed"}
```

`labels` é `"missing"` quando o clipe não estava em nenhum CSV.
