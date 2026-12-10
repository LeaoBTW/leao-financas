// Pergunta no Início: "O João te pagou R$ 50?" quando chega (ou sai) um Pix com o valor
// e a pessoa de um acerto em aberto. "Sim" vincula; "Não é" não pergunta de novo sobre essa transação.
import { useState } from "react";
import { View } from "react-native";
import { useNotificacoes } from "@/contexto/Notificacoes";
import { usePrivacidade } from "@/contexto/Privacidade";
import { useRecarregar } from "@/dados/consultas";
import { diaLocal, registrarPagamento, useSugestoesAcertos } from "@/dados/acertos";
import { dataHora } from "@/lib/formatar";
import { useCores } from "@/tema";
import { Botao, Cartao, Linha, Texto } from "./ui";

export function PerguntaAcerto() {
  const c = useCores();
  const { dinheiro } = usePrivacidade();
  const { config } = useNotificacoes();
  const recarregar = useRecarregar();
  const { sugestoes, ignorar } = useSugestoesAcertos(config.perguntasAcertos);
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const s = sugestoes[0];
  if (!s) return null;
  const receber = s.acerto.tipo === "receber";

  async function confirmar() {
    setOcupado(true);
    setErro(null);
    try {
      await registrarPagamento({
        acertoId: s.acerto.id,
        valor: Math.min(Number(s.transacao.valor), s.acerto.saldo),
        data: diaLocal(s.transacao.data), // o dia do Pix, não o de hoje
        forma: "banco",
        transactionId: s.transacao.id,
      });
      await recarregar("acertos");
    } catch (e) {
      setErro(`Não foi possível vincular: ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      setOcupado(false);
    }
  }

  return (
    <Cartao estilo={{ borderColor: c.primaria, borderWidth: 1 }}>
      <Texto forte>
        {receber ? `${s.acerto.pessoa} te pagou ${dinheiro(s.transacao.valor)}?` : `Você pagou ${dinheiro(s.transacao.valor)} a ${s.acerto.pessoa}?`}
      </Texto>
      <Texto sec tamanho={13} estilo={{ marginTop: 4 }}>
        {receber ? "Entrada" : "Saída"} de {dataHora(s.transacao.data)}
        {s.acerto.descricao ? ` · referente a "${s.acerto.descricao}"` : ""}
      </Texto>
      <Linha estilo={{ gap: 8 }}>
        <View style={{ flex: 1 }}>
          <Botao titulo="Sim, vincular" onPress={() => void confirmar()} carregando={ocupado} />
        </View>
        <View style={{ flex: 1 }}>
          <Botao titulo="Não é" tipo="secundario" onPress={() => ignorar(s)} desativado={ocupado} />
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
