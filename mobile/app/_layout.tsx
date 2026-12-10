import { useEffect } from "react";
import { router, Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { PersistQueryClientProvider } from "@tanstack/react-query-persist-client";
import { deveGuardar, persister, queryClient, SETE_DIAS } from "@/lib/cache";
import { ProvedorSessao, useSessao } from "@/contexto/Sessao";
import { ProvedorNotificacoes } from "@/contexto/Notificacoes";
import { ProvedorTelaInicial } from "@/contexto/TelaInicial";
import { ProvedorPlanejamento } from "@/contexto/Planejamento";
import { AgendadorNotificacoes } from "@/componentes/AgendadorNotificacoes";
import { aoTocarNotificacao, configurarNotificacoes } from "@/lib/notificacoes";
import { registrarManterAtivo } from "@/lib/manterAtivo";
import { ProvedorPrivacidade } from "@/contexto/Privacidade";
import { ProvedorSincronizacao } from "@/contexto/Sincronizacao";
import { Bloqueio } from "@/componentes/Bloqueio";
import { ProvedorTema, useCores } from "@/tema";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { ProvedorTour } from "@/contexto/Tour";
import { AvisoAtualizacao } from "@/componentes/AvisoAtualizacao";
import { Novidades } from "@/componentes/Novidades";

configurarNotificacoes();

function Navegacao() {
  const c = useCores();
  const { estado } = useSessao();

  // Tocar numa notificação abre a tela dela (só depois de logado).
  useEffect(() => {
    if (estado !== "pronto") return;
    return aoTocarNotificacao((url) => router.push(url));
  }, [estado]);

  // Tarefa em segundo plano que evita a hibernação do Supabase (só no APK).
  useEffect(() => {
    if (estado === "pronto") void registrarManterAtivo();
  }, [estado]);

  return (
    <>
      <StatusBar style={c.escuro ? "light" : "dark"} />
      <ProvedorTour>
        <Stack
          screenOptions={{
            headerShown: false,
            contentStyle: { backgroundColor: c.fundo },
            headerStyle: { backgroundColor: c.fundo },
            headerTintColor: c.texto,
            headerShadowVisible: false,
          }}
        />
        {/* Aviso de atualização pronta (no topo, em qualquer tela) e "O que há de novo". */}
        {estado === "pronto" ? <AvisoAtualizacao /> : null}
        {estado === "pronto" ? <Novidades /> : null}
      </ProvedorTour>
      <Bloqueio />
      {estado === "pronto" ? <AgendadorNotificacoes /> : null}
    </>
  );
}

export default function Raiz() {
  return (
    // Necessário para arrastar as linhas das listas (atalho de tags e categoria).
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <ProvedorTema>
          <PersistQueryClientProvider
            client={queryClient}
            persistOptions={{ persister, maxAge: SETE_DIAS, buster: "v3" /* v3: transações com anotação e tags */, dehydrateOptions: { shouldDehydrateQuery: deveGuardar } }}
          >
            <ProvedorSessao>
              <ProvedorSincronizacao>
                <ProvedorPrivacidade>
                  <ProvedorNotificacoes>
                    <ProvedorTelaInicial>
                      <ProvedorPlanejamento>
                        <Navegacao />
                      </ProvedorPlanejamento>
                    </ProvedorTelaInicial>
                  </ProvedorNotificacoes>
                </ProvedorPrivacidade>
              </ProvedorSincronizacao>
            </ProvedorSessao>
          </PersistQueryClientProvider>
        </ProvedorTema>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
