// Módulo "Quanto posso gastar" do Início. O card não abre nada; a interrogação mostra a conta,
// as regras e as opções (de onde vem a renda e se desconta as metas).
import { useState } from "react";
import { Switch, TextInput, View } from "react-native";
import { type ModoCartao, type ModoRenda, usePlanejamento } from "@/contexto/Planejamento";
import { usePrivacidade } from "@/contexto/Privacidade";
import { useLivreParaGastar } from "@/dados/planejamento";
import { lerValor, nomeMes } from "@/lib/formatar";
import { useCores } from "@/tema";
import { ComDica } from "./Dica";
import { Cartao, Chip, Linha, Texto, ESCALA_MAX } from "./ui";
import { aplicarMascara, exibirMascara } from "@/lib/mascaras";

const OPCOES: { id: ModoRenda; nome: string; explicacao: string }[] = [
  { id: "fixa", nome: "Valor fixo", explicacao: "Você informa a renda do mês (ex.: salário líquido). A mais precisa." },
  { id: "media", nome: "Média de 3 meses", explicacao: "Média do que entrou nos últimos 3 meses. Pode incluir resgates e reembolsos." },
  { id: "recebido", nome: "O que já entrou", explicacao: "Só o que entrou neste mês. Antes do salário cair, o valor fica negativo." },
];

const OPCOES_CARTAO: { id: ModoCartao; nome: string; explicacao: string }[] = [
  {
    id: "fatura",
    nome: "Pela fatura",
    explicacao: "O cartão conta no mês em que a fatura vence (o dinheiro sai da conta). Compras de hoje ficam para a fatura do mês que vem.",
  },
  {
    id: "compra",
    nome: "Pela compra",
    explicacao: "O cartão conta no dia da compra; o pagamento da fatura não conta de novo. Bom para controlar o quanto você gasta.",
  },
];

function LinhaConta({ rotulo, valor, sinal }: { rotulo: string; valor: number; sinal: "+" | "−" | "=" }) {
  const { dinheiro } = usePrivacidade();
  return (
    <Linha estilo={{ justifyContent: "space-between", alignItems: "flex-start", paddingVertical: 2, gap: 8 }}>
      <Texto tamanho={12} estilo={{ flex: 1 }}>{rotulo}</Texto>
      <Texto tamanho={12} forte={sinal === "="} estilo={{ flexShrink: 0 }}>
        {sinal === "=" ? "" : `${sinal} `}
        {dinheiro(Math.abs(valor))}
      </Texto>
    </Linha>
  );
}

export function BlocoLivre() {
  const c = useCores();
  const { dinheiro, oculto } = usePrivacidade();
  const { config, salvar } = usePlanejamento();
  const { livre: l, carregando } = useLivreParaGastar();
  const [textoRenda, setTextoRenda] = useState(config.rendaFixa != null ? String(config.rendaFixa).replace(".", ",") : "");
  const hoje = new Date();
  const negativo = l.livre < 0 && !l.semRenda;
  const fim = `${String(l.fimDoMes.getDate()).padStart(2, "0")}/${String(l.fimDoMes.getMonth() + 1).padStart(2, "0")}`;

  function mudarRendaFixa(t: string) {
    setTextoRenda(t);
    const v = t.trim() ? lerValor(t) : null;
    if (!t.trim() || v !== null) salvar({ ...config, rendaFixa: v });
  }

  const balao = (
    <View>
      <Texto forte tamanho={12} estilo={{ marginBottom: 4 }}>A conta de {nomeMes(hoje)}</Texto>
      <LinhaConta
        rotulo={l.rendaOrigem === "media_sugerida" ? "Renda (média, até você definir)" : "Renda do mês"}
        valor={l.renda - l.resgates}
        sinal="+"
      />
      {l.resgates > 0 ? <LinhaConta rotulo="Resgatado dos investimentos" valor={l.resgates} sinal="+" /> : null}
      {l.modoCartao === "fatura" ? (
        <>
          <LinhaConta rotulo="Já saiu da conta (fora o cartão)" valor={l.jaSaiu} sinal="−" />
          <LinhaConta rotulo={`Faturas que vencem em ${nomeMes(hoje)}`} valor={l.faturasDoMes} sinal="−" />
          <LinhaConta rotulo="Fixos que faltam (fora do cartão)" valor={l.fixosFalta} sinal="−" />
        </>
      ) : (
        <>
          <LinhaConta rotulo="Já saiu este mês" valor={l.jaSaiu} sinal="−" />
          <LinhaConta rotulo="Gastos fixos e recorrentes que faltam" valor={l.fixosFalta} sinal="−" />
          <LinhaConta rotulo="Parcelas que ainda vão entrar no cartão" valor={l.parcelasFalta} sinal="−" />
        </>
      )}
      {config.descontarMetas ? <LinhaConta rotulo="Reserva para as metas" valor={l.metas} sinal="−" /> : null}
      <View style={{ height: 1, backgroundColor: c.borda, marginVertical: 4 }} />
      <LinhaConta rotulo={negativo ? "Passou do previsto" : "Livre"} valor={l.livre} sinal="=" />

      <Texto tamanho={12} estilo={{ marginTop: 10, lineHeight: 17 }}>
        {l.modoCartao === "fatura"
          ? "• Cartão: conta a fatura que vence neste mês, já paga ou não (o pagamento em si não conta duas vezes).\n"
          : "• Cartão: as compras contam no dia da compra; o pagamento da fatura não conta de novo.\n"}
        • Transferências entre suas contas não contam.{"\n"}
        • "Por dia" divide o que sobra pelos dias que faltam, contando hoje.{"\n"}
        • Metas: quanto cada meta com data precisa por mês para chegar no prazo (metas sem data não entram).
      </Texto>

      <Texto forte tamanho={12} estilo={{ marginTop: 12, marginBottom: 6 }}>Renda do mês</Texto>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
        {OPCOES.map((o) => (
          <Chip key={o.id} rotulo={o.nome} ativo={config.renda === o.id} onPress={() => salvar({ ...config, renda: o.id })} />
        ))}
      </View>
      <Texto sec tamanho={11} estilo={{ marginTop: 6 }}>{OPCOES.find((o) => o.id === config.renda)?.explicacao}</Texto>
      {config.renda === "fixa" ? (
        <Linha estilo={{ marginTop: 8, gap: 8 }}>
          <Texto tamanho={13}>R$</Texto>
          <TextInput maxFontSizeMultiplier={ESCALA_MAX}
            value={exibirMascara("dinheiro", textoRenda)}
            onChangeText={(t) => mudarRendaFixa(aplicarMascara("dinheiro", t))}
            keyboardType="number-pad"
            placeholder={l.mediaSugerida > 0 && !oculto ? `${l.mediaSugerida.toFixed(2).replace(".", ",")} (média)` : "Ex.: 5.000,00"}
            placeholderTextColor={c.textoSec}
            style={{
              flex: 1,
              borderWidth: 1,
              borderColor: c.borda,
              borderRadius: 8,
              paddingHorizontal: 10,
              paddingVertical: 6,
              color: c.texto,
              backgroundColor: c.superficie,
              fontSize: 15,
            }}
          />
        </Linha>
      ) : null}

      <Texto forte tamanho={12} estilo={{ marginTop: 12, marginBottom: 6 }}>Cartão de crédito</Texto>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
        {OPCOES_CARTAO.map((o) => (
          <Chip key={o.id} rotulo={o.nome} ativo={config.cartao === o.id} onPress={() => salvar({ ...config, cartao: o.id })} />
        ))}
      </View>
      <Texto sec tamanho={11} estilo={{ marginTop: 6 }}>{OPCOES_CARTAO.find((o) => o.id === config.cartao)?.explicacao}</Texto>

      <Linha estilo={{ marginTop: 12 }}>
        <View style={{ flex: 1 }}>
          <Texto forte tamanho={12}>Descontar metas</Texto>
          <Texto sec tamanho={11}>Separa todo mês o que as metas com data precisam.</Texto>
        </View>
        <Switch
          value={config.descontarMetas}
          onValueChange={(v) => salvar({ ...config, descontarMetas: v })}
          trackColor={{ true: c.primaria, false: c.trilho }}
          thumbColor={c.superficie}
        />
      </Linha>

      <Linha estilo={{ marginTop: 12 }}>
        <View style={{ flex: 1 }}>
          <Texto forte tamanho={12}>Contar resgates como renda do mês</Texto>
          <Texto sec tamanho={11}>Para quem tira dos investimentos para pagar os gastos: o que foi resgatado no mês (menos o aplicado) entra como renda.</Texto>
        </View>
        <Switch
          value={config.contarResgates}
          onValueChange={(v) => salvar({ ...config, contarResgates: v })}
          trackColor={{ true: c.primaria, false: c.trilho }}
          thumbColor={c.superficie}
        />
      </Linha>
    </View>
  );

  return (
    <Cartao>
      <ComDica dica={balao} fecharAoTocar={false}>
        <Texto sec tamanho={13}>Livre para gastar em {nomeMes(hoje)}</Texto>
      </ComDica>
      <Texto forte tamanho={24} cor={negativo ? c.erro : undefined} estilo={{ marginTop: 2 }}>
        {carregando ? "…" : l.semRenda ? "—" : dinheiro(l.livre)}
      </Texto>
      <Texto sec tamanho={12} estilo={{ marginTop: 2 }}>
        {carregando
          ? "Calculando…"
          : l.semRenda
            ? "Ainda não há entradas para calcular a média da renda."
            : negativo
            ? `Passou ${oculto ? "do previsto" : `${dinheiro(-l.livre)} do previsto`} para o mês`
            : `${dinheiro(l.porDia)} por dia até ${fim} (${l.diasRestantes} ${l.diasRestantes === 1 ? "dia" : "dias"})`}
      </Texto>
      {(l.rendaOrigem === "media_sugerida" || l.semRenda) && !carregando ? (
        <Texto tamanho={11} cor={c.alerta} estilo={{ marginTop: 4 }}>Usando a média da renda. Toque no ? para informar a sua.</Texto>
      ) : null}
    </Cartao>
  );
}
