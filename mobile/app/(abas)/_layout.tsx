import { Redirect, Tabs } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { useSessao } from "@/contexto/Sessao";
import { Carregando } from "@/componentes/ui";
import { useCores } from "@/tema";
import { vibrar } from "@/lib/vibrar";

type NomeIcone = keyof typeof Ionicons.glyphMap;

function icone(nome: NomeIcone) {
  return ({ color, size }: { color: string; size: number }) => <Ionicons name={nome} size={size} color={color} />;
}

export default function Abas() {
  const { estado } = useSessao();
  const c = useCores();
  // Porta de entrada do app: manda para a tela certa conforme o estado de acesso.
  if (estado === "carregando") return <Carregando />;
  if (estado === "sem-projeto") return <Redirect href="/configurar-projeto" />;
  if (estado === "sem-sessao") return <Redirect href="/login" />;
  if (estado === "configurando") return <Redirect href="/configuracao" />;

  return (
    <Tabs
        screenListeners={{ tabPress: () => vibrar.selecao() }}
        screenOptions={{
          headerShown: false,
          tabBarActiveTintColor: c.primaria,
          tabBarInactiveTintColor: c.textoSec,
          tabBarStyle: { backgroundColor: c.superficie, borderTopColor: c.borda },
          tabBarLabelStyle: { fontSize: 10 },
          // Seis abas: com a letra grande do celular, "Transações" não cabia; os ícones continuam.
          tabBarAllowFontScaling: false,
          sceneStyle: { backgroundColor: c.fundo },
        }}
      >
        <Tabs.Screen name="index" options={{ title: "Início", tabBarIcon: icone("home-outline") }} />
        <Tabs.Screen name="transacoes" options={{ title: "Transações", tabBarIcon: icone("list-outline") }} />
        <Tabs.Screen name="analise" options={{ title: "Análise", tabBarIcon: icone("pie-chart-outline") }} />
        <Tabs.Screen name="cartoes" options={{ title: "Cartões", tabBarIcon: icone("card-outline") }} />
        <Tabs.Screen name="investimentos" options={{ title: "Investir", tabBarIcon: icone("trending-up-outline") }} />
        <Tabs.Screen name="ajustes" options={{ title: "Ajustes", tabBarIcon: icone("settings-outline") }} />
    </Tabs>
  );
}
