// Confere um id de conexão (item) do MeuPluggy e mostra banco e contas.
// Com { salvar: true }, grava a conexão para ser sincronizada.
import { json, lerCorpo, mensagem, preflight } from "../_shared/http.ts";
import { admin, credenciaisDoUsuario, usuarioDaRequisicao } from "../_shared/supabase.ts";
import { autenticar, clientePluggy, nomeDoBanco, PluggyErro } from "../_shared/pluggy.ts";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return preflight();
  if (req.method !== "POST") return json({ erro: "Método não permitido." }, 405);

  const userId = await usuarioDaRequisicao(req);
  if (!userId) return json({ erro: "Faça login de novo." }, 401);

  const corpo = await lerCorpo(req);
  const itemId = String(corpo.itemId ?? "").trim();
  const salvar = corpo.salvar === true;
  const apelido = typeof corpo.apelido === "string" ? corpo.apelido.trim() : undefined;
  if (!/^[0-9a-f-]{36}$/i.test(itemId)) {
    return json({ erro: "O id da conexão tem 36 caracteres, no formato xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx." }, 400);
  }

  try {
    const cred = await credenciaisDoUsuario(userId);
    if (!cred) return json({ erro: "Cadastre primeiro o Client ID e o Client Secret da Pluggy." }, 400);

    const pluggy = clientePluggy(await autenticar(cred.client_id, cred.client_secret));

    let item;
    try {
      item = await pluggy.item(itemId);
    } catch (e) {
      if (e instanceof PluggyErro && e.status === 404) {
        return json({
          erro: "Conexão não encontrada. Confira o id e se ela foi vinculada à sua aplicação pelo conector MeuPluggy.",
        }, 404);
      }
      throw e;
    }
    const contas = await pluggy.contas(itemId);
    const banco = nomeDoBanco(item, contas);

    if (salvar) {
      const linha: Record<string, unknown> = {
        user_id: userId,
        item_id: itemId,
        banco,
        status: item.status ?? null,
        erro: item.error?.message ?? null,
        pluggy_atualizado_em: item.lastUpdatedAt ?? item.updatedAt ?? null,
      };
      if (apelido !== undefined) linha.apelido = apelido || null;
      const { error } = await admin.from("connections").upsert(linha, { onConflict: "user_id,item_id" });
      if (error) throw new Error(`Falha ao salvar a conexão: ${error.message}`);
    }

    return json({
      ok: true,
      salva: salvar,
      conexao: {
        itemId,
        banco,
        bancoIdentificado: banco !== null,
        conector: item.connector?.name ?? null,
        status: item.status ?? null,
        atualizadoEm: item.lastUpdatedAt ?? item.updatedAt ?? null,
      },
      contas: contas.map((c) => ({
        nome: c.marketingName ?? c.name ?? null,
        tipo: c.type,
        subtipo: c.subtype ?? null,
        numero: c.number ?? null,
        saldo: c.balance ?? null,
      })),
    });
  } catch (e) {
    console.error("validar-conexao:", mensagem(e));
    return json({ erro: mensagem(e) }, 502);
  }
});
