// Cartões por mês: a fatura de cada cartão que vence no mês escolhido (fechada, aberta ou prevista),
// o total do mês somando os cartões, os lançamentos de cada fatura e as parcelas futuras.
import { useEffect, useMemo, useState } from "react";
import { Pressable, RefreshControl, View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { useSincronizacao } from "@/contexto/Sincronizacao";
import { usePrivacidade } from "@/contexto/Privacidade";
import { type Conta, contasVisiveis, type Transacao, useContas, useFaturas, useTransacoesCartao } from "@/dados/consultas";
import { contaManualParaFatura, type FaturaDoMes, faturaDoMes, projetarParcelas, type SituacaoFatura, temFaturaManual } from "@/dados/analises";
import { diaMes, inicioDoMes, mesCurto, nomeMes } from "@/lib/formatar";
import { LinhaTransacao } from "@/componentes/LinhaTransacao";
import { PagarFaturaManual } from "@/componentes/PagarFaturaManual";
import { SeletorMes } from "@/componentes/SeletorMes";
import { ComDica } from "@/componentes/Dica";
import { Barra, Botao, Cartao, Linha, Secao, Tela, Texto, Vazio } from "@/componentes/ui";
import { type Cores, useCores } from "@/tema";
import { AlvoTour } from "@/contexto/Tour";

const dia = (iso: string) => diaMes(`${iso}T12:00:00`);

function etiqueta(f: FaturaDoMes, c: Cores): { texto: string; cor: string } | null {
  const s: SituacaoFatura = f.situacao;
  switch (s) {
    case "paga":
      return { texto: f.pagoEm ? `Paga em ${dia(f.pagoEm)}` : "Paga", cor: c.entrada };
    case "parcial":
      return { texto: "Paga em parte", cor: c.alerta };
    case "vencida":
      return { texto: "Vencida", cor: c.erro };
    case "a_pagar":
      return { texto: "Fechada · a pagar", cor: c.alerta };
    case "aberta":
      return { texto: "Aberta", cor: c.primaria };
    case "prevista":
      return { texto: "Prevista", cor: c.textoSec };
    default:
      return null;
  }
}

function BlocoDoCartao({ conta, fatura, mes, destaque, primeiro }: { conta: Conta; fatura: FaturaDoMes; mes: Date; destaque?: boolean; primeiro?: boolean }) {
  const c = useCores();
  const { dinheiro, oculto } = usePrivacidade();
  const [verTodas, setVerTodas] = useState(false);
  const [pagando, setPagando] = useState(false);
  const comFatura = temFaturaManual(conta);
  const falta = Math.max(0, fatura.total - fatura.pago);
  const tag = etiqueta(fatura, c);
  const limite = Number(conta.limite_credito ?? 0);
  const livre = Number(conta.limite_disponivel ?? 0);
  const mostradas = verTodas ? fatura.transacoes : fatura.transacoes.slice(0, 15);
  // O limite é o de hoje: aparece no mês atual e nos próximos (nos meses passados não faria sentido).
  const mostraLimite = mes.getTime() >= inicioDoMes(new Date()).getTime();

  const datas: string[] = [];
  const futura = fatura.situacao === "aberta" || fatura.situacao === "prevista";
  if (fatura.fechamento) datas.push(`${futura ? "fecha" : "fechou"} ${fatura.datasEstimadas ? "~" : ""}${dia(fatura.fechamento)}`);
  if (fatura.vencimento) datas.push(`vence ${fatura.datasEstimadas && fatura.situacao === "prevista" ? "~" : ""}${dia(fatura.vencimento)}`);

  return (
    <Cartao estilo={destaque ? { borderColor: c.primaria, borderWidth: 2 } : undefined}>
      <Linha estilo={{ justifyContent: "space-between", alignItems: "flex-start" }}>
        <View style={{ flex: 1 }}>
          <Texto forte tamanho={14} linhas={1}>
            {conta.banco ?? "Cartão"} · {conta.nome}
          </Texto>
          <Texto sec tamanho={12}>
            {conta.manual && !comFatura
              ? "Cartão manual · gastos do mês"
              : fatura.situacao === "compras"
                ? `Compras de ${nomeMes(mes)}`
                : `Fatura de ${nomeMes(mes)}${datas.length ? ` · ${datas.join(" · ")}` : ""}`}
          </Texto>
        </View>
        {tag ? (
          <View style={{ borderRadius: 999, borderWidth: 1, borderColor: tag.cor, paddingHorizontal: 8, paddingVertical: 2, marginLeft: 8 }}>
            <Texto tamanho={11} forte cor={tag.cor}>{tag.texto}</Texto>
          </View>
        ) : null}
      </Linha>

      <Texto forte tamanho={22} estilo={{ marginTop: 6 }}>{dinheiro(fatura.total)}</Texto>
      {fatura.minimo != null && fatura.situacao !== "paga" ? <Texto sec tamanho={12}>Mínimo {dinheiro(fatura.minimo)}</Texto> : null}
      {fatura.situacao === "parcial" ? (
        <Texto sec tamanho={12}>Pago {dinheiro(fatura.pago)} · falta {dinheiro(fatura.total - fatura.pago)}</Texto>
      ) : null}
      {fatura.situacao === "aberta" ? (
        <Texto sec tamanho={12}>Ainda aberta: o valor muda até o fechamento.</Texto>
      ) : null}
      {fatura.semDadosDoBanco === "total" ? (
        <Texto sec tamanho={12}>Fechada. Valor da linha "TOTAL DA FATURA" do banco; mínimo e pagamento aparecem quando o banco mandar a fatura.</Texto>
      ) : null}
      {fatura.semDadosDoBanco === "estimada" ? (
        <Texto sec tamanho={12}>Já passou do fechamento previsto. Soma das compras do período até o banco mandar a fatura.</Texto>
      ) : null}
      {fatura.situacao === "prevista" ? (
        <Texto sec tamanho={12}>Só as parcelas já conhecidas; o valor final depende do que ainda for comprado.</Texto>
      ) : null}
      {fatura.situacao === "compras" && !conta.manual ? (
        <Texto sec tamanho={12}>O banco não informou as faturas deste cartão; somando as compras do mês.</Texto>
      ) : null}

      {mostraLimite && limite > 0 && conta.limite_disponivel != null ? (
        <View style={{ marginTop: 8 }}>
          <Barra proporcao={(limite - livre) / limite} />
          <Texto sec tamanho={11} estilo={{ marginTop: 4 }}>
            {oculto ? "Limite oculto" : `${dinheiro(livre)} livres de ${dinheiro(limite)}${mes.getTime() > inicioDoMes(new Date()).getTime() ? " (hoje)" : ""}`}
          </Texto>
        </View>
      ) : null}

      {comFatura && falta > 0.009 && ["a_pagar", "vencida", "parcial", "aberta"].includes(fatura.situacao) ? (
        <View style={{ marginTop: 10 }}>
          <Botao titulo={fatura.situacao === "aberta" ? "Pagar antes do fechamento" : "Marcar fatura como paga"} tipo="secundario" onPress={() => setPagando(true)} />
        </View>
      ) : null}
      {pagando ? <PagarFaturaManual conta={conta} falta={falta} aoFechar={() => setPagando(false)} /> : null}

      {fatura.parcelas && (fatura.parcelas.length || fatura.situacao === "prevista") ? (
        <>
          <Texto sec tamanho={13} estilo={{ marginTop: 14, marginBottom: 2 }}>
            {fatura.situacao === "prevista"
              ? fatura.parcelas.length === 1
                ? "1 parcela prevista"
                : `${fatura.parcelas.length} parcelas previstas`
              : "Parcelas que ainda vão entrar nesta fatura"}
          </Texto>
          {fatura.parcelas.map((p) => (
            <Linha key={`${p.chave}|${p.numero}`} estilo={{ paddingVertical: 7 }}>
              <View style={{ flex: 1 }}>
                <Texto tamanho={14} linhas={1}>{p.descricao}</Texto>
                <Texto sec tamanho={12}>Parcela {p.numero}/{p.total}</Texto>
              </View>
              <Texto forte tamanho={14}>{dinheiro(p.valor)}</Texto>
            </Linha>
          ))}
          {!fatura.parcelas.length ? <Texto sec tamanho={13} estilo={{ paddingVertical: 8 }}>Nenhuma parcela prevista.</Texto> : null}
        </>
      ) : null}

      {fatura.situacao !== "prevista" ? (
      <>
      <Linha estilo={{ justifyContent: "space-between", marginTop: 14, marginBottom: 2 }}>
        <Texto sec tamanho={13}>{fatura.transacoes.length === 1 ? "1 lançamento" : `${fatura.transacoes.length} lançamentos`}</Texto>
        {/* Só o primeiro cartão é marcado para o tour. */}
        {primeiro ? (
          <AlvoTour id="cartoes.extrato">
            <Pressable onPress={() => router.push({ pathname: "/transacoes", params: { conta: conta.id } })} hitSlop={10}>
              <Texto tamanho={13} cor={c.primaria}>Ver no extrato</Texto>
            </Pressable>
          </AlvoTour>
        ) : (
          <Pressable onPress={() => router.push({ pathname: "/transacoes", params: { conta: conta.id } })} hitSlop={10}>
            <Texto tamanho={13} cor={c.primaria}>Ver no extrato</Texto>
          </Pressable>
        )}
      </Linha>
      {mostradas.length ? (
        mostradas.map((t) => <LinhaTransacao key={t.id} t={t} />)
      ) : (
        <Texto sec tamanho={13} estilo={{ paddingVertical: 8 }}>
          {fatura.situacao === "nenhuma" ? "Sem informação de fatura neste mês." : "Nenhum lançamento."}
        </Texto>
      )}
      {fatura.transacoes.length > mostradas.length ? (
        <Pressable onPress={() => setVerTodas(true)} hitSlop={8} style={{ paddingVertical: 6 }}>
          <Texto tamanho={13} cor={c.primaria}>Mostrar mais {fatura.transacoes.length - mostradas.length}</Texto>
        </Pressable>
      ) : null}
      </>
      ) : null}
    </Cartao>
  );
}

/** Cartão manual: gastos lançados no mês. */
function faturaManual(conta: Conta, transacoes: Transacao[], mes: Date): FaturaDoMes {
  const lista = transacoes
    .filter((t) => {
      const d = new Date(t.data);
      return t.account_id === conta.id && d.getFullYear() === mes.getFullYear() && d.getMonth() === mes.getMonth();
    })
    .sort((a, b) => (a.data < b.data ? 1 : -1));
  const total = lista.filter((t) => !t.interno).reduce((s, t) => s + (t.sentido === "saida" ? 1 : -1) * Number(t.valor), 0);
  return { situacao: "compras", total, vencimento: null, fechamento: null, datasEstimadas: false, minimo: null, pago: 0, pagoEm: null, transacoes: lista };
}

export default function Cartoes() {
  const c = useCores();
  const sync = useSincronizacao();
  const { dinheiro } = usePrivacidade();
  const [mes, setMes] = useState(() => inicioDoMes(new Date()));
  const [destaque, setDestaque] = useState<string | null>(null);
  const contasTodas = useContas();

  // Vindo de uma notificação: abre no mês da fatura, com o cartão dela em primeiro e destacado.
  const params = useLocalSearchParams<{ mes?: string; conta?: string }>();
  useEffect(() => {
    const m = params.mes?.match(/^(\d{4})-(\d{2})$/);
    if (m) setMes(new Date(Number(m[1]), Number(m[2]) - 1, 1));
    setDestaque(params.conta ?? null);
  }, [params.mes, params.conta]);
  // Mês antigo (fora dos 3 guardados): busca a partir do mês anterior a ele, sem guardar no celular.
  const transacoes = useTransacoesCartao(inicioDoMes(mes, -1));
  const faturas = useFaturas();

  const porCartao = useMemo(() => {
    const contas = contasVisiveis(contasTodas.data).filter((a) => a.tipo === "CREDIT");
    if (destaque) contas.sort((a, b) => Number(b.id === destaque) - Number(a.id === destaque));
    return contas.map((conta) => ({
      conta,
      // Cartão manual com dias de fechamento e vencimento (M7): fatura como a dos outros cartões.
      fatura: temFaturaManual(conta)
        ? faturaDoMes(contaManualParaFatura(conta, mes), [], transacoes.data ?? [], mes)
        : conta.manual
          ? faturaManual(conta, transacoes.data ?? [], mes)
          : faturaDoMes(conta, faturas.data ?? [], transacoes.data ?? [], mes),
    }));
  }, [contasTodas.data, transacoes.data, faturas.data, mes, destaque]);

  // Cartões manuais sem fatura (só o gasto do mês): ficam fora do total, como no Início, e aparecem à parte.
  // Com fatura (dias de fechamento e vencimento), entram no total como os outros.
  const dosBancos = porCartao.filter((x) => !x.conta.manual || temFaturaManual(x.conta));
  const total = dosBancos.reduce((s, x) => s + x.fatura.total, 0);
  const manuais = porCartao.filter((x) => x.conta.manual && !temFaturaManual(x.conta)).reduce((s, x) => s + x.fatura.total, 0);
  const pagas = dosBancos.filter((x) => x.fatura.situacao === "paga").reduce((s, x) => s + x.fatura.total, 0);
  const aPagar = dosBancos
    .filter((x) => ["a_pagar", "vencida", "parcial", "aberta"].includes(x.fatura.situacao))
    .reduce((s, x) => s + Math.max(0, x.fatura.total - x.fatura.pago), 0);

  const projecao = useMemo(() => projetarParcelas(transacoes.data ?? [], faturas.data ?? [], new Date(), 12, contasTodas.data ?? []), [transacoes.data, faturas.data, contasTodas.data]);
  const maximo = Math.max(1, ...projecao.porMes.map((p) => p.valor));

  return (
    <Tela
      refreshControl={
        <RefreshControl refreshing={sync.sincronizando} onRefresh={() => sync.sincronizar()} colors={[c.primaria]} tintColor={c.primaria} />
      }
    >
      <Texto forte tamanho={26} estilo={{ marginBottom: 12 }}>
        Cartões
      </Texto>
      {/* As faturas do banco são buscadas até 14 meses para trás. */}
      <SeletorMes mes={mes} aoMudar={setMes} mesesAFrente={3} minimo={inicioDoMes(new Date(), -14)} />

      {porCartao.length ? (
        <AlvoTour id="cartoes.total" estilo={{ marginBottom: 16 }}>
          <ComDica dica="Soma as faturas de todos os cartões que vencem neste mês. Fatura fechada usa o valor do banco; a aberta soma as compras desde o último fechamento e ainda pode mudar até fechar.">
            <Texto sec tamanho={13}>Faturas que vencem em {nomeMes(mes)}</Texto>
          </ComDica>
          <Texto forte tamanho={32} estilo={{ marginTop: 2 }}>{dinheiro(total)}</Texto>
          {pagas > 0 || aPagar > 0 ? (
            <Texto sec tamanho={13}>
              {[pagas > 0 ? `${dinheiro(pagas)} pagos` : null, aPagar > 0 ? `${dinheiro(aPagar)} a pagar` : null].filter(Boolean).join(" · ")}
            </Texto>
          ) : null}
          {manuais > 0 ? (
            <Texto sec tamanho={12} estilo={{ marginTop: 2 }}>
              Fora do total: {dinheiro(manuais)} gastos em cartões manuais no mês
            </Texto>
          ) : null}
        </AlvoTour>
      ) : (
        <Vazio>{contasTodas.isLoading ? "Carregando…" : "Nenhum cartão encontrado nas suas conexões."}</Vazio>
      )}

      {porCartao.map(({ conta, fatura }, i) =>
        i === 0 ? (
          <AlvoTour key={conta.id} id="cartoes.primeiro">
            <BlocoDoCartao conta={conta} fatura={fatura} mes={mes} destaque={conta.id === destaque} primeiro />
          </AlvoTour>
        ) : (
          <BlocoDoCartao key={conta.id} conta={conta} fatura={fatura} mes={mes} destaque={conta.id === destaque} />
        ),
      )}

      <Secao titulo="Parcelas futuras" />
      <AlvoTour id="cartoes.parcelas">
      <Cartao>
        {projecao.total > 0 ? (
          <>
            <Texto sec tamanho={13}>Já comprometido nos próximos meses</Texto>
            <Texto forte tamanho={24} estilo={{ marginTop: 2, marginBottom: 14 }}>{dinheiro(projecao.total)}</Texto>
            <View style={{ flexDirection: "row", alignItems: "flex-end", height: 90, gap: 6 }}>
              {projecao.porMes.map((p) => (
                <View key={p.mes.toISOString()} style={{ flex: 1, alignItems: "center" }}>
                  <View style={{ width: "70%", height: Math.max(2, (p.valor / maximo) * 80), backgroundColor: c.primaria, borderRadius: 4 }} />
                </View>
              ))}
            </View>
            <View style={{ flexDirection: "row", gap: 6, marginTop: 6 }}>
              {projecao.porMes.map((p) => (
                <Texto key={p.mes.toISOString()} sec tamanho={11} estilo={{ flex: 1, textAlign: "center" }}>
                  {mesCurto(p.mes)}
                </Texto>
              ))}
            </View>
            <View style={{ height: 14 }} />
            {projecao.compras.map((compra) => (
              <Linha key={compra.chave} estilo={{ paddingVertical: 6 }}>
                <View style={{ flex: 1 }}>
                  <Texto tamanho={14} linhas={1}>{compra.descricao}</Texto>
                  <Texto sec tamanho={12}>
                    Faltam {compra.total - compra.parcelaAtual + 1} de {compra.total} · {dinheiro(compra.valorParcela)} por mês
                  </Texto>
                </View>
                <Texto forte tamanho={14}>{dinheiro(compra.restante)}</Texto>
              </Linha>
            ))}
            <Texto sec tamanho={12} estilo={{ marginTop: 8 }}>
              Os meses são os de vencimento das faturas. Conta só parcelas de compras já feitas que vencem depois deste mês.
            </Texto>
          </>
        ) : (
          <Vazio>{transacoes.isLoading ? "Carregando…" : "Nenhuma parcela pela frente."}</Vazio>
        )}
      </Cartao>
      </AlvoTour>
    </Tela>
  );
}
