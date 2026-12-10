// Detalhe da transação: dados completos, trocar categoria (e criar regra),
// marcar como transferência entre suas contas, gasto fixo, editar ou excluir lançamento manual.
import { useState } from "react";
import { Alert, Pressable, View } from "react-native";
import { router, Stack, useLocalSearchParams } from "expo-router";
import { useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/lib/supabase";
import { usePrivacidade } from "@/contexto/Privacidade";
import {
  nomeDaCategoria,
  type Transacao,
  useAtualizarTransacoes,
  useRecarregar,
  useTransacao,
} from "@/dados/consultas";
import {
  chaveDocumento,
  chaveFixo,
  descreverChave,
  decidirFixo,
  juntarAoFixo,
  nomeBonito,
  tirarDoFixo,
  useFixoDaTransacao,
  useGastosFixos,
} from "@/dados/fixos";
import { PartesDoPagamento } from "@/componentes/DadosPagamento";
import { ComprovantesDaTransacao } from "@/componentes/ComprovantesDaTransacao";
import { AnotacaoETags } from "@/componentes/AnotacaoETags";
import { useComprovantesDaTransacao } from "@/dados/comprovantes";
import { apagarComprovantes } from "@/lib/comprovantes";
import { chaveDaTransacao, SeletorCategoria } from "@/componentes/SeletorCategoria";
import { camposDaRegra, type Criterio, CriterioRegra, criterioSugerido, criterioValido } from "@/componentes/CriterioRegra";
import { estabelecimentoReal } from "@/lib/estabelecimento";
import { dataHora } from "@/lib/formatar";
import { BotaoCopiar } from "@/componentes/BotaoCopiar";
import { ComDica, DICA_CATEGORIA, SecaoComDica } from "@/componentes/Dica";
import { Aviso, Botao, Carregando, Cartao, Chip, Linha, Secao, Tela, Texto } from "@/componentes/ui";
import { useCores } from "@/tema";
import { AlvoTour } from "@/contexto/Tour";

const FORMAS: Record<string, string> = {
  cartao_credito: "Cartão de crédito",
  pix: "Pix",
  transferencia: "Transferência",
  boleto: "Boleto",
  debito: "Cartão de débito",
  saque: "Saque",
  tarifa: "Tarifa",
  outro: "Outro",
};

function sugestaoRegra(t: Transacao): string {
  const loja = estabelecimentoReal(t.descricao, t.estabelecimento);
  if (loja) return loja.slice(0, 40);
  return (t.descricao ?? "")
    .replace(/^(pix (enviado|recebido)|compra( no)? (d[eé]bito|cr[eé]dito)|pagamento( efetuado)?|transfer[eê]ncia (enviada|recebida))\s*-?\s*/i, "")
    .split(/\s{2,}/)[0]
    .trim()
    .slice(0, 40);
}

function Info({ rotulo, valor }: { rotulo: string; valor: string | null | undefined }) {
  if (!valor) return null;
  return (
    <Linha estilo={{ justifyContent: "space-between", paddingVertical: 6, alignItems: "flex-start" }}>
      <Texto sec tamanho={14}>{rotulo}</Texto>
      <Texto tamanho={14} estilo={{ flex: 1, textAlign: "right", marginLeft: 16 }}>{valor}</Texto>
    </Linha>
  );
}

export default function DetalheTransacao() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const c = useCores();
  const { dinheiro, oculto } = usePrivacidade();
  const recarregar = useRecarregar();
  const atualizarTransacoes = useAtualizarTransacoes();
  const consulta = useTransacao(id);
  const fixos = useGastosFixos();
  const fixoDe = useFixoDaTransacao();
  const comprovantes = useComprovantesDaTransacao(id);
  const qc = useQueryClient();
  const [juntando, setJuntando] = useState(false);
  const [fixoPorDoc, setFixoPorDoc] = useState(false);
  const [regraPara, setRegraPara] = useState<{ categoria: string | null; pluggy: string | null; nome: string; criterio: Criterio } | null>(null);
  const [verPluggy, setVerPluggy] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  const t = consulta.data;
  if (consulta.isLoading) return <Carregando />;
  if (!t) {
    return (
      <Tela bordas={[]}>
        <Stack.Screen options={{ title: "Transação", headerShown: true }} />
        <Aviso>Transação não encontrada. Ela pode ter sido removida na última sincronização.</Aviso>
      </Tela>
    );
  }
  const tx = t;
  // Para as regras: o outro lado da transação (quem recebeu, se você pagou; quem pagou, se recebeu).
  const sugestoes = {
    documento: tx.sentido === "saida" ? tx.recebedor_documento : tx.pagador_documento,
    nome: tx.sentido === "saida" ? tx.recebedor_nome : tx.pagador_nome,
    descricao: tx.descricao,
    trecho: sugestaoRegra(tx),
  };
  const criterioInicial = () => criterioSugerido(sugestoes, tx.sentido);

  /** Faz a ação e depois atualiza só o que ela mudou (por padrão, só esta transação). */
  async function executar(acao: () => Promise<void>, depois: () => Promise<unknown> = () => atualizarTransacoes([tx.id])) {
    setErro(null);
    setOcupado(true);
    try {
      await acao();
      await depois();
    } catch (e) {
      setErro(e instanceof Error ? e.message : String(e));
    } finally {
      setOcupado(false);
    }
  }

  async function atualizar(campos: Record<string, unknown>) {
    const { error } = await supabase().from("transactions").update(campos).eq("id", tx.id);
    if (error) throw new Error(error.message);
  }

  // Compra parcelada (ex.: 2/6): a categoria pode valer só para esta parcela ou para a compra inteira.
  const parcelada = tx.sentido === "saida" && (tx.total_parcelas ?? 0) >= 2;

  interface Destino {
    categoria: string | null;
    pluggy: string | null;
    nome: string;
  }

  function soEsta(d: Destino) {
    void executar(async () => {
      await atualizar({ categoria_propria_id: d.categoria, pluggy_categoria_manual_id: d.pluggy, categoria_manual: true });
      setRegraPara({ categoria: d.categoria, pluggy: d.pluggy, nome: d.nome, criterio: criterioInicial() });
    });
  }

  /** Todas as parcelas desta compra (as que já vieram e as próximas), sem mexer em outras compras na mesma loja. */
  function compraInteira(d: Destino | null) {
    let alteradas: string[] = [];
    void executar(
      async () => {
        const { data, error } = await supabase().rpc("categorizar_compra", {
          p_transacao: tx.id,
          p_categoria: d?.categoria ?? null,
          p_pluggy: d?.categoria ? null : d?.pluggy ?? null,
        });
        if (error) throw new Error(error.message.includes("categorizar_compra") ? "Atualize o servidor (INSTALAR-BACKEND.bat) para usar esta opção." : error.message);
        alteradas = ((data ?? []) as string[]).map(String);
      },
      () => atualizarTransacoes(alteradas.length ? alteradas : [tx.id]),
    );
  }

  function aplicarCategoria(d: Destino) {
    if (!parcelada) return soEsta(d);
    Alert.alert(`Compra em ${tx.total_parcelas} parcelas`, `Usar "${d.nome}" em:`, [
      { text: "Cancelar", style: "cancel" },
      { text: "Só nesta parcela", onPress: () => soEsta(d) },
      { text: "Todas as parcelas", onPress: () => compraInteira(d) },
    ]);
  }

  function criarRegra() {
    if (!regraPara || !criterioValido(regraPara.criterio)) return;
    void executar(async () => {
      const { error } = await supabase()
        .from("category_rules")
        .insert({ ...camposDaRegra(regraPara.criterio), category_id: regraPara.categoria, pluggy_categoria_id: regraPara.pluggy });
      if (error) throw new Error(error.message);
      const { error: e2 } = await supabase().rpc("aplicar_minhas_regras");
      if (e2) throw new Error(e2.message);
      setRegraPara(null);
    }, () => recarregar("regras", "transacoes")); // a regra pode mudar várias transações
  }

  function voltarSoEsta() {
    void executar(async () => {
      await atualizar({ categoria_propria_id: null, pluggy_categoria_manual_id: null, categoria_manual: false });
      const { error } = await supabase().rpc("aplicar_minhas_regras");
      if (error) throw new Error(error.message);
    });
  }

  function voltarAoAutomatico() {
    if (!parcelada) return voltarSoEsta();
    Alert.alert(`Compra em ${tx.total_parcelas} parcelas`, "Voltar para a categoria automática:", [
      { text: "Cancelar", style: "cancel" },
      { text: "Só esta parcela", onPress: voltarSoEsta },
      { text: "Todas as parcelas", onPress: () => compraInteira(null) },
    ]);
  }

  function excluir() {
    const anexos = comprovantes.data ?? [];
    const apagarTransacao = (levarComprovantes: boolean) =>
      void executar(async () => {
        const { error } = await supabase().from("transactions").delete().eq("id", tx.id);
        if (error) throw new Error(error.message);
        // Só depois de a transação sair: se algo falhar antes, o comprovante não se perde.
        // A transação já foi: uma falha nos comprovantes vira aviso, e a tela fecha mesmo assim.
        if (levarComprovantes && anexos.length) {
          await apagarComprovantes(anexos).catch((e) =>
            Alert.alert(
              "Lançamento excluído",
              `Mas os comprovantes não foram apagados (${e instanceof Error ? e.message : String(e)}). Dá para apagar em Ajustes › Comprovantes.`,
            ),
          );
        }
        router.back();
        // O saldo da conta manual vem da soma das transações: recarrega as contas também.
      }, () => Promise.all([atualizarTransacoes([], [tx.id]), recarregar("acertos", "contas"), qc.invalidateQueries({ queryKey: ["comprovantes"] })]));

    if (!anexos.length) {
      Alert.alert("Excluir lançamento?", "Esta ação não pode ser desfeita.", [
        { text: "Cancelar", style: "cancel" },
        { text: "Excluir", style: "destructive", onPress: () => apagarTransacao(false) },
      ]);
      return;
    }
    const um = anexos.length === 1;
    Alert.alert(
      "Excluir lançamento?",
      `${um ? "Ele tem 1 comprovante anexado" : `Ele tem ${anexos.length} comprovantes anexados`}. Apagar ${um ? "o comprovante" : "os comprovantes"} junto? Se manter, ${um ? "ele continua" : "eles continuam"} em Ajustes › Comprovantes.`,
      [
        { text: "Cancelar", style: "cancel" },
        { text: um ? "Manter comprovante" : "Manter comprovantes", onPress: () => apagarTransacao(false) },
        { text: "Apagar tudo", style: "destructive", onPress: () => apagarTransacao(true) },
      ],
    );
  }

  const internoAuto = tx.movimento_interno;
  const fixoAtual = fixoDe(tx);
  const chaveDesc = chaveFixo(tx);
  const chaveDoc = chaveDocumento(tx);
  // Reconhecer o gasto fixo pela descrição (padrão) ou pelo CPF/CNPJ de quem recebe.
  const chave = fixoPorDoc && chaveDoc ? chaveDoc : chaveDesc;
  const chaveDoFixoAtual = fixoAtual && chaveDoc && fixoAtual.chaves.includes(chaveDoc) ? chaveDoc : chaveDesc;
  const outrosFixos = (fixos.data ?? []).filter((f) => f.status === "fixo");
  const podeSerFixo = tx.sentido === "saida" && !tx.interno && !tx.total_parcelas;

  function tirarDosFixos() {
    if (!fixoAtual) return;
    Alert.alert("Tirar dos gastos fixos?", `Todas as transações com ${descreverChave(chaveDoFixoAtual)} deixam de contar em ${fixoAtual.nome}.`, [
      { text: "Cancelar", style: "cancel" },
      { text: "Tirar", style: "destructive", onPress: () => void executar(async () => void (await tirarDoFixo(fixoAtual, chaveDoFixoAtual)), () => recarregar("fixos")) },
    ]);
  }

  return (
    <Tela bordas={[]}>
      <Stack.Screen options={{ title: tx.manual ? "Lançamento manual" : "Transação", headerShown: true }} />

      <Texto sec tamanho={14}>{tx.sentido === "entrada" ? "Entrada" : "Saída"}</Texto>
      <AlvoTour id="transacao.valor" estilo={{ alignSelf: "flex-start" }}>
      <Linha estilo={{ marginBottom: 4 }}>
        <Texto forte tamanho={32} cor={tx.sentido === "entrada" ? c.entrada : undefined}>
          {tx.sentido === "entrada" ? "+" : "−"}
          {dinheiro(tx.valor)}
        </Texto>
        {/* Copia o valor como "1234,56" (pronto para colar no app do banco). Com o olho fechado, não aparece. */}
        {oculto ? null : <BotaoCopiar texto={Number(tx.valor).toFixed(2).replace(".", ",")} />}
      </Linha>
      </AlvoTour>
      <Texto tamanho={16} estilo={{ marginBottom: 16 }}>{tx.descricao || "Sem descrição"}</Texto>

      {erro ? <Aviso>{erro}</Aviso> : null}

      <Cartao>
        <Info rotulo="Quando" valor={dataHora(tx.data)} />
        <Info rotulo="Conta" valor={[tx.banco, tx.conta_nome].filter(Boolean).join(" · ")} />
        <Info rotulo="Forma" valor={tx.forma_pagamento ? FORMAS[tx.forma_pagamento] ?? tx.forma_pagamento : null} />
        <Info rotulo="Estabelecimento" valor={estabelecimentoReal(tx.descricao, tx.estabelecimento)} />
        <Info
          rotulo="Parcela"
          valor={tx.total_parcelas ? `${tx.parcela_atual} de ${tx.total_parcelas}${tx.valor_total_compra ? ` · total ${dinheiro(tx.valor_total_compra)}` : ""}` : null}
        />
        <Info rotulo="Situação" valor={tx.status === "PENDING" ? "Pendente" : tx.manual ? "Lançamento manual" : "Confirmada"} />
        {tx.recorrencia_id ? (
          <Pressable onPress={() => router.push("/gerenciar/recorrencias")}>
            <Linha estilo={{ justifyContent: "space-between", paddingVertical: 6 }}>
              <Texto sec tamanho={14}>Recorrente</Texto>
              <Texto tamanho={14} cor={c.primaria}>Ver regra</Texto>
            </Linha>
          </Pressable>
        ) : null}
      </Cartao>

      <AlvoTour id="transacao.comprovantes">
        <ComprovantesDaTransacao transacao={{ id: tx.id, data: tx.data }} />
      </AlvoTour>

      <AlvoTour id="transacao.anotacao">
        <AnotacaoETags key={tx.id} tx={tx} />
      </AlvoTour>

      <PartesDoPagamento t={tx} />

      <SeletorCategoria
        visivel={verPluggy}
        aoFechar={() => setVerPluggy(false)}
        aoEscolher={(d) => {
          setVerPluggy(false);
          aplicarCategoria(d);
        }}
        selecionada={chaveDaTransacao(tx)}
        titulo="Qual é a categoria?"
      />

      <SecaoComDica titulo="Categoria" dica={DICA_CATEGORIA} />
      <Cartao>
        <AlvoTour id="transacao.categoria">
        <Linha estilo={{ justifyContent: "space-between" }}>
          <View style={{ flex: 1 }}>
            <Texto forte>{nomeDaCategoria(tx)}</Texto>
            <Texto sec tamanho={12}>
              {tx.categoria_manual
                ? tx.categoria_propria_id
                  ? "Escolhida por você"
                  : "Categoria da Pluggy corrigida por você"
                : tx.categoria_propria_id || tx.pluggy_categoria_manual_id
                  ? "Por regra"
                  : "Automática (Pluggy)"}
            </Texto>
          </View>
          {/* A lista completa (suas e da Pluggy, com busca e "+ Criar nova", que avisa das parecidas). */}
          <Pressable onPress={() => setVerPluggy(true)} hitSlop={10}>
            <Texto cor={c.primaria}>Alterar</Texto>
          </Pressable>
        </Linha>
        </AlvoTour>

        {regraPara ? (
          <View style={{ marginTop: 14 }}>
            <Texto forte tamanho={14}>Aplicar sempre?</Texto>
            <Texto sec tamanho={13} estilo={{ marginTop: 4, marginBottom: 10 }}>
              As transações que combinarem com o critério abaixo vão para “{regraPara.nome}”, inclusive as antigas e as próximas.
            </Texto>
            <CriterioRegra
              valor={regraPara.criterio}
              aoMudar={(criterio) => setRegraPara({ ...regraPara, criterio })}
              sugestoes={sugestoes}
            />
            <Botao titulo="Criar regra" onPress={criarRegra} carregando={ocupado} desativado={!criterioValido(regraPara.criterio)} />
            <Botao titulo="Só esta transação" tipo="secundario" onPress={() => setRegraPara(null)} />
          </View>
        ) : null}

        {tx.categoria_manual && !regraPara ? (
          <Botao titulo="Voltar à categoria automática" tipo="secundario" onPress={voltarAoAutomatico} carregando={ocupado} />
        ) : null}
      </Cartao>

      <AlvoTour id="transacao.transferencia">
      {/* Nome e explicação escolhidos pelo dono (08/10). */}
      <ComDica dica="Dinheiro passando entre suas contas e cartões, como pagar a fatura, não conta, para o mesmo gasto não aparecer duas vezes.">
        <Secao titulo="Movimento entre Contas" />
      </ComDica>
      <Cartao>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
          <Chip
            rotulo={`Automático (${internoAuto ? "sim" : "não"})`}
            ativo={tx.movimento_interno_manual === null}
            onPress={() => void executar(() => atualizar({ movimento_interno_manual: null }))}
          />
          <Chip
            rotulo="Sim, é entre minhas contas"
            ativo={tx.movimento_interno_manual === true}
            onPress={() => void executar(() => atualizar({ movimento_interno_manual: true }))}
          />
          <Chip
            rotulo="Não é"
            ativo={tx.movimento_interno_manual === false}
            onPress={() => void executar(() => atualizar({ movimento_interno_manual: false }))}
          />
        </View>
        {tx.par_id ? (
          <Botao titulo="Ver o outro lado da transferência" tipo="secundario" onPress={() => router.push(`/transacao/${encodeURIComponent(tx.par_id!)}`)} />
        ) : null}
      </Cartao>
      </AlvoTour>

      {podeSerFixo ? (
        <>
          <Secao titulo="Gasto fixo" />
          <Cartao>
            {tx.recorrencia_id ? (
              <Texto sec tamanho={13}>Já conta nos gastos fixos pela regra do lançamento recorrente.</Texto>
            ) : fixoAtual ? (
              <>
                <Linha estilo={{ justifyContent: "space-between" }}>
                  <View style={{ flex: 1 }}>
                    <Texto sec tamanho={12}>Faz parte de</Texto>
                    <Texto forte>{fixoAtual.nome}</Texto>
                  </View>
                  <Pressable onPress={() => router.push(`/fixos/${fixoAtual.id}`)} hitSlop={10}>
                    <Texto cor={c.primaria}>Ver</Texto>
                  </Pressable>
                </Linha>
                <Botao titulo="Tirar dos gastos fixos" tipo="secundario" onPress={tirarDosFixos} carregando={ocupado} />
              </>
            ) : chave.length < 3 ? (
              <Texto sec tamanho={13}>A descrição desta transação é curta demais para reconhecer os próximos meses.</Texto>
            ) : (
              <>
                {chaveDoc ? (
                  <>
                    <Texto sec tamanho={12} estilo={{ marginBottom: 6 }}>Reconhecer os próximos meses pela:</Texto>
                    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, marginBottom: 8 }}>
                      <Chip rotulo="Descrição" ativo={!fixoPorDoc} onPress={() => setFixoPorDoc(false)} />
                      <Chip rotulo="CPF/CNPJ de quem recebe" ativo={fixoPorDoc} onPress={() => setFixoPorDoc(true)} />
                    </View>
                  </>
                ) : null}
                <Texto sec tamanho={13} estilo={{ marginBottom: 4 }}>
                  {fixoPorDoc && chaveDoc
                    ? `É algo que você paga todo mês? Esta e as próximas saídas para o ${descreverChave(chaveDoc)} passam a contar como gasto fixo, mesmo que a descrição mude.`
                    : "É algo que você paga todo mês (aluguel, assinatura, conta)? Esta e as próximas com a mesma descrição passam a contar como gasto fixo."}
                </Texto>
                <Botao
                  titulo="Marcar como gasto fixo"
                  onPress={() =>
                    void executar(async () => {
                      const id = await decidirFixo(chave, nomeBonito(tx), "fixo");
                      // Recarrega antes de abrir: a tela do fixo procura ele na lista.
                      await recarregar("fixos");
                      router.push(`/fixos/${id}`);
                    })
                  }
                  carregando={ocupado}
                />
                {outrosFixos.length ? (
                  <>
                    <Botao titulo={juntando ? "Fechar" : "Juntar a um gasto fixo que já existe"} tipo="secundario" onPress={() => setJuntando((v) => !v)} />
                    {juntando ? (
                      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 12 }}>
                        {outrosFixos.map((f) => (
                          <Chip
                            key={f.id}
                            rotulo={f.nome}
                            onPress={() =>
                              void executar(async () => {
                                await juntarAoFixo(f, chave);
                                setJuntando(false);
                              }, () => recarregar("fixos"))
                            }
                          />
                        ))}
                      </View>
                    ) : null}
                  </>
                ) : null}
              </>
            )}
          </Cartao>
        </>
      ) : null}

      {tx.manual ? (
        <>
          <Botao titulo="Editar lançamento" onPress={() => router.push({ pathname: "/gerenciar/lancamento", params: { id: tx.id } })} />
          <Botao titulo="Excluir lançamento" tipo="perigo" onPress={excluir} />
        </>
      ) : null}
    </Tela>
  );
}
