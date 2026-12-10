// Novo lançamento manual (ou edição, com ?id=). Vai para uma conta manual.
// Pode ser recorrente: aí vira uma regra, e os lançamentos são criados sozinhos em cada data.
import { useEffect, useState } from "react";
import { Pressable, View } from "react-native";
import { router, Stack, useLocalSearchParams } from "expo-router";
import { supabase } from "@/lib/supabase";
import { nomeDaCategoria, useAtualizarTransacoes, useContas, useRecarregar, useTransacao } from "@/dados/consultas";
import { lerDataHora, lerValor, paraCampoData, paraCampoHora } from "@/lib/formatar";
import { Aviso, Botao, Campo, Carregando, Cartao, Chip, Linha, Secao, Tela, Texto } from "@/componentes/ui";
import { type CategoriaEscolhida, SeletorCategoria } from "@/componentes/SeletorCategoria";
import { useCores } from "@/tema";
import { type Recorrencia, recorrenciaInicial, SeletorRecorrencia } from "@/componentes/SeletorRecorrencia";

const dois = (n: number) => String(n).padStart(2, "0");
const diaIso = (d: Date) => `${d.getFullYear()}-${dois(d.getMonth() + 1)}-${dois(d.getDate())}`;

export default function Lancamento() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const recarregar = useRecarregar();
  const atualizarTransacoes = useAtualizarTransacoes();
  const contas = useContas();
  const c = useCores();
  const existente = useTransacao(id);
  const agora = new Date();

  const [sentido, setSentido] = useState<"saida" | "entrada">("saida");
  const [valor, setValor] = useState("");
  const [descricao, setDescricao] = useState("");
  const [data, setData] = useState(paraCampoData(agora));
  const [hora, setHora] = useState(paraCampoHora(agora));
  const [conta, setConta] = useState<string | null>(null);
  // Categoria sua ou da Pluggy, escolhida na lista completa (a mesma de Classificar gastos).
  const [categoria, setCategoria] = useState<CategoriaEscolhida | null>(null);
  const [escolhendo, setEscolhendo] = useState(false);
  const [novaConta, setNovaConta] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [repeticao, setRepeticao] = useState<Recorrencia>(() => recorrenciaInicial(agora));

  const manuais = (contas.data ?? []).filter((x) => x.manual);

  // A data é o primeiro lançamento: ao mudar, a regra da repetição acompanha (dia do mês, dia e semana).
  useEffect(() => {
    const d = lerDataHora(data, "12:00");
    if (!d) return;
    const base = recorrenciaInicial(d);
    setRepeticao((r) => ({
      ...r,
      diaMes: base.diaMes,
      semanaMes: base.semanaMes,
      diaSemana: base.diaSemana,
      diasSemana: r.diasSemana.length <= 1 ? base.diasSemana : r.diasSemana,
    }));
  }, [data]);

  useEffect(() => {
    const t = existente.data;
    if (!t) return;
    const d = new Date(t.data);
    setSentido(t.sentido);
    setValor(String(t.valor).replace(".", ","));
    setDescricao(t.descricao ?? "");
    setData(paraCampoData(d));
    setHora(paraCampoHora(d));
    setConta(t.account_id);
    // Só a escolhida à mão aparece aqui: a que veio de regra continua seguindo a regra.
    setCategoria(
      t.categoria_manual && (t.categoria_propria_id || t.pluggy_categoria_manual_id)
        ? { categoria: t.categoria_propria_id, pluggy: t.categoria_propria_id ? null : t.pluggy_categoria_manual_id, nome: nomeDaCategoria(t) }
        : null,
    );
  }, [existente.data]);

  useEffect(() => {
    if (!conta && !id && manuais.length) setConta(manuais[0].id);
  }, [manuais.length]);

  if (id && existente.isLoading) return <Carregando />;

  async function criarConta() {
    const { data: nova, error } = await supabase().from("accounts").insert({ nome: novaConta.trim(), tipo: "BANK", manual: true }).select("id").single();
    if (error) return setErro(error.message);
    setNovaConta("");
    setConta(nova.id as string);
    await recarregar("contas");
  }

  async function salvar() {
    setErro(null);
    const v = lerValor(valor);
    const quando = lerDataHora(data, hora);
    if (!v) return setErro("Valor inválido.");
    if (!quando) return setErro("Data ou hora inválida. Use dd/mm/aaaa e hh:mm.");
    if (!conta) return setErro("Escolha ou crie uma conta manual.");
    if (!id && repeticao.frequencia !== "nenhuma") {
      if (categoria?.pluggy) return setErro("A repetição só guarda categorias suas. Escolha uma das suas (ou crie uma no fim da lista).");
      return salvarRecorrencia(v, quando);
    }
    setOcupado(true);
    const campos = {
      account_id: conta,
      data: quando.toISOString(),
      descricao: descricao.trim() || null,
      valor: v,
      sentido,
    };
    const resultado = id
      ? await supabase().from("transactions").update(campos).eq("id", id)
      : await supabase()
          .from("transactions")
          .insert({
            ...campos,
            manual: true,
            categoria_propria_id: categoria?.categoria ?? null,
            pluggy_categoria_manual_id: categoria?.pluggy ?? null,
            categoria_manual: !!categoria,
          })
          .select("id")
          .single();
    let falha = resultado.error?.message;
    // Só mexe na categoria se ela mudou no formulário.
    const antes = existente.data?.categoria_manual ? existente.data : null;
    const mudou =
      (categoria?.categoria ?? null) !== (antes?.categoria_propria_id ?? null) ||
      (categoria?.pluggy ?? null) !== (antes?.categoria_propria_id ? null : antes?.pluggy_categoria_manual_id ?? null);
    if (!falha && id && mudou) {
      const r = await supabase()
        .from("transactions")
        .update({ categoria_propria_id: categoria?.categoria ?? null, pluggy_categoria_manual_id: categoria?.pluggy ?? null, categoria_manual: !!categoria })
        .eq("id", id);
      falha = r.error?.message;
    }
    // Sem categoria escolhida à mão, vale a regra (ex.: "contém Abastecimento"), também depois de editar a descrição.
    if (!falha && !categoria) {
      const r = await supabase().rpc("aplicar_minhas_regras");
      falha = r.error?.message;
    }
    if (falha) {
      setOcupado(false);
      return setErro(falha);
    }
    const idSalvo = id ?? ((resultado.data as { id: string } | null)?.id ?? null);
    // Só busca este lançamento e encaixa nas listas (não baixa os meses inteiros de novo).
    // O saldo da conta manual vem da soma das transações: recarrega as contas também.
    // Já salvou: se a atualização das listas falhar (sem internet), fecha mesmo assim.
    try {
      await Promise.all([idSalvo ? atualizarTransacoes([idSalvo]) : recarregar("transacoes"), recarregar("contas")]);
    } catch {
      // as listas se atualizam na próxima sincronização
    } finally {
      setOcupado(false);
      router.back();
    }
  }

  async function salvarRecorrencia(v: number, quando: Date) {
    let fim: string | null = null;
    if (repeticao.ate.trim()) {
      const d = lerDataHora(repeticao.ate, "12:00");
      if (!d) return setErro("Data final inválida. Use dd/mm/aaaa.");
      if (diaIso(d) < diaIso(quando)) return setErro("A data final é antes do primeiro lançamento.");
      fim = diaIso(d);
    }
    setOcupado(true);
    const f = repeticao.frequencia;
    const { error } = await supabase()
      .from("recorrencias")
      .insert({
        account_id: conta,
        descricao: descricao.trim() || null,
        valor: v,
        sentido,
        categoria_propria_id: categoria?.categoria ?? null,
        frequencia: f,
        dias_semana: f === "dias_semana" ? repeticao.diasSemana : null,
        dia_mes: f === "mensal_dia" ? repeticao.diaMes : null,
        semana_mes: f === "mensal_semana" ? repeticao.semanaMes : null,
        dia_semana: f === "mensal_semana" ? repeticao.diaSemana : null,
        hora: `${dois(quando.getHours())}:${dois(quando.getMinutes())}`,
        inicio: diaIso(quando),
        fim,
      });
    if (error) {
      setOcupado(false);
      return setErro(error.message);
    }
    const { error: e2 } = await supabase().rpc("gerar_minhas_recorrencias");
    // Os lançamentos criados pela repetição sem categoria também passam pelas regras.
    const e3 = e2 || categoria ? null : (await supabase().rpc("aplicar_minhas_regras")).error;
    setOcupado(false);
    if (e2 || e3) return setErro((e2 ?? e3)!.message);
    await recarregar("recorrencias", "transacoes", "contas"); // a recorrência já pode ter criado lançamentos
    router.back();
  }

  return (
    <Tela bordas={[]}>
      <Stack.Screen options={{ title: id ? "Editar lançamento" : "Novo lançamento", headerShown: true }} />
      <View style={{ flexDirection: "row", gap: 8, marginBottom: 16 }}>
        <Chip rotulo="Saída" ativo={sentido === "saida"} onPress={() => setSentido("saida")} />
        <Chip rotulo="Entrada" ativo={sentido === "entrada"} onPress={() => setSentido("entrada")} />
      </View>
      <Campo rotulo="Valor (R$)" value={valor} onChangeText={setValor} mascara="dinheiro" placeholder="0,00" />
      <Campo rotulo="Descrição" value={descricao} onChangeText={setDescricao} autoCapitalize="sentences" placeholder="Ex.: Feira" />
      <View style={{ flexDirection: "row", gap: 12 }}>
        <View style={{ flex: 3 }}>
          <Campo rotulo="Data" value={data} onChangeText={setData} placeholder="dd/mm/aaaa" mascara="data" />
        </View>
        <View style={{ flex: 2 }}>
          <Campo rotulo="Hora" value={hora} onChangeText={setHora} placeholder="hh:mm" mascara="hora" />
        </View>
      </View>

      <Secao titulo="Conta" />
      {manuais.length ? (
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, marginBottom: 12 }}>
          {manuais.map((x) => (
            <Chip key={x.id} rotulo={x.nome ?? "Conta"} ativo={conta === x.id} onPress={() => setConta(x.id)} />
          ))}
        </View>
      ) : (
        <Texto sec tamanho={13} estilo={{ marginBottom: 8 }}>
          Lançamentos manuais vão para uma conta manual. Crie a primeira:
        </Texto>
      )}
      <Cartao>
        <Campo rotulo="Nova conta manual" value={novaConta} onChangeText={setNovaConta} autoCapitalize="words" placeholder="Ex.: Dinheiro" />
        <Botao titulo="Criar conta" tipo="secundario" onPress={() => void criarConta()} desativado={!novaConta.trim()} />
        <Texto sec tamanho={12} estilo={{ marginTop: 8 }}>Cartões manuais se criam em Ajustes › Contas.</Texto>
      </Cartao>

      <Secao titulo="Categoria (opcional)" />
      <Cartao>
        <Linha estilo={{ justifyContent: "space-between" }}>
          <Pressable onPress={() => setEscolhendo(true)} style={{ flex: 1 }}>
            <Texto forte={!!categoria} sec={!categoria}>
              {categoria?.nome ?? "Nenhuma"}
            </Texto>
          </Pressable>
          {categoria ? (
            <Pressable onPress={() => setCategoria(null)} hitSlop={10}>
              <Texto sec tamanho={14}>Tirar</Texto>
            </Pressable>
          ) : null}
          <Pressable onPress={() => setEscolhendo(true)} hitSlop={10}>
            <Texto cor={c.primaria}>{categoria ? "Trocar" : "Escolher"}</Texto>
          </Pressable>
        </Linha>
      </Cartao>
      <SeletorCategoria
        visivel={escolhendo}
        aoFechar={() => setEscolhendo(false)}
        aoEscolher={(d) => {
          setEscolhendo(false);
          setCategoria(d);
        }}
        selecionada={categoria ? (categoria.categoria ? `p:${categoria.categoria}` : null) : null}
        titulo="Categoria do lançamento"
      />

      {!id ? (
        <>
          <Secao titulo="Repetir" />
          <SeletorRecorrencia
            valor={repeticao}
            aoMudar={(r) => {
              // Ao escolher a repetição, os campos já vêm preenchidos com base na data digitada.
              const d = lerDataHora(data, hora);
              if (d && r.frequencia !== repeticao.frequencia) {
                const base = recorrenciaInicial(d);
                setRepeticao({ ...base, frequencia: r.frequencia, ate: r.ate });
              } else {
                setRepeticao(r);
              }
            }}
          />
        </>
      ) : null}

      {erro ? <Aviso>{erro}</Aviso> : null}
      <Botao titulo={id ? "Salvar alterações" : repeticao.frequencia !== "nenhuma" ? "Salvar lançamento recorrente" : "Salvar lançamento"} onPress={salvar} carregando={ocupado} desativado={!valor} />
    </Tela>
  );
}
