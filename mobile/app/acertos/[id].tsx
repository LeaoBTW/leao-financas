// Um acerto: quanto falta, pagamentos já feitos e "Recebi/Paguei" com três opções:
// vincular a uma transação do banco, criar lançamento manual ou só registrar. Aceita pagamento em partes.
import { useState } from "react";
import { Alert, Pressable, View } from "react-native";
import { router, Stack, useLocalSearchParams } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { usePrivacidade } from "@/contexto/Privacidade";
import { contasVisiveis, useAtualizarTransacoes, useContas, useRecarregar } from "@/dados/consultas";
import {
  arquivarAcerto,
  candidatasPara,
  diaLocal,
  lancarPagamentoManual,
  excluirAcerto,
  excluirPagamento,
  type PagamentoAcerto,
  registrarPagamento,
  salvarAcerto,
  useAcertos,
  useTransacoesVinculaveis,
} from "@/dados/acertos";
import { dataHora, diaMes, lerValor } from "@/lib/formatar";
import { formatarDocumento } from "@/lib/documentos";
import { BotaoCopiar } from "@/componentes/BotaoCopiar";
import { FormAcerto } from "@/componentes/FormAcerto";
import { ComDica } from "@/componentes/Dica";
import { Aviso, Botao, Campo, Carregando, Cartao, Chip, Linha, Secao, Tela, Texto, Vazio } from "@/componentes/ui";
import { useCores } from "@/tema";

type Opcao = "banco" | "manual" | "registro";
const dia = (iso: string) => diaMes(`${iso}T12:00:00`);
const hojeIso = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
const FORMAS: Record<PagamentoAcerto["forma"], string> = { banco: "Transação do banco", manual: "Lançamento manual", registro: "Só registrado" };

export default function DetalheAcerto() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const c = useCores();
  const { dinheiro, oculto } = usePrivacidade();
  const recarregar = useRecarregar();
  const atualizarTransacoes = useAtualizarTransacoes();
  const acertos = useAcertos();
  const { transacoes, carregando: carregandoTx } = useTransacoesVinculaveis(acertos.data);
  const contas = useContas();
  const manuais = contasVisiveis(contas.data).filter((x) => x.manual && x.tipo === "BANK");

  const [editando, setEditando] = useState(false);
  const [baixando, setBaixando] = useState(false);
  const [valorTexto, setValorTexto] = useState("");
  const [opcao, setOpcao] = useState<Opcao | null>(null);
  const [conta, setConta] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  const a = (acertos.data ?? []).find((x) => x.id === id);
  if (acertos.isLoading) return <Carregando />;
  if (!a) {
    return (
      <Tela bordas={[]}>
        <Stack.Screen options={{ title: "Acerto", headerShown: true }} />
        <Aviso>Este item não existe mais.</Aviso>
      </Tela>
    );
  }
  const acerto = a;
  const receber = acerto.tipo === "receber";
  const verbo = receber ? "Recebi" : "Paguei";
  const valorBaixa = lerValor(valorTexto) ?? 0;
  const parcial = valorBaixa > 0 && valorBaixa < acerto.saldo - 0.005;

  async function executar(acao: () => Promise<void>, depois: () => Promise<unknown> = () => recarregar("acertos")) {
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

  function abrirBaixa() {
    // Com os valores ocultos, o campo fica vazio (vazio = tudo o que falta).
    setValorTexto(oculto ? "" : acerto.saldo.toFixed(2).replace(".", ","));
    setOpcao(null);
    setConta(manuais[0]?.id ?? null);
    setBaixando(true);
  }

  function validarValor(): number | null {
    const v = valorTexto.trim() ? lerValor(valorTexto) : acerto.saldo;
    if (!v) {
      setErro("Valor inválido.");
      return null;
    }
    if (v > acerto.saldo + 0.005) {
      setErro(`O valor passa do que falta (${dinheiro(acerto.saldo)}).`);
      return null;
    }
    return v;
  }

  function vincular(txId: string, txValor: number, txData: string) {
    const v = validarValor();
    if (!v) return;
    void executar(async () => {
      // A data do pagamento é a da transação do banco, não a de hoje.
      await registrarPagamento({ acertoId: acerto.id, valor: Math.min(v, txValor), data: diaLocal(txData), forma: "banco", transactionId: txId });
      setBaixando(false);
    });
  }

  function lancarManual() {
    const v = validarValor();
    if (!v || !conta) return;
    let txId = "";
    void executar(
      async () => {
        txId = await lancarPagamentoManual(acerto, v, conta);
        setBaixando(false);
      },
      // O saldo da conta manual vem da soma das transações: recarrega as contas também.
      () => Promise.all([recarregar("acertos", "contas"), txId ? atualizarTransacoes([txId]) : Promise.resolve()]),
    );
  }

  function soRegistrar() {
    const v = validarValor();
    if (!v) return;
    void executar(async () => {
      await registrarPagamento({ acertoId: acerto.id, valor: v, data: hojeIso(), forma: "registro" });
      setBaixando(false);
    });
  }

  function removerPagamento(p: PagamentoAcerto) {
    Alert.alert(
      "Desfazer este pagamento?",
      p.forma === "manual"
        ? "O valor volta a ficar em aberto. O lançamento manual criado continua nas transações; apague por lá se quiser."
        : "O valor volta a ficar em aberto.",
      [
        { text: "Cancelar", style: "cancel" },
        { text: "Desfazer", style: "destructive", onPress: () => void executar(() => excluirPagamento(p.id)) },
      ],
    );
  }

  function excluir() {
    Alert.alert("Excluir este item?", "Some da lista, com o histórico de pagamentos. Transações do banco e lançamentos não são apagados.", [
      { text: "Cancelar", style: "cancel" },
      {
        text: "Excluir",
        style: "destructive",
        onPress: () =>
          void executar(async () => {
            await excluirAcerto(acerto.id);
            router.back();
          }),
      },
    ]);
  }

  const candidatas = candidatasPara(acerto, transacoes);

  return (
    <Tela bordas={[]}>
      <Stack.Screen options={{ title: receber ? "A receber" : "A pagar", headerShown: true }} />

      <Texto sec tamanho={14}>{receber ? "Te deve" : "Você deve a"}</Texto>
      <Texto forte tamanho={22}>{acerto.pessoa}</Texto>
      {acerto.descricao ? <Texto tamanho={15} estilo={{ marginTop: 2 }}>{acerto.descricao}</Texto> : null}

      <Cartao estilo={{ marginTop: 14 }}>
        <Linha estilo={{ alignItems: "flex-start" }}>
          <View style={{ flex: 1 }}>
            <Texto sec tamanho={12}>{acerto.aberto ? "Falta" : acerto.quitado ? "Quitado" : "Arquivado"}</Texto>
            <Texto forte tamanho={24} cor={acerto.aberto && receber ? c.entrada : undefined}>{dinheiro(acerto.aberto ? acerto.saldo : acerto.valor)}</Texto>
          </View>
          <View style={{ flex: 1 }}>
            <Texto sec tamanho={12}>Valor total</Texto>
            <Texto forte tamanho={17}>{dinheiro(acerto.valor)}</Texto>
            {acerto.pago > 0 ? <Texto sec tamanho={12}>{receber ? "recebido" : "pago"} {dinheiro(acerto.pago)}</Texto> : null}
          </View>
        </Linha>
        <Linha estilo={{ marginTop: 8 }}>
          <Texto sec tamanho={12} estilo={{ flex: 1 }}>
            {[`Desde ${dia(acerto.data)}`, acerto.vencimento ? `${acerto.atrasado ? "atrasado desde" : "combinado para"} ${dia(acerto.vencimento)}` : null, acerto.documento ? formatarDocumento(acerto.documento) : null]
              .filter(Boolean)
              .join(" · ")}
          </Texto>
          {/* CPF/CNPJ da pessoa: copiar para usar como chave Pix. */}
          {acerto.documento && !acerto.documento.includes("*") ? <BotaoCopiar texto={acerto.documento.replace(/\D/g, "") || acerto.documento} /> : null}
        </Linha>
      </Cartao>

      {erro ? <Aviso>{erro}</Aviso> : null}

      {acerto.aberto && !baixando && !editando ? <Botao titulo={verbo} onPress={abrirBaixa} /> : null}

      {baixando ? (
        <Cartao>
          <Texto forte estilo={{ marginBottom: 8 }}>{verbo}</Texto>
          <Campo
            rotulo="Quanto"
            value={valorTexto}
            onChangeText={setValorTexto}
            mascara="dinheiro"
            ajuda={parcial ? `Pagamento em parte: continuam faltando ${dinheiro(acerto.saldo - valorBaixa)}.` : "Diminua o valor se foi só uma parte."}
          />
          <ComDica
            estilo={{ marginBottom: 8 }}
            dica={
              receber
                ? "Se o dinheiro caiu no banco (Pix, TED), vincule à transação: ela já entrou sozinha, e criar um lançamento contaria duas vezes. Lançamento manual é para dinheiro vivo. \"Só registrar\" marca como recebido sem mexer nas transações."
                : "Se você pagou pelo banco (Pix, TED), vincule à transação: ela já saiu sozinha, e criar um lançamento contaria duas vezes. Lançamento manual é para dinheiro vivo. \"Só registrar\" marca como pago sem mexer nas transações."
            }
          >
            <Texto sec tamanho={13}>Como foi?</Texto>
          </ComDica>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, marginBottom: 10 }}>
            <Chip rotulo="Pelo banco" ativo={opcao === "banco"} onPress={() => setOpcao("banco")} />
            <Chip rotulo="Em dinheiro (lançamento manual)" ativo={opcao === "manual"} onPress={() => setOpcao("manual")} />
            <Chip rotulo="Só registrar" ativo={opcao === "registro"} onPress={() => setOpcao("registro")} />
          </View>

          {opcao === "banco" ? (
            <View>
              <Texto sec tamanho={12} estilo={{ marginBottom: 4 }}>
                Toque na transação. As mais prováveis (mesmo valor, mesma pessoa) vêm primeiro.
              </Texto>
              {candidatas.map((t) => {
                const outro = t.sentido === "entrada" ? t.pagador_nome : t.recebedor_nome;
                return (
                  <Pressable key={t.id} onPress={() => vincular(t.id, Number(t.valor), t.data)} disabled={ocupado}>
                    <Linha estilo={{ paddingVertical: 8, borderTopWidth: 1, borderTopColor: c.borda }}>
                      <View style={{ flex: 1 }}>
                        <Texto tamanho={14} linhas={1}>{outro || t.descricao || "Sem descrição"}</Texto>
                        <Texto sec tamanho={12} linhas={1}>
                          {dataHora(t.data)} · {[t.banco, t.conta_nome].filter(Boolean).join(" ")}
                        </Texto>
                      </View>
                      <Texto forte tamanho={14} cor={Math.abs(Number(t.valor) - acerto.saldo) < 0.01 ? c.entrada : undefined}>
                        {dinheiro(t.valor)}
                      </Texto>
                    </Linha>
                  </Pressable>
                );
              })}
              {!candidatas.length ? <Vazio>{carregandoTx ? "Carregando…" : "Nenhuma transação do banco desde a data do item."}</Vazio> : null}
            </View>
          ) : null}

          {opcao === "manual" ? (
            manuais.length ? (
              <View>
                <Texto sec tamanho={12} estilo={{ marginBottom: 6 }}>Em qual conta manual?</Texto>
                <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, marginBottom: 6 }}>
                  {manuais.map((m) => (
                    <Chip key={m.id} rotulo={m.nome ?? "Conta"} ativo={conta === m.id} onPress={() => setConta(m.id)} />
                  ))}
                </View>
                <Botao titulo="Criar lançamento e marcar" onPress={lancarManual} carregando={ocupado} desativado={!conta} />
              </View>
            ) : (
              <View>
                <Texto sec tamanho={13}>Você não tem conta manual (ex.: "Dinheiro"). Crie uma para lançar.</Texto>
                <Botao titulo="Criar conta manual" tipo="secundario" onPress={() => router.push("/gerenciar/contas")} />
              </View>
            )
          ) : null}

          {opcao === "registro" ? <Botao titulo={`Marcar como ${receber ? "recebido" : "pago"}`} onPress={soRegistrar} carregando={ocupado} /> : null}

          <Botao titulo="Cancelar" tipo="secundario" onPress={() => setBaixando(false)} />
        </Cartao>
      ) : null}

      {acerto.acertos_pagamentos.length ? (
        <>
          <Secao titulo={receber ? "Recebimentos" : "Pagamentos"} />
          <Cartao estilo={{ paddingVertical: 4 }}>
            {acerto.acertos_pagamentos.map((p: PagamentoAcerto) => (
              <Linha key={p.id} estilo={{ paddingVertical: 9 }}>
                <Pressable
                  style={{ flex: 1 }}
                  disabled={!p.transaction_id}
                  onPress={() => p.transaction_id && router.push(`/transacao/${encodeURIComponent(p.transaction_id)}`)}
                >
                  <Texto tamanho={14}>{dinheiro(p.valor)}</Texto>
                  <Texto sec tamanho={12}>
                    {dia(p.data)} · {FORMAS[p.forma]}
                    {p.transaction_id ? " · ver" : ""}
                  </Texto>
                </Pressable>
                <Pressable onPress={() => removerPagamento(p)} hitSlop={10}>
                  <Ionicons name="close-circle-outline" size={20} color={c.textoSec} />
                </Pressable>
              </Linha>
            ))}
          </Cartao>
        </>
      ) : null}

      {editando ? (
        <Cartao>
          <FormAcerto
            tipo={acerto.tipo}
            inicial={acerto}
            aoCancelar={() => setEditando(false)}
            aoSalvar={async (d) => {
              await salvarAcerto(d, acerto.id);
              setEditando(false);
              await recarregar("acertos");
            }}
          />
        </Cartao>
      ) : (
        <>
          <Botao titulo="Editar" tipo="secundario" onPress={() => setEditando(true)} />
          {!acerto.quitado ? (
            <Botao
              titulo={acerto.arquivado ? "Reabrir" : "Arquivar sem receber o resto"}
              tipo="secundario"
              onPress={() => void executar(() => arquivarAcerto(acerto.id, !acerto.arquivado))}
            />
          ) : null}
          <Botao titulo="Excluir" tipo="perigo" onPress={excluir} />
        </>
      )}
    </Tela>
  );
}
