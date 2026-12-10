// Gastos fixos: o que se repete todo mês (aluguel, assinaturas, contas da casa).
//
// Um gasto fixo guarda "chaves": a descrição limpa das transações (sem "Pix enviado",
// números, cidade...). Toda saída com a mesma chave entra nele, inclusive as dos
// próximos meses. Os lançamentos recorrentes manuais entram à parte, pela regra deles.
import { MESES_GUARDADOS } from "@/lib/janela";
import { useCallback, useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/lib/supabase";
import { traduzirCategoria } from "@/lib/categorias";
import { inicioDoMes } from "@/lib/formatar";
import { formatarDocumento } from "@/lib/documentos";
import { estabelecimentoReal } from "@/lib/estabelecimento";
import { normalizarDescricao, ehEstorno } from "./analises";
import {
  nomeDaCategoria,
  type Ocorrencia,
  type RecorrenciaLinha,
  type Transacao,
  useProximasRecorrencias,
  useRecorrencias,
  useTransacoesRecentes,
} from "./consultas";

export interface GastoFixo {
  id: string;
  nome: string;
  chaves: string[];
  status: "fixo" | "ignorado";
  valor_previsto: number | null;
  dia_previsto: number | null;
  criado_em: string;
}

export function useGastosFixos() {
  return useQuery({
    queryKey: ["gastos-fixos"],
    queryFn: async () => {
      const { data, error } = await supabase()
        .from("gastos_fixos")
        .select("id, nome, chaves, status, valor_previsto, dia_previsto, criado_em")
        .order("criado_em");
      if (error) throw new Error(error.message);
      return (data ?? []) as GastoFixo[];
    },
  });
}

/** Descrição limpa usada para reconhecer o mesmo gasto em meses diferentes. */
export function chaveFixo(t: Pick<Transacao, "estabelecimento" | "descricao">): string {
  return normalizarDescricao(estabelecimentoReal(t.descricao, t.estabelecimento) ?? t.descricao);
}

// ---------- Reconhecer pelo CPF/CNPJ do outro lado ----------
// Além da descrição, um gasto fixo pode ser reconhecido pelo CPF/CNPJ de quem recebe (ex.: aluguel
// pago por Pix ao proprietário, com descrições que mudam). Essas chaves ficam como "doc:<números>".

export const PREFIXO_DOC = "doc:";

/** CPF/CNPJ de quem recebeu (saída) ou de quem pagou (entrada), só números. */
export function documentoOutroLado(t: Pick<Transacao, "sentido" | "recebedor_documento" | "pagador_documento">): string | null {
  const d = ((t.sentido === "saida" ? t.recebedor_documento : t.pagador_documento) ?? "").replace(/\D/g, "");
  return d.length === 11 || d.length === 14 ? d : null;
}

export function chaveDocumento(t: Pick<Transacao, "sentido" | "recebedor_documento" | "pagador_documento">): string | null {
  const d = documentoOutroLado(t);
  return d ? PREFIXO_DOC + d : null;
}

/** Texto para mostrar uma chave: "CPF/CNPJ 12.345.678/0001-90" ou a descrição entre aspas. */
export function descreverChave(chave: string): string {
  return chave.startsWith(PREFIXO_DOC) ? `CPF/CNPJ ${formatarDocumento(chave.slice(PREFIXO_DOC.length)) ?? chave.slice(PREFIXO_DOC.length)}` : `“${chave}”`;
}

/** Pode fazer parte de um gasto fixo: saída de verdade, sem parcela, não criada por recorrência manual. */
export function elegivelFixo(t: Transacao): boolean {
  return t.sentido === "saida" && !t.interno && !t.total_parcelas && !t.recorrencia_id;
}

const PREFIXOS =
  /^(pix (enviado|recebido|agendado)|pix|transfer[eê]ncia (enviada|recebida)|compra( no)? (d[eé]bito|cr[eé]dito)|pagamento( de)?( boleto)?( efetuado)?|pagto|pag\*|d[eé]bito autom[aá]tico|deb\.? autom\.?)\s*[-:*]?\s*/i;

/** Nome curto e legível para um gasto novo ("PIX ENVIADO - MARIA SILVA  123" -> "Maria Silva"). */
export function nomeBonito(t: Pick<Transacao, "estabelecimento" | "descricao">): string {
  const base = (estabelecimentoReal(t.descricao, t.estabelecimento) || t.descricao || "")
    .replace(PREFIXOS, "")
    .replace(/\.(com|net)(\.br)?\b/gi, "")
    .split(/\s{2,}| - /)[0]
    .replace(/[*_]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!base) return "Gasto fixo";
  return base
    .toLowerCase()
    .replace(/(^|\s)(\p{L})/gu, (_m, espaco: string, letra: string) => espaco + letra.toUpperCase())
    .slice(0, 40);
}

/** Índice chave -> gasto fixo confirmado. */
export function indiceFixos(fixos: GastoFixo[] | undefined): Map<string, GastoFixo> {
  const m = new Map<string, GastoFixo>();
  for (const f of fixos ?? []) if (f.status === "fixo") for (const k of f.chaves) m.set(k, f);
  return m;
}

/** A chave pela qual a transação entra num gasto fixo: o CPF/CNPJ tem preferência sobre a descrição. */
export function chaveQueCasa(indice: Map<string, GastoFixo>, t: Transacao): string | null {
  if (!indice.size || !elegivelFixo(t)) return null;
  const doc = chaveDocumento(t);
  if (doc && indice.has(doc)) return doc;
  const desc = chaveFixo(t);
  return indice.has(desc) ? desc : null;
}

export function fixoDe(indice: Map<string, GastoFixo>, t: Transacao): GastoFixo | null {
  const k = chaveQueCasa(indice, t);
  return k ? indice.get(k) ?? null : null;
}

/** Função que diz a qual gasto fixo uma transação pertence (ou null). */
export function useFixoDaTransacao(): (t: Transacao) => GastoFixo | null {
  const fixos = useGastosFixos();
  const indice = useMemo(() => indiceFixos(fixos.data), [fixos.data]);
  return useCallback((t: Transacao) => fixoDe(indice, t), [indice]);
}

// ---------- Janela de meses: os mesmos guardados no celular (3 completos + o atual) ----------

export const MESES_JANELA = MESES_GUARDADOS + 1;
const ATUAL = MESES_JANELA - 1;

function chaveMes(d: Date): string {
  return `${d.getFullYear()}-${d.getMonth()}`;
}

function janela(hoje: Date): Date[] {
  return Array.from({ length: MESES_JANELA }, (_, i) => inicioDoMes(hoje, i - ATUAL));
}

function mediana(numeros: number[]): number {
  if (!numeros.length) return 0;
  const o = [...numeros].sort((a, b) => a - b);
  const m = Math.floor(o.length / 2);
  return o.length % 2 ? o[m] : (o[m - 1] + o[m]) / 2;
}

function desvioMedio(numeros: number[]): number {
  const m = mediana(numeros);
  return numeros.reduce((s, n) => s + Math.abs(n - m), 0) / (numeros.length || 1);
}

// ---------- Dia de cobrança perto da virada do mês ----------
// Conta paga entre o dia 28 e o dia 3 tem dias "dos dois lados": a mediana simples daria ~16.

/** Os dias contados em sequência quando atravessam a virada (1, 2, 30 → 32, 33, 30). */
function diasEmSequencia(dias: number[]): number[] {
  const vira = dias.some((d) => d <= 7) && dias.some((d) => d >= 24);
  return vira ? dias.map((d) => (d <= 15 ? d + 31 : d)) : dias;
}

/** Dia típico de cobrança, tratando a virada do mês. */
export function diaTipico(dias: number[]): number | null {
  if (!dias.length) return null;
  const m = Math.round(mediana(diasEmSequencia(dias)));
  return m > 31 ? m - 31 : m;
}

function dispersaoDosDias(dias: number[]): number {
  return desvioMedio(diasEmSequencia(dias));
}

/**
 * Mês a que a cobrança pertence: conta do dia 1 paga no dia 30 é a do mês seguinte;
 * conta do dia 30 paga no dia 2 é a do mês anterior.
 */
function mesDaCobranca(data: string, tipico: number | null): Date {
  const d = new Date(data);
  const ultimo = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
  let desloca = 0;
  if (tipico != null && tipico <= 7 && d.getDate() >= ultimo - 6) desloca = 1;
  else if (tipico != null && tipico >= 24 && d.getDate() <= 7) desloca = -1;
  return new Date(d.getFullYear(), d.getMonth() + desloca, 1);
}

// Categorias que costumam ser gasto fixo: ajudam a decidir quando há pouca história.
const CATEGORIAS_FIXAS_EN = [
  "Services", "Telecommunications", "Internet", "Mobile", "TV",
  "Education", "Online courses", "University", "School", "Kindergarten",
  "Gyms and fitness centers", "Digital services", "Video streaming", "Music streaming",
  "Housing", "Rent", "Utilities", "Water", "Electricity", "Gas", "Urban land and building tax",
  "Insurance", "Life insurance", "Home insurance", "Health insurance", "Vehicle insurance",
  "Real estate financing", "Vehicle financing", "Student loan",
  "Account fees", "Credit card fees", "Pension", "Alimony",
];
const CATEGORIAS_FIXAS = new Set([
  ...CATEGORIAS_FIXAS_EN.map((x) => x.toLowerCase()),
  ...CATEGORIAS_FIXAS_EN.map((x) => traduzirCategoria(x).toLowerCase()),
]);

function categoriaDeFixo(t: Transacao): boolean {
  return [t.categoria_nome, t.pluggy_grupo_nome].some((n) => !!n && CATEGORIAS_FIXAS.has(n.toLowerCase()));
}

// ---------- Candidatos para a revisão (arrastar para os lados) ----------

export interface Candidato {
  chave: string;
  nome: string;
  descricao: string;
  categoria: string;
  conta: string;
  media: number;
  meses: number;
  porMes: { mes: Date; valor: number }[];
  diaTipico: number | null;
  ultima: Transacao;
  confianca: "alta" | "media";
  motivos: string[];
  pontos: number;
}

/**
 * Saídas que parecem gasto fixo: mesma descrição em 3+ meses com valor parecido,
 * ou em 2 meses seguidos com valor quase igual. Uma por mês, no máximo (compra
 * do dia a dia repete várias vezes). Some se não aparece desde o mês retrasado.
 */
export function detectarCandidatos(transacoes: Transacao[], fixos: GastoFixo[], hoje = new Date()): Candidato[] {
  const conhecidas = new Set(fixos.flatMap((f) => f.chaves));
  const meses = janela(hoje);
  const posicao = new Map(meses.map((m, i) => [chaveMes(m), i]));
  const grupos = new Map<string, { porMes: number[]; qtd: number; dias: number[]; linhas: Transacao[]; ultima: Transacao; fixa: boolean }>();

  for (const t of transacoes) {
    if (!elegivelFixo(t)) continue;
    const chave = chaveFixo(t);
    const doc = chaveDocumento(t);
    if (chave.length < 3 || conhecidas.has(chave) || (doc && conhecidas.has(doc))) continue;
    const g = grupos.get(chave) ?? { porMes: new Array<number>(MESES_JANELA).fill(0), qtd: 0, dias: [], linhas: [], ultima: t, fixa: false };
    g.linhas.push(t);
    g.dias.push(new Date(t.data).getDate());
    if (t.data > g.ultima.data) g.ultima = t;
    if (categoriaDeFixo(t)) g.fixa = true;
    grupos.set(chave, g);
  }
  // Cada cobrança no mês a que pertence (paga no dia 30 a conta do dia 1 = mês seguinte).
  for (const g of grupos.values()) {
    const tipico = diaTipico(g.dias);
    for (const t of g.linhas) {
      const i = posicao.get(chaveMes(mesDaCobranca(t.data, tipico)));
      if (i === undefined) continue;
      g.porMes[i] += Number(t.valor);
      g.qtd += 1;
    }
  }

  const lista: Candidato[] = [];
  for (const [chave, g] of grupos) {
    const comValor = g.porMes.map((v, i) => ({ v, i })).filter((x) => x.v > 0);
    const qtdMeses = comValor.length;
    if (qtdMeses < 2) continue;
    if (g.qtd / qtdMeses > 1.5) continue; // várias vezes por mês: gasto do dia a dia
    if (comValor[comValor.length - 1].i < ATUAL - 1) continue; // não cobra desde o mês retrasado
    const valores = comValor.map((x) => x.v);
    const razao = Math.max(...valores) / Math.min(...valores);
    const seguidos = qtdMeses === 2 && comValor[1].i - comValor[0].i === 1;
    const aceito =
      (qtdMeses >= 3 && razao <= (g.fixa ? 2 : 1.5)) || (seguidos && razao <= (g.fixa ? 1.3 : 1.05));
    if (!aceito) continue;
    const media = valores.reduce((s, v) => s + v, 0) / qtdMeses;
    if (media < 1) continue;

    const diaRegular = dispersaoDosDias(g.dias) <= 4;
    const tipico = diaTipico(g.dias) ?? 1;
    const pontos = qtdMeses * 10 + (razao <= 1.05 ? 15 : razao <= 1.2 ? 8 : 0) + (diaRegular ? 10 : 0) + (g.fixa ? 10 : 0);
    const motivos = [
      qtdMeses >= MESES_JANELA - 1 ? "Aparece todo mês" : `Apareceu em ${qtdMeses} dos últimos ${MESES_JANELA} meses`,
      razao <= 1.05 ? "Sempre o mesmo valor" : razao <= 1.2 ? "Valor quase igual" : "Valor varia um pouco",
    ];
    if (diaRegular) motivos.push(`Cai por volta do dia ${tipico}`);
    if (g.fixa) motivos.push("Categoria de conta ou assinatura");

    lista.push({
      chave,
      nome: nomeBonito(g.ultima),
      descricao: g.ultima.descricao ?? chave,
      categoria: nomeDaCategoria(g.ultima),
      conta: [g.ultima.banco, g.ultima.conta_nome].filter(Boolean).join(" · "),
      media,
      meses: qtdMeses,
      porMes: g.porMes.map((valor, i) => ({ mes: meses[i], valor })),
      diaTipico: diaRegular ? tipico : null,
      ultima: g.ultima,
      confianca: pontos >= 50 ? "alta" : "media",
      motivos,
      pontos,
    });
  }
  return lista.sort((a, b) => b.pontos - a.pontos || b.media - a.media);
}

// ---------- Resumo: quanto é fixo por mês e o que já foi pago ----------

export type SituacaoFixo = "pago" | "previsto" | "atrasado" | "parado";

export interface ItemFixo {
  fixo: GastoFixo;
  transacoes: Transacao[];
  porMes: { mes: Date; valor: number }[];
  media: number;
  valorMensal: number;
  dia: number | null;
  esteMes: number;
  pagoEm: string | null;
  ultimaCobranca: string | null;
  situacao: SituacaoFixo;
  variacao: number | null;
}

export interface ItemRecorrente {
  r: RecorrenciaLinha;
  esteMes: number;
  falta: number;
  valorMensal: number;
}

export interface ResumoFixos {
  itens: ItemFixo[];
  recorrentes: ItemRecorrente[];
  ignorados: GastoFixo[];
  candidatos: Candidato[];
  totalMensal: number;
  pagoEsteMes: number;
  faltaEsteMes: number;
  rendaMedia: number;
}

export function montarResumo(
  fixos: GastoFixo[],
  transacoes: Transacao[],
  recorrencias: RecorrenciaLinha[],
  proximas: Ocorrencia[],
  hoje = new Date(),
): ResumoFixos {
  const meses = janela(hoje);
  const posicao = new Map(meses.map((m, i) => [chaveMes(m), i]));
  const indice = indiceFixos(fixos);
  const doFixo = new Map<string, Transacao[]>();
  const daRecorrencia = new Map<string, number>();
  const entradas = new Array<number>(MESES_JANELA).fill(0);

  for (const t of transacoes) {
    const i = posicao.get(chaveMes(new Date(t.data)));
    if (!t.interno && t.sentido === "entrada" && !ehEstorno(t) && i !== undefined) entradas[i] += Number(t.valor);
    if (t.recorrencia_id && t.sentido === "saida" && i === ATUAL) {
      daRecorrencia.set(t.recorrencia_id, (daRecorrencia.get(t.recorrencia_id) ?? 0) + Number(t.valor));
    }
    const f = fixoDe(indice, t);
    if (f) doFixo.set(f.id, [...(doFixo.get(f.id) ?? []), t]);
  }

  const itens: ItemFixo[] = fixos
    .filter((f) => f.status === "fixo")
    .map((fixo) => {
      const lista = (doFixo.get(fixo.id) ?? []).sort((a, b) => (a.data < b.data ? 1 : -1));
      const dias = lista.map((t) => new Date(t.data).getDate());
      const dia = fixo.dia_previsto ?? diaTipico(dias);
      const porMes = new Array<number>(MESES_JANELA).fill(0);
      for (const t of lista) {
        const i = posicao.get(chaveMes(mesDaCobranca(t.data, dia)));
        if (i !== undefined) porMes[i] += Number(t.valor);
      }
      const completos = porMes.slice(0, ATUAL).filter((v) => v > 0);
      const esteMes = porMes[ATUAL];
      const media = completos.length ? completos.reduce((s, v) => s + v, 0) / completos.length : esteMes;
      const valorMensal = fixo.valor_previsto != null ? Number(fixo.valor_previsto) : media;
      const doMes = lista.filter((t) => posicao.get(chaveMes(mesDaCobranca(t.data, dia))) === ATUAL);

      // Dia 31 em mês de 30 dias (ou 29+ em fevereiro) vence no último dia; senão nunca ficaria "atrasado".
      const ultimoDia = new Date(hoje.getFullYear(), hoje.getMonth() + 1, 0).getDate();
      const diaNoMes = dia ? Math.min(dia, ultimoDia) : null;
      let situacao: SituacaoFixo;
      if (esteMes > 0) situacao = "pago";
      else if (lista.length && porMes[ATUAL - 1] === 0 && porMes[ATUAL - 2] === 0) situacao = "parado";
      else if (lista.length && diaNoMes && hoje.getDate() > diaNoMes + 3) situacao = "atrasado";
      // Conta do fim do mês que não apareceu até o começo do mês seguinte.
      else if (lista.length && dia && dia >= 24 && hoje.getDate() <= 7 && porMes[ATUAL - 1] === 0 && porMes[ATUAL - 2] > 0) situacao = "atrasado";
      else situacao = "previsto";

      const v = esteMes > 0 && completos.length && media > 0 ? Math.round(((esteMes - media) / media) * 100) : null;
      return {
        fixo,
        transacoes: lista,
        porMes: porMes.map((valor, i) => ({ mes: meses[i], valor })),
        media,
        valorMensal,
        dia,
        esteMes,
        pagoEm: doMes[0]?.data ?? null,
        ultimaCobranca: lista[0]?.data ?? null,
        situacao,
        variacao: v !== null && Math.abs(v) >= 10 ? v : null,
      };
    })
    .sort((a, b) => (a.dia ?? 99) - (b.dia ?? 99) || b.valorMensal - a.valorMensal);

  // Lançamentos recorrentes (saídas): o que já foi criado este mês + o que ainda vai cair.
  const mesAtual = hoje.getMonth();
  const iniMes = chaveDia(new Date(hoje.getFullYear(), hoje.getMonth(), 1));
  const fimMes = chaveDia(new Date(hoje.getFullYear(), hoje.getMonth() + 1, 0));
  const recorrentes: ItemRecorrente[] = recorrencias
    // Só as que valem neste mês: encerradas (fim já passou) ou que começam depois não contam.
    .filter((r) => r.ativo && r.sentido === "saida" && (!r.fim || r.fim >= iniMes) && r.inicio <= fimMes)
    .map((r) => {
      const esteMes = daRecorrencia.get(r.id) ?? 0;
      const falta = proximas
        .filter((o) => o.recorrencia_id === r.id && new Date(o.dia + "T12:00:00").getMonth() === mesAtual)
        .reduce((s, o) => s + Number(o.valor), 0);
      return { r, esteMes, falta, valorMensal: esteMes + falta || valorMensalEstimado(r) };
    })
    .sort((a, b) => b.valorMensal - a.valorMensal);

  const ativos = itens.filter((x) => x.situacao !== "parado");
  const ultimosCompletos = entradas.slice(ATUAL - 3, ATUAL).filter((v) => v > 0);

  return {
    itens,
    recorrentes,
    ignorados: fixos.filter((f) => f.status === "ignorado"),
    candidatos: detectarCandidatos(transacoes, fixos, hoje),
    totalMensal: ativos.reduce((s, x) => s + x.valorMensal, 0) + recorrentes.reduce((s, x) => s + x.valorMensal, 0),
    pagoEsteMes: itens.reduce((s, x) => s + x.esteMes, 0) + recorrentes.reduce((s, x) => s + x.esteMes, 0),
    faltaEsteMes:
      ativos.filter((x) => x.situacao !== "pago").reduce((s, x) => s + x.valorMensal, 0) +
      recorrentes.reduce((s, x) => s + x.falta, 0),
    rendaMedia: ultimosCompletos.length ? ultimosCompletos.reduce((s, v) => s + v, 0) / ultimosCompletos.length : 0,
  };
}

/** Valor de um mês típico de uma recorrência (quando o mês atual não tem nada criado nem por vir). */
function valorMensalEstimado(r: RecorrenciaLinha): number {
  const v = Number(r.valor);
  switch (r.frequencia) {
    case "diaria":
      return v * 30.4;
    case "dias_uteis":
      return v * 21.7;
    case "semanal":
      return v * 4.35;
    case "dias_semana":
      return v * 4.35 * Math.max(1, r.dias_semana?.length ?? 1);
    default:
      return v;
  }
}

const chaveDia = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

/** Tudo que as telas precisam sobre gastos fixos, calculado a partir do cache. */
export function useResumoFixos() {
  const fixos = useGastosFixos();
  const transacoes = useTransacoesRecentes();
  const recorrencias = useRecorrencias();
  const hoje = new Date();
  const restantes = new Date(hoje.getFullYear(), hoje.getMonth() + 1, 0).getDate() - hoje.getDate();
  const proximas = useProximasRecorrencias(Math.max(1, restantes));
  const resumo = useMemo(
    () => montarResumo(fixos.data ?? [], transacoes.data ?? [], recorrencias.data ?? [], proximas.data ?? []),
    [fixos.data, transacoes.data, recorrencias.data, proximas.data],
  );
  return {
    resumo,
    carregando: fixos.isLoading || transacoes.isLoading,
    erro: fixos.error ? (fixos.error as Error).message : null,
  };
}

// ---------- Gravação ----------

async function ok<T>(p: PromiseLike<{ data: T | null; error: { message: string } | null }>): Promise<T> {
  const { data, error } = await p;
  if (error) throw new Error(error.message);
  return data as T;
}

/** Cria um gasto fixo (ou registra que não é) a partir de uma descrição. Devolve o id. */
export async function decidirFixo(chave: string, nome: string, status: "fixo" | "ignorado"): Promise<string> {
  const linha = await ok<{ id: string }>(
    supabase().from("gastos_fixos").insert({ nome: nome.trim() || "Gasto fixo", chaves: [chave], status }).select("id").single(),
  );
  return linha.id;
}

/** Junta mais uma descrição a um gasto fixo existente. */
export async function juntarAoFixo(fixo: GastoFixo, chave: string): Promise<void> {
  if (fixo.chaves.includes(chave)) return;
  await ok(supabase().from("gastos_fixos").update({ chaves: [...fixo.chaves, chave] }).eq("id", fixo.id));
}

/** Tira uma descrição de um gasto fixo; se era a única (e não há valor previsto), apaga o gasto. */
export async function tirarDoFixo(fixo: GastoFixo, chave: string): Promise<"removida" | "apagado"> {
  const resto = fixo.chaves.filter((k) => k !== chave);
  if (!resto.length && fixo.valor_previsto == null) {
    await apagarFixo(fixo.id);
    return "apagado";
  }
  await ok(supabase().from("gastos_fixos").update({ chaves: resto }).eq("id", fixo.id));
  return "removida";
}

export async function atualizarFixo(id: string, campos: Partial<Pick<GastoFixo, "nome" | "valor_previsto" | "dia_previsto" | "status">>) {
  await ok(supabase().from("gastos_fixos").update(campos).eq("id", id));
}

export async function apagarFixo(id: string): Promise<void> {
  await ok(supabase().from("gastos_fixos").delete().eq("id", id));
}
