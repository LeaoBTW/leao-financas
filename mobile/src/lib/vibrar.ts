// Vibração curta ao tocar (expo-haptics): botões, chips, abas e o fim da sincronização.
// Pode ser desligada em Ajustes › Aparência. Falha da vibração nunca atrapalha o toque.
import { useSyncExternalStore } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Haptics from "expo-haptics";

const CHAVE = "vibrar_ao_tocar";
let ligado = true;
const ouvintes = new Set<() => void>();

AsyncStorage.getItem(CHAVE)
  .then((v) => {
    if (v === "0") {
      ligado = false;
      ouvintes.forEach((f) => f());
    }
  })
  .catch(() => undefined);

function seLigado(f: () => Promise<void>) {
  if (!ligado) return;
  f().catch(() => undefined);
}

export const vibrar = {
  /** Toque leve: botões. */
  toque: () => seLigado(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light)),
  /** Escolha: chips, abas. */
  selecao: () => seLigado(() => Haptics.selectionAsync()),
  sucesso: () => seLigado(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)),
  erro: () => seLigado(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error)),
};

export function useVibrarAoTocar(): [boolean, (v: boolean) => void] {
  const atual = useSyncExternalStore(
    (f) => {
      ouvintes.add(f);
      return () => ouvintes.delete(f);
    },
    () => ligado,
  );
  return [
    atual,
    (v: boolean) => {
      ligado = v;
      ouvintes.forEach((f) => f());
      AsyncStorage.setItem(CHAVE, v ? "1" : "0").catch(() => undefined);
      if (v) vibrar.selecao();
    },
  ];
}
