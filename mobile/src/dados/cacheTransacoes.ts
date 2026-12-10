// Atualiza as listas de transações já guardadas no cache sem baixar tudo de novo:
// troca as linhas que mudaram, acrescenta as novas onde elas cabem e tira as apagadas.

interface Linha {
  id: string;
  data: string;
  conta_tipo: string | null;
  status?: string | null;
  total_parcelas?: number | null;
}

function inicioDaChave(mes: unknown): Date | null {
  const m = typeof mes === "string" ? mes.match(/^(\d{4})-(\d{2})$/) : null;
  return m ? new Date(Number(m[1]), Number(m[2]) - 1, 1) : null;
}

/**
 * A transação pertence a esta lista? true/false, ou null quando não dá para saber
 * (ex.: resultado de busca): nesse caso só se atualiza a linha que já estava lá.
 */
export function cabeNaLista(chave: readonly unknown[], t: Linha): boolean | null {
  const [, tipo, mes] = chave;
  const inicio = inicioDaChave(mes);
  if (!inicio) return null;
  const d = new Date(t.data);
  // Parcela futura que o banco já mandou (lancamentoFuturo em consultas.ts): só a lista do cartão a recebe.
  const futura = t.status === "PENDING" && (t.total_parcelas ?? 0) >= 2 && d.getTime() > Date.now();
  if (futura && tipo !== "cartao") return false;
  if (tipo === "recentes" || tipo === "historico") return d >= inicio;
  if (tipo === "cartao") return t.conta_tipo === "CREDIT" && d >= inicio;
  if (tipo === "mes") return d >= inicio && d < new Date(inicio.getFullYear(), inicio.getMonth() + 1, 1);
  return null;
}

/** Mesma ordem do servidor: data mais recente primeiro, depois id. */
function ordenar<T extends Linha>(a: T, b: T): number {
  const da = Date.parse(a.data);
  const db = Date.parse(b.data);
  if (da !== db) return db - da;
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

/** Devolve a lista atualizada, ou a mesma lista (mesmo objeto) se nada mudou. */
export function mesclarTransacoes<T extends Linha>(lista: T[], chave: readonly unknown[], novas: T[], removidas: Set<string>): T[] {
  const porId = new Map(novas.map((n) => [n.id, n]));
  const existentes = new Set(lista.map((t) => t.id));
  let mudou = false;
  const resultado: T[] = [];
  for (const t of lista) {
    if (removidas.has(t.id) || porId.has(t.id)) {
      mudou = true;
      continue;
    }
    resultado.push(t);
  }
  for (const n of novas) {
    const cabe = cabeNaLista(chave, n);
    // A lista do cartão também traz parcelas com data antiga que estão numa fatura do período:
    // a linha que já estava nela continua, mesmo com a data antes do início.
    const manter = existentes.has(n.id) && (cabe === null || chave[1] === "cartao");
    if (cabe === true || manter) {
      resultado.push(n);
      mudou = true;
    }
  }
  if (!mudou) return lista;
  return resultado.sort(ordenar);
}
