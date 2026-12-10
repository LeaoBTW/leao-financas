// Carrossel de blocos: um por conta (saldo) e um por cartão (fatura, limite, vencimento).
import type { ReactNode } from "react";
import { Pressable, ScrollView, View } from "react-native";
import { router } from "expo-router";
import type { Conta } from "@/dados/consultas";
import { temFaturaManual } from "@/dados/analises";
import { usePrivacidade } from "@/contexto/Privacidade";
import { diaMes } from "@/lib/formatar";
import { useCores } from "@/tema";
import { Barra, Texto } from "./ui";

const SUBTIPO: Record<string, string> = {
  CHECKING_ACCOUNT: "Conta corrente",
  SAVINGS_ACCOUNT: "Poupança",
  CREDIT_CARD: "Cartão de crédito",
};

function rotuloTipo(c: Conta): string {
  if (c.manual) return c.tipo === "CREDIT" ? "Manual · gasto no mês" : "Manual";
  return SUBTIPO[c.subtipo ?? ""] ?? c.nome_original ?? "Conta";
}

export function CarrosselContas({ contas }: { contas: Conta[] }) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 10, paddingRight: 16 }} style={{ marginHorizontal: -16, paddingLeft: 16, marginBottom: 12 }}>
      {/* Cartão manual com fatura (M7) aparece como os outros cartões: vencimento, em aberto e limite. */}
      {contas.map((c) => (c.tipo === "CREDIT" && (!c.manual || temFaturaManual(c)) ? <BlocoCartao key={c.id} conta={c} /> : <BlocoConta key={c.id} conta={c} />))}
    </ScrollView>
  );
}

function Moldura({ children, onPress }: { children: ReactNode; onPress?: () => void }) {
  const c = useCores();
  return (
    <Pressable
      onPress={onPress}
      style={{
        width: 168,
        minHeight: 112,
        borderRadius: 14,
        padding: 14,
        backgroundColor: c.superficie,
        borderWidth: 1,
        borderColor: c.borda,
        justifyContent: "space-between",
      }}
    >
      {children}
    </Pressable>
  );
}

function BlocoConta({ conta }: { conta: Conta }) {
  const c = useCores();
  const { dinheiro } = usePrivacidade();
  return (
    <Moldura onPress={() => router.push({ pathname: "/transacoes", params: { conta: conta.id } })}>
      <View>
        <Texto forte tamanho={14} linhas={1}>
          {conta.banco ?? conta.nome ?? "Conta"}
        </Texto>
        <Texto sec tamanho={12} linhas={1}>
          {conta.apelido && conta.apelido !== conta.banco ? conta.apelido : rotuloTipo(conta)}
        </Texto>
      </View>
      <Texto forte tamanho={19} cor={Number(conta.saldo ?? 0) < 0 ? c.erro : undefined}>
        {dinheiro(conta.saldo)}
      </Texto>
    </Moldura>
  );
}

export function BlocoCartao({ conta, largo }: { conta: Conta; largo?: boolean }) {
  const { dinheiro, oculto } = usePrivacidade();
  const limite = Number(conta.limite_credito ?? 0);
  const disponivel = Number(conta.limite_disponivel ?? 0);
  const usado = limite > 0 ? (limite - disponivel) / limite : 0;
  const conteudo = (
    <>
      <View>
        <Texto forte tamanho={14} linhas={1}>
          {conta.banco ?? "Cartão"} · {conta.nome}
        </Texto>
        <Texto sec tamanho={12}>
          {conta.vencimento_fatura ? `Vence ${diaMes(conta.vencimento_fatura + "T12:00:00")}` : "Fatura em aberto"}
        </Texto>
      </View>
      <View style={{ marginTop: 8 }}>
        <Texto forte tamanho={19}>
          {dinheiro(conta.saldo)}
        </Texto>
        {/* Sem o limite livre informado pelo banco, a barra apareceria cheia ("R$ 0,00 livres"). */}
        {limite > 0 && conta.limite_disponivel != null ? (
          <View style={{ marginTop: 6 }}>
            <Barra proporcao={usado} />
            <Texto sec tamanho={11} estilo={{ marginTop: 4 }}>
              {oculto ? "Limite oculto" : `${dinheiro(disponivel)} livres de ${dinheiro(limite)}`}
            </Texto>
          </View>
        ) : null}
      </View>
    </>
  );
  if (largo) return <View>{conteudo}</View>;
  return <Moldura onPress={() => router.push("/cartoes")}>{conteudo}</Moldura>;
}
