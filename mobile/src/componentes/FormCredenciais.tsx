// Cadastro do Client ID e do Client Secret da Pluggy.
// O Secret vai direto para o servidor e o campo é limpo em seguida; nada é gravado no aparelho.
import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { salvarCredenciais } from "@/lib/api";
import { haQuantoTempo } from "@/lib/formatar";
import { useCredenciais } from "@/dados/consultas";
import { Aviso, Botao, Campo, Cartao, Texto } from "./ui";

export function FormCredenciais({ aoConcluir }: { aoConcluir?: () => void }) {
  const qc = useQueryClient();
  const atual = useCredenciais();
  const [clientId, setClientId] = useState("");
  const [secret, setSecret] = useState("");
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [ok, setOk] = useState(false);

  async function salvar() {
    setErro(null);
    setOk(false);
    setSalvando(true);
    try {
      await salvarCredenciais(clientId.trim(), secret.trim());
      setSecret("");
      setClientId("");
      setOk(true);
      await qc.invalidateQueries({ queryKey: ["credenciais"] });
      aoConcluir?.();
    } catch (e) {
      setSecret("");
      setErro(e instanceof Error ? e.message : String(e));
    } finally {
      setSalvando(false);
    }
  }

  return (
    <>
      {atual.data ? (
        <Cartao>
          <Texto forte>Secret cadastrado</Texto>
          <Texto sec tamanho={13} estilo={{ marginTop: 4 }}>
            Client ID {atual.data.client_id.slice(0, 8)}… · atualizado {haQuantoTempo(atual.data.atualizado_em)}
          </Texto>
          <Texto sec tamanho={13} estilo={{ marginTop: 4 }}>
            O Secret fica só no servidor e não pode ser lido de volta. Para trocar, preencha abaixo.
          </Texto>
        </Cartao>
      ) : null}

      <Campo
        rotulo="Client ID"
        value={clientId}
        onChangeText={setClientId}
        placeholder="xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx"
        importantForAutofill="no"
      />
      <Campo
        rotulo="Client Secret"
        value={secret}
        onChangeText={setSecret}
        secureTextEntry
        importantForAutofill="no"
        autoComplete="off"
        ajuda="Dashboard da Pluggy > Aplicações > sua aplicação > Credenciais."
      />
      {erro ? <Aviso>{erro}</Aviso> : null}
      {ok ? <Aviso tipo="ok">Credenciais salvas no servidor.</Aviso> : null}
      <Botao
        titulo={atual.data ? "Substituir credenciais" : "Salvar credenciais"}
        onPress={salvar}
        carregando={salvando}
        desativado={!clientId.trim() || !secret.trim()}
      />
    </>
  );
}
