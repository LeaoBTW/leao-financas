// Escolha rápida de categoria e de tags (arrastar a transação, tela da compra parcelada).
// Alvo: uma transação, ou a compra inteira (todas as parcelas, inclusive as que ainda vão chegar).
import { useState } from "react";
import { Alert, Modal, Pressable, ScrollView, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { supabase } from "@/lib/supabase";
import { type Transacao, useAtualizarTransacoes, useRecarregar } from "@/dados/consultas";
import { CORES_TAG, criarTag, marcarTag, marcarTagCompra, marcarTagEmVarios, sugestoesDeTag, useTags } from "@/dados/tags";
import { useCores } from "@/tema";
import { chaveDaTransacao, SeletorCategoria } from "./SeletorCategoria";
import { ChipTag } from "./AnotacaoETags";
import { Aviso, Botao, Chip, Linha, Texto, ESCALA_MAX } from "./ui";

export type Alvo = { t: Transacao; todas: boolean };

/** Categoria e tags de uma transação ou da compra inteira; atualiza as listas depois. */
export function useAcoesRapidas() {
  const atualizarTransacoes = useAtualizarTransacoes();
  const recarregar = useRecarregar();

  async function categoria(alvo: Alvo, categoriaId: string | null, pluggyId: string | null) {
    if (alvo.todas) {
      const { data, error } = await supabase().rpc("categorizar_compra", {
        p_transacao: alvo.t.id,
        p_categoria: categoriaId,
        p_pluggy: categoriaId ? null : pluggyId,
      });
      if (error) throw new Error(error.message);
      const ids = ((data ?? []) as string[]).map(String);
      await atualizarTransacoes(ids.length ? ids : [alvo.t.id]);
    } else {
      const { error } = await supabase()
        .from("transactions")
        .update({ categoria_propria_id: categoriaId, pluggy_categoria_manual_id: categoriaId ? null : pluggyId, categoria_manual: true })
        .eq("id", alvo.t.id);
      if (error) throw new Error(error.message);
      await atualizarTransacoes([alvo.t.id]);
    }
  }

  /**
   * Vários de uma vez (seleção em Transações): as avulsas num pedido só e as compras parceladas em
   * paralelo, de 6 em 6; as listas são atualizadas uma vez no fim (antes era um por vez).
   */
  async function categoriaEmVarios(itens: { t: Transacao; compra: boolean }[], categoriaId: string | null, pluggyId: string | null) {
    const avulsas = itens.filter((i) => !i.compra).map((i) => i.t.id);
    const compras = itens.filter((i) => i.compra).map((i) => i.t.id);
    const mudadas = [...avulsas];
    for (let k = 0; k < avulsas.length; k += 100) {
      const { error } = await supabase()
        .from("transactions")
        .update({ categoria_propria_id: categoriaId, pluggy_categoria_manual_id: categoriaId ? null : pluggyId, categoria_manual: true })
        .in("id", avulsas.slice(k, k + 100));
      if (error) throw new Error(error.message);
    }
    for (let k = 0; k < compras.length; k += 6) {
      const lotes = await Promise.all(
        compras.slice(k, k + 6).map(async (id) => {
          const { data, error } = await supabase().rpc("categorizar_compra", { p_transacao: id, p_categoria: categoriaId, p_pluggy: categoriaId ? null : pluggyId });
          if (error) throw new Error(error.message);
          return [id, ...((data ?? []) as string[]).map(String)];
        }),
      );
      for (const ids of lotes) mudadas.push(...ids);
    }
    for (let k = 0; k < mudadas.length; k += 150) await atualizarTransacoes([...new Set(mudadas)].slice(k, k + 150));
  }

  async function tag(alvo: Alvo, tagId: string, marcar: boolean) {
    if (alvo.todas) {
      const ids = await marcarTagCompra(alvo.t.id, tagId, marcar);
      await atualizarTransacoes(ids.length ? ids : [alvo.t.id]);
    } else {
      await marcarTag(alvo.t.id, tagId, marcar);
      await atualizarTransacoes([alvo.t.id]);
    }
    await recarregar("tags").catch(() => undefined);
  }

  return { categoria, categoriaEmVarios, tag };
}

/** Compra parcelada: pergunta se vale só para esta parcela ou para todas. Outras: segue direto. */
export function perguntarAlvo(t: Transacao, acao: string, seguir: (alvo: Alvo) => void) {
  const parcelada = t.sentido === "saida" && (t.total_parcelas ?? 0) >= 2;
  if (!parcelada) return seguir({ t, todas: false });
  Alert.alert(`Compra em ${t.total_parcelas} parcelas`, `${acao} em:`, [
    { text: "Cancelar", style: "cancel" },
    { text: "Só nesta parcela", onPress: () => seguir({ t, todas: false }) },
    { text: "Todas as parcelas", onPress: () => seguir({ t, todas: true }) },
  ]);
}

function Cabecalho({ titulo, sub, aoFechar }: { titulo: string; sub?: string; aoFechar: () => void }) {
  const c = useCores();
  return (
    <View style={{ paddingHorizontal: 16, paddingTop: 12, paddingBottom: 8 }}>
      <Linha estilo={{ justifyContent: "space-between" }}>
        <Texto forte tamanho={18}>{titulo}</Texto>
        <Pressable onPress={aoFechar} hitSlop={10}>
          <Ionicons name="close" size={24} color={c.textoSec} />
        </Pressable>
      </Linha>
      {sub ? <Texto sec tamanho={13} linhas={2}>{sub}</Texto> : null}
    </View>
  );
}

/** Escolher a categoria: abre direto a lista completa (suas e da Pluggy, com busca e "+ Criar nova"). */
export function EscolherCategoria({ alvo, aoFechar }: { alvo: Alvo | null; aoFechar: () => void }) {
  const acoes = useAcoesRapidas();
  const [ocupado, setOcupado] = useState(false);
  if (!alvo) return null;

  async function escolher(categoriaId: string | null, pluggyId: string | null) {
    if (ocupado || !alvo) return;
    setOcupado(true);
    try {
      await acoes.categoria(alvo, categoriaId, pluggyId);
      aoFechar();
    } catch (e) {
      Alert.alert("Não deu para mudar a categoria", e instanceof Error ? e.message : String(e));
    } finally {
      setOcupado(false);
    }
  }

  return (
    <SeletorCategoria
      visivel
      aoFechar={aoFechar}
      selecionada={chaveDaTransacao(alvo.t)}
      titulo="Categoria"
      texto={`${alvo.t.descricao ?? "Transação"}${alvo.todas ? " · todas as parcelas" : ""}`}
      aoEscolher={(d) => void escolher(d.categoria, d.categoria ? null : d.pluggy)}
    />
  );
}

/** Tags para pôr e tirar (várias), com criar tag nova ali mesmo. */
export function EscolherTags({ alvo, aoFechar }: { alvo: Alvo | null; aoFechar: () => void }) {
  const c = useCores();
  const tags = useTags();
  const acoes = useAcoesRapidas();
  const [marcadas, setMarcadas] = useState<string[] | null>(null);
  const [nova, setNova] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  if (!alvo) return null;
  const atuais = marcadas ?? alvo.t.tags ?? [];

  async function alternar(tagId: string, marcar: boolean) {
    if (ocupado || !alvo) return;
    setOcupado(true);
    setErro(null);
    try {
      await acoes.tag(alvo, tagId, marcar);
      setMarcadas(marcar ? [...atuais, tagId] : atuais.filter((x) => x !== tagId));
    } catch (e) {
      setErro(e instanceof Error ? e.message : String(e));
    } finally {
      setOcupado(false);
    }
  }

  async function criarEPor() {
    const nome = nova.trim();
    if (!nome || ocupado) return;
    const existente = (tags.data ?? []).find((g) => g.nome.toLowerCase() === nome.toLowerCase());
    try {
      const id = existente?.id ?? (await criarTag(nome, CORES_TAG[(tags.data?.length ?? 0) % CORES_TAG.length]));
      setNova("");
      await alternar(id, true);
    } catch (e) {
      setErro(e instanceof Error ? e.message : String(e));
    }
  }

  return (
    <Modal visible animationType="slide" onRequestClose={aoFechar}>
      <SafeAreaView style={{ flex: 1, backgroundColor: c.fundo }}>
        <Cabecalho titulo="Tags" sub={`${alvo.t.descricao ?? "Transação"}${alvo.todas ? " · todas as parcelas" : ""}`} aoFechar={aoFechar} />
        <ScrollView contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 40 }} keyboardShouldPersistTaps="handled">
          {erro ? <Aviso>{erro}</Aviso> : null}
          <Texto sec tamanho={13} estilo={{ marginTop: 8, marginBottom: 8 }}>Toque para pôr ou tirar.</Texto>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, marginBottom: 16 }}>
            {(tags.data ?? []).map((g) => {
              const ativa = atuais.includes(g.id);
              return <ChipTag key={g.id} tag={g} ativo={ativa} onPress={() => void alternar(g.id, !ativa)} />;
            })}
            {!(tags.data ?? []).length ? <Texto sec tamanho={13}>Você ainda não tem tags. Crie a primeira abaixo.</Texto> : null}
          </View>
          <Linha estilo={{ gap: 8 }}>
            <TextInput maxFontSizeMultiplier={ESCALA_MAX}
              value={nova}
              onChangeText={setNova}
              placeholder="Nova tag"
              placeholderTextColor={c.textoSec}
              maxLength={40}
              onSubmitEditing={() => void criarEPor()}
              style={{ flex: 1, borderWidth: 1, borderColor: c.borda, backgroundColor: c.superficie, color: c.texto, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10 }}
            />
            <Pressable onPress={() => void criarEPor()} disabled={!nova.trim() || ocupado} hitSlop={8}>
              <Ionicons name="add-circle" size={30} color={nova.trim() ? c.primaria : c.trilho} />
            </Pressable>
          </Linha>
          <View style={{ height: 16 }} />
          <Botao titulo="Pronto" onPress={aoFechar} carregando={ocupado} />
        </ScrollView>
      </SafeAreaView>
    </Modal>
  );
}

/** Uma linha selecionada em Transações: a transação, ou a compra parcelada inteira (pela parcela de referência). */
export interface ItemSelecionado {
  id: string;
  t: Transacao;
  compra: boolean;
}

/** Pôr (ou tirar) uma tag em vários gastos de uma vez (Transações › selecionar vários). */
export function TagEmVarios({
  itens,
  aoFechar,
  aoConcluir,
  tirar = false,
}: {
  itens: ItemSelecionado[] | null;
  aoFechar: () => void;
  aoConcluir: () => void;
  tirar?: boolean;
}) {
  const c = useCores();
  const tags = useTags();
  const atualizarTransacoes = useAtualizarTransacoes();
  const recarregar = useRecarregar();
  const [nova, setNova] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  if (!itens) return null;
  const lista = itens;
  // Para tirar: só as tags que algum dos selecionados tem.
  const presentes = new Set(lista.flatMap((i) => i.t.tags ?? []));
  const todas = (tags.data ?? []).filter((g) => !tirar || presentes.has(g.id));

  async function por(tagId: string) {
    setOcupado(true);
    setErro(null);
    try {
      const mudadas = await marcarTagEmVarios(
        lista.map((i) => ({ id: i.t.id, compra: i.compra })),
        tagId,
        !tirar,
      );
      for (let k = 0; k < mudadas.length; k += 150) await atualizarTransacoes(mudadas.slice(k, k + 150));
      await recarregar("tags").catch(() => undefined);
      aoConcluir();
    } catch (e) {
      setErro(e instanceof Error ? e.message : String(e));
    } finally {
      setOcupado(false);
    }
  }

  async function criarEPor(nome: string) {
    const limpo = nome.trim();
    if (!limpo || ocupado) return;
    try {
      const existente = todas.find((g) => g.nome.toLowerCase() === limpo.toLowerCase());
      const id = existente?.id ?? (await criarTag(limpo, CORES_TAG[todas.length % CORES_TAG.length]));
      setNova("");
      await por(id);
    } catch (e) {
      setErro(e instanceof Error ? e.message : String(e));
    }
  }

  const qtd = lista.length === 1 ? "1 gasto" : `${lista.length} gastos`;
  return (
    <Modal visible animationType="slide" onRequestClose={aoFechar}>
      <SafeAreaView style={{ flex: 1, backgroundColor: c.fundo }}>
        <Cabecalho titulo={tirar ? "Tirar tag" : "Pôr tag"} sub={`${tirar ? "De" : "Em"} ${qtd} (compra parcelada: todas as parcelas)`} aoFechar={aoFechar} />
        <ScrollView contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 40 }} keyboardShouldPersistTaps="handled">
          {erro ? <Aviso>{erro}</Aviso> : null}
          <Texto sec tamanho={13} estilo={{ marginTop: 8, marginBottom: 8 }}>
            {tirar ? (todas.length ? `Toque na tag para tirar de ${qtd}.` : "Nenhum dos selecionados tem tag.") : `Toque na tag para pôr em ${qtd}.`}
          </Texto>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, marginBottom: 16 }}>
            {todas.map((g) => (
              <ChipTag key={g.id} tag={g} ativo={false} onPress={ocupado ? undefined : () => void por(g.id)} />
            ))}
            {(tirar ? [] : sugestoesDeTag(todas)).map((s) => (
              <Chip key={s} rotulo={`+ ${s}`} onPress={() => void criarEPor(s)} />
            ))}
          </View>
          {tirar ? null : (
          <Linha estilo={{ gap: 8 }}>
            <TextInput maxFontSizeMultiplier={ESCALA_MAX}
              value={nova}
              onChangeText={setNova}
              placeholder="Nova tag"
              placeholderTextColor={c.textoSec}
              maxLength={40}
              onSubmitEditing={() => void criarEPor(nova)}
              style={{ flex: 1, borderWidth: 1, borderColor: c.borda, backgroundColor: c.superficie, color: c.texto, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10 }}
            />
            <Pressable onPress={() => void criarEPor(nova)} disabled={!nova.trim() || ocupado} hitSlop={8}>
              <Ionicons name="add-circle" size={30} color={nova.trim() ? c.primaria : c.trilho} />
            </Pressable>
          </Linha>
          )}
          {ocupado ? <Texto sec tamanho={13} estilo={{ marginTop: 12 }}>{tirar ? "Tirando a tag…" : "Pondo a tag…"}</Texto> : null}
        </ScrollView>
      </SafeAreaView>
    </Modal>
  );
}

/** Mudar a categoria de vários gastos de uma vez. Compra parcelada: a compra inteira. */
export function CategoriaEmVarios({ itens, aoFechar, aoConcluir }: { itens: ItemSelecionado[] | null; aoFechar: () => void; aoConcluir: () => void }) {
  const acoes = useAcoesRapidas();
  if (!itens) return null;
  const lista = itens;
  const qtd = lista.length === 1 ? "1 gasto" : `${lista.length} gastos`;

  function escolher(d: { categoria: string | null; pluggy: string | null; nome: string }) {
    Alert.alert("Mudar a categoria?", `${qtd} vão para “${d.nome}”.`, [
      { text: "Cancelar", style: "cancel" },
      {
        text: "Mudar",
        onPress: async () => {
          try {
            await acoes.categoriaEmVarios(lista, d.categoria, d.categoria ? null : d.pluggy);
            aoConcluir();
          } catch (e) {
            Alert.alert("Não deu para mudar todos", e instanceof Error ? e.message : String(e));
          }
        },
      },
    ]);
  }

  return (
    <SeletorCategoria
      visivel
      aoFechar={aoFechar}
      aoEscolher={escolher}
      titulo="Categoria para todos"
      texto={`Escolha a categoria de ${qtd}. Compra parcelada muda inteira.`}
    />
  );
}
