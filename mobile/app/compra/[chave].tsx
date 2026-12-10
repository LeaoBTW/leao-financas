// Compra parcelada inteira: valor total, categoria e tags da compra (todas as parcelas) e cada parcela
// com a fatura em que cai (vencimento e situação). Tocar numa parcela abre ela ("só esta parcela").
import { useMemo, useState } from "react";
import { Pressable, View } from "react-native";
import { router, Stack, useLocalSearchParams } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { usePrivacidade } from "@/contexto/Privacidade";
import { nomeDaCategoria, type Transacao, useContas, useFaturas, useTransacoesCartao } from "@/dados/consultas";
import { useCompras } from "@/dados/compras";
import { chavesParceladas, faturaDoMes, type SituacaoFatura } from "@/dados/analises";
import { useTags } from "@/dados/tags";
import { dataHora, diaMes, inicioDoMes, mesAno } from "@/lib/formatar";
import { ChipTag } from "@/componentes/AnotacaoETags";
import { EscolherCategoria, EscolherTags } from "@/componentes/EscolhaRapida";
import { Aviso, Botao, Carregando, Cartao, Linha, Secao, Tela, Texto } from "@/componentes/ui";
import { useCores } from "@/tema";

const SITUACAO: Record<SituacaoFatura, string> = {
  paga: "paga",
  parcial: "paga em parte",
  a_pagar: "fechada · a pagar",
  vencida: "vencida",
  aberta: "aberta",
  prevista: "prevista",
  compras: "",
  nenhuma: "",
};

interface LinhaParcela {
  numero: number;
  valor: number;
  t: Transacao | null;
  mes: Date | null;
  vencimento: string | null;
  situacao: SituacaoFatura | null;
}

export default function TelaCompra() {
  const { chave: chaveParam } = useLocalSearchParams<{ chave: string }>();
  const chave = (() => {
    try {
      return decodeURIComponent(chaveParam ?? "");
    } catch {
      return chaveParam ?? ""; // já veio decodificado
    }
  })();
  const c = useCores();
  const { dinheiro } = usePrivacidade();
  const mapa = useCompras();
  const compra = mapa?.compras.get(chave) ?? null;
  const contas = useContas();
  const faturas = useFaturas();
  const tags = useTags();
  const desde = compra ? inicioDoMes(new Date(compra.data)) : undefined;
  const cartao = useTransacoesCartao(desde);
  const [escolha, setEscolha] = useState<"categoria" | "tags" | null>(null);

  // Em que fatura cai cada parcela: as mesmas contas da tela Cartões, mês a mês desde a compra.
  const parcelas = useMemo((): LinhaParcela[] => {
    if (!compra) return [];
    const conta = (contas.data ?? []).find((x) => x.id === compra.account_id);
    const porNumero = new Map<number, LinhaParcela>();
    for (let n = 1; n <= compra.total_parcelas; n++) {
      const t = compra.parcelas.find((p) => p.parcela_atual === n) ?? null;
      porNumero.set(n, { numero: n, valor: t ? Number(t.valor) : compra.valorParcela, t, mes: null, vencimento: null, situacao: null });
    }
    if (conta && cartao.data) {
      const ids = new Set(compra.parcelas.map((p) => p.id));
      // Chave desta compra com as mesmas contas da tela Cartões: outra compra na mesma loja, com o mesmo
      // número de parcelas, tem outra chave (antes a ligação era só pela descrição e pegava a parcela dela).
      const doCartao = cartao.data.filter((t) => t.account_id === conta.id);
      const vencimentos = new Map((faturas.data ?? []).filter((f) => f.account_id === conta.id && f.vencimento).map((f) => [f.id, f.vencimento!]));
      const chaves = chavesParceladas(doCartao, vencimentos);
      const daCompra = new Set(compra.parcelas.map((p) => chaves.get(p.id)).filter((k): k is string => !!k));
      const inicio = inicioDoMes(new Date(compra.data));
      for (let k = 0; k <= compra.total_parcelas + 2; k++) {
        const mes = inicioDoMes(inicio, k);
        const f = faturaDoMes(conta, faturas.data ?? [], cartao.data, mes);
        const marcar = (n: number | null) => {
          const linha = n ? porNumero.get(n) : undefined;
          if (linha && !linha.mes) Object.assign(linha, { mes, vencimento: f.vencimento, situacao: f.situacao });
        };
        for (const t of f.transacoes) if (ids.has(t.id)) marcar(t.parcela_atual);
        for (const p of f.parcelas ?? []) {
          if (p.contaId === compra.account_id && daCompra.has(p.chave)) marcar(p.numero);
        }
      }
    }
    return [...porNumero.values()];
  }, [compra, contas.data, faturas.data, cartao.data]);

  if (!compra) {
    return (
      <Tela bordas={[]}>
        <Stack.Screen options={{ title: "Compra parcelada", headerShown: true }} />
        {mapa ? <Aviso>Compra não encontrada. Ela pode ter mudado na última sincronização.</Aviso> : <Carregando />}
      </Tela>
    );
  }

  const ref = compra.ref;
  const daCompra = (tags.data ?? []).filter((g) => (ref.tags ?? []).includes(g.id));
  const alvo = { t: ref, todas: true };

  return (
    <Tela bordas={[]}>
      <Stack.Screen options={{ title: "Compra parcelada", headerShown: true }} />

      <Texto sec tamanho={14}>Compra em {compra.total_parcelas}x</Texto>
      <Texto forte tamanho={32}>−{dinheiro(compra.valorTotal)}</Texto>
      <Texto tamanho={15} estilo={{ marginBottom: 2 }}>
        em {compra.total_parcelas}x de {dinheiro(compra.valorParcela)}
      </Texto>
      <Texto tamanho={16} estilo={{ marginBottom: 4 }}>{compra.descricao}</Texto>
      <Texto sec tamanho={13} estilo={{ marginBottom: 16 }}>
        {[`Compra em ${dataHora(compra.data)}`, compra.banco, compra.conta_nome].filter(Boolean).join(" · ")}
      </Texto>

      <Cartao>
        <Linha estilo={{ justifyContent: "space-between" }}>
          <View style={{ flex: 1 }}>
            <Texto sec tamanho={13}>Categoria (todas as parcelas)</Texto>
            <Texto forte>{nomeDaCategoria(ref)}</Texto>
          </View>
          <Pressable onPress={() => setEscolha("categoria")} hitSlop={10}>
            <Texto cor={c.primaria}>Alterar</Texto>
          </Pressable>
        </Linha>
      </Cartao>

      <Cartao>
        <Linha estilo={{ justifyContent: "space-between", marginBottom: daCompra.length ? 8 : 0 }}>
          <Texto sec tamanho={13}>Tags (todas as parcelas)</Texto>
          <Pressable onPress={() => setEscolha("tags")} hitSlop={10}>
            <Texto cor={c.primaria}>{daCompra.length ? "Alterar" : "Pôr tag"}</Texto>
          </Pressable>
        </Linha>
        {daCompra.length ? (
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
            {daCompra.map((g) => (
              <ChipTag key={g.id} tag={g} />
            ))}
          </View>
        ) : null}
      </Cartao>

      <Secao titulo="Parcelas" />
      <Texto sec tamanho={12} estilo={{ marginBottom: 8 }}>
        Na soma de cada mês entra só a parcela daquele mês. Toque numa parcela para mudar só ela.
      </Texto>
      <Cartao estilo={{ paddingVertical: 4 }}>
        {parcelas.map((p, i) => {
          const conteudo = (
            <Linha estilo={{ paddingVertical: 10, borderTopWidth: i ? 1 : 0, borderTopColor: c.borda }}>
              <View style={{ flex: 1 }}>
                <Texto tamanho={14} forte>
                  {p.numero} de {compra.total_parcelas}
                </Texto>
                <Texto sec tamanho={12}>
                  {p.mes
                    ? [`Fatura de ${mesAno(p.mes).toLowerCase()}`, p.vencimento ? `vence ${diaMes(`${p.vencimento}T12:00:00`)}` : null, p.situacao ? SITUACAO[p.situacao] : null]
                        .filter(Boolean)
                        .join(" · ")
                    : p.t
                      ? dataHora(p.t.data)
                      : "Ainda não lançada pelo banco"}
                </Texto>
              </View>
              <Texto tamanho={14}>{dinheiro(p.valor)}</Texto>
              {p.t ? <Ionicons name="chevron-forward" size={16} color={c.textoSec} /> : <View style={{ width: 16 }} />}
            </Linha>
          );
          return p.t ? (
            <Pressable key={p.numero} onPress={() => router.push(`/transacao/${encodeURIComponent(p.t!.id)}`)}>
              {conteudo}
            </Pressable>
          ) : (
            <View key={p.numero}>{conteudo}</View>
          );
        })}
      </Cartao>

      <Botao titulo="Ver a fatura no Cartões" tipo="secundario" onPress={() => router.push("/cartoes")} />

      {escolha === "categoria" ? <EscolherCategoria alvo={alvo} aoFechar={() => setEscolha(null)} /> : null}
      {escolha === "tags" ? <EscolherTags alvo={alvo} aoFechar={() => setEscolha(null)} /> : null}
    </Tela>
  );
}
