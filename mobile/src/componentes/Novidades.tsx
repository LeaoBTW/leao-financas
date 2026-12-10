// Balão "O que há de novo" (textos em src/dados/novidades.ts). Mostra todas as entradas mais novas que
// a última vista neste celular, juntas (quem pulou uma atualização vê as duas). Quem ainda não viu o
// tour não recebe o balão: o tour (que abre sozinho) já mostra tudo.
import { useEffect, useState } from "react";
import { Modal, ScrollView, View } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { Ionicons } from "@expo/vector-icons";
import { useTour } from "@/contexto/Tour";
import { type Novidade, NOVIDADES } from "@/dados/novidades";
import { useBloqueado } from "@/lib/bloqueio";
import { useCores } from "@/tema";
import { Botao, Linha, Texto } from "./ui";

const CHAVE = "novidades_vistas_v1";
const CHAVE_TOUR = "tour_visto_v1";

export function Novidades() {
  const c = useCores();
  const { ativo: tourAtivo } = useTour();
  const bloqueado = useBloqueado();
  const [pendentes, setPendentes] = useState<Novidade[]>([]);
  const maisNova = NOVIDADES[0]?.id ?? "";

  useEffect(() => {
    let cancelado = false;
    // Espera o Início carregar (e o tour decidir se abre sozinho).
    const t = setTimeout(async () => {
      try {
        const [vistas, tour] = await Promise.all([AsyncStorage.getItem(CHAVE), AsyncStorage.getItem(CHAVE_TOUR)]);
        if (cancelado || !maisNova || vistas === maisNova) return;
        if (!tour) {
          await AsyncStorage.setItem(CHAVE, maisNova); // o tour vai mostrar tudo
          return;
        }
        // As mais novas que a última vista (sem registro: só a mais nova).
        const i = vistas ? NOVIDADES.findIndex((n) => n.id === vistas) : 1;
        setPendentes(NOVIDADES.slice(0, i < 0 ? 1 : i));
      } catch {
        // sem armazenamento: não mostra
      }
    }, 4000);
    return () => {
      cancelado = true;
      clearTimeout(t);
    };
  }, []);

  function fechar() {
    setPendentes([]);
    AsyncStorage.setItem(CHAVE, maisNova).catch(() => undefined);
  }

  if (!pendentes.length || tourAtivo || bloqueado) return null;
  return (
    <Modal visible transparent animationType="fade" onRequestClose={fechar}>
      <View style={{ flex: 1, backgroundColor: "rgba(0,0,0,0.55)", justifyContent: "center", padding: 20 }}>
        <View style={{ backgroundColor: c.superficie, borderRadius: 16, padding: 18, borderWidth: 1, borderColor: c.borda }}>
          <Linha estilo={{ gap: 8, marginBottom: 10 }}>
            <Ionicons name="sparkles-outline" size={22} color={c.primaria} />
            <Texto forte tamanho={18}>O que há de novo</Texto>
          </Linha>
          <ScrollView style={{ maxHeight: 420 }}>
            {pendentes.map((n) => (
              <View key={n.id} style={{ marginBottom: 6 }}>
                {pendentes.length > 1 ? (
                  <Texto sec forte tamanho={12} estilo={{ marginBottom: 4 }}>
                    {n.data}
                  </Texto>
                ) : null}
                {n.itens.map((t) => (
                  <Texto key={t} tamanho={14} estilo={{ marginBottom: 8, lineHeight: 20 }}>
                    • {t}
                  </Texto>
                ))}
              </View>
            ))}
          </ScrollView>
          <View style={{ height: 6 }} />
          <Botao titulo="Entendi" onPress={fechar} />
        </View>
      </View>
    </Modal>
  );
}
