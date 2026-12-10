// Sincroniza contas e transações da Pluggy para o banco.
// Chamada pelo app (usuário logado) ou pelo agendamento diário (x-cron-secret).
// Responde na hora com o id do registro em sync_log e trabalha em segundo plano.
import { json, lerCorpo, mensagem, preflight } from "../_shared/http.ts";
import { estabelecimentoReal } from "../_shared/estabelecimento.ts";
import { admin, credenciaisDoUsuario, usuarioDaRequisicao } from "../_shared/supabase.ts";
import {
  autenticar,
  chaveDedup,
  chaveInvestimento,
  classeInvestimento,
  mesAtualBrasil,
  type ClientePluggy,
  clientePluggy,
  formaPagamento,
  nomeDoBanco,
  soDigitos,
} from "../_shared/pluggy.ts";

declare const EdgeRuntime: { waitUntil(p: Promise<unknown>): void };

const DIAS_PRIMEIRA_VEZ = 365;
const DIAS_DE_FOLGA = 10;
const DIA_MS = 86_400_000;

/** Período pedido pelo app: completo = últimos 365 dias; desde = a partir de uma data. */
interface Periodo {
  completo: boolean;
  desde: string | null;
}
const LOTE = 500;

interface Resumo {
  conexoes: number;
  contas: number;
  transacoes: number;
  faturas: number;
  removidas: number;
  investimentos: number;
  erros: string[];
  avisos: string[];
}

function iguais(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let dif = 0;
  for (let i = 0; i < a.length; i++) dif |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return dif === 0;
}

function diaISO(d: Date): string {
  return d.toISOString().slice(0, 10);
}

function dataOuNull(v: unknown): string | null {
  return typeof v === "string" && v.length >= 10 ? v.slice(0, 10) : null;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return preflight();
  if (req.method !== "POST") return json({ erro: "Método não permitido." }, 405);

  const segredoCron = req.headers.get("x-cron-secret");
  let usuarios: string[];
  let origem: "app" | "cron";

  if (segredoCron) {
    const { data: esperado } = await admin.rpc("obter_cron_secret");
    if (typeof esperado !== "string" || !iguais(segredoCron, esperado)) {
      return json({ erro: "Não autorizado." }, 401);
    }
    const { data } = await admin.from("pluggy_credentials").select("user_id");
    usuarios = (data ?? []).map((r: { user_id: string }) => r.user_id);
    origem = "cron";
  } else {
    const userId = await usuarioDaRequisicao(req);
    if (!userId) return json({ erro: "Faça login de novo." }, 401);
    usuarios = [userId];
    origem = "app";
  }

  const corpo = await lerCorpo(req);
  const periodo: Periodo = { completo: corpo.completo === true, desde: null };
  if (typeof corpo.desde === "string") {
    const d = new Date(`${corpo.desde.slice(0, 10)}T00:00:00Z`);
    if (!/^\d{4}-\d{2}-\d{2}/.test(corpo.desde) || Number.isNaN(d.getTime()) || d.getTime() > Date.now() || d.getUTCFullYear() < 2000) {
      return json({ erro: "Data inicial inválida." }, 400);
    }
    periodo.desde = diaISO(d);
  }
  const iniciados: { logId: string; jaRodando: boolean }[] = [];

  for (const userId of usuarios) {
    // Evita duas sincronizações ao mesmo tempo para o mesmo usuário.
    const cincoMinAtras = new Date(Date.now() - 5 * 60_000).toISOString();
    const { data: rodando } = await admin
      .from("sync_log")
      .select("id")
      .eq("user_id", userId)
      .eq("status", "rodando")
      .gte("inicio", cincoMinAtras)
      .limit(1);
    if (rodando?.length) {
      // Pedido de período (12 meses, desde uma data) não pode virar "concluído" pegando carona
      // numa sincronização normal que já está rodando: o período pedido não seria baixado.
      if (origem === "app" && (periodo.completo || periodo.desde)) {
        return json({ erro: "Já há uma sincronização em andamento. Espere terminar (cerca de 1 minuto) e peça de novo." }, 409);
      }
      iniciados.push({ logId: rodando[0].id, jaRodando: true });
      continue;
    }

    const { data: log, error } = await admin
      .from("sync_log")
      .insert({ user_id: userId, origem, status: "rodando" })
      .select("id")
      .single();
    if (error || !log) {
      console.error("sync_log:", error?.message);
      continue;
    }
    iniciados.push({ logId: log.id, jaRodando: false });
    EdgeRuntime.waitUntil(sincronizarUsuario(userId, log.id, periodo));
  }

  if (origem === "app" && iniciados.length === 0) {
    return json({ erro: "Não foi possível iniciar a sincronização." }, 500);
  }
  return json(origem === "app" ? { ok: true, ...iniciados[0] } : { ok: true, usuarios: iniciados.length }, 202);
});

async function sincronizarUsuario(userId: string, logId: string, periodo: Periodo) {
  const resumo: Resumo = { conexoes: 0, contas: 0, transacoes: 0, faturas: 0, removidas: 0, investimentos: 0, erros: [], avisos: [] };
  try {
    const cred = await credenciaisDoUsuario(userId);
    if (!cred) throw new Error("Credenciais da Pluggy não cadastradas.");
    const pluggy = clientePluggy(await autenticar(cred.client_id, cred.client_secret));

    try {
      await sincronizarCategorias(pluggy);
    } catch (e) {
      resumo.erros.push(`categorias: ${mensagem(e)}`);
    }

    const { data: conexoes, error } = await admin
      .from("connections")
      .select("id, item_id, banco, ultima_sincronizacao, pluggy_atualizado_em")
      .eq("user_id", userId);
    if (error) throw new Error(error.message);

    for (const c of conexoes ?? []) {
      try {
        await sincronizarConexao(pluggy, userId, c, periodo, resumo);
        resumo.conexoes++;
      } catch (e) {
        resumo.erros.push(`conexão ${c.item_id}: ${mensagem(e)}`);
        await admin.from("connections").update({ erro: mensagem(e) }).eq("id", c.id);
      }
    }

    const { error: erroPos } = await admin.rpc("pos_sincronizacao", { p_user: userId });
    if (erroPos) resumo.erros.push(`pós-processamento: ${erroPos.message}`);
    // Parcelas novas de compras com tag na compra inteira recebem a tag.
    const { error: erroTags } = await admin.rpc("herdar_tags_compras", { p_user: userId });
    if (erroTags) resumo.avisos.push(`tags das compras parceladas: ${erroTags.message}`);

    const status = resumo.erros.length === 0 ? "ok" : resumo.conexoes > 0 ? "parcial" : "erro";
    await finalizar(logId, status, resumo);
  } catch (e) {
    resumo.erros.push(mensagem(e));
    await finalizar(logId, "erro", resumo);
  }
}

async function finalizar(logId: string, status: string, resumo: Resumo) {
  await admin.from("sync_log").update({ status, fim: new Date().toISOString(), resumo }).eq("id", logId);
}

async function sincronizarCategorias(pluggy: ClientePluggy) {
  const categorias = await pluggy.categorias();
  if (!categorias.length) return;
  const { error } = await admin.from("pluggy_categories").upsert(
    categorias.map((c) => ({
      id: String(c.id),
      descricao: c.description ?? null,
      descricao_pt: c.descriptionTranslated ?? null,
      pai_id: c.parentId ?? null,
      pai_descricao: c.parentDescription ?? null,
    })),
    { onConflict: "id" },
  );
  if (error) throw new Error(error.message);
}

async function sincronizarConexao(
  pluggy: ClientePluggy,
  userId: string,
  c: { id: string; item_id: string; banco: string | null; ultima_sincronizacao: string | null; pluggy_atualizado_em: string | null },
  periodo: Periodo,
  resumo: Resumo,
) {
  const agora = new Date().toISOString();
  const item = await pluggy.item(c.item_id);
  const contas = await pluggy.contas(c.item_id);

  const atualizacao: Record<string, unknown> = {
    status: item.status ?? null,
    erro: item.error?.message ?? null,
    // lastUpdatedAt = última vez que o banco entregou dados com sucesso (updatedAt muda em qualquer alteração do item).
    pluggy_atualizado_em: item.lastUpdatedAt ?? item.updatedAt ?? null,
  };
  if (!c.banco) atualizacao.banco = nomeDoBanco(item, contas);
  await admin.from("connections").update(atualizacao).eq("id", c.id);
  // Banco da conexão: entra na chave dos cartões (R019).
  const banco = (c.banco ?? atualizacao.banco ?? null) as string | null;

  if (contas.length) {
    const { error } = await admin.from("accounts").upsert(
      contas.map((a) => ({
        id: a.id,
        user_id: userId,
        connection_id: c.id,
        tipo: a.type,
        subtipo: a.subtype ?? null,
        nome: a.marketingName ?? a.name ?? null,
        numero: a.number ?? null,
        agencia_conta: a.bankData?.transferNumber ?? null,
        titular_documento: soDigitos(a.taxNumber),
        saldo: a.balance ?? null,
        limite_credito: a.creditData?.creditLimit ?? null,
        limite_disponivel: a.creditData?.availableCreditLimit ?? null,
        fechamento_fatura: dataOuNull(a.creditData?.balanceCloseDate),
        vencimento_fatura: dataOuNull(a.creditData?.balanceDueDate),
        chave_dedup: chaveDedup(a, banco),
        atualizado_em: agora,
      })),
      { onConflict: "id" },
    );
    if (error) throw new Error(`contas: ${error.message}`);
  }

  // Marca duplicadas antes de buscar transações, para não baixar a mesma conta duas vezes.
  const { error: erroDup } = await admin.rpc("marcar_contas_duplicadas", { p_user: userId });
  if (erroDup) throw new Error(`duplicadas: ${erroDup.message}`);

  const { data: todasValidas, error: erroValidas } = await admin
    .from("accounts")
    .select("id, tipo, buscar_completo")
    .eq("connection_id", c.id)
    .is("duplicada_de", null);
  if (erroValidas) throw new Error(erroValidas.message);
  // Só as contas que a Pluggy ainda devolve nesta conexão (uma conta encerrada ou que saiu do
  // consentimento daria erro ou lista vazia, e a limpeza apagaria o histórico dela).
  const naPluggy = new Set(contas.map((a) => a.id));
  const validas = ((todasValidas ?? []) as { id: string; tipo: string; buscar_completo: boolean }[]).filter((v) => naPluggy.has(v.id));
  const foraDaPluggy = (todasValidas ?? []).length - validas.length;
  if (foraDaPluggy > 0) resumo.avisos.push(`${c.banco ?? "Conexão"}: ${foraDaPluggy} conta(s) não vieram nesta conexão; o histórico delas foi mantido.`);

  // Janela incremental: desde a última vez que o banco entregou dados (não a última vez que o app
  // sincronizou), para não perder os dias em que o banco ficou parado.
  const anteriorDoBanco = c.pluggy_atualizado_em ? new Date(c.pluggy_atualizado_em).getTime() : Infinity;
  const ultimaSync = c.ultima_sincronizacao ? new Date(c.ultima_sincronizacao).getTime() : null;
  const limitePrimeiraVez = Date.now() - DIAS_PRIMEIRA_VEZ * DIA_MS;
  let maisAntigaDaConexao: string | null = null;
  let menorDesde: string | null = null;

  for (const conta of validas) {
    // Conta sem nada salvo (nova, ou que deixou de ser duplicada) busca o histórico inteiro.
    const { count: jaTem } = await admin.from("transactions").select("id", { count: "exact", head: true }).eq("account_id", conta.id).limit(1);
    const completa = periodo.completo || !ultimaSync || conta.buscar_completo || !jaTem;
    const base = periodo.desde
      ? new Date(`${periodo.desde}T00:00:00Z`)
      : completa
        ? new Date(limitePrimeiraVez)
        : new Date(Math.max(limitePrimeiraVez, Math.min(ultimaSync!, anteriorDoBanco) - DIAS_DE_FOLGA * DIA_MS));
    const incremental = !periodo.desde && !completa;
    const desde = diaISO(base);
    if (!menorDesde || desde < menorDesde) menorDesde = desde;

    const { lista: transacoes, completa: listaCompleta } = await pluggy.transacoes(conta.id, desde);
    const linhas = transacoes.map((t) => {
      const cartao = t.creditCardMetadata ?? {};
      const pagamento = t.paymentData ?? {};
      const parcelas = Number(cartao.totalInstallments ?? 0);
      const valor = Number(t.amount ?? 0);
      return {
        id: t.id,
        user_id: userId,
        account_id: conta.id,
        data: t.date,
        descricao: t.description ?? t.descriptionRaw ?? "",
        valor: Math.abs(valor),
        sentido: t.type ? (t.type === "CREDIT" ? "entrada" : "saida") : (valor < 0 ? "saida" : "entrada"),
        status: t.status ?? null,
        forma_pagamento: formaPagamento(t, conta.tipo),
        pluggy_categoria_id: t.categoryId ?? null,
        parcela_atual: parcelas > 1 ? cartao.installmentNumber ?? null : null,
        total_parcelas: parcelas > 1 ? parcelas : null,
        valor_total_compra: parcelas > 1 ? cartao.totalAmount ?? null : null,
        fatura_id: cartao.billId ?? null,
        estabelecimento: estabelecimentoReal(t.description ?? t.descriptionRaw, t.merchant?.name ?? t.merchant?.businessName),
        pagador_documento: soDigitos(pagamento.payer?.documentNumber?.value),
        recebedor_documento: soDigitos(pagamento.receiver?.documentNumber?.value),
        bruto: t,
        atualizado_em: agora,
      };
    });

    for (let i = 0; i < linhas.length; i += LOTE) {
      const { error } = await admin.from("transactions").upsert(linhas.slice(i, i + LOTE), { onConflict: "id" });
      if (error) throw new Error(`transações: ${error.message}`);
    }

    const maisAntiga = linhas.reduce<string | null>((m, l) => (!m || l.data < m ? l.data : m), null);
    if (maisAntiga && (!maisAntigaDaConexao || maisAntiga < maisAntigaDaConexao)) maisAntigaDaConexao = maisAntiga;

    // Limpeza (transações que sumiram do banco, ex.: pendente que virou confirmada com outro id).
    // Fora da janela incremental, fica dentro do que o banco devolveu: pedir 12 meses a um banco que
    // guarda 90 dias não pode apagar o que o app já tinha salvo antes disso. Lista vazia ou cortada: não limpa.
    let removidas = 0;
    const limiteLimpeza = !listaCompleta
      ? null
      : incremental
        ? desde
        : maisAntiga
          ? // Depois de trocar a conta principal, o histórico movido da conta antiga tem outros ids:
            // a limpeza inclui o dia mais antigo que o banco devolveu (senão a compra daquele dia fica em dobro).
            diaISO(new Date(new Date(maisAntiga).getTime() - (conta.buscar_completo ? DIA_MS : 0)))
          : null;
    if (!listaCompleta) resumo.avisos.push(`conta ${conta.id.slice(0, 8)}: muitas transações no período; a limpeza foi pulada.`);
    if (limiteLimpeza) {
      const { data, error: erroRem } = await admin.rpc("remover_transacoes_ausentes", {
        p_account: conta.id,
        p_desde: limiteLimpeza > desde ? limiteLimpeza : desde,
        p_ids: linhas.map((l) => l.id),
      });
      if (erroRem) throw new Error(`limpeza: ${erroRem.message}`);
      removidas = Number(data ?? 0);
    }

    if (conta.tipo === "CREDIT") {
      try {
        resumo.faturas += await sincronizarFaturas(pluggy, userId, conta.id, agora);
      } catch (e) {
        // Nem todo banco entrega faturas pelo Open Finance; o app estima pelas compras.
        resumo.avisos.push(`faturas do cartão ${conta.id.slice(0, 8)}: ${mensagem(e)}`);
      }
    }

    if (conta.buscar_completo) await admin.from("accounts").update({ buscar_completo: false }).eq("id", conta.id);

    resumo.contas++;
    resumo.transacoes += linhas.length;
    resumo.removidas += removidas;
  }

  const desde = menorDesde ?? diaISO(new Date());
  if (periodo.desde && maisAntigaDaConexao && diaISO(new Date(maisAntigaDaConexao)) > desde) {
    const [a, m, d] = diaISO(new Date(maisAntigaDaConexao)).split("-");
    resumo.avisos.push(`${c.banco ?? "Conexão"}: o banco entregou dados a partir de ${d}/${m}/${a}.`);
  }

  // Poupança e investimentos: saldo atual + registro do mês para o histórico.
  const mes = mesAtualBrasil();
  // Só as poupanças aqui; os investimentos são apagados depois que a Pluggy responder (se ela falhar,
  // o registro do mês continua com o que já havia).
  await admin.from("historico_saldos").delete().eq("connection_id", c.id).eq("mes", mes).like("chave", "conta|%");
  const poupancas = contas.filter((a) => a.subtype === "SAVINGS_ACCOUNT");
  if (poupancas.length) {
    const { error } = await admin.from("historico_saldos").upsert(
      poupancas.map((a) => ({
        user_id: userId,
        chave: `conta|${chaveDedup(a)}`,
        mes,
        classe: "poupanca",
        nome: a.marketingName ?? a.name ?? "Poupança",
        saldo: Number(a.balance ?? 0),
        connection_id: c.id,
        atualizado_em: agora,
      })),
      { onConflict: "user_id,chave,mes" },
    );
    if (error) resumo.avisos.push(`histórico da poupança: ${error.message}`);
  }

  try {
    resumo.investimentos += await sincronizarInvestimentos(pluggy, userId, c.id, c.item_id, agora, mes);
  } catch (e) {
    // Nem toda conexão compartilha investimentos; não é erro da sincronização.
    resumo.avisos.push(`investimentos ${c.item_id}: ${mensagem(e)}`);
  }

  await admin.from("connections").update({ ultima_sincronizacao: agora }).eq("id", c.id);
}

async function sincronizarFaturas(pluggy: ClientePluggy, userId: string, accountId: string, agora: string): Promise<number> {
  const faturas = await pluggy.faturas(accountId);
  if (!faturas.length) return 0;
  const linhas = faturas.map((f) => {
    const pagamentos: { date?: string; amount?: number }[] = Array.isArray(f.payments) ? f.payments : [];
    const datas = pagamentos.map((p) => dataOuNull(p.date)).filter((d): d is string => !!d).sort();
    return {
      id: f.id,
      user_id: userId,
      account_id: accountId,
      vencimento: dataOuNull(f.dueDate),
      fechamento: dataOuNull(f.billClosingDate),
      total: numero(f.totalAmount),
      minimo: numero(f.minimumPaymentAmount),
      parcelavel: typeof f.allowsInstallments === "boolean" ? f.allowsInstallments : null,
      valor_pago: pagamentos.length ? pagamentos.reduce((s, p) => s + Math.abs(Number(p.amount ?? 0)), 0) : null,
      pago_em: datas.length ? datas[datas.length - 1] : null,
      encargos: Array.isArray(f.financeCharges) ? f.financeCharges : null,
      bruto: f,
      atualizado_em: agora,
    };
  });
  const { error } = await admin.from("faturas").upsert(linhas, { onConflict: "id" });
  if (error) throw new Error(error.message);
  return linhas.length;
}

function numero(v: unknown): number | null {
  const n = Number(v);
  return v === null || v === undefined || Number.isNaN(n) ? null : n;
}

async function sincronizarInvestimentos(
  pluggy: ClientePluggy,
  userId: string,
  connectionId: string,
  itemId: string,
  agora: string,
  mes: string,
): Promise<number> {
  const lista = await pluggy.investimentos(itemId);
  // A Pluggy respondeu: agora o registro do mês dos investimentos desta conexão pode ser refeito.
  const { error: erroHist } = await admin.from("historico_saldos").delete().eq("connection_id", connectionId).eq("mes", mes).like("chave", "inv|%");
  if (erroHist) throw new Error(`histórico: ${erroHist.message}`);
  const linhas = lista.map((i) => ({
    id: i.id,
    user_id: userId,
    connection_id: connectionId,
    classe: classeInvestimento(i),
    tipo: i.type ?? "OTHER",
    subtipo: i.subtype ?? null,
    nome: i.name ?? null,
    codigo: i.code ?? null,
    emissor: i.issuer ?? null,
    instituicao: i.institution?.name ?? null,
    saldo: numero(i.balance) ?? 0,
    valor_bruto: numero(i.amount),
    valor_aplicado: numero(i.amountOriginal),
    lucro: numero(i.amountProfit),
    quantidade: numero(i.quantity),
    taxa: numero(i.rate),
    tipo_taxa: i.rateType ?? null,
    taxa_fixa_anual: numero(i.fixedAnnualRate),
    rent_mes: numero(i.lastMonthRate),
    rent_12m: numero(i.lastTwelveMonthsRate),
    rent_ano: numero(i.annualRate),
    vencimento: typeof i.dueDate === "string" ? i.dueDate.slice(0, 10) : null,
    data_compra: typeof i.purchaseDate === "string" ? i.purchaseDate.slice(0, 10) : null,
    status: i.status ?? null,
    chave_dedup: chaveInvestimento(i),
    atualizado_em: agora,
    bruto: i,
  }));

  if (linhas.length) {
    const { error } = await admin.from("investments").upsert(linhas, { onConflict: "id" });
    if (error) throw new Error(error.message);
  }
  // Investimentos que sumiram da conexão (resgatados ou vencidos).
  const ids = linhas.map((l) => l.id);
  let limpeza = admin.from("investments").delete().eq("connection_id", connectionId);
  if (ids.length) limpeza = limpeza.not("id", "in", `(${ids.map((x) => `"${x}"`).join(",")})`);
  const { error: erroLimpeza } = await limpeza;
  if (erroLimpeza) throw new Error(`limpeza de investimentos: ${erroLimpeza.message}`);

  const ativos = linhas.filter((l) => l.status !== "TOTAL_WITHDRAWAL");
  if (ativos.length) {
    // Se dois investimentos tiverem a mesma chave, o registro do mês guarda a soma dos dois.
    const porChave = new Map<string, { classe: string; nome: string | null; saldo: number }>();
    for (const l of ativos) {
      const atual = porChave.get(l.chave_dedup);
      porChave.set(l.chave_dedup, { classe: l.classe, nome: l.nome, saldo: (atual?.saldo ?? 0) + Number(l.saldo) });
    }
    const { error } = await admin.from("historico_saldos").upsert(
      [...porChave.entries()].map(([chave, l]) => ({
        user_id: userId,
        chave: `inv|${chave}`,
        mes,
        classe: l.classe,
        nome: l.nome,
        saldo: Math.round(l.saldo * 100) / 100,
        connection_id: connectionId,
        atualizado_em: agora,
      })),
      { onConflict: "user_id,chave,mes" },
    );
    if (error) throw new Error(`histórico: ${error.message}`);
  }
  return ativos.length;
}
