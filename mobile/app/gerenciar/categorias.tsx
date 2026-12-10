// Categorias e regras (reorganizada a pedido do dono, 09/10).
// - Uma lista só, categoria › subcategorias, com as suas e as da Pluggy: toque para abrir.
// - Segurar uma linha (ou "Organizar") entra no modo de edição: arraste pela alça (≡) para mudar
//   a ordem ou levar uma subcategoria para outra categoria. Uma camada só.
// - Interruptor: esconder da lista de escolher (os gastos que já estão nela continuam).
// - Lápis (só nas suas): nome, cor, "colocar dentro de" e excluir.
// - Regras ficam recolhidas; tocando, abrem.
import { type ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { Alert, Pressable, Switch, TextInput, View } from "react-native";
import { Stack } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/lib/supabase";
import { type Regra, useCategorias, useCategoriasPluggy, useRecarregar, useRegras } from "@/dados/consultas";
import { linhasDaArvore, type NoCategoria, ordenarAlfabetica, salvarArranjo, useArranjo, useArvoreCategorias, useOrdemCategorias } from "@/dados/arvoreCategorias";
import { BotoesOrdem } from "@/componentes/OrdemCategorias";
import { camposDaRegra, CRITERIO_VAZIO, type Criterio, CriterioRegra, criterioValido, descreverCriterio, DICA_PRIORIDADE } from "@/componentes/CriterioRegra";
import { ComDica, ItensDica } from "@/componentes/Dica";
import { ListaArrastavel, moverBloco } from "@/componentes/ListaArrastavel";
import { NovaCategoria, SeletorCor } from "@/componentes/NovaCategoria";
import { type CategoriaEscolhida, SeletorCategoria } from "@/componentes/SeletorCategoria";
import { Aviso, Botao, Campo, Cartao, Chip, Linha, Tela, Texto, Vazio, ESCALA_MAX } from "@/componentes/ui";
import { formatarDocumento } from "@/lib/documentos";
import { vibrar } from "@/lib/vibrar";
import { useCores } from "@/tema";

interface Fileira {
  chave: string;
  no: NoCategoria;
  cabeca: boolean;
  /** Chave da categoria (cabeça) desta fileira. */
  dono: string;
}

const semAcento = (t: string) => t.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");

const podeReceber = (chave: string) => chave.startsWith("p:") || chave.startsWith("g:");

/** Tira um nó da árvore e põe dentro de "destino" (null = categoria principal, no fim). */
function moverNo(arvore: NoCategoria[], chave: string, destino: string | null): NoCategoria[] {
  let achado: NoCategoria | null = null;
  const sem = arvore
    .filter((n) => {
      if (n.chave === chave) {
        achado = n;
        return false;
      }
      return true;
    })
    .map((n) => {
      const filhos = n.filhos.filter((f) => {
        if (f.chave === chave) {
          achado = f;
          return false;
        }
        return true;
      });
      return filhos.length === n.filhos.length ? n : { ...n, filhos };
    });
  if (!achado) return arvore;
  const no = { ...(achado as NoCategoria), pai: destino, filhos: destino ? [] : (achado as NoCategoria).filhos };
  if (!destino) return [...sem, no];
  return sem.map((n) => (n.chave === destino ? { ...n, filhos: [...n.filhos, no] } : n));
}

export default function Categorias() {
  const c = useCores();
  const qc = useQueryClient();
  const recarregar = useRecarregar();
  const { arvore, carregando, semServidor } = useArvoreCategorias();
  // Ordem alfabética só muda a vista; gravar, mover e esconder usam sempre a árvore personalizada.
  const [ordem, setOrdem] = useOrdemCategorias();
  const vista = useMemo(() => (ordem === "alfabetica" ? ordenarAlfabetica(arvore) : arvore), [ordem, arvore]);
  const arranjo = useArranjo();
  const regras = useRegras();
  const categorias = useCategorias();
  const pluggy = useCategoriasPluggy();
  const [editando, setEditando] = useState(false);
  const [abertas, setAbertas] = useState<Set<string>>(new Set());
  const [editandoNo, setEditandoNo] = useState<string | null>(null);
  const [verRegras, setVerRegras] = useState(false);
  const [verNova, setVerNova] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [busca, setBusca] = useState("");
  const mudou = useRef(false);
  // Busca (pedido do dono, 10/10): filtra as categorias pelo nome (sem acento); a categoria que tem uma
  // subcategoria encontrada abre sozinha. Não vale no modo Organizar.
  const termo = editando ? "" : semAcento(busca.trim());

  // Mudar o lugar muda as somas: ao concluir (ou sair), recarrega as transações.
  function concluir() {
    setEditando(false);
    if (mudou.current) {
      mudou.current = false;
      void recarregar("transacoes");
    }
  }
  useEffect(
    () => () => {
      if (mudou.current) void recarregar("transacoes");
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  /** Grava a árvore inteira (mostra na hora; o servidor confirma depois). */
  async function gravar(nova: NoCategoria[]) {
    setErro(null);
    const linhas = linhasDaArvore(nova);
    qc.setQueryData(["categorias-arranjo"], { linhas, semServidor: false });
    mudou.current = true;
    try {
      await salvarArranjo(linhas);
    } catch (e) {
      setErro(e instanceof Error ? e.message : String(e));
      void arranjo.refetch();
    }
  }

  const fileiras = useMemo(() => {
    const lista: Fileira[] = [];
    const casa = (x: NoCategoria) => semAcento(x.nome).includes(termo);
    for (const n of vista) {
      const filhosAchados = termo ? n.filhos.filter(casa) : [];
      if (termo && !casa(n) && !filhosAchados.length) continue;
      lista.push({ chave: n.chave, no: n, cabeca: true, dono: n.chave });
      const filhos = filhosAchados.length ? filhosAchados : abertas.has(n.chave) ? n.filhos : [];
      for (const f of filhos) lista.push({ chave: f.chave, no: f, cabeca: false, dono: n.chave });
    }
    return lista;
  }, [vista, abertas, termo]);

  function alternar(chave: string) {
    setAbertas((a) => {
      const novo = new Set(a);
      if (novo.has(chave)) novo.delete(chave);
      else novo.add(chave);
      return novo;
    });
  }

  function entrarNaEdicao() {
    if (editando || semServidor) return;
    vibrar.toque();
    setBusca("");
    setOrdem("personalizada"); // arrastar mexe na sua ordem: mostra ela
    setEditandoNo(null);
    setEditando(true);
  }

  const bloco = (i: number) => {
    const f = fileiras[i];
    if (!f?.cabeca || !abertas.has(f.chave)) return 1;
    return 1 + f.no.filhos.length;
  };

  function alvoValido(de: number, n: number, para: number): boolean {
    const resto = [...fileiras.slice(0, de), ...fileiras.slice(de + n)];
    const f = fileiras[de];
    if (f.cabeca) return para === resto.length || resto[para].cabeca;
    if (para === 0) return false;
    // A categoria de cima precisa poder receber (sua ou grupo da Pluggy).
    for (let k = para - 1; k >= 0; k--) if (resto[k].cabeca) return podeReceber(resto[k].chave);
    return false;
  }

  function soltar(de: number, n: number, para: number) {
    const nova = moverBloco(fileiras, de, n, para);
    const porChave = new Map(arvore.map((x) => [x.chave, x]));
    const arv: NoCategoria[] = [];
    let atual: NoCategoria | null = null;
    for (const f of nova) {
      if (f.cabeca) {
        const original = porChave.get(f.chave)!;
        atual = { ...original, filhos: abertas.has(f.chave) ? [] : [...original.filhos] };
        arv.push(atual);
      } else if (atual) {
        atual.filhos.push({ ...f.no, pai: atual.chave });
      }
    }
    // Quem recebeu uma subcategoria fica aberto.
    const movida = fileiras[de];
    if (!movida.cabeca) {
      const dono = arv.find((x) => x.filhos.some((y) => y.chave === movida.chave));
      if (dono) setAbertas((a) => new Set(a).add(dono.chave));
    }
    void gravar(arv);
  }

  function alternarOculta(no: NoCategoria, mostrar: boolean) {
    const marcar = (x: NoCategoria): NoCategoria => (x.chave === no.chave ? { ...x, oculta: !mostrar } : x);
    void gravar(arvore.map((x) => ({ ...marcar(x), filhos: x.filhos.map(marcar) })));
  }

  const renderizar = (f: Fileira, { alca, arrastando }: { alca: ReactNode | null; arrastando: boolean }) => {
    const n = f.no;
    const aberta = abertas.has(n.chave);
    const editandoEste = editandoNo === n.chave && !editando;
    return (
      <View style={{ paddingLeft: f.cabeca ? 0 : 22, paddingBottom: 6 }}>
        <View
          style={{
            borderRadius: 12,
            borderWidth: 1,
            borderColor: arrastando ? c.primaria : c.borda,
            backgroundColor: c.superficie,
          }}
        >
          <Pressable onPress={() => (f.cabeca ? alternar(n.chave) : undefined)} onLongPress={entrarNaEdicao} delayLongPress={500}>
            <Linha estilo={{ paddingVertical: 10, paddingHorizontal: 12, gap: 8 }}>
              <View style={{ width: 12, height: 12, borderRadius: 6, backgroundColor: n.cor ?? c.trilho }} />
              <View style={{ flex: 1, opacity: n.oculta ? 0.5 : 1 }}>
                <Texto forte={f.cabeca} tamanho={15} linhas={2}>
                  {n.nome}
                </Texto>
                <Texto sec tamanho={12}>
                  {[n.sua ? "Sua" : "Pluggy", f.cabeca && n.filhos.length ? `${n.filhos.length} ${n.filhos.length === 1 ? "subcategoria" : "subcategorias"}` : null, n.oculta ? "escondida" : null]
                    .filter(Boolean)
                    .join(" · ")}
                </Texto>
              </View>
              {alca ?? (
                <>
                  {n.sua ? (
                    <Pressable onPress={() => setEditandoNo(editandoEste ? null : n.chave)} hitSlop={10}>
                      <Ionicons name="pencil" size={18} color={c.textoSec} />
                    </Pressable>
                  ) : null}
                  <Switch
                    value={!n.oculta}
                    onValueChange={(v) => alternarOculta(n, v)}
                    disabled={semServidor}
                    trackColor={{ true: c.primaria, false: c.trilho }}
                    thumbColor={c.superficie}
                  />
                </>
              )}
              {f.cabeca && n.filhos.length ? <Ionicons name={aberta ? "chevron-up" : "chevron-down"} size={18} color={c.textoSec} /> : null}
            </Linha>
          </Pressable>
          {editandoEste ? <EditarCategoria no={n} arvore={arvore} aoMover={(destino) => void gravar(moverNo(arvore, n.chave, destino))} aoFechar={() => setEditandoNo(null)} /> : null}
        </View>
      </View>
    );
  };

  const nomePorId = new Map((categorias.data ?? []).map((x) => [x.id, x.nome]));
  const nomePluggy = new Map((pluggy.data ?? []).map((x) => [x.id, x.nome]));
  const regrasAchadas = termo ? (regras.data ?? []).filter((r) => regraCasa(r, termo, nomePorId, nomePluggy)).length : 0;

  return (
    <Tela bordas={[]} rolar={false}>
      <Stack.Screen
        options={{
          title: "Categorias e regras",
          headerShown: true,
          headerRight: () =>
            semServidor ? null : (
              <Pressable onPress={() => (editando ? concluir() : entrarNaEdicao())} hitSlop={10}>
                <Texto forte tamanho={15} cor={c.primaria}>
                  {editando ? "Concluir" : "Organizar"}
                </Texto>
              </Pressable>
            ),
        }}
      />
      <ListaArrastavel
        itens={fileiras}
        editando={editando}
        bloco={bloco}
        alvoValido={alvoValido}
        aoSoltar={soltar}
        renderizar={renderizar}
        cabecalho={
          <View>
            <Texto sec tamanho={13} estilo={{ marginBottom: 12 }}>
              {editando
                ? "Arraste pela alça (≡) para mudar a ordem ou levar uma subcategoria para outra categoria. Toque numa categoria para abrir. Toque em Concluir quando terminar."
                : "Categoria é o tipo do gasto (mercado, combustível, aluguel): cada gasto tem uma só. Para juntar gastos de tipos diferentes por um motivo seu, como uma viagem, use tags. Aqui ficam as suas e as automáticas da Pluggy, cada uma com as subcategorias: toque para abrir, segure para organizar. O interruptor esconde da lista de escolher."}
            </Texto>
            {editando ? null : <BotoesOrdem />}
            {editando ? null : (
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
                  placeholder="Buscar categoria"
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
            )}
            {termo && !carregando && !fileiras.length ? <Vazio>Nenhuma categoria com “{busca.trim()}”.</Vazio> : null}
            {semServidor ? <Aviso>Para organizar as categorias, rode o ATUALIZAR-BACKEND-TODOS.</Aviso> : null}
            {erro ? <Aviso>{erro}</Aviso> : null}
            {carregando ? <Vazio>Carregando…</Vazio> : null}
          </View>
        }
        rodape={
          editando ? null : (
            <View style={{ marginTop: 8 }}>
              <Pressable onPress={() => setVerNova((v) => !v)} hitSlop={8} style={{ alignSelf: "flex-start", marginBottom: 10 }}>
                <Texto tamanho={14} cor={c.primaria}>
                  {verNova ? "Fechar" : "+ Criar nova categoria"}
                </Texto>
              </Pressable>
              {verNova ? (
                <Cartao>
                  <NovaCategoria
                    aoCriar={() => setVerNova(false)}
                    aoUsarExistente={(cat) => {
                      // Aqui "usar" mostra a que já existe na lista (pela busca).
                      setVerNova(false);
                      setBusca(cat.nome);
                    }}
                  />
                </Cartao>
              ) : null}

              <Pressable onPress={() => setVerRegras((v) => !v)} hitSlop={8}>
                <Linha estilo={{ justifyContent: "space-between", marginTop: 14, marginBottom: 8 }}>
                  <ComDica dica={<ItensDica itens={DICA_PRIORIDADE} />}>
                    <Texto sec forte tamanho={13} estilo={{ textTransform: "uppercase", letterSpacing: 0.5 }}>
                      Regras ({termo ? `${regrasAchadas} de ${regras.data?.length ?? 0}` : regras.data?.length ?? 0})
                    </Texto>
                  </ComDica>
                  <Linha estilo={{ gap: 4 }}>
                    <Texto tamanho={13} cor={c.primaria}>
                      {verRegras ? "Recolher" : "Mostrar"}
                    </Texto>
                    <Ionicons name={verRegras ? "chevron-up" : "chevron-down"} size={16} color={c.primaria} />
                  </Linha>
                </Linha>
              </Pressable>
              {verRegras || (termo && regrasAchadas) ? <Regras nomePorId={nomePorId} nomePluggy={nomePluggy} termo={termo} /> : null}
            </View>
          )
        }
      />
    </Tela>
  );
}

/** Lápis de uma categoria sua: nome, cor, colocar dentro de outra e excluir. */
function EditarCategoria({
  no,
  arvore,
  aoMover,
  aoFechar,
}: {
  no: NoCategoria;
  arvore: NoCategoria[];
  aoMover: (destino: string | null) => void;
  aoFechar: () => void;
}) {
  const c = useCores();
  const recarregar = useRecarregar();
  const [nome, setNome] = useState(no.nome);
  const [cor, setCor] = useState(no.cor);
  const [erro, setErro] = useState<string | null>(null);
  // Uma camada só: quem tem subcategorias não vai para dentro de outra.
  const destinos = no.filhos.length ? [] : arvore.filter((x) => x.chave !== no.chave && podeReceber(x.chave));

  async function salvar() {
    setErro(null);
    const { error } = await supabase().from("categories").update({ nome: nome.trim(), cor }).eq("id", no.categoriaId);
    if (error) return setErro(error.message.includes("duplicate") ? "Já existe uma categoria com esse nome." : error.message);
    aoFechar();
    await recarregar("categorias", "transacoes"); // nome e cor aparecem nas transações
  }

  async function excluir() {
    // Quantas transações estão nela agora (pedido do dono, 11/10). Sem internet: pergunta sem o número.
    const { count, error: eConta } = await supabase()
      .from("transactions")
      .select("id", { count: "exact", head: true })
      .eq("categoria_propria_id", no.categoriaId);
    const qtd = eConta || count === null ? null : count;
    const quantas =
      qtd === null
        ? "As transações dela voltam para a categoria automática"
        : qtd === 0
          ? "Nenhuma transação está nela agora"
          : `${qtd} ${qtd === 1 ? "transação está nela e volta" : "transações estão nela e voltam"} para a categoria automática`;
    Alert.alert(
      `Excluir "${no.nome}"?`,
      `${quantas}. As regras e o orçamento dela são apagados.${no.filhos.length ? " As subcategorias de dentro voltam para o lugar de antes." : ""}`,
      [
        { text: "Cancelar", style: "cancel" },
        {
          text: "Excluir",
          style: "destructive",
          onPress: async () => {
            const { error } = await supabase().from("categories").delete().eq("id", no.categoriaId);
            if (error) return setErro(error.message);
            const { error: e2 } = await supabase().rpc("aplicar_minhas_regras");
            if (e2) setErro(`Categoria excluída, mas as regras não foram reaplicadas agora: ${e2.message}`);
            await recarregar("categorias", "regras", "orcamentos", "transacoes");
          },
        },
      ],
    );
  }

  return (
    <View style={{ paddingHorizontal: 12, paddingBottom: 12 }}>
      <Campo rotulo="Nome" value={nome} onChangeText={setNome} autoCapitalize="sentences" />
      <SeletorCor valor={cor} aoEscolher={setCor} />
      <Botao titulo="Salvar" onPress={() => void salvar()} desativado={!nome.trim()} />
      {destinos.length || no.pai ? (
        <>
          <Texto sec tamanho={13} estilo={{ marginTop: 12, marginBottom: 8 }}>
            Colocar dentro de
          </Texto>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
            <Chip rotulo="Nenhuma (categoria principal)" ativo={!no.pai} onPress={() => no.pai && aoMover(null)} />
            {destinos.map((d) => (
              <Chip key={d.chave} rotulo={d.nome} cor={d.cor ?? undefined} ativo={no.pai === d.chave} onPress={() => no.pai !== d.chave && aoMover(d.chave)} />
            ))}
          </View>
        </>
      ) : null}
      <Botao titulo="Excluir categoria" tipo="perigo" onPress={excluir} />
      {erro ? <Aviso>{erro}</Aviso> : null}
    </View>
  );
}

/** Nome da categoria de destino de uma regra. */
function destinoDaRegra(r: Regra, nomePorId: Map<string, string>, nomePluggy: Map<string, string>): string {
  return r.category_id ? nomePorId.get(r.category_id) ?? "?" : `${nomePluggy.get(r.pluggy_categoria_id ?? "") ?? "Categoria"} (Pluggy)`;
}

/** A busca da tela também filtra as regras: pelo texto da regra ou pela categoria de destino. */
function regraCasa(r: Regra, termo: string, nomePorId: Map<string, string>, nomePluggy: Map<string, string>): boolean {
  return semAcento(`${r.texto_contem} ${destinoDaRegra(r, nomePorId, nomePluggy)}`).includes(termo);
}

/** Critério de uma regra já gravada, para editar. */
function criterioDaRegra(r: Regra): Criterio {
  const campo = (r.campo ?? "descricao") as Criterio["campo"];
  return {
    campo,
    modo: (r.modo ?? "contem") as Criterio["modo"],
    sentido: (r.sentido ?? "ambos") as Criterio["sentido"],
    texto: campo === "documento" ? formatarDocumento(r.texto_contem) ?? r.texto_contem : r.texto_contem,
  };
}

function Regras({ nomePorId, nomePluggy, termo }: { nomePorId: Map<string, string>; nomePluggy: Map<string, string>; termo: string }) {
  const c = useCores();
  const regras = useRegras();
  const recarregar = useRecarregar();
  const [criterio, setCriterio] = useState<Criterio>(CRITERIO_VAZIO);
  const [destino, setDestino] = useState<CategoriaEscolhida | null>(null);
  // Editar (pedido do dono, 10/10): o lápis abre o mesmo formulário logo abaixo da regra.
  const [editandoId, setEditandoId] = useState<string | null>(null);
  const [criterioEd, setCriterioEd] = useState<Criterio>(CRITERIO_VAZIO);
  const [destinoEd, setDestinoEd] = useState<CategoriaEscolhida | null>(null);
  const [escolhendo, setEscolhendo] = useState<"nova" | "editar" | null>(null);
  const [salvando, setSalvando] = useState(false);
  const [buscaRegra, setBuscaRegra] = useState("");
  const [erro, setErro] = useState<string | null>(null);

  async function criarRegra() {
    if (!destino) return;
    setErro(null);
    const { error } = await supabase()
      .from("category_rules")
      .insert({ ...camposDaRegra(criterio), category_id: destino.categoria, pluggy_categoria_id: destino.categoria ? null : destino.pluggy });
    if (error) return setErro(error.message);
    const { error: e2 } = await supabase().rpc("aplicar_minhas_regras");
    if (e2) setErro(`Regra criada, mas ainda não aplicada às transações: ${e2.message}`);
    setCriterio(CRITERIO_VAZIO);
    setDestino(null);
    await recarregar("regras", "transacoes");
  }

  function editar(r: Regra) {
    setErro(null);
    if (editandoId === r.id) return setEditandoId(null);
    setEditandoId(r.id);
    setCriterioEd(criterioDaRegra(r));
    setDestinoEd({ categoria: r.category_id, pluggy: r.category_id ? null : r.pluggy_categoria_id, nome: destinoDaRegra(r, nomePorId, nomePluggy) });
  }

  async function salvarEdicao() {
    if (!editandoId || !destinoEd || salvando) return;
    setErro(null);
    setSalvando(true);
    try {
      const { error } = await supabase()
        .from("category_rules")
        .update({ ...camposDaRegra(criterioEd), category_id: destinoEd.categoria, pluggy_categoria_id: destinoEd.categoria ? null : destinoEd.pluggy })
        .eq("id", editandoId);
      if (error) return setErro(error.message);
      // Reaplica: o que a regra pegava antes e não pega mais volta para a automática (ou para outra regra).
      const { error: e2 } = await supabase().rpc("aplicar_minhas_regras");
      if (e2) setErro(`Regra salva, mas ainda não aplicada às transações: ${e2.message}`);
      setEditandoId(null);
      await recarregar("regras", "transacoes");
    } finally {
      setSalvando(false);
    }
  }

  function excluirRegra(id: string) {
    Alert.alert(
      "Excluir esta regra?",
      "As transações que ela categorizava voltam para a categoria automática (ou para outra regra que sirva).",
      [
        { text: "Cancelar", style: "cancel" },
        {
          text: "Excluir",
          style: "destructive",
          onPress: async () => {
            setErro(null);
            const { error } = await supabase().from("category_rules").delete().eq("id", id);
            if (error) return setErro(error.message);
            const { error: e2 } = await supabase().rpc("aplicar_minhas_regras");
            if (e2) setErro(`Regra excluída, mas as regras não foram reaplicadas agora: ${e2.message}`);
            await recarregar("regras", "transacoes");
          },
        },
      ],
    );
  }

  // Busca só das regras (pedido do dono, 11/10): pelo texto da regra ou pela categoria; soma com a busca do topo.
  const termoRegra = semAcento(buscaRegra.trim());
  const visiveis = (regras.data ?? []).filter(
    (r) => (!termo || regraCasa(r, termo, nomePorId, nomePluggy)) && (!termoRegra || regraCasa(r, termoRegra, nomePorId, nomePluggy)),
  );

  return (
    <View>
      {erro ? <Aviso>{erro}</Aviso> : null}
      {(regras.data?.length ?? 0) > 3 ? (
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
            marginBottom: 10,
          }}
        >
          <Ionicons name="search" size={18} color={c.textoSec} />
          <TextInput maxFontSizeMultiplier={ESCALA_MAX}
            value={buscaRegra}
            onChangeText={setBuscaRegra}
            placeholder="Buscar regra (texto ou categoria)"
            placeholderTextColor={c.textoSec}
            style={{ flex: 1, paddingVertical: 10, color: c.texto, fontSize: 15 }}
            autoCorrect={false}
          />
          {buscaRegra ? (
            <Pressable onPress={() => setBuscaRegra("")} hitSlop={10}>
              <Ionicons name="close-circle" size={18} color={c.textoSec} />
            </Pressable>
          ) : null}
        </View>
      ) : null}
      {termoRegra && !visiveis.length ? <Vazio>Nenhuma regra com “{buscaRegra.trim()}”.</Vazio> : null}
      {visiveis.map((r) => (
          <Cartao key={r.id}>
            <Linha estilo={{ gap: 14 }}>
              <View style={{ flex: 1 }}>
                <Texto>{descreverCriterio(r)}</Texto>
                <Texto sec tamanho={12}>→ {destinoDaRegra(r, nomePorId, nomePluggy)}</Texto>
              </View>
              <Pressable onPress={() => editar(r)} hitSlop={10}>
                <Ionicons name={editandoId === r.id ? "close" : "pencil"} size={18} color={c.textoSec} />
              </Pressable>
              <Pressable onPress={() => excluirRegra(r.id)} hitSlop={10}>
                <Ionicons name="trash-outline" size={18} color={c.erro} />
              </Pressable>
            </Linha>
            {editandoId === r.id ? (
              <View style={{ marginTop: 12, paddingTop: 12, borderTopWidth: 1, borderTopColor: c.borda }}>
                <Texto forte estilo={{ marginBottom: 10 }}>Editar regra</Texto>
                <CriterioRegra valor={criterioEd} aoMudar={setCriterioEd} />
                <Texto sec tamanho={13} estilo={{ marginBottom: 8 }}>Usar a categoria</Texto>
                <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, marginBottom: 8 }}>
                  <Chip rotulo={destinoEd ? destinoEd.nome : "Escolher categoria…"} ativo={!!destinoEd} onPress={() => setEscolhendo("editar")} />
                </View>
                <Botao titulo="Salvar e aplicar" onPress={() => void salvarEdicao()} desativado={!criterioValido(criterioEd) || !destinoEd} carregando={salvando} />
                <Botao titulo="Cancelar" tipo="secundario" onPress={() => setEditandoId(null)} />
              </View>
            ) : null}
          </Cartao>
        ))}
      {!regras.isLoading && !regras.data?.length ? <Vazio>Nenhuma regra ainda.</Vazio> : null}
      <Cartao>
        <Texto forte estilo={{ marginBottom: 10 }}>Nova regra</Texto>
        <CriterioRegra valor={criterio} aoMudar={setCriterio} />
        <Texto sec tamanho={13} estilo={{ marginBottom: 8 }}>Usar a categoria</Texto>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, marginBottom: 8 }}>
          <Chip rotulo={destino ? destino.nome : "Escolher categoria…"} ativo={!!destino} onPress={() => setEscolhendo("nova")} />
        </View>
        <Botao titulo="Criar regra e aplicar" onPress={() => void criarRegra()} desativado={!criterioValido(criterio) || !destino} />
      </Cartao>
      <SeletorCategoria
        visivel={!!escolhendo}
        aoFechar={() => setEscolhendo(null)}
        aoEscolher={(d) => {
          if (escolhendo === "editar") setDestinoEd(d);
          else setDestino(d);
          setEscolhendo(null);
        }}
        titulo="Categoria da regra"
        criar
      />
    </View>
  );
}
