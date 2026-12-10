// Escolher uma categoria: a lista do seu jeito (categoria › subcategorias, suas e da Pluggy, na ordem
// que você arrumou em Ajustes › Categorias), com busca. Tocar no nome escolhe; o "+" abre as de dentro
// (pedido do dono, 10/10: cada categoria em um cartão, como em Ajustes, com "N subcategorias" e o "+" à vista).
// As escondidas não aparecem. No fim, "+ Criar nova categoria" (mesmo formulário de Ajustes › Categorias).
import { useMemo, useState } from "react";
import { Modal, Pressable, ScrollView, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { type NoCategoria, ordenarAlfabetica, useArvoreCategorias, useOrdemCategorias } from "@/dados/arvoreCategorias";
import { useCores } from "@/tema";
import { NovaCategoria } from "./NovaCategoria";
import { BotoesOrdem } from "./OrdemCategorias";
import { ESCALA_MAX, Linha, Texto, Vazio } from "./ui";

export interface CategoriaEscolhida {
  categoria: string | null;
  pluggy: string | null;
  nome: string;
}

const semAcento = (t: string) => t.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");

export function SeletorCategoria({
  visivel,
  aoFechar,
  aoEscolher,
  selecionada,
  titulo = "Escolher categoria",
  texto,
  criar = true,
  soPluggy = false,
}: {
  visivel: boolean;
  aoFechar: () => void;
  aoEscolher: (c: CategoriaEscolhida) => void;
  /** Chave (p:/g:/c:) da que está valendo agora. */
  selecionada?: string | null;
  titulo?: string;
  texto?: string;
  criar?: boolean;
  /** Só as da Pluggy (ex.: orçamento por categoria da Pluggy). */
  soPluggy?: boolean;
}) {
  const c = useCores();
  const { arvore: arvorePersonalizada, carregando } = useArvoreCategorias();
  const [ordem] = useOrdemCategorias();
  const arvore = useMemo(() => (ordem === "alfabetica" ? ordenarAlfabetica(arvorePersonalizada) : arvorePersonalizada), [ordem, arvorePersonalizada]);
  const [busca, setBusca] = useState("");
  const [abertas, setAbertas] = useState<Set<string>>(new Set());
  const [criando, setCriando] = useState(false);

  const termo = semAcento(busca.trim());
  const lista = useMemo(() => {
    const vale = (n: NoCategoria) => (!n.oculta || n.chave === selecionada) && (!soPluggy || !n.sua);
    return arvore
      .map((n) => {
        const filhos = n.filhos.filter(vale);
        if (!termo) return vale(n) || filhos.length ? { n, filhos, aberta: abertas.has(n.chave), mostrar: vale(n) } : null;
        const casaPai = semAcento(n.nome).includes(termo);
        const casam = filhos.filter((f) => casaPai || semAcento(f.nome).includes(termo));
        if (!(casaPai && vale(n)) && !casam.length) return null;
        return { n, filhos: casam, aberta: true, mostrar: vale(n) };
      })
      .filter((x): x is { n: NoCategoria; filhos: NoCategoria[]; aberta: boolean; mostrar: boolean } => !!x);
  }, [arvore, termo, abertas, selecionada, soPluggy]);

  function escolher(n: NoCategoria) {
    aoEscolher({ categoria: n.categoriaId, pluggy: n.categoriaId ? null : n.pluggyId, nome: n.nome });
  }

  function alternar(chave: string) {
    setAbertas((a) => {
      const novo = new Set(a);
      if (novo.has(chave)) novo.delete(chave);
      else novo.add(chave);
      return novo;
    });
  }

  /** Botão "+" / "−" que abre e fecha as subcategorias (fica à vista para não passar despercebido). */
  const botaoAbrir = (n: NoCategoria, aberta: boolean) => (
    <Pressable onPress={() => alternar(n.chave)} hitSlop={10} style={{ paddingLeft: 10, paddingVertical: 2 }}>
      <Ionicons name={aberta ? "remove-circle-outline" : "add-circle-outline"} size={26} color={c.primaria} />
    </Pressable>
  );

  const cartao = (nivel: 0 | 1, ativo = false) => ({
    marginBottom: 6,
    marginLeft: nivel ? 22 : 0,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: ativo ? c.primaria : c.borda,
    backgroundColor: c.superficie,
    paddingVertical: 10,
    paddingHorizontal: 12,
  });

  const qtdSub = (q: number) => `${q} ${q === 1 ? "subcategoria" : "subcategorias"}`;

  const linhaNo = (n: NoCategoria, nivel: 0 | 1, extra?: { qtd: number; aberta: boolean }) => {
    const ativo = selecionada === n.chave;
    return (
      <Linha key={n.chave} estilo={cartao(nivel, ativo)}>
        <Pressable onPress={() => escolher(n)} style={{ flex: 1 }} hitSlop={6}>
          <Linha estilo={{ gap: 8 }}>
            <View style={{ width: 12, height: 12, borderRadius: 6, backgroundColor: n.cor ?? c.trilho }} />
            <View style={{ flex: 1 }}>
              <Texto tamanho={15} forte={!nivel || ativo} cor={ativo ? c.primaria : undefined} linhas={2}>
                {n.nome}
              </Texto>
              {!nivel && extra?.qtd ? <Texto sec tamanho={12}>{qtdSub(extra.qtd)}</Texto> : null}
            </View>
            {ativo ? <Ionicons name="checkmark" size={18} color={c.primaria} /> : null}
          </Linha>
        </Pressable>
        {extra?.qtd ? botaoAbrir(n, extra.aberta) : null}
      </Linha>
    );
  };

  return (
    <Modal visible={visivel} animationType="slide" onRequestClose={aoFechar}>
      <SafeAreaView style={{ flex: 1, backgroundColor: c.fundo }}>
        <Linha estilo={{ justifyContent: "space-between", paddingHorizontal: 16, paddingTop: 12, paddingBottom: 8 }}>
          <Texto forte tamanho={18}>{titulo}</Texto>
          <Pressable onPress={aoFechar} hitSlop={10}>
            <Ionicons name="close" size={24} color={c.textoSec} />
          </Pressable>
        </Linha>
        <Texto sec tamanho={13} estilo={{ paddingHorizontal: 16, marginBottom: 10 }}>
          {texto ?? "Toque no nome para escolher. Toque no + para ver as subcategorias de dentro."}
        </Texto>
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            gap: 8,
            borderWidth: 1,
            borderColor: c.borda,
            backgroundColor: c.superficie,
            borderRadius: 10,
            paddingHorizontal: 12,
            marginHorizontal: 16,
            marginBottom: 8,
          }}
        >
          <Ionicons name="search" size={18} color={c.textoSec} />
          <TextInput maxFontSizeMultiplier={ESCALA_MAX}
            value={busca}
            onChangeText={setBusca}
            placeholder="Buscar categoria"
            placeholderTextColor={c.textoSec}
            style={{ flex: 1, paddingVertical: 10, color: c.texto, fontSize: 15 }}
            autoCorrect={false}
          />
        </View>

        <ScrollView contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 40 }} keyboardShouldPersistTaps="handled">
          <BotoesOrdem />
          <View style={{ marginTop: 4 }}>
            {lista.map(({ n, filhos, aberta, mostrar }) => (
              <View key={n.chave}>
                {mostrar ? (
                  linhaNo(n, 0, { qtd: filhos.length, aberta })
                ) : (
                  // Escondida, mas com subcategorias à vista: o nome só abre.
                  <Pressable onPress={() => alternar(n.chave)}>
                    <Linha estilo={cartao(0)}>
                      <View style={{ flex: 1 }}>
                        <Texto sec forte tamanho={15}>{n.nome}</Texto>
                        <Texto sec tamanho={12}>{qtdSub(filhos.length)}</Texto>
                      </View>
                      {botaoAbrir(n, aberta)}
                    </Linha>
                  </Pressable>
                )}
                {aberta ? filhos.map((f) => linhaNo(f, 1)) : null}
              </View>
            ))}
          </View>
          {!lista.length ? <Vazio>{carregando ? "Carregando…" : "Nenhuma categoria encontrada."}</Vazio> : null}

          {criar ? (
            <>
              <Pressable onPress={() => setCriando((v) => !v)} hitSlop={8} style={{ marginTop: 14, alignSelf: "flex-start" }}>
                <Texto tamanho={14} cor={c.primaria}>
                  {criando ? "Fechar" : "+ Criar nova categoria"}
                </Texto>
              </Pressable>
              {criando ? (
                <View style={{ marginTop: 10, padding: 14, borderRadius: 12, borderWidth: 1, borderColor: c.borda, backgroundColor: c.superficie }}>
                  <NovaCategoria
                    aoCriar={(cat) => {
                      setCriando(false);
                      aoEscolher({ categoria: cat.id, pluggy: null, nome: cat.nome });
                    }}
                    aoUsarExistente={(cat) => {
                      setCriando(false);
                      aoEscolher(cat);
                    }}
                  />
                </View>
              ) : null}
            </>
          ) : null}
        </ScrollView>
      </SafeAreaView>
    </Modal>
  );
}

/** Chave (p:/g:/c:) da categoria que está valendo numa transação. */
export function chaveDaTransacao(t: {
  categoria_propria_id: string | null;
  pluggy_categoria_id: string | null;
  pluggy_grupo_id: string | null;
  grupo_chave?: string | null;
}): string | null {
  if (t.categoria_propria_id) return `p:${t.categoria_propria_id}`;
  if (!t.pluggy_categoria_id) return null;
  // A própria categoria é um grupo (inclui as do meio da Pluggy que têm subcategorias, ex.: Serviços automotivos).
  if (t.grupo_chave === `g:${t.pluggy_categoria_id}`) return t.grupo_chave;
  return t.pluggy_categoria_id === t.pluggy_grupo_id ? `g:${t.pluggy_categoria_id}` : `c:${t.pluggy_categoria_id}`;
}
