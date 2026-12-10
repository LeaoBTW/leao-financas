// Ícone de copiar (expo-clipboard): CPF/CNPJ, conta, chave/identificador do Pix, linha digitável.
// Mostra "Copiado" por 2 segundos e dá uma vibração de confirmação.
import { useEffect, useState } from "react";
import { Pressable } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import * as Clipboard from "expo-clipboard";
import { vibrar } from "@/lib/vibrar";
import { useCores } from "@/tema";
import { Texto } from "./ui";

export function BotaoCopiar({ texto }: { texto: string }) {
  const c = useCores();
  const [copiado, setCopiado] = useState(false);
  useEffect(() => {
    if (!copiado) return;
    const t = setTimeout(() => setCopiado(false), 2000);
    return () => clearTimeout(t);
  }, [copiado]);

  return (
    <Pressable
      hitSlop={10}
      accessibilityLabel="Copiar"
      onPress={() => {
        Clipboard.setStringAsync(texto)
          .then(() => {
            vibrar.sucesso();
            setCopiado(true);
          })
          .catch(() => vibrar.erro());
      }}
      style={{ flexDirection: "row", alignItems: "center", gap: 4, marginLeft: 8 }}
    >
      {copiado ? (
        <Texto tamanho={11} cor={c.entrada}>Copiado</Texto>
      ) : (
        <Ionicons name="copy-outline" size={16} color={c.textoSec} />
      )}
    </Pressable>
  );
}
