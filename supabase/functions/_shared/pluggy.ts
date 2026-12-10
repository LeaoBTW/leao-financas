// Cliente mínimo da API da Pluggy (https://docs.pluggy.ai).
const BASE = "https://api.pluggy.ai";

export class PluggyErro extends Error {
  constructor(public status: number, mensagem: string) {
    super(mensagem);
  }
}

// deno-lint-ignore no-explicit-any
type Json = any;

export async function autenticar(clientId: string, clientSecret: string): Promise<string> {
  const r = await fetch(`${BASE}/auth`, {
    method: "POST",
    headers: { "Content-Type": "application/json", accept: "application/json" },
    body: JSON.stringify({ clientId, clientSecret }),
  });
  if (!r.ok) {
    await r.body?.cancel();
    if (r.status === 400 || r.status === 401 || r.status === 403) {
      throw new PluggyErro(r.status, "Client ID ou Client Secret da Pluggy inválidos.");
    }
    throw new PluggyErro(r.status, `A Pluggy respondeu ${r.status} na autenticação. Tente de novo em alguns minutos.`);
  }
  const corpo = await r.json();
  if (!corpo?.apiKey) throw new PluggyErro(500, "A Pluggy não devolveu a chave de acesso.");
  return corpo.apiKey as string;
}

export function clientePluggy(apiKey: string) {
  async function get(caminho: string): Promise<Json> {
    const r = await fetch(`${BASE}${caminho}`, {
      headers: { "X-API-KEY": apiKey, accept: "application/json" },
    });
    if (!r.ok) {
      const texto = (await r.text()).slice(0, 200);
      throw new PluggyErro(r.status, `Pluggy ${r.status} em ${caminho.split("?")[0]}: ${texto}`);
    }
    return r.json();
  }

  return {
    item: (itemId: string) => get(`/items/${encodeURIComponent(itemId)}`),

    contas: async (itemId: string): Promise<Json[]> =>
      (await get(`/accounts?itemId=${encodeURIComponent(itemId)}`)).results ?? [],

    categorias: async (): Promise<Json[]> => (await get(`/categories`)).results ?? [],

    /** Investimentos da conexão. Aceita paginação por página ou por cursor. */
    investimentos: async (itemId: string): Promise<Json[]> => {
      const todos: Json[] = [];
      // Sem pageSize: o limite de itens por página de investimentos é menor que o de transações.
      const base = `/investments?itemId=${encodeURIComponent(itemId)}`;
      let caminho = `${base}&page=1`;
      for (let pagina = 1; pagina <= 50; pagina++) {
        const j = await get(caminho);
        todos.push(...(j.results ?? []));
        if (j.next) {
          const after = new URL(j.next, BASE).searchParams.get("after");
          if (!after) break;
          caminho = `${base}&after=${encodeURIComponent(after)}`;
        } else if (j.totalPages && pagina < j.totalPages) {
          caminho = `${base}&page=${pagina + 1}`;
        } else {
          break;
        }
      }
      return todos;
    },

    /**
     * Todas as transações da conta a partir da data (AAAA-MM-DD).
     * Usa GET /v2/transactions, paginado por cursor: cada resposta traz em `next`
     * o link da próxima página, de onde sai o parâmetro `after`.
     */
    /** Faturas do cartão (fechamento, vencimento, total, mínimo, pagamentos). */
    faturas: async (accountId: string): Promise<Json[]> => {
      const todas: Json[] = [];
      for (let pagina = 1; pagina <= 20; pagina++) {
        const j = await get(`/bills?accountId=${encodeURIComponent(accountId)}&page=${pagina}`);
        todas.push(...(j.results ?? []));
        if (!j.totalPages || pagina >= j.totalPages) break;
      }
      return todas;
    },

    /**
     * `completa` = false quando parou no limite de páginas com mais por vir: a lista está cortada
     * e a limpeza não pode apagar o que ficou de fora. (O /v2 não aceita pageSize.)
     */
    transacoes: async (accountId: string, desde: string): Promise<{ lista: Json[]; completa: boolean }> => {
      const todas: Json[] = [];
      const base = `/v2/transactions?accountId=${encodeURIComponent(accountId)}&dateFrom=${desde}`;
      let after: string | null = null;
      for (let pagina = 0; pagina < 1000; pagina++) {
        const j = await get(after ? `${base}&after=${encodeURIComponent(after)}` : base);
        todas.push(...(j.results ?? []));
        if (!j.next) return { lista: todas, completa: true };
        after = new URL(j.next, BASE).searchParams.get("after");
        if (!after) return { lista: todas, completa: true };
      }
      return { lista: todas, completa: false };
    },
  };
}

export type ClientePluggy = ReturnType<typeof clientePluggy>;

/**
 * Nome do banco de uma conexão. Conexões feitas pelo conector MeuPluggy
 * podem não trazer o banco de origem; nesse caso devolve null e o app
 * pede um apelido.
 */
export function nomeDoBanco(item: Json, contas: Json[]): string | null {
  const conector: string | undefined = item?.connector?.name;
  if (conector && !/meu\s*pluggy/i.test(conector)) return conector;
  // No MeuPluggy o banco não vem no conector; o nome da conta costuma trazê-lo
  // (ex.: "BANCO INTER", "PICPAY INSTITUIÇÃO DE PAGAMENTO S.A (Conta Pré-paga)").
  const ordenadas = [...contas].sort((a, b) => (a?.type === "BANK" ? 0 : 1) - (b?.type === "BANK" ? 0 : 1));
  for (const c of ordenadas) {
    const nome = limparNomeBanco(c?.name ?? c?.marketingName);
    if (nome) return nome;
  }
  return null;
}

function limparNomeBanco(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const s = v
    .replace(/\(.*?\)/g, " ")
    .split(/\s+INSTITUI[CÇ][AÃ]O\b|\s+S\.?\s?A\.?(\s|$)|\s+-\s+/i)[0]
    .replace(/\s+/g, " ")
    .trim();
  if (s.length < 2) return null;
  return s.toLowerCase().replace(/(^|\s)\S/g, (c) => c.toUpperCase());
}

export function soDigitos(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const d = v.replace(/\D/g, "");
  return d.length ? d : null;
}

/** Nome do banco só com letras e números, sem acento e sem "banco " na frente ("Banco Inter" → "inter"). */
export function bancoNaChave(banco: string | null | undefined): string {
  return (banco ?? "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .trim()
    .replace(/^banco\s+/, "")
    .replace(/[^a-z0-9]/g, "");
}

/**
 * Chave que reconhece a mesma conta vinda por duas conexões.
 * Cartão: o "número" é só o final (ex.: 1234), que pode se repetir em bancos diferentes (R019),
 * então a chave leva também o banco da conexão. Contas: agência + número já bastam.
 * (A mesma regra está em 20261006120000_correcoes_revisao.sql, para as contas já guardadas.)
 */
export function chaveDedup(conta: Json, banco?: string | null): string {
  const agencia = conta?.bankData?.transferNumber ?? "";
  const numero = conta?.number ?? "";
  if (!agencia && !numero) return `id|${conta.id}`;
  const base = `${conta.subtype ?? conta.type}|${agencia}|${numero}`;
  const b = conta?.type === "CREDIT" ? bancoNaChave(banco) : "";
  return b ? `${base}|b:${b}` : base;
}

/** Forma de pagamento legível a partir dos campos da Pluggy / Open Finance. */
export function formaPagamento(t: Json, tipoConta: string): string {
  if (tipoConta === "CREDIT") return "cartao_credito";
  const metodo = String(t?.paymentData?.paymentMethod ?? "").toUpperCase();
  const op = String(t?.operationType ?? "").toUpperCase();
  const s = `${metodo} ${op}`;
  if (s.includes("PIX")) return "pix";
  if (/TED|DOC|TRANSFERENCIA/.test(s)) return "transferencia";
  if (/BOLETO|CONVENIO/.test(s)) return "boleto";
  if (s.includes("CARTAO")) return "debito";
  if (s.includes("SAQUE")) return "saque";
  if (s.includes("TARIFA")) return "tarifa";
  return "outro";
}

/** Renda fixa x renda variável a partir do tipo e subtipo da Pluggy. */
export function classeInvestimento(inv: Json): "renda_fixa" | "renda_variavel" {
  const tipo = String(inv?.type ?? "");
  const subtipo = String(inv?.subtype ?? "");
  if (tipo === "FIXED_INCOME") return "renda_fixa";
  if (tipo === "SECURITY") return "renda_fixa"; // previdência
  if (tipo === "MUTUAL_FUND" && subtipo === "FIXED_INCOME_FUND") return "renda_fixa";
  return "renda_variavel";
}

export function chaveInvestimento(inv: Json): string {
  // Vários CDBs podem ter o mesmo nome (ex.: Porquinhos do Inter); compra, vencimento e valor aplicado os diferenciam.
  const dia = (v: unknown) => (typeof v === "string" ? v.slice(0, 10) : "");
  return [
    inv?.type ?? "",
    inv?.subtype ?? "",
    inv?.number ?? inv?.isin ?? inv?.code ?? "",
    inv?.name ?? "",
    inv?.issuer ?? "",
    dia(inv?.purchaseDate ?? inv?.issueDate),
    dia(inv?.dueDate),
    inv?.amountOriginal ?? "",
  ].join("|");
}

/** Dia 1 do mês atual no horário de Brasília (AAAA-MM-01). */
export function mesAtualBrasil(): string {
  return new Date(Date.now() - 3 * 3600_000).toISOString().slice(0, 7) + "-01";
}
