// Compras parceladas (decisão do dono, 07/10): em Transações, cada compra aparece uma vez só, no dia
// da compra ("Loja · R$ 500,00 em 3x de 166,67"); tocando, abre a compra com as parcelas e a fatura
// de cada uma. As somas do mês continuam contando só a parcela de cada mês. Cartões não muda.
import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/lib/supabase";
import { camposTransacao, type Fatura, type Transacao, useFaturas } from "./consultas";
import { chavesParceladas, semNumeroDaParcela } from "./analises";

export interface Compra {
  chave: string;
  /** Dia da compra (ISO). Do banco (data_compra), da parcela 1, ou calculado pelo número da parcela. */
  data: string;
  descricao: string;
  account_id: string;
  conta_nome: string | null;
  banco: string | null;
  total_parcelas: number;
  valorParcela: number;
  valorTotal: number;
  /** As parcelas que o banco já mandou, pela ordem. */
  parcelas: Transacao[];
  /** Parcela de referência (a mais recente já lançada): categoria, tags e a "compra inteira" partem dela. */
  ref: Transacao;
}

export interface MapaCompras {
  compras: Map<string, Compra>;
  /** id da transação (parcela) → chave da compra */
  chaveDe: Map<string, string>;
}

export type ItemLista = { tipo: "transacao"; id: string; data: string; t: Transacao } | { tipo: "compra"; id: string; data: string; compra: Compra };

// Servidor sem a migração 20261007120000: busca sem a coluna data_compra.
let semDataCompra = false;

async function buscarParceladas(): Promise<Transacao[]> {
  const todas = new Map<string, Transacao>();
  for (let de = 0; de < 20000; de += 1000) {
    const campos = semDataCompra ? camposTransacao() : `${camposTransacao()}, data_compra`;
    const { data, error } = await supabase()
      .from("v_transacoes")
      .select<string, Transacao>(campos)
      .eq("sentido", "saida")
      .gte("total_parcelas", 2)
      .order("data", { ascending: false })
      .order("id")
      .range(de, de + 999);
    if (error) {
      if (!semDataCompra && error.code === "42703" && /data_compra/.test(error.message)) {
        semDataCompra = true;
        de -= 1000; // mesma página de novo, sem a coluna
        continue;
      }
      throw new Error(error.message);
    }
    for (const t of data ?? []) todas.set(t.id, t);
    if ((data ?? []).length < 1000) break;
  }
  return [...todas.values()];
}

/** Todas as parcelas (inclusive as futuras que o banco já mandou). Não fica guardado no celular. */
export function useParceladas() {
  return useQuery({ queryKey: ["transacoes", "parceladas"], queryFn: buscarParceladas });
}

const DIA = 86_400_000;
const diaDe = (iso: string) => iso.slice(0, 10);

function menosMeses(iso: string, n: number): string {
  const d = new Date(iso);
  const alvo = new Date(d.getFullYear(), d.getMonth() - n, 1, d.getHours(), d.getMinutes());
  const ultimo = new Date(alvo.getFullYear(), alvo.getMonth() + 1, 0).getDate();
  alvo.setDate(Math.min(d.getDate(), ultimo));
  return alvo.toISOString();
}

/** Dia da compra a partir das parcelas conhecidas. */
export function dataDaCompra(parcelas: Transacao[], vencimentos: Map<string, string>): string {
  const doBanco = parcelas.find((p) => p.data_compra)?.data_compra;
  // Meia-noite local: o banco só informa o dia (a lista mostra sem hora).
  if (doBanco) return new Date(`${doBanco.slice(0, 10)}T00:00:00`).toISOString();
  const primeira = parcelas.find((p) => p.parcela_atual === 1);
  if (primeira) return primeira.data;
  const ordenadas = [...parcelas].sort((a, b) => (a.parcela_atual ?? 0) - (b.parcela_atual ?? 0));
  // Banco que lança toda parcela com a data da compra original: datas repetidas entre parcelas diferentes.
  if (ordenadas.length >= 2 && new Set(ordenadas.map((p) => diaDe(p.data))).size < ordenadas.length) {
    return ordenadas.reduce((m, p) => (p.data < m ? p.data : m), ordenadas[0].data);
  }
  const p = ordenadas[0];
  // Parcela com data bem antes do vencimento da fatura dela: a data já é a da compra original.
  const venc = p.fatura_id ? vencimentos.get(p.fatura_id) : undefined;
  if (venc && new Date(`${venc}T12:00:00`).getTime() - new Date(p.data).getTime() > 45 * DIA) return p.data;
  return menosMeses(p.data, (p.parcela_atual ?? 1) - 1);
}

/** Valor mais comum entre as parcelas (a 1ª pode ter alguns centavos a mais). */
function valorMaisComum(parcelas: Transacao[]): number {
  const qtd = new Map<string, number>();
  for (const p of parcelas) {
    const v = Number(p.valor).toFixed(2);
    qtd.set(v, (qtd.get(v) ?? 0) + 1);
  }
  return Number([...qtd.entries()].sort((a, b) => b[1] - a[1] || Number(b[0]) - Number(a[0]))[0][0]);
}

export function montarCompras(parceladas: Transacao[], faturas: Fatura[], agora = Date.now()): MapaCompras {
  const vencimentos = new Map(faturas.filter((f) => f.vencimento).map((f) => [f.id, f.vencimento!]));
  const chaveDe = chavesParceladas(parceladas, vencimentos);
  const grupos = new Map<string, Transacao[]>();
  for (const t of parceladas) {
    const k = chaveDe.get(t.id);
    if (k) grupos.set(k, [...(grupos.get(k) ?? []), t]);
  }
  const compras = new Map<string, Compra>();
  for (const [chave, linhas] of grupos) {
    const parcelas = [...linhas].sort((a, b) => (a.parcela_atual ?? 0) - (b.parcela_atual ?? 0));
    const lancadas = parcelas.filter((p) => Date.parse(p.data) <= agora);
    const ref = (lancadas.length ? lancadas : parcelas).reduce((a, b) => ((b.parcela_atual ?? 0) > (a.parcela_atual ?? 0) ? b : a));
    const total = Math.max(...parcelas.map((p) => p.total_parcelas ?? 0));
    const valorParcela = valorMaisComum(parcelas);
    const totalDoBanco = parcelas.find((p) => p.valor_total_compra)?.valor_total_compra;
    compras.set(chave, {
      chave,
      data: dataDaCompra(parcelas, vencimentos),
      descricao: semNumeroDaParcela(ref.descricao),
      account_id: ref.account_id,
      conta_nome: ref.conta_nome,
      banco: ref.banco,
      total_parcelas: total,
      valorParcela,
      // Sem o total do banco: soma das parcelas conhecidas + as que faltam pelo valor mais comum.
      valorTotal: totalDoBanco
        ? Number(totalDoBanco)
        : Math.round((parcelas.reduce((x, p) => x + Number(p.valor), 0) + valorParcela * Math.max(0, total - new Set(parcelas.map((p) => p.parcela_atual)).size)) * 100) / 100,
      parcelas,
      ref,
    });
  }
  return { compras, chaveDe };
}

/** Compras parceladas prontas para as listas. null enquanto carrega (as listas mostram as parcelas, como antes). */
export function useCompras(): MapaCompras | null {
  const parceladas = useParceladas();
  const faturas = useFaturas();
  return useMemo(
    () => (parceladas.data ? montarCompras(parceladas.data, faturas.data ?? []) : null),
    [parceladas.data, faturas.data],
  );
}

/**
 * Troca as parcelas da lista pela compra (uma vez só, no dia da compra).
 * - Com `janela` (um mês): a compra entra se foi feita no mês, mesmo sem parcela nele; parcelas de
 *   compras de meses anteriores saem da lista e vão para `anteriores` (contam na soma do mês).
 * - Sem janela (busca, últimas): a compra entra no lugar das parcelas que estavam na lista.
 * `aceita` filtra as compras que entram sem parcela na lista (pelos mesmos filtros da tela).
 */
export function montarLista(
  lista: Transacao[],
  mapa: MapaCompras | null,
  janela?: { inicio: Date; fim: Date },
  aceita: (t: Transacao) => boolean = () => true,
): { itens: ItemLista[]; anteriores: Transacao[] } {
  const comoTransacao = (t: Transacao): ItemLista => ({ tipo: "transacao", id: t.id, data: t.data, t });
  if (!mapa) return { itens: lista.map(comoTransacao), anteriores: [] };
  const itens: ItemLista[] = [];
  const anteriores: Transacao[] = [];
  const postas = new Set<string>();
  const ini = janela?.inicio.getTime() ?? -Infinity;
  const fim = janela?.fim.getTime() ?? Infinity;
  const noPeriodo = (c: Compra) => Date.parse(c.data) >= ini && Date.parse(c.data) < fim;
  const por = (c: Compra) => {
    if (postas.has(c.chave)) return;
    postas.add(c.chave);
    itens.push({ tipo: "compra", id: `compra:${c.chave}`, data: c.data, compra: c });
  };
  for (const t of lista) {
    const k = mapa.chaveDe.get(t.id);
    const compra = k ? mapa.compras.get(k) : undefined;
    if (!compra) {
      itens.push(comoTransacao(t));
      continue;
    }
    if (!janela || noPeriodo(compra)) por(compra);
    else anteriores.push(t);
  }
  if (janela) for (const c of mapa.compras.values()) if (noPeriodo(c) && aceita(c.ref)) por(c);
  itens.sort((a, b) => (a.data === b.data ? (a.id < b.id ? -1 : 1) : a.data < b.data ? 1 : -1));
  return { itens, anteriores };
}
