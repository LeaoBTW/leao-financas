// "Quanto posso gastar": renda do mês − o que já saiu − o que ainda vai sair (− metas, se ligado).
import { useMemo } from "react";
import { type ConfigPlanejamento, usePlanejamento } from "@/contexto/Planejamento";
import {
  contasVisiveis,
  type Conta,
  type Fatura,
  type Meta,
  type Transacao,
  useContas,
  useFaturas,
  useMetas,
  useTransacoesCartao,
  useTransacoesRecentes,
} from "./consultas";
import { faturaDoMes, resumoDoMes } from "./analises";
import { type ResumoFixos, useResumoFixos } from "./fixos";
import { inicioDoMes } from "@/lib/formatar";

export interface LivreParaGastar {
  renda: number;
  rendaOrigem: "fixa" | "media" | "recebido" | "media_sugerida";
  /** Resgatado − aplicado no mês, somado à renda quando "Contar resgates como renda" está ligado. */
  resgates: number;
  mediaSugerida: number;
  jaSaiu: number;
  fixosFalta: number;
  parcelasFalta: number;
  /** Modo "fatura": soma das faturas de cartão que vencem neste mês (pagas ou não). */
  faturasDoMes: number;
  modoCartao: "fatura" | "compra";
  metas: number;
  livre: number;
  /** Renda pela média, mas a média é zero (primeiro mês, conta nova): falta informar a renda. */
  semRenda: boolean;
  porDia: number;
  diasRestantes: number;
  fimDoMes: Date;
}

/** Quanto cada meta com data precisa receber por mês para chegar no prazo. */
export function metasDoMes(metas: Meta[], contas: Conta[], hoje: Date): number {
  const saldo = new Map(contas.map((c) => [c.id, Number(c.saldo ?? 0)]));
  let total = 0;
  for (const m of metas) {
    if (!m.data_alvo) continue;
    const atual = m.account_id ? saldo.get(m.account_id) ?? 0 : Number(m.valor_guardado);
    const falta = Number(m.valor_alvo) - atual;
    if (falta <= 0) continue;
    const [a, mm] = m.data_alvo.split("-").map(Number);
    const meses = (a - hoje.getFullYear()) * 12 + (mm - 1 - hoje.getMonth()) + 1; // inclui o mês atual
    if (meses <= 0) continue;
    total += falta / meses;
  }
  return total;
}

export function calcularLivre(p: {
  config: ConfigPlanejamento;
  recentes: Transacao[];
  transacoesCartao: Transacao[];
  faturas: Fatura[];
  contas: Conta[];
  metas: Meta[];
  fixos: ResumoFixos;
  hoje?: Date;
}): LivreParaGastar {
  const hoje = p.hoje ?? new Date();
  const mes = resumoDoMes(p.recentes, hoje);
  const media = p.fixos.rendaMedia;

  let renda: number;
  let rendaOrigem: LivreParaGastar["rendaOrigem"];
  if (p.config.renda === "fixa") {
    renda = p.config.rendaFixa ?? media;
    rendaOrigem = p.config.rendaFixa != null ? "fixa" : "media_sugerida";
  } else if (p.config.renda === "media") {
    renda = media;
    rendaOrigem = "media";
  } else {
    renda = mes.entrou;
    rendaOrigem = "recebido";
  }
  // Quem vive da reserva (resgata para pagar os gastos) pode contar os resgates do mês como renda.
  const resgates = p.config.contarResgates ? Math.max(0, mes.resgatado - mes.aplicado) : 0;
  renda += resgates;

  const cartoes = contasVisiveis(p.contas).filter((a) => a.tipo === "CREDIT" && !a.manual);
  const modoCartao = p.config.cartao === "compra" ? "compra" : "fatura";
  let jaSaiu = mes.saiu;
  let fixosFalta = p.fixos.faltaEsteMes;
  let parcelasFalta = 0;
  let faturasDoMes = 0;

  if (modoCartao === "fatura") {
    // O cartão pesa no mês em que a fatura vence: compras de agora ficam para a fatura do mês que vem.
    const doCartao = new Set(cartoes.map((a) => a.id));
    jaSaiu = resumoDoMes(p.recentes.filter((t) => !doCartao.has(t.account_id)), hoje).saiu;
    for (const conta of cartoes) {
      let f = faturaDoMes(conta, p.faturas, p.transacoesCartao, inicioDoMes(hoje), hoje);
      // Banco sem dados de fatura: usa as compras do mês passado como a fatura deste mês.
      if (f.situacao === "compras") f = faturaDoMes(conta, p.faturas, p.transacoesCartao, inicioDoMes(hoje, -1), hoje);
      if (f.situacao !== "nenhuma") faturasDoMes += Math.max(0, f.total);
    }
    // Gastos fixos cobrados no cartão entram na fatura do mês que vem, não neste.
    fixosFalta =
      (p.fixos.itens ?? [])
        .filter((x) => x.situacao !== "parado" && x.situacao !== "pago" && x.transacoes[0]?.conta_tipo !== "CREDIT")
        .reduce((s, x) => s + x.valorMensal, 0) + (p.fixos.recorrentes ?? []).reduce((s, x) => s + x.falta, 0);
  } else {
    // Parcelas de compras antigas que ainda vão ser lançadas na fatura aberta (o banco lança mês a mês).
    for (const conta of cartoes) {
      for (let k = 0; k < 2; k++) {
        const f = faturaDoMes(conta, p.faturas, p.transacoesCartao, inicioDoMes(hoje, k), hoje);
        if (f.situacao === "aberta") {
          parcelasFalta += (f.parcelas ?? []).reduce((s, x) => s + x.valor, 0);
          break;
        }
      }
    }
  }

  const metas = p.config.descontarMetas ? metasDoMes(p.metas, p.contas, hoje) : 0;
  const fimDoMes = new Date(hoje.getFullYear(), hoje.getMonth() + 1, 0);
  const diasRestantes = fimDoMes.getDate() - hoje.getDate() + 1;
  const livre = renda - jaSaiu - faturasDoMes - fixosFalta - parcelasFalta - metas;
  return {
    renda,
    rendaOrigem,
    resgates,
    mediaSugerida: media,
    jaSaiu,
    fixosFalta,
    parcelasFalta,
    faturasDoMes,
    modoCartao,
    metas,
    livre,
    semRenda: renda <= 0 && (rendaOrigem === "media_sugerida" || rendaOrigem === "media"),
    porDia: livre > 0 ? livre / diasRestantes : 0,
    diasRestantes,
    fimDoMes,
  };
}

export function useLivreParaGastar(): { livre: LivreParaGastar; carregando: boolean } {
  const { config } = usePlanejamento();
  const recentes = useTransacoesRecentes();
  const cartao = useTransacoesCartao();
  const faturas = useFaturas();
  const contas = useContas();
  const metas = useMetas();
  const { resumo: fixos, carregando } = useResumoFixos();
  const livre = useMemo(
    () =>
      calcularLivre({
        config,
        recentes: recentes.data ?? [],
        transacoesCartao: cartao.data ?? [],
        faturas: faturas.data ?? [],
        contas: contas.data ?? [],
        metas: metas.data ?? [],
        fixos,
      }),
    [config, recentes.data, cartao.data, faturas.data, contas.data, metas.data, fixos],
  );
  return { livre, carregando: carregando || recentes.isLoading };
}
