// CPF/CNPJ formatados, nome do banco pelo código e consulta pública de CNPJ.

/** "12345678901" -> "123.456.789-01"; "12345678000190" -> "12.345.678/0001-90". */
export function formatarDocumento(doc: string | null | undefined): string | null {
  const d = (doc ?? "").replace(/\D/g, "");
  if (d.length === 11) return `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6, 9)}-${d.slice(9)}`;
  if (d.length === 14) return `${d.slice(0, 2)}.${d.slice(2, 5)}.${d.slice(5, 8)}/${d.slice(8, 12)}-${d.slice(12)}`;
  return d || null;
}

export function tipoDocumento(doc: string | null | undefined): "CPF" | "CNPJ" | "Documento" {
  const n = (doc ?? "").replace(/\D/g, "").length;
  return n === 11 ? "CPF" : n === 14 ? "CNPJ" : "Documento";
}

// Código COMPE dos bancos mais comuns.
const BANCOS: Record<string, string> = {
  "001": "Banco do Brasil",
  "004": "Banco do Nordeste",
  "021": "Banestes",
  "033": "Santander",
  "036": "Bradesco BBI",
  "037": "Banpará",
  "041": "Banrisul",
  "047": "Banese",
  "069": "Crefisa",
  "070": "BRB",
  "077": "Inter",
  "084": "Uniprime",
  "085": "Ailos",
  "093": "Pólocred",
  "097": "Credisis",
  "104": "Caixa",
  "133": "Cresol",
  "136": "Unicred",
  "197": "Stone",
  "208": "BTG Pactual",
  "212": "Banco Original",
  "218": "BS2",
  "237": "Bradesco",
  "246": "ABC Brasil",
  "260": "Nubank",
  "269": "HSBC",
  "274": "Money Plus",
  "280": "Will Bank",
  "290": "PagBank",
  "318": "BMG",
  "323": "Mercado Pago",
  "329": "QI SCD",
  "332": "Acesso",
  "336": "C6 Bank",
  "341": "Itaú",
  "364": "Efí (Gerencianet)",
  "380": "PicPay",
  "383": "Juno",
  "389": "Mercantil do Brasil",
  "403": "Cora",
  "422": "Safra",
  "450": "Fitbank",
  "461": "Asaas",
  "536": "Neon",
  "613": "Omni",
  "623": "Pan",
  "633": "Rendimento",
  "637": "Sofisa",
  "655": "BV (Votorantim)",
  "707": "Daycoval",
  "739": "Cetelem",
  "745": "Citibank",
  "746": "Modal",
  "748": "Sicredi",
  "752": "BNP Paribas",
  "756": "Sicoob",
};

/** "077" ou "77" -> "Inter (077)"; ISPB (8 dígitos) ou código desconhecido -> "Banco 12345678". */
export function nomeBanco(codigo: string | null | undefined): string | null {
  const d = (codigo ?? "").replace(/\D/g, "");
  if (!d) return null;
  if (d.length <= 3) {
    const c = d.padStart(3, "0");
    return BANCOS[c] ? `${BANCOS[c]} (${c})` : `Banco ${c}`;
  }
  return `Banco (ISPB ${d})`;
}

export interface EmpresaPublica {
  razao: string | null;
  fantasia: string | null;
  situacao: string | null;
}

/**
 * Nome de uma empresa pelo CNPJ (dados públicos da Receita, via BrasilAPI, gratuita).
 * Só para CNPJ; CPF não tem consulta pública e nunca sai do app.
 */
export async function consultarCnpj(cnpj: string): Promise<EmpresaPublica | null> {
  const d = cnpj.replace(/\D/g, "");
  if (d.length !== 14) return null;
  const r = await fetch(`https://brasilapi.com.br/api/cnpj/v1/${d}`);
  if (!r.ok) return null;
  const j = (await r.json()) as { razao_social?: string; nome_fantasia?: string; descricao_situacao_cadastral?: string };
  return {
    razao: j.razao_social?.trim() || null,
    fantasia: j.nome_fantasia?.trim() || null,
    situacao: j.descricao_situacao_cadastral?.trim() || null,
  };
}
