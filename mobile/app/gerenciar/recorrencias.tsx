// Lançamentos recorrentes: ver regra, próximas datas, pausar, retomar ou excluir.
import { Alert, Pressable, Switch, View } from "react-native";
import { router, Stack } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { supabase } from "@/lib/supabase";
import { usePrivacidade } from "@/contexto/Privacidade";
import {
  type RecorrenciaLinha,
  useContas,
  useProximasRecorrencias,
  useRecarregar,
  useRecorrencias,
} from "@/dados/consultas";
import { diaMes } from "@/lib/formatar";
import { descreverRegra } from "@/componentes/SeletorRecorrencia";
import { Botao, Cartao, Linha, Secao, Tela, Texto, Vazio } from "@/componentes/ui";
import { useCores } from "@/tema";

function ItemRecorrencia({ r, conta, proxima }: { r: RecorrenciaLinha; conta: string; proxima: string | null }) {
  const c = useCores();
  const { dinheiro } = usePrivacidade();
  const recarregar = useRecarregar();

  async function alternar(ativo: boolean) {
    try {
      const campos: Record<string, unknown> = { ativo };
      if (ativo) {
        // Ao retomar, não cria de uma vez tudo o que ficou para trás durante a pausa: marca "até ontem".
        // Mas nunca volta a data: se o lançamento de hoje já foi criado, voltar para ontem o criaria de novo.
        const hoje = new Date();
        const ontem = new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate() - 1);
        const ontemIso = `${ontem.getFullYear()}-${String(ontem.getMonth() + 1).padStart(2, "0")}-${String(ontem.getDate()).padStart(2, "0")}`;
        const { data: atual, error: e0 } = await supabase().from("recorrencias").select("ultima_gerada").eq("id", r.id).maybeSingle();
        if (e0) throw new Error(e0.message);
        const ultima = (atual as { ultima_gerada: string | null } | null)?.ultima_gerada ?? null;
        campos.ultima_gerada = ultima && ultima > ontemIso ? ultima : ontemIso;
      }
      const { error } = await supabase().from("recorrencias").update(campos).eq("id", r.id);
      if (error) throw new Error(error.message);
      if (ativo) {
        const { error: e2 } = await supabase().rpc("gerar_minhas_recorrencias");
        if (e2) throw new Error(e2.message);
      }
    } catch (e) {
      Alert.alert(ativo ? "Não foi possível retomar" : "Não foi possível pausar", e instanceof Error ? e.message : String(e));
    } finally {
      await (ativo ? recarregar("recorrencias", "transacoes", "contas") : recarregar("recorrencias"));
    }
  }

  function excluir() {
    Alert.alert(
      "Excluir recorrência?",
      "Os próximos lançamentos deixam de ser criados. Os que já foram criados continuam no app.",
      [
        { text: "Cancelar", style: "cancel" },
        {
          text: "Excluir",
          style: "destructive",
          onPress: async () => {
            const { error } = await supabase().from("recorrencias").delete().eq("id", r.id);
            if (error) Alert.alert("Não foi possível excluir", error.message);
            await recarregar("recorrencias");
          },
        },
      ],
    );
  }

  return (
    <Cartao>
      <Linha>
        <View style={{ flex: 1 }}>
          <Texto forte>{r.descricao || "Sem descrição"}</Texto>
          <Texto sec tamanho={13}>
            {descreverRegra(r)} · {r.hora.slice(0, 5)}
          </Texto>
          <Texto sec tamanho={12}>
            {conta}
            {r.fim ? ` · até ${diaMes(r.fim + "T12:00:00")}` : ""}
            {r.ativo && proxima ? ` · próxima ${diaMes(proxima + "T12:00:00")}` : ""}
            {!r.ativo ? " · pausada" : ""}
          </Texto>
        </View>
        <Texto forte cor={r.sentido === "entrada" ? c.entrada : undefined}>
          {r.sentido === "entrada" ? "+" : "−"}
          {dinheiro(r.valor)}
        </Texto>
      </Linha>
      <Linha estilo={{ justifyContent: "space-between", marginTop: 10 }}>
        <Linha estilo={{ gap: 8 }}>
          <Switch
            value={r.ativo}
            onValueChange={(v) => void alternar(v)}
            trackColor={{ true: c.primaria, false: c.trilho }}
            thumbColor={c.superficie}
          />
          <Texto sec tamanho={13}>{r.ativo ? "Ativa" : "Pausada"}</Texto>
        </Linha>
        <Pressable onPress={excluir} hitSlop={10}>
          <Ionicons name="trash-outline" size={18} color={c.erro} />
        </Pressable>
      </Linha>
    </Cartao>
  );
}

export default function Recorrencias() {
  const recorrencias = useRecorrencias();
  const contas = useContas();
  const proximas = useProximasRecorrencias(60);
  const nomeConta = new Map((contas.data ?? []).map((x) => [x.id, x.nome ?? "Conta"]));
  const proximaDe = new Map<string, string>();
  for (const o of proximas.data ?? []) if (!proximaDe.has(o.recorrencia_id)) proximaDe.set(o.recorrencia_id, o.dia);

  return (
    <Tela bordas={[]}>
      <Stack.Screen options={{ title: "Recorrentes", headerShown: true }} />
      <Texto sec tamanho={13} estilo={{ marginBottom: 12 }}>
        Os lançamentos são criados sozinhos em cada data (à meia-noite e quando você abre o app). Para mudar uma regra, exclua e crie de novo.
      </Texto>
      <Botao titulo="Novo lançamento recorrente" onPress={() => router.push("/gerenciar/lancamento")} />
      <Secao titulo="Suas recorrências" />
      {(recorrencias.data ?? []).map((r) => (
        <ItemRecorrencia key={r.id} r={r} conta={nomeConta.get(r.account_id) ?? "Conta"} proxima={proximaDe.get(r.id) ?? null} />
      ))}
      {!recorrencias.isLoading && !recorrencias.data?.length ? <Vazio>Nenhuma recorrência ainda.</Vazio> : null}
    </Tela>
  );
}
