import { createClient } from "npm:@supabase/supabase-js@2";

// Cliente com service_role: só existe dentro das Edge Functions, nunca no app.
export const admin = createClient(
  Deno.env.get("SUPABASE_URL")!,
  Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
  { auth: { persistSession: false, autoRefreshToken: false } },
);

/** Devolve o id do usuário logado a partir do token enviado pelo app, ou null. */
export async function usuarioDaRequisicao(req: Request): Promise<string | null> {
  const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "").trim();
  if (!token) return null;
  const { data, error } = await admin.auth.getUser(token);
  if (error || !data.user) return null;
  return data.user.id;
}

export interface Credenciais {
  client_id: string;
  client_secret: string;
}

/** Lê Client ID e Client Secret (este último vem do Vault). */
export async function credenciaisDoUsuario(userId: string): Promise<Credenciais | null> {
  const { data, error } = await admin.rpc("obter_credenciais_pluggy", { p_user: userId });
  if (error) throw new Error(`Falha ao ler credenciais: ${error.message}`);
  const linha = Array.isArray(data) ? data[0] : data;
  if (!linha?.client_id || !linha?.client_secret) return null;
  return linha as Credenciais;
}
