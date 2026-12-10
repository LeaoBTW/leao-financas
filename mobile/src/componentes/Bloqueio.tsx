// Pede a digital ao abrir o app e ao voltar depois de mais de 1 minuto fora.
// Se o aparelho não tem biometria cadastrada, não bloqueia.
import { useCallback, useEffect, useRef, useState } from "react";
import { AppState, StyleSheet, View } from "react-native";
import * as LocalAuthentication from "expo-local-authentication";
import { Ionicons } from "@expo/vector-icons";
import { type EstadoSessao, useSessao } from "@/contexto/Sessao";
import { useCores } from "@/tema";
import { definirBloqueado } from "@/lib/bloqueio";
import { Botao, Texto } from "./ui";

const TEMPO_FORA = 60_000;

export function Bloqueio() {
  const c = useCores();
  const { estado } = useSessao();
  const [disponivel, setDisponivel] = useState(false);
  const [bloqueado, setBloqueado] = useState(true);
  const saiuEm = useRef<number | null>(null);
  const estadoAnterior = useRef<EstadoSessao>(estado);
  const pedindo = useRef(false);

  useEffect(() => {
    (async () => {
      const temHardware = await LocalAuthentication.hasHardwareAsync();
      const cadastrado = temHardware && (await LocalAuthentication.isEnrolledAsync());
      setDisponivel(cadastrado);
    })().catch(() => setDisponivel(false));
  }, []);

  // Quem acabou de digitar a senha não precisa da digital em seguida.
  useEffect(() => {
    const antes = estadoAnterior.current;
    if (estado === "pronto" && (antes === "sem-sessao" || antes === "configurando")) setBloqueado(false);
    estadoAnterior.current = estado;
  }, [estado]);

  useEffect(() => {
    const sub = AppState.addEventListener("change", (s) => {
      if (s === "background") saiuEm.current = Date.now();
      if (s === "active" && saiuEm.current && Date.now() - saiuEm.current > TEMPO_FORA) setBloqueado(true);
    });
    return () => sub.remove();
  }, []);

  const desbloquear = useCallback(async () => {
    if (pedindo.current) return;
    pedindo.current = true;
    try {
      const r = await LocalAuthentication.authenticateAsync({
        promptMessage: "Desbloquear Leão Finanças",
        cancelLabel: "Cancelar",
      });
      if (r.success) setBloqueado(false);
    } finally {
      pedindo.current = false;
    }
  }, []);

  const ativo = estado === "pronto" && disponivel && bloqueado;

  useEffect(() => {
    if (ativo) void desbloquear();
  }, [ativo, desbloquear]);

  // O tour pelo app não aparece por cima do bloqueio.
  useEffect(() => definirBloqueado(ativo), [ativo]);

  if (!ativo) return null;
  return (
    <View style={[StyleSheet.absoluteFill, estilos.fundo, { backgroundColor: c.fundo }]}>
      <Ionicons name="lock-closed" size={40} color={c.textoSec} />
      <Texto forte tamanho={18} estilo={{ marginTop: 16 }}>
        Leão Finanças bloqueado
      </Texto>
      <View style={{ width: 220, marginTop: 16 }}>
        <Botao titulo="Desbloquear" onPress={desbloquear} />
      </View>
    </View>
  );
}

const estilos = StyleSheet.create({
  fundo: { alignItems: "center", justifyContent: "center", zIndex: 100 },
});
