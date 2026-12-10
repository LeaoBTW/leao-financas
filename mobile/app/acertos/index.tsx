// A receber e a pagar: abas no topo, total em aberto, lista e cadastro de novos acertos.
import { useState } from "react";
import { Pressable, ScrollView, View } from "react-native";
import { router, Stack, useLocalSearchParams } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { usePrivacidade } from "@/contexto/Privacidade";
import { useRecarregar } from "@/dados/consultas";
import { type Acerto, salvarAcerto, type TipoAcerto, totalAberto, useAcertos } from "@/dados/acertos";
import { diaMes } from "@/lib/formatar";
import { FormAcerto } from "@/componentes/FormAcerto";
import { Aviso, Botao, Cartao, Linha, Texto, Vazio } from "@/componentes/ui";
import { useCores } from "@/tema";

const NOMES: Record<TipoAcerto, string> = { receber: "A receber", pagar: "A pagar" };
const dia = (iso: string) => diaMes(`${iso}T12:00:00`);

function LinhaAcerto({ a }: { a: Acerto }) {
  const c = useCores();
  const { dinheiro } = usePrivacidade();
  const sub = [
    a.descricao,
    a.quitado ? `Quitado` : a.arquivado ? "Arquivado" : null,
    a.aberto && a.vencimento ? `${a.atrasado ? "Atrasado desde" : "Combinado para"} ${dia(a.vencimento)}` : null,
    a.aberto && a.pago > 0 ? `já ${a.tipo === "receber" ? "recebeu" : "pagou"} ${dinheiro(a.pago)}` : null,
  ].filter(Boolean);
  return (
    <Pressable onPress={() => router.push(`/acertos/${a.id}`)}>
      <Linha estilo={{ paddingVertical: 10 }}>
        <View style={{ flex: 1, opacity: a.aberto ? 1 : 0.6 }}>
          <Texto tamanho={15} linhas={1}>{a.pessoa}</Texto>
          <Texto sec tamanho={12} linhas={1} cor={a.atrasado ? c.alerta : undefined}>
            {sub.length ? sub.join(" · ") : dia(a.data)}
          </Texto>
        </View>
        <View style={{ alignItems: "flex-end" }}>
          <Texto forte tamanho={15} cor={a.aberto ? (a.tipo === "receber" ? c.entrada : undefined) : c.textoSec}>
            {dinheiro(a.aberto ? a.saldo : a.valor)}
          </Texto>
          {a.aberto && a.pago > 0 ? <Texto sec tamanho={11}>de {dinheiro(a.valor)}</Texto> : null}
        </View>
      </Linha>
    </Pressable>
  );
}

export default function Acertos() {
  const c = useCores();
  const { dinheiro } = usePrivacidade();
  const recarregar = useRecarregar();
  const params = useLocalSearchParams<{ tipo?: string }>();
  const [tipo, setTipo] = useState<TipoAcerto>(params.tipo === "pagar" ? "pagar" : "receber");
  const [criando, setCriando] = useState(false);
  const [verEncerrados, setVerEncerrados] = useState(false);
  const acertos = useAcertos();

  const daAba = (acertos.data ?? []).filter((a) => a.tipo === tipo);
  const abertos = daAba
    .filter((a) => a.aberto)
    .sort((x, y) => Number(y.atrasado) - Number(x.atrasado) || (x.vencimento ?? "9").localeCompare(y.vencimento ?? "9") || (x.data < y.data ? 1 : -1));
  const encerrados = daAba.filter((a) => !a.aberto);
  const { total, pessoas } = totalAberto(acertos.data, tipo);

  return (
    <View style={{ flex: 1, backgroundColor: c.fundo }}>
      <Stack.Screen options={{ title: "A receber e a pagar", headerShown: true }} />

      <View style={{ flexDirection: "row", borderBottomWidth: 1, borderBottomColor: c.borda, paddingHorizontal: 8 }}>
        {(["receber", "pagar"] as TipoAcerto[]).map((k) => {
          const ativo = k === tipo;
          return (
            <Pressable
              key={k}
              onPress={() => {
                setTipo(k);
                setCriando(false);
              }}
              style={{ paddingHorizontal: 12, paddingTop: 8 }}
            >
              <Texto tamanho={16} forte={ativo} cor={ativo ? c.texto : c.textoSec}>{NOMES[k]}</Texto>
              <View style={{ height: 3, marginTop: 12, borderRadius: 2, backgroundColor: ativo ? c.primaria : "transparent" }} />
            </Pressable>
          );
        })}
      </View>

      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 40 }} keyboardShouldPersistTaps="handled">
        <Texto sec tamanho={13}>{tipo === "receber" ? "Te devem" : "Você deve"}</Texto>
        <Texto forte tamanho={30} cor={tipo === "receber" && total > 0 ? c.entrada : undefined}>{dinheiro(total)}</Texto>
        <Texto sec tamanho={13} estilo={{ marginBottom: 14 }}>
          {pessoas === 0 ? "Nada em aberto" : pessoas === 1 ? "1 pessoa" : `${pessoas} pessoas`}
        </Texto>

        {acertos.error ? <Aviso>{(acertos.error as Error).message}</Aviso> : null}

        {criando ? (
          <Cartao>
            <Texto forte estilo={{ marginBottom: 10 }}>{tipo === "receber" ? "Novo valor a receber" : "Novo valor a pagar"}</Texto>
            <FormAcerto
              tipo={tipo}
              aoCancelar={() => setCriando(false)}
              aoSalvar={async (d) => {
                await salvarAcerto(d);
                setCriando(false);
                await recarregar("acertos");
              }}
            />
          </Cartao>
        ) : (
          <Botao titulo={tipo === "receber" ? "Adicionar valor a receber" : "Adicionar valor a pagar"} onPress={() => setCriando(true)} />
        )}

        <View style={{ height: 12 }} />
        <Cartao estilo={{ paddingVertical: 4 }}>
          {abertos.length ? abertos.map((a) => <LinhaAcerto key={a.id} a={a} />) : (
            <Vazio>{acertos.isLoading ? "Carregando…" : tipo === "receber" ? "Ninguém te deve nada." : "Você não deve nada a ninguém."}</Vazio>
          )}
        </Cartao>

        {encerrados.length ? (
          <>
            <Pressable onPress={() => setVerEncerrados((v) => !v)} hitSlop={8} style={{ paddingVertical: 8 }}>
              <Linha estilo={{ gap: 6 }}>
                <Ionicons name={verEncerrados ? "chevron-down" : "chevron-forward"} size={16} color={c.textoSec} />
                <Texto sec tamanho={13}>Quitados e arquivados ({encerrados.length})</Texto>
              </Linha>
            </Pressable>
            {verEncerrados ? (
              <Cartao estilo={{ paddingVertical: 4 }}>
                {encerrados.map((a) => (
                  <LinhaAcerto key={a.id} a={a} />
                ))}
              </Cartao>
            ) : null}
          </>
        ) : null}
      </ScrollView>
    </View>
  );
}
