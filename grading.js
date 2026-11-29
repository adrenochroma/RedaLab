// Regras de cálculo das notas (puras, testáveis). Níveis 0 a 5 => pontos 0, 40, ..., 200.
export const PTS = [0, 40, 80, 120, 160, 200];
export function calcular(v) {
  const tang = v.a2 === 1;
  const c1 = v.a1 === 0 ? 0 : (v.a1 === 2 && v.b1 === 2 ? 1 : Math.min(v.a1, v.b1));
  const c2 = Math.min(v.a2, v.b2, v.c2);
  let c3 = Math.min(v.a3, v.b3); if (tang) c3 = Math.min(c3, 1);
  let c4 = v.a4;
  if (c4 === 5 && v.b4 < 2) c4 = 4;
  if (c4 >= 4 && v.b4 < 1) c4 = 3;
  if (v.c4) c4 = Math.min(c4, 4);
  if (v.d4) c4 = Math.min(c4, 2);
  let c5 = v.elementos;
  if (v.cd) c5 = Math.min(c5, 2);
  if (tang) c5 = Math.min(c5, 1);
  if (v.dh) c5 = 0;
  let niveis = [c1, c2, c3, c4, c5];
  if (v.z) niveis = [0, 0, 0, 0, 0];
  const pontos = niveis.map(l => PTS[l]);
  return {niveis, pontos, total: pontos.reduce((a, b) => a + b, 0)};
}
