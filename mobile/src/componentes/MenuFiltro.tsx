// Filtro recolhido: um botão com o nome do filtro (e a escolha atual); ao tocar, abre as opções.
import { useState } from "react";
import { Modal, Pressable, ScrollView, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { useCores } from "@/tema";
import { Linha, Texto } from "./ui";

export interface OpcaoFiltro<T extends string> {
  valor: T;
  rotulo: string;
}

export function MenuFiltro<T extends string>({
  titulo,
  opcoes,
  valor,
  padrao,
  aoEscolher,
}: {
  titulo: string;
  opcoes: OpcaoFiltro<T>[];
  valor: T;
  padrao: T;
  aoEscolher: (v: T) => void;
}) {
  const c = useCores();
  const [aberto, setAberto] = useState(false);
  const ativo = valor !== padrao;
  const escolhida = opcoes.find((o) => o.valor === valor);

  return (
    <>
      <Pressable
        onPress={() => setAberto(true)}
        style={{
          flexDirection: "row",
          alignItems: "center",
          gap: 4,
          borderWidth: 1,
          borderRadius: 999,
          paddingHorizontal: 12,
          paddingVertical: 7,
          borderColor: ativo ? c.primaria : c.borda,
          backgroundColor: ativo ? c.primaria : c.superficie,
          maxWidth: 200,
        }}
      >
        <Texto tamanho={14} linhas={1} cor={ativo ? c.primariaTexto : c.texto} forte={ativo}>
          {ativo && escolhida ? escolhida.rotulo : titulo}
        </Texto>
        <Ionicons name="chevron-down" size={14} color={ativo ? c.primariaTexto : c.textoSec} />
      </Pressable>

      <Modal visible={aberto} transparent animationType="slide" onRequestClose={() => setAberto(false)}>
        <Pressable style={{ flex: 1, backgroundColor: "rgba(0,0,0,0.4)" }} onPress={() => setAberto(false)} />
        <SafeAreaView edges={["bottom"]} style={{ backgroundColor: c.superficie, borderTopLeftRadius: 18, borderTopRightRadius: 18, maxHeight: "70%" }}>
          <Linha estilo={{ justifyContent: "space-between", paddingHorizontal: 20, paddingTop: 18, paddingBottom: 8 }}>
            <Texto forte tamanho={17}>{titulo}</Texto>
            <Pressable onPress={() => setAberto(false)} hitSlop={10}>
              <Ionicons name="close" size={22} color={c.textoSec} />
            </Pressable>
          </Linha>
          <ScrollView contentContainerStyle={{ paddingBottom: 16 }}>
            {opcoes.map((o) => {
              const sel = o.valor === valor;
              return (
                <Pressable
                  key={o.valor}
                  onPress={() => {
                    aoEscolher(o.valor);
                    setAberto(false);
                  }}
                >
                  <Linha estilo={{ paddingHorizontal: 20, paddingVertical: 14, justifyContent: "space-between" }}>
                    <Texto tamanho={15} forte={sel} cor={sel ? c.primaria : undefined}>
                      {o.rotulo}
                    </Texto>
                    {sel ? <Ionicons name="checkmark" size={18} color={c.primaria} /> : null}
                  </Linha>
                  <View style={{ height: 1, backgroundColor: c.borda, marginLeft: 20 }} />
                </Pressable>
              );
            })}
          </ScrollView>
        </SafeAreaView>
      </Modal>
    </>
  );
}

/**
 * Filtro com várias escolhas (ex.: categorias). Nada marcado = "todas" (rotuloTodas).
 * Cada toque marca/desmarca; "Pronto" fecha.
 */
export function MenuFiltroMulti({
  titulo,
  opcoes,
  valores,
  rotuloTodas,
  aoMudar,
}: {
  titulo: string;
  opcoes: OpcaoFiltro<string>[];
  valores: string[];
  rotuloTodas: string;
  aoMudar: (v: string[]) => void;
}) {
  const c = useCores();
  const [aberto, setAberto] = useState(false);
  const ativo = valores.length > 0;
  const nomes = opcoes.filter((o) => valores.includes(o.valor)).map((o) => o.rotulo.replace(/ · \d+$/, ""));
  const resumo = !ativo ? titulo : nomes.length === 1 ? nomes[0] : `${titulo}: ${valores.length}`;

  function alternar(v: string) {
    aoMudar(valores.includes(v) ? valores.filter((x) => x !== v) : [...valores, v]);
  }

  return (
    <>
      <Pressable
        onPress={() => setAberto(true)}
        style={{
          flexDirection: "row",
          alignItems: "center",
          gap: 4,
          borderWidth: 1,
          borderRadius: 999,
          paddingHorizontal: 12,
          paddingVertical: 7,
          borderColor: ativo ? c.primaria : c.borda,
          backgroundColor: ativo ? c.primaria : c.superficie,
          maxWidth: 200,
        }}
      >
        <Texto tamanho={14} linhas={1} cor={ativo ? c.primariaTexto : c.texto} forte={ativo}>
          {resumo}
        </Texto>
        <Ionicons name="chevron-down" size={14} color={ativo ? c.primariaTexto : c.textoSec} />
      </Pressable>

      <Modal visible={aberto} transparent animationType="slide" onRequestClose={() => setAberto(false)}>
        <Pressable style={{ flex: 1, backgroundColor: "rgba(0,0,0,0.4)" }} onPress={() => setAberto(false)} />
        <SafeAreaView edges={["bottom"]} style={{ backgroundColor: c.superficie, borderTopLeftRadius: 18, borderTopRightRadius: 18, maxHeight: "75%" }}>
          <Linha estilo={{ justifyContent: "space-between", paddingHorizontal: 20, paddingTop: 18, paddingBottom: 8 }}>
            <Texto forte tamanho={17}>{titulo}</Texto>
            <Pressable onPress={() => setAberto(false)} hitSlop={10}>
              <Texto forte tamanho={15} cor={c.primaria}>
                Pronto
              </Texto>
            </Pressable>
          </Linha>
          <ScrollView contentContainerStyle={{ paddingBottom: 16 }}>
            {[{ valor: "", rotulo: rotuloTodas }, ...opcoes].map((o) => {
              const sel = o.valor ? valores.includes(o.valor) : !ativo;
              return (
                <Pressable key={o.valor || "__todas"} onPress={() => (o.valor ? alternar(o.valor) : aoMudar([]))}>
                  <Linha estilo={{ paddingHorizontal: 20, paddingVertical: 14, justifyContent: "space-between" }}>
                    <Texto tamanho={15} forte={sel} cor={sel ? c.primaria : undefined} estilo={{ flex: 1 }}>
                      {o.rotulo}
                    </Texto>
                    <Ionicons name={sel ? "checkbox" : "square-outline"} size={20} color={sel ? c.primaria : c.textoSec} />
                  </Linha>
                  <View style={{ height: 1, backgroundColor: c.borda, marginLeft: 20 }} />
                </Pressable>
              );
            })}
          </ScrollView>
        </SafeAreaView>
      </Modal>
    </>
  );
}
