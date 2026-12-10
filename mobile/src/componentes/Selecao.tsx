// Selecionar vários gastos na lista de Transações (pedido do dono, 09/10): segurar uma linha começa,
// tocar marca ou desmarca. Fora da seleção, a linha funciona como sempre.
import { View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useCores } from "@/tema";

export interface Selecao {
  ativa: boolean;
  marcada: boolean;
  aoTocar: () => void;
  aoSegurar: () => void;
}

/** Bolinha de marcar, no lugar do ícone da linha. */
export function MarcaSelecao({ marcada }: { marcada: boolean }) {
  const c = useCores();
  return (
    <View style={{ width: 34, height: 34, alignItems: "center", justifyContent: "center" }}>
      <Ionicons name={marcada ? "checkmark-circle" : "ellipse-outline"} size={26} color={marcada ? c.primaria : c.textoSec} />
    </View>
  );
}
