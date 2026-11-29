// ÚNICO arquivo que fala com o banco. As telas leem o cache `api` e chamam as funções abaixo.
import {sb} from "./supabaseClient.js";

export const api = {uid: null, papel: null, consentido: false, usuario: null, tema: null,
  historico: [], fila: [], posts: [], turmas: [], convites: []};

const ok = ({data, error}) => { if (error) throw new Error(error.message); return data; };
const dias = d => Math.max(0, Math.floor((Date.now() - new Date(d)) / 864e5));
const dm = d => new Date(d).toLocaleDateString("pt-BR", {day: "2-digit", month: "2-digit"});

export async function carregar() {
  const {data: {user}} = await sb.auth.getUser();
  if (!user) return false;
  const p = ok(await sb.from("perfis").select("*").eq("id", user.id).single());
  Object.assign(api, {uid: user.id, papel: p.papel, consentido: !!p.consentimento_em});
  api.usuario = {nome: p.nome || user.email, escola: p.escola || "", serie: p.serie || "", cidade: p.cidade || "", uf: p.uf || "", ano: p.ano_prova || ""};

  const t = ok(await sb.from("temas").select("*").eq("publicado", true).order("semana", {ascending: false}).limit(1))[0];
  api.tema = t ? {id: t.id, titulo: t.titulo, motivadores: t.motivadores || ""} : {id: null, titulo: "Nenhum tema publicado ainda", motivadores: ""};

  api.posts = ok(await sb.from("postagens").select("*").order("criada_em", {ascending: false}))
    .map(x => ({t: x.titulo, by: x.autor_nome, cat: x.categoria, b: x.corpo, ok: x.publicada, meu: x.autor_id === user.id}));
  api.turmas = ok(await sb.from("turmas").select("id,nome,codigo,corretor_nome,aulas(titulo,inicio,link)").order("nome"))
    .map(x => ({id: x.id, nome: x.nome, codigo: x.codigo, prof: x.corretor_nome || "", aulas: (x.aulas || []).map(a => ({t: a.titulo, d: a.inicio, link: a.link}))}));

  if (p.papel === "aluno") {
    const r = ok(await sb.from("redacoes").select("id,enviada_em,temas(titulo),correcoes(c1,c2,c3,c4,c5,comentario,corretor_nome)")
      .eq("aluno_id", user.id).eq("status", "devolvida").order("enviada_em"));
    api.historico = r.filter(x => x.correcoes.length).map(x => {
      const c = x.correcoes[0];
      return {id: x.id, tema: x.temas?.titulo || "Tema livre", data: dm(x.enviada_em), c: [c.c1, c.c2, c.c3, c.c4, c.c5], prof: c.corretor_nome || "Corretor", msg: c.comentario || ""};
    });
  }
  if (p.papel === "corretor") {
    const r = ok(await sb.from("redacoes").select("id,texto,imagem_path,linhas,atribuida_em,enviada_em,perfis!redacoes_aluno_id_fkey(nome,escola)")
      .eq("corretor_id", user.id).neq("status", "devolvida").order("atribuida_em"));
    api.fila = await Promise.all(r.map(async x => ({
      id: x.id, aluno: x.perfis?.nome || "Aluno", escola: x.perfis?.escola || "", dias: dias(x.atribuida_em || x.enviada_em),
      linhas: x.linhas ? x.linhas + " linhas" : "foto", texto: x.texto || "",
      imagem: x.imagem_path ? (await sb.storage.from("redacoes").createSignedUrl(x.imagem_path, 3600)).data?.signedUrl : null})));
  }
  if (p.papel === "admin") api.convites = ok(await sb.from("convites").select("*").order("criado_em")).map(c => ({email: c.email, papel: c.papel, ativo: c.ativo}));
  return true;
}

// ---- autenticação ----
const volta = () => location.origin + location.pathname;
export const loginGoogle = () => sb.auth.signInWithOAuth({provider: "google", options: {redirectTo: volta()}});
export const loginEmail = async email => ok(await sb.auth.signInWithOtp({email, options: {emailRedirectTo: volta()}}));
export const sair = () => sb.auth.signOut();

// ---- aluno ----
export async function salvarPerfil(v) {
  ok(await sb.from("perfis").update({nome: v.nome, escola: v.escola, serie: v.serie, cidade: v.cidade, uf: v.uf.toUpperCase(), ano_prova: v.ano, consentimento_em: new Date().toISOString()}).eq("id", api.uid));
}
async function comprimir(file) {  // reduz a foto no aparelho antes de enviar (economiza dados)
  const bmp = await createImageBitmap(file), k = Math.min(1, 1600 / bmp.width);
  const cv = document.createElement("canvas"); cv.width = bmp.width * k; cv.height = bmp.height * k;
  cv.getContext("2d").drawImage(bmp, 0, 0, cv.width, cv.height);
  return new Promise(r => cv.toBlob(r, "image/jpeg", 0.7));
}
export async function enviarRedacao({texto, arquivo}) {
  let imagem_path = null;
  if (arquivo) {
    imagem_path = `${api.uid}/${Date.now()}.jpg`;
    ok(await sb.storage.from("redacoes").upload(imagem_path, await comprimir(arquivo), {contentType: "image/jpeg"}));
  }
  ok(await sb.from("redacoes").insert({aluno_id: api.uid, tema_id: api.tema?.id || null, texto: texto || null, imagem_path}));
}
export const entrarTurma = async codigo => ok(await sb.rpc("entrar_turma", {p_codigo: codigo}));

// ---- corretor ----
export const pegarRedacoes = async () => ok(await sb.rpc("pegar_redacoes", {qtd: 3}));
export async function devolverCorrecao(redacaoId, {pontos, comentario, zero}) {
  const [c1, c2, c3, c4, c5] = pontos;
  ok(await sb.from("correcoes").insert({redacao_id: redacaoId, corretor_id: api.uid, c1, c2, c3, c4, c5, comentario, zero_motivo: zero}));
}
export const criarPost = async p => ok(await sb.from("postagens").insert({autor_id: api.uid, categoria: p.cat, titulo: p.t, corpo: p.b}));
export const criarTurma = async nome => ok(await sb.from("turmas").insert({nome, corretor_id: api.uid}));
export const agendarAula = async (turma_id, a) => ok(await sb.from("aulas").insert({turma_id, titulo: a.t, inicio: new Date(a.d).toISOString(), link: a.l}));

// ---- administrador ----
export const definirConvite = async (email, papel, ativo) => ok(await sb.rpc("definir_convite", {p_email: email, p_papel: papel, p_ativo: ativo}));
