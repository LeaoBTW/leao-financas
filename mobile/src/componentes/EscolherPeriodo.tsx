// Janela de confirmação antes de buscar o histórico de novo: 12 meses, a partir de uma data ou N anos.
import { useState } from "react";
import { Modal, Pressable, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import type { PeriodoSync } from "@/lib/api";
import { lerDataHora, paraCampoData } from "@/lib/formatar";
import { useCores } from "@/tema";
import { Aviso, Botao, Campo, Linha, Texto } from "./ui";

type Modo = "12m" | "data" | "anos";

function iso(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function Opcao({ ativo, titulo, sub, onPress }: { ativo: boolean; titulo: string; sub: string; onPress: () => void }) {
  const c = useCores();
  return (
    <Pressable onPress={onPress}>
      <Linha estilo={{ paddingVertical: 10, alignItems: "flex-start" }}>
        <Ionicons name={ativo ? "radio-button-on" : "radio-button-off"} size={20} color={ativo ? c.primaria : c.textoSec} />
        <View style={{ flex: 1 }}>
          <Texto forte={ativo}>{titulo}</Texto>
          <Texto sec tamanho={12}>{sub}</Texto>
        </View>
      </Linha>
    </Pressable>
  );
}

export function EscolherPeriodo({
  visivel,
  aoFechar,
  aoConfirmar,
}: {
  visivel: boolean;
  aoFechar: () => void;
  aoConfirmar: (p: PeriodoSync) => void;
}) {
  const c = useCores();
  const hoje = new Date();
  const [modo, setModo] = useState<Modo>("12m");
  const [data, setData] = useState(() => paraCampoData(new Date(hoje.getFullYear() - 1, 0, 1)));
  const [anos, setAnos] = useState(2);
  const [erro, setErro] = useState<string | null>(null);

  function confirmar() {
    setErro(null);
    if (modo === "12m") return aoConfirmar({ completo: true });
    if (modo === "anos") return aoConfirmar({ desde: iso(new Date(hoje.getFullYear() - anos, hoje.getMonth(), hoje.getDate())) });
    const d = lerDataHora(data, "12:00");
    if (!d) return setErro("Data inválida. Use dd/mm/aaaa.");
    if (d.getTime() > hoje.getTime()) return setErro("A data precisa ser no passado.");
    if (d.getFullYear() < 2000) return setErro("Use uma data a partir de 2000.");
    aoConfirmar({ desde: iso(d) });
  }

  return (
    <Modal visible={visivel} transparent animationType="slide" onRequestClose={aoFechar}>
      <Pressable style={{ flex: 1, backgroundColor: "rgba(0,0,0,0.4)" }} onPress={aoFechar} />
      <SafeAreaView edges={["bottom"]} style={{ backgroundColor: c.superficie, borderTopLeftRadius: 18, borderTopRightRadius: 18, padding: 20 }}>
        <Texto forte tamanho={18}>Buscar o histórico de novo?</Texto>
        <Texto sec tamanho={13} estilo={{ marginTop: 4, marginBottom: 8 }}>
          Baixa outra vez as transações do período. Nada se perde: o que mudou no banco é atualizado e suas categorias continuam.
        </Texto>

        <Opcao ativo={modo === "12m"} titulo="Últimos 12 meses" sub="O padrão; cobre o que o Open Finance costuma guardar" onPress={() => setModo("12m")} />
        <Opcao ativo={modo === "data"} titulo="A partir de uma data" sub="Escolha o dia de início" onPress={() => setModo("data")} />
        {modo === "data" ? (
          <View style={{ paddingLeft: 32 }}>
            <Campo rotulo="Data de início" value={data} onChangeText={setData} placeholder="dd/mm/aaaa" mascara="data" />
          </View>
        ) : null}
        <Opcao ativo={modo === "anos"} titulo="Por anos" sub={`Últimos ${anos} ${anos === 1 ? "ano" : "anos"}`} onPress={() => setModo("anos")} />
        {modo === "anos" ? (
          <Linha estilo={{ paddingLeft: 32, marginBottom: 8, gap: 18 }}>
            <Pressable onPress={() => setAnos((n) => Math.max(1, n - 1))} hitSlop={10}>
              <Ionicons name="remove-circle-outline" size={30} color={c.primaria} />
            </Pressable>
            <Texto forte tamanho={20}>{anos}</Texto>
            <Pressable onPress={() => setAnos((n) => Math.min(10, n + 1))} hitSlop={10}>
              <Ionicons name="add-circle-outline" size={30} color={c.primaria} />
            </Pressable>
          </Linha>
        ) : null}

        {modo !== "12m" ? (
          <Texto sec tamanho={12} estilo={{ marginTop: 4, marginBottom: 6 }}>
            Pedir mais do que o banco guarda não dá erro: vem o que existir, e o app avisa a partir de quando chegou. Pode demorar alguns minutos.
          </Texto>
        ) : null}
        {erro ? <Aviso>{erro}</Aviso> : null}

        <Botao titulo="Buscar" onPress={confirmar} />
        <Botao titulo="Cancelar" tipo="secundario" onPress={aoFechar} />
      </SafeAreaView>
    </Modal>
  );
}
