// Contas: apelido, ocultar e contas manuais (dinheiro, cartão adicional etc.).
import { useState } from "react";
import { Alert, Pressable, Switch, View } from "react-native";
import { Stack } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { supabase } from "@/lib/supabase";
import { usePrivacidade } from "@/contexto/Privacidade";
import { type Conta, faltaNoServidor, useContas, useRecarregar } from "@/dados/consultas";
import { lerValor } from "@/lib/formatar";
import { temFaturaManual } from "@/dados/analises";
import { type ParMesmoCartao, desfazerMesmoCartao, useParesMesmoCartao } from "@/dados/mesmoCartao";
import { Aviso, Botao, Campo, Cartao, Chip, Linha, Secao, Tela, Texto } from "@/componentes/ui";
import { useCores } from "@/tema";

const SUBTIPO: Record<string, string> = {
  CHECKING_ACCOUNT: "Conta corrente",
  SAVINGS_ACCOUNT: "Poupança",
  CREDIT_CARD: "Cartão de crédito",
};

/** Dias e limite do cartão manual (M7). Vazios = cartão sem fatura (só o gasto do mês). */
function CamposFatura(p: {
  diaF: string;
  setDiaF: (v: string) => void;
  diaV: string;
  setDiaV: (v: string) => void;
  limite: string;
  setLimite: (v: string) => void;
}) {
  const soDia = (v: string) => v.replace(/\D/g, "").slice(0, 2);
  return (
    <>
      <Linha estilo={{ gap: 8 }}>
        <View style={{ flex: 1 }}>
          <Campo rotulo="Dia do fechamento" value={p.diaF} onChangeText={(v) => p.setDiaF(soDia(v))} keyboardType="number-pad" placeholder="Ex.: 3" />
        </View>
        <View style={{ flex: 1 }}>
          <Campo rotulo="Dia do vencimento" value={p.diaV} onChangeText={(v) => p.setDiaV(soDia(v))} keyboardType="number-pad" placeholder="Ex.: 10" />
        </View>
      </Linha>
      <Campo rotulo="Limite (opcional)" value={p.limite} onChangeText={p.setLimite} mascara="dinheiro" placeholder="Ex.: 500,00" ajuda="Com os dias, o cartão ganha faturas (aberta, fechada, paga) e o limite livre, como os cartões do banco." />
    </>
  );
}

/** Valida e grava os dias e o limite do cartão manual. */
async function salvarFatura(contaId: string, diaF: string, diaV: string, limite: string): Promise<void> {
  const f = diaF ? Number(diaF) : null;
  const v = diaV ? Number(diaV) : null;
  if ((f === null) !== (v === null)) throw new Error("Preencha o dia do fechamento e o do vencimento (ou deixe os dois vazios).");
  if ((f !== null && (f < 1 || f > 31)) || (v !== null && (v < 1 || v > 31))) throw new Error("Os dias vão de 1 a 31.");
  const { error } = await supabase().rpc("configurar_cartao_manual", {
    p_conta: contaId,
    p_dia_fechamento: f,
    p_dia_vencimento: v,
    p_limite: limite.trim() ? lerValor(limite) : null,
  });
  if (error) throw new Error(faltaNoServidor(error) ? "Atualize o servidor (ATUALIZAR-BACKEND-TODOS) para usar a fatura do cartão manual." : error.message);
}

function ItemConta({ conta }: { conta: Conta }) {
  const c = useCores();
  const { dinheiro } = usePrivacidade();
  const recarregar = useRecarregar();
  const [editando, setEditando] = useState(false);
  const [apelido, setApelido] = useState(conta.apelido ?? "");
  const [erro, setErro] = useState<string | null>(null);
  const cartaoManual = conta.manual && conta.tipo === "CREDIT";
  const [diaF, setDiaF] = useState(conta.dia_fechamento ? String(conta.dia_fechamento) : "");
  const [diaV, setDiaV] = useState(conta.dia_vencimento ? String(conta.dia_vencimento) : "");
  const [limite, setLimite] = useState(conta.limite_credito != null ? String(conta.limite_credito) : "");

  async function salvar(campos: Record<string, unknown>) {
    setErro(null);
    const { error } = await supabase().from("accounts").update(campos).eq("id", conta.id);
    if (error) setErro(error.message);
    await recarregar("contas", "transacoes"); // apelido e "ocultar" mudam as listas de transações
  }

  function excluir() {
    Alert.alert("Excluir conta manual?", "Os lançamentos dela também serão apagados.", [
      { text: "Cancelar", style: "cancel" },
      {
        text: "Excluir",
        style: "destructive",
        onPress: async () => {
          const { error } = await supabase().from("accounts").delete().eq("id", conta.id);
          if (error) setErro(error.message);
          // A conta leva junto as recorrências dela e solta as metas ligadas a ela.
          await recarregar("contas", "transacoes", "recorrencias", "metas");
        },
      },
    ]);
  }

  return (
    <Cartao>
      <Linha>
        <View style={{ flex: 1 }}>
          <Texto forte>{conta.apelido ?? conta.nome_original ?? "Conta"}</Texto>
          <Texto sec tamanho={12}>
            {conta.manual
              ? `Manual · ${conta.tipo === "CREDIT" ? (conta.dia_fechamento ? `cartão · fecha dia ${conta.dia_fechamento}, vence dia ${conta.dia_vencimento}` : "cartão") : "conta"}`
              : `${conta.banco ?? ""} · ${SUBTIPO[conta.subtipo ?? ""] ?? conta.nome_original}`}
            {" · "}
            {dinheiro(conta.saldo)}
          </Texto>
        </View>
        <Pressable onPress={() => setEditando((v) => !v)} hitSlop={10}>
          <Ionicons name="pencil" size={18} color={c.textoSec} />
        </Pressable>
        {conta.manual ? (
          <Pressable onPress={excluir} hitSlop={10}>
            <Ionicons name="trash-outline" size={18} color={c.erro} />
          </Pressable>
        ) : null}
      </Linha>
      <Linha estilo={{ justifyContent: "space-between", marginTop: 10 }}>
        <Texto sec tamanho={13}>Mostrar no app</Texto>
        <Switch
          value={!conta.oculta}
          onValueChange={(v) => void salvar({ oculta: !v })}
          trackColor={{ true: c.primaria, false: c.trilho }}
          thumbColor={c.superficie}
        />
      </Linha>
      {temFaturaManual(conta) && conta.limite_credito != null ? (
        <View style={{ marginTop: 10 }}>
          <Linha estilo={{ justifyContent: "space-between" }}>
            <Texto sec tamanho={13} estilo={{ flex: 1 }}>
              Data do vencimento limpa o limite
            </Texto>
            <Switch
              value={!!conta.limite_volta_no_vencimento}
              onValueChange={(v) => void salvar({ limite_volta_no_vencimento: v })}
              trackColor={{ true: c.primaria, false: c.trilho }}
              thumbColor={c.superficie}
            />
          </Linha>
          <Texto sec tamanho={12} estilo={{ marginTop: 2 }}>
            {conta.limite_volta_no_vencimento
              ? `No dia ${conta.dia_vencimento}, o limite volta sozinho, sem precisar marcar a fatura como paga.`
              : "Desligado: o limite só volta quando você marca a fatura como paga."}
          </Texto>
        </View>
      ) : null}
      {editando ? (
        <View style={{ marginTop: 10 }}>
          <Campo rotulo="Apelido" value={apelido} onChangeText={setApelido} autoCapitalize="words" placeholder={conta.nome_original ?? ""} />
          <Botao
            titulo="Salvar apelido"
            onPress={() => {
              void salvar({ apelido: apelido.trim() || null });
              setEditando(false);
            }}
          />
          {cartaoManual ? (
            <View style={{ marginTop: 14 }}>
              <Texto forte estilo={{ marginBottom: 8 }}>Fatura do cartão</Texto>
              <CamposFatura diaF={diaF} setDiaF={setDiaF} diaV={diaV} setDiaV={setDiaV} limite={limite} setLimite={setLimite} />
              <Botao
                titulo="Salvar fatura"
                tipo="secundario"
                onPress={() =>
                  void salvarFatura(conta.id, diaF, diaV, limite)
                    .then(() => {
                      setEditando(false);
                      return recarregar("contas", "transacoes");
                    })
                    .catch((e) => setErro(e instanceof Error ? e.message : String(e)))
                }
              />
            </View>
          ) : null}
        </View>
      ) : null}
      {erro ? <Aviso>{erro}</Aviso> : null}
    </Cartao>
  );
}

// Cartões que você já disse se são o mesmo (pergunta do Início, N03). "Desfazer" faz a pergunta voltar.
function ParCartao({ par }: { par: ParMesmoCartao }) {
  const recarregar = useRecarregar();
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  async function desfazer() {
    setOcupado(true);
    setErro(null);
    try {
      await desfazerMesmoCartao(par);
      await recarregar().catch(() => undefined); // separar move transações entre as contas
    } catch (e) {
      setErro(e instanceof Error ? e.message : String(e));
    } finally {
      setOcupado(false);
    }
  }

  return (
    <Cartao>
      <Texto forte>{par.situacao === "mesma" ? "O mesmo cartão" : "Cartões diferentes"}{par.final ? ` · final ${par.final}` : ""}</Texto>
      <Texto sec tamanho={12} estilo={{ marginBottom: 8 }}>
        {par.nome_a} (conexão {par.conexao_a}) e {par.nome_b} (conexão {par.conexao_b})
      </Texto>
      <Botao titulo="Desfazer resposta" tipo="secundario" onPress={() => void desfazer()} carregando={ocupado} />
      {erro ? <Aviso>{erro}</Aviso> : null}
    </Cartao>
  );
}

export default function Contas() {
  const contas = useContas();
  const recarregar = useRecarregar();
  const [nome, setNome] = useState("");
  const [tipo, setTipo] = useState<"BANK" | "CREDIT">("BANK");
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [diaF, setDiaF] = useState("");
  const [diaV, setDiaV] = useState("");
  const [limite, setLimite] = useState("");

  async function criar() {
    setErro(null);
    if (tipo === "CREDIT" && !!diaF !== !!diaV) return setErro("Preencha o dia do fechamento e o do vencimento (ou deixe os dois vazios).");
    setOcupado(true);
    try {
      const { data, error } = await supabase().from("accounts").insert({ nome: nome.trim(), tipo, manual: true }).select("id").single();
      if (error) throw new Error(error.message);
      // Cartão com dias ou limite: grava a fatura (se falhar, o cartão já existe; dá para completar editando).
      if (tipo === "CREDIT" && (diaF || limite.trim())) await salvarFatura(String(data.id), diaF, diaV, limite);
      setNome("");
      setDiaF("");
      setDiaV("");
      setLimite("");
    } catch (e) {
      setErro(e instanceof Error ? e.message : String(e));
    } finally {
      setOcupado(false);
      await recarregar("contas").catch(() => undefined);
    }
  }

  const doBanco = (contas.data ?? []).filter((x) => !x.manual);
  const manuais = (contas.data ?? []).filter((x) => x.manual);
  const respondidos = (useParesMesmoCartao().data ?? []).filter((p) => p.situacao !== "pendente");

  return (
    <Tela bordas={[]}>
      <Stack.Screen options={{ title: "Contas", headerShown: true }} />
      <Secao titulo="Do banco" />
      {doBanco.map((x) => (
        <ItemConta key={x.id} conta={x} />
      ))}

      {respondidos.length ? (
        <>
          <Secao titulo="Cartões com o mesmo final" />
          <Texto sec tamanho={13} estilo={{ marginBottom: 10 }}>
            Sua resposta à pergunta do Início. Se tocou errado, desfaça: a pergunta volta e, até responder de novo, os dois ficam separados.
          </Texto>
          {respondidos.map((p) => (
            <ParCartao key={`${p.conta_a}|${p.conta_b}`} par={p} />
          ))}
        </>
      ) : null}

      <Secao titulo="Manuais" />
      <Texto sec tamanho={13} estilo={{ marginBottom: 10 }}>
        Para o que o Open Finance não traz: dinheiro vivo, cartão adicional, vale-refeição. O saldo de uma conta manual é a soma dos lançamentos; num cartão manual, o gasto do mês.
      </Texto>
      {manuais.map((x) => (
        <ItemConta key={x.id} conta={x} />
      ))}
      <Cartao>
        <Texto forte estilo={{ marginBottom: 10 }}>Nova conta manual</Texto>
        <Campo rotulo="Nome" value={nome} onChangeText={setNome} autoCapitalize="words" placeholder="Ex.: Dinheiro, Adicional Caixa" />
        <View style={{ flexDirection: "row", gap: 8, marginBottom: 8 }}>
          <Chip rotulo="Conta / carteira" ativo={tipo === "BANK"} onPress={() => setTipo("BANK")} />
          <Chip rotulo="Cartão" ativo={tipo === "CREDIT"} onPress={() => setTipo("CREDIT")} />
        </View>
        {tipo === "CREDIT" ? <CamposFatura diaF={diaF} setDiaF={setDiaF} diaV={diaV} setDiaV={setDiaV} limite={limite} setLimite={setLimite} /> : null}
        {erro ? <Aviso>{erro}</Aviso> : null}
        <Botao titulo="Criar" onPress={criar} carregando={ocupado} desativado={!nome.trim()} />
      </Cartao>
    </Tela>
  );
}
