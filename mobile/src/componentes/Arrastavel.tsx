// Atalho na lista: arrastar para a direita = tags, para a esquerda = categoria. Tocar continua abrindo
// a transação. Compra parcelada pergunta "só esta parcela ou todas"; a linha da compra inteira vale para todas.
import { type ReactNode, useRef, useState } from "react";
import { View } from "react-native";
import ReanimatedSwipeable, { type SwipeableMethods, SwipeDirection } from "react-native-gesture-handler/ReanimatedSwipeable";
import { Ionicons } from "@expo/vector-icons";
import type { Transacao } from "@/dados/consultas";
import { vibrar } from "@/lib/vibrar";
import { useCores } from "@/tema";
import { type Alvo, EscolherCategoria, EscolherTags, perguntarAlvo } from "./EscolhaRapida";
import { Texto } from "./ui";

function Acao({ icone, texto, cor, lado }: { icone: keyof typeof Ionicons.glyphMap; texto: string; cor: string; lado: "esquerda" | "direita" }) {
  return (
    <View
      style={{
        width: 96,
        backgroundColor: cor,
        alignItems: "center",
        justifyContent: "center",
        borderRadius: 10,
        marginVertical: 3,
        [lado === "esquerda" ? "marginRight" : "marginLeft"]: 6,
      }}
    >
      <Ionicons name={icone} size={18} color="#FFFFFF" />
      <Texto tamanho={12} cor="#FFFFFF" forte>{texto}</Texto>
    </View>
  );
}

/** `fundo`: cor atrás da linha (padrão: a do cartão; na lista de Transações, a do fundo da tela). */
export function Arrastavel({ t, compraInteira, fundo, children }: { t: Transacao; compraInteira?: boolean; fundo?: string; children: ReactNode }) {
  const c = useCores();
  const ref = useRef<SwipeableMethods>(null);
  const [escolha, setEscolha] = useState<{ tipo: "tags" | "categoria"; alvo: Alvo } | null>(null);

  function aoAbrir(direcao: SwipeDirection) {
    ref.current?.close();
    vibrar.selecao();
    const tipo = direcao === SwipeDirection.RIGHT ? "tags" : "categoria";
    if (compraInteira) return setEscolha({ tipo, alvo: { t, todas: true } });
    perguntarAlvo(t, tipo === "tags" ? "Tags" : "Categoria", (alvo) => setEscolha({ tipo, alvo }));
  }

  return (
    <>
      <ReanimatedSwipeable
        ref={ref}
        friction={1.6}
        leftThreshold={70}
        rightThreshold={70}
        overshootLeft={false}
        overshootRight={false}
        renderLeftActions={() => <Acao icone="pricetags-outline" texto="Tags" cor={c.primaria} lado="esquerda" />}
        renderRightActions={() => <Acao icone="folder-open-outline" texto="Categoria" cor={c.alerta} lado="direita" />}
        onSwipeableOpen={aoAbrir}
      >
        <View style={{ backgroundColor: fundo ?? c.superficie }}>{children}</View>
      </ReanimatedSwipeable>
      {escolha?.tipo === "tags" ? <EscolherTags alvo={escolha.alvo} aoFechar={() => setEscolha(null)} /> : null}
      {escolha?.tipo === "categoria" ? <EscolherCategoria alvo={escolha.alvo} aoFechar={() => setEscolha(null)} /> : null}
    </>
  );
}
