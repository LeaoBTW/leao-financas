// Nome da loja quando a compra passa por um intermediador (PicPay, Mercado Pago, PagSeguro, carteiras).
// Nesses casos a Pluggy informa o intermediador como "estabelecimento", e a loja de verdade
// só aparece na descrição: "PicPay Card Débito - Fernandaguimaraes Juiz de Fora Bra".
// (Mesma regra em supabase/functions/_shared/estabelecimento.ts e na migração 20261005150000.)

const INTERMEDIADOR =
  /\b(picpay|mercado\s*pago|mercadopago|pag\s*seguro|pagbank|samsung\s*pay|google\s*pay|apple\s*pay|institui[cç][aã]o\s+de\s+pagamento)\b/i;

export function ehIntermediador(nome: string | null | undefined): boolean {
  return !!nome && INTERMEDIADOR.test(nome);
}

/** A loja escrita na descrição, ou null se não der para separar. */
export function lojaNaDescricao(descricao: string | null | undefined): string | null {
  const d = (descricao ?? "").trim();
  let loja: string | null = null;
  const traco = d.lastIndexOf(" - ");
  if (traco >= 0) loja = d.slice(traco + 3);
  else {
    const asterisco = d.match(/^(mp|pag|pg|picpay)\s*\*\s*(.+)$/i);
    if (asterisco) loja = asterisco[2];
  }
  if (!loja) return null;
  loja = loja.replace(/\s+(bra|br|bras|brasil)$/i, "").trim();
  return loja.length >= 2 ? loja : null;
}

/**
 * Estabelecimento a gravar: a loja da descrição quando a Pluggy mandou só o intermediador.
 * Sem comerciante (Pix, TED, tarifas), só tira a loja da descrição se ela própria citar um
 * intermediador ("PicPay Card Débito - Loja"); senão devolve null, como antes. Assim um Pix
 * "Pix enviado - Fulano" não vira estabelecimento "Fulano" nem muda a chave dos gastos fixos.
 */
export function estabelecimentoReal(descricao: string | null | undefined, comerciante: string | null | undefined): string | null {
  if (comerciante && !ehIntermediador(comerciante)) return comerciante;
  if (!comerciante && !ehIntermediador(descricao)) return null;
  return lojaNaDescricao(descricao) ?? comerciante ?? null;
}
