// A receber e a pagar: acertos com outras pessoas, pagamentos em partes e
// vínculo com a transação do banco (para não contar o dinheiro duas vezes).
import { useCallback, useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { supabase } from "@/lib/supabase";
import { faltaNoServidor } from "./consultas";

export type TipoAcerto = "receber" | "pagar";

export interface PagamentoAcerto {
  id: string;
  valor: number;
  data: string;
  forma: "banco" | "manual" | "registro";
  transaction_id: string | null;
}

export interface Acerto {
  id: string;
  tipo: TipoAcerto;
  pessoa: string;
  descricao: string | null;
  valor: number;
  data: string;
  vencimento: string | null;
  documento: string | null;
  arquivado: boolean;
  criado_em: string;
  acertos_pagamentos: PagamentoAcerto[];
  // calculados
  pago: number;
  saldo: number;
  quitado: boolean;
  aberto: boolean;
  atrasado: boolean;
}

/** Transação do banco com os dados do outro lado, para vincular a um acerto. */
export interface TransacaoVinculavel {
  id: string;
  data: string;
  descricao: string | null;
  valor: number;
  sentido: "entrada" | "saida";
  conta_nome: string | null;
  banco: string | null;
  pagador_nome: string | null;
  pagador_documento: string | null;
  recebedor_nome: string | null;
  recebedor_documento: string | null;
}

/** AAAA-MM-DD no fuso do aparelho (de agora, ou da data de uma transação). */
export function diaLocal(iso?: string): string {
  const d = iso ? new Date(iso) : new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
const hojeIso = () => diaLocal();

export function useAcertos() {
  return useQuery({
    queryKey: ["acertos"],
    queryFn: async () => {
      const { data, error } = await supabase()
        .from("acertos")
        .select("id, tipo, pessoa, descricao, valor, data, vencimento, documento, arquivado, criado_em, acertos_pagamentos(id, valor, data, forma, transaction_id)")
        .order("data", { ascending: false });
      if (error) {
        // Servidor sem a tabela ainda (backend não atualizado). Outros erros (rede) mantêm o cache.
        if (faltaNoServidor(error) || /does not exist|schema cache/i.test(error.message)) return [] as Acerto[];
        throw new Error(error.message);
      }
      const hoje = hojeIso();
      return (data ?? []).map((a: Omit<Acerto, "pago" | "saldo" | "quitado" | "aberto" | "atrasado">) => {
        const pagamentos = (a.acertos_pagamentos ?? []).sort((x, y) => (x.data < y.data ? 1 : -1));
        const pago = pagamentos.reduce((s, p) => s + Number(p.valor), 0);
        const saldo = Math.max(0, Number(a.valor) - pago);
        const quitado = saldo < 0.005;
        const aberto = !quitado && !a.arquivado;
        return {
          ...a,
          valor: Number(a.valor),
          acertos_pagamentos: pagamentos,
          pago,
          saldo,
          quitado,
          aberto,
          atrasado: aberto && !!a.vencimento && a.vencimento < hoje,
        } as Acerto;
      });
    },
  });
}

export function totalAberto(lista: Acerto[] | undefined, tipo: TipoAcerto): { total: number; pessoas: number } {
  const abertos = (lista ?? []).filter((a) => a.tipo === tipo && a.aberto);
  return { total: abertos.reduce((s, a) => s + a.saldo, 0), pessoas: new Set(abertos.map((a) => a.pessoa.trim().toLowerCase())).size };
}

// ---------- Gravação ----------

async function ok<T>(p: PromiseLike<{ data: T | null; error: { message: string } | null }>): Promise<T> {
  const { data, error } = await p;
  if (error) throw new Error(error.message);
  return data as T;
}

export interface DadosAcerto {
  tipo: TipoAcerto;
  pessoa: string;
  descricao: string | null;
  valor: number;
  data: string;
  vencimento: string | null;
  documento: string | null;
}

export async function salvarAcerto(dados: DadosAcerto, id?: string): Promise<string> {
  if (id) {
    await ok(supabase().from("acertos").update(dados).eq("id", id));
    return id;
  }
  const r = await ok<{ id: string }>(supabase().from("acertos").insert(dados).select("id").single());
  return r.id;
}

export async function excluirAcerto(id: string) {
  await ok(supabase().from("acertos").delete().eq("id", id));
}

export async function arquivarAcerto(id: string, arquivado: boolean) {
  await ok(supabase().from("acertos").update({ arquivado }).eq("id", id));
}

export async function registrarPagamento(p: {
  acertoId: string;
  valor: number;
  data: string;
  forma: PagamentoAcerto["forma"];
  transactionId?: string | null;
}) {
  await ok(
    supabase().from("acertos_pagamentos").insert({
      acerto_id: p.acertoId,
      valor: Math.round(p.valor * 100) / 100,
      data: p.data,
      forma: p.forma,
      transaction_id: p.transactionId ?? null,
    }),
  );
}

export async function excluirPagamento(id: string) {
  await ok(supabase().from("acertos_pagamentos").delete().eq("id", id));
}

/**
 * Lançamento manual + pagamento do acerto. São duas gravações: se a segunda falhar, desfaz a
 * primeira (senão, ao tentar de novo, o dinheiro entraria duas vezes).
 */
export async function lancarPagamentoManual(a: Acerto, valor: number, contaId: string): Promise<string> {
  const txId = await criarLancamentoDoAcerto(a, valor, contaId);
  try {
    await registrarPagamento({ acertoId: a.id, valor, data: hojeIso(), forma: "manual", transactionId: txId });
  } catch (e) {
    await supabase().from("transactions").delete().eq("id", txId);
    throw e;
  }
  return txId;
}

/** Cria o lançamento manual do pagamento (ex.: recebeu em dinheiro) e devolve o id. */
export async function criarLancamentoDoAcerto(a: Acerto, valor: number, contaId: string): Promise<string> {
  const descricao = `${a.tipo === "receber" ? "Recebido de" : "Pago a"} ${a.pessoa}${a.descricao ? ` · ${a.descricao}` : ""}`;
  const r = await ok<{ id: string }>(
    supabase()
      .from("transactions")
      .insert({
        account_id: contaId,
        data: new Date().toISOString(),
        descricao,
        valor: Math.round(valor * 100) / 100,
        sentido: a.tipo === "receber" ? "entrada" : "saida",
        manual: true,
        categoria_manual: false,
      })
      .select("id")
      .single(),
  );
  return r.id;
}

// ---------- Transações para vincular e perguntas automáticas ----------

const normal = (t: string | null | undefined) =>
  (t ?? "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/\s+/g, " ").trim();

/** O outro lado da transação bate com a pessoa (CPF/CNPJ ou primeiro nome). */
export function mesmaPessoa(a: Pick<Acerto, "pessoa" | "documento">, t: TransacaoVinculavel): boolean {
  const doc = t.sentido === "entrada" ? t.pagador_documento : t.recebedor_documento;
  // Só decide pelo documento quando ele vem inteiro (CPF 11 ou CNPJ 14 dígitos); mascarado, vai pelo nome.
  if (a.documento && doc && (doc.length === 11 || doc.length === 14)) return a.documento.replace(/\D/g, "") === doc;
  const primeiro = normal(a.pessoa).split(" ")[0];
  if (primeiro.length < 3) return false;
  const nome = normal(t.sentido === "entrada" ? t.pagador_nome : t.recebedor_nome);
  return `${nome} ${normal(t.descricao)}`.split(/[^a-z0-9]+/).includes(primeiro);
}

/** Entradas e saídas do banco dos últimos meses que ainda não foram usadas em nenhum acerto. */
export function useTransacoesVinculaveis(acertos: Acerto[] | undefined, opcoes: { ativo?: boolean; desde?: Date } = {}) {
  const limite = Date.now() - 120 * 86_400_000;
  const desde = new Date(Math.max(limite, opcoes.desde?.getTime() ?? limite)).toISOString();
  const consulta = useQuery({
    queryKey: ["acertos-transacoes", desde.slice(0, 10)],
    enabled: opcoes.ativo ?? true,
    queryFn: async () => {
      const { data, error } = await supabase()
        .from("v_transacoes")
        .select("id, data, descricao, valor, sentido, conta_nome, banco, pagador_nome, pagador_documento, recebedor_nome, recebedor_documento")
        .eq("interno", false)
        .eq("manual", false)
        .gte("data", desde)
        .order("data", { ascending: false })
        .limit(1000);
      if (error) throw new Error(error.message);
      return (data ?? []) as TransacaoVinculavel[];
    },
  });
  const usadas = useMemo(
    () => new Set((acertos ?? []).flatMap((a) => a.acertos_pagamentos.map((p) => p.transaction_id).filter(Boolean) as string[])),
    [acertos],
  );
  const livres = useMemo(() => (consulta.data ?? []).filter((t) => !usadas.has(t.id)), [consulta.data, usadas]);
  return { transacoes: livres, carregando: consulta.isLoading };
}

/** Candidatas para um acerto, as mais prováveis primeiro (mesmo valor, mesma pessoa, depois da data). */
export function candidatasPara(a: Acerto, transacoes: TransacaoVinculavel[]): TransacaoVinculavel[] {
  const sentido = a.tipo === "receber" ? "entrada" : "saida";
  const inicio = new Date(`${a.data}T00:00:00`).getTime() - 3 * 86_400_000;
  const pontos = (t: TransacaoVinculavel) =>
    (Math.abs(Number(t.valor) - a.saldo) < 0.01 ? 4 : Math.abs(Number(t.valor) - a.valor) < 0.01 ? 3 : Number(t.valor) <= a.saldo ? 1 : 0) +
    (mesmaPessoa(a, t) ? 3 : 0);
  return transacoes
    .filter((t) => t.sentido === sentido && new Date(t.data).getTime() >= inicio)
    .map((t) => ({ t, p: pontos(t) }))
    .sort((x, y) => y.p - x.p || (x.t.data < y.t.data ? 1 : -1))
    .slice(0, 30)
    .map((x) => x.t);
}

export interface Sugestao {
  acerto: Acerto;
  transacao: TransacaoVinculavel;
}

const CHAVE_IGNORADAS = "acertos_sugestoes_ignoradas";

/** "O João te pagou?": transação com o valor certo vinda (ou indo) para a pessoa do acerto. */
export function useSugestoesAcertos(ativo: boolean) {
  const acertos = useAcertos();
  // Só procura transações quando há algo em aberto, e só a partir do acerto em aberto mais antigo.
  const abertos = (acertos.data ?? []).filter((a) => a.aberto);
  let maisAntigo: string | null = null;
  for (const a of abertos) if (!maisAntigo || a.data < maisAntigo) maisAntigo = a.data;
  const { transacoes } = useTransacoesVinculaveis(acertos.data, {
    ativo: ativo && abertos.length > 0,
    desde: maisAntigo ? new Date(new Date(`${maisAntigo}T00:00:00`).getTime() - 86_400_000) : undefined,
  });
  const [ignoradas, setIgnoradas] = useState<Set<string>>(new Set());

  useEffect(() => {
    AsyncStorage.getItem(CHAVE_IGNORADAS)
      .then((v) => v && setIgnoradas(new Set(JSON.parse(v) as string[])))
      .catch(() => undefined);
  }, []);

  const ignorar = useCallback((s: Sugestao) => {
    setIgnoradas((atual) => {
      const nova = new Set(atual).add(`${s.acerto.id}|${s.transacao.id}`);
      AsyncStorage.setItem(CHAVE_IGNORADAS, JSON.stringify([...nova].slice(-500))).catch(() => undefined);
      return nova;
    });
  }, []);

  const sugestoes = useMemo(() => {
    if (!ativo) return [];
    const lista: Sugestao[] = [];
    const usadas = new Set<string>();
    for (const a of acertos.data ?? []) {
      if (!a.aberto) continue;
      const sentido = a.tipo === "receber" ? "entrada" : "saida";
      const inicio = new Date(`${a.data}T00:00:00`).getTime() - 86_400_000;
      const t = transacoes.find(
        (x) =>
          x.sentido === sentido &&
          !usadas.has(x.id) &&
          !ignoradas.has(`${a.id}|${x.id}`) &&
          new Date(x.data).getTime() >= inicio &&
          (Math.abs(Number(x.valor) - a.saldo) < 0.01 || Math.abs(Number(x.valor) - a.valor) < 0.01) &&
          mesmaPessoa(a, x),
      );
      if (t) {
        usadas.add(t.id);
        lista.push({ acerto: a, transacao: t });
      }
    }
    return lista;
  }, [ativo, acertos.data, transacoes, ignoradas]);

  return { sugestoes, ignorar };
}
