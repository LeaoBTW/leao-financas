// Uma transação numa lista: ícone, descrição, data e hora, categoria, parcela, gasto fixo e valor.
import { Pressable, View } from "react-native";
import { router } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { nomeDaCategoria, type Transacao } from "@/dados/consultas";
import { useFixoDaTransacao } from "@/dados/fixos";
import { useTags } from "@/dados/tags";
import { usePrivacidade } from "@/contexto/Privacidade";
import { dataHora, hora } from "@/lib/formatar";
import { useCores } from "@/tema";
import { Arrastavel } from "./Arrastavel";
import { MarcaSelecao, type Selecao } from "./Selecao";
import { Linha, Texto } from "./ui";

/** O que aparece no lugar da categoria quando o lançamento fica fora das somas do mês. */
function rotuloFora(t: Transacao): string {
  if (t.movimento_interno_manual === true) return "Entre suas contas";
  switch (t.natureza) {
    case "pagamento_fatura":
      return "Pagamento de fatura";
    case "investimento":
      return t.sentido === "entrada" ? "Resgate de investimento" : "Aplicação em investimento";
    case "ajuste":
      return "Ajuste de centavos";
    case "total_fatura":
      return "Total da fatura";
    default:
      return "Entre suas contas";
  }
}

export function LinhaTransacao({ t, soHora, fundo, selecao }: { t: Transacao; soHora?: boolean; fundo?: string; selecao?: Selecao }) {
  const c = useCores();
  const { dinheiro } = usePrivacidade();
  const fixo = useFixoDaTransacao()(t);
  const todasTags = useTags().data;
  const minhasTags = (todasTags ?? []).filter((g) => (t.tags ?? []).includes(g.id));
  const icone = t.interno ? "swap-horizontal" : t.sentido === "entrada" ? "arrow-down" : "arrow-up";
  const corValor = t.interno ? c.textoSec : t.sentido === "entrada" ? c.entrada : c.texto;
  const quando = soHora ? hora(t.data) : dataHora(t.data);
  const detalhes = [
    quando,
    t.interno ? rotuloFora(t) : t.natureza === "estorno" ? `Estorno · ${nomeDaCategoria(t)}` : nomeDaCategoria(t),
    t.total_parcelas ? `${t.parcela_atual}/${t.total_parcelas}` : null,
    fixo ? "fixo" : null,
    t.status === "PENDING" ? "pendente" : null,
    t.manual ? "manual" : null,
  ].filter(Boolean);

  const conteudo = (
      <Pressable
        onPress={selecao?.ativa ? selecao.aoTocar : () => router.push(`/transacao/${encodeURIComponent(t.id)}`)}
        onLongPress={selecao?.aoSegurar}
        delayLongPress={450}
      >
        <Linha estilo={{ paddingVertical: 9 }}>
          {selecao?.ativa ? (
            <MarcaSelecao marcada={selecao.marcada} />
          ) : (
          <View
            style={{
              width: 34,
              height: 34,
              borderRadius: 17,
              alignItems: "center",
              justifyContent: "center",
              backgroundColor: t.categoria_cor ?? c.trilho,
            }}
          >
            <Ionicons name={icone} size={16} color={t.categoria_cor ? "#FFFFFF" : corValor} />
          </View>
          )}
          <View style={{ flex: 1 }}>
            <Texto tamanho={14} linhas={1} cor={t.interno ? c.textoSec : undefined}>
              {t.descricao || "Sem descrição"}
            </Texto>
            <Linha estilo={{ gap: 4 }}>
              {/* Tags (bolinhas com a cor de cada uma) e anotação, discretos antes dos detalhes. */}
              {minhasTags.slice(0, 3).map((g) => (
                <View key={g.id} style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: g.cor ?? c.primaria }} />
              ))}
              {t.anotacao ? <Ionicons name="chatbox-ellipses-outline" size={12} color={c.textoSec} /> : null}
              <Texto sec tamanho={12} linhas={1} estilo={{ flex: 1 }}>
                {detalhes.join(" · ")}
              </Texto>
            </Linha>
          </View>
          <Texto forte tamanho={14} cor={corValor}>
            {t.sentido === "entrada" ? "+" : "−"}
            {dinheiro(t.valor)}
          </Texto>
        </Linha>
      </Pressable>
  );
  // Selecionando: sem o arrastar para os lados.
  if (selecao?.ativa) return conteudo;
  return (
    <Arrastavel t={t} fundo={fundo}>
      {conteudo}
    </Arrastavel>
  );
}
