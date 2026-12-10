// Botão de olho: troca todos os valores por "R$ •••••". A escolha fica salva no aparelho.
import { createContext, type ReactNode, useCallback, useContext, useEffect, useMemo, useState } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { reais } from "@/lib/formatar";

interface ValorPrivacidade {
  oculto: boolean;
  alternar(): void;
  dinheiro(v: number | null | undefined): string;
}

const Contexto = createContext<ValorPrivacidade | null>(null);
const CHAVE = "ocultar_valores_v1";

export function ProvedorPrivacidade({ children }: { children: ReactNode }) {
  const [oculto, setOculto] = useState(false);

  useEffect(() => {
    AsyncStorage.getItem(CHAVE)
      .then((v) => setOculto(v === "1"))
      .catch(() => undefined);
  }, []);

  const alternar = useCallback(() => {
    setOculto((atual) => {
      const novo = !atual;
      AsyncStorage.setItem(CHAVE, novo ? "1" : "0").catch(() => undefined);
      return novo;
    });
  }, []);

  const valor = useMemo(
    () => ({
      oculto,
      alternar,
      dinheiro: (v: number | null | undefined) => (oculto ? "R$ •••••" : reais(v)),
    }),
    [oculto, alternar],
  );

  return <Contexto.Provider value={valor}>{children}</Contexto.Provider>;
}

export function usePrivacidade(): ValorPrivacidade {
  const v = useContext(Contexto);
  if (!v) throw new Error("usePrivacidade fora do ProvedorPrivacidade");
  return v;
}
