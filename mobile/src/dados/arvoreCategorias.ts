// Categorias e subcategorias do seu jeito (pedido do dono, 09/10): uma camada só, misturando as suas
// e as da Pluggy. O servidor guarda só o que você mudou (categoria_arranjo, migração 20261009140000):
//   p:<categoria sua> | g:<grupo da Pluggy> | c:<subcategoria da Pluggy>
// Sem mudança: categoria sua é principal; subcategoria da Pluggy fica no grupo dela.
// A mesma regra está na v_transacoes (grupo_chave), que soma os gastos em Análise, Início etc.
import { useMemo } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/lib/supabase";
import { type Categoria, type CategoriaPluggy, faltaNoServidor, useCategorias, useCategoriasPluggy } from "./consultas";

export interface LinhaArranjo {
  item: string;
  pai: string | null;
  ordem: number;
  oculta: boolean;
}

export interface NoCategoria {
  chave: string;
  nome: string;
  cor: string | null;
  /** Categoria sua (dá para editar, apagar e pôr dentro de outra). */
  sua: boolean;
  oculta: boolean;
  /** Só na categoria principal. */
  filhos: NoCategoria[];
  /** Chave da categoria principal onde está (null = é principal). */
  pai: string | null;
  /** Para gravar na transação. */
  categoriaId: string | null;
  pluggyId: string | null;
}

/** O que você mudou. Servidor sem a migração: lista vazia e "semServidor". */
export function useArranjo() {
  return useQuery({
    queryKey: ["categorias-arranjo"],
    queryFn: async (): Promise<{ linhas: LinhaArranjo[]; semServidor: boolean }> => {
      const { data, error } = await supabase().from("categoria_arranjo").select("item, pai, ordem, oculta");
      if (faltaNoServidor(error)) return { linhas: [], semServidor: true };
      if (error) throw new Error(error.message);
      return { linhas: (data ?? []) as LinhaArranjo[], semServidor: false };
    },
  });
}

const comparar = (a: string, b: string) => a.localeCompare(b, "pt-BR");

export function montarArvore(minhas: Categoria[], pluggy: CategoriaPluggy[], arranjo: LinhaArranjo[]): NoCategoria[] {
  const linha = new Map(arranjo.map((l) => [l.item, l]));
  const nos = new Map<string, NoCategoria>();
  const padraoPai = new Map<string, string | null>();
  // Ordem padrão: as suas primeiro (A–Z), depois as da Pluggy (A–Z).
  const padraoOrdem = new Map<string, number>();
  const minhasOrd = [...minhas].sort((a, b) => comparar(a.nome, b.nome));
  minhasOrd.forEach((m, i) => {
    const chave = `p:${m.id}`;
    nos.set(chave, { chave, nome: m.nome, cor: m.cor, sua: true, oculta: false, filhos: [], pai: null, categoriaId: m.id, pluggyId: null });
    padraoPai.set(chave, null);
    padraoOrdem.set(chave, i);
  });
  const pluggyOrd = [...pluggy].sort((a, b) => comparar(a.nome, b.nome));
  pluggyOrd.forEach((p, i) => {
    const chave = p.ehGrupo ? `g:${p.id}` : `c:${p.id}`;
    nos.set(chave, { chave, nome: p.nome, cor: null, sua: false, oculta: false, filhos: [], pai: null, categoriaId: null, pluggyId: p.id });
    padraoPai.set(chave, p.ehGrupo ? null : `g:${p.grupoId}`);
    padraoOrdem.set(chave, 10_000 + i);
  });

  const podeSerPai = (k: string | null) => !!k && (k.startsWith("p:") || k.startsWith("g:")) && nos.has(k);
  const pai = new Map<string, string | null>();
  for (const [chave] of nos) {
    if (chave.startsWith("g:")) {
      pai.set(chave, null); // grupo da Pluggy é sempre principal
      continue;
    }
    const l = linha.get(chave);
    const padrao = padraoPai.get(chave) ?? null;
    const escolhido = l ? l.pai : padrao;
    // Pai que não existe (ex.: subcategoria da Pluggy cujo grupo não veio): fica como principal, em vez de sumir.
    pai.set(chave, escolhido === null || podeSerPai(escolhido) ? escolhido : podeSerPai(padrao) ? padrao : null);
  }
  // Uma camada só: quem tem algo dentro fica como principal; e o "pai" precisa ser principal.
  const temFilho = new Set([...pai.values()].filter((p): p is string => !!p));
  for (const [chave, p] of pai) {
    if (temFilho.has(chave) && p) pai.set(chave, null);
  }
  for (const [chave, p] of pai) {
    if (p && pai.get(p)) pai.set(chave, null);
  }

  const ordem = (k: string) => {
    const l = linha.get(k);
    return l ? l.ordem : (padraoOrdem.get(k) ?? 0) + 100_000;
  };
  const porOrdem = (a: NoCategoria, b: NoCategoria) => ordem(a.chave) - ordem(b.chave) || comparar(a.nome, b.nome);

  const principais: NoCategoria[] = [];
  for (const [chave, n] of nos) {
    n.oculta = linha.get(chave)?.oculta ?? false;
    n.pai = pai.get(chave) ?? null;
    if (!n.pai) principais.push(n);
  }
  for (const [, n] of nos) if (n.pai) nos.get(n.pai)?.filhos.push(n);
  for (const n of principais) n.filhos.sort(porOrdem);
  return principais.sort(porOrdem);
}

/** Árvore pronta (suas + Pluggy + o que você mudou). */
export function useArvoreCategorias() {
  const minhas = useCategorias();
  const pluggy = useCategoriasPluggy();
  const arranjo = useArranjo();
  const arvore = useMemo(
    () => montarArvore(minhas.data ?? [], pluggy.data ?? [], arranjo.data?.linhas ?? []),
    [minhas.data, pluggy.data, arranjo.data],
  );
  return {
    arvore,
    carregando: minhas.isLoading || pluggy.isLoading || arranjo.isLoading,
    semServidor: !!arranjo.data?.semServidor,
  };
}

/** Linhas para gravar a árvore inteira (ordem e lugar de cada uma). */
export function linhasDaArvore(arvore: NoCategoria[]): LinhaArranjo[] {
  const linhas: LinhaArranjo[] = [];
  arvore.forEach((n, i) => {
    linhas.push({ item: n.chave, pai: null, ordem: i, oculta: n.oculta });
    n.filhos.forEach((f, j) => linhas.push({ item: f.chave, pai: n.chave, ordem: j, oculta: f.oculta }));
  });
  return linhas;
}

export async function salvarArranjo(linhas: LinhaArranjo[]): Promise<void> {
  if (!linhas.length) return;
  const { error } = await supabase().from("categoria_arranjo").upsert(
    linhas.map((l) => ({ ...l, atualizado_em: new Date().toISOString() })),
    { onConflict: "user_id,item" },
  );
  if (faltaNoServidor(error)) throw new Error("Atualize o servidor (ATUALIZAR-BACKEND-TODOS) para organizar as categorias.");
  if (error) throw new Error(error.message);
}

// ---------- Ordem da lista (pedido do dono, 11/10) ----------
// "Alfabética" só muda como a lista aparece; a ordem personalizada (categoria_arranjo) continua guardada,
// então voltar para "Personalizada" mostra a arrumação de antes. A escolha fica no aparelho e vale para
// Ajustes › Categorias e para a lista de escolher categoria.

export type OrdemCategorias = "alfabetica" | "personalizada";
const CHAVE_ORDEM = "categorias_ordem_v1";

export function useOrdemCategorias(): [OrdemCategorias, (o: OrdemCategorias) => void] {
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: ["categorias-ordem"],
    queryFn: async (): Promise<OrdemCategorias> => {
      try {
        return (await AsyncStorage.getItem(CHAVE_ORDEM)) === "alfabetica" ? "alfabetica" : "personalizada";
      } catch {
        return "personalizada";
      }
    },
    staleTime: Infinity,
  });
  const mudar = (o: OrdemCategorias) => {
    qc.setQueryData(["categorias-ordem"], o);
    AsyncStorage.setItem(CHAVE_ORDEM, o).catch(() => undefined);
  };
  return [q.data ?? "personalizada", mudar];
}

/** A mesma árvore em ordem alfabética (categorias e, dentro de cada uma, as subcategorias). Não grava nada. */
export function ordenarAlfabetica(arvore: NoCategoria[]): NoCategoria[] {
  const az = (a: NoCategoria, b: NoCategoria) => a.nome.localeCompare(b.nome, "pt-BR", { sensitivity: "base" });
  return [...arvore].map((n) => ({ ...n, filhos: [...n.filhos].sort(az) })).sort(az);
}
