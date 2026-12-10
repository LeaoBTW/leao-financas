// Totais e histórico de investimentos (renda fixa, renda variável e poupança).
import type { ClasseInvestimento, Conta, Investimento, PontoHistorico } from "./consultas";

export const NOMES_CLASSE: Record<ClasseInvestimento, string> = {
  renda_fixa: "Renda fixa",
  renda_variavel: "Renda variável",
  poupanca: "Poupança",
};

export const CLASSES: ClasseInvestimento[] = ["renda_fixa", "renda_variavel", "poupanca"];

export function ehClasse(v: string | undefined): v is ClasseInvestimento {
  return v === "renda_fixa" || v === "renda_variavel" || v === "poupanca";
}

export function poupancas(contas: Conta[] | undefined): Conta[] {
  return (contas ?? []).filter((c) => !c.oculta && !c.manual && c.subtipo === "SAVINGS_ACCOUNT");
}

export function totaisPorClasse(investimentos: Investimento[] | undefined, contas: Conta[] | undefined) {
  const t: Record<ClasseInvestimento, number> = { renda_fixa: 0, renda_variavel: 0, poupanca: 0 };
  for (const i of investimentos ?? []) t[i.classe] += Number(i.saldo ?? 0);
  for (const c of poupancas(contas)) t.poupanca += Number(c.saldo ?? 0);
  return { ...t, total: t.renda_fixa + t.renda_variavel + t.poupanca };
}

const chaveMes = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-01`;

export interface MesHistorico {
  mes: Date;
  valor: number;
}

/**
 * Poupanças ocultas em Ajustes › Contas: ficam fora do total de hoje, então também saem do histórico
 * (senão o mês passado com elas parece uma queda em relação a hoje sem elas).
 */
function chavesOcultas(contas: Conta[] | undefined): Set<string> {
  return new Set((contas ?? []).filter((c) => c.oculta && c.subtipo === "SAVINGS_ACCOUNT").map(chavePoupanca));
}

/** Total por mês (de uma classe ou de todas), a partir do registro mensal. */
export function serieHistorico(pontos: PontoHistorico[] | undefined, classe?: ClasseInvestimento, contas?: Conta[]): MesHistorico[] {
  const ocultas = chavesOcultas(contas);
  const porMes = new Map<string, number>();
  for (const p of pontos ?? []) {
    if (classe && p.classe !== classe) continue;
    if (ocultas.has(p.chave)) continue;
    porMes.set(p.mes, (porMes.get(p.mes) ?? 0) + Number(p.saldo));
  }
  return [...porMes.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([mes, valor]) => {
      const [a, m] = mes.split("-").map(Number);
      return { mes: new Date(a, m - 1, 1), valor };
    });
}

/** Saldo do mês passado de um item (investimento ou poupança), se já houver registro. */
export function saldoMesPassado(pontos: PontoHistorico[] | undefined, chave: string, hoje = new Date()): number | null {
  const alvo = chaveMes(new Date(hoje.getFullYear(), hoje.getMonth() - 1, 1));
  const p = (pontos ?? []).find((x) => x.chave === chave && x.mes === alvo);
  return p ? Number(p.saldo) : null;
}

/** Variação entre o total do mês passado e o atual; null se ainda não há mês passado registrado. */
export function variacaoMensal(serie: MesHistorico[], atual: number, hoje = new Date()): { antes: number; diferenca: number; pct: number | null } | null {
  const alvo = new Date(hoje.getFullYear(), hoje.getMonth() - 1, 1).getTime();
  const anterior = serie.find((s) => s.mes.getTime() === alvo);
  if (!anterior) return null;
  const diferenca = atual - anterior.valor;
  return { antes: anterior.valor, diferenca, pct: anterior.valor > 0 ? (diferenca / anterior.valor) * 100 : null };
}

// ---------- Meses anteriores (a partir do registro mensal) ----------

/** Um investimento ou poupança como estava num mês: o último saldo visto naquele mês. */
export interface ItemDoMes {
  chave: string;
  classe: ClasseInvestimento;
  nome: string;
  saldo: number;
  /** O investimento de hoje com a mesma chave (para tipo, banco e detalhe), se ainda existir. */
  inv?: Investimento;
  conta?: Conta;
  /** Saldo do mês anterior, se registrado. */
  antes: number | null;
}

export function mesDoHistorico(mes: Date): string {
  return chaveMes(mes);
}

/** Primeiro mês com registro (para limitar o seletor). */
export function primeiroMesHistorico(pontos: PontoHistorico[] | undefined): Date | null {
  const primeiro = (pontos ?? []).reduce<string | null>((m, p) => (!m || p.mes < m ? p.mes : m), null);
  if (!primeiro) return null;
  const [a, m] = primeiro.split("-").map(Number);
  return new Date(a, m - 1, 1);
}

export function itensDoMes(
  pontos: PontoHistorico[] | undefined,
  mes: Date,
  investimentos: Investimento[] | undefined,
  contas: Conta[] | undefined,
): ItemDoMes[] {
  const alvo = chaveMes(mes);
  const anterior = chaveMes(new Date(mes.getFullYear(), mes.getMonth() - 1, 1));
  const antes = new Map((pontos ?? []).filter((p) => p.mes === anterior).map((p) => [p.chave, Number(p.saldo)]));
  const invs = new Map((investimentos ?? []).map((i) => [`inv|${i.chave_dedup}`, i]));
  const cts = new Map((contas ?? []).map((c) => [chavePoupanca(c), c]));
  const ocultas = chavesOcultas(contas);
  return (pontos ?? [])
    .filter((p) => p.mes === alvo && Number(p.saldo) > 0 && !ocultas.has(p.chave))
    .map((p) => ({
      chave: p.chave,
      classe: p.classe,
      nome: p.nome ?? invs.get(p.chave)?.nome ?? cts.get(p.chave)?.nome ?? "Investimento",
      saldo: Number(p.saldo),
      inv: invs.get(p.chave),
      conta: cts.get(p.chave),
      antes: antes.get(p.chave) ?? null,
    }))
    .sort((a, b) => b.saldo - a.saldo);
}

export function totaisDeItens(itens: ItemDoMes[]) {
  const t: Record<ClasseInvestimento, number> = { renda_fixa: 0, renda_variavel: 0, poupanca: 0 };
  for (const i of itens) t[i.classe] += i.saldo;
  return { ...t, total: t.renda_fixa + t.renda_variavel + t.poupanca };
}

/** Agrupa os itens de um mês por tipo (CDB, LCI, Ações...), usando o investimento de hoje quando existe. */
export function agruparItensPorTipo(itens: ItemDoMes[]): { nome: string; total: number; itens: ItemDoMes[] }[] {
  const grupos = new Map<string, ItemDoMes[]>();
  for (const i of itens) {
    const nome = i.inv ? nomeTipo(i.inv) : "Outros";
    grupos.set(nome, [...(grupos.get(nome) ?? []), i]);
  }
  return [...grupos.entries()]
    .map(([nome, lista]) => ({ nome, total: lista.reduce((s, x) => s + x.saldo, 0), itens: lista }))
    .sort((a, b) => b.total - a.total);
}

/** Mesma chave gravada pela sincronização no histórico da poupança. */
export function chavePoupanca(c: Conta): string {
  return `conta|${c.chave_dedup}`;
}

const SUBTIPOS: Record<string, string> = {
  TREASURY: "Tesouro Direto",
  LCI: "LCI",
  LCA: "LCA",
  CDB: "CDB",
  CRI: "CRI",
  CRA: "CRA",
  CORPORATE_DEBT: "Crédito privado",
  LC: "LC",
  DEBENTURES: "Debêntures",
  STOCK: "Ações",
  ETF: "ETF",
  REAL_ESTATE_FUND: "Fundo imobiliário",
  BDR: "BDR",
  DERIVATIVES: "Derivativos",
  OPTION: "Opções",
  INVESTMENT_FUND: "Fundo de investimento",
  MULTIMARKET_FUND: "Fundo multimercado",
  FIXED_INCOME_FUND: "Fundo de renda fixa",
  STOCK_FUND: "Fundo de ações",
  ETF_FUND: "Fundo de ETF",
  OFFSHORE_FUND: "Fundo no exterior",
  FIP_FUND: "FIP",
  EXCHANGE_FUND: "Fundo cambial",
  FI_INFRA: "Fundo de infraestrutura",
  FI_AGRO: "Fiagro",
  RETIREMENT: "Previdência",
  STRUCTURED_NOTE: "COE",
};

const TIPOS: Record<string, string> = {
  FIXED_INCOME: "Renda fixa",
  EQUITY: "Renda variável",
  MUTUAL_FUND: "Fundo",
  SECURITY: "Previdência",
  ETF: "ETF",
  COE: "COE",
  OTHER: "Outro",
};

export function nomeTipo(i: Investimento): string {
  return (i.subtipo && SUBTIPOS[i.subtipo]) || TIPOS[i.tipo] || i.tipo;
}

/** "110% do CDI", "IPCA + 6,00%", "12,50% a.a." */
export function textoTaxa(i: Investimento): string | null {
  const n = (v: number) => v.toLocaleString("pt-BR", { maximumFractionDigits: 2 });
  if (i.tipo_taxa && i.taxa != null) {
    if (["IPCA", "IGPM"].includes(i.tipo_taxa)) return `${i.tipo_taxa} + ${n(i.taxa_fixa_anual ?? i.taxa)}%`;
    return `${n(i.taxa)}% do ${i.tipo_taxa}`;
  }
  if (i.taxa_fixa_anual != null) return `${n(i.taxa_fixa_anual)}% a.a.`;
  if (i.taxa != null) return `${n(i.taxa)}%`;
  return null;
}

export function pct(v: number | null | undefined): string | null {
  if (v === null || v === undefined || Number.isNaN(Number(v))) return null;
  const n = Number(v);
  return `${n > 0 ? "+" : ""}${n.toLocaleString("pt-BR", { maximumFractionDigits: 2 })}%`;
}

const dois = (n: number) => String(n).padStart(2, "0");

/** "30/09/2026" a partir de uma data ISO (dia ou data e hora). */
export function dataBR(iso: string | null | undefined): string | null {
  if (!iso) return null;
  const d = new Date(iso.length === 10 ? iso + "T12:00:00" : iso);
  return `${dois(d.getDate())}/${dois(d.getMonth() + 1)}/${d.getFullYear()}`;
}

/** Etiqueta curta do item: código do ativo (ações), vencimento ou "Sem vencimento". */
export function etiqueta(i: Investimento): string | null {
  if (i.classe === "renda_variavel" && i.codigo && i.codigo.length <= 8) return i.codigo;
  if (i.vencimento) return `Vence ${dataBR(i.vencimento)}`;
  if (i.tipo === "FIXED_INCOME") return "Sem vencimento";
  return null;
}

/** Rendimento em R$: o informado pelo banco ou saldo menos o valor aplicado. */
export function rendimento(i: Investimento): number | null {
  if (i.lucro != null) return Number(i.lucro);
  if (i.valor_aplicado != null) return Number(i.saldo) - Number(i.valor_aplicado);
  return null;
}

/** Agrupa por tipo (CDB, LCI, Ações...), maior grupo primeiro. */
export function agruparPorTipo(itens: Investimento[]): { nome: string; total: number; itens: Investimento[] }[] {
  const grupos = new Map<string, Investimento[]>();
  for (const i of itens) grupos.set(nomeTipo(i), [...(grupos.get(nomeTipo(i)) ?? []), i]);
  return [...grupos.entries()]
    .map(([nome, lista]) => ({
      nome,
      total: lista.reduce((s, x) => s + Number(x.saldo), 0),
      itens: lista.sort((a, b) => Number(b.saldo) - Number(a.saldo)),
    }))
    .sort((a, b) => b.total - a.total);
}

export function porInstituicao(itens: Investimento[]): { nome: string; total: number; qtd: number }[] {
  const m = new Map<string, { total: number; qtd: number }>();
  for (const i of itens) {
    const nome = i.banco ?? i.instituicao ?? "Outros";
    const g = m.get(nome) ?? { total: 0, qtd: 0 };
    g.total += Number(i.saldo);
    g.qtd += 1;
    m.set(nome, g);
  }
  return [...m.entries()].map(([nome, g]) => ({ nome, ...g })).sort((a, b) => b.total - a.total);
}
