// Ajustes › Tour pelo aplicativo: começar do início ou ir direto a uma parte.
import { Pressable, View } from "react-native";
import { Stack } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { useTour } from "@/contexto/Tour";
import { PARTES_TOUR } from "@/dados/passosTour";
import { Botao, Cartao, Linha, Secao, Tela, Texto } from "@/componentes/ui";
import { useCores } from "@/tema";

export default function TelaTour() {
  const c = useCores();
  const { iniciar } = useTour();
  return (
    <Tela bordas={[]}>
      <Stack.Screen options={{ title: "Tour pelo aplicativo", headerShown: true }} />
      <Texto sec tamanho={14} estilo={{ marginBottom: 12 }}>
        O tour passa pelas telas do app, destaca cada botão e explica o que ele faz. Use "Próximo" para seguir, "Pular esta parte" para ir à próxima ou "Sair do tour" a qualquer momento. Ele usa os seus dados de verdade e não muda nada.
      </Texto>
      <Botao titulo="Começar do início" onPress={() => iniciar(0)} />

      <Secao titulo="Ir direto a uma parte" />
      <Cartao estilo={{ paddingVertical: 4 }}>
        {PARTES_TOUR.map((p, i) => (
          <Pressable key={p.id} onPress={() => iniciar(i)}>
            <Linha estilo={{ paddingVertical: 12, borderTopWidth: i ? 1 : 0, borderTopColor: c.borda }}>
              <View style={{ flex: 1 }}>
                <Texto>{p.nome}</Texto>
                <Texto sec tamanho={12}>
                  {p.passos.length === 1 ? "1 explicação" : `${p.passos.length} explicações`}
                </Texto>
              </View>
              <Ionicons name="play-circle-outline" size={22} color={c.primaria} />
            </Linha>
          </Pressable>
        ))}
      </Cartao>
    </Tela>
  );
}
