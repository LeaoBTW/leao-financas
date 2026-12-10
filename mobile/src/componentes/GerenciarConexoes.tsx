// Lista, adiciona, renomeia e remove conexões MeuPluggy.
import { useState } from "react";
import { Alert, Pressable, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useQueryClient } from "@tanstack/react-query";
import { type ResultadoValidacao, validarConexao } from "@/lib/api";
import { haQuantoTempo } from "@/lib/formatar";
import { usePrivacidade } from "@/contexto/Privacidade";
import { supabase } from "@/lib/supabase";
import { type Conexao, useConexoes } from "@/dados/consultas";
import { useCores } from "@/tema";
import { Aviso, Botao, Campo, Cartao, Linha, Texto } from "./ui";

const NOMES_SUBTIPO: Record<string, string> = {
  CHECKING_ACCOUNT: "Conta corrente",
  SAVINGS_ACCOUNT: "Poupança",
  CREDIT_CARD: "Cartão de crédito",
};

export function GerenciarConexoes() {
  const conexoes = useConexoes();
  const [adicionando, setAdicionando] = useState(false);

  return (
    <>
      {(conexoes.data ?? []).map((c) => (
        <ItemConexao key={c.id} conexao={c} />
      ))}
      {conexoes.data?.length === 0 && !adicionando ? (
        <Texto sec estilo={{ marginBottom: 12 }}>Nenhuma conexão ainda.</Texto>
      ) : null}
      {adicionando ? (
        <NovaConexao aoTerminar={() => setAdicionando(false)} />
      ) : (
        <Botao titulo="Adicionar conexão" tipo="secundario" onPress={() => setAdicionando(true)} />
      )}
    </>
  );
}

function ItemConexao({ conexao }: { conexao: Conexao }) {
  const c = useCores();
  const qc = useQueryClient();
  const [editando, setEditando] = useState(false);
  const [apelido, setApelido] = useState(conexao.apelido ?? conexao.banco ?? "");
  const [ocupado, setOcupado] = useState(false);

  async function salvarApelido() {
    setOcupado(true);
    const { error } = await supabase()
      .from("connections")
      .update({ apelido: apelido.trim() || null })
      .eq("id", conexao.id);
    setOcupado(false);
    if (error) return Alert.alert("Erro", error.message);
    setEditando(false);
    await qc.invalidateQueries();
  }

  function remover() {
    Alert.alert(
      "Remover conexão?",
      "As contas e transações dela saem do app. Dá para adicionar de novo depois com o mesmo id.",
      [
        { text: "Cancelar", style: "cancel" },
        {
          text: "Remover",
          style: "destructive",
          onPress: async () => {
            const { error } = await supabase().from("connections").delete().eq("id", conexao.id);
            if (error) Alert.alert("Erro", error.message);
            await qc.invalidateQueries();
          },
        },
      ],
    );
  }

  const nome = conexao.apelido ?? conexao.banco ?? "Banco não identificado";
  return (
    <Cartao>
      <Linha>
        <View style={{ flex: 1 }}>
          <Texto forte>{nome}</Texto>
          <Texto sec tamanho={13} estilo={{ marginTop: 2 }}>
            {conexao.item_id.slice(0, 8)}… · sincronizada {haQuantoTempo(conexao.ultima_sincronizacao)}
          </Texto>
        </View>
        <Pressable onPress={() => setEditando((v) => !v)} hitSlop={10}>
          <Ionicons name="pencil" size={18} color={c.textoSec} />
        </Pressable>
        <Pressable onPress={remover} hitSlop={10}>
          <Ionicons name="trash-outline" size={18} color={c.erro} />
        </Pressable>
      </Linha>
      {conexao.erro ? (
        <Texto cor={c.erro} tamanho={13} estilo={{ marginTop: 8 }}>
          {conexao.erro}
        </Texto>
      ) : null}
      {editando ? (
        <View style={{ marginTop: 12 }}>
          <Campo rotulo="Apelido" value={apelido} onChangeText={setApelido} autoCapitalize="words" />
          <Botao titulo="Salvar apelido" onPress={salvarApelido} carregando={ocupado} />
        </View>
      ) : null}
    </Cartao>
  );
}

function NovaConexao({ aoTerminar }: { aoTerminar: () => void }) {
  const { dinheiro } = usePrivacidade();
  const qc = useQueryClient();
  const [itemId, setItemId] = useState("");
  const [apelido, setApelido] = useState("");
  const [resultado, setResultado] = useState<ResultadoValidacao | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  async function verificar() {
    setErro(null);
    setOcupado(true);
    try {
      const r = await validarConexao(itemId.trim());
      setResultado(r);
      setApelido(r.conexao.banco ?? "");
    } catch (e) {
      setErro(e instanceof Error ? e.message : String(e));
    } finally {
      setOcupado(false);
    }
  }

  async function adicionar() {
    setErro(null);
    setOcupado(true);
    try {
      await validarConexao(itemId.trim(), true, apelido.trim() || undefined);
      await qc.invalidateQueries({ queryKey: ["conexoes"] });
      aoTerminar();
    } catch (e) {
      setErro(e instanceof Error ? e.message : String(e));
    } finally {
      setOcupado(false);
    }
  }

  return (
    <Cartao>
      <Texto forte estilo={{ marginBottom: 12 }}>Nova conexão</Texto>
      <Campo
        rotulo="Id da conexão MeuPluggy"
        value={itemId}
        onChangeText={(t) => {
          setItemId(t);
          setResultado(null);
        }}
        placeholder="xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx"
        ajuda="Aparece no topo da conexão no Dashboard da Pluggy, com botão de copiar."
      />
      {resultado ? (
        <View style={{ marginBottom: 12 }}>
          <Texto sec tamanho={13} estilo={{ marginBottom: 6 }}>
            Contas encontradas:
          </Texto>
          {resultado.contas.map((conta, i) => (
            <Texto key={i} tamanho={14} estilo={{ marginBottom: 4 }}>
              • {conta.nome ?? "Conta"} ({NOMES_SUBTIPO[conta.subtipo ?? ""] ?? conta.tipo}) · {dinheiro(conta.saldo)}
            </Texto>
          ))}
          <View style={{ height: 12 }} />
          <Campo
            rotulo="Apelido (opcional)"
            value={apelido}
            onChangeText={setApelido}
            autoCapitalize="words"
            placeholder="Ex.: Inter"
          />
        </View>
      ) : null}
      {erro ? <Aviso>{erro}</Aviso> : null}
      {resultado ? (
        <Botao titulo="Adicionar" onPress={adicionar} carregando={ocupado} />
      ) : (
        <Botao titulo="Verificar" onPress={verificar} carregando={ocupado} desativado={itemId.trim().length < 36} />
      )}
      <Botao titulo="Cancelar" tipo="secundario" onPress={aoTerminar} />
    </Cartao>
  );
}
