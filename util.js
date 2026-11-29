export const $ = (s, r = document) => r.querySelector(s);
export const h = s => String(s ?? "").replace(/[&<>"]/g, c => ({"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;"}[c]));
export const soma = c => c.reduce((a, b) => a + b, 0);
export const S = {role: null};
export const NAV = {
  aluno: [["inicio", "Início"], ["redacoes", "Redações"], ["enviar", "Enviar"], ["area", "Minha área"], ["turmas", "Turmas"]],
  corretor: [["fila", "Fila"], ["postar", "Postar"], ["turmas", "Turmas"]],
  coordenador: [["turmas", "Turmas"]],
  admin: [["admin", "Convites"]]
};
export function toast(m) {
  const t = $("#toast"); t.textContent = m; t.style.display = "block";
  clearTimeout(toast.i); toast.i = setTimeout(() => t.style.display = "none", 3200);
}
