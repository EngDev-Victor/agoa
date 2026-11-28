/* Ágora v0 — casca, telas, autenticação e sincronização. O motor está em motor.js. */
"use strict";

const $ = (id) => document.getElementById(id);
const CFG = window.AGORA_CONFIG || { supabaseUrl: "", supabaseAnonKey: "" };
const NUVEM = !!(CFG.supabaseUrl && CFG.supabaseAnonKey);
const GOOGLE_ATIVO = false; // ligar depois de configurar o provider no Supabase
const VISITANTE_KEY = "agoa-visitante";

function loadVisitante() {
  try { return NUVEM && localStorage.getItem(VISITANTE_KEY) === "1"; }
  catch (e) { return false; }
}
function saveVisitante() {
  try {
    if (visitante) localStorage.setItem(VISITANTE_KEY, "1");
    else localStorage.removeItem(VISITANTE_KEY);
  } catch (e) {}
}

let state = loadEstado();
let perfil = loadPerfil();
let sessao = loadSessao();
let visitante = loadVisitante();
let view = sessao || visitante ? "casa" : "entrar";
let cenaAtual = null, sub = "ask", rascunho = novoRascunho(), feedback = null;
let capAtual = null, installPrompt = null, sincronizando = false;

/* Auth: o cliente oficial cuida de PKCE, Google, sessão e renovação de token.
 * As chamadas de dados continuam em REST com o token atual espelhado em `sessao`. */
let sb = null, modoEntrada = "entrar", ocupado = false, loginIndisponivel = "";
const paramsUrl = new URLSearchParams(location.search);
if (paramsUrl.get("modo") === "redefinir") modoEntrada = "redefinir";
let erroUrl = paramsUrl.get("error_description") || paramsUrl.get("error") || "";

/* --------------------------- Persistência --------------------------- */

function loadEstado() {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const p = JSON.parse(raw);
      if (p && p.schema === 1 && p.aprendiz && p.aprendiz.estados &&
          p.aprendiz.estados.amostragem && p.aprendiz.estados.correlacao &&
          Array.isArray(p.aprendiz.desempenhos)) return p;
    }
  } catch (e) {}
  return estadoInicial();
}
function saveEstado() { try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) {} }

function perfilInicial() { return { schema: 1, apelido: "", tamanhoTexto: "17", lidos: [] }; }
function loadPerfil() {
  try {
    const raw = localStorage.getItem(PROFILE_KEY);
    if (raw) { const p = JSON.parse(raw); if (p && p.schema === 1) return { ...perfilInicial(), ...p }; }
  } catch (e) {}
  return perfilInicial();
}
function savePerfil() { try { localStorage.setItem(PROFILE_KEY, JSON.stringify(perfil)); } catch (e) {} }
function aplicarPreferencias() { document.documentElement.style.setProperty("--texto", perfil.tamanhoTexto + "px"); }

function loadSessao() {
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    if (raw) { const s = JSON.parse(raw); if (s && s.access_token && s.user && s.user.id) return s; }
  } catch (e) {}
  return null;
}
function saveSessao() {
  try {
    if (sessao) localStorage.setItem(SESSION_KEY, JSON.stringify(sessao));
    else localStorage.removeItem(SESSION_KEY);
  } catch (e) {}
}

/* --------------------------- Supabase (REST) --------------------------- */

function sbHeaders(auth) {
  const h = { "apikey": CFG.supabaseAnonKey, "Content-Type": "application/json" };
  if (auth && sessao && sessao.access_token) h["Authorization"] = "Bearer " + sessao.access_token;
  return h;
}

async function sbFetch(path, opts = {}, auth = false) {
  const url = CFG.supabaseUrl.replace(/\/$/, "") + path;
  const res = await fetch(url, { ...opts, headers: { ...sbHeaders(auth), ...(opts.headers || {}) } });
  const text = await res.text();
  let body = null;
  try { body = text ? JSON.parse(text) : null; } catch (e) { body = text; }
  if (!res.ok) {
    const msg = (body && (body.msg || body.message || body.error_description)) || ("Erro " + res.status);
    throw new Error(msg);
  }
  return body;
}

/* --------------------------- Auth (Google, e-mail, sessão) --------------------------- */

function urlRetorno(extra) {
  const base = location.origin + location.pathname;
  return extra ? base + extra : base;
}

function erroAmigavel(e) {
  const msg = String((e && e.message) || e || "");
  if (/Invalid login credentials|invalid_grant/i.test(msg)) return "E-mail ou senha incorretos.";
  if (/already registered|already exists|duplicate/i.test(msg)) return "Este e-mail já está em uso.";
  if (/at least 6|weak password/i.test(msg)) return "Senha muito curta — use pelo menos 6 caracteres.";
  if (/not confirmed|confirm your email|email not verified/i.test(msg)) return "Confirme seu e-mail antes de entrar.";
  if (/Failed to fetch|NetworkError|network request/i.test(msg)) return "Não foi possível conectar. Verifique sua internet.";
  if (/expired|expirou/i.test(msg)) return "Sua sessão expirou. Entre novamente.";
  return msg || "Não foi possível entrar. Tente de novo.";
}

function espelharSessao(session) {
  sessao = session ? {
    access_token: session.access_token, refresh_token: session.refresh_token,
    expires_in: session.expires_in, user: session.user
  } : null;
  if (session && visitante) { visitante = false; saveVisitante(); }
  saveSessao();
  renderHeader();
}

async function aposLogin(mensagem) {
  visitante = false; saveVisitante();
  if (location.search) history.replaceState({}, "", urlRetorno());
  await carregarNuvem();
  view = "casa";
  showView("vCasa", "navCasa");
  renderCasa(); renderPerfil(); renderHeader();
  toast(mensagem || "Entrou com sucesso.");
}

function initAuth() {
  if (!NUVEM) {
    loginIndisponivel = "Modo local: configure o Supabase em config.js para habilitar o login.";
    if (view === "entrar") renderEntrar();
    return;
  }
  if (!window.supabase || !window.supabase.createClient) {
    loginIndisponivel = "Não foi possível carregar o login. Verifique sua conexão e recarregue a página.";
    if (view === "entrar") renderEntrar();
    return;
  }
  sb = window.supabase.createClient(CFG.supabaseUrl, CFG.supabaseAnonKey, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true,
            flowType: "pkce", storageKey: "agoa-auth" }
  });

  sb.auth.onAuthStateChange((event, session) => {
    espelharSessao(session);
    if (event === "PASSWORD_RECOVERY") {
      if (location.search) history.replaceState({}, "", urlRetorno());
      modoEntrada = "redefinir"; view = "entrar";
      renderEntrar(); showView("vEntrar", null);
    } else if (event === "SIGNED_OUT") {
      sessao = null; saveSessao(); modoEntrada = "entrar"; view = "entrar";
      renderEntrar(); renderCasa(); renderPerfil(); renderHeader();
      showView("vEntrar", null);
    } else if (event === "SIGNED_IN" && view === "entrar" && modoEntrada !== "redefinir") {
      aposLogin("Entrou com sucesso.");
    }
  });

  sb.auth.getSession().then(({ data }) => {
    if (data && data.session) {
      espelharSessao(data.session);
      if (view === "entrar" && modoEntrada !== "redefinir") aposLogin("Bem-vindo de volta.");
    }
  }).catch(() => {});
}

async function sbEntrar(email, senha, cadastrar) {
  if (!sb) throw new Error("Login indisponível no momento.");
  if (cadastrar) {
    const { data, error } = await sb.auth.signUp({
      email, password: senha, options: { emailRedirectTo: urlRetorno() }
    });
    if (error) throw error;
    if (!data.session) return "confirmar";
    espelharSessao(data.session);
    await aposLogin("Conta criada. Bem-vindo!");
    return "entrou";
  }
  const { data, error } = await sb.auth.signInWithPassword({ email, password: senha });
  if (error) throw error;
  if (data.session) espelharSessao(data.session);
  await aposLogin("Entrou com sucesso.");
  return "entrou";
}

async function sbEntrarGoogle() {
  if (!sb) throw new Error("Login indisponível no momento.");
  const { error } = await sb.auth.signInWithOAuth({
    provider: "google",
    options: { redirectTo: urlRetorno(), queryParams: { prompt: "select_account" } }
  });
  if (error) throw error;
}

async function sbRecuperar(email) {
  if (!sb) throw new Error("Login indisponível no momento.");
  const { error } = await sb.auth.resetPasswordForEmail(email, {
    redirectTo: urlRetorno("?modo=redefinir")
  });
  if (error) throw error;
}

async function sbRedefinir(senha) {
  if (!sb) throw new Error("Login indisponível no momento.");
  const { error } = await sb.auth.updateUser({ password: senha });
  if (error) throw error;
}

async function sbSair() {
  if (sb) { try { await sb.auth.signOut(); } catch (e) {} }
  sessao = null; visitante = false; saveVisitante(); saveSessao(); modoEntrada = "entrar"; view = "entrar";
  renderEntrar(); renderCasa(); renderPerfil(); renderHeader();
  showView("vEntrar", null);
  toast("Você saiu da sua conta.");
}

async function carregarNuvem() {
  if (!NUVEM || !sessao) return;
  try {
    const uid = encodeURIComponent(sessao.user.id);
    const rows = await sbFetch(`/rest/v1/progresso?user_id=eq.${uid}&select=estado,perfil,atualizado_em`, {}, true);
    if (rows && rows.length) {
      const remoto = rows[0];
      if (remoto.estado && remoto.estado.schema === 1 && Array.isArray(remoto.estado.aprendiz.desempenhos)) {
        state = remoto.estado; saveEstado();
      }
      if (remoto.perfil && remoto.perfil.schema === 1) { perfil = { ...perfilInicial(), ...remoto.perfil }; savePerfil(); aplicarPreferencias(); }
      atualizarSyncInfo("Carregado da nuvem.");
    }
  } catch (e) { atualizarSyncInfo("Não foi possível carregar: " + e.message); }
}

async function sbRpc(fn, args) {
  return sbFetch("/rest/v1/rpc/" + fn, { method: "POST", body: JSON.stringify(args || {}) }, true);
}

async function salvarPreferenciasNuvem() {
  if (!NUVEM || !sessao || sincronizando) return;
  sincronizando = true;
  try {
    await sbRpc("salvar_preferencias", { p_perfil: perfil });
    atualizarSyncInfo("Preferências salvas na nuvem.");
  } catch (e) { atualizarSyncInfo("Não foi possível salvar: " + e.message); }
  finally { sincronizando = false; }
}

function atualizarSyncInfo(msg) {
  const el = $("syncInfo");
  if (el) el.textContent = msg;
  renderHeader();
}

/* --------------------------- Utilitários de tela --------------------------- */

const VIEWS = ["vEntrar","vCasa","vBiblio","vLeitura","vRevisar","vPraticar","vPerfil"];
const NAV_ITEMS = [
  { id: "navCasa", view: "vCasa", label: "Casa", icon: `<svg viewBox="0 0 24 24"><path d="M3 11.5 12 4l9 7.5"/><path d="M6 10v10h12V10"/></svg>` },
  { id: "navBiblio", view: "vBiblio", label: "Biblioteca", icon: `<svg viewBox="0 0 24 24"><rect x="3" y="4" width="4" height="16" rx="1"/><rect x="9" y="4" width="4" height="16" rx="1"/><path d="M16 5l3.5 14"/></svg>` },
  { id: "navRevisar", view: "vRevisar", label: "Revisar", icon: `<svg viewBox="0 0 24 24"><rect x="3" y="7" width="13" height="12" rx="2"/><path d="M8 4h11a2 2 0 0 1 2 2v10"/></svg>` },
  { id: "navPraticar", view: "vPraticar", label: "Praticar", divider: true, icon: `<svg viewBox="0 0 24 24"><path d="M12 3v18"/><path d="M5 8v8"/><path d="M19 8v8"/></svg>` },
  { id: "navPerfil", view: "vPerfil", label: "Perfil", icon: `<svg viewBox="0 0 24 24"><circle cx="12" cy="8" r="4"/><path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6"/></svg>` }
];

function soLeitura() { return NUVEM && !sessao && visitante; }
function exigirConta(mensagem) {
  if (!soLeitura()) return false;
  toast(mensagem || "Modo visita: entre para responder e salvar progresso.");
  return true;
}
function aplicarModoVisitante() {
  const travar = soLeitura();
  document.body.classList.toggle("modo-visitante", travar);
  ["btnApagar", "btnSync", "apelido", "tamanhoTexto", "know", "dontKnow"].forEach(id => {
    const el = $(id);
    if (el) el.disabled = travar;
  });
}

function irPara(n) {
  if (!sessao && !visitante && NUVEM) { goEntrar(); return; }
  showView(n.view, n.id);
  if (n.view === "vCasa") renderCasa();
  if (n.view === "vBiblio") renderShelf();
  if (n.view === "vRevisar") renderRevisar();
  if (n.view === "vPraticar") renderPraticar();
  if (n.view === "vPerfil") renderPerfil();
}

function renderNav() {
  $("bottomNav").innerHTML = NAV_ITEMS.map(n =>
    `<button id="${n.id}" class="${n.divider ? "divider" : ""}">${n.icon}<span>${n.label}</span></button>`).join("");
  $("topNav").innerHTML = NAV_ITEMS.map(n =>
    `<button id="${n.id}-top" class="${n.divider ? "divider" : ""}">${n.icon}<span>${n.label}</span></button>`).join("");
  NAV_ITEMS.forEach(n => {
    [`${n.id}-top`, n.id].forEach((id) => {
      const el = $(id);
      if (el) el.addEventListener("click", () => irPara(n));
    });
  });
}

function showView(v, navKey) {
  VIEWS.forEach(x => $(x).classList.toggle("hidden", x !== v));
  NAV_ITEMS.forEach(n => {
    $(n.id)?.classList.toggle("on", n.id === navKey);
    $(`${n.id}-top`)?.classList.toggle("on", n.id === navKey);
  });
  document.body.classList.toggle("auth-page", v === "vEntrar");
  aplicarModoVisitante();
  window.scrollTo({ top: 0 });
}
function goEntrar() {
  if (modoEntrada === "redefinir") modoEntrada = "entrar";
  view = "entrar"; renderEntrar(); showView("vEntrar", null);
}
function goCasa() { view = "casa"; renderCasa(); showView("vCasa", "navCasa"); }
function goBiblio() { view = "biblio"; renderShelf(); showView("vBiblio", "navBiblio"); }
function goPraticar() { view = "praticar"; renderPraticar(); showView("vPraticar", "navPraticar"); }
function goRevisar() { view = "revisar"; renderRevisar(); showView("vRevisar", "navRevisar"); }
function goPerfil() { view = "perfil"; renderPerfil(); showView("vPerfil", "navPerfil"); }

let toastTimer = null;
function toast(msg) {
  const t = $("toast");
  t.textContent = msg; t.classList.add("on");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove("on"), 2400);
}

function renderHeader() {
  const st = $("headerStatus");
  const sair = $("headerSair");
  if (NUVEM && sessao) {
    st.innerHTML = `<span class="dot-status"></span>${esc((sessao.user.email || "conta").split("@")[0])}`;
    sair.classList.remove("hidden");
  } else {
    st.innerHTML = `<span class="dot-status local"></span>${NUVEM ? "visitante · leitura" : "local"}`;
    sair.classList.add("hidden");
  }
  $("headerContinue").textContent = NUVEM && !sessao ? "Entrar →" : "Continuar →";
}

/* --------------------------- Entrar --------------------------- */

const G_ICON = `<svg class="g-icon" viewBox="0 0 48 48" aria-hidden="true">
  <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/>
  <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/>
  <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"/>
  <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/>
</svg>`;

const MODO_ENTRADA = {
  entrar:    { titulo: "Entre para continuar.", sub: "Seu progresso acompanha você em qualquer aparelho.", botao: "Entrar" },
  criar:     { titulo: "Crie sua conta.", sub: "Guarde seu progresso e retome de onde parou.", botao: "Criar conta" },
  esqueci:   { titulo: "Recuperar acesso.", sub: "Enviaremos um link para redefinir sua senha.", botao: "Enviar link" },
  enviado:   { titulo: "Verifique seu e-mail.", sub: "Abra o link que enviamos para continuar." },
  confirmar: { titulo: "Confirme seu e-mail.", sub: "Abra o link de confirmação e entre depois." },
  redefinir: { titulo: "Escolha uma nova senha.", sub: "Use pelo menos 6 caracteres.", botao: "Salvar nova senha" }
};

function renderEntrar() {
  const modo = MODO_ENTRADA[modoEntrada] || MODO_ENTRADA.entrar;
  const comGoogle = modoEntrada === "entrar" || modoEntrada === "criar";
  const comForm = ["entrar", "criar", "esqueci", "redefinir"].includes(modoEntrada);
  const comSenha = ["entrar", "criar", "redefinir"].includes(modoEntrada);
  const desativado = !!loginIndisponivel;
  const mensagemErro = erroUrl;
  erroUrl = "";

  let html = `<div class="agora-login-content">
    <p class="agora-eyebrow">Seu espaço</p>
    <h1>${modo.titulo}</h1>
    <p class="agora-login-description">${modo.sub}</p>`;

  if (desativado) {
    html += `<p class="agora-login-notice" role="status">${esc(loginIndisponivel)}</p>`;
  }

  if (modoEntrada === "enviado" || modoEntrada === "confirmar") {
    html += `<div class="agora-sent-icon" aria-hidden="true">✉</div>`;
  }

  if (comGoogle) {
    const googleBloqueado = !GOOGLE_ATIVO || desativado;
    html += `<button class="agora-google-btn" id="btnGoogle" type="button"
      ${googleBloqueado ? 'disabled aria-disabled="true"' : ""}
      title="${GOOGLE_ATIVO ? "Entrar com sua conta Google" : "Disponível em breve"}">
      ${G_ICON}<span>Continuar com Google</span>${GOOGLE_ATIVO ? "" : '<span class="agora-google-soon">Em breve</span>'}
    </button>
    <div class="agora-divider">ou com e-mail</div>`;
  }

  if (comForm) {
    html += `<form class="agora-form" id="loginForm" novalidate>
      <label class="agora-field"><span>E-mail</span>
        <input id="loginEmail" type="email" autocomplete="email" placeholder="seu@email.com" ${desativado ? "disabled" : ""}></label>`;

    if (comSenha) {
      html += `<label class="agora-field"><span>${modoEntrada === "redefinir" ? "Nova senha" : "Senha"}</span>
        <span class="agora-password-row">
          <input id="loginSenha" type="password"
            autocomplete="${modoEntrada === "entrar" ? "current-password" : "new-password"}"
            placeholder="Sua senha" ${desativado ? "disabled" : ""}>
          <button class="agora-show-password" id="pwToggle" type="button"
            aria-label="Mostrar senha" ${desativado ? "disabled" : ""}>Mostrar</button>
        </span>
      </label>`;
    }

    if (modoEntrada === "criar") {
      html += `<label class="agora-field"><span>Confirmar senha</span>
        <input id="loginConfirma" type="password" autocomplete="new-password"
          placeholder="Repita a senha" ${desativado ? "disabled" : ""}></label>
        <p class="agora-note">A senha precisa ter pelo menos 6 caracteres.</p>`;
    }

    if (modoEntrada === "entrar") {
      html += `<button class="agora-forgot" id="btnEsqueci" type="button">Esqueceu a senha?</button>`;
    }

    html += `<button class="agora-login-button" id="btnSubmit" type="submit" ${desativado ? "disabled" : ""}>${modo.botao}</button>
    </form>`;
  }

  if (modoEntrada === "entrar") {
    html += `<div class="agora-create">Ainda não tem uma conta?
      <button id="btnCriar" type="button">Criar conta</button>
    </div>`;
  } else if (modoEntrada === "criar") {
    html += `<div class="agora-create">Já tem uma conta?
      <button id="btnVoltar" type="button">Entrar</button>
    </div>`;
  } else if (["esqueci", "enviado", "confirmar"].includes(modoEntrada)) {
    html += `<div class="agora-create">
      <button id="btnVoltar" type="button">Voltar para entrar</button>
    </div>`;
  }

  html += `<p class="agora-login-error" id="loginErro" role="alert" aria-live="polite">${esc(mensagemErro)}</p>
    <button class="agora-visitor" id="btnVisitante" type="button">Continuar como visitante</button>
  </div>`;

  $("entrarContent").innerHTML = html;

  const setErro = (msg) => {
    const el = $("loginErro");
    if (el) el.textContent = msg;
  };

  const trocarModo = (novo) => {
    modoEntrada = novo;
    renderEntrar();
  };

  async function executar(botao, rotulo, acao) {
    if (ocupado) return;

    ocupado = true;

    const botoes = Array.from($("vEntrar").querySelectorAll("button"));
    botoes.forEach(b => { b.disabled = true; });

    const antes = botao.innerHTML;
    botao.innerHTML = `<span class="agora-spinner" aria-hidden="true"></span><span>${rotulo}</span>`;
    botao.setAttribute("aria-busy", "true");

    try {
      await acao();
    } catch (e) {
      setErro(erroAmigavel(e));
    } finally {
      ocupado = false;

      if (botao.isConnected) {
        botao.innerHTML = antes;
        botao.removeAttribute("aria-busy");
        botoes.forEach(b => {
          if (b.isConnected) b.disabled = desativado;
        });
      }
    }
  }

  if (GOOGLE_ATIVO && $("btnGoogle")) {
    $("btnGoogle").addEventListener("click", () =>
      executar($("btnGoogle"), "Conectando...", () => sbEntrarGoogle())
    );
  }

  if ($("btnEsqueci")) $("btnEsqueci").addEventListener("click", () => trocarModo("esqueci"));
  if ($("btnCriar")) $("btnCriar").addEventListener("click", () => trocarModo("criar"));
  if ($("btnVoltar")) $("btnVoltar").addEventListener("click", () => trocarModo("entrar"));

  if ($("btnVisitante")) {
    $("btnVisitante").addEventListener("click", () => {
      visitante = true;
      saveVisitante();
      view = "casa";
      goCasa();
      toast("Modo visita: navegue e leia. Entre para responder e salvar.");
    });
  }

  if ($("pwToggle")) {
    $("pwToggle").addEventListener("click", () => {
      const campo = $("loginSenha");
      const botao = $("pwToggle");
      const mostrar = campo.type === "password";

      campo.type = mostrar ? "text" : "password";
      botao.textContent = mostrar ? "Ocultar" : "Mostrar";
      botao.setAttribute("aria-label", mostrar ? "Ocultar senha" : "Mostrar senha");
      campo.focus();
    });
  }

  if ($("loginForm")) {
    $("loginForm").addEventListener("submit", (e) => {
      e.preventDefault();
      if (ocupado) return;

      const email = $("loginEmail").value.trim();
      const senha = $("loginSenha") ? $("loginSenha").value : "";

      setErro("");

      if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        setErro("Informe um e-mail válido.");
        return;
      }

      if (comSenha && senha.length < 6) {
        setErro("Senha muito curta — use pelo menos 6 caracteres.");
        return;
      }

      if (modoEntrada === "criar" && senha !== $("loginConfirma").value) {
        setErro("As senhas não coincidem.");
        return;
      }

      executar(
        $("btnSubmit"),
        modoEntrada === "esqueci" ? "Enviando..." : "Entrando...",
        async () => {
          if (modoEntrada === "esqueci") {
            await sbRecuperar(email);
            trocarModo("enviado");
          } else if (modoEntrada === "redefinir") {
            await sbRedefinir(senha);
            await aposLogin("Senha atualizada. Bem-vindo!");
          } else {
            const resultado = await sbEntrar(email, senha, modoEntrada === "criar");
            if (resultado === "confirmar") trocarModo("enviado");
          }
        }
      );
    });
  }

  const about = $("agoraAbout");
  const library = $("agoraLibrary");
  const enter = $("agoraEnter");

  if (about) {
    about.addEventListener("click", () => {
      $("infoTitle").textContent = "Sobre o Ágora";
      $("infoText").textContent = "O Ágora é um espaço para aprender a pensar, questionar e decidir.";
      $("infoPanel").hidden = false;
    });
  }

  if (library) {
    library.addEventListener("click", () => {
      if (typeof goBiblio === "function") goBiblio();
    });
  }

  if (enter) {
    enter.addEventListener("click", () => {
      document.querySelector(".agora-login-panel")?.scrollIntoView({ behavior: "smooth" });
    });
  }

  if (!isMobile() && $("loginEmail")) {
    $("loginEmail").focus({ preventScroll: true });
  }
}

/* --------------------------- Biblioteca --------------------------- */

const RECIPES_D = [
  ["S","S","S","S","S","S","S","L1","L2","_"],
  ["P","_","S","S","S","S","S","S"],
  ["S","S","S","L1","L2","_","S","S","S","S"],
  ["S","S","S","P","S","S","S","S"]
];
const RECIPES_M = [
  ["S","S","S","L1","L2","_"], ["P","_","S","S"], ["S","S","P","S"], ["S","S","S","S","S","S"]
];
const isMobile = () => window.matchMedia("(max-width: 760px)").matches;
let shelfPage = 0, lastMobile = null, pagerBound = false;

function renderShelf() {
  const mobile = isMobile(); lastMobile = mobile;
  const rec = mobile ? RECIPES_M : RECIPES_D;
  const perPage = rec.reduce((n, r) => n + r.reduce((m, t) => m + (t === "P" ? 2 : t === "_" ? 0 : 1), 0), 0);
  const pages = Math.max(1, Math.ceil(BOOKS.length / perPage));
  if (shelfPage >= pages) shelfPage = pages - 1;
  const standing = (b, extra) => `<div class="book ${extra} ${b.status === "Disponível" ? "avail" : "soon"}" style="--c:${b.color}" data-id="${b.id}" title="${esc(b.title)}">
    ${b.status === "Disponível" ? '<span class="rib"></span>' : ""}<span class="sp">${esc(b.spine)}</span></div>`;
  const OFFS = [0,9,4,7], ROTS = [-0.8,0.9,-0.5,1.1];
  const lying = (b, k) => `<div class="lying ${b.status === "Disponível" ? "" : "soon"}" style="--c:${b.color};--off:${OFFS[k % 4]}px;--rot:${ROTS[k % 4]}deg" data-id="${b.id}" title="${esc(b.title)}"><span class="sp">${esc(b.spine)}</span></div>`;
  let idx = 0, html = "";
  for (let p = 0; p < pages; p++) {
    let rows = "";
    rec.forEach(row => {
      const items = row.map(tok => {
        if (tok === "_") return `<span class="gap"></span>`;
        if (tok === "P") {
          const a = BOOKS[idx], b = BOOKS[idx + 1];
          if (!a) return `<span class="gap3"></span>`;
          idx += b ? 2 : 1;
          return `<div class="pile">${lying(a, idx)}${b ? lying(b, idx + 1) : ""}</div>`;
        }
        const bk = BOOKS[idx];
        if (!bk) return `<span class="gap"></span>`;
        idx++;
        return standing(bk, tok === "L1" ? "lean1" : tok === "L2" ? "lean2" : "");
      }).join("");
      rows += `<div class="shelf-row">${items}</div><div class="board"></div>`;
    });
    html += `<div class="shelf-page">${rows}</div>`;
  }
  const pager = $("shelfPager");
  pager.innerHTML = html;
  $("shelfDots").innerHTML = Array.from({ length: pages }, (_, i) =>
    `<button class="dot ${i === shelfPage ? "on" : ""}" data-p="${i}" aria-label="Estante ${i + 1}"></button>`).join("");
  document.querySelectorAll(".dot").forEach(d => d.addEventListener("click", () => goShelfPage(Number(d.dataset.p))));
  document.querySelectorAll("#shelfPager [data-id]").forEach(el => el.addEventListener("click", () => {
    const b = bookById(el.dataset.id);
    if (b.status === "Disponível") goCasa();
    else toast(`“${b.title}” ainda está em preparação.`);
  }));
  if (!pagerBound) {
    pagerBound = true;
    pager.addEventListener("scroll", () => { shelfPage = Math.round(pager.scrollLeft / (pager.clientWidth || 1)); updateShelfNav(); });
    $("shelfPrev").addEventListener("click", () => goShelfPage(shelfPage - 1));
    $("shelfNext").addEventListener("click", () => goShelfPage(shelfPage + 1));
  }
  pager.scrollLeft = shelfPage * pager.clientWidth;
  updateShelfNav();
}
function bookById(id) { return BOOKS.find(b => b.id === id); }
function goShelfPage(i) {
  const pager = $("shelfPager");
  i = Math.max(0, Math.min(pager.children.length - 1, i));
  pager.scrollTo({ left: i * pager.clientWidth, behavior: "smooth" });
}
function updateShelfNav() {
  const pages = $("shelfPager").children.length;
  $("shelfCounter").textContent = `Estante ${shelfPage + 1} de ${pages}`;
  document.querySelectorAll(".dot").forEach((d, i) => d.classList.toggle("on", i === shelfPage));
  $("shelfPrev").disabled = shelfPage <= 0;
  $("shelfNext").disabled = shelfPage >= pages - 1;
}
window.addEventListener("resize", () => {
  if (!$("vBiblio").classList.contains("hidden") && isMobile() !== lastMobile) renderShelf();
});

/* --------------------------- Casa --------------------------- */

function capitulo(id) { return LIVRO.capitulos.find(c => c.id === id); }
function cenasFeitas(cap) { return cap.cenas.filter(id => state.aprendiz.desempenhos.some(d => d.cenaId === id && isValido(d))).length; }
function capituloBloqueado(cap) { return cap.competenciaId === "correlacao" && state.aprendiz.estados.amostragem.nivel !== "transferido"; }
function statusCena(id) {
  if (id.startsWith("B") && state.aprendiz.estados.amostragem.nivel !== "transferido") return "Bloqueada";
  return state.aprendiz.desempenhos.some(d => d.cenaId === id && isValido(d)) ? "Válida" : "Pendente";
}
function primeiraPendente() {
  for (const cap of LIVRO.capitulos) {
    if (!cap.cenas.length || capituloBloqueado(cap)) continue;
    const prox = proximaCena(cap.competenciaId, state);
    if (prox) return prox;
  }
  return null;
}
function progressoGeral() {
  const n = SEQUENCIA.filter(id => statusCena(id) === "Válida").length;
  return { n, total: SEQUENCIA.length, pct: Math.round(n / SEQUENCIA.length * 100) };
}

function renderCasa() {
  const b = BOOKS[0], p = progressoGeral();
  const prox = primeiraPendente();
  const nome = perfil.apelido.trim() ? ", " + perfil.apelido.trim() : "";
  const acao = prox ? `Cena ${prox}` : "Revisar";
  const L = `<div class="run"><span>Ágora</span><span>Seu livro atual</span></div>
    <p class="orn">✦ ✦ ✦</p>
    <h2>${esc(b.title)}</h2>
    <p class="desc">${esc(b.desc)}</p>
    <div class="progress"><span style="width:${p.pct}%"></span></div>
    <div class="progress-label">${p.n} de ${p.total} Cenas válidas</div>
    <div class="btn-row"><button class="btn primary" id="continueBtn">Continuar: ${acao} →</button></div>
    <div class="pg-no">1</div>`;
  const R = `<div class="run"><span>Sumário</span><span>${esc(b.title)}</span></div>
    <div class="toc-title">Capítulos</div>
    ${LIVRO.capitulos.map((c, i) => `
      <div class="toc-item" data-cap="${c.id}">
        <span class="tn">${i + 1}</span><span class="tt">${esc(c.titulo)}</span><span class="dots"></span>
        <span class="tp ${perfil.lidos.includes(c.id) ? "ok" : ""}">${perfil.lidos.includes(c.id) ? "✓" : c.cenas.length ? cenasFeitas(c) + "/" + c.cenas.length : "·"}</span>
      </div>`).join("")}
    <div class="pg-no">2</div>`;
  const mobileCard = `<div class="run"><span>Ágora</span><span>Seu livro atual</span></div>
    <p class="orn">✦ ✦ ✦</p><h2>${esc(b.title)}</h2><p class="desc">${esc(b.desc)}</p>
    <div class="progress"><span style="width:${p.pct}%"></span></div>
    <div class="progress-label">${p.n} de ${p.total} Cenas válidas</div>
    <div class="btn-row"><button class="btn primary" id="continueBtnM">Continuar: ${acao} →</button></div>`;
  const mobileAulas = `<details class="aulas-dob"><summary>Capítulos <span>${LIVRO.capitulos.length}</span></summary>
    <div class="toc-mobile">${LIVRO.capitulos.map((c, i) => `
      <div class="toc-item" data-cap="${c.id}"><span class="tn">${i + 1}</span><span class="tt">${esc(c.titulo)}</span>
      <span class="dots"></span><span class="tp ${perfil.lidos.includes(c.id) ? "ok" : ""}">${perfil.lidos.includes(c.id) ? "✓" : "·"}</span></div>`).join("")}</div></details>`;
  $("casaContent").innerHTML = `
    <p class="promise">Aprenda a decidir se uma afirmação merece confiança${esc(nome)}.</p>
    <div class="book-open"><div class="cover-back" style="--cover:${b.color}">
      <div class="pages"><div class="page-l">${L}</div><div class="page-r">${R}</div><div class="gutter"></div><div class="ribbon"></div></div>
    </div></div>
    <div class="home-mobile"><div class="home-card">${mobileCard}</div>${mobileAulas}</div>`;
  document.querySelectorAll("#continueBtn, #continueBtnM").forEach(el => el.addEventListener("click", () => {
    if (!sessao && NUVEM) { goEntrar(); return; }
    if (prox) abrirCena(prox); else goRevisar();
  }));
  document.querySelectorAll(".toc-item[data-cap]").forEach(el => el.addEventListener("click", () => abrirLeitura(el.dataset.cap, 0)));
  renderHeader();
}

/* --------------------------- Leitura --------------------------- */

function renderTerms(text, seen) {
  return text.replace(/\[\[(.+?)\]\]/g, (_, k) => {
    if (seen.has(k) || !GLOSS[k]) return esc(k);
    seen.add(k);
    return `<span class="term" tabindex="0" data-k="${esc(k)}">${esc(k)}</span>`;
  }).replace(/&amp;(amp|lt|gt|quot|#39);/g, "&$1;");
}

function abrirLeitura(capId, aulaIdx) {
  const cap = capitulo(capId);
  if (!cap) return;
  capAtual = capId;
  renderAula(aulaIdx || 0);
}
function renderAula(i) {
  const cap = capitulo(capAtual);
  if (!cap) { goCasa(); return; }
  const seen = new Set();
  const lido = perfil.lidos.includes(cap.id);
  $("reader").innerHTML = `
    <p class="kicker">${esc(LIVRO.titulo)} · ${esc(cap.numero)}</p>
    <h2>${esc(cap.titulo)}</h2>
    ${cap.paragrafos.map(p => `<p>${renderTerms(p, seen)}</p>`).join("")}
    ${cap.destaque ? `<div class="destaque"><span>${esc(cap.destaque.titulo)}</span>${esc(cap.destaque.texto)}</div>` : ""}
    <div class="quiz">
      <p class="quiz-label">Depois de ler</p>
      <p class="quiz-q">${soLeitura() ? "Você está explorando. Entre para marcar como lido e responder." : (lido ? "Capítulo marcado como lido." : "Marque como lido quando terminar.")}</p>
      <div class="btn-row">
        <button class="btn" id="marcarLido" ${soLeitura() ? 'disabled title="Entre para marcar como lido"' : ""}>${soLeitura() ? "Entre para marcar" : (lido ? "Lido ✓ · desmarcar" : "Marcar como lido")}</button>
        ${cap.cenas.length ? `<button class="btn primary" id="irCenas" ${soLeitura() ? 'disabled title="Entre para responder"' : ""}>Ir para as ${cap.cenas.length} Cenas →</button>` : ""}
      </div>
    </div>`;
  $("prevAula").disabled = i <= 0;
  $("nextAula").textContent = i >= LIVRO.capitulos.length - 1 ? "Voltar ao início" : "Próximo capítulo →";
  $("nextAula").dataset.i = String(i);
  $("prevAula").dataset.i = String(i);
  document.querySelectorAll(".term").forEach(el => {
    el.addEventListener("click", e => { e.stopPropagation(); openPop(el); });
    el.addEventListener("keydown", e => { if (e.key === "Enter") { e.stopPropagation(); openPop(el); } });
  });
  $("marcarLido").addEventListener("click", () => {
    if (exigirConta("Modo visita: entre para marcar o capítulo como lido.")) return;
    const k = perfil.lidos.indexOf(cap.id);
    if (k >= 0) perfil.lidos.splice(k, 1); else perfil.lidos.push(cap.id);
    savePerfil(); salvarPreferenciasNuvem(); renderAula(i); toast(k >= 0 ? "Marcação removida." : "Capítulo marcado como lido.");
  });
  const ir = $("irCenas");
  if (ir) ir.addEventListener("click", () => {
    if (exigirConta("Modo visita: entre para responder as Cenas.")) return;
    if (capituloBloqueado(cap)) { toast("Conclua o Capítulo 1 antes deste."); return; }
    const prox = proximaCena(cap.competenciaId, state);
    abrirCena(prox || cap.cenas[0]);
  });
  showView("vLeitura", "navCasa");
}
$("prevAula").addEventListener("click", () => renderAula(Math.max(0, Number($("prevAula").dataset.i || 0) - 1)));
$("nextAula").addEventListener("click", () => {
  const i = Number($("nextAula").dataset.i || 0);
  if (i < LIVRO.capitulos.length - 1) { capAtual = LIVRO.capitulos[i + 1].id; renderAula(i + 1); }
  else goCasa();
});
$("backCasa").addEventListener("click", goCasa);

function openPop(el) {
  closePop();
  const k = el.dataset.k, g = GLOSS[k];
  const pop = document.createElement("div");
  pop.className = "pop"; pop.id = "pop";
  pop.innerHTML = `<div class="pt">${esc(k)}</div><p>${esc(g.def)}</p><div class="ex">${esc(g.ex)}</div>
    <button id="popGo">Ver na lista de termos →</button>`;
  document.body.appendChild(pop);
  const r = el.getBoundingClientRect();
  let left = r.left + window.scrollX;
  const maxLeft = window.scrollX + window.innerWidth - 290;
  if (left > maxLeft) left = Math.max(10, maxLeft);
  pop.style.left = left + "px";
  pop.style.top = (r.bottom + window.scrollY + 8) + "px";
  pop.addEventListener("click", e => e.stopPropagation());
  $("popGo").addEventListener("click", e => { e.stopPropagation(); closePop(); goRevisarGloss(k); });
}
function closePop() { const p = $("pop"); if (p) p.remove(); }
document.addEventListener("click", closePop);

/* --------------------------- Praticar e Cenas --------------------------- */

function renderPraticar() {
  const caps = LIVRO.capitulos.filter(c => c.cenas.length).map(cap => {
    const linhas = cap.cenas.map(id => {
      const c = CENAS[id], st = statusCena(id);
      const visita = soLeitura();
      return `<div class="row"><span><b>${id}</b> · ${esc(c.tipo)} · ${esc(DOMINIOS[c.dominioSuperficie].nome)}</span>
        <span><span class="pill">${esc(st)}</span> <button class="btn small" data-cena="${id}" ${visita || st === "Bloqueada" ? 'disabled title="Entre para responder"' : ""}>${visita ? "Só leitura" : (st === "Válida" ? "Refazer" : "Abrir")}</button></span></div>`;
    }).join("");
    return `<div class="profile-card"><h3>${esc(cap.numero)} · ${esc(cap.titulo)}</h3>${linhas}</div>`;
  }).join("");
  $("praticarContent").innerHTML = `<p class="kicker">Prática</p><h1 style="font-size:30px">Nove Cenas.</h1>
    <p class="note">Cada Cena mede uma parte do critério. Só contam os Desempenhos válidos.</p>${caps}`;
  document.querySelectorAll("#praticarContent [data-cena]").forEach(b =>
    b.addEventListener("click", () => abrirCena(b.dataset.cena)));
}

function abrirCena(id) {
  if (!CENAS[id]) return;
  if (exigirConta("Modo visita: entre para responder as Cenas.")) return;
  if (statusCena(id) === "Bloqueada") { toast("Conclua o Capítulo 1 antes deste."); return; }
  const cap = LIVRO.capitulos.find(x => x.cenas.includes(id));
  if (cap) capAtual = cap.id;
  cenaAtual = id; sub = "ask"; rascunho = novoRascunho(); feedback = null;
  renderCena(); showView("vCasa", "navCasa");
}
function novoRascunho() { return { opcao: null, justificativaId: null, montagem: { alegacao: null, inferencia: null, contraexemplo: null, limitacao: null } }; }

function podeEnviar(c) {
  if (c.modoResposta === "montagem") return Object.values(rascunho.montagem).every(Boolean);
  if (rascunho.opcao === "naoSei") return true;
  return !!rascunho.opcao && !!rascunho.justificativaId;
}
function selectHtml(slot, label, banco) {
  const atual = rascunho.montagem[slot] || "";
  return `<label class="field"><span>${esc(label)}</span><select data-slot="${slot}">
    <option value="">Escolha...</option>${banco.map(o => `<option value="${esc(o.id)}"${atual === o.id ? " selected" : ""}>${esc(o.texto)}</option>`).join("")}</select></label>`;
}

function renderCena() {
  const c = CENAS[cenaAtual];
  if (!c) { goCasa(); return; }
  if (sub === "fb") { renderFeedback(c); return; }
  const cap = capitulo(capAtual);
  let bloco;
  if (c.modoResposta === "montagem") {
    bloco = `<div class="profile-card"><p class="quiz-label">Monte a cadeia completa</p>
      ${selectHtml("alegacao", "Alegação", BANCOS.alegacoes)}
      ${selectHtml("inferencia", "Inferência", BANCOS.inferencias)}
      ${selectHtml("contraexemplo", "Contraexemplo", BANCOS.contraexemplos)}
      ${selectHtml("limitacao", "Limitação", BANCOS.limitacoes)}
      <button class="btn primary full" id="btnAvaliar" ${podeEnviar(c) ? "" : "disabled"}>Avaliar</button></div>`;
  } else {
    const opts = c.opcoes.map(o => `<button class="quiz-opt ${rascunho.opcao === o.id ? "on" : ""}" data-opt="${esc(o.id)}">${esc(o.texto)}</button>`).join("");
    let just = "";
    if (rascunho.opcao && rascunho.opcao !== "naoSei") {
      just = `<p class="quiz-label" style="margin-top:18px">Justificativa</p><div class="quiz-opts">
        ${c.justificativas.map(j => `<button class="quiz-opt ${rascunho.justificativaId === j.id ? "on" : ""}" data-just="${esc(j.id)}">${esc(j.texto)}</button>`).join("")}</div>`;
    }
    bloco = `<div class="profile-card"><p class="quiz-label">O que você conclui?</p><div class="quiz-opts">${opts}</div>
      ${just}<button class="btn primary full" id="btnAvaliar" style="margin-top:16px" ${podeEnviar(c) ? "" : "disabled"}>Avaliar</button></div>`;
  }
  const aleg = ALEGOES[c.alegacaoId], ev = EVIDENCIAS[c.evidenciaIds[0]], inf = INFERENCIAS[c.inferenciaId];
  $("casaContent").innerHTML = `
    <button class="back" id="sairCena">← Voltar para Praticar</button>
    <div class="logos-wrap">${LOGOS()}</div>
    <p class="kicker">${esc(cap ? cap.numero : "Cena")} · ${esc(c.tipo)} · ${esc(DOMINIOS[c.dominioSuperficie].nome)}</p>
    <div class="cena-card"><p class="quiz-label">Alegação</p><p class="claim">${esc(aleg.proposicao)}</p>
      <p class="quiz-label" style="margin-top:16px">Evidência</p><p class="small">${esc(ev.descricao)}</p>
      <p class="quiz-label" style="margin-top:16px">Inferência</p><p class="small">${esc(inf.descricao)}</p></div>
    ${bloco}`;
  $("sairCena").addEventListener("click", goPraticar);
  document.querySelectorAll("[data-opt]").forEach(b => b.addEventListener("click", () => {
    rascunho.opcao = b.dataset.opt;
    if (rascunho.opcao === "naoSei") rascunho.justificativaId = null;
    renderCena();
  }));
  document.querySelectorAll("[data-just]").forEach(b => b.addEventListener("click", () => { rascunho.justificativaId = b.dataset.just; renderCena(); }));
  document.querySelectorAll("[data-slot]").forEach(s => s.addEventListener("change", () => { rascunho.montagem[s.dataset.slot] = s.value; renderCena(); }));
  $("btnAvaliar").addEventListener("click", enviar);
}

async function enviar() {
  if (exigirConta("Modo visita: entre para responder.")) return;
  const c = CENAS[cenaAtual];
  if (!c || !podeEnviar(c)) return;
  const resposta = {
    opcao: rascunho.opcao, justificativaId: rascunho.justificativaId,
    montagem: c.modoResposta === "montagem"
      ? [rascunho.montagem.alegacao, rascunho.montagem.inferencia, rascunho.montagem.contraexemplo, rascunho.montagem.limitacao] : null
  };

  let d;
  if (NUVEM && sessao) {
    // O servidor recalcula o Desempenho e a transição; o front só exibe.
    try {
      const r = await sbRpc("avaliar_cena", {
        p_cena_id: c.id,
        p_opcao: resposta.opcao || null,
        p_justificativa_id: resposta.justificativaId || null,
        p_montagem: resposta.montagem || null
      });
      state = r.estado;
      d = r.desempenho;
    } catch (e) {
      toast("Não foi possível avaliar no servidor: " + e.message);
      return;
    }
  } else {
    // Modo local/visitante: sem servidor, usa o motor congelado.
    d = avaliar(c, resposta, state);
    state.aprendiz.desempenhos.push(d);
    aplicarTransicao(d, state);
  }

  saveEstado();
  feedback = { desempenho: d, cena: c }; sub = "fb";
  renderCena();
}

function renderFeedback(c) {
  const d = feedback.desempenho;
  let cls = "ok", logo = LOGOS("acende"), titulo = c.feedbackValido, corpo = "", acao = "";
  if (d.resultadoQualitativo === "fraco") {
    cls = "no"; logo = LOGOS("duvida"); titulo = "Quase. Olhe de novo.";
    corpo = `<p><b>Contraste:</b> ${esc(CONTRAEXEMPLOS[c.contraexemploId].descricao)}</p>`;
    acao = `<button class="btn primary" id="btnTentar">Tentar de novo</button>`;
  } else if (d.resultadoQualitativo === "neutro") {
    cls = "no"; logo = LOGOS(); titulo = "Tudo bem. Vamos olhar juntos.";
    corpo = `<p>${esc(c.dica)}</p><button class="btn primary" id="btnTentar">Tentar de novo</button>`;
  } else {
    let extra = "";
    if (d.resultadoQualitativo === "forte" && c.tipo === "recuperação") extra = "<p>Critério de Domínio fechado.</p>";
    if (d.resultadoQualitativo === "transferido") extra = "<p>Competência transferida.</p>";
    if (d.resultadoQualitativo === "intermediário") extra = "<p>Primeiro Desempenho válido registrado.</p>";
    corpo = extra;
    const cap = LIVRO.capitulos.find(x => x.cenas.includes(c.id));
    const ultima = cap && cap.cenas[cap.cenas.length - 1] === c.id;
    acao = `<button class="btn primary" id="btnProxima">${ultima ? "Voltar ao praticar" : "Próxima Cena →"}</button>`;
  }
  $("casaContent").innerHTML = `<button class="back" id="sairCena">← Voltar para Praticar</button>
    <div class="logos-wrap">${logo}</div>
    <div class="quiz-feedback ${cls}"><div><h2 style="font-size:24px;margin-bottom:8px">${esc(titulo)}</h2>${corpo}</div></div>
    <div class="btn-row" style="margin-top:16px">${acao}</div>`;
  $("sairCena").addEventListener("click", goPraticar);
  const tentar = $("btnTentar");
  if (tentar) tentar.addEventListener("click", () => { rascunho = novoRascunho(); sub = "ask"; renderCena(); });
  const prox = $("btnProxima");
  if (prox) prox.addEventListener("click", () => {
    const cap = LIVRO.capitulos.find(x => x.cenas.includes(cenaAtual));
    const i = cap ? cap.cenas.indexOf(cenaAtual) : -1;
    const next = cap && cap.cenas[i + 1];
    if (next) abrirCena(next); else goPraticar();
  });
}

/* --------------------------- Revisar --------------------------- */

function renderRevisar() {
  const ativas = [];
  Object.keys(COMPETENCIAS).forEach(id => state.aprendiz.estados[id].concepcoesErradas.forEach(ce => { if (!ce.corrigida) ativas.push(ce); }));
  const cards = ativas.length ? ativas.map(ce => {
    const origem = CONCEPOES_ERRADAS[ce.id];
    const cx = origem && CONTRAEXEMPLOS[origem.contraexemploId];
    const cena = Object.values(CENAS).find(c => c.concepcaoErradaAlvoId === ce.id);
    return `<div class="profile-card"><p class="quiz-label">Concepção ativa</p>
      <p class="claim">${esc(origem ? origem.descricao : ce.id)}</p>
      ${cx ? `<p class="small"><b>Contraste:</b> ${esc(cx.descricao)}</p>` : ""}
      ${cena ? `<button class="btn small" data-cena="${cena.id}" style="margin-top:12px" ${soLeitura() ? 'disabled title="Entre para responder"' : ""}>${soLeitura() ? "Só leitura" : `Refazer Cena ${cena.id}`}</button>` : ""}</div>`;
  }).join("") : `<div class="profile-card"><p class="small">Nenhuma concepção errada ativa.</p></div>`;
  const fracos = state.aprendiz.desempenhos.filter(d => d.resultadoQualitativo === "fraco" || d.resultadoQualitativo === "neutro").slice(-4).reverse();
  const tentativas = fracos.length ? fracos.map(d => `<div class="row"><span>${esc(d.id)} · ${esc(d.cenaId)} · ${esc(d.resultadoQualitativo)}</span>
    <button class="btn small" data-cena="${esc(d.cenaId)}" ${soLeitura() ? 'disabled title="Entre para responder"' : ""}>${soLeitura() ? "Só leitura" : "Refazer"}</button></div>`).join("") : "";
  $("revRaciocinio").innerHTML = `<p class="kicker">Revisão</p><h1 style="font-size:30px">O que ficou para trás.</h1>
    <p class="note">Ideias ainda não corrigidas e Cenas para refazer.</p>${cards}
    ${tentativas ? `<div class="profile-card"><h3>Tentativas recentes</h3>${tentativas}</div>` : ""}`;
  document.querySelectorAll("#revRaciocinio [data-cena]").forEach(b => b.addEventListener("click", () => abrirCena(b.dataset.cena)));
  if (!deck.length && deckIdx === 0) startCards(); else drawDeck();
}

let deck = [], deckIdx = 0, flipped = false, knownCount = 0, animating = false;
function setSeg(which) {
  $("segCards").classList.toggle("on", which === "cards");
  $("segGloss").classList.toggle("on", which === "gloss");
  $("revCards").classList.toggle("hidden", which !== "cards");
  $("revGloss").classList.toggle("hidden", which !== "gloss");
}
$("segCards").addEventListener("click", () => setSeg("cards"));
$("segGloss").addEventListener("click", () => { setSeg("gloss"); renderGloss($("search").value); });
function goRevisarGloss(key) { goRevisar(); setSeg("gloss"); $("search").value = key || ""; renderGloss(key || ""); }
function startCards() { deck = Object.keys(GLOSS).sort(() => Math.random() - 0.5); deckIdx = 0; flipped = false; knownCount = 0; drawDeck(); }
function drawDeck() {
  const area = $("deck");
  if (deckIdx >= deck.length) {
    area.innerHTML = `<div class="deck-card top"><div class="face-l">Rodada concluída</div><div class="face-b">Você sabia ${knownCount} de ${deck.length} termos.</div>
      <div class="hint"><button class="btn" id="restart" ${soLeitura() ? "disabled" : ""}>Embaralhar de novo</button></div></div>`;
    $("counter").textContent = ""; $("know").disabled = $("dontKnow").disabled = true;
    $("restart").addEventListener("click", startCards); return;
  }
  $("know").disabled = $("dontKnow").disabled = soLeitura();
  const k = deck[deckIdx];
  const behind = [1,2].filter(n => deckIdx + n < deck.length).map(n => `<div class="deck-card back${n}"></div>`).reverse().join("");
  area.innerHTML = behind + `<div class="deck-card top" id="topCard">${flipped
    ? `<div class="face-b">${esc(GLOSS[k].def)}</div><div class="hint">Toque para voltar</div>`
    : `<div class="face-l">${esc(k)}</div><div class="hint">Toque para ver a definição</div>`}</div>`;
  $("topCard").addEventListener("click", () => { if (!animating) { flipped = !flipped; drawDeck(); } });
  $("counter").textContent = `${deckIdx + 1} de ${deck.length}`;
}
function throwCard(knew) {
  if (exigirConta("Modo visita: entre para usar os cartões.")) return;
  if (animating || deckIdx >= deck.length) return;
  animating = true;
  const top = $("topCard");
  if (top) top.classList.add(knew ? "fly-know" : "fly-dont");
  setTimeout(() => { if (knew) knownCount++; else deck.push(deck[deckIdx]); deckIdx++; flipped = false; animating = false; drawDeck(); }, 300);
}
$("know").addEventListener("click", () => throwCard(true));
$("dontKnow").addEventListener("click", () => throwCard(false));
function renderGloss(q) {
  q = q.trim().toLowerCase();
  const keys = Object.keys(GLOSS).sort((a,b) => a.localeCompare(b,"pt")).filter(k => !q || k.toLowerCase().includes(q) || GLOSS[k].def.toLowerCase().includes(q));
  $("glList").innerHTML = keys.length ? keys.map(k => `<div class="gl-item"><h3>${esc(k)}</h3><p>${esc(GLOSS[k].def)}</p><p class="ex">${esc(GLOSS[k].ex)}</p></div>`).join("") : `<div class="gl-item"><p>Nenhum termo encontrado.</p></div>`;
}
$("search").addEventListener("input", e => renderGloss(e.target.value));

/* --------------------------- Perfil --------------------------- */

function renderPerfil() {
  const nome = perfil.apelido.trim() || "você";
  const p = progressoGeral();
  $("progressList").innerHTML = `<div class="bar-row"><div class="lbl"><span>Livro piloto</span><span>${p.n} de ${p.total} Cenas</span></div>
    <div class="bar"><span style="width:${p.pct}%"></span></div></div>` +
    LIVRO.capitulos.map(c => `<div class="bar-row"><div class="lbl"><span>${esc(c.titulo)}</span><span>${c.cenas.length ? cenasFeitas(c) + "/" + c.cenas.length + (perfil.lidos.includes(c.id) ? " · lido" : "") : (perfil.lidos.includes(c.id) ? "lido" : "—")}</span></div></div>`).join("");
  $("competenciasPerfil").innerHTML = Object.keys(COMPETENCIAS).map(id => {
    const e = state.aprendiz.estados[id];
    const ativas = e.concepcoesErradas.filter(c => !c.corrigida).length;
    return `<div class="row"><span>${esc(COMPETENCIAS[id].nome)}<br><span class="note">${esc(e.nivel)} · concepções ativas: ${ativas}</span></span>
      <span>${esc(e.forca || "—")}</span></div>`;
  }).join("");
  const conta = $("contaContent");
  if (NUVEM && sessao) {
    conta.innerHTML = `<div class="row"><span>E-mail</span><span>${esc(sessao.user.email || "—")}</span></div>
      <div class="row"><span>Sessão</span><span>conectada</span></div>
      <div class="row"><span>Apelido</span><span>${esc(nome)}</span></div>
      <button class="btn" id="btnSairPerfil" style="margin-top:14px">Sair da conta</button>`;
    $("btnSairPerfil").addEventListener("click", sbSair);
  } else {
    conta.innerHTML = `<div class="row"><span>Modo</span><span>${NUVEM ? "visitante · somente leitura" : "local · sem servidor"}</span></div>
      <div class="row"><span>Apelido</span><span>${esc(nome)}</span></div>
      ${NUVEM ? '<button class="btn primary" id="btnEntrarPerfil" style="margin-top:14px">Entrar com e-mail</button>' : ""}`;
    const b = $("btnEntrarPerfil");
    if (b) b.addEventListener("click", goEntrar);
  }
  $("apelido").value = perfil.apelido;
  $("tamanhoTexto").value = perfil.tamanhoTexto;
  const inst = $("btnInstalar");
  inst.hidden = !installPrompt;
}

$("apelido").addEventListener("input", e => {
  if (exigirConta("Modo visita: entre para alterar suas preferências.")) { e.target.value = perfil.apelido; return; }
  perfil.apelido = e.target.value; savePerfil(); salvarPreferenciasNuvem(); renderHeader();
});
$("tamanhoTexto").addEventListener("change", e => {
  if (exigirConta("Modo visita: entre para alterar suas preferências.")) { e.target.value = perfil.tamanhoTexto; return; }
  perfil.tamanhoTexto = e.target.value; savePerfil(); aplicarPreferencias(); salvarPreferenciasNuvem();
});
$("btnApagar").addEventListener("click", async () => {
  if (exigirConta("Modo visita: entre para apagar seus dados.")) return;
  const remoto = !!(NUVEM && sessao);
  if (!confirm(remoto
    ? "Apagar todo o seu progresso e preferências da nuvem e deste aparelho?"
    : "Apagar todo o progresso e as preferências deste aparelho?")) return;
  if (remoto) {
    try { await sbRpc("apagar_dados", {}); }
    catch (e) { toast("Não foi possível apagar na nuvem: " + e.message); return; }
  }
  try { localStorage.removeItem(KEY); localStorage.removeItem(PROFILE_KEY); } catch (e) {}
  state = estadoInicial(); perfil = perfilInicial(); saveEstado(); savePerfil(); aplicarPreferencias();
  toast(remoto ? "Dados apagados da nuvem e do aparelho." : "Dados apagados neste aparelho.");
  goCasa(); renderPerfil();
});
$("btnSync").addEventListener("click", async () => {
  if (exigirConta("Modo visita: entre para sincronizar.")) return;
  if (!NUVEM || !sessao) { toast(NUVEM ? "Entre para sincronizar." : "Sem servidor configurado: dados locais."); return; }
  await carregarNuvem(); toast("Progresso atualizado do servidor.");
});

/* --------------------------- Geral --------------------------- */

const INFO_TEXT = {
  ajuda: { title: "Como usar o Ágora", text: "Leia um capítulo, marque como lido e depois abra as Cenas. As respostas medem raciocínio, não opinião. Use Revisar para refazer o que ficou." },
  sobre: { title: "Ágora · v0", text: "Versão 0 com motor validado: 2 competências, 9 Cenas, 3 domínios. Conteúdo provisório. Sem nota de concordância política." }
};
document.querySelectorAll("[data-info]").forEach(b => b.addEventListener("click", () => {
  const t = INFO_TEXT[b.dataset.info];
  $("infoTitle").textContent = t.title; $("infoText").textContent = t.text; $("infoPanel").hidden = false;
}));
$("infoClose").addEventListener("click", () => { $("infoPanel").hidden = true; });
$("infoPanel").addEventListener("click", e => { if (e.target === $("infoPanel")) $("infoPanel").hidden = true; });

$("headerContinue").addEventListener("click", () => {
  if (NUVEM && !sessao) { goEntrar(); return; }
  const prox = primeiraPendente();
  if (prox) abrirCena(prox); else goRevisar();
});
$("headerSair").addEventListener("click", sbSair);

window.addEventListener("beforeinstallprompt", e => {
  e.preventDefault(); installPrompt = e;
  const b = $("btnInstalar"); if (b) b.hidden = false;
});
$("btnInstalar").addEventListener("click", async () => {
  if (!installPrompt) return;
  await installPrompt.userChoice; installPrompt = null; $("btnInstalar").hidden = true;
});
if ("serviceWorker" in navigator && (location.protocol === "http:" || location.protocol === "https:")) {
  window.addEventListener("load", () => navigator.serviceWorker.register("sw.js").catch(() => {}));
}

renderNav();
aplicarPreferencias();
renderHeader();
if (view === "entrar") { renderEntrar(); showView("vEntrar", null); }
else { renderCasa(); showView("vCasa", "navCasa"); }
initAuth();
if (sessao && view === "casa") carregarNuvem();
