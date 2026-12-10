// Preferências de notificação (ficam neste aparelho: as notificações são agendadas nele).
import { createContext, type ReactNode, useCallback, useContext, useEffect, useMemo, useState } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";

export interface Lembrete {
  id: string;
  quantidade: number; // 0 = no dia
  unidade: "dias" | "semanas";
  hora: string; // "HH:MM"
}

export interface GrupoAvisos {
  ativo: boolean;
  lembretes: Lembrete[];
}

export interface ConfigNotificacoes {
  ativo: boolean;
  mostrarValores: boolean;
  cartoes: Record<string, GrupoAvisos>; // vencimento da fatura, por cartão
  fechamentos: Record<string, GrupoAvisos>; // fechamento da fatura, por cartão
  fixos: GrupoAvisos;
  recorrentes: GrupoAvisos; // lançamentos recorrentes de saída
  metas: GrupoAvisos; // metas com data
  resumo: { ativo: boolean; diaSemana: number; hora: string };
  inatividade: { ativo: boolean; dias: number };
  perguntasAcertos: boolean; // dentro do app: "O João te pagou?"
}

export const LEMBRETES_CARTAO_PADRAO: Lembrete[] = [
  { id: "c1", quantidade: 1, unidade: "semanas", hora: "09:00" },
  { id: "c2", quantidade: 0, unidade: "dias", hora: "09:00" },
];

const PADRAO: ConfigNotificacoes = {
  ativo: false,
  mostrarValores: false,
  cartoes: {},
  fechamentos: {},
  fixos: { ativo: true, lembretes: [{ id: "f1", quantidade: 1, unidade: "dias", hora: "09:00" }] },
  recorrentes: { ativo: true, lembretes: [{ id: "r1", quantidade: 1, unidade: "dias", hora: "09:00" }] },
  metas: {
    ativo: true,
    lembretes: [
      { id: "m1", quantidade: 30, unidade: "dias", hora: "09:00" },
      { id: "m2", quantidade: 1, unidade: "semanas", hora: "09:00" },
    ],
  },
  resumo: { ativo: true, diaSemana: 0, hora: "19:00" },
  inatividade: { ativo: true, dias: 7 },
  perguntasAcertos: true,
};

/** Vencimento de um cartão; cartão novo vem ligado com "1 semana antes" e "no dia". */
export function avisosDoCartao(c: ConfigNotificacoes, contaId: string): GrupoAvisos {
  return c.cartoes[contaId] ?? { ativo: true, lembretes: LEMBRETES_CARTAO_PADRAO };
}

/** Fechamento de um cartão; vem desligado, com "no dia" pronto para ligar. */
export function fechamentoDoCartao(c: ConfigNotificacoes, contaId: string): GrupoAvisos {
  return c.fechamentos?.[contaId] ?? { ativo: false, lembretes: [{ id: "x1", quantidade: 0, unidade: "dias", hora: "09:00" }] };
}

interface ValorNotificacoes {
  config: ConfigNotificacoes;
  carregado: boolean;
  salvar(novo: ConfigNotificacoes): void;
}

const Contexto = createContext<ValorNotificacoes | null>(null);
const CHAVE = "notificacoes_v1";

export function ProvedorNotificacoes({ children }: { children: ReactNode }) {
  const [config, setConfig] = useState<ConfigNotificacoes>(PADRAO);
  const [carregado, setCarregado] = useState(false);

  useEffect(() => {
    AsyncStorage.getItem(CHAVE)
      .then((v) => {
        if (v) setConfig({ ...PADRAO, ...(JSON.parse(v) as Partial<ConfigNotificacoes>) });
      })
      .catch(() => undefined)
      .finally(() => setCarregado(true));
  }, []);

  const salvar = useCallback((novo: ConfigNotificacoes) => {
    setConfig(novo);
    AsyncStorage.setItem(CHAVE, JSON.stringify(novo)).catch(() => undefined);
  }, []);

  const valor = useMemo(() => ({ config, carregado, salvar }), [config, carregado, salvar]);
  return <Contexto.Provider value={valor}>{children}</Contexto.Provider>;
}

export function useNotificacoes(): ValorNotificacoes {
  const v = useContext(Contexto);
  if (!v) throw new Error("useNotificacoes fora do ProvedorNotificacoes");
  return v;
}
