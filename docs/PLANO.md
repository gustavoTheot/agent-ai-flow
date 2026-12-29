# Torre — plano do produto

Um painel local, tipo torre de controle, para acompanhar várias sessões de agentes de IA ao mesmo tempo.

## 1. O problema

Você dispara um pedido num projeto, vai para outro, dispara mais um. Depois precisa abrir conversa por conversa para lembrar o que cada uma estava fazendo. A Torre responde, sem abrir nenhuma conversa:

1. **Quem precisa de mim agora?**
2. **Em que etapa está cada tarefa?**
3. **O que aconteceu enquanto eu olhava outra coisa?**
4. **Como volto para ela, ou mando um pedido, sem procurar?**

## 2. Princípios

- **Zero trabalho manual.** O painel lê o que os agentes já gravam no disco. Não pede para você preencher nada nem mudar o jeito de pedir.
- **Você escolhe o que acompanhar.** Projeto inteiro, sessão específica ou fork específico.
- **Toda etapa mostra a prova.** A detecção é por sinais (comandos, ferramentas, links). Cada etapa marcada mostra o que a marcou, e você pode corrigir na mão.
- **Qualquer agente.** Claude Code, Cursor, Codex, Antigravity e o que vier, cada um por um adaptador ([AGENTES.md](AGENTES.md)).
- **Nada sai da máquina.** Servidor só em `127.0.0.1`. As conversas podem ter segredos.
- **Sem dependências para rodar.** Node 22.18+ e navegador, sem build. TypeScript e Biome entram só no desenvolvimento, para checar tipos e lint.

## 3. Conceitos

| Conceito | O que é |
|---|---|
| Projeto | Repositório (worktrees entram no mesmo projeto) |
| Sessão | Uma conversa com um agente, com sua árvore de forks |
| Tarefa | Chave de tarefa (`APP-1234`, do Jira ou dos prefixos do `rules.json`) ou, sem ela, a branch. Junta o trabalho de várias sessões |
| Etapa | Onde a tarefa está no fluxo |

## 4. Fluxo de etapas

`Planejamento → Investigação/Reprodução → Desenvolvimento → Testes → PR/MR → Done`

Em paralelo, marcas de gestão: **task criada** e **task atualizada** (comentário, edição, mudança de status).

| Etapa | Sinais que a marcam |
|---|---|
| Planejamento | Plan mode, `ExitPlanMode`, agente `Plan`, escrita em `~/.claude/plans` |
| Investigação | Logs, SQL, leitura de código antes de editar |
| Reprodução | Pedido fala em erro/bug **e** há tentativa de rodar (navegador, curl, logs, teste) antes da primeira edição. Resultado: reproduziu, não reproduziu ou não informado |
| Desenvolvimento | `Edit`/`Write` em código, ou comando que grava arquivo de código (`cat >`, `sed -i`, script) fora de pastas temporárias |
| Testes | Sub-etapas: **tipos**, **lint**, **unitário**, **build**, **navegador** e as etapas do seu time (`rules.json`). Cada uma com passou/falhou |
| PR/MR | Commit, push, PR/MR aberto (com link) |
| Done | Transição no Jira para concluído, merge da branch em `develop`/`main`, ou marcação manual |

Editar código depois de um teste marca o teste como **desatualizado**: passou antes da última mudança não conta como passou.

## 5. Estado ao vivo da sessão

| Estado | Quando |
|---|---|
| Precisa de você | Pergunta aberta, plano esperando aprovação, pergunta no fim do turno, sessão bloqueada |
| Erro | Limite de uso ou erro de API no último turno |
| Trabalhando | Processo da sessão ocupado |
| Terminou, não visto | Turno acabou depois da última vez que você abriu a sessão |
| Parada | Nada pendente |

## 6. Telas

1. **Agora** — um mapa com o personagem de cada sessão na etapa em que está e, abaixo, um cartão por sessão com a linha do tempo de seis estações, o balão de fala (o que precisa ou está fazendo), testes, task e ações. Cartões ordenados por urgência ou na ordem que você arrastar. As concluídas ficam por último.

Desenho: um pequeno mundo em pixel art, alegre, com uma única fonte (Roboto ou Arial, as clássicas da web). O personagem carrega informação: aparência = qual sessão, objeto = etapa, rosto e marca = estado. Só se movem o que está trabalhando e o que está chamando.
2. **Quadro** — tarefas em colunas por etapa (Kanban), com os selos de teste, PR e Jira.
3. **Linha do tempo** — marcos de todos os projetos em ordem: "abriu MR !237", "testes falharam".
4. **Escolher o que acompanhar** — árvore projeto → sessão → fork, com "incluir sessões novas" e "incluir forks novos".
5. **Detalhe** — o que importa agora (pergunta ou atividade, linha do tempo e campo de resposta); conversa, testes, checklist, tasks e PRs, etapas, histórico e dados da sessão ficam recolhidos, um por linha.

Extras: notificação do navegador quando uma sessão passa a precisar de você, e contador no título da aba.

## 7. Como falar com a sessão

Cada agente oferece o que sabe fazer; a tabela é a do Claude Code.

| Ação | Como | Quando usar |
|---|---|---|
| Abrir no Claude | Link `claude://resume?session=…` | Sempre disponível |
| Responder/pedir pelo app | Copia o texto e abre a sessão | Sessão aberta no app |
| Sessão nova no projeto | Link `claude://code/new?folder=…&q=…` (o texto já vem preenchido) | Assunto novo |
| Enviar em segundo plano | `claude -p --resume` | Quando não quer trocar de janela |

Regras do envio em segundo plano: começa em modo **plano** (não altera nada) e você escolhe se libera edição; se a sessão estiver com processo vivo, o envio vira **fork** para não haver duas escritas na mesma conversa; nunca usa `bypassPermissions`.

## 8. Arquitetura

```
arquivos que cada agente grava (Claude, Cursor, Codex, Antigravity, formato aberto)
                 │  um adaptador por agente (server/agents), lendo só os bytes novos
                 ▼
        eventos com um vocabulário só  →  detector de etapas (server/flow)  →  estado em memória
                 │
                 ▼
        HTTP + SSE em 127.0.0.1 (server/http)  →  interface web (web/)
                 │
                 ▼
        ações, conforme o agente: abrir  |  copiar comando  |  claude -p --resume
```

Esses formatos são internos de cada agente e podem mudar numa atualização. Por isso a leitura é tolerante: campo ausente vira informação ausente, nunca erro, e um agente que falhe não derruba os outros.

### Segurança

O painel consegue disparar o Claude, então a API precisa se proteger de sites maliciosos abertos no navegador: checagem de `Host` (contra DNS rebinding) e de `Origin`, token por execução em toda ação, texto das conversas inserido só como texto (sem HTML) e CSP restritiva.

## 9. Entregas

**Fase 1 (agora):** tudo das seções 3 a 8.

**Fase 2 (depois, se fizer falta):**
- Status real do Jira e do MR pela API (precisa de token seu).
- Hooks do Claude Code para atualização instantânea e aviso de permissão pendente.
- Arrastar cartões no quadro e apelidos próprios (os cartões de "Agora" já podem ser arrastados).
- Rodar como serviço na inicialização do sistema.

## 10. Limitações conhecidas

- A etapa é inferida. Um comando incomum de teste pode não ser reconhecido.
- O status do Jira é o último que alguma sessão viu ou alterou.
- Merge só é detectado com o repositório local atualizado (`git fetch`); squash merge não é detectado.
- Commit feito por um script, e PR aberto à mão pelo navegador, não aparecem na conversa e por isso não são vistos.
- Sessões na nuvem e em outras máquinas não aparecem.
- Cursor não grava a saída das ferramentas (teste aparece como "rodou"), e os adaptadores do Codex e do Antigravity ainda não foram conferidos com uma sessão real.
