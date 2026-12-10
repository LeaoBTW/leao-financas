// Início: topo fixo (título, ocultar valores, quando os bancos atualizaram) e blocos que a pessoa
// escolhe e ordena em Ajustes > Tela inicial: contas, cartões, faturas, investimentos, orçamentos,
// resumo do mês, últimos 6 meses, gastos fixos, próximos 7 dias, parcelas, categorias, metas e últimas transações.
import { Fragment, type ReactNode, useMemo } from "react";
import { Pressable, RefreshControl, View } from "react-native";
import { router } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { useSincronizacao } from "@/contexto/Sincronizacao";
import { usePrivacidade } from "@/contexto/Privacidade";
import { type IdBloco, useTelaInicial } from "@/contexto/TelaInicial";
import {
  contasVisiveis,
  useConexoes,
  useContas,
  useFaturas,
  useNomeOrcamento,
  useMetas,
  useInvestimentos,
  useOrcamentos,
  useProximasRecorrencias,
  useHistoricoTransacoes,
  useTransacoesCartao,
  useTransacoesRecentes,
} from "@/dados/consultas";
import { totaisPorClasse } from "@/dados/investimentos";
import { somarPorTag, useTags } from "@/dados/tags";
import { useResumoFixos } from "@/dados/fixos";
import { useContagemClassificar } from "@/dados/classificar";
import { contaManualParaFatura, faturaDoMes, gastoMesmoPeriodoAnterior, temFaturaManual, progressoOrcamentos, projetarParcelas, resumoDoMes, serieMensal } from "@/dados/analises";
import { dataHora, diaMes, haQuantoTempo, inicioDoMes, mesCurto, nomeMes, variacao } from "@/lib/formatar";
import { CarrosselContas } from "@/componentes/BlocosContas";
import { BlocoLivre } from "@/componentes/BlocoLivre";
import { PerguntaAcerto } from "@/componentes/PerguntaAcerto";
import { PerguntaMesmoCartao } from "@/componentes/PerguntaMesmoCartao";
import { tamanhoLegivel, useUsoComprovantes } from "@/dados/comprovantes";
import { totalAberto, useAcertos } from "@/dados/acertos";
import { ComDica, ItensDica } from "@/componentes/Dica";
import { BarrasMensais } from "@/componentes/Graficos";
import { LinhaTransacao } from "@/componentes/LinhaTransacao";
import { LinhaCompra } from "@/componentes/LinhaCompra";
import { montarLista, useCompras } from "@/dados/compras";
import { Aviso, Barra, Botao, Cartao, Linha, Secao, Tela, Texto } from "@/componentes/ui";
import { useCores } from "@/tema";
import { AlvoTour, useTourNaPrimeiraVez } from "@/contexto/Tour";
import { DetalhesResumo, RotuloEntrou, useDicasResumo } from "@/componentes/ResumoEntradas";

export default function Inicio() {
  const c = useCores();
  const sync = useSincronizacao();
  const { dinheiro, oculto, alternar } = usePrivacidade();
  const { config } = useTelaInicial();
  const contas = useContas();
  const conexoes = useConexoes();
  const transacoes = useTransacoesRecentes();
  const transacoesCartao = useTransacoesCartao();
  const faturas = useFaturas();
  const usoComprovantes = useUsoComprovantes();
  const orcamentos = useOrcamentos();
  const nomeOrcamento = useNomeOrcamento();
  const metas = useMetas();
  const investimentos = useInvestimentos();
  const proximas = useProximasRecorrencias(7);
  const { resumo: fixos } = useResumoFixos();
  const paraClassificar = useContagemClassificar();
  const acertos = useAcertos();
  const tags = useTags();

  // Quando cada banco entregou dados pela última vez (o mais antigo vai no topo, para não enganar).
  const bancos = (conexoes.data ?? [])
    .filter((x) => x.pluggy_atualizado_em)
    .map((x) => ({ nome: x.apelido ?? x.banco ?? "Banco", quando: x.pluggy_atualizado_em! }));
  const maisAntigo = bancos.map((b) => b.quando).sort()[0] ?? null;
  const dadosVelhos = !!maisAntigo && Date.now() - new Date(maisAntigo).getTime() > 2 * 86_400_000;

  const visiveis = contasVisiveis(contas.data);
  const bancarias = visiveis.filter((a) => a.tipo === "BANK");
  const cartoes = visiveis.filter((a) => a.tipo === "CREDIT");
  const saldoTotal = bancarias.reduce((s, a) => s + Number(a.saldo ?? 0), 0);
  const hoje = new Date();

  const mes = useMemo(() => resumoDoMes(transacoes.data ?? [], hoje), [transacoes.data]);
  const dicasMes = useDicasResumo();
  const anterior = useMemo(() => gastoMesmoPeriodoAnterior(transacoes.data ?? []), [transacoes.data]);
  const delta = variacao(mes.saiu, anterior);
  // Compra parcelada aparece uma vez só (no dia da compra), como em Transações.
  const mapaCompras = useCompras();
  const ultimas = useMemo(() => montarLista(transacoes.data ?? [], mapaCompras).itens.slice(0, 6), [transacoes.data, mapaCompras]);
  const progresso = useMemo(() => progressoOrcamentos(orcamentos.data ?? [], mes, nomeOrcamento), [orcamentos.data, mes, nomeOrcamento]);
  const alertas = progresso.filter((p) => p.proporcao >= 0.8);
  // O gráfico de 6 meses busca o histórico só quando o bloco está ligado (não fica guardado no celular).
  const historico = useHistoricoTransacoes(!config.ocultos.includes("seisMeses"));
  const serie = useMemo(() => serieMensal(historico.data ?? [], 6), [historico.data]);
  const projecao = useMemo(() => projetarParcelas(transacoesCartao.data ?? [], faturas.data ?? [], new Date(), 12, contas.data ?? []), [transacoesCartao.data, faturas.data, contas.data]);
  const faturasDoMes = useMemo(
    () =>
      contasVisiveis(contas.data)
        .filter((a) => a.tipo === "CREDIT" && (!a.manual || temFaturaManual(a)))
        .map((a) =>
          temFaturaManual(a)
            ? faturaDoMes(contaManualParaFatura(a, inicioDoMes(hoje)), [], transacoesCartao.data ?? [], inicioDoMes(hoje), hoje)
            : faturaDoMes(a, faturas.data ?? [], transacoesCartao.data ?? [], inicioDoMes(hoje), hoje),
        ),
    [contas.data, faturas.data, transacoesCartao.data],
  );

  const doMesAtual = useMemo(() => {
    const ini = inicioDoMes(new Date()).getTime();
    return (transacoes.data ?? []).filter((t) => new Date(t.data).getTime() >= ini);
  }, [transacoes.data]);
  const porTag = useMemo(() => somarPorTag(doMesAtual, tags.data, "saida"), [doMesAtual, tags.data]);

  const invest = totaisPorClasse(investimentos.data, contas.data);
  const semDados = !contas.isLoading && (contas.data ?? []).length === 0;

  const blocos: Record<IdBloco, () => ReactNode> = {
    contas: () =>
      bancarias.length ? (
        <AlvoTour id="inicio.saldo">
          <Texto sec tamanho={13}>Saldo em contas</Texto>
          <Texto forte tamanho={32} estilo={{ marginTop: 2, marginBottom: 12 }} cor={saldoTotal < 0 ? c.erro : undefined}>
            {dinheiro(saldoTotal)}
          </Texto>
          <CarrosselContas contas={bancarias} />
        </AlvoTour>
      ) : null,

    cartoes: () =>
      cartoes.length ? (
        <AlvoTour id="inicio.cartoes">
          <ComDica dica="O valor de cada cartão é o limite usado no total, do jeito que o banco informa, e não o gasto do mês. Por isso pode ser diferente da fatura aberta que aparece no app do banco. A fatura de cada mês (aberta, fechada, paga) está na aba Cartões.">
            <Secao titulo="Cartões" />
          </ComDica>
          <CarrosselContas contas={cartoes} />
        </AlvoTour>
      ) : null,

    faturas: () => {
      if (!faturasDoMes.length) return null;
      const total = faturasDoMes.reduce((s, f) => s + f.total, 0);
      const falta = faturasDoMes
        .filter((f) => ["a_pagar", "vencida", "parcial", "aberta"].includes(f.situacao))
        .reduce((s, f) => s + Math.max(0, f.total - f.pago), 0);
      return (
        <Pressable onPress={() => router.push("/cartoes")}>
          <Cartao>
            <Linha>
              <View style={{ flex: 1 }}>
                <Texto sec tamanho={13}>Faturas que vencem em {nomeMes(hoje)}</Texto>
                <Texto forte tamanho={20} estilo={{ marginTop: 2 }}>{dinheiro(total)}</Texto>
                <Texto sec tamanho={12} estilo={{ marginTop: 2 }}>
                  {falta > 0 ? `Falta pagar ${dinheiro(falta)}` : "Tudo pago"}
                </Texto>
              </View>
              <Ionicons name="chevron-forward" size={18} color={c.textoSec} />
            </Linha>
          </Cartao>
        </Pressable>
      );
    },

    investimentos: () =>
      invest.total > 0 ? (
        <Pressable onPress={() => router.push("/investimentos")}>
          <Cartao>
            <Linha estilo={{ justifyContent: "space-between" }}>
              <View>
                <Texto sec tamanho={13}>Investimentos e poupança</Texto>
                <Texto forte tamanho={20} estilo={{ marginTop: 2 }}>{dinheiro(invest.total)}</Texto>
              </View>
              <Ionicons name="chevron-forward" size={18} color={c.textoSec} />
            </Linha>
          </Cartao>
        </Pressable>
      ) : null,

    alertas: () =>
      alertas.map((a) => (
        <Pressable key={a.id} onPress={() => router.push("/analise")}>
          <Aviso tipo={a.proporcao >= 1 ? "erro" : "info"}>
            {a.proporcao >= 1
              ? `Orçamento de ${a.nome} estourado: ${dinheiro(a.gasto)} de ${dinheiro(a.limite)}.`
              : `${a.nome}: ${Math.round(a.proporcao * 100)}% do orçamento usado (${dinheiro(a.gasto)} de ${dinheiro(a.limite)}).`}
          </Aviso>
        </Pressable>
      )),

    orcamentos: () =>
      progresso.length ? (
        <Pressable onPress={() => router.push("/gerenciar/orcamentos")}>
          <Cartao>
            <Texto sec tamanho={13} estilo={{ marginBottom: 10 }}>Orçamentos de {nomeMes(hoje)}</Texto>
            {progresso.map((p) => (
              <View key={p.id} style={{ marginBottom: 10 }}>
                <Linha estilo={{ justifyContent: "space-between", marginBottom: 5 }}>
                  <Texto tamanho={14} linhas={1} estilo={{ flex: 1 }}>{p.nome}</Texto>
                  <Texto sec tamanho={12}>{dinheiro(p.gasto)} de {dinheiro(p.limite)}</Texto>
                </Linha>
                <Barra proporcao={p.proporcao} cor={p.proporcao >= 1 ? c.erro : p.proporcao >= 0.8 ? c.alerta : c.entrada} />
              </View>
            ))}
          </Cartao>
        </Pressable>
      ) : null,

    livre: () => (
      <AlvoTour id="inicio.livre">
        <BlocoLivre />
      </AlvoTour>
    ),

    receber: () => {
      const receber = totalAberto(acertos.data, "receber");
      const pagar = totalAberto(acertos.data, "pagar");
      return (
        <AlvoTour id="inicio.receber">
        <Pressable onPress={() => router.push("/acertos")}>
          <Cartao>
            <Linha>
              <View style={{ flex: 1 }}>
                <Texto sec tamanho={13}>A receber</Texto>
                <Texto forte tamanho={20} cor={receber.total > 0 ? c.entrada : undefined} estilo={{ marginTop: 2 }}>
                  {dinheiro(receber.total)}
                </Texto>
                <Texto sec tamanho={12} estilo={{ marginTop: 2 }}>
                  {receber.pessoas
                    ? `${receber.pessoas === 1 ? "1 pessoa" : `${receber.pessoas} pessoas`}`
                    : "Ninguém te deve. Toque para adicionar."}
                  {pagar.total > 0 ? ` · você deve ${dinheiro(pagar.total)}` : ""}
                </Texto>
              </View>
              <Ionicons name="chevron-forward" size={18} color={c.textoSec} />
            </Linha>
          </Cartao>
        </Pressable>
        </AlvoTour>
      );
    },

    simulador: () =>
      cartoes.some((a) => !a.manual || temFaturaManual(a)) ? (
        <AlvoTour id="inicio.simulador">
        <Pressable onPress={() => router.push("/simulador")}>
          <Cartao>
            <Linha>
              <Ionicons name="calculator-outline" size={24} color={c.primaria} />
              <View style={{ flex: 1 }}>
                <Texto forte tamanho={15}>Simular compra parcelada</Texto>
                <Texto sec tamanho={12}>Veja como fica nas próximas faturas antes de comprar</Texto>
              </View>
              <Ionicons name="chevron-forward" size={18} color={c.textoSec} />
            </Linha>
          </Cartao>
        </Pressable>
        </AlvoTour>
      ) : null,

    mes: () =>
      transacoes.data ? (
        <Cartao>
          <Texto sec tamanho={13}>Em {nomeMes(hoje)}</Texto>
          <Linha estilo={{ marginTop: 8, alignItems: "flex-start" }}>
            <View style={{ flex: 1 }}>
              <Texto sec tamanho={13}>Saiu</Texto>
              <Texto forte tamanho={20}>{dinheiro(mes.saiu)}</Texto>
            </View>
            <View style={{ flex: 1 }}>
              <RotuloEntrou resumo={mes} dicas={dicasMes} />
              <Texto forte tamanho={20} cor={c.entrada}>{dinheiro(mes.entrou)}</Texto>
            </View>
          </Linha>
          <DetalhesResumo resumo={mes} dicas={dicasMes} />
          {delta !== null ? (
            <Texto sec tamanho={12} estilo={{ marginTop: 8 }}>
              Gasto {delta > 0 ? `${delta}% maior` : delta < 0 ? `${-delta}% menor` : "igual"} que no mesmo período do mês passado.
            </Texto>
          ) : null}
        </Cartao>
      ) : null,

    seisMeses: () =>
      historico.data ? (
        <Pressable onPress={() => router.push("/analise")}>
          <Cartao>
            <Texto sec tamanho={13} estilo={{ marginBottom: 10 }}>Últimos 6 meses</Texto>
            <BarrasMensais pontos={serie} />
          </Cartao>
        </Pressable>
      ) : null,

    fixos: () =>
      fixos.itens.length || fixos.recorrentes.length || fixos.candidatos.length ? (
        <AlvoTour id="inicio.fixos">
        <Pressable onPress={() => router.push("/fixos")}>
          <Cartao>
            <Linha>
              <View style={{ flex: 1 }}>
                <Texto sec tamanho={13}>Gastos fixos</Texto>
                {fixos.itens.length || fixos.recorrentes.length ? (
                  <>
                    <Texto forte tamanho={20} estilo={{ marginTop: 2 }}>
                      {dinheiro(fixos.totalMensal)}
                      <Texto sec tamanho={13}> /mês</Texto>
                    </Texto>
                    <Texto sec tamanho={12} estilo={{ marginTop: 2 }}>
                      {fixos.faltaEsteMes > 0 ? `Falta pagar ${dinheiro(fixos.faltaEsteMes)} em ${nomeMes(hoje)}` : `Tudo pago em ${nomeMes(hoje)}`}
                    </Texto>
                  </>
                ) : (
                  <Texto tamanho={14} estilo={{ marginTop: 2 }}>
                    O app achou pagamentos que se repetem todo mês. Confira quais são fixos.
                  </Texto>
                )}
              </View>
              {fixos.candidatos.length ? (
                <View style={{ borderRadius: 999, backgroundColor: c.primaria, paddingHorizontal: 10, paddingVertical: 4 }}>
                  <Texto forte tamanho={12} cor={c.primariaTexto}>{fixos.candidatos.length} para revisar</Texto>
                </View>
              ) : null}
              <Ionicons name="chevron-forward" size={18} color={c.textoSec} />
            </Linha>
          </Cartao>
        </Pressable>
        </AlvoTour>
      ) : null,

    // Com zero, o bloco fica meio transparente em vez de sumir (pedido do dono, 10/10): dá para conferir
    // a contagem e entrar para "Reclassificar tudo".
    classificar: () =>
      paraClassificar.data !== undefined ? (
        <AlvoTour id="inicio.classificar">
        <Pressable onPress={() => router.push("/classificar")} style={{ opacity: paraClassificar.data ? 1 : 0.5 }}>
          <Cartao>
            <Linha>
              <View style={{ flex: 1 }}>
                <Texto sec tamanho={13}>Classificar gastos</Texto>
                <Texto tamanho={14} estilo={{ marginTop: 2 }}>
                  {paraClassificar.data ? "A categoria automática está certa? Arraste para conferir." : "Tudo classificado. Toque para reclassificar quando quiser."}
                </Texto>
              </View>
              <View style={{ borderRadius: 999, backgroundColor: c.primaria, paddingHorizontal: 10, paddingVertical: 4 }}>
                <Texto forte tamanho={12} cor={c.primariaTexto}>{paraClassificar.data} para conferir</Texto>
              </View>
              <Ionicons name="chevron-forward" size={18} color={c.textoSec} />
            </Linha>
          </Cartao>
        </Pressable>
        </AlvoTour>
      ) : null,

    proximos: () =>
      proximas.data?.length ? (
        <Pressable onPress={() => router.push("/gerenciar/recorrencias")}>
          <Cartao>
            <Texto sec tamanho={13} estilo={{ marginBottom: 6 }}>Próximos 7 dias</Texto>
            {proximas.data.slice(0, 5).map((o) => (
              <Linha key={`${o.recorrencia_id}-${o.dia}`} estilo={{ justifyContent: "space-between", paddingVertical: 5 }}>
                <Texto tamanho={14} linhas={1} estilo={{ flex: 1 }}>
                  {diaMes(o.dia + "T12:00:00")} · {o.descricao || "Recorrente"}
                </Texto>
                <Texto forte tamanho={14} cor={o.sentido === "entrada" ? c.entrada : undefined}>
                  {o.sentido === "entrada" ? "+" : "−"}
                  {dinheiro(o.valor)}
                </Texto>
              </Linha>
            ))}
            {proximas.data.length > 5 ? (
              <Texto sec tamanho={12} estilo={{ marginTop: 4 }}>e mais {proximas.data.length - 5}</Texto>
            ) : null}
          </Cartao>
        </Pressable>
      ) : null,

    parcelas: () =>
      projecao.total > 0 ? (
        <Pressable onPress={() => router.push("/cartoes")}>
          <Cartao>
            <Texto sec tamanho={13}>Parcelas futuras</Texto>
            <Texto forte tamanho={20} estilo={{ marginTop: 2 }}>{dinheiro(projecao.total)}</Texto>
            <Texto sec tamanho={12} estilo={{ marginTop: 2 }}>
              {projecao.porMes
                .slice(0, 3)
                .map((p) => `${mesCurto(p.mes)} ${dinheiro(p.valor)}`)
                .join(" · ")}
            </Texto>
          </Cartao>
        </Pressable>
      ) : null,

    categorias: () =>
      mes.porGrupo.length ? (
        <Cartao>
          <Texto sec tamanho={13} estilo={{ marginBottom: 12 }}>Onde mais gastou este mês</Texto>
          {mes.porGrupo.slice(0, 3).map((g) => (
            <View key={g.chave} style={{ marginBottom: 12 }}>
              <Linha estilo={{ justifyContent: "space-between", marginBottom: 6 }}>
                <Texto tamanho={14} linhas={1} estilo={{ flex: 1 }}>{g.nome}</Texto>
                <Texto forte tamanho={14}>{dinheiro(g.valor)}</Texto>
              </Linha>
              <Barra proporcao={g.valor / (mes.saiu || 1)} />
            </View>
          ))}
        </Cartao>
      ) : null,

    tags: () => (
      <Pressable onPress={() => router.push("/tags")}>
        <Cartao>
          <Linha estilo={{ justifyContent: "space-between", marginBottom: porTag.length ? 12 : 4 }}>
            <Texto sec tamanho={13}>Gastos por tag em {nomeMes(hoje)}</Texto>
            <Ionicons name="chevron-forward" size={16} color={c.textoSec} />
          </Linha>
          {porTag.length ? (
            porTag.slice(0, 3).map((g) => (
              <View key={g.chave} style={{ marginBottom: 12 }}>
                <Linha estilo={{ justifyContent: "space-between", marginBottom: 6 }}>
                  <Texto tamanho={14} linhas={1} estilo={{ flex: 1 }}>{g.nome}</Texto>
                  <Texto forte tamanho={14}>{dinheiro(g.valor)}</Texto>
                </Linha>
                <Barra proporcao={g.valor / (porTag[0].valor || 1)} cor={g.cor ?? undefined} />
              </View>
            ))
          ) : (
            <Texto sec tamanho={13}>
              {(tags.data ?? []).length ? "Nenhum gasto com tag este mês." : "Crie tags para juntar gastos de categorias diferentes (ex.: uma viagem)."}
            </Texto>
          )}
        </Cartao>
      </Pressable>
    ),

    metas: () =>
      metas.data?.length ? (
        <Pressable onPress={() => router.push("/gerenciar/metas")}>
          <Cartao>
            <Texto sec tamanho={13} estilo={{ marginBottom: 10 }}>Metas</Texto>
            {metas.data.slice(0, 3).map((m) => {
              const conta = (contas.data ?? []).find((x) => x.id === m.account_id);
              const atual = conta ? Number(conta.saldo ?? 0) : Number(m.valor_guardado);
              return (
                <View key={m.id} style={{ marginBottom: 10 }}>
                  <Linha estilo={{ justifyContent: "space-between", marginBottom: 6 }}>
                    <Texto tamanho={14} linhas={1} estilo={{ flex: 1, marginRight: 8 }}>{m.nome}</Texto>
                    <Texto sec tamanho={13}>{dinheiro(atual)} de {dinheiro(m.valor_alvo)}</Texto>
                  </Linha>
                  <Barra proporcao={atual / Number(m.valor_alvo)} cor={c.entrada} />
                </View>
              );
            })}
          </Cartao>
        </Pressable>
      ) : null,

    ultimas: () =>
      ultimas.length ? (
        <Cartao>
          <Linha estilo={{ justifyContent: "space-between", marginBottom: 4 }}>
            <Texto sec tamanho={13}>Últimas transações</Texto>
            <Pressable onPress={() => router.push("/transacoes")} hitSlop={10}>
              <Texto tamanho={13} cor={c.primaria}>Ver todas</Texto>
            </Pressable>
          </Linha>
          {ultimas.map((item) =>
            item.tipo === "compra" ? <LinhaCompra key={item.id} compra={item.compra} /> : <LinhaTransacao key={item.id} t={item.t} />,
          )}
        </Cartao>
      ) : null,
  };

  const ocultos = new Set(config.ocultos);
  // Tour sozinho na primeira abertura, depois que as contas carregaram.
  useTourNaPrimeiraVez(!!contas.data);

  return (
    <Tela
      refreshControl={
        <RefreshControl refreshing={sync.sincronizando} onRefresh={() => sync.sincronizar()} tintColor={c.primaria} colors={[c.primaria]} />
      }
    >
      <Linha estilo={{ justifyContent: "space-between", marginBottom: 4 }}>
        <Texto forte tamanho={26}>Início</Texto>
        <AlvoTour id="inicio.topo">
        <Linha estilo={{ gap: 18 }}>
          <Pressable onPress={() => router.push("/gerenciar/inicio")} hitSlop={10}>
            <Ionicons name="options-outline" size={22} color={c.textoSec} />
          </Pressable>
          <Pressable onPress={() => router.push("/gerenciar/lancamento")} hitSlop={10}>
            <Ionicons name="add-circle-outline" size={24} color={c.primaria} />
          </Pressable>
          <Pressable onPress={alternar} hitSlop={10}>
            <Ionicons name={oculto ? "eye-off-outline" : "eye-outline"} size={23} color={c.textoSec} />
          </Pressable>
        </Linha>
        </AlvoTour>
      </Linha>
      <AlvoTour id="inicio.atualizado" estilo={{ alignSelf: "flex-start" }}>
      <ComDica
        estilo={{ marginBottom: 16 }}
        dica={
          <ItensDica
            itens={[
              ...bancos.map((b) => `${b.nome}: ${haQuantoTempo(b.quando)} (${dataHora(b.quando)})`),
              "É a última vez que cada banco entregou os dados ao Open Finance. O saldo e as transações são desse momento.",
              `O app busca na Pluggy ao abrir (se passou de 30 min), ao puxar a tela e todo dia às 6h. Última busca: ${haQuantoTempo(sync.ultimaSync)}.`,
            ]}
          />
        }
      >
        <Texto sec tamanho={13} cor={dadosVelhos ? c.alerta : undefined}>
          {sync.sincronizando
            ? "Atualizando…"
            : maisAntigo
              ? `Bancos atualizados ${haQuantoTempo(maisAntigo)}`
              : `Atualizado ${haQuantoTempo(sync.ultimaSync)}`}
        </Texto>
      </ComDica>
      </AlvoTour>

      {sync.erro ? <Aviso>{sync.erro}</Aviso> : null}
      {!sync.erro && sync.errosUltimaSync.length ? <Aviso>Algumas conexões não atualizaram. Veja em Ajustes.</Aviso> : null}

      {usoComprovantes.proporcao >= 0.9 ? (
        <Pressable onPress={() => router.push("/gerenciar/comprovantes")}>
          <Aviso tipo={usoComprovantes.proporcao >= 1 ? "erro" : "info"}>
            Comprovantes usando {Math.round(usoComprovantes.proporcao * 100)}% do espaço grátis ({tamanhoLegivel(usoComprovantes.bytes)} de 1 GB). Toque para baixar e apagar os mais antigos.
          </Aviso>
        </Pressable>
      ) : null}

      <PerguntaMesmoCartao />
      <PerguntaAcerto />

      {semDados ? (
        <Cartao>
          <Texto>Nenhuma conta ainda. Puxe a tela para baixo para sincronizar, ou confira as conexões.</Texto>
          <Botao titulo="Ver conexões" tipo="secundario" onPress={() => router.push("/gerenciar/conexoes")} />
        </Cartao>
      ) : null}

      {config.ordem
        .filter((id) => !ocultos.has(id))
        .map((id) => (
          <Fragment key={id}>{blocos[id]()}</Fragment>
        ))}
    </Tela>
  );
}
