// Componentes visuais básicos reutilizados nas telas.
import { type ReactNode, useMemo, useRef } from "react";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  type ScrollViewProps,
  StyleSheet,
  Text,
  TextInput,
  type TextInputProps,
  View,
  type ViewStyle,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useCores } from "@/tema";
import { RolagemTour } from "@/lib/rolagemTour";
import { vibrar } from "@/lib/vibrar";
import { aplicarMascara, exibirMascara, type Mascara, tecladoDaMascara } from "@/lib/mascaras";

/** Até quanto o texto cresce com a "letra grande" do celular (acessibilidade). Sem limite, nas letras
 * maiores do Android os textos passavam por cima uns dos outros; 1,3 ainda aumenta bem a letra. */
export const ESCALA_MAX = 1.3;

export function Tela({
  children,
  rolar = true,
  refreshControl,
  bordas = ["top"],
}: {
  children: ReactNode;
  rolar?: boolean;
  refreshControl?: ScrollViewProps["refreshControl"];
  bordas?: ("top" | "bottom")[];
}) {
  const c = useCores();
  // O tour pelo app rola a tela até o que ele quer mostrar.
  const ref = useRef<ScrollView>(null);
  const deslocamento = useRef(0);
  const rolagem = useMemo(() => ({ ref, deslocamento }), []);
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: c.fundo }} edges={bordas}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        {rolar ? (
          <ScrollView
            ref={ref}
            contentContainerStyle={estilos.conteudo}
            keyboardShouldPersistTaps="handled"
            refreshControl={refreshControl}
            onScroll={(e) => (deslocamento.current = e.nativeEvent.contentOffset.y)}
            scrollEventThrottle={64}
          >
            <RolagemTour.Provider value={rolagem}>{children}</RolagemTour.Provider>
          </ScrollView>
        ) : (
          <View style={[estilos.conteudo, { flex: 1 }]}>{children}</View>
        )}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

export function Titulo({ children, sub }: { children: ReactNode; sub?: ReactNode }) {
  const c = useCores();
  return (
    <View style={{ marginBottom: 20 }}>
      <Text maxFontSizeMultiplier={ESCALA_MAX} style={[estilos.titulo, { color: c.texto }]}>{children}</Text>
      {sub ? <Text maxFontSizeMultiplier={ESCALA_MAX} style={[estilos.sub, { color: c.textoSec }]}>{sub}</Text> : null}
    </View>
  );
}

export function Texto({
  children,
  sec,
  forte,
  tamanho = 15,
  cor,
  estilo,
  linhas,
}: {
  children: ReactNode;
  sec?: boolean;
  forte?: boolean;
  tamanho?: number;
  cor?: string;
  estilo?: object;
  linhas?: number;
}) {
  const c = useCores();
  return (
    <Text maxFontSizeMultiplier={ESCALA_MAX}
      numberOfLines={linhas}
      style={[
        { color: cor ?? (sec ? c.textoSec : c.texto), fontSize: tamanho, fontWeight: forte ? "600" : "400" },
        estilo,
      ]}
    >
      {children}
    </Text>
  );
}

export function Cartao({ children, estilo }: { children: ReactNode; estilo?: ViewStyle }) {
  const c = useCores();
  return (
    <View style={[estilos.cartao, { backgroundColor: c.superficie, borderColor: c.borda }, estilo]}>
      {children}
    </View>
  );
}

export function Botao({
  titulo,
  onPress,
  carregando,
  desativado,
  tipo = "primario",
}: {
  titulo: string;
  onPress: () => void;
  carregando?: boolean;
  desativado?: boolean;
  tipo?: "primario" | "secundario" | "perigo";
}) {
  const c = useCores();
  const inativo = desativado || carregando;
  const fundo = tipo === "primario" ? c.primaria : "transparent";
  const texto = tipo === "primario" ? c.primariaTexto : tipo === "perigo" ? c.erro : c.primaria;
  return (
    <Pressable
      onPress={() => {
        vibrar.toque();
        onPress();
      }}
      disabled={inativo}
      style={({ pressed }) => [
        estilos.botao,
        {
          backgroundColor: fundo,
          borderColor: tipo === "primario" ? fundo : c.borda,
          opacity: inativo ? 0.5 : pressed ? 0.8 : 1,
        },
      ]}
    >
      {carregando ? <ActivityIndicator color={texto} /> : <Text maxFontSizeMultiplier={ESCALA_MAX} style={[estilos.botaoTexto, { color: texto }]}>{titulo}</Text>}
    </Pressable>
  );
}

/** `mascara`: o campo põe vírgula, pontos e barras sozinho (ver lib/mascaras.ts). */
export function Campo({ rotulo, ajuda, mascara, ...props }: TextInputProps & { rotulo: string; ajuda?: string; mascara?: Mascara }) {
  const c = useCores();
  const comMascara = mascara
    ? {
        value: exibirMascara(mascara, props.value),
        onChangeText: (t: string) => props.onChangeText?.(aplicarMascara(mascara, t)),
        keyboardType: tecladoDaMascara[mascara],
      }
    : {};
  return (
    <View style={{ marginBottom: 16 }}>
      <Text maxFontSizeMultiplier={ESCALA_MAX} style={[estilos.rotulo, { color: c.texto }]}>{rotulo}</Text>
      <TextInput maxFontSizeMultiplier={ESCALA_MAX}
        placeholderTextColor={c.textoSec}
        autoCapitalize="none"
        autoCorrect={false}
        {...props}
        {...comMascara}
        style={[estilos.campo, { color: c.texto, backgroundColor: c.superficie, borderColor: c.borda }]}
      />
      {ajuda ? <Text maxFontSizeMultiplier={ESCALA_MAX} style={[estilos.ajuda, { color: c.textoSec }]}>{ajuda}</Text> : null}
    </View>
  );
}

export function Aviso({ children, tipo = "erro" }: { children: ReactNode; tipo?: "erro" | "info" | "ok" }) {
  const c = useCores();
  const cor = tipo === "erro" ? c.erro : tipo === "ok" ? c.entrada : c.textoSec;
  return (
    <View style={[estilos.aviso, { borderColor: cor }]}>
      <Text maxFontSizeMultiplier={ESCALA_MAX} style={{ color: cor, fontSize: 14 }}>{children}</Text>
    </View>
  );
}

export function Carregando() {
  const c = useCores();
  return (
    <View style={{ flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: c.fundo }}>
      <ActivityIndicator color={c.primaria} />
    </View>
  );
}

export function Chip({ rotulo, ativo, onPress, cor }: { rotulo: string; ativo?: boolean; onPress: () => void; cor?: string }) {
  const c = useCores();
  return (
    <Pressable
      onPress={() => {
        vibrar.selecao();
        onPress();
      }}
      style={[
        estilos.chip,
        { borderColor: ativo ? c.primaria : c.borda, backgroundColor: ativo ? c.primaria : c.superficie },
      ]}
    >
      {cor ? <View style={[estilos.bolinha, { backgroundColor: cor }]} /> : null}
      <Text maxFontSizeMultiplier={ESCALA_MAX} style={{ color: ativo ? c.primariaTexto : c.texto, fontSize: 14, fontWeight: ativo ? "600" : "400" }}>
        {rotulo}
      </Text>
    </Pressable>
  );
}

export function Secao({ titulo, acao }: { titulo: string; acao?: ReactNode }) {
  const c = useCores();
  return (
    <View style={estilos.secao}>
      <Text maxFontSizeMultiplier={ESCALA_MAX} style={{ color: c.textoSec, fontSize: 13, fontWeight: "600", textTransform: "uppercase", letterSpacing: 0.5 }}>
        {titulo}
      </Text>
      {acao}
    </View>
  );
}

export function Barra({ proporcao, cor, altura = 6 }: { proporcao: number; cor?: string; altura?: number }) {
  const c = useCores();
  const p = Math.max(0, Math.min(1, proporcao));
  return (
    <View style={{ height: altura, borderRadius: altura / 2, backgroundColor: c.trilho, overflow: "hidden" }}>
      <View style={{ height: altura, width: `${p * 100}%` as const, backgroundColor: cor ?? c.primaria, borderRadius: altura / 2 }} />
    </View>
  );
}

export function Vazio({ children }: { children: ReactNode }) {
  const c = useCores();
  return <Text maxFontSizeMultiplier={ESCALA_MAX} style={{ color: c.textoSec, fontSize: 14, textAlign: "center", paddingVertical: 24 }}>{children}</Text>;
}

export function Linha({ children, estilo }: { children: ReactNode; estilo?: ViewStyle }) {
  return <View style={[{ flexDirection: "row", alignItems: "center", gap: 12 }, estilo]}>{children}</View>;
}

const estilos = StyleSheet.create({
  conteudo: { padding: 16, paddingBottom: 40 },
  titulo: { fontSize: 26, fontWeight: "700" },
  sub: { fontSize: 15, marginTop: 6, lineHeight: 21 },
  cartao: { borderRadius: 14, borderWidth: StyleSheet.hairlineWidth, padding: 16, marginBottom: 12 },
  botao: {
    minHeight: 50,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 16,
    marginTop: 8,
  },
  botaoTexto: { fontSize: 16, fontWeight: "600" },
  rotulo: { fontSize: 14, fontWeight: "600", marginBottom: 6 },
  campo: { borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 12, fontSize: 16 },
  ajuda: { fontSize: 13, marginTop: 6, lineHeight: 18 },
  aviso: { borderWidth: 1, borderRadius: 10, padding: 12, marginBottom: 12 },
  chip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  bolinha: { width: 10, height: 10, borderRadius: 5 },
  secao: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginTop: 8, marginBottom: 8 },
});
