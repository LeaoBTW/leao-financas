// Tela Tags (aberta pelo bloco do Início): rosca dos gastos por tag num período.
// Períodos: um mês (com seletor), últimos 3, 6 ou 12 meses, ou todo o histórico guardado no servidor.
import { useMemo, useState } from "react";
import { ScrollView, View } from "react-native";
import { router, Stack } from "expo-router";
import { useTransacoesMes } from "@/dados/consultas";
import { somarPorTag, temTagRepetida, useTags, useTransacoesComTag } from "@/dados/tags";
import { inicioDoMes, mesAno } from "@/lib/formatar";
import { usePrivacidade } from "@/contexto/Privacidade";
import { MenuFiltro } from "@/componentes/MenuFiltro";
import { RoscaDetalhada } from "@/componentes/RoscaDetalhada";
import { SeletorMes } from "@/componentes/SeletorMes";
import { Botao, Cartao, Chip, Secao, Tela, Texto, Vazio } from "@/componentes/ui";

type Periodo = "mes" | "ultimos" | "tudo";

export default function TelaTags() {
  const { dinheiro } = usePrivacidade();
  const tags = useTags();
  const [periodo, setPeriodo] = useState<Periodo>("mes");
  const [mes, setMes] = useState(() => inicioDoMes(new Date()));
  const [meses, setMeses] = useState(3);

  // Um mês: a mesma lista de Transações (os 3 últimos ficam guardados no celular).
  const doMes = useTransacoesMes(mes);
  // Períodos longos: só as transações com tag, buscadas na hora.
  const desde = periodo === "ultimos" ? inicioDoMes(new Date(), -(meses - 1)) : null;
  const longas = useTransacoesComTag(desde, periodo !== "mes");

  const lista = periodo === "mes" ? doMes.data : longas.data;
  const carregando = periodo === "mes" ? doMes.isLoading : longas.isLoading;
  const erro = periodo === "mes" ? doMes.isError : longas.isError;

  const gastos = useMemo(() => somarPorTag(lista ?? [], tags.data, "saida"), [lista, tags.data]);
  const entradas = useMemo(() => somarPorTag(lista ?? [], tags.data, "entrada"), [lista, tags.data]);
  const repetida = useMemo(() => temTagRepetida(lista ?? [], "saida"), [lista]);
  const total = gastos.reduce((s, g) => s + g.valor, 0);

  const descricao =
    periodo === "mes" ? mesAno(mes) : periodo === "ultimos" ? `Últimos ${meses} meses` : "Todo o histórico";
  const reinicio = `${periodo}|${mes.getTime()}|${meses}`;

  return (
    <Tela bordas={[]}>
      <Stack.Screen options={{ title: "Tags", headerShown: true }} />

      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, marginBottom: 12 }}>
        <Chip rotulo="Por mês" ativo={periodo === "mes"} onPress={() => setPeriodo("mes")} />
        <MenuFiltro
          titulo="Últimos meses"
          valor={periodo === "ultimos" ? String(meses) : "nenhum"}
          padrao="nenhum"
          aoEscolher={(v) => {
            setMeses(Number(v));
            setPeriodo("ultimos");
          }}
          opcoes={[
            { valor: "3", rotulo: "Últimos 3 meses" },
            { valor: "6", rotulo: "Últimos 6 meses" },
            { valor: "12", rotulo: "Últimos 12 meses" },
          ]}
        />
        <Chip rotulo="Todo o histórico" ativo={periodo === "tudo"} onPress={() => setPeriodo("tudo")} />
      </ScrollView>

      {periodo === "mes" ? <SeletorMes mes={mes} aoMudar={setMes} /> : null}

      <Secao titulo={`Gastos por tag · ${descricao}`} />
      <Cartao>
        {gastos.length ? (
          <>
            <RoscaDetalhada itens={gastos} reiniciarCom={reinicio} />
            <Texto sec tamanho={12} estilo={{ marginTop: 10 }}>
              Total com tag: {dinheiro(total)}
              {repetida ? " · uma transação com várias tags conta em cada uma, então a soma pode passar do que saiu." : ""}
            </Texto>
          </>
        ) : (
          <Vazio>
            {carregando
              ? "Carregando…"
              : erro
                ? "Não foi possível carregar (sem internet?)."
                : (tags.data ?? []).length
                  ? "Nenhum gasto com tag neste período."
                  : "Você ainda não tem tags."}
          </Vazio>
        )}
      </Cartao>

      {entradas.length ? (
        <>
          <Secao titulo={`Entradas por tag · ${descricao}`} />
          <Cartao>
            <RoscaDetalhada itens={entradas} reiniciarCom={reinicio} tamanho={150} />
          </Cartao>
        </>
      ) : null}

      <View style={{ height: 8 }} />
      <Botao titulo="Gerenciar tags" tipo="secundario" onPress={() => router.push("/gerenciar/tags")} />
    </Tela>
  );
}
