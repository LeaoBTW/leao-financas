// Preferências do "Quanto posso gastar" (ficam neste aparelho).
import { createContext, type ReactNode, useCallback, useContext, useEffect, useMemo, useState } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";

export type ModoRenda = "fixa" | "media" | "recebido";
/** fatura = o cartão conta quando a fatura vence (dinheiro que sai da conta no mês); compra = no dia da compra. */
export type ModoCartao = "fatura" | "compra";

export interface ConfigPlanejamento {
  renda: ModoRenda;
  rendaFixa: number | null; // vazio = usa a média até você definir
  descontarMetas: boolean;
  cartao: ModoCartao;
  /** Soma à renda o que foi resgatado dos investimentos no mês (menos o aplicado). Desligado por padrão. */
  contarResgates: boolean;
}

const PADRAO: ConfigPlanejamento = { renda: "fixa", rendaFixa: null, descontarMetas: false, cartao: "fatura", contarResgates: false };

interface ValorPlanejamento {
  config: ConfigPlanejamento;
  salvar(c: ConfigPlanejamento): void;
}

const Contexto = createContext<ValorPlanejamento | null>(null);
const CHAVE = "planejamento_v1";

export function ProvedorPlanejamento({ children }: { children: ReactNode }) {
  const [config, setConfig] = useState<ConfigPlanejamento>(PADRAO);
  useEffect(() => {
    AsyncStorage.getItem(CHAVE)
      .then((v) => {
        if (v) setConfig({ ...PADRAO, ...(JSON.parse(v) as Partial<ConfigPlanejamento>) });
      })
      .catch(() => undefined);
  }, []);
  const salvar = useCallback((c: ConfigPlanejamento) => {
    setConfig(c);
    AsyncStorage.setItem(CHAVE, JSON.stringify(c)).catch(() => undefined);
  }, []);
  const valor = useMemo(() => ({ config, salvar }), [config, salvar]);
  return <Contexto.Provider value={valor}>{children}</Contexto.Provider>;
}

export function usePlanejamento(): ValorPlanejamento {
  const v = useContext(Contexto);
  if (!v) throw new Error("usePlanejamento fora do ProvedorPlanejamento");
  return v;
}
