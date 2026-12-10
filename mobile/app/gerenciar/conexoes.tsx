import { Stack } from "expo-router";
import { GerenciarConexoes } from "@/componentes/GerenciarConexoes";
import { Tela, Texto } from "@/componentes/ui";

export default function Conexoes() {
  return (
    <Tela bordas={[]}>
      <Stack.Screen options={{ title: "Conexões", headerShown: true }} />
      <Texto sec estilo={{ marginBottom: 16 }}>
        Contas novas entram na próxima sincronização. O apelido substitui o nome do banco no app.
      </Texto>
      <GerenciarConexoes />
    </Tela>
  );
}
