// Consultas dos comprovantes e do espaço usado no Storage.
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/lib/supabase";
import { faltaNoServidor } from "./consultas";
import { type Comprovante, LIMITE_GRATIS, urlTemporaria } from "@/lib/comprovantes";

const CAMPOS = "id, transaction_id, data_transacao, caminho, tipo, tamanho, nome, criado_em";

export function useComprovantesDaTransacao(transacaoId: string | undefined) {
  return useQuery({
    queryKey: ["comprovantes", "transacao", transacaoId],
    enabled: !!transacaoId,
    queryFn: async () => {
      const { data, error } = await supabase().from("comprovantes").select(CAMPOS).eq("transaction_id", transacaoId!).order("criado_em");
      if (faltaNoServidor(error)) return [] as Comprovante[]; // servidor sem a tabela ainda
      if (error) throw new Error(error.message); // sem rede: mantém o que estava no cache
      return (data ?? []) as Comprovante[];
    },
  });
}

/** Todos os comprovantes (só na tela de liberar espaço). */
export function useTodosComprovantes() {
  return useQuery({
    queryKey: ["comprovantes", "todos"],
    queryFn: async () => {
      const todos: Comprovante[] = [];
      for (let de = 0; de < 50000; de += 1000) {
        const { data, error } = await supabase().from("comprovantes").select(CAMPOS).order("criado_em").order("id").range(de, de + 999);
        if (faltaNoServidor(error)) return todos;
        // Lista pela metade numa tela que apaga arquivos: melhor mostrar o erro.
        if (error) throw new Error(error.message);
        todos.push(...((data ?? []) as Comprovante[]));
        if ((data ?? []).length < 1000) break;
      }
      return todos;
    },
  });
}

/** Total e quantidade, somados no servidor (não baixa a lista). */
export function useUsoComprovantes() {
  const uso = useQuery({
    queryKey: ["comprovantes", "uso"],
    queryFn: async () => {
      const { data, error } = await supabase().rpc("uso_comprovantes");
      if (faltaNoServidor(error)) return { bytes: 0, quantidade: 0 }; // servidor ainda sem a função
      if (error) throw new Error(error.message);
      const linha = (Array.isArray(data) ? data[0] : data) as { bytes: number | string; quantidade: number | string } | undefined;
      return { bytes: Number(linha?.bytes ?? 0), quantidade: Number(linha?.quantidade ?? 0) };
    },
  });
  const bytes = uso.data?.bytes ?? 0;
  return { bytes, quantidade: uso.data?.quantidade ?? 0, proporcao: bytes / LIMITE_GRATIS, carregando: uso.isLoading, erro: uso.error };
}

/** Link temporário (1 h) para ver o arquivo; guardado por 50 min. */
export function useUrlComprovante(caminho: string) {
  return useQuery({
    queryKey: ["comprovante-url", caminho],
    staleTime: 50 * 60_000,
    queryFn: () => urlTemporaria(caminho),
  });
}

export function tamanhoLegivel(bytes: number): string {
  if (bytes <= 0) return "0 KB";
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(1).replace(".", ",")} MB`;
  return `${(bytes / 1024 / 1024 / 1024).toFixed(2).replace(".", ",")} GB`;
}
