// Aviso no topo, em qualquer tela, quando uma versão nova do app já foi baixada da nuvem (EAS Update):
// "Reiniciar agora" aplica na hora; "Depois" esconde (ela entra sozinha na próxima vez que o app abrir).
// Não aparece por cima do tour nem do bloqueio. No Expo Go e em desenvolvimento não aparece.
import { useState } from "react";
import { Pressable, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { useTour } from "@/contexto/Tour";
import { useBloqueado } from "@/lib/bloqueio";
import { useCores } from "@/tema";
import { Linha, Texto } from "./ui";

type ModuloUpdates = {
  isEnabled: boolean;
  useUpdates(): { isUpdatePending: boolean; downloadedUpdate?: { updateId?: string } };
  reloadAsync(): Promise<void>;
};

function carregar(): ModuloUpdates | null {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const m = require("expo-updates") as ModuloUpdates;
    return m.isEnabled ? m : null;
  } catch {
    return null; // biblioteca ainda não instalada
  }
}

const Updates = carregar();

function Aviso({ m }: { m: ModuloUpdates }) {
  const c = useCores();
  const margens = useSafeAreaInsets();
  const { ativo: tourAtivo } = useTour();
  const bloqueado = useBloqueado();
  const { isUpdatePending, downloadedUpdate } = m.useUpdates();
  const [dispensada, setDispensada] = useState<string | null>(null);
  const [reiniciando, setReiniciando] = useState(false);
  const id = downloadedUpdate?.updateId ?? "pendente";
  if (!isUpdatePending || dispensada === id || tourAtivo || bloqueado) return null;

  return (
    <View style={{ position: "absolute", top: margens.top + 6, left: 12, right: 12, zIndex: 50 }} pointerEvents="box-none">
      <View
        style={{
          backgroundColor: c.superficie,
          borderColor: c.primaria,
          borderWidth: 1,
          borderRadius: 14,
          padding: 12,
          shadowColor: "#000",
          shadowOpacity: 0.2,
          shadowRadius: 8,
          shadowOffset: { width: 0, height: 3 },
          elevation: 6,
        }}
      >
        <Linha estilo={{ gap: 10, alignItems: "flex-start" }}>
          <Ionicons name="sparkles-outline" size={20} color={c.primaria} />
          <View style={{ flex: 1 }}>
            <Texto forte tamanho={14}>Atualização do app pronta</Texto>
            <Texto sec tamanho={12}>
              {reiniciando ? "Reiniciando…" : "Reinicie para usar a versão nova. Se preferir, ela entra sozinha na próxima vez que o app abrir."}
            </Texto>
          </View>
        </Linha>
        {reiniciando ? null : (
          <Linha estilo={{ justifyContent: "flex-end", gap: 20, marginTop: 8 }}>
            <Pressable onPress={() => setDispensada(id)} hitSlop={10}>
              <Texto sec tamanho={14}>Depois</Texto>
            </Pressable>
            <Pressable
              hitSlop={10}
              onPress={() => {
                setReiniciando(true);
                m.reloadAsync().catch(() => setReiniciando(false));
              }}
            >
              <Texto forte tamanho={14} cor={c.primaria}>Reiniciar agora</Texto>
            </Pressable>
          </Linha>
        )}
      </View>
    </View>
  );
}

export function AvisoAtualizacao() {
  return Updates ? <Aviso m={Updates} /> : null;
}
