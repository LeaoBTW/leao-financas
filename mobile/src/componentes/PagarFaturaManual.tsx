// Cartão manual (M7): "Marcar fatura como paga". Lança o pagamento no cartão (transferência entre
// suas contas, não é renda) e devolve o limite. Opcional: escolher a saída do banco que pagou
// (ex.: o Pix), que vira transferência também, para não contar o dinheiro duas vezes.
import { useMemo, useState } from "react";
import { Modal, Pressable, ScrollView, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { supabase } from "@/lib/supabase";
import { usePrivacidade } from "@/contexto/Privacidade";
import { type Conta, useRecarregar, useTransacoesRecentes } from "@/dados/consultas";
import { diaLocal } from "@/dados/acertos";
import { dataHora, lerDataHora, lerValor } from "@/lib/formatar";
import { vibrar } from "@/lib/vibrar";
import { useCores } from "@/tema";
import { Aviso, Botao, Campo, Linha, Texto } from "./ui";

const DIA = 86_400_000;

export function PagarFaturaManual({ conta, falta, aoFechar }: { conta: Conta; falta: number; aoFechar: () => void }) {
  const c = useCores();
  const { dinheiro } = usePrivacidade();
  const recarregar = useRecarregar();
  const recentes = useTransacoesRecentes();
  const [valor, setValor] = useState(falta > 0 ? falta.toFixed(2) : "");
  const [data, setData] = useState(() => diaLocal().split("-").reverse().join("/"));
  const [vinculo, setVinculo] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  // Saídas das contas do banco nos últimos 20 dias, as de valor mais parecido primeiro.
  const alvo = lerValor(valor) ?? falta;
  const candidatas = useMemo(() => {
    const desde = Date.now() - 20 * DIA;
    return (recentes.data ?? [])
      .filter((t) => t.conta_tipo === "BANK" && t.sentido === "saida" && !t.interno && Date.parse(t.data) >= desde)
      .sort((a, b) => Math.abs(Number(a.valor) - alvo) - Math.abs(Number(b.valor) - alvo))
      .slice(0, 6);
  }, [recentes.data, alvo]);

  async function confirmar() {
    const v = lerValor(valor);
    const quando = lerDataHora(data, "12:00");
    if (!v) return setErro("Informe o valor pago.");
    if (!quando) return setErro("Data inválida. Use dd/mm/aaaa.");
    setOcupado(true);
    setErro(null);
    try {
      const { error } = await supabase().rpc("pagar_fatura_manual", {
        p_conta: conta.id,
        p_valor: v,
        p_data: quando.toISOString(),
        p_transacao_banco: vinculo,
      });
      if (error) throw new Error(error.message);
      vibrar.sucesso();
      await recarregar("contas", "transacoes").catch(() => undefined);
      aoFechar();
    } catch (e) {
      setErro(e instanceof Error ? e.message : String(e));
    } finally {
      setOcupado(false);
    }
  }

  return (
    <Modal visible animationType="slide" onRequestClose={aoFechar}>
      <SafeAreaView style={{ flex: 1, backgroundColor: c.fundo }}>
        <Linha estilo={{ justifyContent: "space-between", paddingHorizontal: 16, paddingTop: 12, paddingBottom: 8 }}>
          <Texto forte tamanho={18}>Pagar fatura · {conta.nome}</Texto>
          <Pressable onPress={aoFechar} hitSlop={10}>
            <Ionicons name="close" size={24} color={c.textoSec} />
          </Pressable>
        </Linha>
        <ScrollView contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 40 }} keyboardShouldPersistTaps="handled">
          <Campo rotulo="Valor pago" value={valor} onChangeText={setValor} mascara="dinheiro" ajuda={`Falta pagar ${dinheiro(falta)}. Diminua se foi só uma parte.`} />
          <Campo rotulo="Data do pagamento" value={data} onChangeText={setData} mascara="data" />

          <Texto forte tamanho={14} estilo={{ marginBottom: 4 }}>Saiu de qual conta? (opcional)</Texto>
          <Texto sec tamanho={12} estilo={{ marginBottom: 8 }}>
            Escolha a saída do banco que pagou (ex.: o Pix). Ela passa a contar como transferência entre suas contas, para o gasto não aparecer duas vezes.
          </Texto>
          {[{ id: null as string | null, texto: "Nenhuma (paguei de outro jeito)", sub: "" }, ...candidatas.map((t) => ({ id: t.id as string | null, texto: `${dinheiro(t.valor)} · ${t.descricao ?? "Saída"}`, sub: `${t.banco ?? ""} · ${dataHora(t.data)}` }))].map((o) => {
            const ativo = vinculo === o.id;
            return (
              <Pressable key={o.id ?? "nenhuma"} onPress={() => setVinculo(o.id)}>
                <Linha estilo={{ paddingVertical: 9, gap: 10 }}>
                  <Ionicons name={ativo ? "radio-button-on" : "radio-button-off"} size={20} color={ativo ? c.primaria : c.textoSec} />
                  <View style={{ flex: 1 }}>
                    <Texto tamanho={14} linhas={1}>{o.texto}</Texto>
                    {o.sub ? <Texto sec tamanho={12}>{o.sub}</Texto> : null}
                  </View>
                </Linha>
              </Pressable>
            );
          })}

          {erro ? <Aviso>{erro}</Aviso> : null}
          <View style={{ height: 12 }} />
          <Botao titulo="Marcar como paga" onPress={() => void confirmar()} carregando={ocupado} />
        </ScrollView>
      </SafeAreaView>
    </Modal>
  );
}
