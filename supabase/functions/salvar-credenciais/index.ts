// Recebe Client ID e Client Secret da Pluggy, confere com a Pluggy e guarda
// o Secret criptografado no Vault. O Secret nunca é devolvido nem registrado em log.
import { json, lerCorpo, preflight } from "../_shared/http.ts";
import { admin, usuarioDaRequisicao } from "../_shared/supabase.ts";
import { autenticar, PluggyErro } from "../_shared/pluggy.ts";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return preflight();
  if (req.method !== "POST") return json({ erro: "Método não permitido." }, 405);

  const userId = await usuarioDaRequisicao(req);
  if (!userId) return json({ erro: "Faça login de novo." }, 401);

  const corpo = await lerCorpo(req);
  const clientId = String(corpo.clientId ?? "").trim();
  const clientSecret = String(corpo.clientSecret ?? "").trim();
  if (!clientId || !clientSecret) {
    return json({ erro: "Informe o Client ID e o Client Secret." }, 400);
  }

  try {
    await autenticar(clientId, clientSecret);
  } catch (e) {
    const status = e instanceof PluggyErro && e.status < 500 ? 400 : 502;
    return json({ erro: e instanceof Error ? e.message : "Falha ao falar com a Pluggy." }, status);
  }

  const { error } = await admin.rpc("salvar_credenciais_pluggy", {
    p_user: userId,
    p_client_id: clientId,
    p_secret: clientSecret,
  });
  if (error) {
    console.error("salvar_credenciais_pluggy falhou:", error.code);
    return json({ erro: "Não foi possível salvar as credenciais." }, 500);
  }

  // Liga a sincronização diária automática (idempotente).
  const { error: erroAgenda } = await admin.rpc("garantir_agendamento", {
    p_url: Deno.env.get("SUPABASE_URL"),
  });
  if (erroAgenda) console.error("garantir_agendamento falhou:", erroAgenda.message);

  return json({ ok: true, clientId, agendamentoDiario: !erroAgenda });
});
