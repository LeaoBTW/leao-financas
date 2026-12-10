// Ordem da lista de categorias: alfabética ou a sua (pedido do dono, 11/10). A personalizada nunca é apagada.
import { View } from "react-native";
import { type OrdemCategorias, useOrdemCategorias } from "@/dados/arvoreCategorias";
import { Chip, Texto } from "./ui";

export function BotoesOrdem({ aoMudar }: { aoMudar?: (o: OrdemCategorias) => void }) {
  const [ordem, setOrdem] = useOrdemCategorias();
  const escolher = (o: OrdemCategorias) => {
    setOrdem(o);
    aoMudar?.(o);
  };
  return (
    <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8, marginBottom: 10 }}>
      <Texto sec tamanho={13}>Ordem:</Texto>
      <Chip rotulo="Alfabética" ativo={ordem === "alfabetica"} onPress={() => escolher("alfabetica")} />
      <Chip rotulo="Personalizada" ativo={ordem === "personalizada"} onPress={() => escolher("personalizada")} />
    </View>
  );
}
