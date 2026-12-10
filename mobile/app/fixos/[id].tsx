// Um gasto fixo: valor por mês, situação neste mês, histórico, ajustes e pagamentos.
import { useEffect, useState } from "react";
import { Alert, Pressable, View } from "react-native";
import { router, Stack, useLocalSearchParams } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { usePrivacidade } from "@/contexto/Privacidade";
import { useRecarregar } from "@/dados/consultas";
import { atualizarFixo, chaveDocumento, descreverChave, juntarAoFixo, PREFIXO_DOC, tirarDoFixo, useResumoFixos } from "@/dados/fixos";
import { lerValor } from "@/lib/formatar";
import { BarrasMeses, situacaoDoFixo } from "@/componentes/Fixos";
import { LinhaTransacao } from "@/componentes/LinhaTransacao";
import { Aviso, Botao, Campo, Carregando, Cartao, Linha, Secao, Tela, Texto, Vazio } from "@/componentes/ui";
import { useCores } from "@/tema";

export default function DetalheFixo() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const c = useCores();
  const { dinheiro, oculto } = usePrivacidade();
  const recarregar = useRecarregar();
  const { resumo, carregando } = useResumoFixos();
  const item = resumo.itens.find((x) => x.fixo.id === id);

  const [nome, setNome] = useState("");
  const [valor, setValor] = useState("");
  const [dia, setDia] = useState("");
  const [preenchido, setPreenchido] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [salvo, setSalvo] = useState(false);

  useEffect(() => {
    if (!item || preenchido) return;
    setNome(item.fixo.nome);
    setValor(item.fixo.valor_previsto != null ? String(item.fixo.valor_previsto).replace(".", ",") : "");
    setDia(item.fixo.dia_previsto != null ? String(item.fixo.dia_previsto) : "");
    setPreenchido(true);
  }, [item, preenchido]);

  if (carregando) return <Carregando />;
  if (!item) {
    return (
      <Tela bordas={[]}>
        <Stack.Screen options={{ title: "Gasto fixo", headerShown: true }} />
        <Aviso>Este gasto fixo não existe mais.</Aviso>
      </Tela>
    );
  }
  const x = item;
  // CPF/CNPJ de quem recebe na cobrança mais recente: sugere reconhecer também por ele.
  const docRecente = x.transacoes.map((t) => chaveDocumento(t)).find((k): k is string => !!k) ?? null;
  const docSugerido = docRecente && !x.fixo.chaves.includes(docRecente) ? docRecente : null;
  const s = situacaoDoFixo(x, c);
  const mesesComValor = x.porMes.slice(0, -1).filter((p) => p.valor > 0).length;

  async function executar(acao: () => Promise<void>) {
    setErro(null);
    setSalvo(false);
    setOcupado(true);
    try {
      await acao();
      await recarregar("fixos");
    } catch (e) {
      setErro(e instanceof Error ? e.message : String(e));
    } finally {
      setOcupado(false);
    }
  }

  function salvar() {
    const v = valor.trim() ? lerValor(valor) : null;
    if (valor.trim() && v === null) return setErro("Valor inválido. Use, por exemplo, 49,90.");
    const d = dia.trim() ? Number(dia) : null;
    if (d !== null && (!Number.isInteger(d) || d < 1 || d > 31)) return setErro("O dia vai de 1 a 31.");
    void executar(async () => {
      await atualizarFixo(x.fixo.id, { nome: nome.trim() || x.fixo.nome, valor_previsto: v, dia_previsto: d });
      setSalvo(true);
    });
  }

  function tirarChave(chave: string) {
    const ultima = x.fixo.chaves.length === 1 && x.fixo.valor_previsto == null;
    Alert.alert(
      ultima ? "Apagar este gasto fixo?" : "Tirar esta forma de reconhecer?",
      ultima
        ? "Era a única forma de reconhecer este gasto. As transações continuam no app, só deixam de contar como gasto fixo."
        : `As transações com ${descreverChave(chave)} deixam de contar em ${x.fixo.nome}.`,
      [
        { text: "Cancelar", style: "cancel" },
        {
          text: ultima ? "Apagar" : "Tirar",
          style: "destructive",
          onPress: () =>
            void executar(async () => {
              const r = await tirarDoFixo(x.fixo, chave);
              if (r === "apagado") router.back();
            }),
        },
      ],
    );
  }

  function naoEFixo() {
    Alert.alert("Não é gasto fixo?", "Ele sai da lista e não volta a ser sugerido. Dá para desfazer em Gastos fixos, no fim da tela.", [
      { text: "Cancelar", style: "cancel" },
      {
        text: "Confirmar",
        style: "destructive",
        onPress: () =>
          void executar(async () => {
            await atualizarFixo(x.fixo.id, { status: "ignorado" });
            router.back();
          }),
      },
    ]);
  }

  return (
    <Tela bordas={[]}>
      <Stack.Screen options={{ title: x.fixo.nome, headerShown: true }} />

      <Texto sec tamanho={14}>Por mês</Texto>
      <Texto forte tamanho={32}>{dinheiro(x.valorMensal)}</Texto>
      <Texto sec tamanho={13} estilo={{ marginBottom: 6 }}>
        {x.fixo.valor_previsto != null
          ? "Valor informado por você"
          : mesesComValor
            ? `Média de ${mesesComValor} ${mesesComValor === 1 ? "mês" : "meses"}`
            : "Valor deste mês"}
      </Texto>
      <Texto tamanho={14} cor={s.cor} estilo={{ marginBottom: 16 }}>{s.texto}</Texto>

      {erro ? <Aviso>{erro}</Aviso> : null}
      {salvo ? <Aviso tipo="ok">Salvo.</Aviso> : null}

      {x.variacao !== null ? (
        <Aviso tipo="info">
          Este mês veio {dinheiro(x.esteMes)}, {Math.abs(x.variacao)}% {x.variacao > 0 ? "acima" : "abaixo"} da média ({dinheiro(x.media)}).
        </Aviso>
      ) : null}

      <Secao titulo="Últimos meses" />
      <Cartao>
        <BarrasMeses pontos={x.porMes} altura={80} />
        {oculto ? <Texto sec tamanho={12} estilo={{ marginTop: 8 }}>valores ocultos</Texto> : null}
      </Cartao>

      <Secao titulo="Ajustes" />
      <Cartao>
        <Campo rotulo="Nome" value={nome} onChangeText={setNome} autoCapitalize="sentences" />
        <Campo
          rotulo="Valor por mês (opcional)"
          value={valor}
          onChangeText={setValor}
          mascara="dinheiro"
          secureTextEntry={oculto && !!valor} // olho fechado: o valor já preenchido não aparece
          placeholder={!oculto && x.media > 0 ? x.media.toFixed(2).replace(".", ",") : "Ex.: 49,90"}
          ajuda="Vazio: usa a média dos últimos meses. Preencha se o valor mudou ou se a cobrança varia."
        />
        <Campo
          rotulo="Dia do pagamento (opcional)"
          value={dia}
          onChangeText={setDia}
          keyboardType="number-pad"
          placeholder={x.dia ? String(x.dia) : "Ex.: 10"}
          ajuda="Vazio: usa o dia em que costuma cair. Serve para avisar quando ainda não apareceu."
        />
        <Botao titulo="Salvar" onPress={salvar} carregando={ocupado} />
      </Cartao>

      <Secao titulo="Reconhecido por" />
      <Cartao estilo={{ paddingVertical: 8 }}>
        {x.fixo.chaves.map((k) => (
          <Linha key={k} estilo={{ paddingVertical: 8 }}>
            <Ionicons name={k.startsWith(PREFIXO_DOC) ? "card-outline" : "pricetag-outline"} size={16} color={c.textoSec} />
            <Texto tamanho={14} estilo={{ flex: 1 }}>{k.startsWith(PREFIXO_DOC) ? descreverChave(k) : k}</Texto>
            <Pressable onPress={() => tirarChave(k)} hitSlop={10}>
              <Ionicons name="close-circle-outline" size={20} color={c.textoSec} />
            </Pressable>
          </Linha>
        ))}
        <Texto sec tamanho={12} estilo={{ marginTop: 4, marginBottom: 6 }}>
          Toda saída com essa descrição (ou para esse CPF/CNPJ) entra aqui, inclusive as próximas. Se o nome da cobrança mudar, abra a transação nova e toque em “Juntar”.
        </Texto>
        {docSugerido ? (
          <Botao
            titulo={`Reconhecer também pelo ${descreverChave(docSugerido)}`}
            tipo="secundario"
            carregando={ocupado}
            onPress={() => void executar(async () => void (await juntarAoFixo(x.fixo, docSugerido)))}
          />
        ) : null}
      </Cartao>

      <Secao titulo="Pagamentos" />
      <Cartao estilo={{ paddingVertical: 6 }}>
        {x.transacoes.length ? (
          x.transacoes.slice(0, 15).map((t) => <LinhaTransacao key={t.id} t={t} />)
        ) : (
          <Vazio>Nenhum pagamento nos últimos meses.</Vazio>
        )}
      </Cartao>

      <View style={{ height: 4 }} />
      <Botao titulo="Não é gasto fixo" tipo="perigo" onPress={naoEFixo} desativado={ocupado} />
    </Tela>
  );
}
