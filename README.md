# Torre

Painel local para acompanhar várias sessões de agentes de IA (Claude Code, Cursor, Codex, Antigravity ou qualquer outro): quem precisa de você, em que etapa está cada tarefa e o que aconteceu enquanto você olhava outra coisa.

O que cada agente entrega, e como ligar um novo, está em [docs/AGENTES.md](docs/AGENTES.md).

## Rodar

Precisa de Node 22.18 ou mais novo. Para usar, não há nada para instalar.

```bash
npm start
```

Abra <http://127.0.0.1:4680>. Na primeira vez a Torre pergunta o que acompanhar.

| Variável | Para quê |
|---|---|
| `PORT` | Outra porta (padrão `4680`) |
| `TORRE_HOME` | Onde salvar as suas escolhas e ler o formato aberto (padrão `~/.config/torre`) |

## Adaptar ao seu time

Sem configuração, a Torre reconhece os testes comuns (tipos, lint, unitário, build e navegador) e as tarefas vêm da chave citada pelas ferramentas do Jira (`APP-123`) ou, sem ela, da branch. O que é só do seu time vai em `TORRE_HOME/rules.json`, lido quando a Torre inicia. Por exemplo:

```json
{
  "testSteps": [
    { "id": "staging", "label": "Staging", "command": "^node .*\\bstaging\\b", "skill": "test-staging" }
  ],
  "investigationSkills": ["trace-run"],
  "taskPrefixes": ["ENG"]
}
```

| Campo | Para quê |
|---|---|
| `testSteps` | Etapas de teste suas. `command` é comparado com cada comando do terminal e `skill` com o nome da skill; as duas são expressões regulares. Falhou quando o comando sai com código diferente de zero, ou quando `failure` aparece na saída |
| `investigationSkills` | Skills que só investigam (nomes) |
| `taskPrefixes` | Prefixos de chave que valem como tarefa mesmo sem ferramenta do Jira, como os do Linear: `ENG` em `ENG-123` |

Se algo no arquivo não puder ser usado, a Torre avisa no terminal e segue com o resto.

## Desenvolver

Os testes rodam sem instalar nada. A checagem de tipos, o lint e o formatador usam TypeScript e Biome, que são dependências só de desenvolvimento:

```bash
npm install
```

```bash
npm run check
```

| Comando | O que faz |
|---|---|
| `npm run check` | Tipos, lint e testes. Rode antes de cada commit |
| `npm test` | Só os testes |
| `npm run format` | Formata e aplica as correções seguras do lint |
| `npm run dev` | Sobe o servidor e reinicia quando um arquivo dele muda |

## Como usar

**Escolher sessões.** Marque um projeto inteiro (entram as sessões novas), uma sessão solta, ou uma sessão com "incluir forks".

**Agora.** No topo, um mapa com as seis etapas e o personagem de cada sessão parado onde o trabalho está. Abaixo, um cartão por sessão com a linha do tempo dela, o balão com o que ela precisa ou está fazendo, os testes e a task.

Como ler o personagem (pixel art): cabelo, pele e camiseta identificam a sessão; o que ele segura diz a etapa (prancheta, lupa, notebook, frasco, caixa, troféu); a marca ao lado da cabeça diz o estado (amarelo "!" chama você, vermelho "X" deu erro, verde "✓" terminou e você não viu, "..." está trabalhando, "zz" está parada). Ele se mexe quando está trabalhando ou chamando. Os desenhos ficam em [web/js/art/grids.js](web/js/art/grids.js), como texto: cada letra é um pixel.

**Ordem dos cartões.** "Por urgência" põe na frente quem precisa de você. Para escolher a sua ordem, arraste um cartão: os outros abrem espaço, e a tela passa para "Minha ordem". Sem mouse, foque os seis pontinhos e use as setas. A ordem é salva no servidor, então vale em qualquer navegador.

**Concluídas.** Sessão que chegou em Done (merge feito, task passada para Done ou marcada à mão) vai para o fim da tela, nas duas ordens. Se ela voltar a pedir você ou a trabalhar, fica junto das outras.

**Tarefas.** Um cartão por chave do Jira (ou branch), na coluna da etapa em que está, juntando o trabalho de todas as sessões.

**Linha do tempo.** O que aconteceu, em ordem, em todos os projetos, agrupado por sessão.

**Detalhe.** Clique no nome da sessão ou em "Detalhes". A gaveta abre só com o que importa agora (o que ela pede ou está fazendo, a linha do tempo e um campo para responder). O resto fica em uma linha por assunto, que mostra o resumo e abre no clique: conversa, testes, checklist, tasks e PRs, etapas, histórico e sessão.

### Fazer um pedido

Os botões dependem do agente; a tabela é a do Claude Code. Para os outros, veja [docs/AGENTES.md](docs/AGENTES.md).

| Botão | O que acontece |
|---|---|
| Abrir no Claude | Abre a sessão no app |
| Copiar e abrir no Claude | Copia o seu texto e abre a sessão; é só colar |
| Abrir como sessão nova | Abre uma sessão no mesmo projeto com o texto já preenchido |
| Enviar em segundo plano | Roda `claude -p --resume`. Começa em "só analisar"; se a sessão estiver aberta, roda em um fork |

O envio em segundo plano usa o `claude` do terminal, que tem um login separado do app desktop (`claude auth status` mostra o estado, `claude auth login` entra). Ele consome o seu uso do Claude como qualquer pedido.

## O que a Torre lê e faz

- **Lê** as conversas que cada agente grava na sua máquina (a lista está em [docs/AGENTES.md](docs/AGENTES.md)). Só as das sessões marcadas são lidas por inteiro; das demais, o suficiente para saber o título e o projeto.
- **Lê** o git local dos projetos acompanhados (`git log`), para saber se um PR/MR já entrou.
- **Grava** só `settings.json` em `TORRE_HOME`. O `rules.json`, na mesma pasta, é só lido.
- **Não envia nada** para fora. O servidor escuta apenas em `127.0.0.1`.

## Como a etapa é descoberta

Ver a tabela em [docs/PLANO.md](docs/PLANO.md). É uma inferência a partir do que a sessão fez; quando errar, use "Marcar como done" / "Reabrir tarefa", e passe o mouse em uma etapa ou teste para ver o que a marcou.

## Estrutura

```
server/            TypeScript, rodado direto pelo Node
  agents/          um adaptador por agente; shared/ tem o que é comum a todos
  flow/            fatos → tarefas, etapas, linha do tempo e estado da tela
  http/            API, eventos ao vivo, arquivos estáticos e proteção
  types.ts         o contrato entre o servidor e o navegador
web/               HTML, CSS e JavaScript puros, sem build
  js/lib/          sem telas: DOM, API, rotas, textos e as regras testáveis
  js/art/          os personagens e os ícones
  js/ui/           peças repetidas: cartão, linha do tempo, mapa, selos
  js/views/        Agora, Tarefas e Linha do tempo
  js/drawer/       a gaveta de detalhe
  js/picker/       escolher o que acompanhar
  js/reorder/      arrastar cartões
  styles/          um arquivo por parte da tela, carregados na ordem do index.html
test/              detecção, API e a lógica do front-end
```

O JavaScript do navegador tem tipos em comentários (JSDoc), conferidos por `npm run typecheck` contra `server/types.ts`. O que não toca na tela fica em módulos sem DOM, para ser testado sem navegador.

Os arquivos que os agentes gravam são formatos internos: uma atualização de um deles pode exigir ajuste no adaptador dele, em `server/agents/`.

## Licença

[MIT](LICENSE).
