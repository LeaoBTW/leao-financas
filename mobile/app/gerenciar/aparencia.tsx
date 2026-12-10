// Aparência: cor do tema e modo (automático, claro, escuro).
import { Pressable, Switch, View } from "react-native";
import { Stack } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { Cartao, Chip, Linha, Secao, Tela, Texto } from "@/componentes/ui";
import { CORES_TEMA, montarCores, type ModoTema, useCores, useTema } from "@/tema";
import { useVibrarAoTocar } from "@/lib/vibrar";

const MODOS: { id: ModoTema; nome: string }[] = [
  { id: "auto", nome: "Automático" },
  { id: "claro", nome: "Claro" },
  { id: "escuro", nome: "Escuro" },
];

export default function Aparencia() {
  const c = useCores();
  const { cor, modo, escolherCor, escolherModo } = useTema();
  const [vibrar, setVibrar] = useVibrarAoTocar();

  return (
    <Tela bordas={[]}>
      <Stack.Screen options={{ title: "Aparência", headerShown: true }} />

      <Secao titulo="Modo" />
      <View style={{ flexDirection: "row", gap: 8, marginBottom: 6 }}>
        {MODOS.map((m) => (
          <Chip key={m.id} rotulo={m.nome} ativo={modo === m.id} onPress={() => escolherModo(m.id)} />
        ))}
      </View>
      <Texto sec tamanho={12} estilo={{ marginBottom: 12 }}>
        Automático segue o modo claro/escuro do celular.
      </Texto>

      <Secao titulo="Cor" />
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10 }}>
        {CORES_TEMA.map((t) => {
          const amostra = montarCores(t.id, c.escuro);
          const ativo = cor === t.id;
          return (
            <Pressable
              key={t.id}
              onPress={() => escolherCor(t.id)}
              style={{
                width: "31%",
                borderRadius: 14,
                borderWidth: ativo ? 2 : 1,
                borderColor: ativo ? c.primaria : c.borda,
                backgroundColor: amostra.fundo,
                padding: 10,
              }}
            >
              <View style={{ backgroundColor: amostra.superficie, borderRadius: 8, padding: 8, borderWidth: 1, borderColor: amostra.borda }}>
                <View style={{ height: 6, width: "70%", borderRadius: 3, backgroundColor: amostra.texto, opacity: 0.8 }} />
                <View style={{ height: 6, width: "45%", borderRadius: 3, backgroundColor: amostra.textoSec, marginTop: 5 }} />
                <View style={{ height: 14, borderRadius: 5, backgroundColor: amostra.primaria, marginTop: 8 }} />
              </View>
              <Linha estilo={{ justifyContent: "space-between", marginTop: 8, gap: 4 }}>
                <Texto tamanho={13} forte={ativo} cor={amostra.texto}>
                  {t.nome}
                </Texto>
                {ativo ? <Ionicons name="checkmark-circle" size={16} color={amostra.primaria} /> : null}
              </Linha>
            </Pressable>
          );
        })}
      </View>

      <Secao titulo="Toque" />
      <Cartao>
        <Linha estilo={{ justifyContent: "space-between" }}>
          <View style={{ flex: 1 }}>
            <Texto>Vibrar ao tocar</Texto>
            <Texto sec tamanho={12}>Botões, abas, filtros e o fim da sincronização.</Texto>
          </View>
          <Switch value={vibrar} onValueChange={setVibrar} trackColor={{ true: c.primaria, false: c.trilho }} thumbColor={c.superficie} />
        </Linha>
      </Cartao>

      <Secao titulo="Prévia" />
      <Cartao>
        <Texto sec tamanho={13}>Saldo em contas</Texto>
        <Texto forte tamanho={26}>R$ 1.234,56</Texto>
        <Linha estilo={{ marginTop: 8, gap: 16 }}>
          <Texto cor={c.entrada}>+ R$ 800,00</Texto>
          <Texto>− R$ 432,10</Texto>
          <Texto cor={c.primaria}>Ver todas</Texto>
        </Linha>
      </Cartao>
    </Tela>
  );
}
