// Investimentos por classe, no formato do app do banco: abas no topo (renda fixa, renda variável,
// poupança), total e data de atualização, grupos por tipo com a % e lista de ativos com rendimento.
import { useMemo, useState } from "react";
import { Pressable, ScrollView, View } from "react-native";
import { router, Stack, useLocalSearchParams } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { usePrivacidade } from "@/contexto/Privacidade";
import { useSincronizacao } from "@/contexto/Sincronizacao";
import { type ClasseInvestimento, type Investimento, useContas, useHistoricoSaldos, useInvestimentos } from "@/dados/consultas";
import {
  agruparItensPorTipo,
  agruparPorTipo,
  CLASSES,
  type ItemDoMes,
  itensDoMes,
  primeiroMesHistorico,
  chavePoupanca,
  dataBR,
  ehClasse,
  etiqueta,
  NOMES_CLASSE,
  pct,
  poupancas,
  rendimento,
  saldoMesPassado,
  serieHistorico,
  variacaoMensal,
} from "@/dados/investimentos";
import { Linha, Texto, Vazio } from "@/componentes/ui";
import { SeletorMes } from "@/componentes/SeletorMes";
import { inicioDoMes, nomeMes } from "@/lib/formatar";
import { useCores } from "@/tema";

const pctBR = (v: number) => `${v.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}%`;

function Divisor() {
  const c = useCores();
  return <View style={{ height: 1, backgroundColor: c.borda }} />;
}

function Etiqueta({ texto }: { texto: string }) {
  const c = useCores();
  return (
    <View style={{ alignSelf: "flex-start", backgroundColor: c.entrada + "22", borderRadius: 6, paddingHorizontal: 8, paddingVertical: 3, marginBottom: 8 }}>
      <Texto tamanho={12} forte cor={c.entrada}>
        {texto}
      </Texto>
    </View>
  );
}

function ItemAtivo({ inv }: { inv: Investimento }) {
  const c = useCores();
  const { dinheiro } = usePrivacidade();
  const ganho = rendimento(inv);
  const tag = etiqueta(inv);
  return (
    <Pressable onPress={() => router.push(`/ativo/${encodeURIComponent(inv.id)}`)}>
      <View style={{ paddingVertical: 18 }}>
        {tag ? <Etiqueta texto={tag} /> : null}
        <Linha estilo={{ alignItems: "flex-start" }}>
          <Texto forte tamanho={16} estilo={{ flex: 1 }}>
            {inv.nome ?? "Investimento"}
          </Texto>
          <Ionicons name="chevron-forward" size={20} color={c.textoSec} />
        </Linha>
        <Linha estilo={{ justifyContent: "space-between", marginTop: 10 }}>
          <Texto tamanho={16}>{dinheiro(inv.saldo)}</Texto>
          {ganho != null && Math.abs(ganho) >= 0.01 ? (
            <Linha estilo={{ gap: 4 }}>
              <Ionicons name={ganho >= 0 ? "arrow-up" : "arrow-down"} size={14} color={ganho >= 0 ? c.entrada : c.erro} />
              <Texto tamanho={15} cor={ganho >= 0 ? c.entrada : c.erro}>
                {dinheiro(Math.abs(ganho))}
              </Texto>
            </Linha>
          ) : null}
        </Linha>
      </View>
      <Divisor />
    </Pressable>
  );
}

/** Um item como estava no fim de um mês anterior, com a variação em relação ao mês antes dele. */
function ItemDoHistorico({ item }: { item: ItemDoMes }) {
  const c = useCores();
  const { dinheiro } = usePrivacidade();
  const dif = item.antes !== null ? item.saldo - item.antes : null;
  const conteudo = (
    <View style={{ paddingVertical: 18 }}>
      <Linha estilo={{ alignItems: "flex-start" }}>
        <Texto forte tamanho={16} estilo={{ flex: 1 }}>
          {item.conta ? item.conta.banco ?? "Poupança" : item.nome}
        </Texto>
        {item.inv ? <Ionicons name="chevron-forward" size={20} color={c.textoSec} /> : null}
      </Linha>
      {item.conta ? <Texto sec tamanho={13}>{item.conta.nome}</Texto> : null}
      <Linha estilo={{ justifyContent: "space-between", marginTop: 10 }}>
        <Texto tamanho={16}>{dinheiro(item.saldo)}</Texto>
        {dif !== null && Math.abs(dif) >= 0.01 ? (
          <Texto tamanho={14} cor={dif >= 0 ? c.entrada : c.erro}>
            {dif >= 0 ? "▲" : "▼"} {dinheiro(Math.abs(dif))} no mês
          </Texto>
        ) : null}
      </Linha>
    </View>
  );
  return (
    <>
      {item.inv ? <Pressable onPress={() => router.push(`/ativo/${encodeURIComponent(item.inv!.id)}`)}>{conteudo}</Pressable> : conteudo}
      <Divisor />
    </>
  );
}

export default function ClasseInvestimentoTela() {
  const { classe: param, mes: mesParam } = useLocalSearchParams<{ classe: string; mes?: string }>();
  const c = useCores();
  const { dinheiro, oculto, alternar } = usePrivacidade();
  const sync = useSincronizacao();
  const investimentos = useInvestimentos();
  const contas = useContas();
  const historico = useHistoricoSaldos();
  const [classe, setClasse] = useState<ClasseInvestimento>(ehClasse(param) ? param : "renda_fixa");
  const hoje = inicioDoMes(new Date());
  const [mes, setMes] = useState(() => {
    const m = mesParam?.match(/^(\d{4})-(\d{2})$/);
    return m ? new Date(Number(m[1]), Number(m[2]) - 1, 1) : hoje;
  });
  const atual = mes.getTime() === hoje.getTime();
  const primeiro = primeiroMesHistorico(historico.data);
  const doMes = useMemo(
    () => (atual ? [] : itensDoMes(historico.data, mes, investimentos.data, contas.data).filter((i) => i.classe === classe)),
    [atual, historico.data, mes, investimentos.data, contas.data, classe],
  );
  const gruposDoMes = useMemo(() => agruparItensPorTipo(doMes), [doMes]);

  const itens = (investimentos.data ?? []).filter((i) => i.classe === classe);
  const listaPoupanca = classe === "poupanca" ? poupancas(contas.data) : [];
  const total = !atual
    ? doMes.reduce((s, x) => s + x.saldo, 0)
    : classe === "poupanca"
      ? listaPoupanca.reduce((s, x) => s + Number(x.saldo ?? 0), 0)
      : itens.reduce((s, x) => s + Number(x.saldo ?? 0), 0);
  const grupos = useMemo(() => agruparPorTipo(itens), [itens]);
  const serie = useMemo(() => serieHistorico(historico.data, classe, contas.data), [historico.data, classe, contas.data]);
  const variacao = variacaoMensal(serie, total, mes);

  const atualizadoEm =
    classe === "poupanca"
      ? sync.ultimaSync
      : itens.reduce<string | null>((m, i) => (!m || i.atualizado_em > m ? i.atualizado_em : m), null) ?? sync.ultimaSync;

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: c.fundo }} edges={["bottom"]}>
      <Stack.Screen
        options={{
          title: "",
          headerShown: true,
          headerRight: () => (
            <Pressable onPress={alternar} hitSlop={10}>
              <Ionicons name={oculto ? "eye-off-outline" : "eye-outline"} size={24} color={c.texto} />
            </Pressable>
          ),
        }}
      />

      <View style={{ flexDirection: "row", borderBottomWidth: 1, borderBottomColor: c.borda, paddingHorizontal: 8 }}>
        {CLASSES.map((k) => {
          const ativo = k === classe;
          return (
            <Pressable key={k} onPress={() => setClasse(k)} style={{ paddingHorizontal: 12, paddingTop: 8 }}>
              <Texto tamanho={16} forte={ativo} cor={ativo ? c.texto : c.textoSec}>
                {NOMES_CLASSE[k]}
              </Texto>
              <View style={{ height: 3, marginTop: 12, borderRadius: 2, backgroundColor: ativo ? c.primaria : "transparent" }} />
            </Pressable>
          );
        })}
      </View>

      <ScrollView contentContainerStyle={{ padding: 20, paddingBottom: 40 }}>
        <SeletorMes mes={mes} aoMudar={setMes} minimo={primeiro ?? hoje} />
        <Linha estilo={{ justifyContent: "space-between" }}>
          <Texto tamanho={15}>{atual ? "Total investido" : `Total no fim de ${nomeMes(mes)}`}</Texto>
          {atual && atualizadoEm ? (
            <Texto sec tamanho={13}>
              Atualizado em {dataBR(atualizadoEm)}
            </Texto>
          ) : null}
        </Linha>
        <Texto forte tamanho={34} estilo={{ marginTop: 6 }}>
          {dinheiro(total)}
        </Texto>
        {variacao ? (
          <Texto tamanho={13} cor={variacao.diferenca >= 0 ? c.entrada : c.erro} estilo={{ marginTop: 4 }}>
            {variacao.diferenca >= 0 ? "▲" : "▼"} {dinheiro(Math.abs(variacao.diferenca))}
            {variacao.pct !== null ? ` (${pct(variacao.pct)})` : ""} desde o mês {atual ? "passado" : "anterior"}
          </Texto>
        ) : null}

        {!atual ? (
          <View style={{ marginTop: classe === "poupanca" ? 24 : 0 }}>
            {classe === "poupanca"
              ? doMes.map((item) => <ItemDoHistorico key={item.chave} item={item} />)
              : gruposDoMes.map((g) => (
                  <View key={g.nome} style={{ marginTop: 28 }}>
                    <Texto forte tamanho={20}>
                      {g.nome} ({total > 0 ? pctBR((g.total / total) * 100) : "0,00%"})
                    </Texto>
                    <Texto sec tamanho={15} estilo={{ marginTop: 4, marginBottom: 6 }}>
                      {dinheiro(g.total)}
                    </Texto>
                    {g.itens.map((item) => (
                      <ItemDoHistorico key={item.chave} item={item} />
                    ))}
                  </View>
                ))}
            {!doMes.length ? (
              <View style={{ marginTop: 24 }}>
                <Vazio>{`Sem registro de ${NOMES_CLASSE[classe].toLowerCase()} em ${nomeMes(mes)}. O app guarda o saldo de cada mês desde que foi instalado.`}</Vazio>
              </View>
            ) : null}
          </View>
        ) : classe === "poupanca" ? (
          <View style={{ marginTop: 24 }}>
            {listaPoupanca.map((conta) => {
              const antes = saldoMesPassado(historico.data, chavePoupanca(conta));
              const dif = antes !== null ? Number(conta.saldo ?? 0) - antes : null;
              return (
                <View key={conta.id}>
                  <View style={{ paddingVertical: 18 }}>
                    <Texto forte tamanho={16}>
                      {conta.banco ?? "Poupança"}
                    </Texto>
                    <Texto sec tamanho={13}>
                      {conta.nome}
                    </Texto>
                    <Linha estilo={{ justifyContent: "space-between", marginTop: 10 }}>
                      <Texto tamanho={16}>{dinheiro(conta.saldo)}</Texto>
                      {dif !== null && Math.abs(dif) >= 0.01 ? (
                        <Texto tamanho={14} cor={dif >= 0 ? c.entrada : c.erro}>
                          {dif >= 0 ? "▲" : "▼"} {dinheiro(Math.abs(dif))} no mês
                        </Texto>
                      ) : null}
                    </Linha>
                  </View>
                  <Divisor />
                </View>
              );
            })}
            {!listaPoupanca.length ? <Vazio>Nenhuma conta poupança.</Vazio> : null}
          </View>
        ) : (
          <>
            {grupos.map((g) => (
              <View key={g.nome} style={{ marginTop: 28 }}>
                <Texto forte tamanho={20}>
                  {g.nome} ({total > 0 ? pctBR((g.total / total) * 100) : "0,00%"})
                </Texto>
                <Texto sec tamanho={15} estilo={{ marginTop: 4, marginBottom: 6 }}>
                  {dinheiro(g.total)}
                </Texto>
                {g.itens.map((inv) => (
                  <ItemAtivo key={inv.id} inv={inv} />
                ))}
              </View>
            ))}
            {!itens.length ? (
              <View style={{ marginTop: 24 }}>
                <Vazio>
                  {investimentos.isLoading
                    ? "Carregando…"
                    : `Nenhum investimento em ${NOMES_CLASSE[classe].toLowerCase()}. Puxe a tela Início para sincronizar.`}
                </Vazio>
              </View>
            ) : null}
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}
