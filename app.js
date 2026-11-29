// Roteador, eventos e inicialização. Regras de negócio ficam em grading.js; banco em api.js.
import {sb, configurado} from "./supabaseClient.js";
import * as A from "./api.js";
import {api} from "./api.js";
import {V} from "./views.js";
import {$, S, NAV, toast} from "./util.js";
import {calcular} from "./grading.js";

const run = async fn => { try { await fn(); } catch (e) { toast(e.message || "Algo deu errado. Tente de novo."); } };
const recarregar = async () => { await A.carregar(); render(); };

function render() {
  const app = $("#app");
  if (!configurado) { app.innerHTML = `<main><div class="card"><h2>Falta configurar</h2><p>Preencha <code>public/js/config.js</code> com a URL e a chave anon do seu projeto Supabase (veja o README).</p></div></main>`; return; }
  if (!S.role) { app.innerHTML = `<main>${V.login()}</main>`; return; }
  const [r, arg] = (location.hash.slice(1) || "").split("/"), nav = NAV[S.role] || NAV.aluno;
  const cur = V[r] && (nav.some(n => n[0] === r) || r === "corrigir" || r === "perfil") ? r : nav[0][0];
  app.innerHTML = `<header><div class="bar"><span class="brand"><i></i>Redação para Todos</span><span><span class="tag">${S.role}</span> <button class="sec sm" data-act="sair">Sair</button></span></div>
  <nav aria-label="Principal">${nav.map(n => `<a href="#${n[0]}"${n[0] === cur ? " aria-current=page" : ""}>${n[1]}</a>`).join("")}</nav></header><main>${cur === "corrigir" ? V.corrigir(arg) : V[cur]()}</main>`;
  if (cur === "corrigir" && $("#fc")) atualizarNota();
}

function lerForm() {
  const g = i => +$("#" + i).value, k = i => $("#" + i).checked;
  return {z: g("z"), a1: g("a1"), b1: g("b1"), a2: g("a2"), b2: g("b2"), c2: g("c2"), a3: g("a3"), b3: g("b3"), a4: g("a4"), b4: g("b4"),
    c4: k("c4"), d4: k("d4"), elementos: document.querySelectorAll(".el:checked").length, cd: k("cd"), dh: k("dh")};
}
function atualizarNota() {
  const r = calcular(lerForm());
  $("#tot").textContent = r.total;
  $("#det").textContent = lerForm().z ? "Nota zero por situação de anulação." : r.pontos.map((p, i) => "C" + (i + 1) + " " + p).join(" · ");
  return r;
}

document.addEventListener("input", e => {
  if (e.target.id === "tx") $("#ln").textContent = Math.ceil(e.target.value.length / 75) + " de 30 linhas (estimativa)";
  if (e.target.closest("#fc")) atualizarNota();
});

document.addEventListener("click", e => {
  const b = e.target.closest("[data-act]"); if (!b) return;
  const a = b.dataset.act;
  run(async () => {
    if (a === "google") await A.loginGoogle();
    if (a === "sair") { await A.sair(); S.role = null; location.hash = ""; render(); }
    if (a === "chip") { const g = $("#g"); g.value = (g.value + " " + b.dataset.t).trim(); }
    if (a === "pegar") { const n = await A.pegarRedacoes(); toast(n ? n + " redação(ões) atribuída(s)" : "Não há redações na fila agora"); await recarregar(); }
    if (a === "susp") { const c = api.convites[+b.dataset.i]; await A.definirConvite(c.email, c.papel, !c.ativo); await recarregar(); }
    if (a === "entrar-turma") { await A.entrarTurma($("#cod").value); toast("Você entrou na turma"); await recarregar(); }
    if (a === "enviar") {
      const t = $("#tx").value.trim(), f = $("#ft").files[0], av = $("#av"), l = Math.ceil(t.length / 75);
      av.hidden = true;
      if (!t && !f) { av.hidden = false; av.textContent = "Escreva o texto ou anexe uma foto antes de enviar."; return; }
      if (t && !f && l < 8) { av.hidden = false; av.textContent = "Atenção: textos com até 7 linhas recebem nota zero. Continue escrevendo."; return; }
      await A.enviarRedacao({texto: t, arquivo: f});
      toast("Redação enviada. Você será avisado quando for corrigida."); location.hash = "#area"; await recarregar();
    }
  });
});

document.addEventListener("submit", e => {
  e.preventDefault();
  const f = e.target;
  run(async () => {
    if (f.id === "fl") { await A.loginEmail($("#em").value); toast("Enviamos um link de acesso para o seu e-mail"); }
    if (f.id === "fp") { await A.salvarPerfil({nome: $("#n").value, escola: $("#e").value, serie: $("#s").value, cidade: $("#c").value, uf: $("#u").value, ano: $("#a").value}); toast("Perfil salvo"); location.hash = "#inicio"; await recarregar(); }
    if (f.id === "fc") {
      const id = location.hash.split("/")[1], v = lerForm(), r = calcular(v);
      await A.devolverCorrecao(id, {pontos: r.pontos, comentario: $("#g").value, zero: v.z ? $("#z").selectedOptions[0].text : null});
      toast("Correção devolvida"); location.hash = "#fila"; await recarregar();
    }
    if (f.id === "fpo") { await A.criarPost({t: $("#pt").value, cat: $("#pc").value, b: $("#pb").value}); toast("Enviado para revisão"); await recarregar(); }
    if (f.id === "fi") { await A.definirConvite($("#ie").value, "corretor", true); toast("Convite registrado"); await recarregar(); }
    if (f.id === "ft2") { await A.criarTurma($("#nt").value); toast("Turma criada"); await recarregar(); }
    if (f.dataset.aula) { await A.agendarAula(f.dataset.aula, {t: f.t.value, d: f.d.value, l: f.l.value}); toast("Aula agendada"); await recarregar(); }
  });
});

async function iniciar() {
  if (!configurado) return render();
  const {data: {session}} = await sb.auth.getSession();
  if (session && await A.carregar()) {
    S.role = api.papel;
    if (api.papel === "aluno" && !api.consentido) location.hash = "#perfil";
  }
  render();
  sb.auth.onAuthStateChange(async ev => {
    if (ev === "SIGNED_IN" && !S.role) await iniciar();
    if (ev === "SIGNED_OUT") { S.role = null; render(); }
  });
}
window.addEventListener("hashchange", render);
iniciar();
