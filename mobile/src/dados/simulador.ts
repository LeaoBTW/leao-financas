// Simulador de compra parcelada: em qual fatura cai a 1ª parcela, como ficam as próximas faturas,
// quanto do limite a compra ocupa e (com juros) quanto custa a mais.
import type { Conta, Fatura, Transacao } from "./consultas";
import { faturaDoMes } from "./analises";
import { inicioDoMes } from "@/lib/formatar";

export interface MesSimulado {
  mes: Date;
  numero: number;
  antes: number;
  parcela: number;
  depois: number;
}

export interface ResultadoSimulacao {
  valorParcela: number;
  valorTotal: number;
  primeiroVencimento: string | null; // AAAA-MM-DD
  fechamento: string | null; // fechamento da fatura em que a compra entra
  proximoFechamento: string | null; // se comprar depois deste dia, vai para a fatura seguinte
  datasEstimadas: boolean;
  /** Banco não informa faturas: só o mês do vencimento é conhecido, não o dia. */
  soMesDoVencimento: boolean;
  meses: MesSimulado[];
  limiteAntes: number | null;
  limiteDepois: number | null;
  juros: { total: number; percentual: number; taxaMensal: number | null } | null;
  /** Com juros, mas o à vista informado é maior ou igual ao total parcelado. */
  parceladoNaoCustaMais: boolean;
}

const isoDe = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const mesDoIso = (iso: string) => new Date(Number(iso.slice(0, 4)), Number(iso.slice(5, 7)) - 1, 1);

/**
 * Taxa mensal que faz n parcelas de "parcela" valerem "aVista" hoje.
 * Bisseção: o valor presente das parcelas sempre cai quando a taxa sobe, então sempre converge
 * (o método de Newton começando em 2% desistia com juros baixos).
 */
export function taxaMensal(aVista: number, parcela: number, n: number): number | null {
  if (aVista <= 0 || parcela <= 0 || n < 1 || parcela * n <= aVista + 0.005) return null;
  const valorPresente = (i: number) => (parcela * (1 - Math.pow(1 + i, -n))) / i;
  let baixo = 1e-9;
  let alto = 10; // 1000% ao mês
  if (valorPresente(alto) > aVista) return null;
  for (let k = 0; k < 200 && alto - baixo > 1e-10; k++) {
    const meio = (baixo + alto) / 2;
    if (valorPresente(meio) > aVista) baixo = meio;
    else alto = meio;
  }
  return (baixo + alto) / 2;
}

export function simularCompra(p: {
  conta: Pick<Conta, "id" | "fechamento_fatura" | "vencimento_fatura" | "limite_disponivel">;
  faturas: Fatura[];
  transacoes: Transacao[];
  parcelas: number;
  valorTotal?: number; // sem juros
  valorParcela?: number; // com juros
  aVista?: number | null; // com juros: preço à vista, para calcular o juro
  dataCompra: Date;
  hoje?: Date;
}): ResultadoSimulacao {
  const hoje = p.hoje ?? new Date();
  const n = Math.max(1, Math.round(p.parcelas));
  const valorParcela = p.valorParcela ?? (p.valorTotal ?? 0) / n;
  const valorTotal = p.valorParcela ? p.valorParcela * n : p.valorTotal ?? 0;
  const dia = isoDe(p.dataCompra);

  // Fatura em que a compra entra: a primeira (aberta ou futura) que fecha depois da data da compra.
  let primeiro: string | null = null;
  let fechamento: string | null = null;
  let proximoFechamento: string | null = null;
  let estimadas = false;
  for (let k = 0; k < 15 && !primeiro; k++) {
    const f = faturaDoMes(p.conta, p.faturas, p.transacoes, inicioDoMes(hoje, k), hoje);
    if ((f.situacao === "aberta" || f.situacao === "prevista") && f.fechamento && f.vencimento && f.fechamento > dia) {
      primeiro = f.vencimento;
      fechamento = f.fechamento;
      proximoFechamento = f.fechamento;
      estimadas = f.datasEstimadas;
    }
  }
  let soMes = false;
  if (!primeiro) {
    // Banco não informa faturas: supõe que vence no mês seguinte ao da compra (o dia não se sabe).
    primeiro = isoDe(inicioDoMes(p.dataCompra, 1));
    estimadas = true;
    soMes = true;
  }

  const meses: MesSimulado[] = [];
  const base = mesDoIso(primeiro);
  for (let k = 0; k < n; k++) {
    const mes = inicioDoMes(base, k);
    let f = faturaDoMes(p.conta, p.faturas, p.transacoes, mes, hoje);
    // Sem dados de fatura, a fatura que vence em M são as compras de M−1 (mesma regra do "Quanto posso gastar").
    if (f.situacao === "compras") f = faturaDoMes(p.conta, p.faturas, p.transacoes, inicioDoMes(mes, -1), hoje);
    const antes = f.total;
    meses.push({ mes, numero: k + 1, antes, parcela: valorParcela, depois: antes + valorParcela });
  }

  const limiteAntes = p.conta.limite_disponivel != null ? Number(p.conta.limite_disponivel) : null;
  let juros: ResultadoSimulacao["juros"] = null;
  let parceladoNaoCustaMais = false;
  if (p.valorParcela && p.aVista && p.aVista > 0) {
    const total = valorTotal - p.aVista;
    if (total > 0.005) juros = { total, percentual: (total / p.aVista) * 100, taxaMensal: taxaMensal(p.aVista, p.valorParcela, n) };
    else parceladoNaoCustaMais = true;
  }

  return {
    valorParcela,
    valorTotal,
    primeiroVencimento: primeiro,
    fechamento,
    proximoFechamento,
    datasEstimadas: estimadas,
    soMesDoVencimento: soMes,
    meses,
    limiteAntes,
    limiteDepois: limiteAntes != null ? limiteAntes - valorTotal : null,
    juros,
    parceladoNaoCustaMais,
  };
}
