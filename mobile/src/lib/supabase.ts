// Endereço e chave pública do projeto Supabase de cada pessoa,
// guardados no Keystore, e o cliente Supabase criado a partir deles.
import "react-native-url-polyfill/auto";
import { AppState } from "react-native";
import * as SecureStore from "expo-secure-store";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { armazenamentoSeguro } from "./armazenamento";
import { marcarConsulta } from "./ultimaConsulta";

export interface ConfigProjeto {
  url: string;
  chave: string;
}

const CHAVE_CONFIG = "config_projeto_v1";

export async function lerConfig(): Promise<ConfigProjeto | null> {
  const bruto = await SecureStore.getItemAsync(CHAVE_CONFIG);
  if (!bruto) return null;
  try {
    const c = JSON.parse(bruto) as ConfigProjeto;
    return c.url && c.chave ? c : null;
  } catch {
    return null;
  }
}

export async function salvarConfig(c: ConfigProjeto): Promise<void> {
  await SecureStore.setItemAsync(CHAVE_CONFIG, JSON.stringify(c));
}

export async function apagarConfig(): Promise<void> {
  await SecureStore.deleteItemAsync(CHAVE_CONFIG);
  cliente = null;
}

/** Aceita "https://xxxx.supabase.co" ou só o Project ID. */
export function normalizarUrl(entrada: string): string | null {
  const t = entrada.trim().replace(/\/+$/, "");
  if (/^[a-z0-9]{20}$/.test(t)) return `https://${t}.supabase.co`;
  if (/^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(t)) return t;
  return null;
}

let cliente: SupabaseClient | null = null;
let assinaturaAppState: { remove(): void } | null = null;

export function criarCliente(c: ConfigProjeto): SupabaseClient {
  cliente = createClient(c.url, c.chave, {
    auth: {
      storage: armazenamentoSeguro,
      autoRefreshToken: true,
      persistSession: true,
      detectSessionInUrl: false,
    },
    global: {
      // Anota a hora de cada consulta: a tarefa que evita a hibernação só age após 3 dias sem nenhuma.
      // Só depois de o servidor responder: aberto sem internet, não conta como consulta.
      fetch: (...args: Parameters<typeof fetch>) =>
        fetch(...args).then((r) => {
          marcarConsulta();
          return r;
        }),
    },
  });
  // Renova o token só com o app em primeiro plano.
  assinaturaAppState?.remove();
  const atual = cliente;
  assinaturaAppState = AppState.addEventListener("change", (estado) => {
    if (estado === "active") atual.auth.startAutoRefresh();
    else atual.auth.stopAutoRefresh();
  });
  return cliente;
}

export function supabase(): SupabaseClient {
  if (!cliente) throw new Error("Projeto Supabase não configurado.");
  return cliente;
}
