// Quanto de histórico fica guardado no celular. O resto é buscado quando a tela pede
// (um mês antigo em Transações, Análise ou Cartões) e não é guardado.

/** Meses completos guardados além do atual (3 = atual + 3 anteriores). */
export const MESES_GUARDADOS = 3;

export function inicioDaJanela(hoje = new Date()): Date {
  return new Date(hoje.getFullYear(), hoje.getMonth() - MESES_GUARDADOS, 1);
}

/** "2026-07" (mês local), usado nas chaves do cache. */
export function chaveDoMes(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

/** O mês (chave "aaaa-mm") está dentro do que fica guardado? */
export function mesGuardado(chave: unknown, hoje = new Date()): boolean {
  return typeof chave === "string" && chave >= chaveDoMes(inicioDaJanela(hoje));
}
