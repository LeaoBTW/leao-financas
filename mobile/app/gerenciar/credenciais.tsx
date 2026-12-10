import { Stack } from "expo-router";
import { FormCredenciais } from "@/componentes/FormCredenciais";
import { Tela } from "@/componentes/ui";

export default function Credenciais() {
  return (
    <Tela bordas={[]}>
      <Stack.Screen options={{ title: "Credenciais da Pluggy", headerShown: true }} />
      <FormCredenciais />
    </Tela>
  );
}
