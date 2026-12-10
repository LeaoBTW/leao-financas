// Revisão dos candidatos a gasto fixo, um cartão por vez:
// arrastar para a direita = é fixo; para a esquerda = não é. Dá para desfazer o último.
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Animated, PanResponder, Pressable, ScrollView, View, useWindowDimensions } from "react-native";
import { router, Stack } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { useQueryClient } from "@tanstack/react-query";
import { usePrivacidade } from "@/contexto/Privacidade";
import { apagarFixo, type Candidato, decidirFixo, useResumoFixos } from "@/dados/fixos";
import { diaMes } from "@/lib/formatar";
import { BarrasMeses } from "@/componentes/Fixos";
import { Aviso, Botao, Carregando, Linha, Tela, Texto } from "@/componentes/ui";
import { useCores } from "@/tema";

type Decisao = "fixo" | "ignorado" | "pular";
const LIMITE = 110;

function ConteudoCartao({ k }: { k: Candidato }) {
  const c = useCores();
  const { dinheiro } = usePrivacidade();
  // flexGrow (não flex: 1): o cartão cresce com o conteúdo quando a letra do celular é grande.
  return (
    <View style={{ flexGrow: 1 }}>
      <Linha estilo={{ justifyContent: "space-between", alignItems: "flex-start" }}>
        <View style={{ flex: 1 }}>
          <Texto forte tamanho={22} linhas={2}>{k.nome}</Texto>
          <Texto sec tamanho={13} linhas={2} estilo={{ marginTop: 2 }}>{k.descricao}</Texto>
        </View>
        <View
          style={{
            borderRadius: 999,
            paddingHorizontal: 10,
            paddingVertical: 4,
            backgroundColor: k.confianca === "alta" ? c.entrada : c.trilho,
          }}
        >
          <Texto tamanho={12} forte cor={k.confianca === "alta" ? "#FFFFFF" : c.textoSec}>
            {k.confianca === "alta" ? "Muito provável" : "Provável"}
          </Texto>
        </View>
      </Linha>

      <Texto forte tamanho={30} estilo={{ marginTop: 18 }}>
        {dinheiro(k.media)}
        <Texto sec tamanho={15}> /mês</Texto>
      </Texto>

      <View style={{ marginTop: 14, gap: 6 }}>
        {k.motivos.map((m) => (
          <Linha key={m} estilo={{ gap: 8 }}>
            <Ionicons name="checkmark-circle" size={16} color={c.entrada} />
            <Texto tamanho={14} estilo={{ flex: 1 }}>{m}</Texto>
          </Linha>
        ))}
      </View>

      <View style={{ flexGrow: 1 }} />
      <BarrasMeses pontos={k.porMes} />
      <Texto sec tamanho={12} linhas={2} estilo={{ marginTop: 12 }}>
        {[k.categoria, k.conta, `última em ${diaMes(k.ultima.data)}`].filter(Boolean).join(" · ")}
      </Texto>
    </View>
  );
}

function BotaoRedondo({ icone, cor, tamanho = 64, onPress, desativado }: { icone: keyof typeof Ionicons.glyphMap; cor: string; tamanho?: number; onPress: () => void; desativado?: boolean }) {
  const c = useCores();
  return (
    <Pressable
      onPress={onPress}
      disabled={desativado}
      hitSlop={8}
      style={({ pressed }) => ({
        width: tamanho,
        height: tamanho,
        borderRadius: tamanho / 2,
        borderWidth: 2,
        borderColor: cor,
        backgroundColor: c.superficie,
        alignItems: "center",
        justifyContent: "center",
        opacity: desativado ? 0.35 : pressed ? 0.7 : 1,
      })}
    >
      <Ionicons name={icone} size={tamanho * 0.45} color={cor} />
    </Pressable>
  );
}

export default function Revisar() {
  const c = useCores();
  const qc = useQueryClient();
  const { width: largura } = useWindowDimensions();
  const { resumo, carregando } = useResumoFixos();

  // A lista é congelada ao abrir, para não mudar enquanto você decide.
  const [baralho, setBaralho] = useState<Candidato[] | null>(null);
  const [pos, setPos] = useState(0);
  const [historico, setHistorico] = useState<{ pos: number; decisao: Decisao }[]>([]);
  const [erro, setErro] = useState<string | null>(null);
  const gravacoes = useRef(new Map<number, Promise<string | null>>());

  useEffect(() => {
    if (baralho === null && !carregando) setBaralho(resumo.candidatos);
  }, [baralho, carregando, resumo.candidatos]);

  const pan = useRef(new Animated.ValueXY()).current;
  const animando = useRef(false);

  useLayoutEffect(() => {
    pan.setValue({ x: 0, y: 0 });
    animando.current = false;
  }, [pos, pan]);

  function decidir(decisao: Decisao) {
    // "Pular" durante a animação do cartão decidiria sobre o cartão seguinte.
    if (decisao === "pular" && animando.current) return;
    const atual = baralho?.[pos];
    if (!atual) return;
    setHistorico((h) => [...h, { pos, decisao }]);
    setPos(pos + 1);
    if (decisao === "pular") return;
    const promessa = decidirFixo(atual.chave, atual.nome, decisao)
      .then((id) => {
        void qc.invalidateQueries({ queryKey: ["gastos-fixos"] });
        return id;
      })
      .catch((e: unknown) => {
        setErro(e instanceof Error ? e.message : String(e));
        return null;
      });
    gravacoes.current.set(pos, promessa);
  }

  async function desfazer() {
    if (animando.current) return;
    const ultimo = historico[historico.length - 1];
    if (!ultimo) return;
    setHistorico((h) => h.slice(0, -1));
    setPos(ultimo.pos);
    const id = await gravacoes.current.get(ultimo.pos);
    gravacoes.current.delete(ultimo.pos);
    if (id) {
      await apagarFixo(id).catch(() => undefined);
      void qc.invalidateQueries({ queryKey: ["gastos-fixos"] });
    }
  }

  // Refs para o PanResponder (criado uma vez) sempre chamar a versão atual.
  const decidirRef = useRef(decidir);
  decidirRef.current = decidir;

  function voar(direcao: 1 | -1) {
    if (animando.current) return;
    animando.current = true;
    Animated.timing(pan, {
      toValue: { x: direcao * largura * 1.5, y: 0 },
      duration: 220,
      useNativeDriver: false,
    }).start(() => decidirRef.current(direcao === 1 ? "fixo" : "ignorado"));
  }
  const voarRef = useRef(voar);
  voarRef.current = voar;

  const voltarAoCentro = () =>
    Animated.spring(pan, { toValue: { x: 0, y: 0 }, friction: 6, useNativeDriver: false }).start();

  const gesto = useRef(
    PanResponder.create({
      onMoveShouldSetPanResponder: (_e: unknown, g: { dx: number; dy: number }) =>
        !animando.current && Math.abs(g.dx) > 8 && Math.abs(g.dx) > Math.abs(g.dy),
      onPanResponderMove: (_e: unknown, g: { dx: number; dy: number }) => pan.setValue({ x: g.dx, y: g.dy * 0.15 }),
      onPanResponderRelease: (_e: unknown, g: { dx: number; vx: number }) => {
        if (g.dx > LIMITE || (g.vx > 0.8 && g.dx > 40)) voarRef.current(1);
        else if (g.dx < -LIMITE || (g.vx < -0.8 && g.dx < -40)) voarRef.current(-1);
        else voltarAoCentro();
      },
      onPanResponderTerminate: () => voltarAoCentro(),
    }),
  ).current;

  if (baralho === null) return <Carregando />;

  const atual = baralho[pos];
  const proximo = baralho[pos + 1];
  const sim = historico.filter((h) => h.decisao === "fixo").length;
  const nao = historico.filter((h) => h.decisao === "ignorado").length;

  const girar = pan.x.interpolate({ inputRange: [-largura, 0, largura], outputRange: ["-14deg", "0deg", "14deg"] });
  const opSim = pan.x.interpolate({ inputRange: [0, LIMITE], outputRange: [0, 1], extrapolate: "clamp" });
  const opNao = pan.x.interpolate({ inputRange: [-LIMITE, 0], outputRange: [1, 0], extrapolate: "clamp" });
  const escalaProximo = pan.x.interpolate({ inputRange: [-largura, 0, largura], outputRange: [1, 0.94, 1], extrapolate: "clamp" });

  const estiloCartao = {
    overflow: "hidden" as const,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: c.borda,
    backgroundColor: c.superficie,
    padding: 20,
    shadowColor: "#000",
    shadowOpacity: c.escuro ? 0.4 : 0.12,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    elevation: 4,
  };

  return (
    <Tela bordas={["bottom"]} rolar={false}>
      <Stack.Screen options={{ title: "Revisar gastos fixos", headerShown: true }} />

      {erro ? <Aviso>{erro}</Aviso> : null}

      {atual ? (
        // Rola quando não cabe (tela pequena ou letra grande), em vez de o cartão passar por cima dos botões.
        <ScrollView style={{ flex: 1 }} contentContainerStyle={{ flexGrow: 1 }} showsVerticalScrollIndicator={false}>
          <Linha estilo={{ justifyContent: "space-between", marginBottom: 12 }}>
            <Texto sec tamanho={13} estilo={{ flex: 1 }}>
              Direita: é gasto fixo. Esquerda: não é.
            </Texto>
            <Texto sec tamanho={13}>
              {pos + 1} de {baralho.length}
            </Texto>
          </Linha>

          <View style={{ flexGrow: 1, minHeight: 300, marginBottom: 20 }}>
            {proximo ? (
              <Animated.View
                key={`p${pos + 1}`}
                style={[estiloCartao, { position: "absolute", top: 0, left: 0, right: 0, bottom: 0, transform: [{ scale: escalaProximo }] }]}
              >
                <ConteudoCartao k={proximo} />
              </Animated.View>
            ) : null}
            <Animated.View
              key={`a${pos}`}
              {...gesto.panHandlers}
              style={[estiloCartao, { flexGrow: 1, transform: [{ translateX: pan.x }, { translateY: pan.y }, { rotate: girar }] }]}
            >
              <ConteudoCartao k={atual} />
              <Animated.View
                pointerEvents="none"
                style={{ position: "absolute", top: 22, left: 20, opacity: opSim, transform: [{ rotate: "-12deg" }] }}
              >
                <Texto forte tamanho={24} cor={c.entrada} estilo={{ borderWidth: 3, borderColor: c.entrada, borderRadius: 8, paddingHorizontal: 10 }}>
                  É FIXO
                </Texto>
              </Animated.View>
              <Animated.View
                pointerEvents="none"
                style={{ position: "absolute", top: 22, right: 20, opacity: opNao, transform: [{ rotate: "12deg" }] }}
              >
                <Texto forte tamanho={24} cor={c.erro} estilo={{ borderWidth: 3, borderColor: c.erro, borderRadius: 8, paddingHorizontal: 10 }}>
                  NÃO É
                </Texto>
              </Animated.View>
            </Animated.View>
          </View>

          <Linha estilo={{ justifyContent: "center", gap: 28, marginBottom: 6 }}>
            <BotaoRedondo icone="close" cor={c.erro} onPress={() => voar(-1)} />
            <BotaoRedondo icone="arrow-undo" cor={c.textoSec} tamanho={46} onPress={() => void desfazer()} desativado={!historico.length} />
            <BotaoRedondo icone="checkmark" cor={c.entrada} onPress={() => voar(1)} />
          </Linha>
          <Pressable onPress={() => decidir("pular")} hitSlop={10} style={{ alignSelf: "center", padding: 8 }}>
            <Texto sec tamanho={13}>Pular por enquanto</Texto>
          </Pressable>
        </ScrollView>
      ) : (
        <View style={{ flex: 1, alignItems: "center", justifyContent: "center", paddingHorizontal: 12 }}>
          <Ionicons name={baralho.length ? "checkmark-done-circle" : "search-circle"} size={64} color={baralho.length ? c.entrada : c.textoSec} />
          <Texto forte tamanho={20} estilo={{ marginTop: 12, textAlign: "center" }}>
            {baralho.length ? "Revisão concluída" : "Nada para revisar agora"}
          </Texto>
          <Texto sec tamanho={14} estilo={{ marginTop: 6, textAlign: "center" }}>
            {baralho.length
              ? `${sim} ${sim === 1 ? "marcado" : "marcados"} como fixo${sim === 1 ? "" : "s"} · ${nao} descartado${nao === 1 ? "" : "s"}`
              : "O app procura de novo a cada sincronização. Pagamentos precisam aparecer em pelo menos 2 meses."}
          </Texto>
          <View style={{ alignSelf: "stretch", marginTop: 20 }}>
            <Botao titulo="Ver gastos fixos" onPress={() => router.back()} />
            {historico.length ? <Botao titulo="Desfazer o último" tipo="secundario" onPress={() => void desfazer()} /> : null}
          </View>
        </View>
      )}
    </Tela>
  );
}
