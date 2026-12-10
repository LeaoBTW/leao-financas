// Análise: fechamento do mês, gastos por categoria, orçamentos, maiores gastos,
// o que mais subiu, últimos 6 meses e gastos fixos.
import { useCallback, useEffect, useMemo, useState } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { Pressable, RefreshControl, View } from "react-native";
import { router, useFocusEffect } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { useSincronizacao } from "@/contexto/Sincronizacao";
import { usePrivacidade } from "@/contexto/Privacidade";
import {
  useNomeOrcamento,
  useOrcamentos,
  useTransacoesMes,
  useHistoricoTransacoes,
} from "@/dados/consultas";
import {
  progressoOrcamentos,
  resumoDoMes,
  serieMensal,
  variacaoPorGrupo,
  limiteMesmoPeriodoAnterior,
} from "@/dados/analises";
import { useResumoFixos } from "@/dados/fixos";
import { inicioDoMes, nomeMes, variacao } from "@/lib/formatar";
import { BarrasMensais } from "@/componentes/Graficos";
import { RoscaDetalhada } from "@/componentes/RoscaDetalhada";
import { somarPorTag, temTagRepetida, useTags } from "@/dados/tags";
import { LinhaTransacao } from "@/componentes/LinhaTransacao";
import { SeletorMes } from "@/componentes/SeletorMes";
import { Barra, Cartao, Linha, Secao, Tela, Texto, Vazio } from "@/componentes/ui";
import { useCores } from "@/tema";
import { AlvoTour } from "@/contexto/Tour";
import { DetalhesResumo, RotuloEntrou, useDicasResumo } from "@/componentes/ResumoEntradas";
import { DICA_CATEGORIA, DICA_TAG, SecaoComDica } from "@/componentes/Dica";

const CHAVE_ENTRADAS_TAG = "analise_entradas_tag_recolhido_v1";
const CHAVE_DETALHAR = "analise_categorias_detalhadas_v1";

export default function Analise() {
  const c = useCores();
  const sync = useSincronizacao();
  const { dinheiro } = usePrivacidade();
  const [mes, setMes] = useState(() => inicioDoMes(new Date()));
  const doMes = useTransacoesMes(mes);
  // A aba continua montada por baixo das outras: ao sair dela, os gráficos voltam ao normal (nada escondido).
  const [saidas, setSaidas] = useState(0);
  useFocusEffect(
    useCallback(() => () => setSaidas((n) => n + 1), []),
  );
  const reinicio = `${mes.getTime()}|${saidas}`;
  const mesAnterior = useTransacoesMes(inicioDoMes(mes, -1));
  const historico = useHistoricoTransacoes();
  const orcamentos = useOrcamentos();
  const nomeOrcamento = useNomeOrcamento();

  const [verInvest, setVerInvest] = useState(false);
  const [verSubiram, setVerSubiram] = useState(false);
  const resumo = useMemo(() => resumoDoMes(doMes.data ?? [], mes), [doMes.data, mes]);
  const dicas = useDicasResumo();
  // No mês atual, compara com o mês passado só até o mesmo dia (o mês ainda não acabou).
  const hoje = new Date();
  const ehMesAtual = mes.getTime() === inicioDoMes(hoje).getTime();
  const resumoAnterior = useMemo(() => {
    const limite = limiteMesmoPeriodoAnterior(new Date());
    const lista = ehMesAtual ? (mesAnterior.data ?? []).filter((t) => new Date(t.data).getTime() <= limite) : mesAnterior.data ?? [];
    return resumoDoMes(lista, inicioDoMes(mes, -1));
  }, [mesAnterior.data, mes, ehMesAtual]);
  // Enquanto o mês anterior carrega (ou se falhar), não compara: tudo pareceria ter "subido".
  const anteriorPronto = !!mesAnterior.data;
  const serie = useMemo(() => serieMensal(historico.data ?? [], 6), [historico.data]);
  const { resumo: fixos, carregando: carregandoFixos } = useResumoFixos();
  const subiram = useMemo(
    () => (anteriorPronto ? variacaoPorGrupo(resumo.porGrupo, resumoAnterior.porGrupo) : []),
    [resumo, resumoAnterior, anteriorPronto],
  );

  const progresso = useMemo(
    () => progressoOrcamentos(orcamentos.data ?? [], resumo, nomeOrcamento),
    [orcamentos.data, resumo, nomeOrcamento],
  );

  // Itens da rosca por categoria (a chave, não o nome, identifica: uma categoria sua pode ter o nome de um grupo da Pluggy).
  // "Detalhar": categoria por categoria (Combustível, Estacionamento...) em vez do grupo (Serviços automotivos). Fica no aparelho.
  const [detalhado, setDetalhado] = useState(false);
  useEffect(() => {
    AsyncStorage.getItem(CHAVE_DETALHAR)
      .then((v) => setDetalhado(v === "1"))
      .catch(() => undefined);
  }, []);
  function alternarDetalhado() {
    const novo = !detalhado;
    setDetalhado(novo);
    AsyncStorage.setItem(CHAVE_DETALHAR, novo ? "1" : "0").catch(() => undefined);
  }
  // Cores da paleta pela posição (decisão do dono, 09/10): cor fixa por categoria repetiria cores no gráfico.
  const itensCategoria = useMemo(
    () => (detalhado ? resumo.porCategoria : resumo.porGrupo).map((g) => ({ chave: g.chave, nome: g.nome, valor: g.valor })),
    [resumo, detalhado],
  );

  // Tags do mês: um gráfico para gastos e outro para entradas (este pode ficar recolhido; a escolha fica no aparelho).
  const tags = useTags();
  const gastosTag = useMemo(() => somarPorTag(doMes.data ?? [], tags.data, "saida"), [doMes.data, tags.data]);
  const entradasTag = useMemo(() => somarPorTag(doMes.data ?? [], tags.data, "entrada"), [doMes.data, tags.data]);
  const tagRepetida = useMemo(() => temTagRepetida(doMes.data ?? [], "saida"), [doMes.data]);
  const [entradasRecolhidas, setEntradasRecolhidas] = useState(false);
  useEffect(() => {
    AsyncStorage.getItem(CHAVE_ENTRADAS_TAG)
      .then((v) => setEntradasRecolhidas(v === "1"))
      .catch(() => undefined);
  }, []);
  function alternarEntradas() {
    const novo = !entradasRecolhidas;
    setEntradasRecolhidas(novo);
    AsyncStorage.setItem(CHAVE_ENTRADAS_TAG, novo ? "1" : "0").catch(() => undefined);
  }

  const delta = anteriorPronto ? variacao(resumo.saiu, resumoAnterior.saiu) : null;
  const periodoAnterior = ehMesAtual ? `no mesmo período de ${nomeMes(inicioDoMes(mes, -1))}` : `em ${nomeMes(inicioDoMes(mes, -1))}`;
  const pctFixos = fixos.rendaMedia > 0 ? Math.round((fixos.totalMensal / fixos.rendaMedia) * 100) : null;
  const principaisFixos = [
    ...fixos.itens.filter((x) => x.situacao !== "parado").map((x) => ({ id: x.fixo.id, nome: x.fixo.nome, valor: x.valorMensal })),
    ...fixos.recorrentes.map((x) => ({ id: x.r.id, nome: x.r.descricao || "Lançamento recorrente", valor: x.valorMensal })),
  ]
    .sort((a, b) => b.valor - a.valor)
    .slice(0, 5);

  return (
    <Tela
      refreshControl={
        <RefreshControl refreshing={sync.sincronizando} onRefresh={() => sync.sincronizar()} colors={[c.primaria]} tintColor={c.primaria} />
      }
    >
      <Texto forte tamanho={26} estilo={{ marginBottom: 12 }}>
        Análise
      </Texto>
      <SeletorMes mes={mes} aoMudar={setMes} />

      <AlvoTour id="analise.resumo">
      <Cartao>
        <Texto sec tamanho={13} estilo={{ marginBottom: 10 }}>
          Fechamento de {nomeMes(mes)}
        </Texto>
        <Linha estilo={{ alignItems: "flex-start" }}>
          <View style={{ flex: 1 }}>
            <RotuloEntrou resumo={resumo} dicas={dicas} tamanho={12} />
            <Texto forte tamanho={17} cor={c.entrada}>{dinheiro(resumo.entrou)}</Texto>
          </View>
          <View style={{ flex: 1 }}>
            <Texto sec tamanho={12}>Saiu</Texto>
            <Texto forte tamanho={17}>{dinheiro(resumo.saiu)}</Texto>
          </View>
          <View style={{ flex: 1 }}>
            <Texto sec tamanho={12}>{resumo.sobrou >= 0 ? "Sobrou" : "Faltou"}</Texto>
            <Texto forte tamanho={17} cor={resumo.sobrou >= 0 ? c.entrada : c.erro}>
              {dinheiro(Math.abs(resumo.sobrou))}
            </Texto>
          </View>
        </Linha>
        <DetalhesResumo resumo={resumo} dicas={dicas} />
        {delta !== null ? (
          <Texto sec tamanho={12} estilo={{ marginTop: 10 }}>
            Gastos {delta > 0 ? `${delta}% maiores` : delta < 0 ? `${-delta}% menores` : "iguais"} que {periodoAnterior} ({dinheiro(resumoAnterior.saiu)}).
          </Texto>
        ) : null}
      </Cartao>
      </AlvoTour>

      <SecaoComDica
        titulo="Por categoria"
        dica={DICA_CATEGORIA}
        acao={
          itensCategoria.length ? (
            <Pressable onPress={alternarDetalhado} hitSlop={10}>
              <Texto tamanho={13} cor={c.primaria}>{detalhado ? "Agrupar" : "Detalhar"}</Texto>
            </Pressable>
          ) : undefined
        }
      />
      <Cartao>
        {itensCategoria.length ? (
          <AlvoTour id="analise.categorias">
            <RoscaDetalhada itens={itensCategoria} reiniciarCom={`${reinicio}|${detalhado ? "d" : "g"}`} />
          </AlvoTour>
        ) : (
          <Vazio>{doMes.isLoading ? "Carregando…" : "Sem gastos neste mês."}</Vazio>
        )}
      </Cartao>

      {gastosTag.length ? (
        <>
          <SecaoComDica
            titulo="Gastos por tag"
            dica={DICA_TAG}
            acao={
              <Pressable onPress={() => router.push("/tags")} hitSlop={10}>
                <Texto tamanho={13} cor={c.primaria}>Ver mais</Texto>
              </Pressable>
            }
          />
          <Cartao>
            <RoscaDetalhada itens={gastosTag} reiniciarCom={reinicio} />
            {tagRepetida ? (
              <Texto sec tamanho={11} estilo={{ marginTop: 8 }}>
                Uma transação com várias tags conta em cada uma: a soma pode passar do que saiu.
              </Texto>
            ) : null}
          </Cartao>
        </>
      ) : null}

      {entradasTag.length ? (
        entradasRecolhidas ? (
          <Pressable onPress={alternarEntradas}>
            <Cartao estilo={{ marginTop: 16 }}>
              <Linha estilo={{ justifyContent: "space-between" }}>
                <Texto sec tamanho={14}>Entradas por tag</Texto>
                <Ionicons name="chevron-down" size={18} color={c.textoSec} />
              </Linha>
            </Cartao>
          </Pressable>
        ) : (
          <>
            <Secao
              titulo="Entradas por tag"
              acao={
                <Pressable onPress={alternarEntradas} hitSlop={10}>
                  <Texto tamanho={13} cor={c.primaria}>Minimizar</Texto>
                </Pressable>
              }
            />
            <Cartao>
              <RoscaDetalhada itens={entradasTag} reiniciarCom={reinicio} tamanho={150} />
            </Cartao>
          </>
        )
      ) : null}

      <Secao
        titulo="Orçamentos"
        acao={
          <Pressable onPress={() => router.push("/gerenciar/orcamentos")} hitSlop={10}>
            <Texto tamanho={13} cor={c.primaria}>Gerenciar</Texto>
          </Pressable>
        }
      />
      <Cartao>
        {progresso.length ? (
          progresso.map((p) => {
            const cor = p.proporcao >= 1 ? c.erro : p.proporcao >= 0.8 ? c.alerta : c.entrada;
            return (
              <View key={p.id} style={{ marginBottom: 12 }}>
                <Linha estilo={{ justifyContent: "space-between", marginBottom: 6 }}>
                  <Texto tamanho={14} linhas={1} estilo={{ flex: 1 }}>{p.nome}</Texto>
                  <Texto sec tamanho={13}>{dinheiro(p.gasto)} de {dinheiro(p.limite)}</Texto>
                </Linha>
                <Barra proporcao={p.proporcao} cor={cor} />
              </View>
            );
          })
        ) : (
          <Vazio>Nenhum orçamento. Toque em Gerenciar para criar.</Vazio>
        )}
      </Cartao>

      {resumo.maioresGastos.length ? (
        <>
          <Secao titulo="Maiores gastos" />
          <Cartao>
            {resumo.maioresGastos.map((t) => (
              <LinhaTransacao key={t.id} t={t} />
            ))}
          </Cartao>
        </>
      ) : null}

      {resumo.investimentos.length ? (
        <>
          <Secao titulo="Investimentos do mês" />
          <Cartao>
            <Texto sec tamanho={12} estilo={{ marginBottom: 4 }}>
              Aplicado {dinheiro(resumo.aplicado)} · resgatado {dinheiro(resumo.resgatado)}. Não entram em Entrou e Saiu.
            </Texto>
            {resumo.investimentos.slice(0, verInvest ? undefined : 5).map((t) => (
              <LinhaTransacao key={t.id} t={t} />
            ))}
            {resumo.investimentos.length > 5 ? (
              <Pressable onPress={() => setVerInvest((v) => !v)} hitSlop={8} style={{ marginTop: 6, alignSelf: "flex-start" }}>
                <Texto tamanho={14} forte cor={c.primaria}>
                  {verInvest ? "Mostrar menos" : `Ver todos (${resumo.investimentos.length})`}
                </Texto>
              </Pressable>
            ) : null}
          </Cartao>
        </>
      ) : null}

      {subiram.length ? (
        <>
          <Secao titulo={`O que mais subiu vs ${nomeMes(inicioDoMes(mes, -1))}${ehMesAtual ? " (mesmo período)" : ""}`} />
          <Cartao>
            {(verSubiram ? subiram : subiram.slice(0, 3)).map((g) => (
              <Linha key={g.chave} estilo={{ justifyContent: "space-between", paddingVertical: 5 }}>
                <Texto tamanho={14} linhas={1} estilo={{ flex: 1 }}>{g.nome}</Texto>
                <Texto sec tamanho={13}>{dinheiro(g.antes)} → </Texto>
                <Texto forte tamanho={14} cor={c.alerta}>{dinheiro(g.valor)}</Texto>
              </Linha>
            ))}
            {subiram.length > 3 ? (
              <Pressable onPress={() => setVerSubiram((v) => !v)} hitSlop={8} style={{ marginTop: 6, alignSelf: "flex-start" }}>
                <Texto tamanho={14} forte cor={c.primaria}>
                  {verSubiram ? "Mostrar menos" : `Ver mais (${subiram.length - 3})`}
                </Texto>
              </Pressable>
            ) : null}
          </Cartao>
        </>
      ) : null}

      <Secao titulo="Últimos 6 meses" />
      <Cartao>
        <BarrasMensais pontos={serie} selecionado={mes} />
      </Cartao>

      <Secao
        titulo="Gastos fixos"
        acao={
          <Pressable onPress={() => router.push("/fixos")} hitSlop={10}>
            <Texto tamanho={13} cor={c.primaria}>Ver todos</Texto>
          </Pressable>
        }
      />
      <Pressable onPress={() => router.push("/fixos")}>
        <Cartao>
          {principaisFixos.length ? (
            <>
              <Texto forte tamanho={20}>
                {dinheiro(fixos.totalMensal)}
                <Texto sec tamanho={13}> /mês</Texto>
              </Texto>
              <Texto sec tamanho={13} estilo={{ marginBottom: 8 }}>
                {pctFixos !== null ? `${pctFixos}% do que entra por mês` : "O que você paga todo mês"}
              </Texto>
              {principaisFixos.map((f) => (
                <View key={f.id} style={{ marginBottom: 10 }}>
                  <Linha estilo={{ justifyContent: "space-between", marginBottom: 5 }}>
                    <Texto tamanho={14} linhas={1} estilo={{ flex: 1 }}>{f.nome}</Texto>
                    <Texto forte tamanho={14}>{dinheiro(f.valor)}</Texto>
                  </Linha>
                  <Barra proporcao={f.valor / (fixos.totalMensal || 1)} />
                </View>
              ))}
            </>
          ) : (
            <Vazio>
              {carregandoFixos
                ? "Carregando…"
                : fixos.candidatos.length
                  ? `${fixos.candidatos.length} pagamentos parecem fixos. Toque para revisar.`
                  : "Nenhum gasto fixo marcado ainda."}
            </Vazio>
          )}
          {principaisFixos.length && fixos.candidatos.length ? (
            <Texto tamanho={13} cor={c.primaria}>
              {fixos.candidatos.length} para revisar
            </Texto>
          ) : null}
        </Cartao>
      </Pressable>
    </Tela>
  );
}
