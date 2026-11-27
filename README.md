# Im Harnex

**Im Harnex** é uma **interface gráfica para Windows do Claude Code**, pensada para quem nunca quer precisar abrir um terminal. Você escolhe uma pasta, descreve o que deseja fazer em linguagem natural e o Claude propõe alterações e comandos — que você pode aceitar ou recusar um por um.

O aplicativo traz embutido o motor oficial do Claude Code (`claude.exe`, fornecido pela Anthropic). Nenhum terminal, linha de comando ou instalação de Node.js é necessário para o usuário final.

---

## Funcionalidades

- **Escolha da pasta de trabalho**: o Claude só visualiza e modifica a pasta selecionada (várias pastas podem ser salvas e alternadas com um clique).
- **Conversa em linguagem natural**, com respostas em streaming e renderização em Markdown.
- **Anexos**: fotos, vídeos, áudios e documentos podem ser anexados a uma mensagem com o botão de anexar ou por *drag-and-drop* (arrastar e soltar). Cada arquivo é copiado para `<pasta de trabalho>\.im-harnex\attachments\<conversa>\<mensagem>\`, e o caminho é informado ao Claude — ele pode abrir, ler ou modificar o arquivo como qualquer outro da pasta.
- **Criação, modificação e exclusão de arquivos**, além de execução de comandos.
- **Pré-visualização de alterações**: cada edição de arquivo é apresentada em formato de *diff* colorido antes de ser aplicada.
- **Validação explícita**: um cartão de autorização permite *recusar*, *autorizar uma vez* ou *autorizar sempre* uma ação. Quatro modos de permissão estão disponíveis (perguntar, aceitar edições, apenas planejar, autorizar tudo); o modo padrão é **Autorizar tudo**.
- **Histórico de conversas**: lista agrupada por data, busca visual, renomeação e exclusão. O histórico utiliza o formato nativo do Claude Code (arquivos de sessão locais).
- **Conexão por chave de API**: basta inserir uma única chave, armazenada com criptografia no disco (DPAPI via Electron `safeStorage`). O provedor é selecionado automaticamente: uma chave da Anthropic (`sk-ant-…`) utiliza a API oficial da Anthropic, enquanto qualquer outra chave passa pelo DeepSeek (`https://api.deepseek.com/anthropic`, modelo `deepseek-flash`). O endereço da API e o modelo são configurados automaticamente sem complicar a interface.
- **Tema claro / escuro / sistema**.

---

## Pré-requisitos (desenvolvimento)

- Windows 10 ou 11 (64 bits)
- Node.js 20 ou superior
- Uma chave de API da Anthropic ou de um provedor compatível com a Anthropic

## Desenvolvimento

```bash
npm install
npm run dev          # inicia o aplicativo em modo de desenvolvimento (hot-reload)
npm run typecheck    # verifica a tipagem TypeScript (main + renderer)
```

## Compilar o instalador

```bash
npm run dist         # gera release/Im-Harnex-Setup-0.1.0.exe
npm run dist:dir     # gera uma pasta descompactada para testar mais rápido
```

O instalador é um **NSIS "one-click" por usuário**: não exige privilégios de administrador, instala o aplicativo em `%LOCALAPPDATA%\Programs\Im Harnex`, cria os atalhos na Área de Trabalho e no Menu Iniciar, e inicia o Im Harnex ao finalizar.

### Tamanho e assinatura

O motor do Claude Code (`claude.exe`) é incluído diretamente no instalador: isso torna o aplicativo totalmente autônomo, fazendo com que o instalador tenha cerca de **250 MB**, o que é normal.

O executável **não é assinado digitalmente** (sem certificado de assinatura de código). Por isso, o Windows SmartScreen pode exibir um aviso na primeira execução: clique em *Mais informações → Executar assim mesmo*. Para distribuição em larga escala, recomenda-se adquirir um certificado e assinar o instalador.

---

## Onde ficam os dados?

| Dado | Localização |
| --- | --- |
| Configuração (pastas, preferências, última sessão) | `%APPDATA%\Im Harnex\config.json` |
| Chave de API criptografada | `%APPDATA%\Im Harnex\secret.bin` |
| Logs do aplicativo | `%APPDATA%\Im Harnex\logs\main.log` |
| Histórico de conversas | `%USERPROFILE%\.claude\projects\…` (formato Claude Code) |
| Autenticação Claude Code | `%USERPROFILE%\.claude\` e Gerenciador de Credenciais do Windows |

O botão de abrir logs nas configurações abre diretamente a pasta de registros. A desinstalação não apaga esses dados: o histórico e a conexão permanecem disponíveis caso o aplicativo seja reinstalado.

---

## Arquitetura

```
src/
  main/                 processo principal do Electron (controlador)
    engine.ts           sessão Claude Code: streaming, permissões, interrupções
    sdk.ts              carregamento do SDK Agent (importação ESM dinâmica)
    sessions.ts         histórico: listagem, leitura, renomeação, exclusão
    diffs.ts            cálculo de diffs para Edit / Write / MultiEdit
    auth.ts             chave de API, provedores compatíveis, logout
    config.ts           configuração JSON + criptografia da chave de API
    claude-path.ts      localização do motor `claude.exe` (dev / empacotado)
    ipc.ts              canais IPC expostos ao renderer
    index.ts            janela, ciclo de vida, tema, menu
  preload/              ponte segura `window.atelier` (contextBridge)
  renderer/             interface React (Vite)
    src/App.tsx         estado global, orquestração
    src/components/     Sidebar, ChatView, Composer, PermissionCard, DiffView, …
    src/lib/            redutor de conversa, formatação, utilitários
  shared/types.ts       tipos compartilhados entre os três processos
scripts/make-icon.py    geração de build/icon.ico
```

### Fluxo de uma mensagem

1. O renderer envia o texto via `window.atelier.send(...)`.
2. O processo principal envia a mensagem para o fluxo de entrada de uma sessão `query()` do SDK Agent (modo streaming: um único processo para todos os turnos).
3. Os eventos do SDK (texto parcial, blocos, resultados de ferramentas, fim de turno) são retransmitidos ao renderer via `engine:event`.
4. Quando o Claude deseja usar uma ferramenta, o callback `canUseTool` cria uma solicitação de permissão, envia para a interface e **aguarda** a resposta. O usuário visualiza o diff ou o comando.
5. A decisão ("recusar", "autorizar", "autorizar sempre") retorna ao motor. A opção "autorizar sempre" cria uma regra válida apenas para a **sessão** atual: as configurações globais do Claude Code nunca são alteradas.

### Segurança

- `contextIsolation: true`, `sandbox: true`, sem `nodeIntegration`: o renderer só tem acesso à API explícita exposta pelo preload.
- A política CSP impede o carregamento de scripts remotos; links externos são abertos no navegador padrão do sistema.
- O terminal nunca é exibido: todos os processos filhos são iniciados com `windowsHide` e suas saídas são redirecionadas.
- As alterações de arquivos só são aplicadas após validação na interface (exceto quando o modo autônomo é escolhido explicitamente).

---

## Limitações conhecidas

- Exclusivo para Windows (arquitetura x64).
- O Claude Code pode precisar de ferramentas externas (como `git` ou `python`) para determinadas tarefas; elas devem estar instaladas na máquina.
- Não há atualização automática integrada: para atualizar, basta instalar a nova versão.

---

**Im Harnex** é um projeto independente, construído sobre o SDK oficial [`@anthropic-ai/claude-agent-sdk`](https://www.npmjs.com/package/@anthropic-ai/claude-agent-sdk). Não é publicado nem endossado pela Anthropic. "Claude" e "Claude Code" são marcas registradas da Anthropic.
