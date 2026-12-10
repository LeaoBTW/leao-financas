// Compra parcelada numa lista, uma vez só: "Loja · R$ 500,00 em 3x de 166,67". Tocar abre a compra.
import { Pressable, View } from "react-native";
import { router } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { nomeDaCategoria } from "@/dados/consultas";
import type { Compra } from "@/dados/compras";
import { useTags } from "@/dados/tags";
import { usePrivacidade } from "@/contexto/Privacidade";
import { dataHora, hora } from "@/lib/formatar";
import { useCores } from "@/tema";
import { Arrastavel } from "./Arrastavel";
import { MarcaSelecao, type Selecao } from "./Selecao";
import { Linha, Texto } from "./ui";

export function LinhaCompra({ compra, soHora, fundo, selecao }: { compra: Compra; soHora?: boolean; fundo?: string; selecao?: Selecao }) {
  const c = useCores();
  const { dinheiro } = usePrivacidade();
  const ref = compra.ref;
  const minhasTags = (useTags().data ?? []).filter((g) => (ref.tags ?? []).includes(g.id));
  const detalhes = [
    soHora ? hora(compra.data) : dataHora(compra.data),
    nomeDaCategoria(ref),
    `${compra.total_parcelas}x de ${dinheiro(compra.valorParcela)}`,
  ].filter(Boolean);

  const conteudo = (
      <Pressable
        onPress={selecao?.ativa ? selecao.aoTocar : () => router.push(`/compra/${encodeURIComponent(compra.chave)}`)}
        onLongPress={selecao?.aoSegurar}
        delayLongPress={450}
      >
        <Linha estilo={{ paddingVertical: 9 }}>
          {selecao?.ativa ? (
            <MarcaSelecao marcada={selecao.marcada} />
          ) : (
          <View
            style={{
              width: 34,
              height: 34,
              borderRadius: 17,
              alignItems: "center",
              justifyContent: "center",
              backgroundColor: ref.categoria_cor ?? c.trilho,
            }}
          >
            <Ionicons name="card-outline" size={16} color={ref.categoria_cor ? "#FFFFFF" : c.texto} />
          </View>
          )}
          <View style={{ flex: 1 }}>
            <Texto tamanho={14} linhas={1}>
              {compra.descricao}
            </Texto>
            <Linha estilo={{ gap: 4 }}>
              {minhasTags.slice(0, 3).map((g) => (
                <View key={g.id} style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: g.cor ?? c.primaria }} />
              ))}
              <Texto sec tamanho={12} linhas={1} estilo={{ flex: 1 }}>
                {detalhes.join(" · ")}
              </Texto>
            </Linha>
          </View>
          <Texto forte tamanho={14}>
            −{dinheiro(compra.valorTotal)}
          </Texto>
        </Linha>
      </Pressable>
  );
  if (selecao?.ativa) return conteudo;
  return (
    <Arrastavel t={ref} compraInteira fundo={fundo}>
      {conteudo}
    </Arrastavel>
  );
}
