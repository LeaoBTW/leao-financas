// N03: cartões de conexões diferentes com o mesmo final, quando uma das conexões não tem o banco
// (Meu Pluggy). O servidor não junta sozinho: o Início pergunta "são o mesmo cartão?".
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/lib/supabase";
import { faltaNoServidor } from "./consultas";

export interface ParMesmoCartao {
  conta_a: string;
  conta_b: string;
  final: string | null;
  nome_a: string;
  nome_b: string;
  conexao_a: string;
  conexao_b: string;
  situacao: "pendente" | "mesma" | "diferentes";
}

export function useParesMesmoCartao() {
  return useQuery({
    queryKey: ["pares-cartao"],
    queryFn: async () => {
      const { data, error } = await supabase().rpc("pares_mesmo_cartao");
      if (error) {
        // Servidor sem a migração 20261006150000 ainda: sem perguntas.
        if (faltaNoServidor(error)) return [] as ParMesmoCartao[];
        throw new Error(error.message);
      }
      return (data ?? []) as ParMesmoCartao[];
    },
  });
}

/** Sim (mesma = true) junta os dois como duplicados; Não deixa separados para sempre. */
export async function responderMesmoCartao(par: ParMesmoCartao, mesma: boolean): Promise<void> {
  const { error } = await supabase().rpc("responder_mesmo_cartao", { p_conta_a: par.conta_a, p_conta_b: par.conta_b, p_mesma: mesma });
  if (error) throw new Error(error.message);
}

/** Apaga a resposta: a pergunta volta e, até responder de novo, os dois ficam separados. */
export async function desfazerMesmoCartao(par: ParMesmoCartao): Promise<void> {
  const { error } = await supabase().rpc("desfazer_mesmo_cartao", { p_conta_a: par.conta_a, p_conta_b: par.conta_b });
  if (error) throw new Error(error.message);
}
