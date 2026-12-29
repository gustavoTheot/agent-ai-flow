# Agentes

A Torre não depende de um agente específico. Cada um entra por um **adaptador** em `server/agents/`; as etapas, os testes e as tarefas são calculados do mesmo jeito para todos.

## O que cada um entrega

| Agente | De onde lê | Etapas e testes | O que dá para fazer pela Torre |
|---|---|---|---|
| Claude Code | `~/.claude` e os registros do app desktop | Completos | Abrir no app, copiar o comando, sessão nova, enviar em segundo plano |
| Cursor | `~/.cursor/projects/*/agent-transcripts` | Sim, mas **teste aparece só como "rodou"**: o Cursor não grava a saída das ferramentas | Abrir a pasta no Cursor |
| Codex | `~/.codex/sessions` (ou `CODEX_HOME`) | Sim | Copiar o comando `codex resume` |
| Antigravity (app) | `~/.gemini/antigravity` | Sim, pelo registro em texto de cada conversa | Abrir a pasta no Antigravity |
| Antigravity CLI (`agy`) | `~/.gemini/antigravity-cli` | Sim, pelo registro em texto de cada conversa | Copiar o comando `agy --conversation` |
| Qualquer outro | O [formato aberto](#formato-aberto) | Conforme o que for escrito | Copiar o pedido |

Os adaptadores do Claude e do Cursor foram conferidos com conversas reais. **Os outros ainda não**: o do Codex foi escrito a partir do código-fonte dele, e o do Antigravity a partir do que os próprios programas descrevem sobre o registro. Se o formato real for diferente, a conversa aparece sem etapas em vez de quebrar a Torre. No Antigravity, o projeto de uma conversa é deduzido dos arquivos em que ela mexeu; sem nenhum, ela entra em "Rascunhos".

Em "Escolher sessões" aparecem as sessões de todos os agentes encontrados na máquina, com o nome do agente ao lado das que não são do Claude. Nada é acompanhado sem você marcar. Quem marca um **projeto inteiro** recebe as sessões daquele projeto de qualquer agente.

Se um agente falhar na leitura, os outros continuam; o erro aparece uma vez no terminal da Torre.

## Formato aberto

Para um agente sem adaptador (ou um script seu), grave um arquivo `.jsonl` por sessão em `~/.config/torre/sessions/` (ou `TORRE_HOME/sessions/`): um objeto JSON por linha, sempre acrescentando no fim.

```json
{"type":"session","agent":"Aider","title":"Paginação da lista","cwd":"/home/voce/projeto","branch":"fix/paginacao"}
{"type":"prompt","at":"2026-07-30T12:00:00Z","text":"corrige a paginação"}
{"type":"tool","at":"2026-07-30T12:01:00Z","name":"Edit","input":{"file_path":"/home/voce/projeto/src/lista.ts"}}
{"type":"tool","at":"2026-07-30T12:02:00Z","name":"Bash","input":{"command":"npm test"},"output":"Tests 12 passed","failed":false}
{"type":"reply","at":"2026-07-30T12:03:00Z","text":"Corrigido e testado."}
{"type":"status","at":"2026-07-30T12:03:00Z","state":"idle"}
```

A primeira linha (`session`) precisa de `cwd` e de um `title` (sem título, vale o primeiro pedido). Todas as outras precisam de `at`, em ISO 8601.

| `type` | Campos | Para quê |
|---|---|---|
| `session` | `agent`, `title`, `cwd`, `branch`, `model`, `archived` | Identifica a sessão. Uma nova linha dessas atualiza o título |
| `prompt` | `text` | Um pedido seu |
| `reply` | `text` | Uma resposta do agente |
| `tool` | `name`, `input`, `output`, `failed`, `id`, `branch` | Uma ferramenta usada |
| `result` | `id`, `output`, `failed` | O resultado de um `tool` que tinha `id` e ainda não tinha saída |
| `pr` | `url` (http ou https) | PR/MR aberto |
| `error` | `text` | Um erro que parou o agente |
| `interrupt` | | Você interrompeu |
| `status` | `state`: `working`, `waiting` ou `idle` | Se a sessão está rodando ou esperando você. Vale por 30 minutos sem novas linhas |

Sem `failed`, um teste aparece como "rodou": a Torre não afirma que passou.

Nomes de ferramenta reconhecidos:

| `name` | `input` | Vira |
|---|---|---|
| `Bash` | `command`, `description` | Testes, commit, push, PR, arquivos editados pelo shell |
| `Edit`, `Write` | `file_path` | Código |
| `Read`, `Grep`, `Glob` | `file_path` ou `pattern` | Investigação |
| `EnterPlanMode`, `ExitPlanMode` | | Plano (o segundo espera a sua aprovação) |
| `AskUserQuestion` | `questions: [{question, options: [{label}]}]` | "Precisa de você", com as opções |
| `TodoWrite` | `todos: [{content, status}]` | Checklist (`pending`, `in_progress`, `completed`) |
| `browser:navigate` | | Teste no navegador |
| `mcp__jira__getJiraIssue`, `…editJiraIssue`, `…transitionJiraIssue` | `issueIdOrKey`, `transitionName` | Task do Jira |

## Escrever um adaptador

Quando o agente grava as próprias conversas, vale um adaptador. O contrato está em [server/agents/agent.ts](../server/agents/agent.ts):

1. `sessions()` acha as sessões. É chamado a cada segundo e meio, então guarde em cache o que não muda.
2. `reader()` mantém uma sessão lida. Para arquivos JSONL, use `shared/jsonl-reader.ts` com um parser que estende `shared/transcript.ts`: traduza o formato do agente chamando `prompt`, `reply`, `toolCall` e `toolResult`, com os nomes da tabela acima.
3. `running`, `open`, `resumeCommand`, `newSession` e `send` são opcionais. A tela só oferece o que existir.
4. Liste o adaptador em [server/agents/registry.ts](../server/agents/registry.ts).

O `id` de cada sessão precisa ser único e começar pelo agente (`codex:…`), porque é ele que fica salvo nas suas escolhas.
