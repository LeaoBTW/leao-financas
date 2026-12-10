// Chamadas às Edge Functions do backend.
import { supabase } from "./supabase";

async function chamar<T>(nome: string, corpo: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase().functions.invoke(nome, { body: corpo });
  if (error) {
    let mensagem = "Não foi possível falar com o servidor. Confira a internet.";
    const resposta = (error as { context?: Response }).context;
    if (resposta && typeof resposta.json === "function") {
      try {
        const j = await resposta.json();
        if (j?.erro) mensagem = j.erro;
      } catch {
        // corpo não era JSON
      }
    }
    throw new Error(mensagem);
  }
  return data as T;
}

export async function salvarCredenciais(clientId: string, clientSecret: string): Promise<void> {
  await chamar("salvar-credenciais", { clientId, clientSecret });
}

export interface ContaEncontrada {
  nome: string | null;
  tipo: string;
  subtipo: string | null;
  numero: string | null;
  saldo: number | null;
}

export interface ResultadoValidacao {
  conexao: { itemId: string; banco: string | null; bancoIdentificado: boolean; status: string | null };
  contas: ContaEncontrada[];
}

export function validarConexao(itemId: string, salvar = false, apelido?: string) {
  return chamar<ResultadoValidacao>("validar-conexao", { itemId, salvar, apelido });
}

export interface LogSync {
  id: string;
  status: "rodando" | "ok" | "parcial" | "erro";
  inicio: string;
  fim: string | null;
  resumo: { conexoes?: number; contas?: number; transacoes?: number; investimentos?: number; erros?: string[]; avisos?: string[] } | null;
}

/** Quanto buscar: padrão = desde a última sincronização; completo = 12 meses; desde = a partir de AAAA-MM-DD. */
export interface PeriodoSync {
  completo?: boolean;
  desde?: string;
}

/** Dispara a sincronização e espera terminar (até 3 minutos). */
export async function sincronizar(periodo: PeriodoSync = {}): Promise<LogSync> {
  const { logId } = await chamar<{ logId: string }>("sync", { ...periodo });
  const limite = Date.now() + 3 * 60_000;
  while (Date.now() < limite) {
    await new Promise((r) => setTimeout(r, 2500));
    const { data } = await supabase()
      .from("sync_log")
      .select("id, status, inicio, fim, resumo")
      .eq("id", logId)
      .maybeSingle();
    if (data && data.status !== "rodando") return data as LogSync;
  }
  throw new Error("A sincronização está demorando. Os dados aparecem assim que ela terminar.");
}
