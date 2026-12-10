// Cálculos feitos no aparelho a partir das transações já carregadas.
// Tudo ignora movimentos internos (transferências entre suas contas e pagamento de fatura).
import { chaveGrupo, chaveSub, type Conta, corDoGrupo, type Fatura, grupoDaCategoria, nomeDaCategoria, type Orcamento, type Transacao } from "./consultas";
import { inicioDoMes } from "@/lib/formatar";

export interface ValorGrupo {
  chave: string;
  nome: string;
  valor: number;
  /** Cor da sua categoria (as da Pluggy não têm). */
  cor?: string | null;
}

export interface ResumoMes {
  entrou: number;
  saiu: number;
  sobrou: number;
  /** De onde veio o "Entrou" (salário, Pix recebidos, rendimentos...), maior primeiro. */
  entradasPorGrupo: ValorGrupo[];
  /** Investimentos no mês (fora de Entrou/Saiu): resgatado e aplicado. */
  resgatado: number;
  aplicado: number;
  /** As aplicações e os resgates do mês, mais recentes primeiro (detalhe em Análise). */
  investimentos: Transacao[];
  porGrupo: ValorGrupo[];
  /** Gasto categoria por categoria, sem juntar no grupo (ex.: Combustível, Estacionamento...). "Detalhar" em Análise. */
  porCategoria: ValorGrupo[];
  /** Gasto por categoria da Pluggy (inclusive subcategorias), só onde não há categoria sua. */
  porCategoriaPluggy: Map<string, number>;
  maioresGastos: Transacao[];
}

/** Crédito no cartão que não é pagamento da fatura nem ajuste: estorno de uma compra. */
export function ehEstorno(t: Pick<Transacao, "conta_tipo" | "sentido" | "interno" | "natureza" | "pluggy_categoria_id" | "descricao">): boolean {
  if (t.conta_tipo !== "CREDIT" || t.sentido !== "entrada" || t.interno) return false;
  if (t.natureza) return t.natureza === "estorno";
  return !ehPagamentoDaFatura(t); // servidor sem a natureza: a regra antiga
}

/** Aplicação ou resgate de investimento (a não ser que você tenha dito "Não é" na transação). */
export function ehInvestimento(t: Pick<Transacao, "natureza" | "movimento_interno_manual">): boolean {
  return t.natureza === "investimento" && t.movimento_interno_manual !== false;
}

function noMes(t: Transacao, mes: Date): boolean {
  const q = new Date(t.data).getTime();
  return q >= inicioDoMes(mes).getTime() && q < inicioDoMes(mes, 1).getTime();
}

export function resumoDoMes(transacoes: Transacao[], mes: Date): ResumoMes {
  let entrou = 0;
  let saiu = 0;
  const grupos = new Map<string, ValorGrupo>();
  const porCategoriaPluggy = new Map<string, number>();
  const gastos: Transacao[] = [];
  const categorias = new Map<string, ValorGrupo>();
  const somarCategoria = (t: Transacao, v: number) => {
    const chave = chaveSub(t);
    const g = categorias.get(chave) ?? { chave, nome: nomeDaCategoria(t), valor: 0, cor: t.categoria_propria_id ? t.categoria_cor : null };
    g.valor += v;
    categorias.set(chave, g);
  };
  const entradas = new Map<string, ValorGrupo>();
  let resgatado = 0;
  let aplicado = 0;
  const investimentos: Transacao[] = [];
  for (const t of transacoes) {
    if (!noMes(t, mes)) continue;
    const v = Number(t.valor);
    if (t.interno || ehTotalDaFatura(t)) {
      // Aplicar/resgatar fica fora das somas, mas aparece à parte ("Investimentos").
      if (ehInvestimento(t)) {
        investimentos.push(t);
        if (t.sentido === "entrada") resgatado += v;
        else aplicado += v;
      }
      continue;
    }
    if (ehEstorno(t)) {
      // Estorno no cartão diminui o gasto (e o da categoria), não é dinheiro que entrou.
      saiu -= v;
      const g = grupos.get(chaveGrupo(t));
      if (g) g.valor -= v;
      else grupos.set(chaveGrupo(t), { chave: chaveGrupo(t), nome: grupoDaCategoria(t), valor: -v, cor: corDoGrupo(t) });
      somarCategoria(t, -v);
      continue;
    }
    if (t.sentido === "entrada") {
      entrou += v;
      const nome = nomeDaCategoria(t); // categoria (ex.: Aposentadoria, Rendimentos), não o grupo
      const e = entradas.get(nome) ?? { chave: nome, nome, valor: 0 };
      e.valor += v;
      entradas.set(nome, e);
      continue;
    }
    saiu += v;
    gastos.push(t);
    const chave = chaveGrupo(t);
    const g = grupos.get(chave) ?? { chave, nome: grupoDaCategoria(t), valor: 0, cor: corDoGrupo(t) };
    g.valor += v;
    grupos.set(chave, g);
    somarCategoria(t, v);
    if (!t.categoria_propria_id && t.pluggy_categoria_id) {
      porCategoriaPluggy.set(t.pluggy_categoria_id, (porCategoriaPluggy.get(t.pluggy_categoria_id) ?? 0) + v);
    }
  }
  return {
    entrou,
    saiu,
    sobrou: entrou - saiu,
    entradasPorGrupo: [...entradas.values()].sort((a, b) => b.valor - a.valor),
    resgatado,
    aplicado,
    investimentos: investimentos.sort((a, b) => new Date(b.data).getTime() - new Date(a.data).getTime()),
    porGrupo: [...grupos.values()].filter((g) => g.valor > 0.005).sort((a, b) => b.valor - a.valor),
    porCategoria: [...categorias.values()].filter((g) => g.valor > 0.005).sort((a, b) => b.valor - a.valor),
    porCategoriaPluggy,
    maioresGastos: gastos.sort((a, b) => Number(b.valor) - Number(a.valor)).slice(0, 5),
  };
}

/** Fim do "mesmo dia" no mês passado. Em 31/03, é o último dia de fevereiro (não 03/03). */
export function limiteMesmoPeriodoAnterior(hoje = new Date()): number {
  const ultimoDiaAnterior = new Date(hoje.getFullYear(), hoje.getMonth(), 0).getDate();
  return new Date(hoje.getFullYear(), hoje.getMonth() - 1, Math.min(hoje.getDate(), ultimoDiaAnterior), 23, 59, 59).getTime();
}

/** Gasto do mês passado do dia 1 até o mesmo dia de hoje, para comparar de forma justa. */
export function gastoMesmoPeriodoAnterior(transacoes: Transacao[], hoje = new Date()): number {
  const inicio = inicioDoMes(hoje, -1).getTime();
  const limite = limiteMesmoPeriodoAnterior(hoje);
  let total = 0;
  for (const t of transacoes) {
    if (t.interno || ehTotalDaFatura(t)) continue;
    const estorno = ehEstorno(t);
    if (t.sentido !== "saida" && !estorno) continue;
    const q = new Date(t.data).getTime();
    if (q >= inicio && q <= limite) total += (estorno ? -1 : 1) * Number(t.valor);
  }
  return total;
}

export interface PontoMensal {
  mes: Date;
  entrou: number;
  saiu: number;
}

export function serieMensal(transacoes: Transacao[], meses = 6, referencia = new Date()): PontoMensal[] {
  const pontos: PontoMensal[] = [];
  for (let i = meses - 1; i >= 0; i--) {
    const mes = inicioDoMes(referencia, -i);
    const r = resumoDoMes(transacoes, mes);
    pontos.push({ mes, entrou: r.entrou, saiu: r.saiu });
  }
  return pontos;
}

/** Diferença por categoria entre dois meses, maiores aumentos primeiro. */
export function variacaoPorGrupo(atual: ValorGrupo[], anterior: ValorGrupo[]): (ValorGrupo & { antes: number })[] {
  const antes = new Map(anterior.map((g) => [g.chave, g.valor]));
  return atual
    .map((g) => ({ ...g, antes: antes.get(g.chave) ?? 0 }))
    .filter((g) => g.valor - g.antes > 1)
    .sort((a, b) => b.valor - b.antes - (a.valor - a.antes));
}

// ---------- Descrição limpa (gastos fixos, parcelas) ----------

const RUIDO = /\b(pix|enviado|enviada|recebido|compra|pagamento|pagto|pag|debito|débito|credito|crédito|cartao|cartão|transf|transferencia|transferência|ted|doc|boleto|online|on|line|bra|br|sao|são|paulo|ltda|sa|s\/a|me|eireli|com|www|no|na|do|da|de|dos|das|em)\b/g;

export function normalizarDescricao(texto: string | null): string {
  return (texto ?? "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[0-9]/g, " ")
    .replace(/[^a-z\s]/g, " ")
    .replace(RUIDO, " ")
    .replace(/\s+/g, " ")
    .trim()
    .split(" ")
    .slice(0, 3)
    .join(" ");
}

// ---------- Parcelas futuras do cartão ----------
//
// Cada compra parcelada é agrupada (cartão + descrição + nº de parcelas + valor total).
// O mês de cada parcela vem da fatura em que uma parcela de referência caiu:
// - a parcela mais recente que já está numa fatura fechada (vencimento informado pelo banco);
// - senão, a mais recente lançada até hoje, que está na fatura aberta (vence no mês seguinte à última fechada);
// - senão (só parcelas com data futura), a primeira delas, no mês seguinte ao da data.
// Parcela n vence no mês da referência + (n − parcela da referência).

export interface ParcelaPrevista {
  contaId: string;
  chave: string;
  descricao: string;
  numero: number;
  total: number;
  valor: number;
  vencimento: Date; // primeiro dia do mês de vencimento
}

export interface CompraParcelada {
  chave: string;
  descricao: string;
  parcelaAtual: number;
  total: number;
  valorParcela: number;
  restante: number;
}

export interface ProjecaoParcelas {
  porMes: { mes: Date; valor: number }[];
  compras: CompraParcelada[];
  total: number;
}

const mesDe = (iso: string) => {
  const [a, m] = iso.slice(0, 10).split("-").map(Number);
  return new Date(a, m - 1, 1);
};

/** Base da compra parcelada: cartão + descrição + nº de parcelas + valor total (quando o banco informa). */
function baseParcelada(t: Transacao): string | null {
  if (!t.total_parcelas || !t.parcela_atual || t.sentido !== "saida" || t.total_parcelas < 2) return null;
  const total = t.valor_total_compra ? String(Math.round(Number(t.valor_total_compra))) : "p";
  return `${t.account_id}|${normalizarDescricao(t.descricao)}|${t.total_parcelas}|${total}`;
}

/**
 * Chave da compra de cada parcela (id da transação → chave). Sem o total do banco, compras
 * diferentes na mesma loja são separadas pelo valor da parcela, com tolerância de 1 centavo por
 * parcela: a 1ª parcela absorve o resto da divisão (89,99 em 10x = 9,08 + 9 × 8,99).
 * Mesma regra de chave_compra/mesma_compra no servidor.
 */
export function chavesParceladas(transacoes: Transacao[], vencimentos: Map<string, string> = new Map()): Map<string, string> {
  const porBase = new Map<string, Transacao[]>();
  for (const t of transacoes) {
    const b = baseParcelada(t);
    if (b) porBase.set(b, [...(porBase.get(b) ?? []), t]);
  }
  const porValor = new Map<string, Transacao[]>();
  for (const [b, linhas] of porBase) {
    if (!b.endsWith("|p")) {
      porValor.set(b, linhas);
      continue;
    }
    const tolerancia = 0.01 * (linhas[0].total_parcelas ?? 1) + 0.001;
    let inicio = -Infinity;
    for (const t of [...linhas].sort((x, y) => Number(x.valor) - Number(y.valor))) {
      const v = Number(t.valor);
      if (v - inicio > tolerancia) inicio = v;
      const k = `${b}|${inicio.toFixed(2)}`;
      porValor.set(k, [...(porValor.get(k) ?? []), t]);
    }
  }
  const chaves = new Map<string, string>();
  for (const [k, linhas] of porValor) {
    const grupos = separarPorOrigem(linhas, vencimentos);
    grupos.forEach((g, i) => {
      for (const t of g) chaves.set(t.id, grupos.length > 1 ? `${k}|c${i}` : k);
    });
  }
  return chaves;
}

/**
 * Duas compras iguais (mesma loja, mesmas parcelas, mesmo total) em meses diferentes: o mesmo número
 * de parcela aparece duas vezes. Nesse caso separa pelo mês em que cada compra começou
 * (fatura da parcela − número da parcela; sem fatura, pela data). Sem repetição, fica tudo junto.
 */
function separarPorOrigem(linhas: Transacao[], vencimentos: Map<string, string>): Transacao[][] {
  const numeros = linhas.map((t) => t.parcela_atual);
  if (new Set(numeros).size === numeros.length) return [linhas];
  const indice = (a: number, m: number) => a * 12 + m;
  // Banco que lança toda parcela com a data da compra original: muitas parcelas com a mesma data.
  const datas = new Set(linhas.map((t) => diaDe(t.data)));
  const dataOriginal = datas.size < linhas.length / 1.5;
  const origem = (t: Transacao) => {
    const n = t.parcela_atual ?? 1;
    const venc = t.fatura_id ? vencimentos.get(t.fatura_id) : undefined;
    if (venc) {
      const [a, m] = venc.split("-").map(Number);
      return indice(a, m - 1) - n; // fatura da parcela 1 ≈ mês seguinte ao da compra
    }
    const d = new Date(t.data);
    return dataOriginal ? indice(d.getFullYear(), d.getMonth()) : indice(d.getFullYear(), d.getMonth()) - (n - 1);
  };
  // Pela fatura o mês de origem é exato; pela data pode errar 1 mês para mais ou para menos.
  const tolerancia = linhas.every((t) => t.fatura_id && vencimentos.has(t.fatura_id)) ? 0 : 1;
  const ordenadas = linhas.map((t) => ({ t, o: origem(t) })).sort((x, y) => x.o - y.o);
  const grupos: Transacao[][] = [];
  let inicio = -Infinity;
  for (const { t, o } of ordenadas) {
    if (o - inicio > tolerancia) {
      grupos.push([]);
      inicio = o;
    }
    grupos[grupos.length - 1].push(t);
  }
  return grupos;
}

/** "LOJA X PARC 02/10" -> "LOJA X" (o número certo da parcela é mostrado à parte). */
export function semNumeroDaParcela(descricao: string | null): string {
  const limpo = (descricao ?? "").replace(/\s*-?\s*(parc(ela)?\.?\s*)?\d{1,2}\s*(\/|de)\s*\d{1,2}\b/gi, "").trim();
  return limpo || descricao || "Compra parcelada";
}

/**
 * Parcelas que ainda vão vencer a partir de `aPartirDe` (padrão: o mês seguinte ao atual).
 * A fatura aberta deste mês pede a partir do mês atual.
 */
export function parcelasPrevistas(
  transacoesCartao: Transacao[],
  faturas: Fatura[],
  hoje = new Date(),
  aPartirDe: Date = inicioDoMes(hoje, 1),
  contas: Pick<Conta, "id" | "fechamento_fatura" | "vencimento_fatura">[] = [],
): ParcelaPrevista[] {
  const contaPorId = new Map(contas.map((c) => [c.id, c]));
  const minimo = inicioDoMes(aPartirDe).getTime();
  const vencimentoDaFatura = new Map(faturas.filter((f) => f.vencimento).map((f) => [f.id, f.vencimento!]));
  const ultimaFechada = new Map<string, Fatura>();
  for (const f of faturas) {
    const atual = ultimaFechada.get(f.account_id);
    if (f.vencimento && (!atual || f.vencimento > atual.vencimento!)) ultimaFechada.set(f.account_id, f);
  }

  const grupos = new Map<string, Transacao[]>();
  const chaves = chavesParceladas(transacoesCartao, vencimentoDaFatura);
  for (const t of transacoesCartao) {
    const chave = chaves.get(t.id);
    if (chave) grupos.set(chave, [...(grupos.get(chave) ?? []), t]);
  }

  const lista: ParcelaPrevista[] = [];
  const agora = hoje.getTime();
  for (const [chave, linhas] of grupos) {
    const maior = (xs: Transacao[]) => xs.reduce((a, b) => ((b.parcela_atual ?? 0) > (a.parcela_atual ?? 0) ? b : a));
    const faturadas = linhas.filter((t) => t.fatura_id && vencimentoDaFatura.has(t.fatura_id));
    const lancadas = linhas.filter((t) => new Date(t.data).getTime() <= agora);
    let ref: Transacao;
    let mesRef: Date;
    // Referência: a parcela de número mais alto já lançada. Se ela está numa fatura do banco, vale o
    // vencimento dessa fatura; se ainda não (fatura aberta), conta pelos fechamentos.
    const maisNova = lancadas.length ? maior(lancadas) : null;
    const maiorFaturada = faturadas.length ? maior(faturadas) : null;
    if (maiorFaturada && (!maisNova || (maisNova.parcela_atual ?? 0) <= (maiorFaturada.parcela_atual ?? 0))) {
      ref = maiorFaturada;
      mesRef = mesDe(vencimentoDaFatura.get(ref.fatura_id!)!);
    } else if (maisNova) {
      ref = maisNova;
      const ultima = ultimaFechada.get(ref.account_id);
      if (ultima?.fechamento) {
        // Conta quantos fechamentos passaram desde o último que o banco mandou até a data da parcela,
        // com as mesmas datas de faturaDoMes (a próxima pode ter fechamento informado na conta, ex.:
        // adiantado por causa de fim de semana). Parcela com data antiga (o banco lança com a data da
        // compra original) cai na fatura aberta.
        const conta = contaPorId.get(ref.account_id);
        const fimBase = conta?.fechamento_fatura && conta.fechamento_fatura > ultima.fechamento ? conta.fechamento_fatura : somarMeses(ultima.fechamento, 1);
        const vencBase = conta?.vencimento_fatura && conta.vencimento_fatura > ultima.vencimento! ? conta.vencimento_fatura : somarMeses(ultima.vencimento!, 1);
        const dia = diaDe(ref.data);
        let k = 0;
        // Compra no próprio dia do fechamento já vai para a fatura seguinte (R034).
        while (k < 24 && dia >= somarMeses(fimBase, k)) k++;
        mesRef = inicioDoMes(mesDe(vencBase), k);
      } else {
        const seguinteAoLancamento = inicioDoMes(new Date(ref.data), 1);
        mesRef = ultima && inicioDoMes(mesDe(ultima.vencimento!), 1) > seguinteAoLancamento ? inicioDoMes(mesDe(ultima.vencimento!), 1) : seguinteAoLancamento;
      }
    } else {
      ref = linhas.reduce((a, b) => ((b.parcela_atual ?? 0) < (a.parcela_atual ?? 0) ? b : a));
      mesRef = inicioDoMes(new Date(ref.data), 1);
    }
    const total = ref.total_parcelas ?? 0;
    const valor = Number(maior(linhas).valor);
    for (let n = ref.parcela_atual ?? 1; n <= total; n++) {
      const vencimento = inicioDoMes(mesRef, n - (ref.parcela_atual ?? 1));
      if (vencimento.getTime() < minimo) continue; // já venceu (ou vence antes do mês pedido)
      lista.push({ contaId: ref.account_id, chave, descricao: semNumeroDaParcela(ref.descricao), numero: n, total, valor, vencimento });
    }
  }
  return lista.sort((a, b) => a.vencimento.getTime() - b.vencimento.getTime());
}

export function projetarParcelas(
  transacoesCartao: Transacao[],
  faturas: Fatura[],
  hoje = new Date(),
  meses = 12,
  contas: Pick<Conta, "id" | "fechamento_fatura" | "vencimento_fatura">[] = [],
): ProjecaoParcelas {
  const previstas = parcelasPrevistas(transacoesCartao, faturas, hoje, inicioDoMes(hoje, 1), contas);
  const mesAtual = inicioDoMes(hoje);
  const indice = (d: Date) => (d.getFullYear() - mesAtual.getFullYear()) * 12 + (d.getMonth() - mesAtual.getMonth());
  const valores = new Array<number>(meses).fill(0);
  const porCompra = new Map<string, CompraParcelada>();
  for (const p of previstas) {
    const i = indice(p.vencimento);
    if (i > 0 && i < meses) valores[i] += p.valor;
    const c = porCompra.get(p.chave) ?? { chave: p.chave, descricao: p.descricao, parcelaAtual: p.numero, total: p.total, valorParcela: p.valor, restante: 0 };
    c.restante += p.valor;
    c.parcelaAtual = Math.min(c.parcelaAtual, p.numero);
    porCompra.set(p.chave, c);
  }
  const porMes = valores.map((valor, i) => ({ mes: inicioDoMes(hoje, i), valor })).slice(1);
  return {
    porMes: porMes.filter((p, i) => p.valor > 0 || i < 3),
    compras: [...porCompra.values()].sort((a, b) => b.restante - a.restante),
    total: previstas.reduce((s, p) => s + p.valor, 0),
  };
}

// ---------- Orçamentos ----------

export interface ProgressoOrcamento {
  id: string;
  nome: string;
  limite: number;
  gasto: number;
  proporcao: number;
}

export function progressoOrcamentos(
  orcamentos: Orcamento[],
  resumo: ResumoMes,
  nomeDe: (o: Orcamento) => string,
): ProgressoOrcamento[] {
  const porChave = new Map(resumo.porGrupo.map((g) => [g.chave, g.valor]));
  // Categoria que você colocou dentro de outra: o orçamento dela soma só ela (subcategoria).
  const porSub = new Map(resumo.porCategoria.map((g) => [g.chave, g.valor]));
  return orcamentos
    .map((o) => {
      const chave = o.categoria_propria_id ? `p:${o.categoria_propria_id}` : `g:${o.pluggy_categoria_id}`;
      // Grupo da Pluggy (ex.: Compras) soma tudo dentro dele; subcategoria (ex.: Compras online) só ela.
      const sub = o.categoria_propria_id ? chave : `c:${o.pluggy_categoria_id}`;
      const gasto =
        porChave.get(chave) ?? porSub.get(sub) ?? (o.pluggy_categoria_id ? resumo.porCategoriaPluggy.get(o.pluggy_categoria_id) : 0) ?? 0;
      const limite = Number(o.valor_limite);
      return { id: o.id, nome: nomeDe(o), limite, gasto, proporcao: limite > 0 ? gasto / limite : 0 };
    })
    .sort((a, b) => b.proporcao - a.proporcao);
}

// ---------- Faturas do cartão ----------

const DIA = 86_400_000;

export type SituacaoFatura = "paga" | "parcial" | "a_pagar" | "vencida" | "aberta" | "prevista" | "compras" | "nenhuma";

export interface FaturaDoMes {
  situacao: SituacaoFatura;
  total: number;
  vencimento: string | null; // AAAA-MM-DD
  fechamento: string | null;
  datasEstimadas: boolean;
  minimo: number | null;
  pago: number;
  pagoEm: string | null;
  transacoes: Transacao[];
  /** Fechada, mas o banco ainda não mandou os dados dela: "total" = linha TOTAL DA FATURA; "estimada" = soma das compras. */
  semDadosDoBanco?: "total" | "estimada";
  /** Parcelas que vão cair na fatura e o banco ainda não lançou (fatura aberta ou prevista). */
  parcelas?: ParcelaPrevista[];
}

const diaIso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const diaDe = (iso: string) => diaIso(new Date(iso));
/** Soma meses mantendo o dia, mas sem passar do último dia do mês (31/01 + 1 = 28/02, não 03/03). */
function somarMeses(dia: string, n: number): string {
  const [a, m, d] = dia.split("-").map(Number);
  const ultimo = new Date(a, m - 1 + n + 1, 0).getDate();
  return diaIso(new Date(a, m - 1 + n, Math.min(d, ultimo)));
}
const noMesDe = (dia: string, mes: Date) => {
  const [a, m] = dia.split("-").map(Number);
  return a === mes.getFullYear() && m - 1 === mes.getMonth();
};

/**
 * Linha que alguns bancos (ex.: Caixa) mandam no fechamento com o total da fatura, como se fosse
 * uma compra. Não é gasto: serve só para saber o valor e o dia em que a fatura fechou.
 */
export function ehTotalDaFatura(t: Pick<Transacao, "descricao" | "sentido" | "conta_tipo">): boolean {
  return t.conta_tipo === "CREDIT" && t.sentido === "saida" && /^\s*total\s+(da\s+)?fatura\b/i.test(t.descricao ?? "");
}

/** Compras menos estornos; o pagamento da fatura (movimento interno) e a linha "TOTAL DA FATURA" não entram. */
function somaFatura(lista: Transacao[]): number {
  return lista
    .filter((t) => !t.interno && !ehTotalDaFatura(t) && !ehPagamentoDaFatura(t))
    .reduce((s, t) => s + (t.sentido === "saida" ? 1 : -1) * Number(t.valor), 0);
}

/** Pagamento recebido no cartão entre o fechamento e o vencimento (+10 dias), até hoje. */
/**
 * Pagamento da fatura recebido no cartão. Além da marca de transferência (interno), vale a categoria
 * "pagamento de cartão" da Pluggy (05100000) ou a descrição (PGTO/PAGAMENTO): se a marca for tirada
 * à mão (ex.: tocando em "não é transferência"), o pagamento continua contando como pagamento da
 * fatura, e não como estorno.
 */
export function ehPagamentoDaFatura(t: Pick<Transacao, "sentido" | "interno" | "pluggy_categoria_id" | "descricao" | "natureza">): boolean {
  return t.sentido === "entrada" && (t.natureza === "pagamento_fatura" || t.interno || t.pluggy_categoria_id === "05100000" || /(pgto|pagto|pagamento)/i.test(t.descricao ?? ""));
}

function pagamentosDaFatura(doCartao: Transacao[], fechamento: string, vencimento: string, hoje: Date) {
  const limite = diaIso(new Date(new Date(`${vencimento}T12:00:00`).getTime() + 10 * DIA));
  const ate = limite < diaIso(hoje) ? limite : diaIso(hoje);
  const pagamentos = doCartao.filter((t) => ehPagamentoDaFatura(t) && diaDe(t.data) > fechamento && diaDe(t.data) <= ate);
  return {
    pago: pagamentos.reduce((s, t) => s + Number(t.valor), 0),
    pagoEm: pagamentos.length ? diaDe(pagamentos.map((t) => t.data).sort().pop()!) : null,
  };
}

function situacaoFechada(total: number, pago: number, vencimento: string, hoje: Date): SituacaoFatura {
  return total <= 0.009 || pago >= total - 0.01 ? "paga" : pago > 0 ? "parcial" : diaIso(hoje) > vencimento ? "vencida" : "a_pagar";
}

/** Cartão manual com fatura (M7): tem dia de fechamento e de vencimento. */
export function temFaturaManual(conta: Pick<Conta, "manual" | "tipo"> & { dia_fechamento?: number | null; dia_vencimento?: number | null }): boolean {
  return conta.manual && conta.tipo === "CREDIT" && !!conta.dia_fechamento && !!conta.dia_vencimento;
}

/**
 * Datas de base para o cartão manual em faturaDoMes: a fatura que vence no mês anterior ao pedido
 * (ou antes, num mês em que os dias cabem, para o dia 31 não virar 28 depois de fevereiro).
 * Fechamento no mesmo mês do vencimento se o dia vier antes; senão, no mês anterior.
 */
export function contaManualParaFatura(
  conta: Pick<Conta, "id"> & { dia_fechamento?: number | null; dia_vencimento?: number | null },
  mes: Date,
): Pick<Conta, "id" | "fechamento_fatura" | "vencimento_fatura"> {
  const dv = conta.dia_vencimento ?? 1;
  const df = conta.dia_fechamento ?? 1;
  const diasNoMes = (d: Date) => new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
  const noMes = (d: Date, dia: number) => diaIso(new Date(d.getFullYear(), d.getMonth(), Math.min(dia, diasNoMes(d))));
  for (let k = 1; k <= 12; k++) {
    const mesVenc = inicioDoMes(mes, -k);
    const mesFech = df < dv ? mesVenc : inicioDoMes(mesVenc, -1);
    if (diasNoMes(mesVenc) >= dv && diasNoMes(mesFech) >= df) {
      return { id: conta.id, vencimento_fatura: noMes(mesVenc, dv), fechamento_fatura: noMes(mesFech, df) };
    }
  }
  const mesVenc = inicioDoMes(mes, -1);
  return { id: conta.id, vencimento_fatura: noMes(mesVenc, dv), fechamento_fatura: noMes(df < dv ? mesVenc : inicioDoMes(mesVenc, -1), df) };
}

/**
 * Fatura de um cartão que vence no mês escolhido.
 * - Fechada: dados do banco (fechamento, vencimento, total, mínimo, pagamentos) e as compras com o id dela.
 * - Aberta: a próxima depois da última fechada; soma as compras desde o último fechamento.
 * - Prevista (meses à frente): só as parcelas já conhecidas.
 * - Sem faturas do banco: mostra as compras feitas no mês.
 */
export function faturaDoMes(
  conta: Pick<Conta, "id" | "fechamento_fatura" | "vencimento_fatura">,
  faturas: Fatura[],
  transacoes: Transacao[],
  mes: Date,
  hoje = new Date(),
): FaturaDoMes {
  const doCartao = transacoes.filter((t) => t.account_id === conta.id);
  const fechadas = faturas
    .filter((f) => f.account_id === conta.id && f.vencimento)
    .sort((a, b) => (a.vencimento! < b.vencimento! ? 1 : -1));
  const vazia = { minimo: null, pago: 0, pagoEm: null, datasEstimadas: false };

  const fechada = fechadas.find((f) => noMesDe(f.vencimento!, mes));
  if (fechada) {
    const lista = doCartao.filter((t) => t.fatura_id === fechada.id && !ehTotalDaFatura(t));
    const total = fechada.total != null ? Number(fechada.total) : somaFatura(lista);
    let pago = fechada.valor_pago != null ? Number(fechada.valor_pago) : 0;
    let pagoEm = fechada.pago_em;
    if (pago < total - 0.01 && fechada.fechamento) {
      // Banco não informou o pagamento, ou informou menos que o total (a Caixa manda só centavos de
      // acerto, ex.: R$ 0,12, e não o pagamento de verdade): vale o maior entre isso e o pagamento
      // recebido no cartão entre o fechamento e o vencimento (+10 dias).
      const doCartaoPago = pagamentosDaFatura(doCartao, fechada.fechamento, fechada.vencimento!, hoje);
      if (doCartaoPago.pago > pago) ({ pago, pagoEm } = doCartaoPago);
    }
    // Banco informou o pagamento mas não a data (Mercado Pago, às vezes a Caixa): usa o dia em que o
    // pagamento entrou no cartão, para todas as faturas pagas mostrarem "Paga em dd/mm".
    if (!pagoEm && pago > 0 && fechada.fechamento) pagoEm = pagamentosDaFatura(doCartao, fechada.fechamento, fechada.vencimento!, hoje).pagoEm;
    const situacao = situacaoFechada(total, pago, fechada.vencimento!, hoje);
    return {
      situacao,
      total,
      vencimento: fechada.vencimento,
      fechamento: fechada.fechamento,
      datasEstimadas: false,
      minimo: fechada.minimo != null ? Number(fechada.minimo) : null,
      pago,
      pagoEm,
      transacoes: lista.sort((a, b) => (a.data < b.data ? 1 : -1)),
    };
  }

  // Faturas depois da última que o banco mandou: a primeira vence no mês seguinte ao da última
  // fechada (ou na data que o banco informa na conta). As que já passaram do fechamento ficam
  // "fechadas" (o banco ainda não mandou os dados); a seguinte é a aberta; depois, previstas.
  const ultima = fechadas[0];
  let venc: string | null = null;
  let inicio: string | null = null;
  let fim: string | null = null;
  let estimadas = false;
  let ancora: { fim: string; venc: string; k: number } | null = null;
  if (ultima) {
    venc = conta.vencimento_fatura && conta.vencimento_fatura > ultima.vencimento! ? conta.vencimento_fatura : somarMeses(ultima.vencimento!, 1);
    inicio = ultima.fechamento ?? somarMeses(ultima.vencimento!, 0);
    fim = conta.fechamento_fatura && conta.fechamento_fatura > inicio ? conta.fechamento_fatura : somarMeses(inicio, 1);
    estimadas = !(conta.fechamento_fatura && conta.fechamento_fatura > inicio);
  } else if (conta.fechamento_fatura && conta.vencimento_fatura) {
    venc = conta.vencimento_fatura;
    fim = conta.fechamento_fatura;
    inicio = somarMeses(fim, -1);
  }

  if (venc && inicio && fim) {
    const conhecidas = new Set(fechadas.map((f) => f.id));
    const semFaturaDoBanco = doCartao.filter((t) => !ehPagamentoDaFatura(t) && (!t.fatura_id || !conhecidas.has(t.fatura_id)));
    // As datas de cada fatura seguinte saem sempre da primeira (âncora + k meses), para o dia 31
    // não virar 28 e ficar 28 para sempre depois de fevereiro.
    const fimBase: string = fim;
    const vencBase: string = venc;
    let pIni: string = inicio;
    let marcadorAnterior: Transacao | null = null;
    let pFim: string = fim;
    let pVenc: string = venc;
    let k = 0;
    for (; k < 24; k++) {
      pFim = somarMeses(fimBase, k);
      pVenc = somarMeses(vencBase, k);
      // "TOTAL DA FATURA" mandado pelo banco no fechamento (pode vir 1–3 dias depois do previsto).
      const ini = pIni;
      const limiteMarcador = diaIso(new Date(new Date(`${pFim}T12:00:00`).getTime() + 3 * DIA));
      const marcador = semFaturaDoBanco.find((t) => ehTotalDaFatura(t) && diaDe(t.data) > ini && diaDe(t.data) <= limiteMarcador);
      const fechou = marcador ? diaDe(marcador.data) : pFim;
      const fechada = !!marcador || diaIso(hoje) >= pFim;

      if (noMesDe(pVenc, mes)) {
        // Período da fatura. Com a linha "TOTAL DA FATURA" do banco vale a hora dela: o que foi comprado
        // antes entrou nesta fatura, o que veio depois vai para a seguinte. Sem ela, a compra no próprio
        // dia do fechamento vai para a fatura seguinte (R034).
        const ms = (t: Transacao) => Date.parse(t.data);
        const anterior = marcadorAnterior;
        const depoisDoInicio = (t: Transacao) => (anterior ? ms(t) > ms(anterior) : diaDe(t.data) >= ini);
        const antesDoFim = (t: Transacao) => (marcador ? ms(t) <= ms(marcador) : diaDe(t.data) < fechou);
        // Mês em que vence cada parcela ainda sem fatura do banco (com as mesmas datas desta conta).
        const chaves = chavesParceladas(doCartao, new Map(fechadas.map((f) => [f.id, f.vencimento!])));
        const todasPrevistas = parcelasPrevistas(doCartao, fechadas, hoje, new Date(2000, 0, 1), [conta]);
        const mesDaParcela = new Map(todasPrevistas.map((p) => [`${p.chave}|${p.numero}`, p.vencimento.getTime()]));
        const previstas = todasPrevistas.filter((p) => noMesDe(diaIso(p.vencimento), mes));
        // Parcela vai para a fatura em que vence (o banco pode lançá-la com a data da compra original
        // ou com data futura); o resto, pelo período.
        const lista = semFaturaDoBanco
          .filter((t) => {
            if (ehTotalDaFatura(t)) return false;
            const previsto = t.parcela_atual ? mesDaParcela.get(`${chaves.get(t.id)}|${t.parcela_atual}`) : undefined;
            return previsto !== undefined ? previsto === mes.getTime() : depoisDoInicio(t) && antesDoFim(t);
          })
          .sort((a, b) => (a.data < b.data ? 1 : -1));
        // Parcelas previstas que o banco ainda não lançou (lançadas em qualquer fatura já contam lá).
        const lancadas = new Set(doCartao.map((t) => `${chaves.get(t.id)}|${t.parcela_atual}`));
        const faltam = marcador ? [] : previstas.filter((p) => !lancadas.has(`${p.chave}|${p.numero}`));
        const total = marcador ? Number(marcador.valor) : somaFatura(lista) + faltam.reduce((s, p) => s + p.valor, 0);
        if (fechada) {
          const { pago, pagoEm } = pagamentosDaFatura(doCartao, fechou, pVenc, hoje);
          return {
            ...vazia,
            situacao: situacaoFechada(total, pago, pVenc, hoje),
            total,
            vencimento: pVenc,
            fechamento: fechou,
            datasEstimadas: estimadas && !marcador,
            semDadosDoBanco: marcador ? "total" : "estimada",
            pago,
            pagoEm,
            transacoes: lista,
            parcelas: faltam.length ? faltam : undefined,
          };
        }
        return { ...vazia, situacao: "aberta", total, vencimento: pVenc, fechamento: pFim, datasEstimadas: estimadas, transacoes: lista, parcelas: faltam };
      }
      if (!fechada || mes.getTime() < new Date(`${pVenc}T12:00:00`).getTime()) break;
      // Próxima fatura (datas estimadas a partir da âncora).
      pIni = fechou;
      marcadorAnterior = marcador ?? null;
      estimadas = true;
    }
    venc = pVenc;
    fim = pFim;
    ancora = { fim: fimBase, venc: vencBase, k: Math.min(k, 23) };
  }

  if (venc && fim && mes.getTime() > new Date(`${venc}T12:00:00`).getTime()) {
    // Meses à frente: só as parcelas de compras já feitas que vencem nesse mês.
    const meses = (mes.getFullYear() - Number(venc.slice(0, 4))) * 12 + mes.getMonth() - (Number(venc.slice(5, 7)) - 1);
    const parcelas = parcelasPrevistas(doCartao, fechadas, hoje, mes, [conta]).filter((p) => p.vencimento.getTime() === mes.getTime());
    return {
      ...vazia,
      situacao: "prevista",
      total: parcelas.reduce((s, p) => s + p.valor, 0),
      vencimento: ancora ? somarMeses(ancora.venc, ancora.k + meses) : somarMeses(venc, meses),
      fechamento: ancora ? somarMeses(ancora.fim, ancora.k + meses) : somarMeses(fim, meses),
      datasEstimadas: true,
      transacoes: [],
      parcelas,
    };
  }

  if (!fechadas.length) {
    // Banco não informa faturas: compras feitas no mês.
    const lista = doCartao
      .filter((t) => {
        const d = new Date(t.data);
        return d.getFullYear() === mes.getFullYear() && d.getMonth() === mes.getMonth();
      })
      .sort((a, b) => (a.data < b.data ? 1 : -1));
    return { ...vazia, situacao: "compras", total: somaFatura(lista), vencimento: null, fechamento: null, transacoes: lista };
  }

  return { ...vazia, situacao: "nenhuma", total: 0, vencimento: null, fechamento: null, transacoes: [] };
}
