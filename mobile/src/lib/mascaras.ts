// Máscaras de digitação: o campo põe vírgula, pontos, barras e traços sozinho.
// - dinheiro: como no app do banco, os números entram pelos centavos (1 → 0,01; 1234 → 12,34; 123456 → 1.234,56)
// - data: dd/mm/aaaa · mesAno: mm/aaaa · hora: hh:mm
// - documento: CPF (000.000.000-00) até 11 números, CNPJ (00.000.000/0000-00) com mais
// Os textos formatados continuam sendo lidos por lerValor, lerDataHora etc.
import { lerValor } from "./formatar";

export type Mascara = "dinheiro" | "data" | "mesAno" | "hora" | "documento";

const digitos = (t: string) => t.replace(/\D/g, "");

function dinheiro(numeros: string): string {
  const d = numeros.replace(/^0+/, "").slice(0, 13);
  if (!d) return "";
  const p = d.padStart(3, "0");
  const inteiro = p.slice(0, -2).replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  return `${inteiro},${p.slice(-2)}`;
}

/** Junta os números com os separadores nas posições dadas (ex.: data = "/" depois do 2º e do 4º). */
function montar(numeros: string, partes: [number, string][], maximo: number): string {
  const d = numeros.slice(0, maximo);
  let saida = "";
  for (let i = 0; i < d.length; i++) {
    const sep = partes.find(([pos]) => pos === i);
    if (sep && i > 0) saida += sep[1];
    saida += d[i];
  }
  return saida;
}

/** Aplica a máscara ao que a pessoa acabou de digitar (usar no onChangeText). */
export function aplicarMascara(tipo: Mascara, texto: string): string {
  const d = digitos(texto);
  switch (tipo) {
    case "dinheiro":
      return dinheiro(d);
    case "data":
      return montar(d, [[2, "/"], [4, "/"]], 8);
    case "mesAno":
      return montar(d, [[2, "/"]], 6);
    case "hora":
      return montar(d, [[2, ":"]], 4);
    case "documento":
      return d.length <= 11
        ? montar(d, [[3, "."], [6, "."], [9, "-"]], 11)
        : montar(d, [[2, "."], [5, "."], [8, "/"], [12, "-"]], 14);
  }
}

/**
 * Como mostrar um valor que já estava no campo (ex.: "50" ou "49.9" vindo do banco de dados):
 * dinheiro vira "50,00"; os outros só recebem a máscara.
 */
export function exibirMascara(tipo: Mascara, valor: string | undefined | null): string {
  const v = valor ?? "";
  if (!v) return "";
  if (tipo === "dinheiro") {
    if (/^\d{1,3}(\.\d{3})*,\d{2}$/.test(v)) return v;
    const n = lerValor(v);
    return n == null ? "" : dinheiro(String(Math.round(n * 100)));
  }
  // Valor antigo sem o zero na frente ("9:30", "7/1/2026"): completa antes de aplicar a máscara.
  const h = tipo === "hora" ? v.match(/^(\d{1,2}):(\d{2})$/) : null;
  if (h) return `${h[1].padStart(2, "0")}:${h[2]}`;
  const d = tipo === "data" ? v.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/) : null;
  if (d) return `${d[1].padStart(2, "0")}/${d[2].padStart(2, "0")}/${d[3]}`;
  return aplicarMascara(tipo, v);
}

/** Teclado de cada máscara. */
export const tecladoDaMascara: Record<Mascara, "number-pad"> = {
  dinheiro: "number-pad",
  data: "number-pad",
  mesAno: "number-pad",
  hora: "number-pad",
  documento: "number-pad",
};
