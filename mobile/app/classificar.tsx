// Classificar gastos (pedido do dono, 09/10): um cartão por vez com a categoria automática da Pluggy.
// Direita = está certa (se houver outros iguais na fila, oferece uma regra para todos).
// Esquerda = escolher a certa (lista de Ajustes › Categorias, com busca e "+ Criar nova") e, em seguida,
// "só este gasto" ou uma regra para os que se repetem. Botão do meio desfaz; "Pular" guarda numa lista.
// Carrega 50 por vez, dos mais recentes; no fim, "+ Classificar mais gastos" busca os próximos 50.
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Alert, Animated, Modal, PanResponder, Pressable, ScrollView, View, useWindowDimensions } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { router, Stack } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { supabase } from "@/lib/supabase";
import { usePrivacidade } from "@/contexto/Privacidade";
import { nomeDaCategoria, useRecarregar } from "@/dados/consultas";
import { aindaNaFila, buscarFila, conferir, contarNaFila, type ItemFila, reclassificarTudo, type TransacaoFila, useContagemClassificar } from "@/dados/classificar";
import { chaveDaTransacao, SeletorCategoria } from "@/componentes/SeletorCategoria";
import { EscolherTags } from "@/componentes/EscolhaRapida";
import { ChipTag } from "@/componentes/AnotacaoETags";
import { useTags } from "@/dados/tags";
import {
  camposDaRegra,
  type Criterio,
  CriterioRegra,
  criterioSugerido,
  criterioValido,
  descreverCriterio,
} from "@/componentes/CriterioRegra";
import { estabelecimentoReal } from "@/lib/estabelecimento";
import { formatarDocumento } from "@/lib/documentos";
import { dataHora, diaMes } from "@/lib/formatar";
import { Aviso, Botao, Carregando, Linha, Tela, Texto, Vazio } from "@/componentes/ui";
import { useCores } from "@/tema";

const LIMITE = 110;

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

/** Nome curto do gasto: a loja, quem recebeu, ou a descrição. */
function titulo(t: TransacaoFila): string {
  return estabelecimentoReal(t.descricao, t.estabelecimento) || t.recebedor_nome || t.descricao || "Gasto";
}

/** Mesmo texto sugerido para regra na tela da transação. */
function trechoRegra(t: TransacaoFila): string {
  const loja = estabelecimentoReal(t.descricao, t.estabelecimento);
  if (loja) return loja.slice(0, 40);
  return (t.descricao ?? "")
    .replace(/^(pix (enviado|recebido)|compra( no)? (d[eé]bito|cr[eé]dito)|pagamento( efetuado)?|transfer[eê]ncia (enviada|recebida))\s*-?\s*/i, "")
    .split(/\s{2,}/)[0]
    .trim()
    .slice(0, 40);
}

const sugestoesDe = (t: TransacaoFila) => ({
  documento: t.recebedor_documento,
  nome: t.recebedor_nome,
  descricao: t.descricao,
  trecho: trechoRegra(t),
});

const parcelada = (t: TransacaoFila) => (t.total_parcelas ?? 0) >= 2;

function Dado({ icone, texto }: { icone: keyof typeof Ionicons.glyphMap; texto: string | null | undefined }) {
  const c = useCores();
  if (!texto) return null;
  return (
    <Linha estilo={{ gap: 8, alignItems: "flex-start", marginTop: 7 }}>
      <Ionicons name={icone} size={16} color={c.textoSec} style={{ marginTop: 1 }} />
      <Texto tamanho={14} linhas={2} estilo={{ flex: 1 }}>
        {texto}
      </Texto>
    </Linha>
  );
}

function pessoa(nome: string | null | undefined, doc: string | null | undefined): string | null {
  const d = formatarDocumento(doc);
  if (!nome && !d) return null;
  return [nome, d].filter(Boolean).join(" · ");
}

function ConteudoCartao({ item, aoTags, aoExtrato }: { item: ItemFila; aoTags?: () => void; aoExtrato?: () => void }) {
  const t = item.t;
  const todasTags = useTags().data ?? [];
  const minhasTags = todasTags.filter((g) => (t.tags ?? []).includes(g.id));
  const c = useCores();
  const { dinheiro } = usePrivacidade();
  const p = parcelada(t);
  const n = t.total_parcelas ?? 1;
  const total = p ? Number(t.valor_total_compra ?? Number(t.valor) * n) : Number(t.valor);
  // Compra parcelada: só o dia da compra (do banco, ou o da 1ª parcela), nunca o da parcela.
  const quando = p ? `Comprado em ${diaMes(item.dia)}` : dataHora(t.data);
  const forma = t.forma_pagamento ? FORMAS[t.forma_pagamento] ?? t.forma_pagamento : null;
  // flexGrow (não flex: 1): o cartão cresce com o conteúdo quando a letra do celular é grande.
  return (
    <View style={{ flexGrow: 1 }}>
      <Texto forte tamanho={22} linhas={2}>
        {titulo(t)}
      </Texto>
      <Texto forte tamanho={30} estilo={{ marginTop: 6 }}>
        −{dinheiro(total)}
      </Texto>
      {p ? (
        <Texto sec tamanho={14}>
          em {n}x de {dinheiro(Number(t.valor))}
        </Texto>
      ) : null}

      <View style={{ marginTop: 14, alignSelf: "flex-start", borderRadius: 999, backgroundColor: c.trilho, paddingHorizontal: 12, paddingVertical: 6 }}>
        <Texto tamanho={12} sec>
          {item.revisao ? "Categoria de agora" : "Categoria automática"}
        </Texto>
        <Texto forte tamanho={17}>
          {nomeDaCategoria(t)}
        </Texto>
      </View>

      <View style={{ marginTop: 10 }}>
        <Dado icone="calendar-outline" texto={quando} />
        <Dado icone="arrow-up" texto={["Saída", forma].filter(Boolean).join(" · ")} />
        <Dado icone="business-outline" texto={[t.banco, t.conta_nome].filter(Boolean).join(" · ")} />
        <Dado icone="person-outline" texto={pessoa(t.recebedor_nome, t.recebedor_documento) ? `Para: ${pessoa(t.recebedor_nome, t.recebedor_documento)}` : null} />
        <Dado icone="wallet-outline" texto={pessoa(t.pagador_nome, t.pagador_documento) ? `De: ${pessoa(t.pagador_nome, t.pagador_documento)}` : null} />
      </View>
      <View style={{ flexGrow: 1 }} />
      {t.descricao && t.descricao !== titulo(t) ? (
        <Texto sec tamanho={12} linhas={2}>
          {t.descricao}
        </Texto>
      ) : null}
      {aoExtrato ? (
        <Pressable onPress={aoExtrato} hitSlop={8} style={{ alignSelf: "flex-start", marginTop: 8 }}>
          <Linha estilo={{ gap: 4 }}>
            <Ionicons name="list-outline" size={15} color={c.primaria} />
            <Texto tamanho={13} cor={c.primaria}>
              Ver no extrato
            </Texto>
          </Linha>
        </Pressable>
      ) : null}
      {/* Tags (opcional): dá para pôr enquanto confere a categoria, sem mudar o arrastar. */}
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 10, alignItems: "center" }}>
        {minhasTags.map((g) => (
          <ChipTag key={g.id} tag={g} />
        ))}
        {aoTags ? (
          <Pressable onPress={aoTags} hitSlop={8} style={{ borderWidth: 1, borderColor: c.primaria, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 }}>
            <Texto tamanho={13} cor={c.primaria}>
              {minhasTags.length ? "Tags" : "+ Tag"}
            </Texto>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

function BotaoRedondo({ icone, cor, tamanho = 64, onPress, desativado }: { icone: keyof typeof Ionicons.glyphMap; cor: string; tamanho?: number; onPress: () => void; desativado?: boolean }) {
  const c = useCores();
  return (
    <Pressable
      onPress={onPress}
      disabled={desativado}
      hitSlop={8}
      style={({ pressed }) => ({
        width: tamanho,
        height: tamanho,
        borderRadius: tamanho / 2,
        borderWidth: 2,
        borderColor: cor,
        backgroundColor: c.superficie,
        alignItems: "center",
        justifyContent: "center",
        opacity: desativado ? 0.35 : pressed ? 0.7 : 1,
      })}
    >
      <Ionicons name={icone} size={tamanho * 0.45} color={cor} />
    </Pressable>
  );
}

interface Destino {
  categoria: string | null;
  pluggy: string | null;
  nome: string;
}

/** O que foi feito com um gasto, para o "desfazer". */
interface Passo {
  item: ItemFila;
  /** Outros gastos que saíram da fila junto (por uma regra nova). */
  removidos: ItemFila[];
  pulado?: boolean;
  desfazer: () => Promise<void>;
}

type Painel =
  | { tipo: "categoria"; item: ItemFila }
  | { tipo: "regra"; item: ItemFila; destino: Destino; criterio: Criterio; aceitando: boolean };

export default function Classificar() {
  const c = useCores();
  const { width: largura } = useWindowDimensions();
  const recarregar = useRecarregar();
  const contagem = useContagemClassificar();

  const [fila, setFila] = useState<ItemFila[] | null>(null);
  const [pulados, setPulados] = useState<ItemFila[]>([]);
  const [verPulados, setVerPulados] = useState(false);
  const [historico, setHistorico] = useState<Passo[]>([]);
  const [painel, setPainel] = useState<Painel | null>(null);
  const [tagsPara, setTagsPara] = useState<ItemFila | null>(null);
  const [extratoDe, setExtratoDe] = useState<ItemFila | null>(null);
  const [feitos, setFeitos] = useState(0);
  const [carregando, setCarregando] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const [semMais, setSemMais] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  // Tudo que já apareceu nesta rodada (para "classificar mais" não trazer de novo).
  const vistos = useRef({ ids: new Set<string>(), chaves: new Set<string>() });

  async function carregarMais() {
    if (carregando) return;
    setCarregando(true);
    setErro(null);
    try {
      const novos = await buscarFila([...vistos.current.ids], [...vistos.current.chaves]);
      for (const i of novos) {
        vistos.current.ids.add(i.t.id);
        if (i.chave) vistos.current.chaves.add(i.chave);
      }
      setSemMais(novos.length < 50);
      setFila((f) => [...(f ?? []), ...novos]);
    } catch (e) {
      setErro(e instanceof Error ? e.message : String(e));
      setFila((f) => f ?? []);
    } finally {
      setCarregando(false);
    }
  }

  useEffect(() => {
    void carregarMais();
    // Ao sair, Início, Transações e Análise mostram as categorias novas.
    return () => void recarregar("transacoes");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const pan = useRef(new Animated.ValueXY()).current;
  const animando = useRef(false);
  const atual = fila?.[0];

  useLayoutEffect(() => {
    pan.setValue({ x: 0, y: 0 });
    animando.current = false;
  }, [atual?.t.id, painel, pan]);

  /** Tira o primeiro da fila (o cartão que acabou de sair). */
  const tirarDaFila = (item: ItemFila) => setFila((f) => (f ?? []).filter((x) => x !== item));
  const voltarParaFila = (item: ItemFila, outros: ItemFila[] = []) =>
    setFila((f) => [item, ...outros, ...(f ?? []).filter((x) => x !== item && !outros.includes(x))]);

  async function fazer(acao: () => Promise<void>, seFalhar?: () => void) {
    setOcupado(true);
    setErro(null);
    try {
      await acao();
    } catch (e) {
      setErro(e instanceof Error ? e.message : String(e));
      seFalhar?.();
    } finally {
      setOcupado(false);
    }
  }

  function registrar(passo: Passo) {
    setHistorico((h) => [...h, passo]);
    if (!passo.pulado) setFeitos((n) => n + 1);
  }

  /** Só este gasto: a categoria automática está certa. */
  function conferirSo(item: ItemFila) {
    void fazer(
      async () => {
        await conferir(item.t.id, true, item.revisao);
        registrar({ item, removidos: [], desfazer: () => conferir(item.t.id, false, item.revisao) });
      },
      () => voltarParaFila(item),
    );
  }

  /** Direita: aceitou. Se a fila tiver outros iguais, oferece classificar todos (regra). */
  function aceitar(item: ItemFila) {
    tirarDaFila(item);
    const t = item.t;
    const criterio = criterioSugerido(sugestoesDe(t), "saida");
    // Na revisão a categoria já foi escolhida antes (à mão, por regra ou conferida): só mantém.
    if (item.revisao || !t.pluggy_categoria_id || !criterioValido(criterio)) return conferirSo(item);
    void (async () => {
      let n = 1;
      setOcupado(true); // o próximo cartão espera a pergunta
      try {
        n = await contarNaFila(camposDaRegra(criterio));
      } catch {
        n = 1; // sem a contagem, segue como "só este"
      } finally {
        setOcupado(false);
      }
      if (n <= 1) return conferirSo(item);
      const outros = n - 1;
      Alert.alert(
        `Mais ${outros} ${outros === 1 ? "gasto parecido" : "gastos parecidos"}`,
        `${descreverCriterio(camposDaRegra(criterio))}.\n\nClassificar ${outros === 1 ? "o outro" : "todos"} como “${nomeDaCategoria(t)}” e tirar da fila?`,
        [
          { text: "Não, só este", onPress: () => conferirSo(item) },
          {
            text: "Sim",
            onPress: () =>
              setPainel({
                tipo: "regra",
                item,
                destino: { categoria: null, pluggy: t.pluggy_categoria_id, nome: nomeDaCategoria(t) },
                criterio,
                aceitando: true,
              }),
          },
        ],
        { cancelable: false },
      );
    })();
  }

  /** Esquerda: escolher a categoria certa. */
  function recusar(item: ItemFila) {
    tirarDaFila(item);
    setPainel({ tipo: "categoria", item });
  }

  function cancelarPainel() {
    if (painel) voltarParaFila(painel.item);
    setPainel(null);
  }

  /**
   * Grava a categoria escolhida (compra parcelada: a compra inteira). Devolve como desfazer.
   * Na revisão: tira da revisão, e o desfazer volta à categoria de antes (que podia ser escolhida à mão).
   */
  async function gravarCategoria(item: ItemFila, d: Destino): Promise<() => Promise<void>> {
    const t = item.t;
    if (item.revisao) {
      const antes: Destino | null = t.categoria_manual
        ? { categoria: t.categoria_propria_id, pluggy: t.categoria_propria_id ? null : t.pluggy_categoria_manual_id, nome: nomeDaCategoria(t) }
        : null;
      const desfazerNovo = await gravarSemRevisao(t, d);
      await conferir(t.id, true, true);
      return async () => {
        if (antes && (antes.categoria || antes.pluggy)) await gravarSemRevisao(t, antes);
        else await desfazerNovo();
        await conferir(t.id, false, true);
      };
    }
    return gravarSemRevisao(t, d);
  }

  async function gravarSemRevisao(t: TransacaoFila, d: Destino): Promise<() => Promise<void>> {
    if (parcelada(t)) {
      const { error } = await supabase().rpc("categorizar_compra", {
        p_transacao: t.id,
        p_categoria: d.categoria,
        p_pluggy: d.categoria ? null : d.pluggy,
      });
      if (error) throw new Error(error.message);
      return async () => {
        const { error: e } = await supabase().rpc("categorizar_compra", { p_transacao: t.id, p_categoria: null, p_pluggy: null });
        if (e) throw new Error(e.message);
      };
    }
    const { error } = await supabase()
      .from("transactions")
      .update({ categoria_propria_id: d.categoria, pluggy_categoria_manual_id: d.categoria ? null : d.pluggy, categoria_manual: true })
      .eq("id", t.id);
    if (error) throw new Error(error.message);
    return async () => {
      const { error: e } = await supabase()
        .from("transactions")
        .update({ categoria_propria_id: null, pluggy_categoria_manual_id: null, categoria_manual: false })
        .eq("id", t.id);
      if (e) throw new Error(e.message);
      const { error: e2 } = await supabase().rpc("aplicar_minhas_regras");
      if (e2) throw new Error(e2.message);
    };
  }

  /**
   * Depois de escolher a categoria (pedido do dono, 11/10): como no "aceitar", se a fila tiver outros
   * gastos parecidos, pergunta se vale para todos (abre a regra) ou só para este. Sem parecidos, grava só este.
   */
  function escolher(d: Destino) {
    if (painel?.tipo !== "categoria") return;
    const item = painel.item;
    const criterio = criterioSugerido(sugestoesDe(item.t), "saida");
    setPainel(null);
    if (!criterioValido(criterio)) return gravarSo(item, d);
    void (async () => {
      let n = 1;
      setOcupado(true);
      try {
        n = await contarNaFila(camposDaRegra(criterio));
      } catch {
        n = 1; // sem a contagem, segue como "só este"
      } finally {
        setOcupado(false);
      }
      if (n <= 1) return gravarSo(item, d);
      const outros = n - 1;
      Alert.alert(
        `Mais ${outros} ${outros === 1 ? "gasto parecido" : "gastos parecidos"}`,
        `${descreverCriterio(camposDaRegra(criterio))}.\n\nClassificar ${outros === 1 ? "o outro" : "todos"} como “${d.nome}” também?`,
        [
          { text: "Cancelar", style: "cancel", onPress: () => voltarParaFila(item) },
          { text: "Não, só este", onPress: () => gravarSo(item, d) },
          { text: "Sim", onPress: () => setPainel({ tipo: "regra", item, destino: d, criterio, aceitando: false }) },
        ],
        { cancelable: false },
      );
    })();
  }

  /** Grava a categoria escolhida só neste gasto (compra parcelada: a compra inteira). */
  function gravarSo(item: ItemFila, destino: Destino) {
    void fazer(
      async () => {
        const desfazer = await gravarCategoria(item, destino);
        registrar({ item, removidos: [], desfazer });
      },
      () => voltarParaFila(item),
    );
  }

  /** "Só este gasto" no painel da regra. */
  function soEste() {
    if (painel?.tipo !== "regra") return;
    const { item, destino, aceitando } = painel;
    setPainel(null);
    if (aceitando) return conferirSo(item);
    gravarSo(item, destino);
  }

  function criarRegra() {
    if (painel?.tipo !== "regra" || !criterioValido(painel.criterio)) return;
    const { item, destino, criterio, aceitando } = painel;
    void fazer(async () => {
      const desfazerCategoria = aceitando ? null : await gravarCategoria(item, destino);
      const { data, error } = await supabase()
        .from("category_rules")
        .insert({ ...camposDaRegra(criterio), category_id: destino.categoria, pluggy_categoria_id: destino.categoria ? null : destino.pluggy })
        .select("id")
        .single();
      if (error) throw new Error(error.message);
      const regraId = (data as { id: string }).id;
      const { error: e2 } = await supabase().rpc("aplicar_minhas_regras");
      if (e2) throw new Error(e2.message);
      if (aceitando) await conferir(item.t.id, true);
      // Os gastos que a regra pegou saem da fila.
      const restantes = fila ?? [];
      const continuam = await aindaNaFila(restantes.map((x) => x.t.id));
      const removidos = restantes.filter((x) => !x.revisao && !continuam.has(x.t.id));
      setFila((f) => (f ?? []).filter((x) => !removidos.includes(x)));
      const pulAntes = pulados;
      const continuamPulados = await aindaNaFila(pulAntes.map((x) => x.t.id));
      const pularRemovidos = pulAntes.filter((x) => !x.revisao && !continuamPulados.has(x.t.id));
      setPulados((p) => p.filter((x) => !pularRemovidos.includes(x)));
      setFeitos((n) => n + removidos.length + pularRemovidos.length);
      setPainel(null);
      registrar({
        item,
        removidos: [...removidos, ...pularRemovidos],
        desfazer: async () => {
          const { error: e3 } = await supabase().from("category_rules").delete().eq("id", regraId);
          if (e3) throw new Error(e3.message);
          if (desfazerCategoria) await desfazerCategoria();
          else {
            const { error: e4 } = await supabase().rpc("aplicar_minhas_regras");
            if (e4) throw new Error(e4.message);
            await conferir(item.t.id, false);
          }
        },
      });
    });
  }

  /** Depois de mexer nas tags, o cartão mostra as tags novas. */
  async function fecharTags() {
    const item = tagsPara;
    setTagsPara(null);
    if (!item) return;
    const { data } = await supabase().from("v_transacoes").select("tags").eq("id", item.t.id).maybeSingle();
    const tags = ((data as { tags?: string[] } | null)?.tags ?? []) as string[];
    setFila((f) => (f ?? []).map((x) => (x === item ? { ...x, t: { ...x.t, tags } } : x)));
  }

  function pular() {
    if (animando.current || !atual) return;
    tirarDaFila(atual);
    setPulados((p) => [...p, atual]);
    registrar({ item: atual, removidos: [], pulado: true, desfazer: async () => undefined });
  }

  function trazerPulado(item: ItemFila) {
    setPulados((p) => p.filter((x) => x !== item));
    voltarParaFila(item);
  }

  /** "Reclassificar tudo" (pedido do dono, 10/10): nada é apagado; tudo volta para a fila para conferir de novo. */
  function pedirReclassificar() {
    Alert.alert(
      "Reclassificar tudo?",
      "Todos os gastos voltam para esta fila, cada um com a categoria de agora. Nada é apagado: arraste para a direita para manter ou para a esquerda para trocar. Dá para parar quando quiser e repetir quantas vezes quiser.",
      [
        { text: "Cancelar", style: "cancel" },
        {
          text: "Reclassificar",
          onPress: () =>
            void fazer(async () => {
              await reclassificarTudo();
              vistos.current = { ids: new Set(), chaves: new Set() };
              setHistorico([]);
              setFeitos(0);
              setSemMais(false);
              setFila(null);
              await recarregar("transacoes").catch(() => undefined);
              await carregarMais();
            }),
        },
      ],
    );
  }

  async function desfazer() {
    if (animando.current || ocupado || painel) return;
    const ultimo = historico[historico.length - 1];
    if (!ultimo) return;
    setHistorico((h) => h.slice(0, -1));
    await fazer(async () => {
      await ultimo.desfazer();
      if (ultimo.pulado) setPulados((p) => p.filter((x) => x !== ultimo.item));
      else setFeitos((n) => Math.max(0, n - 1 - ultimo.removidos.length));
      voltarParaFila(ultimo.item, ultimo.removidos);
    });
  }

  // Refs para o PanResponder (criado uma vez) sempre chamar a versão atual.
  const decidirRef = useRef<(direcao: 1 | -1) => void>(() => undefined);
  decidirRef.current = (direcao) => {
    if (!atual) return;
    if (direcao === 1) aceitar(atual);
    else recusar(atual);
  };

  function voar(direcao: 1 | -1) {
    if (animando.current || ocupado || !atual) return;
    animando.current = true;
    Animated.timing(pan, {
      toValue: { x: direcao * largura * 1.5, y: 0 },
      duration: 220,
      useNativeDriver: false,
    }).start(() => decidirRef.current(direcao));
  }
  const voarRef = useRef(voar);
  voarRef.current = voar;

  const voltarAoCentro = () => Animated.spring(pan, { toValue: { x: 0, y: 0 }, friction: 6, useNativeDriver: false }).start();

  const gesto = useRef(
    PanResponder.create({
      onMoveShouldSetPanResponder: (_e: unknown, g: { dx: number; dy: number }) =>
        !animando.current && Math.abs(g.dx) > 8 && Math.abs(g.dx) > Math.abs(g.dy),
      onPanResponderMove: (_e: unknown, g: { dx: number; dy: number }) => pan.setValue({ x: g.dx, y: g.dy * 0.15 }),
      onPanResponderRelease: (_e: unknown, g: { dx: number; vx: number }) => {
        if (g.dx > LIMITE || (g.vx > 0.8 && g.dx > 40)) voarRef.current(1);
        else if (g.dx < -LIMITE || (g.vx < -0.8 && g.dx < -40)) voarRef.current(-1);
        else voltarAoCentro();
      },
      onPanResponderTerminate: () => voltarAoCentro(),
    }),
  ).current;

  if (fila === null) return <Carregando />;

  const proximo = fila[1];
  const restam = Math.max(contagem.data ?? 0, fila.length + pulados.length);

  const girar = pan.x.interpolate({ inputRange: [-largura, 0, largura], outputRange: ["-14deg", "0deg", "14deg"] });
  const opSim = pan.x.interpolate({ inputRange: [0, LIMITE], outputRange: [0, 1], extrapolate: "clamp" });
  const opNao = pan.x.interpolate({ inputRange: [-LIMITE, 0], outputRange: [1, 0], extrapolate: "clamp" });
  const escalaProximo = pan.x.interpolate({ inputRange: [-largura, 0, largura], outputRange: [1, 0.94, 1], extrapolate: "clamp" });

  const estiloCartao = {
    overflow: "hidden" as const,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: c.borda,
    backgroundColor: c.superficie,
    padding: 20,
    shadowColor: "#000",
    shadowOpacity: c.escuro ? 0.4 : 0.12,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    elevation: 4,
  };

  const listaPulados = pulados.length ? (
    <View style={{ marginTop: 6 }}>
      <Pressable onPress={() => setVerPulados((v) => !v)} hitSlop={8}>
        <Linha estilo={{ justifyContent: "center", gap: 6, paddingVertical: 6 }}>
          <Texto sec tamanho={13}>Pulados ({pulados.length})</Texto>
          <Ionicons name={verPulados ? "chevron-down" : "chevron-up"} size={14} color={c.textoSec} />
        </Linha>
      </Pressable>
      {verPulados ? (
        <View>
          {pulados.map((p) => (
            <LinhaPulado key={p.t.id} item={p} aoTocar={() => trazerPulado(p)} />
          ))}
        </View>
      ) : null}
    </View>
  ) : null;

  return (
    <Tela bordas={["bottom"]} rolar={false}>
      <Stack.Screen options={{ title: "Classificar gastos", headerShown: true }} />

      {erro ? <Aviso>{erro}</Aviso> : null}

      {atual && !painel ? (
        // Rola quando não cabe (tela pequena, letra grande ou "Pulados" aberto): antes o cartão,
        // preso ao espaço que sobrava, transbordava por cima dos botões.
        <ScrollView style={{ flex: 1 }} contentContainerStyle={{ flexGrow: 1 }} showsVerticalScrollIndicator={false}>
          <Linha estilo={{ justifyContent: "space-between", marginBottom: 4 }}>
            <Texto forte tamanho={15} estilo={{ flex: 1 }}>
              {atual.revisao ? "Essa categoria está certa?" : "Essa classificação automática está correta?"}
            </Texto>
            <Texto sec tamanho={13}>{restam} na fila</Texto>
          </Linha>
          <Texto sec tamanho={12} estilo={{ marginBottom: 12 }}>
            Direita: está certa. Esquerda: escolher outra.
          </Texto>

          <View style={{ flexGrow: 1, minHeight: 300, marginBottom: 16 }}>
            {proximo ? (
              <Animated.View
                key={`p${proximo.t.id}`}
                style={[estiloCartao, { position: "absolute", top: 0, left: 0, right: 0, bottom: 0, transform: [{ scale: escalaProximo }] }]}
              >
                <ConteudoCartao item={proximo} />
              </Animated.View>
            ) : null}
            <Animated.View
              key={`a${atual.t.id}`}
              {...gesto.panHandlers}
              style={[estiloCartao, { flexGrow: 1, transform: [{ translateX: pan.x }, { translateY: pan.y }, { rotate: girar }] }]}
            >
              <ConteudoCartao item={atual} aoTags={() => setTagsPara(atual)} aoExtrato={() => setExtratoDe(atual)} />
              <Animated.View pointerEvents="none" style={{ position: "absolute", top: 22, left: 20, opacity: opSim, transform: [{ rotate: "-12deg" }] }}>
                <Texto forte tamanho={22} cor={c.entrada} estilo={{ borderWidth: 3, borderColor: c.entrada, borderRadius: 8, paddingHorizontal: 10 }}>
                  CERTA
                </Texto>
              </Animated.View>
              <Animated.View pointerEvents="none" style={{ position: "absolute", top: 22, right: 20, opacity: opNao, transform: [{ rotate: "12deg" }] }}>
                <Texto forte tamanho={22} cor={c.erro} estilo={{ borderWidth: 3, borderColor: c.erro, borderRadius: 8, paddingHorizontal: 10 }}>
                  TROCAR
                </Texto>
              </Animated.View>
            </Animated.View>
          </View>

          <Linha estilo={{ justifyContent: "center", gap: 28, marginBottom: 4 }}>
            <BotaoRedondo icone="close" cor={c.erro} onPress={() => voar(-1)} desativado={ocupado} />
            <BotaoRedondo icone="arrow-undo" cor={c.textoSec} tamanho={46} onPress={() => void desfazer()} desativado={!historico.length || ocupado} />
            <BotaoRedondo icone="checkmark" cor={c.entrada} onPress={() => voar(1)} desativado={ocupado} />
          </Linha>
          <Pressable onPress={pular} hitSlop={10} style={{ alignSelf: "center", padding: 6 }}>
            <Texto sec tamanho={13}>Pular por enquanto</Texto>
          </Pressable>
          {listaPulados}
        </ScrollView>
      ) : !painel ? (
        <View style={{ flex: 1 }}>
          <View style={{ flex: 1, alignItems: "center", justifyContent: "center", paddingHorizontal: 12 }}>
            <Ionicons name={feitos ? "checkmark-done-circle" : "search-circle"} size={64} color={feitos ? c.entrada : c.textoSec} />
            <Texto forte tamanho={20} estilo={{ marginTop: 12, textAlign: "center" }}>
              {carregando ? "Buscando gastos…" : semMais && !pulados.length ? "Tudo classificado" : feitos ? "Fila concluída" : "Nada para classificar agora"}
            </Texto>
            <Texto sec tamanho={14} estilo={{ marginTop: 6, textAlign: "center" }}>
              {feitos
                ? `${feitos} ${feitos === 1 ? "gasto classificado" : "gastos classificados"} nesta rodada.`
                : "Os gastos novos entram aqui a cada sincronização."}
            </Texto>
            <View style={{ alignSelf: "stretch", marginTop: 20 }}>
              {!semMais ? (
                <Pressable onPress={() => void carregarMais()} disabled={carregando} style={{ alignSelf: "center", padding: 10 }}>
                  <Linha estilo={{ gap: 6 }}>
                    <Ionicons name="add-circle-outline" size={20} color={c.primaria} />
                    <Texto forte tamanho={15} cor={c.primaria}>
                      {carregando ? "Buscando…" : "Classificar mais gastos"}
                    </Texto>
                  </Linha>
                </Pressable>
              ) : null}
              {semMais && !pulados.length && !carregando ? (
                <Pressable onPress={pedirReclassificar} disabled={ocupado} hitSlop={8} style={{ alignSelf: "center", padding: 10, marginBottom: 6 }}>
                  <Linha estilo={{ gap: 6 }}>
                    <Ionicons name="refresh" size={18} color={c.primaria} />
                    <Texto forte tamanho={15} cor={c.primaria}>
                      {ocupado ? "Preparando…" : "Reclassificar tudo"}
                    </Texto>
                  </Linha>
                </Pressable>
              ) : null}
              <Botao titulo="Voltar ao Início" tipo="secundario" onPress={() => router.back()} />
              {historico.length ? <Botao titulo="Desfazer o último" tipo="secundario" onPress={() => void desfazer()} carregando={ocupado} /> : null}
            </View>
          </View>
          {listaPulados}
        </View>
      ) : null}

      {painel?.tipo === "regra" ? (
        <ScrollView contentContainerStyle={{ paddingBottom: 30 }} keyboardShouldPersistTaps="handled">
          <Texto sec tamanho={13}>{titulo(painel.item.t)}</Texto>
          <Texto forte tamanho={18} estilo={{ marginTop: 2 }}>
            {painel.aceitando ? `Classificar todos como “${painel.destino.nome}”?` : `Usar “${painel.destino.nome}” só neste gasto ou nos que se repetem?`}
          </Texto>
          <Texto sec tamanho={13} estilo={{ marginTop: 6, marginBottom: 12 }}>
            {parcelada(painel.item.t) && !painel.aceitando ? "Compra parcelada: vale para todas as parcelas. " : ""}
            Com a regra, os gastos que combinarem com o critério abaixo vão para “{painel.destino.nome}”, inclusive os antigos e os próximos, e saem da fila.
          </Texto>
          <CriterioRegra
            valor={painel.criterio}
            aoMudar={(criterio) => setPainel({ ...painel, criterio })}
            sugestoes={sugestoesDe(painel.item.t)}
          />
          {painel.item.revisao ? null : <NaFila criterio={painel.criterio} />}
          <Botao titulo="Criar regra" onPress={criarRegra} carregando={ocupado} desativado={!criterioValido(painel.criterio)} />
          <Botao titulo="Só este gasto" tipo="secundario" onPress={soEste} desativado={ocupado} />
          <Botao titulo="Cancelar" tipo="secundario" onPress={cancelarPainel} desativado={ocupado} />
        </ScrollView>
      ) : null}

      <ExtratoPerto item={extratoDe} aoFechar={() => setExtratoDe(null)} />
      <EscolherTags alvo={tagsPara ? { t: tagsPara.t, todas: parcelada(tagsPara.t) } : null} aoFechar={() => void fecharTags()} />
      <SeletorCategoria
        visivel={painel?.tipo === "categoria"}
        aoFechar={cancelarPainel}
        aoEscolher={escolher}
        selecionada={painel?.tipo === "categoria" ? chaveDaTransacao(painel.item.t) : null}
        titulo="Qual é a categoria certa?"
        texto={painel?.tipo === "categoria" ? `${titulo(painel.item.t)} · hoje em “${nomeDaCategoria(painel.item.t)}”` : undefined}
      />
    </Tela>
  );
}

/** Quantos gastos da fila a regra tiraria (a tela da regra já mostra quantas transações ela pega no total). */
function NaFila({ criterio }: { criterio: Criterio }) {
  const [n, setN] = useState<number | null>(null);
  useEffect(() => {
    setN(null);
    if (!criterioValido(criterio)) return;
    let vivo = true;
    const id = setTimeout(() => {
      contarNaFila(camposDaRegra(criterio))
        .then((v) => vivo && setN(v))
        .catch(() => undefined);
    }, 400);
    return () => {
      vivo = false;
      clearTimeout(id);
    };
  }, [criterio.campo, criterio.modo, criterio.sentido, criterio.texto]);
  if (n === null) return null;
  return (
    <Texto sec tamanho={13} estilo={{ marginBottom: 8 }}>
      Na fila: {n} {n === 1 ? "gasto sai" : "gastos saem"} com esta regra.
    </Texto>
  );
}

function LinhaPulado({ item, aoTocar }: { item: ItemFila; aoTocar: () => void }) {
  const c = useCores();
  const { dinheiro } = usePrivacidade();
  const t = item.t;
  const total = parcelada(t) ? Number(t.valor_total_compra ?? Number(t.valor) * (t.total_parcelas ?? 1)) : Number(t.valor);
  return (
    <Pressable onPress={aoTocar}>
      <Linha estilo={{ paddingVertical: 8, borderTopWidth: 1, borderTopColor: c.borda }}>
        <View style={{ flex: 1 }}>
          <Texto tamanho={14} linhas={1}>
            {titulo(t)}
          </Texto>
          <Texto sec tamanho={12} linhas={1}>
            {diaMes(item.dia)} · {nomeDaCategoria(t)}
          </Texto>
        </View>
        <Texto forte tamanho={14}>−{dinheiro(total)}</Texto>
      </Linha>
    </Pressable>
  );
}

interface LinhaExtrato {
  id: string;
  data: string;
  descricao: string | null;
  valor: number;
  sentido: string;
}

/**
 * "Ver no extrato" (pedido do dono, 11/10): os lançamentos da mesma conta 3 dias antes e depois do gasto,
 * com ele destacado, para lembrar o que foi. Fica por cima da fila (não sai da tela de classificar).
 */
function ExtratoPerto({ item, aoFechar }: { item: ItemFila | null; aoFechar: () => void }) {
  const c = useCores();
  const { dinheiro } = usePrivacidade();
  const [linhas, setLinhas] = useState<LinhaExtrato[] | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const t = item?.t;
  useEffect(() => {
    if (!t) return;
    setLinhas(null);
    setErro(null);
    const dia = new Date(t.data).getTime();
    const ini = new Date(dia - 3 * 86_400_000).toISOString();
    const fim = new Date(dia + 4 * 86_400_000).toISOString();
    let vivo = true;
    void supabase()
      .from("v_transacoes")
      .select("id, data, descricao, valor, sentido")
      .eq("account_id", t.account_id)
      .gte("data", ini)
      .lt("data", fim)
      .order("data", { ascending: false })
      .limit(80)
      .then(({ data, error }) => {
        if (!vivo) return;
        if (error) setErro(error.message);
        else setLinhas((data ?? []) as LinhaExtrato[]);
      });
    return () => {
      vivo = false;
    };
  }, [t?.id]);
  if (!item || !t) return null;
  return (
    <Modal visible animationType="slide" onRequestClose={aoFechar}>
      <SafeAreaView style={{ flex: 1, backgroundColor: c.fundo }}>
        <Linha estilo={{ justifyContent: "space-between", paddingHorizontal: 16, paddingTop: 12, paddingBottom: 4 }}>
          <Texto forte tamanho={18}>Extrato</Texto>
          <Pressable onPress={aoFechar} hitSlop={10}>
            <Ionicons name="close" size={24} color={c.textoSec} />
          </Pressable>
        </Linha>
        <Texto sec tamanho={13} estilo={{ paddingHorizontal: 16, marginBottom: 10 }}>
          {[t.banco, t.conta_nome].filter(Boolean).join(" · ")}: 3 dias antes e depois. O gasto que você está classificando está destacado.
        </Texto>
        <ScrollView contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 30 }}>
          {erro ? <Aviso>{erro}</Aviso> : null}
          {!linhas && !erro ? <Vazio>Carregando…</Vazio> : null}
          {(linhas ?? []).map((l) => {
            const este = l.id === t.id;
            return (
              <Pressable key={l.id} onPress={() => {
                aoFechar(); // o extrato é um Modal: fecha antes de abrir a transação por cima
                router.push(`/transacao/${encodeURIComponent(l.id)}`);
              }}>
                <Linha
                  estilo={{
                    gap: 10,
                    paddingVertical: 10,
                    paddingHorizontal: 12,
                    marginBottom: 6,
                    borderRadius: 10,
                    borderWidth: este ? 2 : 1,
                    borderColor: este ? c.primaria : c.borda,
                    backgroundColor: c.superficie,
                  }}
                >
                  <View style={{ flex: 1 }}>
                    <Texto forte={este} tamanho={14} linhas={2}>
                      {l.descricao ?? "Sem descrição"}
                    </Texto>
                    <Texto sec tamanho={12}>{dataHora(l.data)}</Texto>
                  </View>
                  <Texto forte tamanho={14} cor={l.sentido === "entrada" ? c.entrada : undefined}>
                    {l.sentido === "entrada" ? "+" : "−"}
                    {dinheiro(Number(l.valor))}
                  </Texto>
                </Linha>
              </Pressable>
            );
          })}
          {linhas && !linhas.length ? <Vazio>Nenhum lançamento nesses dias.</Vazio> : null}
        </ScrollView>
      </SafeAreaView>
    </Modal>
  );
}
