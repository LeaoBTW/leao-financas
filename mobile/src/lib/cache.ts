// Cache das consultas no aparelho, criptografado (ver armazenamento.ts).
// O app abre mostrando o cache e atualiza do servidor em segundo plano.
import { defaultShouldDehydrateQuery, type Query, QueryClient } from "@tanstack/react-query";
import { createAsyncStoragePersister } from "@tanstack/query-async-storage-persister";
import { armazenamentoSeguro } from "./armazenamento";
import { mesGuardado } from "./janela";

export const SETE_DIAS = 7 * 24 * 60 * 60 * 1000;

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      gcTime: SETE_DIAS,
      staleTime: 60_000,
      retry: 1,
      networkMode: "offlineFirst",
    },
  },
});

export const persister = createAsyncStoragePersister({
  storage: armazenamentoSeguro,
  key: "consultas",
  throttleTime: 2000,
});

/**
 * O que vai para o cache do aparelho (o resto é buscado quando a tela pede):
 * - transações: só o mês atual + 3 anteriores (listas "recentes", "mes" e "cartao" dentro dessa janela);
 * - nunca: buscas, o histórico de 6 meses dos gráficos, meses antigos, a lista para vincular acertos,
 *   links dos comprovantes (valem 1 hora) e a lista completa de comprovantes.
 */
export function deveGuardar(q: Query): boolean {
  const [raiz, tipo, mes] = q.queryKey;
  if (raiz === "transacoes") {
    if (tipo === "uma") return defaultShouldDehydrateQuery(q);
    if (tipo === "recentes" || tipo === "mes" || tipo === "cartao") return mesGuardado(mes) && defaultShouldDehydrateQuery(q);
    return false; // busca, historico
  }
  if (raiz === "acertos-transacoes" || raiz === "comprovante-url" || raiz === "previa-regra" || raiz === "tags-historico") return false;
  if (raiz === "comprovantes" && tipo === "todos") return false;
  return defaultShouldDehydrateQuery(q);
}
