// Gastos fixos: o que você paga todo mês, quanto já foi pago neste mês e o que falta.
import { useState } from "react";
import { Alert, Pressable, RefreshControl, View } from "react-native";
import { router, Stack } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { useSincronizacao } from "@/contexto/Sincronizacao";
import { usePrivacidade } from "@/contexto/Privacidade";
import { apagarFixo, atualizarFixo, type GastoFixo, type ItemFixo, useResumoFixos } from "@/dados/fixos";
import { useRecarregar } from "@/dados/consultas";
import { nomeMes } from "@/lib/formatar";
import { descreverRegra } from "@/componentes/SeletorRecorrencia";
import { situacaoDoFixo } from "@/componentes/Fixos";
import { Aviso, Barra, Botao, Cartao, Linha, Secao, Tela, Texto } from "@/componentes/ui";
import { useCores } from "@/tema";

function LinhaFixo({ x }: { x: ItemFixo }) {
  const c = useCores();
  const { dinheiro } = usePrivacidade();
  const s = situacaoDoFixo(x, c);
  const pago = x.situacao === "pago";
  return (
    <Pressable onPress={() => router.push(`/fixos/${x.fixo.id}`)}>
      <Linha estilo={{ paddingVertical: 9, opacity: x.situacao === "parado" ? 0.6 : 1 }}>
        <View
          style={{
            width: 38,
            height: 38,
            borderRadius: 19,
            alignItems: "center",
            justifyContent: "center",
            backgroundColor: pago ? c.entrada : c.trilho,
          }}
        >
          {pago ? (
            <Ionicons name="checkmark" size={18} color="#FFFFFF" />
          ) : (
            <Texto forte tamanho={14} cor={x.situacao === "atrasado" ? c.alerta : c.textoSec}>
              {x.dia ?? "–"}
            </Texto>
          )}
        </View>
        <View style={{ flex: 1 }}>
          <Texto tamanho={15} linhas={1}>{x.fixo.nome}</Texto>
          <Texto tamanho={12} linhas={1} cor={s.cor}>{s.texto}</Texto>
        </View>
        <View style={{ alignItems: "flex-end" }}>
          <Texto forte tamanho={14}>{dinheiro(pago ? x.esteMes : x.valorMensal)}</Texto>
          {x.variacao !== null ? (
            <Texto tamanho={11} cor={x.variacao > 0 ? c.alerta : c.entrada}>
              {x.variacao > 0 ? "▲" : "▼"} {Math.abs(x.variacao)}% vs média
            </Texto>
          ) : null}
        </View>
      </Linha>
    </Pressable>
  );
}

export default function GastosFixos() {
  const c = useCores();
  const sync = useSincronizacao();
  const recarregar = useRecarregar();
  const { dinheiro } = usePrivacidade();
  const { resumo, carregando, erro } = useResumoFixos();
  const [verIgnorados, setVerIgnorados] = useState(false);
  const hoje = new Date();

  const qtd = resumo.itens.filter((x) => x.situacao !== "parado").length + resumo.recorrentes.length;
  const doMes = resumo.pagoEsteMes + resumo.faltaEsteMes;
  const pctRenda = resumo.rendaMedia > 0 ? Math.round((resumo.totalMensal / resumo.rendaMedia) * 100) : null;
  const vazio = !resumo.itens.length && !resumo.recorrentes.length;

  // "Desfazer" de um "não é fixo": pode ser um fixo completo marcado como "não é" (volta a ser fixo,
  // com nome, valor e dia) ou um descarte da revisão (some e o app pode sugerir de novo).
  function desfazerIgnorado(f: GastoFixo) {
    const fazer = async (acao: () => Promise<void>) => {
      try {
        await acao();
      } catch (e) {
        Alert.alert("Não foi possível desfazer", e instanceof Error ? e.message : String(e));
      } finally {
        await recarregar("fixos");
      }
    };
    Alert.alert(f.nome, "O que fazer com este item?", [
      { text: "Cancelar", style: "cancel" },
      { text: "Deixar o app sugerir de novo", onPress: () => void fazer(() => apagarFixo(f.id)) },
      { text: "Voltar a ser gasto fixo", onPress: () => void fazer(() => atualizarFixo(f.id, { status: "fixo" })) },
    ]);
  }
  return (
    <Tela
      bordas={[]}
      refreshControl={
        <RefreshControl refreshing={sync.sincronizando} onRefresh={() => sync.sincronizar()} colors={[c.primaria]} tintColor={c.primaria} />
      }
    >
      <Stack.Screen
        options={{
          title: "Gastos fixos",
          headerShown: true,
          headerRight: () => (
            <Pressable onPress={() => router.push("/fixos/adicionar")} hitSlop={10}>
              <Ionicons name="add-circle-outline" size={24} color={c.primaria} />
            </Pressable>
          ),
        }}
      />

      {erro ? (
        <Aviso>
          {/gastos_fixos/.test(erro)
            ? "O servidor ainda não tem esta função. Rode o INSTALAR-BACKEND.bat no computador e abra esta tela de novo."
            : erro}
        </Aviso>
      ) : null}

      {!vazio ? (
        <Cartao>
          <Texto sec tamanho={13}>Por mês</Texto>
          <Texto forte tamanho={30} estilo={{ marginTop: 2 }}>{dinheiro(resumo.totalMensal)}</Texto>
          <Texto sec tamanho={13}>
            {qtd === 1 ? "1 gasto" : `${qtd} gastos`}
            {pctRenda !== null ? ` · ${pctRenda}% do que entra por mês` : ""}
          </Texto>
          <View style={{ height: 1, backgroundColor: c.borda, marginVertical: 14 }} />
          <Texto sec tamanho={13} estilo={{ marginBottom: 8 }}>Em {nomeMes(hoje)}</Texto>
          <Barra proporcao={doMes > 0 ? resumo.pagoEsteMes / doMes : 0} cor={c.entrada} altura={8} />
          <Linha estilo={{ marginTop: 10, alignItems: "flex-start" }}>
            <View style={{ flex: 1 }}>
              <Texto sec tamanho={12}>Já pago</Texto>
              <Texto forte tamanho={17} cor={c.entrada}>{dinheiro(resumo.pagoEsteMes)}</Texto>
            </View>
            <View style={{ flex: 1 }}>
              <Texto sec tamanho={12}>Falta</Texto>
              <Texto forte tamanho={17}>{dinheiro(resumo.faltaEsteMes)}</Texto>
            </View>
          </Linha>
        </Cartao>
      ) : null}

      {resumo.candidatos.length ? (
        <Pressable onPress={() => router.push("/fixos/revisar")}>
          <Cartao estilo={{ borderColor: c.primaria, borderWidth: 1 }}>
            <Linha>
              <Ionicons name="albums-outline" size={26} color={c.primaria} />
              <View style={{ flex: 1 }}>
                <Texto forte>
                  {resumo.candidatos.length === 1
                    ? "1 pagamento parece fixo"
                    : `${resumo.candidatos.length} pagamentos parecem fixos`}
                </Texto>
                <Texto sec tamanho={13}>Arraste para a direita se for, para a esquerda se não for.</Texto>
              </View>
              <Ionicons name="chevron-forward" size={18} color={c.textoSec} />
            </Linha>
          </Cartao>
        </Pressable>
      ) : null}

      {vazio ? (
        <Cartao>
          <Texto forte>O que é gasto fixo?</Texto>
          <Texto sec tamanho={14} estilo={{ marginTop: 6 }}>
            É o que você paga todo mês: aluguel, condomínio, internet, celular, academia, streaming, plano de saúde.
            {"\n\n"}
            {carregando
              ? "Procurando nas suas transações…"
              : resumo.candidatos.length
                ? "O app encontrou alguns candidatos acima. Você também pode marcar qualquer transação como gasto fixo."
                : "Ainda não há candidatos (precisa de pelo menos 2 meses de histórico). Marque uma transação como gasto fixo ou toque em + para escolher."}
          </Texto>
        </Cartao>
      ) : null}

      {resumo.itens.length ? (
        <>
          <Secao titulo="Seus gastos fixos" />
          <Cartao estilo={{ paddingVertical: 6 }}>
            {[...resumo.itens.filter((x) => x.situacao !== "parado"), ...resumo.itens.filter((x) => x.situacao === "parado")].map((x) => (
              <LinhaFixo key={x.fixo.id} x={x} />
            ))}
          </Cartao>
        </>
      ) : null}

      {resumo.recorrentes.length ? (
        <>
          <Secao
            titulo="Lançamentos recorrentes"
            acao={
              <Pressable onPress={() => router.push("/gerenciar/recorrencias")} hitSlop={10}>
                <Texto tamanho={13} cor={c.primaria}>Gerenciar</Texto>
              </Pressable>
            }
          />
          <Cartao estilo={{ paddingVertical: 6 }}>
            {resumo.recorrentes.map((x) => (
              <Linha key={x.r.id} estilo={{ paddingVertical: 9 }}>
                <View
                  style={{ width: 38, height: 38, borderRadius: 19, alignItems: "center", justifyContent: "center", backgroundColor: c.trilho }}
                >
                  <Ionicons name="repeat" size={17} color={c.textoSec} />
                </View>
                <View style={{ flex: 1 }}>
                  <Texto tamanho={15} linhas={1}>{x.r.descricao || "Lançamento recorrente"}</Texto>
                  <Texto sec tamanho={12} linhas={1}>
                    {descreverRegra(x.r)}
                    {x.falta > 0 ? ` · falta ${dinheiro(x.falta)}` : x.esteMes > 0 ? " · pago" : ""}
                  </Texto>
                </View>
                <Texto forte tamanho={14}>{dinheiro(x.valorMensal)}</Texto>
              </Linha>
            ))}
          </Cartao>
        </>
      ) : null}

      <Botao titulo="Adicionar a partir de uma transação" tipo="secundario" onPress={() => router.push("/fixos/adicionar")} />

      {resumo.ignorados.length ? (
        <>
          <Secao
            titulo={`Marcados como não fixos (${resumo.ignorados.length})`}
            acao={
              <Pressable onPress={() => setVerIgnorados((v) => !v)} hitSlop={10}>
                <Texto tamanho={13} cor={c.primaria}>{verIgnorados ? "Esconder" : "Ver"}</Texto>
              </Pressable>
            }
          />
          {verIgnorados ? (
            <Cartao estilo={{ paddingVertical: 6 }}>
              <Texto sec tamanho={12} estilo={{ marginTop: 6, marginBottom: 4 }}>
                Não voltam para a revisão. Toque em Desfazer para voltar a ser fixo ou para o app poder sugerir de novo.
              </Texto>
              {resumo.ignorados.map((f) => (
                <Linha key={f.id} estilo={{ paddingVertical: 8 }}>
                  <Texto tamanho={14} linhas={1} estilo={{ flex: 1 }}>{f.nome}</Texto>
                  <Pressable hitSlop={10} onPress={() => desfazerIgnorado(f)}>
                    <Texto tamanho={13} cor={c.primaria}>Desfazer</Texto>
                  </Pressable>
                </Linha>
              ))}
            </Cartao>
          ) : null}
        </>
      ) : null}

    </Tela>
  );
}
