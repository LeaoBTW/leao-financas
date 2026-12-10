// Metas de economia: valor alvo, prazo opcional, progresso pelo saldo de uma conta ou por valor guardado.
import { useState } from "react";
import { Alert, Pressable, View } from "react-native";
import { Stack } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { supabase } from "@/lib/supabase";
import { usePrivacidade } from "@/contexto/Privacidade";
import { contasVisiveis, type Meta, useContas, useMetas, useRecarregar } from "@/dados/consultas";
import { lerDataHora, lerValor } from "@/lib/formatar";
import { Aviso, Barra, Botao, Campo, Cartao, Chip, Linha, Secao, Tela, Texto, Vazio } from "@/componentes/ui";
import { useCores } from "@/tema";

/** Meses até o prazo contando o atual (prazo ainda este mês = 1); 0 se o prazo já passou. */
function mesesAte(dataIso: string): number {
  const alvo = new Date(dataIso + "T23:59:59");
  const hoje = new Date();
  if (alvo.getTime() < hoje.getTime()) return 0;
  return (alvo.getFullYear() - hoje.getFullYear()) * 12 + (alvo.getMonth() - hoje.getMonth()) + 1;
}

function ItemMeta({ meta, atual, nomeConta }: { meta: Meta; atual: number; nomeConta: string | null }) {
  const c = useCores();
  const { dinheiro } = usePrivacidade();
  const recarregar = useRecarregar();
  const [valor, setValor] = useState("");
  const [erro, setErro] = useState<string | null>(null);
  const alvo = Number(meta.valor_alvo);
  const falta = Math.max(0, alvo - atual);
  const meses = meta.data_alvo ? mesesAte(meta.data_alvo) : null;

  async function ajustar(sinal: 1 | -1) {
    const v = lerValor(valor);
    if (!v) return;
    setErro(null);
    const { error } = await supabase().from("metas").update({ valor_guardado: Math.max(0, Number(meta.valor_guardado) + sinal * v) }).eq("id", meta.id);
    // Na falha, o valor digitado continua no campo para tentar de novo.
    if (error) return setErro(`Não foi possível salvar: ${error.message}`);
    setValor("");
    await recarregar("metas");
  }

  function excluir() {
    Alert.alert(`Excluir a meta "${meta.nome}"?`, undefined, [
      { text: "Cancelar", style: "cancel" },
      {
        text: "Excluir",
        style: "destructive",
        onPress: async () => {
          const { error } = await supabase().from("metas").delete().eq("id", meta.id);
          if (error) setErro(`Não foi possível excluir: ${error.message}`);
          await recarregar("metas");
        },
      },
    ]);
  }

  return (
    <Cartao>
      <Linha estilo={{ marginBottom: 8 }}>
        <Texto forte estilo={{ flex: 1 }}>{meta.nome}</Texto>
        <Pressable onPress={excluir} hitSlop={10}>
          <Ionicons name="trash-outline" size={18} color={c.erro} />
        </Pressable>
      </Linha>
      <Barra proporcao={atual / alvo} cor={c.entrada} altura={8} />
      <Texto sec tamanho={13} estilo={{ marginTop: 6 }}>
        {dinheiro(atual)} de {dinheiro(alvo)} ({Math.min(100, Math.round((atual / alvo) * 100))}%)
        {nomeConta ? ` · saldo de ${nomeConta}` : ""}
      </Texto>
      {falta > 0 && meses !== null ? (
        <Texto sec tamanho={13} estilo={{ marginTop: 2 }}>
          {meses > 1
            ? `Guardar ${dinheiro(falta / meses)} por mês para chegar no prazo.`
            : meses === 1
              ? `Guardar ${dinheiro(falta)} até o prazo, este mês.`
              : `O prazo passou; faltam ${dinheiro(falta)}.`}
        </Texto>
      ) : null}
      {falta <= 0 ? <Texto cor={c.entrada} tamanho={13} estilo={{ marginTop: 2 }}>Meta atingida!</Texto> : null}
      {!meta.account_id ? (
        <View style={{ marginTop: 10 }}>
          <Campo rotulo="Guardei / tirei (R$)" value={valor} onChangeText={setValor} mascara="dinheiro" placeholder="100,00" />
          <Linha>
            <View style={{ flex: 1 }}>
              <Botao titulo="Guardei" onPress={() => void ajustar(1)} desativado={!lerValor(valor)} />
            </View>
            <View style={{ flex: 1 }}>
              <Botao titulo="Tirei" tipo="secundario" onPress={() => void ajustar(-1)} desativado={!lerValor(valor)} />
            </View>
          </Linha>
        </View>
      ) : null}
      {erro ? <Aviso>{erro}</Aviso> : null}
    </Cartao>
  );
}

export default function Metas() {
  const metas = useMetas();
  const todasContas = useContas().data ?? [];
  // Para escolher, só as visíveis; para o progresso, todas (uma conta ocultada continua valendo para a meta).
  const contas = contasVisiveis(todasContas).filter((x) => x.tipo === "BANK");
  const recarregar = useRecarregar();
  const [nome, setNome] = useState("");
  const [alvo, setAlvo] = useState("");
  const [prazo, setPrazo] = useState("");
  const [conta, setConta] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);

  async function criar() {
    setErro(null);
    const valorAlvo = lerValor(alvo);
    if (!nome.trim() || !valorAlvo) return setErro("Informe o nome e o valor.");
    let dataAlvo: string | null = null;
    if (prazo.trim()) {
      const d = lerDataHora(prazo.includes("/") && prazo.split("/").length === 2 ? `01/${prazo}` : prazo, "12:00");
      if (!d) return setErro("Prazo inválido. Use mm/aaaa ou dd/mm/aaaa.");
      dataAlvo = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    }
    const { error } = await supabase()
      .from("metas")
      .insert({ nome: nome.trim(), valor_alvo: valorAlvo, data_alvo: dataAlvo, account_id: conta });
    if (error) return setErro(error.message);
    setNome("");
    setAlvo("");
    setPrazo("");
    setConta(null);
    await recarregar("metas");
  }

  return (
    <Tela bordas={[]}>
      <Stack.Screen options={{ title: "Metas de economia", headerShown: true }} />
      {(metas.data ?? []).map((m) => {
        const c = todasContas.find((x) => x.id === m.account_id);
        // Conta manual: banco e nome são o mesmo texto ("Dinheiro Dinheiro").
        const nomeConta = c ? (c.manual || c.banco === c.nome ? c.nome : `${c.banco ?? ""} ${c.nome ?? ""}`.trim()) : null;
        return <ItemMeta key={m.id} meta={m} atual={c ? Number(c.saldo ?? 0) : Number(m.valor_guardado)} nomeConta={nomeConta} />;
      })}
      {!metas.data?.length ? (
        <Vazio>
          {metas.isLoading ? "Carregando…" : metas.isError ? "Não foi possível carregar as metas. Confira a internet." : "Nenhuma meta ainda."}
        </Vazio>
      ) : null}

      <Secao titulo="Nova meta" />
      <Cartao>
        <Campo rotulo="Nome" value={nome} onChangeText={setNome} autoCapitalize="sentences" placeholder="Ex.: Reserva de emergência" />
        <Campo rotulo="Valor (R$)" value={alvo} onChangeText={setAlvo} mascara="dinheiro" placeholder="2.000,00" />
        <Campo rotulo="Prazo (opcional)" value={prazo} onChangeText={setPrazo} placeholder="12/2026" mascara="mesAno" />
        <Texto sec tamanho={13} estilo={{ marginBottom: 8 }}>Acompanhar pelo saldo de uma conta? (opcional)</Texto>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, marginBottom: 8 }}>
          <Chip rotulo="Não, anoto à mão" ativo={!conta} onPress={() => setConta(null)} />
          {contas.map((x) => (
            <Chip key={x.id} rotulo={`${x.banco ?? ""} ${x.subtipo === "SAVINGS_ACCOUNT" ? "poupança" : x.manual ? "" : "conta"}`.trim()} ativo={conta === x.id} onPress={() => setConta(x.id)} />
          ))}
        </View>
        {erro ? <Aviso>{erro}</Aviso> : null}
        <Botao titulo="Criar meta" onPress={criar} desativado={!nome.trim() || !alvo} />
      </Cartao>
    </Tela>
  );
}
