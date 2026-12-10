// Calcula os avisos e agenda no celular: vencimento e fechamento das faturas, gastos fixos,
// lançamentos recorrentes, metas, resumo semanal e lembrete para abrir o app.
// Roda sozinho com o usuário logado; reagenda quando os dados, as preferências ou o dia mudam.
import { useEffect, useMemo, useRef, useState } from "react";
import { AppState } from "react-native";
import { avisosDoCartao, type ConfigNotificacoes, fechamentoDoCartao, useNotificacoes } from "@/contexto/Notificacoes";
import { contasVisiveis, useContas, useFaturas, useMetas, useProximasRecorrencias, useTransacoesCartao } from "@/dados/consultas";
import { faturaDoMes } from "@/dados/analises";
import { type ItemFixo, useResumoFixos } from "@/dados/fixos";
import { inicioDoMes, reais } from "@/lib/formatar";
import { type Aviso, cancelarTodas, emQuanto, momentoDoAviso, reagendar, temPermissao } from "@/lib/notificacoes";

const HORIZONTE_DIAS = 75;
const MAXIMO = 60;
const DIAS_SEMANA = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"];

const ddmm = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
const isoDe = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const mesIso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;

/** Próximas datas (AAAA-MM-DD) de um gasto fixo, pelo dia do mês em que costuma cair. */
function proximasDoFixo(x: ItemFixo, hoje: Date): string[] {
  if (!x.dia || x.situacao === "parado") return [];
  const datas: string[] = [];
  for (let k = 0; k < 3; k++) {
    if (k === 0 && x.situacao === "pago") continue;
    const ultimoDia = new Date(hoje.getFullYear(), hoje.getMonth() + k + 1, 0).getDate();
    datas.push(isoDe(new Date(hoje.getFullYear(), hoje.getMonth() + k, Math.min(x.dia, ultimoDia))));
  }
  return datas;
}

function horaDe(texto: string): [number, number] {
  const [h, m] = texto.split(":").map(Number);
  return [Number.isFinite(h) ? h : 9, Number.isFinite(m) ? m : 0];
}

/** Lista de avisos que deveriam estar agendados agora, do mais próximo ao mais distante. */
export function usePlanoNotificacoes(config: ConfigNotificacoes): { avisos: Aviso[]; pronto: boolean } {
  const contas = useContas();
  const faturas = useFaturas();
  const transacoes = useTransacoesCartao();
  const metas = useMetas();
  const proximas = useProximasRecorrencias(60);
  const { resumo, carregando } = useResumoFixos();

  // Recalcula quando o app volta para a frente (o "agora" muda).
  const [tique, setTique] = useState(0);
  useEffect(() => {
    const sub = AppState.addEventListener("change", (s) => {
      if (s === "active") setTique((n) => n + 1);
    });
    return () => sub.remove();
  }, []);

  const avisos = useMemo(() => {
    if (!config.ativo) return [];
    const agora = new Date();
    const limite = agora.getTime() + HORIZONTE_DIAS * 86_400_000;
    const valido = (d: Date) => d.getTime() > agora.getTime() && d.getTime() <= limite;
    const lista: Aviso[] = [];

    // Faturas: vencimento e fechamento, cartão por cartão.
    const cartoes = contasVisiveis(contas.data).filter((a) => a.tipo === "CREDIT" && !a.manual);
    for (const conta of cartoes) {
      const venc = avisosDoCartao(config, conta.id);
      const fech = fechamentoDoCartao(config, conta.id);
      if (!venc.ativo && !fech.ativo) continue;
      const nome = `${conta.banco ?? "Cartão"} ${conta.nome ?? ""}`.trim();
      const vistosV = new Set<string>();
      const vistosF = new Set<string>();
      for (let k = 0; k < 3; k++) {
        const mes = inicioDoMes(agora, k);
        const f = faturaDoMes(conta, faturas.data ?? [], transacoes.data ?? [], mes, agora);
        const url = `/cartoes?mes=${mesIso(mes)}&conta=${encodeURIComponent(conta.id)}`;
        const valor = config.mostrarValores && f.total > 0;

        if (venc.ativo && f.vencimento && f.situacao !== "paga" && !vistosV.has(f.vencimento)) {
          vistosV.add(f.vencimento);
          const aprox = f.datasEstimadas && f.situacao === "prevista" ? "~" : "";
          for (const l of venc.lembretes) {
            const quando = momentoDoAviso(f.vencimento, l);
            if (!valido(quando)) continue;
            lista.push({
              chave: `venc|${conta.id}|${f.vencimento}|${l.id}`,
              quando,
              titulo: `Cartão ${nome} vence ${emQuanto(l)} (${aprox}${ddmm(f.vencimento)})`,
              corpo: valor
                ? `Fatura de ${reais(f.total)}${f.situacao === "aberta" || f.situacao === "prevista" ? ", ainda pode mudar" : ""}. Toque para ver.`
                : "Toque para ver a fatura.",
              url,
            });
          }
        }

        // Fechamento: só das faturas que ainda vão fechar.
        if (fech.ativo && f.fechamento && (f.situacao === "aberta" || f.situacao === "prevista") && !vistosF.has(f.fechamento)) {
          vistosF.add(f.fechamento);
          for (const l of fech.lembretes) {
            const quando = momentoDoAviso(f.fechamento, l);
            if (!valido(quando)) continue;
            lista.push({
              chave: `fech|${conta.id}|${f.fechamento}|${l.id}`,
              quando,
              titulo: `Fatura do ${nome} fecha ${emQuanto(l)} (${f.datasEstimadas ? "~" : ""}${ddmm(f.fechamento)})`,
              corpo: `${valor ? `Até agora: ${reais(f.total)}. ` : ""}Compras depois do fechamento vão para a fatura seguinte.`,
              url,
            });
          }
        }
      }
    }

    // Gastos fixos: antes do dia em que costumam cair.
    if (config.fixos.ativo) {
      for (const x of resumo.itens) {
        for (const data of proximasDoFixo(x, agora)) {
          for (const l of config.fixos.lembretes) {
            const quando = momentoDoAviso(data, l);
            if (!valido(quando)) continue;
            lista.push({
              chave: `fixo|${x.fixo.id}|${data}|${l.id}`,
              quando,
              titulo: `${x.fixo.nome} costuma cair ${emQuanto(l)} (dia ${Number(data.slice(8, 10))})`,
              corpo: config.mostrarValores ? `Cerca de ${reais(x.valorMensal)}.` : "Toque para ver seus gastos fixos.",
              url: `/fixos/${x.fixo.id}`,
            });
          }
        }
      }
    }

    // Lançamentos recorrentes de saída (ex.: diarista): lembra de pagar.
    if (config.recorrentes.ativo) {
      for (const o of proximas.data ?? []) {
        if (o.sentido !== "saida") continue;
        for (const l of config.recorrentes.lembretes) {
          const quando = momentoDoAviso(o.dia, l);
          if (!valido(quando)) continue;
          lista.push({
            chave: `rec|${o.recorrencia_id}|${o.dia}|${l.id}`,
            quando,
            titulo: `${o.descricao || "Lançamento recorrente"} ${emQuanto(l)} (${ddmm(o.dia)})`,
            corpo: config.mostrarValores ? `${reais(o.valor)}. Toque para ver.` : "Toque para ver seus lançamentos recorrentes.",
            url: "/gerenciar/recorrencias",
          });
        }
      }
    }

    // Metas com data: avisa quando o prazo se aproxima.
    if (config.metas.ativo) {
      const saldoDe = new Map((contas.data ?? []).map((c) => [c.id, Number(c.saldo ?? 0)]));
      for (const m of metas.data ?? []) {
        if (!m.data_alvo) continue;
        const atual = m.account_id ? saldoDe.get(m.account_id) ?? 0 : Number(m.valor_guardado);
        if (atual >= Number(m.valor_alvo)) continue; // já atingida
        for (const l of config.metas.lembretes) {
          const quando = momentoDoAviso(m.data_alvo, l);
          if (!valido(quando)) continue;
          const n = l.quantidade;
          const unidade = l.unidade === "semanas" ? (n === 1 ? "semana" : "semanas") : n === 1 ? "dia" : "dias";
          const falta = n === 0 ? "o prazo é hoje" : `${n === 1 ? "falta" : "faltam"} ${n} ${unidade}`;
          lista.push({
            chave: `meta|${m.id}|${l.id}`,
            quando,
            titulo: `Meta ${m.nome}: ${falta} (${ddmm(m.data_alvo)})`,
            corpo: config.mostrarValores ? `Guardado ${reais(atual)} de ${reais(m.valor_alvo)}.` : "Toque para ver suas metas.",
            url: "/gerenciar/metas",
          });
        }
      }
    }

    // Resumo semanal: um convite para olhar a semana (o texto não leva valores, pois é escrito ao agendar).
    if (config.resumo.ativo) {
      const [h, min] = horaDe(config.resumo.hora);
      const base = new Date(agora.getFullYear(), agora.getMonth(), agora.getDate(), h, min);
      const ate = (config.resumo.diaSemana - base.getDay() + 7) % 7;
      for (let s = 0; s < 11; s++) {
        const quando = new Date(base.getFullYear(), base.getMonth(), base.getDate() + ate + s * 7, h, min);
        if (!valido(quando)) continue;
        lista.push({
          chave: `resumo|${isoDe(quando)}`,
          quando,
          titulo: "Resumo da semana",
          corpo: "Veja quanto entrou e saiu, os maiores gastos e como estão os orçamentos.",
          url: "/analise",
        });
      }
    }

    // Lembrete para abrir o app depois de alguns dias sem abrir (é empurrado para frente a cada abertura).
    if (config.inatividade.ativo) {
      const quando = new Date(agora.getFullYear(), agora.getMonth(), agora.getDate() + config.inatividade.dias, 19, 0);
      if (valido(quando)) {
        lista.push({
          chave: "inatividade",
          quando,
          titulo: `Faz ${config.inatividade.dias === 7 ? "uma semana" : `${config.inatividade.dias} dias`} que você não abre o Leão Finanças`,
          corpo: "Abra para atualizar os dados e manter os avisos em dia.",
          url: "/",
        });
      }
    }

    return lista.sort((a, b) => a.quando.getTime() - b.quando.getTime()).slice(0, MAXIMO);
  }, [config, contas.data, faturas.data, transacoes.data, metas.data, proximas.data, resumo, tique]);

  return {
    avisos,
    pronto: !contas.isLoading && !faturas.isLoading && !transacoes.isLoading && !metas.isLoading && !carregando,
  };
}

export function AgendadorNotificacoes() {
  const { config, carregado } = useNotificacoes();
  const { avisos, pronto } = usePlanoNotificacoes(config);
  const ultima = useRef<string | null>(null);

  useEffect(() => {
    if (!carregado || !pronto) return;
    const assinatura = config.ativo ? avisos.map((a) => `${a.chave}|${a.quando.getTime()}|${a.titulo}|${a.corpo}`).join("\n") : "desligado";
    if (assinatura === ultima.current) return;
    ultima.current = assinatura;
    (async () => {
      if (!config.ativo) return cancelarTodas();
      if (!(await temPermissao())) {
        // Sem permissão agora: tenta de novo na próxima mudança (ex.: depois de liberar nos ajustes do Android).
        ultima.current = null;
        return cancelarTodas();
      }
      await reagendar(avisos);
    })().catch(() => {
      ultima.current = null; // tenta de novo na próxima mudança
    });
  }, [carregado, pronto, config.ativo, avisos]);

  return null;
}

export { DIAS_SEMANA };
