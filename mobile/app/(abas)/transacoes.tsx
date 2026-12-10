// Transações: mês, busca, filtros por conta, tipo e categoria, agrupadas por dia; exportar CSV.
import { useCallback, useEffect, useMemo, useState } from "react";
import { Alert, Pressable, RefreshControl, ScrollView, SectionList, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { router, useLocalSearchParams } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { useSincronizacao } from "@/contexto/Sincronizacao";
import { usePrivacidade } from "@/contexto/Privacidade";
import {
  chaveGrupo,
  chaveSub,
  contasVisiveis,
  grupoDaCategoria,
  nomeDaCategoria,
  type Transacao,
  useBuscaTransacoes,
  useCategorias,
  useContas,
  useFaturas,
  useTransacoesMes,
  useTransacoesRecentes,
} from "@/dados/consultas";
import { chaveDia, inicioDoMes, mesAno, tituloDia } from "@/lib/formatar";
import { exportarCsv } from "@/lib/exportar";
import { confirmarIdentidade } from "@/lib/identidade";
import { useFixoDaTransacao } from "@/dados/fixos";
import { useTags } from "@/dados/tags";
import { type ItemLista, montarLista, useCompras } from "@/dados/compras";
import { LinhaTransacao } from "@/componentes/LinhaTransacao";
import { LinhaCompra } from "@/componentes/LinhaCompra";
import { CategoriaEmVarios, type ItemSelecionado, TagEmVarios } from "@/componentes/EscolhaRapida";
import { vibrar } from "@/lib/vibrar";
import { SeletorMes } from "@/componentes/SeletorMes";
import { MenuFiltro, MenuFiltroMulti } from "@/componentes/MenuFiltro";
import { useArvoreCategorias } from "@/dados/arvoreCategorias";
import { Linha, Texto, Vazio, ESCALA_MAX } from "@/componentes/ui";
import { useCores } from "@/tema";
import { AlvoTour } from "@/contexto/Tour";
import { ehEstorno } from "@/dados/analises";

type Tipo = "todas" | "saida" | "entrada";
const ANTERIORES = "__anteriores";
type Fixos = "todas" | "so" | "sem";

export default function Transacoes() {
  const c = useCores();
  const params = useLocalSearchParams<{ conta?: string }>();
  const sync = useSincronizacao();
  const { dinheiro } = usePrivacidade();
  const [mes, setMes] = useState(() => inicioDoMes(new Date()));
  const [busca, setBusca] = useState("");
  const [conta, setConta] = useState<string | null>(null);
  const [tipo, setTipo] = useState<Tipo>("todas");
  const [grupos, setGrupos] = useState<string[]>([]);
  const [subs, setSubs] = useState<string[]>([]);
  // Selecionar vários (segurar uma linha): por enquanto, para pôr tag em todos de uma vez.
  const [selecionados, setSelecionados] = useState<Map<string, ItemSelecionado>>(new Map());
  const [selecionando, setSelecionando] = useState(false);
  const [acaoSelecao, setAcaoSelecao] = useState<"por" | "tirar" | "categoria" | null>(null);
  const [mostrarInternas, setMostrarInternas] = useState(true);
  const [fixos, setFixos] = useState<Fixos>("todas");
  const [tag, setTag] = useState<string | null>(null);
  const tags = useTags();
  const faturas = useFaturas();
  const fixoDe = useFixoDaTransacao();
  const [exportando, setExportando] = useState(false);

  // Conta vinda do Início ou de Cartões: aplica, volta ao mês atual e limpa o parâmetro
  // (senão tocar de novo na mesma conta depois de "Limpar filtros" não faria nada).
  useEffect(() => {
    if (!params.conta) return;
    setConta(params.conta);
    setMes(inicioDoMes(new Date()));
    router.setParams({ conta: undefined });
  }, [params.conta]);

  const contas = contasVisiveis(useContas().data);
  const doMes = useTransacoesMes(mes);
  const buscando = busca.trim().length >= 2;
  // Só busca no servidor 0,4 s depois que a pessoa para de digitar (não uma busca por letra).
  const [termoBusca, setTermoBusca] = useState("");
  useEffect(() => {
    const espera = setTimeout(() => setTermoBusca(busca.trim()), 400);
    return () => clearTimeout(espera);
  }, [busca]);
  const resultadoBusca = useBuscaTransacoes(termoBusca);
  const digitando = buscando && termoBusca !== busca.trim();
  const base = buscando ? resultadoBusca.data : doMes.data;
  const carregando = buscando ? resultadoBusca.isLoading || (digitando && !resultadoBusca.data) : doMes.isLoading;

  // Categorias para o filtro: todas as suas + as que apareceram nos últimos meses (não só no mês aberto),
  // com quantas transações cada uma tem na lista atual.
  const recentes = useTransacoesRecentes();
  const minhasCategorias = useCategorias();
  // Na ordem que você arrumou em Ajustes › Categorias (as que não estão lá, por nome no fim).
  const { arvore } = useArvoreCategorias();
  const posicao = useMemo(() => {
    const m = new Map<string, number>();
    let i = 0;
    for (const n of arvore) {
      m.set(n.chave, i++);
      for (const f of n.filhos) m.set(f.chave, i++);
    }
    return m;
  }, [arvore]);
  const ordenar = useCallback(
    (a: [string, string], b: [string, string]) =>
      (posicao.get(a[0]) ?? 1e9) - (posicao.get(b[0]) ?? 1e9) || a[1].localeCompare(b[1], "pt-BR"),
    [posicao],
  );
  const opcoesCategoria = useMemo(() => {
    const nomes = new Map<string, string>();
    // Suas categorias principais (as que estão dentro de outra aparecem em Subcategoria).
    const dentro = new Set(arvore.flatMap((n) => n.filhos.map((f) => f.chave)));
    for (const x of minhasCategorias.data ?? []) if (!dentro.has(`p:${x.id}`)) nomes.set(`p:${x.id}`, x.nome);
    for (const t of [...(recentes.data ?? []), ...(base ?? [])]) {
      if (!t.interno && !nomes.has(chaveGrupo(t))) nomes.set(chaveGrupo(t), grupoDaCategoria(t));
    }
    const qtd = new Map<string, number>();
    for (const t of base ?? []) if (!t.interno) qtd.set(chaveGrupo(t), (qtd.get(chaveGrupo(t)) ?? 0) + 1);
    return [...nomes.entries()]
      .sort(ordenar)
      .map(([chave, nome]) => ({ valor: chave, rotulo: qtd.get(chave) ? `${nome} · ${qtd.get(chave)}` : nome }));
  }, [arvore, minhasCategorias.data, recentes.data, base, ordenar]);

  // Subcategorias: só as das categorias escolhidas.
  const opcoesSub = useMemo(() => {
    if (!grupos.length) return [];
    const nomes = new Map<string, string>();
    for (const n of arvore) if (grupos.includes(n.chave)) for (const f of n.filhos) nomes.set(f.chave, f.nome);
    for (const t of [...(recentes.data ?? []), ...(base ?? [])]) {
      if (!t.interno && grupos.includes(chaveGrupo(t)) && !nomes.has(chaveSub(t))) nomes.set(chaveSub(t), nomeDaCategoria(t));
    }
    const qtd = new Map<string, number>();
    for (const t of base ?? []) if (!t.interno && grupos.includes(chaveGrupo(t))) qtd.set(chaveSub(t), (qtd.get(chaveSub(t)) ?? 0) + 1);
    return [...nomes.entries()]
      .sort(ordenar)
      .map(([chave, nome]) => ({ valor: chave, rotulo: qtd.get(chave) ? `${nome} · ${qtd.get(chave)}` : nome }));
  }, [arvore, grupos, recentes.data, base, ordenar]);
  // Tirou a categoria: as subcategorias dela saem do filtro.
  useEffect(() => {
    setSubs((atual) => {
      const validas = atual.filter((v) => opcoesSub.some((o) => o.valor === v));
      return validas.length === atual.length ? atual : validas;
    });
  }, [opcoesSub]);

  const passa = useCallback(
    (t: Transacao) =>
      (!conta || t.account_id === conta) &&
      (tipo === "todas" || t.sentido === tipo) &&
      (!grupos.length || grupos.includes(chaveGrupo(t))) &&
      (!subs.length || subs.includes(chaveSub(t))) &&
      (mostrarInternas || !t.interno) &&
      (fixos === "todas" || (fixos === "so") === (!!fixoDe(t) || (!!t.recorrencia_id && t.sentido === "saida"))) &&
      (!tag || (tag === "__sem" ? !(t.tags ?? []).length : (t.tags ?? []).includes(tag))),
    [conta, tipo, grupos, subs, mostrarInternas, fixos, fixoDe, tag],
  );
  const filtradas = useMemo(() => (base ?? []).filter(passa), [base, passa]);

  // Compra parcelada aparece uma vez só, no dia da compra. As parcelas de compras de meses anteriores
  // saem da lista (continuam na soma do mês) e podem ser vistas tocando no aviso.
  const mapaCompras = useCompras();
  const [verAnteriores, setVerAnteriores] = useState(false);
  const { itens, anteriores } = useMemo(
    () => montarLista(filtradas, mapaCompras, buscando ? undefined : { inicio: mes, fim: inicioDoMes(mes, 1) }, passa),
    [filtradas, mapaCompras, buscando, mes, passa],
  );
  const somaAnteriores = anteriores.reduce((s, t) => s + Number(t.valor), 0);

  // Tags para o filtro, com quantas transações cada uma tem na lista atual (mês ou busca).
  const opcoesTag = useMemo(() => {
    const qtd = new Map<string, number>();
    for (const t of base ?? []) for (const id of t.tags ?? []) qtd.set(id, (qtd.get(id) ?? 0) + 1);
    return (tags.data ?? []).map((g) => ({ valor: g.id, rotulo: qtd.get(g.id) ? `${g.nome} · ${qtd.get(g.id)}` : g.nome }));
  }, [tags.data, base]);

  const secoes = useMemo(() => {
    // Saldo do dia: o dinheiro que entrou e saiu naquele dia (a compra parcelada conta só a parcela).
    const saldoDia = new Map<string, number>();
    for (const t of filtradas) {
      if (t.interno) continue;
      const k = chaveDia(t.data);
      saldoDia.set(k, (saldoDia.get(k) ?? 0) + (t.sentido === "entrada" ? 1 : -1) * Number(t.valor));
    }
    const porDia = new Map<string, ItemLista[]>();
    for (const item of itens) {
      const k = chaveDia(item.data);
      porDia.set(k, [...(porDia.get(k) ?? []), item]);
    }
    const dias = [...porDia.entries()].map(([dia, data]) => ({ dia, data, saldo: saldoDia.get(dia) ?? 0 }));
    if (!verAnteriores || !anteriores.length) return dias;
    const lista: ItemLista[] = anteriores.map((t) => ({ tipo: "transacao", id: t.id, data: t.data, t }));
    return [{ dia: ANTERIORES, data: lista, saldo: -somaAnteriores }, ...dias];
  }, [filtradas, itens, anteriores, verAnteriores, somaAnteriores]);

  const totais = useMemo(() => {
    let entrou = 0;
    let saiu = 0;
    for (const t of filtradas) {
      if (t.interno) continue;
      if (ehEstorno(t)) saiu -= Number(t.valor); // estorno no cartão diminui o gasto
      else if (t.sentido === "entrada") entrou += Number(t.valor);
      else saiu += Number(t.valor);
    }
    return { entrou, saiu };
  }, [filtradas]);

  const qtdFiltros = [tipo !== "todas", !!conta, grupos.length > 0, subs.length > 0, !mostrarInternas, fixos !== "todas", !!tag].filter(Boolean).length;
  const filtrosAtivos = qtdFiltros > 0;

  function limparFiltros() {
    setTipo("todas");
    setConta(null);
    setGrupos([]);
    setSubs([]);
    setMostrarInternas(true);
    setFixos("todas");
    setTag(null);
  }

  function exportar() {
    if (exportando) return;
    if (!filtradas.length) return Alert.alert("Nada para exportar", "Não há transações nesta tela com os filtros atuais.");
    const qtd = filtradas.length === 1 ? "a transação" : `as ${filtradas.length} transações`;
    const origem = buscando ? `da busca “${busca.trim()}”` : `de ${mesAno(mes).toLowerCase()}`;
    Alert.alert(
      "Exportar transações?",
      `Você deseja exportar ${qtd} ${origem} desta tela${filtrosAtivos ? ", com os filtros aplicados" : ""}? O arquivo CSV sai do app e pode ser compartilhado.`,
      [
        { text: "Cancelar", style: "cancel" },
        { text: "Sim, exportar", onPress: () => void exportarConfirmado() },
      ],
    );
  }

  async function exportarConfirmado() {
    setExportando(true);
    try {
      if (!(await confirmarIdentidade("Confirme para exportar"))) return;
      const nome = buscando
        ? "transacoes-busca.csv"
        : `transacoes-${mes.getFullYear()}-${String(mes.getMonth() + 1).padStart(2, "0")}.csv`;
      await exportarCsv(nome, filtradas, { faturas: faturas.data, tags: tags.data });
    } catch (e) {
      Alert.alert("Não foi possível exportar", e instanceof Error ? e.message : String(e));
    } finally {
      setExportando(false);
    }
  }

  const rolagem = { marginHorizontal: -16 };

  const paraSelecao = (item: ItemLista): ItemSelecionado =>
    item.tipo === "compra" ? { id: item.id, t: item.compra.ref, compra: true } : { id: item.id, t: item.t, compra: false };
  function alternarSelecao(item: ItemLista) {
    setSelecionados((m) => {
      const novo = new Map(m);
      if (novo.has(item.id)) novo.delete(item.id);
      else novo.set(item.id, paraSelecao(item));
      return novo;
    });
  }
  function comecarSelecao(item: ItemLista) {
    if (selecionando) return alternarSelecao(item);
    vibrar.toque();
    setSelecionando(true);
    setSelecionados(new Map([[item.id, paraSelecao(item)]]));
  }
  function sairDaSelecao() {
    setSelecionando(false);
    setSelecionados(new Map());
  }
  const todosVisiveis = secoes.flatMap((sec) => sec.data);
  const todosMarcados = todosVisiveis.length > 0 && todosVisiveis.every((i) => selecionados.has(i.id));
  const selecaoDe = (item: ItemLista) => ({
    ativa: selecionando,
    marcada: selecionados.has(item.id),
    aoTocar: () => alternarSelecao(item),
    aoSegurar: () => comecarSelecao(item),
  });
  const conteudoRolagem = { gap: 8, paddingHorizontal: 16, marginBottom: 8 };

  const cabecalho = (
    <View style={{ paddingHorizontal: 16 }}>
      <Linha estilo={{ justifyContent: "space-between", marginBottom: 12 }}>
        <Texto forte tamanho={26}>
          Transações
        </Texto>
        <AlvoTour id="transacoes.botoes">
        <Linha estilo={{ gap: 18 }}>
          <Pressable onPress={exportar} hitSlop={10} disabled={exportando}>
            <Ionicons name="share-outline" size={23} color={exportando ? c.trilho : c.textoSec} />
          </Pressable>
          <Pressable onPress={() => router.push("/gerenciar/lancamento")} hitSlop={10}>
            <Ionicons name="add-circle-outline" size={24} color={c.primaria} />
          </Pressable>
        </Linha>
        </AlvoTour>
      </Linha>

      <AlvoTour id="transacoes.busca">
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          gap: 8,
          borderWidth: 1,
          borderColor: c.borda,
          backgroundColor: c.superficie,
          borderRadius: 10,
          paddingHorizontal: 12,
          marginBottom: 12,
        }}
      >
        <Ionicons name="search" size={18} color={c.textoSec} />
        <TextInput maxFontSizeMultiplier={ESCALA_MAX}
          value={busca}
          onChangeText={setBusca}
          placeholder="Buscar: descrição, nome, CPF/CNPJ ou anotação"
          placeholderTextColor={c.textoSec}
          style={{ flex: 1, paddingVertical: 10, color: c.texto, fontSize: 15 }}
          autoCorrect={false}
        />
        {busca ? (
          <Pressable onPress={() => setBusca("")} hitSlop={10}>
            <Ionicons name="close-circle" size={18} color={c.textoSec} />
          </Pressable>
        ) : null}
      </View>
      </AlvoTour>

      {buscando ? (
        <Texto sec tamanho={13} estilo={{ marginBottom: 12 }}>
          Resultados em todos os meses (até 300)
        </Texto>
      ) : (
        <AlvoTour id="transacoes.mes">
          <SeletorMes mes={mes} aoMudar={setMes} />
        </AlvoTour>
      )}

      <AlvoTour id="transacoes.filtros">
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={rolagem} contentContainerStyle={conteudoRolagem}>
        <MenuFiltro
          titulo="Tipo"
          valor={tipo}
          padrao="todas"
          aoEscolher={setTipo}
          opcoes={[
            { valor: "todas", rotulo: "Entradas e saídas" },
            { valor: "saida", rotulo: "Só saídas" },
            { valor: "entrada", rotulo: "Só entradas" },
          ]}
        />
        <MenuFiltro
          titulo="Conta"
          valor={conta ?? "todas"}
          padrao="todas"
          aoEscolher={(v) => setConta(v === "todas" ? null : v)}
          opcoes={[
            { valor: "todas", rotulo: "Todas as contas" },
            ...contas.map((a) => ({
              valor: a.id,
              rotulo: `${a.banco ?? "Conta"}${a.manual ? "" : a.tipo === "CREDIT" ? " · cartão" : a.subtipo === "SAVINGS_ACCOUNT" ? " · poupança" : " · conta"}`,
            })),
          ]}
        />
        {opcoesCategoria.length ? (
          <MenuFiltroMulti titulo="Categoria" valores={grupos} rotuloTodas="Todas as categorias" aoMudar={setGrupos} opcoes={opcoesCategoria} />
        ) : null}
        {opcoesSub.length ? (
          <MenuFiltroMulti titulo="Subcategoria" valores={subs} rotuloTodas="Todas as subcategorias" aoMudar={setSubs} opcoes={opcoesSub} />
        ) : null}
        {opcoesTag.length ? (
          <MenuFiltro
            titulo="Tag"
            valor={tag ?? "todas"}
            padrao="todas"
            aoEscolher={(v) => setTag(v === "todas" ? null : v)}
            opcoes={[{ valor: "todas", rotulo: "Todas as tags" }, ...opcoesTag, { valor: "__sem", rotulo: "Sem tag" }]}
          />
        ) : null}
        <MenuFiltro
          titulo="Gastos fixos"
          valor={fixos}
          padrao="todas"
          aoEscolher={setFixos}
          opcoes={[
            { valor: "todas", rotulo: "Fixos e não fixos" },
            { valor: "so", rotulo: "Só gastos fixos" },
            { valor: "sem", rotulo: "Sem gastos fixos" },
          ]}
        />
        <MenuFiltro
          titulo="Transferências"
          valor={mostrarInternas ? "mostrar" : "esconder"}
          padrao="mostrar"
          aoEscolher={(v) => setMostrarInternas(v === "mostrar")}
          opcoes={[
            { valor: "mostrar", rotulo: "Mostrar transferências entre contas" },
            { valor: "esconder", rotulo: "Sem transferências" },
          ]}
        />
      </ScrollView>
      </AlvoTour>

      {filtrosAtivos ? (
        <Linha estilo={{ justifyContent: "space-between", marginBottom: 6 }}>
          <Texto sec tamanho={13}>
            {qtdFiltros === 1 ? "1 filtro ativo" : `${qtdFiltros} filtros ativos`}
          </Texto>
          <Pressable onPress={limparFiltros} hitSlop={10}>
            <Linha estilo={{ gap: 4 }}>
              <Ionicons name="close-circle" size={16} color={c.primaria} />
              <Texto tamanho={13} cor={c.primaria} forte>
                Limpar filtros
              </Texto>
            </Linha>
          </Pressable>
        </Linha>
      ) : null}

      <Linha estilo={{ gap: 20, marginTop: 4, marginBottom: 4 }}>
        <Texto sec tamanho={13}>
          Saiu {dinheiro(totais.saiu)}
        </Texto>
        <Texto sec tamanho={13}>
          Entrou {dinheiro(totais.entrou)}
        </Texto>
      </Linha>
      {anteriores.length ? (
        <Pressable onPress={() => setVerAnteriores((v) => !v)} hitSlop={6}>
          <Texto tamanho={12} cor={c.primaria} estilo={{ marginTop: 2 }}>
            Inclui {dinheiro(somaAnteriores)} de {anteriores.length === 1 ? "1 parcela" : `${anteriores.length} parcelas`} de compras anteriores · {verAnteriores ? "esconder" : "ver"}
          </Texto>
        </Pressable>
      ) : null}
    </View>
  );

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: c.fundo }} edges={["top"]}>
      <SectionList
        sections={secoes}
        keyExtractor={(item) => item.id}
        ListHeaderComponent={cabecalho}
        contentContainerStyle={{ paddingTop: 16, paddingBottom: selecionando ? 120 : 40 }}
        stickySectionHeadersEnabled={false}
        keyboardShouldPersistTaps="handled"
        refreshControl={
          <RefreshControl
            refreshing={sync.sincronizando}
            onRefresh={() => sync.sincronizar()}
            colors={[c.primaria]}
            tintColor={c.primaria}
          />
        }
        renderSectionHeader={({ section }) => (
          <Linha estilo={{ justifyContent: "space-between", paddingHorizontal: 16, paddingTop: 16, paddingBottom: 4 }}>
            <Texto forte sec tamanho={13}>
              {section.dia === ANTERIORES ? "Parcelas de compras anteriores" : tituloDia(section.dia)}
            </Texto>
            <Texto sec tamanho={12}>
              {section.saldo >= 0 ? "+" : "−"}
              {dinheiro(Math.abs(section.saldo))}
            </Texto>
          </Linha>
        )}
        renderItem={({ item, section, index }) => {
          const linha =
            item.tipo === "compra" ? (
              <LinhaCompra compra={item.compra} soHora={!buscando} fundo={c.fundo} selecao={selecaoDe(item)} />
            ) : (
              <LinhaTransacao t={item.t} soHora={!buscando && section.dia !== ANTERIORES} fundo={c.fundo} selecao={selecaoDe(item)} />
            );
          // A primeira linha da lista é a que o tour mostra.
          const primeira = index === 0 && section === secoes[0];
          return <View style={{ paddingHorizontal: 16 }}>{primeira ? <AlvoTour id="transacoes.primeira">{linha}</AlvoTour> : linha}</View>;
        }}
        ListEmptyComponent={
          <Vazio>
            {carregando
              ? "Carregando…"
              : (buscando ? resultadoBusca.isError : doMes.isError) || (!buscando && !doMes.data && doMes.fetchStatus === "paused")
                ? "Sem internet (ou servidor fora): não deu para carregar. Puxe para baixo para tentar de novo."
                : buscando
                ? "Nada encontrado."
                : `Nenhuma transação em ${mesAno(mes).toLowerCase()} com esses filtros.`}
          </Vazio>
        }
      />
      {selecionando ? (
        <View
          style={{
            position: "absolute",
            left: 12,
            right: 12,
            bottom: 12,
            borderRadius: 16,
            borderWidth: 1,
            borderColor: c.borda,
            backgroundColor: c.superficie,
            padding: 12,
            shadowColor: "#000",
            shadowOpacity: c.escuro ? 0.4 : 0.15,
            shadowRadius: 10,
            shadowOffset: { width: 0, height: 4 },
            elevation: 6,
          }}
        >
          <Linha estilo={{ justifyContent: "space-between", marginBottom: 10 }}>
            <Texto forte tamanho={15}>
              {selecionados.size === 1 ? "1 selecionado" : `${selecionados.size} selecionados`}
            </Texto>
            <Pressable
              onPress={() => setSelecionados(todosMarcados ? new Map() : new Map(todosVisiveis.map((i) => [i.id, paraSelecao(i)])))}
              hitSlop={8}
            >
              <Texto tamanho={14} cor={c.primaria}>
                {todosMarcados ? "Desmarcar todos" : "Marcar todos da lista"}
              </Texto>
            </Pressable>
          </Linha>
          <Linha estilo={{ gap: 8 }}>
            {(
              [
                ["por", "Pôr tag"],
                ["tirar", "Tirar tag"],
                ["categoria", "Categoria"],
              ] as const
            ).map(([acao, rotulo]) => (
              <Pressable
                key={acao}
                onPress={() => selecionados.size && setAcaoSelecao(acao)}
                style={{ flex: 1, borderRadius: 10, paddingVertical: 11, alignItems: "center", backgroundColor: selecionados.size ? c.primaria : c.trilho }}
              >
                <Texto forte tamanho={14} cor={selecionados.size ? c.primariaTexto : c.textoSec}>
                  {rotulo}
                </Texto>
              </Pressable>
            ))}
            <Pressable onPress={sairDaSelecao} hitSlop={8} style={{ borderRadius: 10, paddingVertical: 11, paddingHorizontal: 10, borderWidth: 1, borderColor: c.borda }}>
              <Ionicons name="close" size={18} color={c.texto} />
            </Pressable>
          </Linha>
        </View>
      ) : null}
      <TagEmVarios
        itens={acaoSelecao === "por" || acaoSelecao === "tirar" ? [...selecionados.values()] : null}
        tirar={acaoSelecao === "tirar"}
        aoFechar={() => setAcaoSelecao(null)}
        aoConcluir={() => {
          setAcaoSelecao(null);
          sairDaSelecao();
        }}
      />
      <CategoriaEmVarios
        itens={acaoSelecao === "categoria" ? [...selecionados.values()] : null}
        aoFechar={() => setAcaoSelecao(null)}
        aoConcluir={() => {
          setAcaoSelecao(null);
          sairDaSelecao();
        }}
      />
    </SafeAreaView>
  );
}