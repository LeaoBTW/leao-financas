// Orçamentos mensais por categoria (sua ou da Pluggy, grupo ou subcategoria), com aviso a partir de 80%.
import { useMemo, useState } from "react";
import { Alert, Pressable, View } from "react-native";
import { Stack } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { supabase } from "@/lib/supabase";
import { usePrivacidade } from "@/contexto/Privacidade";
import { useCategorias, useNomeOrcamento, useOrcamentos, useRecarregar, useTransacoesMes } from "@/dados/consultas";
import { CategoriasPluggy } from "@/componentes/CategoriasPluggy";
import { progressoOrcamentos, resumoDoMes } from "@/dados/analises";
import { inicioDoMes, lerValor } from "@/lib/formatar";
import { Aviso, Barra, Botao, Campo, Cartao, Chip, Linha, Secao, Tela, Texto, Vazio } from "@/componentes/ui";
import { useCores } from "@/tema";

export default function Orcamentos() {
  const c = useCores();
  const { dinheiro } = usePrivacidade();
  const recarregar = useRecarregar();
  const orcamentos = useOrcamentos();
  const categorias = useCategorias();
  const nomeOrcamento = useNomeOrcamento();
  const [verPluggy, setVerPluggy] = useState(false);
  const [nomePluggy, setNomePluggy] = useState<string | null>(null);
  const mes = inicioDoMes(new Date());
  const transacoes = useTransacoesMes(mes);
  const [escolha, setEscolha] = useState<string | null>(null);
  const [valor, setValor] = useState("");
  const [erro, setErro] = useState<string | null>(null);

  const resumo = useMemo(() => resumoDoMes(transacoes.data ?? [], inicioDoMes(new Date())), [transacoes.data]);
  const progresso = progressoOrcamentos(orcamentos.data ?? [], resumo, nomeOrcamento);
  const usadas = new Set(
    (orcamentos.data ?? []).map((o) => (o.categoria_propria_id ? `p:${o.categoria_propria_id}` : `g:${o.pluggy_categoria_id}`)),
  );
  const proprias = (categorias.data ?? []).filter((x) => !usadas.has(`p:${x.id}`));

  async function criar() {
    const limite = lerValor(valor);
    if (!escolha || !limite) return setErro("Escolha a categoria e informe o valor.");
    setErro(null);
    const campos = escolha.startsWith("p:") ? { categoria_propria_id: escolha.slice(2) } : { pluggy_categoria_id: escolha.slice(2) };
    const { error } = await supabase().from("budgets").insert({ ...campos, valor_limite: limite });
    if (error) return setErro(error.message);
    setEscolha(null);
    setNomePluggy(null);
    setValor("");
    await recarregar("orcamentos");
  }

  function excluir(id: string, nome: string) {
    Alert.alert(`Excluir orçamento de ${nome}?`, undefined, [
      { text: "Cancelar", style: "cancel" },
      {
        text: "Excluir",
        style: "destructive",
        onPress: async () => {
          const { error } = await supabase().from("budgets").delete().eq("id", id);
          if (error) Alert.alert("Não foi possível excluir", error.message);
          await recarregar("orcamentos");
        },
      },
    ]);
  }

  return (
    <Tela bordas={[]}>
      <Stack.Screen options={{ title: "Orçamentos", headerShown: true }} />
      <Texto sec tamanho={13} estilo={{ marginBottom: 12 }}>
        Limite de gasto por mês. O Início avisa a partir de 80% e quando passar de 100%. Transferências entre suas contas não contam.
      </Texto>

      <Secao titulo="Este mês" />
      {progresso.length ? (
        progresso.map((p) => (
          <Cartao key={p.id}>
            <Linha estilo={{ marginBottom: 8 }}>
              <Texto forte estilo={{ flex: 1 }}>{p.nome}</Texto>
              <Pressable onPress={() => excluir(p.id, p.nome)} hitSlop={10}>
                <Ionicons name="trash-outline" size={18} color={c.erro} />
              </Pressable>
            </Linha>
            <Barra proporcao={p.proporcao} cor={p.proporcao >= 1 ? c.erro : p.proporcao >= 0.8 ? c.alerta : c.entrada} altura={8} />
            <Texto sec tamanho={13} estilo={{ marginTop: 6 }}>
              {dinheiro(p.gasto)} de {dinheiro(p.limite)} · {p.proporcao >= 1 ? `passou ${dinheiro(p.gasto - p.limite)}` : `restam ${dinheiro(p.limite - p.gasto)}`}
            </Texto>
          </Cartao>
        ))
      ) : (
        <Vazio>
          {orcamentos.isLoading
            ? "Carregando…"
            : orcamentos.isError
              ? "Não foi possível carregar os orçamentos. Confira a internet."
              : "Nenhum orçamento ainda."}
        </Vazio>
      )}

      <Secao titulo="Novo orçamento" />
      <Cartao>
        <Texto sec tamanho={13} estilo={{ marginBottom: 8 }}>Categoria</Texto>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, marginBottom: 14 }}>
          {proprias.map((x) => (
            <Chip
              key={x.id}
              rotulo={x.nome}
              cor={x.cor ?? undefined}
              ativo={escolha === `p:${x.id}`}
              onPress={() => {
                setEscolha(`p:${x.id}`);
                setNomePluggy(null);
              }}
            />
          ))}
          <Chip
            rotulo={escolha?.startsWith("g:") && nomePluggy ? `Pluggy: ${nomePluggy}` : "Categoria da Pluggy…"}
            ativo={!!escolha?.startsWith("g:")}
            onPress={() => setVerPluggy(true)}
          />
        </View>
        <Texto sec tamanho={12} estilo={{ marginTop: -6, marginBottom: 12 }}>
          Da Pluggy dá para escolher um grupo inteiro (ex.: Compras, geral) ou só uma parte (ex.: Compras online).
        </Texto>
        <CategoriasPluggy
          visivel={verPluggy}
          aoFechar={() => setVerPluggy(false)}
          titulo="Orçamento para categoria da Pluggy"
          selecionada={escolha?.startsWith("g:") ? escolha.slice(2) : null}
          aoEscolher={(x) => {
            if (usadas.has(`g:${x.id}`)) {
              setErro(`Já existe um orçamento para ${x.nome}.`);
            } else {
              setEscolha(`g:${x.id}`);
              setNomePluggy(x.ehGrupo ? `${x.nome} (geral)` : x.nome);
              setErro(null);
            }
            setVerPluggy(false);
          }}
        />
        <Campo rotulo="Limite por mês (R$)" value={valor} onChangeText={setValor} mascara="dinheiro" placeholder="Ex.: 600,00" />
        {erro ? <Aviso>{erro}</Aviso> : null}
        <Botao titulo="Criar orçamento" onPress={criar} desativado={!escolha || !valor} />
      </Cartao>
    </Tela>
  );
}
