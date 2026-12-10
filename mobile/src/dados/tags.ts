// Tags: marcas livres nas transações (várias por transação, em gastos e entradas), além da categoria.
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/lib/supabase";
import { faltaNoServidor, type Transacao } from "./consultas";
import { ehTotalDaFatura } from "./analises";

export interface Tag {
  id: string;
  nome: string;
  cor: string | null;
  criado_em: string;
}

/** Cores para escolher ao criar uma tag (boas no claro e no escuro). */
/** Sugestões (escolhidas pelo dono, 09/10). Aparecem enquanto a pessoa tem poucas tags; as que já existem somem. */
export const SUGESTOES_TAG = ["Supérfluos", "Viagem Bariloche", "Reforma da Casa", "Imposto de Renda", "Presentes"];

export function sugestoesDeTag(tags: { nome: string }[]): string[] {
  if (tags.length >= 8) return [];
  const tem = new Set(tags.map((t) => t.nome.trim().toLowerCase()));
  return SUGESTOES_TAG.filter((s) => !tem.has(s.toLowerCase()));
}

export const CORES_TAG = ["#2563EB", "#16A34A", "#EA580C", "#9333EA", "#DC2626", "#0891B2", "#CA8A04", "#DB2777", "#64748B", "#0D9488"];

async function ok<T>(p: PromiseLike<{ data: T | null; error: { message: string } | null }>): Promise<T> {
  const { data, error } = await p;
  if (error) throw new Error(error.message.includes("duplicate") ? "Já existe uma tag com esse nome." : error.message);
  return data as T;
}

export function useTags() {
  return useQuery({
    queryKey: ["tags"],
    queryFn: async () => {
      const { data, error } = await supabase().from("tags").select("id, nome, cor, criado_em").order("nome");
      if (faltaNoServidor(error)) return [] as Tag[]; // servidor ainda sem a migração das tags
      if (error) throw new Error(error.message);
      return (data ?? []) as Tag[];
    },
  });
}

export async function criarTag(nome: string, cor: string | null): Promise<string> {
  const r = await ok<{ id: string }>(supabase().from("tags").insert({ nome: nome.trim(), cor }).select("id").single());
  return r.id;
}

export async function editarTag(id: string, campos: { nome?: string; cor?: string | null }): Promise<void> {
  await ok(supabase().from("tags").update({ ...campos, ...(campos.nome !== undefined ? { nome: campos.nome.trim() } : {}) }).eq("id", id));
}

export async function excluirTag(id: string): Promise<void> {
  await ok(supabase().from("tags").delete().eq("id", id));
}

/** Põe ou tira uma tag de uma transação. */
export async function marcarTag(transacaoId: string, tagId: string, marcar: boolean): Promise<void> {
  if (marcar) {
    const { error } = await supabase().from("transacao_tags").insert({ transaction_id: transacaoId, tag_id: tagId });
    if (error && !error.message.includes("duplicate")) throw new Error(error.message);
  } else {
    await ok(supabase().from("transacao_tags").delete().eq("transaction_id", transacaoId).eq("tag_id", tagId));
  }
}

/** Põe ou tira a tag de todas as parcelas da compra (inclusive as que ainda vão chegar). Devolve os ids mudados. */
export async function marcarTagCompra(transacaoId: string, tagId: string, marcar: boolean): Promise<string[]> {
  const ids = await ok<string[]>(supabase().rpc("marcar_tag_compra", { p_transacao: transacaoId, p_tag: tagId, p_marcar: marcar }));
  return (ids ?? []).map(String);
}

/**
 * Põe ou tira a tag de vários de uma vez (seleção em Transações). Antes era um pedido ao servidor por
 * transação, um depois do outro (67 gastos = 67 idas e voltas). Agora as avulsas vão num pedido só e as
 * compras parceladas em paralelo, de 6 em 6. Devolve os ids mudados.
 */
export async function marcarTagEmVarios(itens: { id: string; compra: boolean }[], tagId: string, marcar: boolean): Promise<string[]> {
  const avulsas = itens.filter((i) => !i.compra).map((i) => i.id);
  const compras = itens.filter((i) => i.compra).map((i) => i.id);
  const mudadas = [...avulsas];
  for (let k = 0; k < avulsas.length; k += 100) {
    const parte = avulsas.slice(k, k + 100);
    if (marcar) {
      await ok(
        supabase()
          .from("transacao_tags")
          .upsert(
            parte.map((id) => ({ transaction_id: id, tag_id: tagId })),
            { onConflict: "transaction_id,tag_id", ignoreDuplicates: true },
          ),
      );
    } else {
      await ok(supabase().from("transacao_tags").delete().eq("tag_id", tagId).in("transaction_id", parte));
    }
  }
  for (let k = 0; k < compras.length; k += 6) {
    const lotes = await Promise.all(compras.slice(k, k + 6).map((id) => marcarTagCompra(id, tagId, marcar)));
    lotes.forEach((ids, j) => mudadas.push(...ids, compras[k + j]));
  }
  return [...new Set(mudadas)];
}

export interface ValorTag {
  chave: string;
  nome: string;
  valor: number;
  cor: string | null;
}

/**
 * Soma por tag (gastos ou entradas). Uma transação com duas tags conta nas duas, então a soma das
 * tags pode passar do total. Transferências entre suas contas e "TOTAL DA FATURA" não entram.
 */
export function somarPorTag(
  transacoes: Pick<Transacao, "tags" | "valor" | "sentido" | "interno" | "descricao" | "conta_tipo">[],
  tags: Tag[] | undefined,
  sentido: "saida" | "entrada",
): ValorTag[] {
  const porId = new Map((tags ?? []).map((t) => [t.id, t]));
  const soma = new Map<string, number>();
  for (const t of transacoes) {
    if (t.interno || t.sentido !== sentido || ehTotalDaFatura(t)) continue;
    for (const id of t.tags ?? []) {
      if (porId.has(id)) soma.set(id, (soma.get(id) ?? 0) + Number(t.valor));
    }
  }
  return [...soma.entries()]
    .map(([id, valor]) => ({ chave: id, nome: porId.get(id)!.nome, valor, cor: porId.get(id)!.cor }))
    .sort((a, b) => b.valor - a.valor);
}

/** Uma transação com mais de uma tag faz a soma das tags passar do total (aviso discreto nos gráficos). */
export function temTagRepetida(transacoes: Pick<Transacao, "tags" | "sentido" | "interno">[], sentido: "saida" | "entrada"): boolean {
  return transacoes.some((t) => !t.interno && t.sentido === sentido && (t.tags ?? []).length > 1);
}

type LinhaTag = Pick<Transacao, "id" | "data" | "valor" | "sentido" | "interno" | "tags" | "descricao" | "conta_tipo">;

/**
 * Só as transações com tag, a partir de `desde` (null = todo o histórico guardado no servidor).
 * Para a tela Tags nos períodos longos; não fica guardado no celular.
 */
export function useTransacoesComTag(desde: Date | null, ativo = true) {
  const chave = desde ? `${desde.getFullYear()}-${String(desde.getMonth() + 1).padStart(2, "0")}` : "tudo";
  return useQuery({
    queryKey: ["tags-historico", chave],
    enabled: ativo,
    gcTime: 10 * 60_000,
    queryFn: async () => {
      const porId = new Map<string, LinhaTag>();
      for (let de = 0; de < 50000; de += 1000) {
        let q = supabase()
          .from("v_transacoes")
          .select("id, data, valor, sentido, interno, tags, descricao, conta_tipo")
          .not("tags", "eq", "{}")
          .order("data", { ascending: false })
          .order("id")
          .range(de, de + 999);
        if (desde) q = q.gte("data", desde.toISOString());
        const { data, error } = await q;
        if (error) throw new Error(error.message);
        for (const t of (data ?? []) as LinhaTag[]) porId.set(t.id, t);
        if ((data ?? []).length < 1000) break;
      }
      return [...porId.values()];
    },
  });
}
