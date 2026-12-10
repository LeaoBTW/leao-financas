// Quais blocos aparecem no Início e em que ordem (fica salvo neste aparelho).
import { createContext, type ReactNode, useCallback, useContext, useEffect, useMemo, useState } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";

export type IdBloco =
  | "contas"
  | "cartoes"
  | "faturas"
  | "investimentos"
  | "alertas"
  | "orcamentos"
  | "livre"
  | "mes"
  | "seisMeses"
  | "fixos"
  | "classificar"
  | "receber"
  | "proximos"
  | "parcelas"
  | "simulador"
  | "categorias"
  | "tags"
  | "metas"
  | "ultimas";

export const BLOCOS: { id: IdBloco; nome: string; descricao: string; padrao: boolean }[] = [
  { id: "contas", nome: "Saldo e contas", descricao: "Saldo total e um bloco por conta", padrao: true },
  { id: "cartoes", nome: "Cartões", descricao: "Um bloco por cartão, com a fatura atual e o limite", padrao: true },
  { id: "faturas", nome: "Faturas do mês", descricao: "Total dos cartões que vencem no mês e quanto falta pagar", padrao: false },
  { id: "investimentos", nome: "Investimentos", descricao: "Total em investimentos e poupança", padrao: true },
  { id: "alertas", nome: "Alertas de orçamento", descricao: "Só os orçamentos acima de 80%", padrao: true },
  { id: "orcamentos", nome: "Orçamentos", descricao: "Barras de todos os orçamentos do mês", padrao: false },
  { id: "livre", nome: "Quanto posso gastar", descricao: "O que sobra no mês e quanto dá por dia", padrao: true },
  { id: "mes", nome: "Resumo do mês", descricao: "Quanto entrou e saiu, comparado ao mês passado", padrao: true },
  { id: "seisMeses", nome: "Últimos 6 meses", descricao: "Gráfico de entrou × saiu", padrao: false },
  { id: "fixos", nome: "Gastos fixos", descricao: "Total por mês e quanto falta pagar", padrao: true },
  { id: "classificar", nome: "Classificar gastos", descricao: "Gastos com categoria automática para conferir (some quando não há nenhum)", padrao: true },
  { id: "receber", nome: "A receber e a pagar", descricao: "Valores que te devem e que você deve", padrao: true },
  { id: "proximos", nome: "Próximos 7 dias", descricao: "Lançamentos recorrentes que vão cair", padrao: true },
  { id: "parcelas", nome: "Parcelas futuras", descricao: "Quanto já está comprometido nos próximos meses", padrao: false },
  { id: "simulador", nome: "Simular compra parcelada", descricao: "Atalho para ver como uma compra fica nas faturas", padrao: true },
  { id: "categorias", nome: "Onde mais gastou", descricao: "As 3 categorias com mais gastos no mês", padrao: true },
  { id: "tags", nome: "Tags", descricao: "Gastos por tag no mês; toque para abrir a tela Tags", padrao: true },
  { id: "metas", nome: "Metas", descricao: "Progresso das metas de economia", padrao: true },
  { id: "ultimas", nome: "Últimas transações", descricao: "As 6 mais recentes", padrao: true },
];

export interface ConfigInicio {
  ordem: IdBloco[];
  ocultos: IdBloco[];
}

export const INICIO_PADRAO: ConfigInicio = {
  ordem: BLOCOS.map((b) => b.id),
  ocultos: BLOCOS.filter((b) => !b.padrao).map((b) => b.id),
};

/** Junta o que estava salvo com blocos novos que surgiram em versões mais recentes do app. */
function normalizar(salvo: Partial<ConfigInicio> & { conhecidos?: IdBloco[] }): ConfigInicio {
  const validos = new Set(BLOCOS.map((b) => b.id));
  const ordem = (salvo.ordem ?? []).filter((id) => validos.has(id));
  const conhecidos = new Set(salvo.conhecidos ?? ordem);
  const ocultos = (salvo.ocultos ?? []).filter((id) => validos.has(id));
  for (const b of BLOCOS) {
    if (ordem.includes(b.id)) continue;
    // Bloco novo: entra depois do bloco que vem antes dele no padrão.
    const antes = INICIO_PADRAO.ordem.slice(0, INICIO_PADRAO.ordem.indexOf(b.id)).reverse().find((id) => ordem.includes(id));
    ordem.splice(antes ? ordem.indexOf(antes) + 1 : ordem.length, 0, b.id);
    if (!conhecidos.has(b.id) && !b.padrao && !ocultos.includes(b.id)) ocultos.push(b.id);
  }
  return { ordem, ocultos };
}

interface ValorInicio {
  config: ConfigInicio;
  salvar(c: ConfigInicio): void;
}

const Contexto = createContext<ValorInicio | null>(null);
const CHAVE = "inicio_v1";

export function ProvedorTelaInicial({ children }: { children: ReactNode }) {
  const [config, setConfig] = useState<ConfigInicio>(INICIO_PADRAO);

  useEffect(() => {
    AsyncStorage.getItem(CHAVE)
      .then((v) => {
        if (v) setConfig(normalizar(JSON.parse(v)));
      })
      .catch(() => undefined);
  }, []);

  const salvar = useCallback((c: ConfigInicio) => {
    setConfig(c);
    AsyncStorage.setItem(CHAVE, JSON.stringify({ ...c, conhecidos: c.ordem })).catch(() => undefined);
  }, []);

  const valor = useMemo(() => ({ config, salvar }), [config, salvar]);
  return <Contexto.Provider value={valor}>{children}</Contexto.Provider>;
}

export function useTelaInicial(): ValorInicio {
  const v = useContext(Contexto);
  if (!v) throw new Error("useTelaInicial fora do ProvedorTelaInicial");
  return v;
}
