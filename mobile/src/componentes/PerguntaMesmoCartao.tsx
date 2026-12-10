// Pergunta no Início: "Esses dois cartões são o mesmo?" (N03). Aparece para cartões de conexões
// diferentes com o mesmo final quando uma delas não tem o banco. Sim junta; Não deixa separados.
import { useState } from "react";
import { View } from "react-native";
import { useRecarregar } from "@/dados/consultas";
import { responderMesmoCartao, useParesMesmoCartao } from "@/dados/mesmoCartao";
import { useCores } from "@/tema";
import { Botao, Cartao, Linha, Texto } from "./ui";

export function PerguntaMesmoCartao() {
  const c = useCores();
  const recarregar = useRecarregar();
  const pares = useParesMesmoCartao();
  const [ocupado, setOcupado] = useState<boolean | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const p = (pares.data ?? []).find((x) => x.situacao === "pendente");
  if (!p) return null;

  async function responder(mesma: boolean) {
    if (ocupado !== null || !p) return;
    setOcupado(mesma);
    setErro(null);
    try {
      await responderMesmoCartao(p, mesma);
      // Juntar ou separar move transações, faturas e metas entre as contas: recarrega tudo.
      await recarregar().catch(() => undefined);
    } catch (e) {
      setErro(`Não foi possível salvar a resposta: ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      setOcupado(null);
    }
  }

  const final = p.final ? ` com final ${p.final}` : " com o mesmo número";
  return (
    <Cartao estilo={{ borderColor: c.primaria, borderWidth: 1 }}>
      <Texto forte>Esses dois cartões são o mesmo?</Texto>
      <Texto sec tamanho={13} estilo={{ marginTop: 4 }}>
        Encontrei dois cartões{final}: {p.nome_a} (conexão {p.conexao_a}) e {p.nome_b} (conexão {p.conexao_b}). Se forem o mesmo cartão, junto os dois para não contar as compras em dobro.
      </Texto>
      <Linha estilo={{ gap: 8 }}>
        <View style={{ flex: 1 }}>
          <Botao titulo="Sim, é o mesmo" onPress={() => void responder(true)} carregando={ocupado === true} desativado={ocupado === false} />
        </View>
        <View style={{ flex: 1 }}>
          <Botao titulo="Não, são diferentes" tipo="secundario" onPress={() => void responder(false)} carregando={ocupado === false} desativado={ocupado === true} />
        </View>
      </Linha>
      {erro ? (
        <Texto tamanho={12} cor={c.erro} estilo={{ marginTop: 6 }}>
          {erro}
        </Texto>
      ) : null}
    </Cartao>
  );
}
