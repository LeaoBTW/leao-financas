// Configuração inicial: credenciais da Pluggy -> conexões -> primeira sincronização.
import { useState } from "react";
import { View } from "react-native";
import { router } from "expo-router";
import { sincronizar } from "@/lib/api";
import { useSessao } from "@/contexto/Sessao";
import { useConexoes, useCredenciais } from "@/dados/consultas";
import { FormCredenciais } from "@/componentes/FormCredenciais";
import { GerenciarConexoes } from "@/componentes/GerenciarConexoes";
import { Aviso, Botao, Carregando, Tela, Texto, Titulo } from "@/componentes/ui";
import { useCores } from "@/tema";

type Passo = 1 | 2 | 3;

function Etapas({ passo }: { passo: Passo }) {
  const c = useCores();
  return (
    <View style={{ flexDirection: "row", gap: 6, marginBottom: 20 }}>
      {[1, 2, 3].map((n) => (
        <View
          key={n}
          style={{ flex: 1, height: 4, borderRadius: 2, backgroundColor: n <= passo ? c.primaria : c.trilho }}
        />
      ))}
    </View>
  );
}

export default function Configuracao() {
  const { concluirConfiguracao, sair } = useSessao();
  const credenciais = useCredenciais();
  const conexoes = useConexoes();
  const [passoEscolhido, setPasso] = useState<Passo | null>(null);
  const [sincronizando, setSincronizando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  if (credenciais.isLoading) return <Carregando />;
  const passo: Passo = passoEscolhido ?? (credenciais.data ? 2 : 1);
  const temConexao = (conexoes.data?.length ?? 0) > 0;

  async function finalizar() {
    setErro(null);
    setSincronizando(true);
    try {
      const log = await sincronizar({ completo: true });
      if (log.status === "erro") throw new Error(log.resumo?.erros?.[0] ?? "A sincronização falhou.");
      await concluirConfiguracao();
      router.replace("/");
    } catch (e) {
      setErro(e instanceof Error ? e.message : String(e));
    } finally {
      setSincronizando(false);
    }
  }

  return (
    <Tela>
      <Etapas passo={passo} />
      {passo === 1 ? (
        <>
          <Titulo sub="Da sua aplicação no Dashboard da Pluggy. O Secret é guardado criptografado no servidor, nunca no celular.">
            Credenciais da Pluggy
          </Titulo>
          <FormCredenciais aoConcluir={() => setPasso(2)} />
        </>
      ) : null}

      {passo === 2 ? (
        <>
          <Titulo sub="Cole o id de cada conexão MeuPluggy. O app mostra o banco e as contas antes de adicionar.">
            Suas conexões
          </Titulo>
          <GerenciarConexoes />
          <View style={{ height: 12 }} />
          <Botao titulo="Continuar" onPress={() => setPasso(3)} desativado={!temConexao} />
          <Botao titulo="Voltar às credenciais" tipo="secundario" onPress={() => setPasso(1)} />
        </>
      ) : null}

      {passo === 3 ? (
        <>
          <Titulo sub="Vamos buscar os últimos 12 meses. Leva de alguns segundos a um minuto.">
            Primeira sincronização
          </Titulo>
          {sincronizando ? (
            <Texto sec estilo={{ marginBottom: 12 }}>
              Buscando contas e transações…
            </Texto>
          ) : null}
          {erro ? <Aviso>{erro}</Aviso> : null}
          <Botao titulo="Sincronizar e concluir" onPress={finalizar} carregando={sincronizando} />
          <Botao titulo="Voltar" tipo="secundario" onPress={() => setPasso(2)} desativado={sincronizando} />
        </>
      ) : null}

      <View style={{ height: 24 }} />
      <Botao
        titulo="Sair"
        tipo="secundario"
        onPress={async () => {
          await sair();
          router.replace("/");
        }}
      />
    </Tela>
  );
}
