// Se a tela de bloqueio (digital) está na frente. O tour não aparece por cima dela.
import { useSyncExternalStore } from "react";

let bloqueado = false;
const ouvintes = new Set<() => void>();

export function definirBloqueado(v: boolean) {
  if (v === bloqueado) return;
  bloqueado = v;
  ouvintes.forEach((f) => f());
}

export function useBloqueado(): boolean {
  return useSyncExternalStore(
    (f) => {
      ouvintes.add(f);
      return () => ouvintes.delete(f);
    },
    () => bloqueado,
  );
}
