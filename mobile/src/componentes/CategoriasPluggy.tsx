// Lista completa das categorias automáticas da Pluggy (grupos e subcategorias), com busca.
// Com "aoEscolher" serve para corrigir uma transação ou montar uma regra; sem ele, só para consultar.
// "topo" mostra algo antes das categorias da Pluggy (ex.: as suas categorias, em Classificar gastos).
import { type ReactNode, useMemo, useState } from "react";
import { Modal, Pressable, ScrollView, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { type CategoriaPluggy, useCategoriasPluggy } from "@/dados/consultas";
import { useCores } from "@/tema";
import { Linha, Texto, Vazio, ESCALA_MAX } from "./ui";

export function semAcento(t: string): string {
  return t.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
}

export function CategoriasPluggy({
  visivel,
  aoFechar,
  aoEscolher,
  selecionada,
  titulo = "Categorias da Pluggy",
  texto,
  topo,
}: {
  visivel: boolean;
  aoFechar: () => void;
  aoEscolher?: (c: CategoriaPluggy) => void;
  selecionada?: string | null;
  titulo?: string;
  texto?: string;
  /** Recebe a busca (sem acento, minúscula) para filtrar junto. */
  topo?: (busca: string) => ReactNode;
}) {
  const c = useCores();
  const categorias = useCategoriasPluggy();
  const [busca, setBusca] = useState("");

  const grupos = useMemo(() => {
    const termo = semAcento(busca.trim());
    const lista = (categorias.data ?? []).filter(
      (x) => !termo || semAcento(x.nome).includes(termo) || semAcento(x.grupoNome).includes(termo),
    );
    const mapa = new Map<string, { nome: string; itens: CategoriaPluggy[] }>();
    for (const x of lista) {
      const g = mapa.get(x.grupoId) ?? { nome: x.grupoNome, itens: [] };
      g.itens.push(x);
      mapa.set(x.grupoId, g);
    }
    return [...mapa.entries()];
  }, [categorias.data, busca]);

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
          {texto ??
            (aoEscolher
            ? "Toque na categoria certa. Vale também para orçamentos e para a análise por categoria."
            : "São as categorias que a Pluggy usa para classificar sozinha. Para corrigir uma transação, abra ela e toque em Alterar.")}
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
          {topo ? topo(semAcento(busca.trim())) : null}
          {topo && grupos.length ? (
            <Texto sec tamanho={13} estilo={{ marginTop: 18 }}>Categorias automáticas da Pluggy</Texto>
          ) : null}
          {grupos.map(([id, g]) => (
            <View key={id} style={{ marginTop: 14 }}>
              <Texto sec forte tamanho={12} estilo={{ textTransform: "uppercase", letterSpacing: 0.5, marginBottom: 4 }}>
                {g.nome}
              </Texto>
              <View style={{ backgroundColor: c.superficie, borderRadius: 12, borderWidth: 1, borderColor: c.borda }}>
                {g.itens.map((x, i) => {
                  const ativo = selecionada === x.id;
                  return (
                    <Pressable
                      key={x.id}
                      disabled={!aoEscolher}
                      onPress={() => aoEscolher?.(x)}
                      style={{ borderTopWidth: i ? 1 : 0, borderTopColor: c.borda }}
                    >
                      <Linha estilo={{ paddingVertical: 11, paddingHorizontal: 14 }}>
                        <Texto tamanho={15} forte={x.ehGrupo || ativo} cor={ativo ? c.primaria : undefined} estilo={{ flex: 1 }}>
                          {x.ehGrupo ? `${x.nome} (geral)` : x.nome}
                        </Texto>
                        {ativo ? <Ionicons name="checkmark" size={18} color={c.primaria} /> : null}
                      </Linha>
                    </Pressable>
                  );
                })}
              </View>
            </View>
          ))}
          {!grupos.length ? <Vazio>{categorias.isLoading ? "Carregando…" : "Nenhuma categoria encontrada."}</Vazio> : null}
        </ScrollView>
      </SafeAreaView>
    </Modal>
  );
}
