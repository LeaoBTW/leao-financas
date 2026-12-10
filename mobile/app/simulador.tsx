// Simular compra parcelada: cartão, valor (sem ou com juros), parcelas e data.
// Mostra em qual fatura cai a 1ª parcela, como ficam as próximas faturas, o limite e,
// se o módulo "Quanto posso gastar" estiver ligado no Início, o efeito nele.
import { useMemo, useState } from "react";
import { Pressable, View } from "react-native";
import { Stack } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { usePrivacidade } from "@/contexto/Privacidade";
import { useTelaInicial } from "@/contexto/TelaInicial";
import { contasVisiveis, useContas, useFaturas, useTransacoesCartao } from "@/dados/consultas";
import { useLivreParaGastar } from "@/dados/planejamento";
import { simularCompra } from "@/dados/simulador";
import { lerDataHora, lerValor, mesCurto, nomeMes, paraCampoData } from "@/lib/formatar";
import { ComDica } from "@/componentes/Dica";
import { Campo, Cartao, Chip, Linha, Secao, Tela, Texto, Vazio } from "@/componentes/ui";
import { useCores } from "@/tema";

const ddmm = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
const pct = (n: number) => `${n.toFixed(2).replace(".", ",")}%`;

function BlocoLivreSimulado({ parcela, compraNoMes, vencimento }: { parcela: number; compraNoMes: boolean; vencimento: string | null }) {
  const c = useCores();
  const { dinheiro } = usePrivacidade();
  const { livre } = useLivreParaGastar();
  const hoje = new Date();
  // Modo "pela fatura": a compra só pesa neste mês se a 1ª parcela cair numa fatura que vence neste mês.
  const pesaAgora =
    livre.modoCartao === "fatura"
      ? !!vencimento && Number(vencimento.slice(0, 4)) === hoje.getFullYear() && Number(vencimento.slice(5, 7)) - 1 === hoje.getMonth()
      : compraNoMes;
  const depois = livre.livre - (pesaAgora ? parcela : 0);
  return (
    <Cartao>
      <ComDica
        dica={
          livre.modoCartao === "fatura"
            ? "Você conta o cartão pela fatura: a 1ª parcela pesa no mês em que a fatura dela vence. As outras, nos meses seguintes."
            : "A 1ª parcela entra como gasto do mês em que você compra (é assim que o banco lança). As outras parcelas entram nos meses seguintes."
        }
      >
        <Texto sec tamanho={13}>Livre para gastar em {nomeMes(new Date())}</Texto>
      </ComDica>
      {pesaAgora ? (
        <>
          <Linha estilo={{ marginTop: 4, gap: 8 }}>
            <Texto tamanho={16}>{dinheiro(livre.livre)}</Texto>
            <Ionicons name="arrow-forward" size={16} color={c.textoSec} />
            <Texto forte tamanho={18} cor={depois < 0 ? c.erro : undefined}>{dinheiro(depois)}</Texto>
          </Linha>
          <Texto sec tamanho={12} estilo={{ marginTop: 2 }}>
            {depois > 0 ? `${dinheiro(depois / livre.diasRestantes)} por dia até o fim do mês` : "Passaria do previsto para o mês"}
          </Texto>
        </>
      ) : (
        <Texto tamanho={14} estilo={{ marginTop: 4 }}>
          {livre.modoCartao === "fatura" ? "A 1ª parcela cai numa fatura de outro mês: não muda o livre de agora." : "A compra não é neste mês: não muda o livre de agora."}
        </Texto>
      )}
    </Cartao>
  );
}

export default function Simulador() {
  const c = useCores();
  const { dinheiro } = usePrivacidade();
  const { config: inicio } = useTelaInicial();
  const contas = contasVisiveis(useContas().data).filter((a) => a.tipo === "CREDIT" && !a.manual);
  const faturas = useFaturas();
  const transacoes = useTransacoesCartao();

  const [contaId, setContaId] = useState<string | null>(null);
  const [comJuros, setComJuros] = useState(false);
  const [valor, setValor] = useState("");
  const [aVista, setAVista] = useState("");
  const [parcelas, setParcelas] = useState(3);
  const [data, setData] = useState(paraCampoData(new Date()));

  const conta = contas.find((x) => x.id === contaId) ?? contas[0];
  const v = lerValor(valor);
  const dataCompra = lerDataHora(data, "12:00");
  const livreAtivo = !inicio.ocultos.includes("livre");

  const r = useMemo(() => {
    if (!conta || !v || !dataCompra) return null;
    return simularCompra({
      conta,
      faturas: faturas.data ?? [],
      transacoes: transacoes.data ?? [],
      parcelas,
      valorTotal: comJuros ? undefined : v,
      valorParcela: comJuros ? v : undefined,
      aVista: comJuros ? lerValor(aVista) : null,
      dataCompra,
    });
  }, [conta, v, dataCompra?.getTime(), parcelas, comJuros, aVista, faturas.data, transacoes.data]);

  const hoje = new Date();
  const compraNoMes = !!dataCompra && dataCompra.getMonth() === hoje.getMonth() && dataCompra.getFullYear() === hoje.getFullYear();

  return (
    <Tela bordas={[]}>
      <Stack.Screen options={{ title: "Simular compra parcelada", headerShown: true }} />

      {!contas.length ? <Vazio>Nenhum cartão de crédito conectado.</Vazio> : null}

      <Cartao>
        <Texto sec tamanho={13} estilo={{ marginBottom: 8 }}>Cartão</Texto>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, marginBottom: 14 }}>
          {contas.map((a) => (
            <Chip key={a.id} rotulo={`${a.banco ?? "Cartão"} · ${a.nome ?? ""}`} ativo={conta?.id === a.id} onPress={() => setContaId(a.id)} />
          ))}
        </View>

        <View style={{ flexDirection: "row", gap: 8, marginBottom: 14 }}>
          <Chip rotulo="Sem juros" ativo={!comJuros} onPress={() => setComJuros(false)} />
          <Chip rotulo="Com juros" ativo={comJuros} onPress={() => setComJuros(true)} />
        </View>

        <Campo
          rotulo={comJuros ? "Valor de cada parcela" : "Valor total da compra"}
          value={valor}
          onChangeText={setValor}
          mascara="dinheiro"
          placeholder={comJuros ? "Ex.: 120,00" : "Ex.: 1.200,00"}
        />
        {comJuros ? (
          <Campo
            rotulo="Preço à vista (opcional)"
            value={aVista}
            onChangeText={setAVista}
            mascara="dinheiro"
            placeholder="Ex.: 1.000,00"
            ajuda="Com o preço à vista, o app calcula quanto você paga de juros."
          />
        ) : null}

        <Texto sec tamanho={13} estilo={{ marginBottom: 8 }}>Parcelas</Texto>
        <Linha estilo={{ gap: 14, marginBottom: 8 }}>
          <Pressable onPress={() => setParcelas((n) => Math.max(1, n - 1))} hitSlop={8}>
            <Ionicons name="remove-circle-outline" size={30} color={c.primaria} />
          </Pressable>
          <Texto forte tamanho={22}>{parcelas}x</Texto>
          <Pressable onPress={() => setParcelas((n) => Math.min(24, n + 1))} hitSlop={8}>
            <Ionicons name="add-circle-outline" size={30} color={c.primaria} />
          </Pressable>
        </Linha>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6, marginBottom: 14 }}>
          {[1, 2, 3, 6, 10, 12].map((n) => (
            <Chip key={n} rotulo={`${n}x`} ativo={parcelas === n} onPress={() => setParcelas(n)} />
          ))}
        </View>

        <Campo rotulo="Data da compra" value={data} onChangeText={setData} mascara="data" placeholder="dd/mm/aaaa" />
      </Cartao>

      {r ? (
        <>
          <Secao titulo="Resultado" />
          <Cartao>
            <Texto sec tamanho={13}>{parcelas}x de</Texto>
            <Texto forte tamanho={26}>{dinheiro(r.valorParcela)}</Texto>
            <Texto sec tamanho={13}>Total {dinheiro(r.valorTotal)}</Texto>
            {r.juros ? (
              <Texto tamanho={13} cor={c.alerta} estilo={{ marginTop: 6 }}>
                Juros: {dinheiro(r.juros.total)} ({pct(r.juros.percentual)} a mais)
                {r.juros.taxaMensal ? ` · ${pct(r.juros.taxaMensal * 100)} ao mês (${pct((Math.pow(1 + r.juros.taxaMensal, 12) - 1) * 100)} ao ano)` : ""}
              </Texto>
            ) : r.parceladoNaoCustaMais ? (
              <Texto tamanho={13} cor={c.entrada} estilo={{ marginTop: 6 }}>
                Sem juros: o parcelado não sai mais caro que o à vista informado.
              </Texto>
            ) : null}
            {r.primeiroVencimento ? (
              <Texto tamanho={14} estilo={{ marginTop: 10 }}>
                {r.soMesDoVencimento
                  ? `1ª parcela na fatura de ${nomeMes(new Date(Number(r.primeiroVencimento.slice(0, 4)), Number(r.primeiroVencimento.slice(5, 7)) - 1, 1))}.`
                  : `1ª parcela na fatura que vence em ${r.datasEstimadas ? "~" : ""}${ddmm(r.primeiroVencimento)}.`}
              </Texto>
            ) : null}
            {r.proximoFechamento && compraNoMes ? (
              <Texto sec tamanho={12} estilo={{ marginTop: 4 }}>
                A fatura fecha em {r.datasEstimadas ? "~" : ""}
                {ddmm(r.proximoFechamento)}. Comprando a partir desse dia, a 1ª parcela só vence um mês mais tarde.
              </Texto>
            ) : null}
          </Cartao>

          <Secao titulo="Como ficam as faturas" />
          <Cartao estilo={{ paddingVertical: 6 }}>
            {r.meses.slice(0, 12).map((m) => (
              <Linha key={m.mes.toISOString()} estilo={{ paddingVertical: 7 }}>
                <View style={{ width: 70 }}>
                  <Texto forte tamanho={14}>{mesCurto(m.mes)}/{String(m.mes.getFullYear()).slice(2)}</Texto>
                  <Texto sec tamanho={11}>{m.numero}/{parcelas}</Texto>
                </View>
                <Texto sec tamanho={13} estilo={{ flex: 1 }}>{dinheiro(m.antes)}</Texto>
                <Ionicons name="arrow-forward" size={14} color={c.textoSec} />
                <Texto forte tamanho={14}>{dinheiro(m.depois)}</Texto>
              </Linha>
            ))}
            {r.meses.length > 12 ? <Texto sec tamanho={12}>e mais {r.meses.length - 12} meses</Texto> : null}
            <Texto sec tamanho={11} estilo={{ marginTop: 4, marginBottom: 4 }}>
              O primeiro valor é o que já está previsto para a fatura (compras e parcelas já feitas); o segundo, com a nova compra.
            </Texto>
          </Cartao>

          {r.limiteAntes != null ? (
            <Cartao>
              <ComDica dica="Compra parcelada ocupa o valor total do limite na hora; ele vai sendo liberado a cada fatura paga.">
                <Texto sec tamanho={13}>Limite livre do cartão</Texto>
              </ComDica>
              <Linha estilo={{ marginTop: 4, gap: 8 }}>
                <Texto tamanho={16}>{dinheiro(r.limiteAntes)}</Texto>
                <Ionicons name="arrow-forward" size={16} color={c.textoSec} />
                <Texto forte tamanho={18} cor={r.limiteDepois! < 0 ? c.erro : undefined}>{dinheiro(r.limiteDepois)}</Texto>
              </Linha>
              {r.limiteDepois! < 0 ? <Texto tamanho={12} cor={c.erro}>O limite não é suficiente para esta compra.</Texto> : null}
            </Cartao>
          ) : null}

          {livreAtivo ? <BlocoLivreSimulado parcela={r.valorParcela} compraNoMes={compraNoMes} vencimento={r.primeiroVencimento} /> : null}
        </>
      ) : (
        <Vazio>{!v ? "Informe o valor para simular." : !dataCompra ? "Data inválida. Use dd/mm/aaaa." : ""}</Vazio>
      )}
    </Tela>
  );
}
