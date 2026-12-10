// Lista de lembretes no estilo Google Agenda: cada um com a antecedência e a hora; dá para adicionar e remover.
import { useState } from "react";
import { Pressable, TextInput, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import type { Lembrete } from "@/contexto/Notificacoes";
import { descreverLembrete } from "@/lib/notificacoes";
import { useCores } from "@/tema";
import { Botao, Chip, Linha, Texto, ESCALA_MAX } from "./ui";
import { aplicarMascara, exibirMascara } from "@/lib/mascaras";

const ATALHOS: Omit<Lembrete, "id" | "hora">[] = [
  { quantidade: 0, unidade: "dias" },
  { quantidade: 1, unidade: "dias" },
  { quantidade: 3, unidade: "dias" },
  { quantidade: 1, unidade: "semanas" },
  { quantidade: 2, unidade: "semanas" },
];

function horaValida(h: string): boolean {
  const m = h.match(/^(\d{1,2}):(\d{2})$/);
  return !!m && Number(m[1]) < 24 && Number(m[2]) < 60;
}

export function EditorLembretes({ lembretes, aoMudar }: { lembretes: Lembrete[]; aoMudar: (l: Lembrete[]) => void }) {
  const c = useCores();
  const [novo, setNovo] = useState<{ quantidade: number; unidade: "dias" | "semanas"; hora: string } | null>(null);

  function adicionar() {
    if (!novo || !horaValida(novo.hora)) return;
    const [h, m] = novo.hora.split(":");
    const hora = `${h.padStart(2, "0")}:${m}`;
    const repetido = lembretes.some((l) => l.quantidade === novo.quantidade && l.unidade === novo.unidade && l.hora === hora);
    if (!repetido) {
      const lista = [...lembretes, { id: `${Date.now()}`, quantidade: novo.quantidade, unidade: novo.unidade, hora }];
      aoMudar(lista.sort((a, b) => (b.unidade === "semanas" ? b.quantidade * 7 : b.quantidade) - (a.unidade === "semanas" ? a.quantidade * 7 : a.quantidade)));
    }
    setNovo(null);
  }

  return (
    <View>
      {lembretes.map((l) => (
        <Linha key={l.id} estilo={{ paddingVertical: 6 }}>
          <Ionicons name="notifications-outline" size={16} color={c.textoSec} />
          <Texto tamanho={14} estilo={{ flex: 1 }}>{descreverLembrete(l)}</Texto>
          <Pressable onPress={() => aoMudar(lembretes.filter((x) => x.id !== l.id))} hitSlop={10}>
            <Ionicons name="close" size={18} color={c.textoSec} />
          </Pressable>
        </Linha>
      ))}
      {!lembretes.length ? <Texto sec tamanho={13} estilo={{ paddingVertical: 6 }}>Nenhum lembrete.</Texto> : null}

      {novo ? (
        <View style={{ marginTop: 8, padding: 12, borderRadius: 10, backgroundColor: c.trilho }}>
          <Texto sec tamanho={12} estilo={{ marginBottom: 6 }}>Atalhos</Texto>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6, marginBottom: 10 }}>
            {ATALHOS.map((a) => (
              <Chip
                key={`${a.quantidade}${a.unidade}`}
                rotulo={descreverLembrete({ ...a, id: "", hora: "" }).replace(" às ", "")}
                ativo={novo.quantidade === a.quantidade && novo.unidade === a.unidade}
                onPress={() => setNovo({ ...novo, ...a })}
              />
            ))}
          </View>
          <Linha estilo={{ gap: 10, marginBottom: 6 }}>
            <Pressable onPress={() => setNovo({ ...novo, quantidade: Math.max(0, novo.quantidade - 1) })} hitSlop={8}>
              <Ionicons name="remove-circle-outline" size={26} color={c.primaria} />
            </Pressable>
            <Texto forte tamanho={18}>{novo.quantidade}</Texto>
            <Pressable onPress={() => setNovo({ ...novo, quantidade: Math.min(60, novo.quantidade + 1) })} hitSlop={8}>
              <Ionicons name="add-circle-outline" size={26} color={c.primaria} />
            </Pressable>
            <Chip rotulo="dias" ativo={novo.unidade === "dias"} onPress={() => setNovo({ ...novo, unidade: "dias" })} />
            <Chip rotulo="semanas" ativo={novo.unidade === "semanas"} onPress={() => setNovo({ ...novo, unidade: "semanas" })} />
          </Linha>
          <Linha estilo={{ gap: 8 }}>
            <Texto tamanho={14}>{novo.quantidade === 0 ? "No dia, às" : "antes, às"}</Texto>
            <TextInput maxFontSizeMultiplier={ESCALA_MAX}
              value={exibirMascara("hora", novo.hora)}
              onChangeText={(hora) => setNovo({ ...novo, hora: aplicarMascara("hora", hora) })}
              keyboardType="number-pad"
              placeholder="09:00"
              placeholderTextColor={c.textoSec}
              style={{
                borderWidth: 1,
                borderColor: horaValida(novo.hora) ? c.borda : c.erro,
                borderRadius: 8,
                paddingHorizontal: 10,
                paddingVertical: 6,
                color: c.texto,
                backgroundColor: c.superficie,
                minWidth: 70,
                fontSize: 15,
              }}
            />
          </Linha>
          <Botao titulo="Adicionar lembrete" onPress={adicionar} desativado={!horaValida(novo.hora)} />
          <Botao titulo="Cancelar" tipo="secundario" onPress={() => setNovo(null)} />
        </View>
      ) : (
        <Pressable onPress={() => setNovo({ quantidade: 1, unidade: "dias", hora: "09:00" })} hitSlop={8} style={{ paddingVertical: 8 }}>
          <Linha estilo={{ gap: 6 }}>
            <Ionicons name="add" size={18} color={c.primaria} />
            <Texto tamanho={14} cor={c.primaria}>Adicionar lembrete</Texto>
          </Linha>
        </Pressable>
      )}
    </View>
  );
}
