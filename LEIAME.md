# Ágora v0 — versão web com conta e progresso no servidor

Esta é a versão final para teste com outras pessoas. Ela mantém a identidade do protótipo
da área de trabalho e o motor validado (`aurora-v3`: 9 Cenas, 5 Estados, 3 domínios).

## Já publicado (v0)

- **Site/PWA:** <https://agoa-app.netlify.app> — público, HTTPS, instalável.
- **Supabase:** projeto `agoa`, região São Paulo — URL
  `https://ufglsarlqvxrplxzqdxy.supabase.co`, chave publicável em `config.js`.
- `supabase.sql` já rodou no SQL Editor (inclui a correção dos `jsonb_set` com
  `::text[]`). Auth por e-mail habilitado, **Confirm email desligado**.
- **Authentication → URL Configuration:** Site URL e Redirect URLs apontando para
  `https://agoa-app.netlify.app` e `https://agoa-app.netlify.app/**`.
- Validado ao vivo: criar conta, entrar, responder Cena, sair/entrar com progresso
  persistido, esqueci minha senha, 7 telas, PWA registrada, sem erro de console.
  A conta de teste e seu progresso foram removidos depois do teste.
- **v0-5 (adaptação web):** navegação no topo no PC e barra inferior no celular;
  Entrada com capa redesenhada (também compacta no celular), símbolo de coluna com
  livro e paleta azul-ardósia + bronze fosco. A frase e o rótulo `v0 · conteúdo
  provisório` saíram da Entrada (continuam no rodapé das demais telas).
- **v0-9 (identidade da Entrada):** símbolo SVG redesenhado (livro aberto apoiado
  sobre um pilar grego), reaproveitado no cabeçalho, na capa e no ícone PWA.
  Aba do navegador e PWA com o nome apenas **Ágora**. Tagline
  “Aprenda a pensar, não o que pensar.”; capa “ÁGORA / A ARTE DE DECIDIR /
  CONSCIÊNCIA” e legenda “Aprenda a decidir com consciência.”. Saíram “3 capítulos ·
  9 Cenas” e “COMO LER AFIRMAÇÕES”. O livro é maior, 2D com leve volume de lombada,
  sem rotação, em azul-ardósia com bronze fosco. **Modo visita:** navegação e leitura
  liberadas nas 7 telas; respostas, marcações e preferências bloqueadas até login.
- **Google/OAuth:** desabilitado provisoriamente. O botão aparece esmaecido com
  “Em breve” e não abre o fluxo. Para reativar: configurar o provider no Supabase
  e trocar `GOOGLE_ATIVO` para `true` no `app.js`.
- `_teste_responsivo.html` é auxiliar local e **não** entrou no publicado.

## Arquivos

| Arquivo | Função |
|---|---|
| `index.html` | Casca da aplicação (Entrada, Casa, Biblioteca, Leitura, Praticar, Revisar, Perfil) |
| `styles.css` | Identidade visual: paleta escopada da Entrada e layout PC/celular |
| `motor.js` | Motor congelado + conteúdo provisório (1 livro, 3 capítulos, 9 Cenas) |
| `app.js` | Navegação, telas, login (Google/e-mail) e sincronização |
| `config.js` | URL e publishable key do Supabase (já preenchidas) |
| `supabase.sql` | Tabelas, RLS e funções de avaliação no servidor |
| `termos.html`, `privacidade.html` | Páginas legais provisórias, linkadas na Entrada |
| `manifest.webmanifest`, `sw.js`, `icon.svg` | Instalação como PWA e offline |

A tela de Entrada é a primeira do site: traz **Continuar com Google (Em breve,
desabilitado)**, e-mail/senha, criar conta, esqueci minha senha e a opção
**Continuar como visitante**. No modo visita é possível navegar pelas 7 telas,
abrir a Biblioteca e ler os capítulos; responder Cenas, marcar como lido, salvar
preferências, sincronizar e apagar dados ficam desabilitados até entrar. O cliente
oficial `@supabase/supabase-js` é carregado do jsDelivr; ele cuida do fluxo PKCE,
do retorno do Google e da renovação da sessão. Sem ele (sem internet), o login
fica indisponível com uma aviso na própria tela.

## 1. Configurar o Supabase (uma vez)

1. Crie um projeto gratuito em <https://supabase.com>.
2. No painel: **Project Settings → API**. Copie **Project URL** e **anon public** key.
3. Cole os dois valores em `config.js`:

   ```js
   window.AGORA_CONFIG = {
     supabaseUrl: "https://SEU-PROJETO.supabase.co",
     supabaseAnonKey: "eyJ..."
   };
   ```

4. No painel: **SQL Editor → New query**. Cole o conteúdo de `supabase.sql` e rode.
5. Em **Authentication → Providers → Email**, mantenha e-mail habilitado. Se quiser
   que o primeiro teste seja sem confirmar e-mail, desligue **Confirm email**.
6. Para o botão **Continuar com Google**:

   - No Google Cloud Console, crie um projeto e vá em **APIs e serviços → Credenciais →
     Criar credenciais → ID do cliente OAuth → Aplicativo Web**.
   - Configure a **tela de consentimento** (nome, logo, escopos `openid`, `userinfo.email`,
     `userinfo.profile`) e a audiência. Para testes, adicione sua conta como testadora.
   - Em **Origens JavaScript autorizadas**, coloque a URL do site publicado
     (ex.: `https://agoa.netlify.app`).
   - Em **URIs de redirecionamento autorizados**, coloque **a URL do Supabase**:
     `https://SEU-PROJETO.supabase.co/auth/v1/callback` (não é a URL do site).
   - Copie o **Client ID** e o **Client Secret** e cole nos campos do provider
     **Google** em **Authentication → Providers** do Supabase; habilite o provider.
   - Em **Authentication → URL Configuration**, defina **Site URL** com a URL do site
     e inclua essa URL em **Redirect URLs** (ex.: `https://agoa.netlify.app/**`).
     O retorno do login usa a própria raiz do site, com fluxo PKCE. Depois troque `GOOGLE_ATIVO` para `true` no `app.js`.

> **Nunca** coloque a `service_role` key em nenhum arquivo publicado. Ela não é
> necessária: as funções usam `security definer` e o cliente só tem a `anon key`.

### O que o SQL cria

- `progresso`: uma linha por usuário, com `estado`, `perfil` e `atualizado_em`.
- RLS: cada usuário **lê só a própria linha**. Não há policy de escrita direta —
  o cliente não consegue inventar um Desempenho ou alterar o próprio Estado.
- `avaliar_cena(...)`: recebe só `cenaId` + resposta, recalcula o Desempenho e a
  transição no servidor com as respostas corretas guardadas no banco, grava e
  devolve `{ desempenho, estado }`. O front apenas exibe o que veio do servidor.
- `salvar_preferencias(...)`: apelido, tamanho do texto e capítulos lidos.
- `apagar_dados()`: apaga a linha do usuário (usado pelo botão **Apagar dados**).

Sem configurar `config.js`, o site entra em modo local: os botões de login ficam
desativados com um aviso e as respostas usam o mesmo motor congelado no navegador;
nada sai do aparelho. Com Supabase configurado, **Continuar como visitante** é
somente leitura: permite navegar e ler, mas não responder, marcar, sincronizar nem
apagar. Para usar essas ações, entre com e-mail.

## 2. Publicar de graça

Opções simples (escolha uma):

- **Netlify**: arraste a pasta `aurora/web` para <https://app.netlify.com/drop>.
- **Vercel**: `vercel aurora/web --prod` (ou importe o repositório e use `aurora/web`
  como *Root Directory*).
- **GitHub Pages**: publique a pasta `aurora/web` como site do repositório.

Depois de publicar, abra a URL no celular:

- Chrome Android: **⋮ → Instalar app** (ou o botão **Instalar app** no Perfil).
- iPhone: **Compartilhar → Adicionar à Tela de Início**.

`file://` abre no PC, mas **não** registra service worker nem instala PWA — é preciso HTTPS.

> Ao alterar qualquer arquivo depois de publicar, suba a versão do `CACHE` no `sw.js`
> (hoje `agoa-v0-9`; use `agoa-v0-10` na próxima). Sem isso o celular continua servindo
> a cópia antiga. `LEIAME.md` e `supabase.sql` não são servidos — mexer neles não exige
> republicar nem subir o `CACHE`.

## 3. O que testar

1. **Entrar**: teste o botão do Google, criar conta, esqueci minha senha, sair e
   entrar de novo. O progresso volta do servidor. Confira os estados de erro e o
   link de recuperação no e-mail.
2. **Casa → Continuar**: percorre A1 → A5 e B1 → B4. Capítulo 2 só desbloqueia
   depois que A5 fecha com `amostragem: transferido`.
3. **Erro proposital**: responder errado em qualquer Cena gera Desempenho `fraco`
   e uma concepção errada ativa em **Revisar**. Refazer corrige.
4. **Perfil**: apelido, tamanho do texto, progresso, sair, apagar dados, instalar.
5. **Larguras**: 1440, 1024, 768, 390 e 320 px sem estouro horizontal. No PC as
   abas ficam no topo; até 760 px elas viram a barra inferior fixa.

Resultado esperado do percurso limpo: `amostragem: transferido`,
`correlacao: firme`, 9 Desempenhos válidos, `proximaAtivacao: pendente` antes da
última Cena de transferência.

## Limites desta versão

- Um livro apenas; os outros temas aparecem como **em preparação**.
- Capítulo 3 é só leitura (`competenciaId: null`, sem Cenas) — não chama a próxima Cena.
- Sem APK e sem Android Studio. PWA instalável por HTTPS.
- O conteúdo é provisório: a nota mede raciocínio, nunca concordância política.
