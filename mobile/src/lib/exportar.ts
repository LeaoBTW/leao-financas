// Exporta transações para CSV (abre no Excel e no Google Planilhas) e abre o menu de compartilhar.
import { Directory, File, Paths } from "expo-file-system";
import * as Sharing from "expo-sharing";
import { supabase } from "@/lib/supabase";
import { type Fatura, nomeDaCategoria, type Transacao } from "@/dados/consultas";
import type { Tag } from "@/dados/tags";
import { ehIntermediador, estabelecimentoReal } from "./estabelecimento";
import { formatarDocumento, nomeBanco } from "./documentos";

const dois = (n: number) => String(n).padStart(2, "0");
const PASTA = "exportacoes";

/** Apaga os CSVs gerados antes (ficam no cache do app até a próxima exportação ou até sair da conta). */
export function apagarExportacoes(): void {
  try {
    const pasta = new Directory(Paths.cache, PASTA);
    if (pasta.exists) pasta.delete();
  } catch {
    // o Android limpa o cache sozinho quando precisar de espaço
  }
}

/** Texto numa célula, entre aspas. Começando com = + - @ (ou tab/enter), o Excel trataria como fórmula (R069). */
export function celulaTexto(v: string | null | undefined): string {
  const t = (v ?? "").replace(/\r?\n/g, " ");
  const seguro = /^[=+\-@\t\r]/.test(t) ? `'${t}` : t;
  return `"${seguro.replace(/"/g, '""')}"`;
}

/** Número sem aspas e com vírgula: o Excel em português lê como número (dá para somar). */
export function celulaNumero(v: number | null | undefined): string {
  return v == null || !Number.isFinite(v) ? "" : v.toFixed(2).replace(".", ",");
}

const dataBr = (iso: string | null | undefined) => {
  if (!iso) return "";
  const [a, m, d] = iso.slice(0, 10).split("-");
  return `${d}/${m}/${a}`;
};

interface Extras {
  pagador_nome: string | null;
  recebedor_nome: string | null;
  pagador_banco: string | null;
  recebedor_banco: string | null;
  estabelecimento_razao: string | null;
  pagamento_metodo: string | null;
}

/** Nomes de quem pagou e recebeu (não vêm nas listas, só no detalhe): busca em lotes. */
async function buscarExtras(ids: string[]): Promise<Map<string, Extras>> {
  const mapa = new Map<string, Extras>();
  for (let i = 0; i < ids.length; i += 150) {
    const { data, error } = await supabase()
      .from("v_transacoes")
      .select("id, pagador_nome, recebedor_nome, pagador_banco, recebedor_banco, estabelecimento_razao, pagamento_metodo")
      .in("id", ids.slice(i, i + 150));
    if (error) throw new Error(error.message);
    for (const x of (data ?? []) as (Extras & { id: string })[]) mapa.set(x.id, x);
  }
  return mapa;
}

const FORMAS: Record<string, string> = {
  cartao_credito: "Cartão de crédito",
  pix: "Pix",
  transferencia: "Transferência",
  boleto: "Boleto",
  debito: "Cartão de débito",
  saque: "Saque",
  tarifa: "Tarifa",
  outro: "Outro",
};

const banco = (codigo: string | null | undefined) => (codigo ? nomeBanco(codigo) ?? codigo : "");

/** Monta o texto do CSV (separado para poder testar sem o celular). */
export function montarCsv(
  transacoes: Transacao[],
  extras: Map<string, Extras>,
  opcoes: { faturas?: Fatura[]; tags?: Tag[] } = {},
): string {
  const vencimento = new Map((opcoes.faturas ?? []).map((f) => [f.id, f.vencimento]));
  const nomeTag = new Map((opcoes.tags ?? []).map((g) => [g.id, g.nome]));

  const cabecalho = [
    "Data", "Hora", "Descrição", "Valor", "Tipo", "Conta", "Banco", "Categoria", "Estabelecimento",
    "Quem pagou", "CPF/CNPJ de quem pagou", "Banco de quem pagou",
    "Quem recebeu", "CPF/CNPJ de quem recebeu", "Banco de quem recebeu",
    "Pago via", "Forma de pagamento", "Parcela", "Valor total da compra", "Vencimento da fatura",
    "Entre suas contas", "Status", "Anotação", "Tags",
  ].map(celulaTexto);

  const linhas = transacoes.map((t) => {
    const d = new Date(t.data);
    const x = extras.get(t.id);
    const valor = (t.sentido === "saida" ? -1 : 1) * Number(t.valor);
    const intermediador = ehIntermediador(x?.estabelecimento_razao)
      ? x?.estabelecimento_razao
      : ehIntermediador(t.estabelecimento)
        ? t.estabelecimento
        : null;
    return [
      celulaTexto(`${dois(d.getDate())}/${dois(d.getMonth() + 1)}/${d.getFullYear()}`),
      celulaTexto(`${dois(d.getHours())}:${dois(d.getMinutes())}`),
      celulaTexto(t.descricao),
      celulaNumero(valor),
      celulaTexto(t.sentido === "saida" ? "Saída" : "Entrada"),
      celulaTexto(t.conta_nome),
      celulaTexto(t.banco),
      celulaTexto(nomeDaCategoria(t)),
      celulaTexto(estabelecimentoReal(t.descricao, t.estabelecimento)),
      celulaTexto(x?.pagador_nome),
      celulaTexto(formatarDocumento(t.pagador_documento)),
      celulaTexto(banco(x?.pagador_banco)),
      celulaTexto(x?.recebedor_nome),
      celulaTexto(formatarDocumento(t.recebedor_documento)),
      celulaTexto(banco(x?.recebedor_banco)),
      celulaTexto(intermediador),
      celulaTexto(t.forma_pagamento ? FORMAS[t.forma_pagamento] ?? t.forma_pagamento : x?.pagamento_metodo),
      celulaTexto(t.total_parcelas ? `${t.parcela_atual}/${t.total_parcelas}` : ""),
      celulaNumero(t.valor_total_compra != null ? Number(t.valor_total_compra) : null),
      celulaTexto(t.fatura_id ? dataBr(vencimento.get(t.fatura_id)) : ""),
      celulaTexto(t.interno ? "Sim" : "Não"),
      celulaTexto(t.status === "PENDING" ? "Pendente" : t.manual ? "Manual" : "Confirmada"),
      celulaTexto(t.anotacao),
      celulaTexto((t.tags ?? []).map((id) => nomeTag.get(id)).filter(Boolean).join(", ")),
    ];
  });
  // BOM + ";" para o Excel em português abrir com acentos e colunas certas.
  return "﻿" + [cabecalho, ...linhas].map((l) => l.join(";")).join("\r\n");
}

export async function exportarCsv(
  nomeArquivo: string,
  transacoes: Transacao[],
  opcoes: { faturas?: Fatura[]; tags?: Tag[] } = {},
): Promise<void> {
  const extras = await buscarExtras(transacoes.filter((t) => !t.manual).map((t) => t.id));
  const conteudo = montarCsv(transacoes, extras, opcoes);

  // Não dá para apagar logo depois de compartilhar (o app de destino ainda pode estar lendo):
  // apaga o anterior aqui e tudo ao sair da conta.
  apagarExportacoes();
  const pasta = new Directory(Paths.cache, PASTA);
  pasta.create();
  const arquivo = new File(pasta, nomeArquivo);
  arquivo.create();
  arquivo.write(conteudo);

  if (!(await Sharing.isAvailableAsync())) throw new Error("Compartilhamento indisponível neste aparelho.");
  await Sharing.shareAsync(arquivo.uri, { mimeType: "text/csv", dialogTitle: "Exportar transações" });
}
