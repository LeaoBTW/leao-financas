// Classificar gastos (pedido do dono, 09/10): fila dos gastos com a categoria automática da Pluggy
// que ainda não foram "julgados" (escolhidos à mão, por regra sua ou conferidos aqui).
// Quem decide o que entra é o servidor (gastos_para_classificar, migração 20261009120000).
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/lib/supabase";
import { camposTransacao, faltaNoServidor, type Transacao } from "./consultas";
import { dataDaCompra } from "./compras";

/** A transação com o nome de quem pagou e de quem recebeu (o cartão mostra). */
export type TransacaoFila = Transacao & { recebedor_nome?: string | null; pagador_nome?: string | null };

export interface ItemFila {
  t: TransacaoFila;
  /** Chave da compra parcelada (o servidor manda uma parcela por compra). */
  chave: string | null;
  /** Dia do gasto; na compra parcelada, o dia da compra (não o da parcela). */
  dia: string;
  /** Já tinha sido classificado: está na fila só porque a pessoa pediu "Reclassificar tudo" (10/10). */
  revisao: boolean;
}

/** Quantos faltam (bloco do Início). Fica dentro de "transacoes": recarrega quando elas mudam. */
export function useContagemClassificar() {
  return useQuery({
    queryKey: ["transacoes", "classificar-contagem"],
    queryFn: async () => {
      const { data, error } = await supabase().rpc("contar_para_classificar");
      if (faltaNoServidor(error)) return 0; // servidor sem a migração: o bloco não aparece
      if (error) throw new Error(error.message);
      return Number(data ?? 0);
    },
  });
}

/** Os próximos até 50 mais recentes, sem os que já apareceram nesta rodada. */
export async function buscarFila(ignorar: string[], ignorarChaves: string[], limite = 50): Promise<ItemFila[]> {
  const { data, error } = await supabase().rpc("fila_classificar", {
    p_limite: limite,
    p_ignorar: ignorar,
    p_ignorar_chaves: ignorarChaves,
  });
  if (faltaNoServidor(error)) throw new Error("Atualize o servidor (ATUALIZAR-BACKEND-TODOS) para usar Classificar gastos.");
  if (error) throw new Error(error.message);
  const linhas = (data ?? []) as { id: string; chave: string | null; data?: string | null; revisao?: boolean | null }[];
  if (!linhas.length) return [];
  const { data: ts, error: e2 } = await supabase()
    .from("v_transacoes")
    .select<string, TransacaoFila>(`${camposTransacao()}, data_compra, recebedor_nome, pagador_nome`)
    .in(
      "id",
      linhas.map((l) => l.id),
    );
  if (e2) throw new Error(e2.message);
  const porId = new Map((ts ?? []).map((t) => [t.id, t]));
  return linhas.flatMap((l) => {
    const t = porId.get(l.id);
    // Servidor sem a 20261009130000: estima pelo número da parcela.
    return t ? [{ t, chave: l.chave, dia: l.data ?? ((t.total_parcelas ?? 0) >= 2 ? dataDaCompra([t], new Map()) : t.data), revisao: !!l.revisao }] : [];
  });
}

/**
 * Marca (ou desmarca, no desfazer) a categoria como conferida. Compra parcelada: todas as parcelas.
 * revisao: o gasto está na fila pelo "Reclassificar tudo"; marcar só tira da revisão (o que já estava
 * escolhido continua) e desmarcar põe de volta na revisão (migração 20261010120000).
 */
export async function conferir(id: string, conferida: boolean, revisao = false): Promise<void> {
  const { error } = await supabase().rpc(
    "conferir_categoria",
    revisao ? { p_transacao: id, p_conferida: conferida, p_revisao: true } : { p_transacao: id, p_conferida: conferida },
  );
  if (error) throw new Error(error.message);
}

/** "Reclassificar tudo": os gastos já classificados voltam para a fila (nada é apagado). Devolve quantos. */
export async function reclassificarTudo(): Promise<number> {
  const { data, error } = await supabase().rpc("reclassificar_tudo");
  if (faltaNoServidor(error)) throw new Error("Atualize o servidor (ATUALIZAR-BACKEND-TODOS) para reclassificar.");
  if (error) throw new Error(error.message);
  return Number(data ?? 0);
}

/** Quantos gastos da fila uma regra pegaria (inclui o próprio gasto). */
export async function contarNaFila(regra: { campo: string; modo: string; sentido: string; texto_contem: string }): Promise<number> {
  const { data, error } = await supabase().rpc("previa_regra_na_fila", {
    p_campo: regra.campo,
    p_modo: regra.modo,
    p_texto: regra.texto_contem,
    p_sentido: regra.sentido,
  });
  if (error) throw new Error(error.message);
  return Number(data ?? 0);
}

/** Dos ids, os que continuam na fila (os outros foram julgados, ex.: por uma regra nova). */
export async function aindaNaFila(ids: string[]): Promise<Set<string>> {
  if (!ids.length) return new Set();
  const { data, error } = await supabase()
    .from("v_transacoes")
    .select("id, categoria_manual, categoria_propria_id, pluggy_categoria_manual_id, categoria_conferida")
    .in("id", ids);
  if (error) throw new Error(error.message);
  const linhas = (data ?? []) as {
    id: string;
    categoria_manual: boolean;
    categoria_propria_id: string | null;
    pluggy_categoria_manual_id: string | null;
    categoria_conferida: boolean;
  }[];
  return new Set(
    linhas
      .filter((l) => !l.categoria_manual && !l.categoria_propria_id && !l.pluggy_categoria_manual_id && !l.categoria_conferida)
      .map((l) => l.id),
  );
}
