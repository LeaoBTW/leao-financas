// Investimentos: total, rosca renda fixa x renda variável x poupança, 3 blocos e evolução mensal.
// O seletor no topo mostra meses anteriores a partir do registro mensal (saldo do fim de cada mês).
import { useMemo, useState } from "react";
import { Pressable, RefreshControl, View } from "react-native";
import { router } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { useSincronizacao } from "@/contexto/Sincronizacao";
import { usePrivacidade } from "@/contexto/Privacidade";
import { useContas, useHistoricoSaldos, useInvestimentos, useTransacoesMes } from "@/dados/consultas";
import { resumoDoMes } from "@/dados/analises";
import {
  CLASSES,
  itensDoMes,
  mesDoHistorico,
  NOMES_CLASSE,
  pct,
  poupancas,
  porInstituicao,
  primeiroMesHistorico,
  serieHistorico,
  totaisDeItens,
  totaisPorClasse,
  variacaoMensal,
} from "@/dados/investimentos";
import { inicioDoMes, nomeMes } from "@/lib/formatar";
import { SeletorMes } from "@/componentes/SeletorMes";
import { BarrasEvolucao, Rosca } from "@/componentes/Graficos";
import { Barra, Cartao, Chip, Linha, Secao, Tela, Texto, Vazio } from "@/componentes/ui";
import { useCores } from "@/tema";
import { AlvoTour } from "@/contexto/Tour";

export default function Investimentos() {
  const c = useCores();
  const sync = useSincronizacao();
  const { dinheiro, oculto, alternar } = usePrivacidade();
  // Nos três blocos lado a lado cabem uns 80dp: valores grandes viram "R$ 12,3 mil" (senão "R$ 12.3…").
  const curto = (v: number) =>
    oculto || v < 10_000
      ? dinheiro(v)
      : v < 1_000_000
        ? `R$ ${(v / 1000).toFixed(1).replace(".", ",")} mil`
        : `R$ ${(v / 1_000_000).toFixed(2).replace(".", ",")} mi`;
  const investimentos = useInvestimentos();
  const contas = useContas();
  const historico = useHistoricoSaldos();

  const hoje = inicioDoMes(new Date());
  const [mes, setMes] = useState(hoje);
  const transacoesDoMes = useTransacoesMes(mes);
  const movimento = useMemo(() => resumoDoMes(transacoesDoMes.data ?? [], mes), [transacoesDoMes.data, mes]);
  const atual = mes.getTime() === hoje.getTime();
  const primeiro = primeiroMesHistorico(historico.data);
  // Mês anterior: o que estava registrado no fim daquele mês.
  const doMes = useMemo(
    () => (atual ? [] : itensDoMes(historico.data, mes, investimentos.data, contas.data)),
    [atual, historico.data, mes, investimentos.data, contas.data],
  );

  const totais = atual ? totaisPorClasse(investimentos.data, contas.data) : totaisDeItens(doMes);
  const cores = { renda_fixa: c.serie[0], renda_variavel: c.serie[3], poupanca: c.serie[1] };
  const serie = useMemo(() => serieHistorico(historico.data, undefined, contas.data), [historico.data, contas.data]);
  const variacao = variacaoMensal(serie, totais.total, mes);
  const carregando = investimentos.isLoading || contas.isLoading;
  const [visao, setVisao] = useState<"classes" | "instituicoes">("classes");
  const qtdAtivos = atual ? (investimentos.data ?? []).length + poupancas(contas.data).length : doMes.length;
  const qtdClasses = CLASSES.filter((k) => totais[k] > 0).length;
  const linhasDistribuicao = useMemo(() => {
    if (!atual) {
      const grupos = new Map<string, { nome: string; total: number; qtd: number }>();
      for (const i of doMes) {
        const nome = visao === "classes" ? NOMES_CLASSE[i.classe] : i.inv?.banco ?? i.inv?.instituicao ?? i.conta?.banco ?? "Outros";
        const g = grupos.get(nome) ?? { nome, total: 0, qtd: 0 };
        g.total += i.saldo;
        g.qtd += 1;
        grupos.set(nome, g);
      }
      return [...grupos.values()]
        .sort((a, b) => b.total - a.total)
        .map((g, n) => {
          const classe = CLASSES.find((k) => NOMES_CLASSE[k] === g.nome);
          return { ...g, cor: visao === "classes" && classe ? cores[classe] : c.serie[n % c.serie.length] };
        });
    }
    if (visao === "classes") {
      const qtd = (k: (typeof CLASSES)[number]) =>
        k === "poupanca" ? poupancas(contas.data).length : (investimentos.data ?? []).filter((i) => i.classe === k).length;
      return CLASSES.filter((k) => totais[k] > 0).map((k) => ({ nome: NOMES_CLASSE[k], qtd: qtd(k), total: totais[k], cor: cores[k] }));
    }
    const inst = porInstituicao(investimentos.data ?? []);
    for (const p of poupancas(contas.data)) {
      const nome = p.banco ?? "Poupança";
      const g = inst.find((x) => x.nome === nome);
      if (g) {
        g.total += Number(p.saldo ?? 0);
        g.qtd += 1;
      } else inst.push({ nome, total: Number(p.saldo ?? 0), qtd: 1 });
    }
    return inst.sort((a, b) => b.total - a.total).map((g, i) => ({ ...g, cor: c.serie[i % c.serie.length] }));
  }, [visao, investimentos.data, contas.data, totais.total, c.serie, atual, doMes]);

  return (
    <Tela
      refreshControl={
        <RefreshControl refreshing={sync.sincronizando} onRefresh={() => sync.sincronizar()} colors={[c.primaria]} tintColor={c.primaria} />
      }
    >
      <Linha estilo={{ justifyContent: "space-between", marginBottom: 12 }}>
        <Texto forte tamanho={26}>
          Investimentos
        </Texto>
        <Pressable onPress={alternar} hitSlop={10}>
          <Ionicons name={oculto ? "eye-off-outline" : "eye-outline"} size={23} color={c.textoSec} />
        </Pressable>
      </Linha>

      <SeletorMes mes={mes} aoMudar={setMes} minimo={primeiro ?? hoje} />

      <AlvoTour id="investimentos.total" estilo={{ alignSelf: "flex-start" }}>
        <Texto sec tamanho={13}>{atual ? "Total investido" : `Total no fim de ${nomeMes(mes)}`}</Texto>
        <Texto forte tamanho={32} estilo={{ marginTop: 2 }}>
          {dinheiro(totais.total)}
        </Texto>
      </AlvoTour>
      {qtdAtivos ? (
        <Texto sec tamanho={13} estilo={{ marginTop: 2 }}>
          {qtdClasses} {qtdClasses === 1 ? "classe" : "classes"} · {qtdAtivos} {qtdAtivos === 1 ? "ativo" : "ativos"}
        </Texto>
      ) : null}
      {variacao ? (
        <Texto tamanho={13} cor={variacao.diferenca >= 0 ? c.entrada : c.erro} estilo={{ marginTop: 2 }}>
          {variacao.diferenca >= 0 ? "▲" : "▼"} {dinheiro(Math.abs(variacao.diferenca))}
          {variacao.pct !== null ? ` (${pct(variacao.pct)})` : ""} em relação ao mês {atual ? "passado" : "anterior"}
        </Texto>
      ) : (
        <Texto sec tamanho={12} estilo={{ marginTop: 2 }}>
          {atual ? "A comparação com o mês passado aparece a partir do próximo mês." : "Sem registro do mês anterior para comparar."}
        </Texto>
      )}

      {/* Aplicado e resgatado no mês (pelas transações das contas; fora de Entrou/Saiu). */}
      {movimento.aplicado > 0.005 || movimento.resgatado > 0.005 ? (
        <Cartao estilo={{ marginTop: 14 }}>
          <Texto sec tamanho={13} estilo={{ marginBottom: 6 }}>Movimento em {nomeMes(mes)}</Texto>
          <Linha estilo={{ justifyContent: "space-between" }}>
            <Texto tamanho={14}>Aplicado</Texto>
            <Texto tamanho={14} cor={c.entrada}>{dinheiro(movimento.aplicado)}</Texto>
          </Linha>
          <Linha estilo={{ justifyContent: "space-between", marginTop: 4 }}>
            <Texto tamanho={14}>Resgatado</Texto>
            <Texto tamanho={14} cor={c.alerta}>{dinheiro(movimento.resgatado)}</Texto>
          </Linha>
          <Texto sec tamanho={12} estilo={{ marginTop: 6 }}>
            {movimento.resgatado > movimento.aplicado + 0.005
              ? `Saíram ${dinheiro(movimento.resgatado - movimento.aplicado)} dos investimentos no mês.`
              : movimento.aplicado > movimento.resgatado + 0.005
                ? `Foram guardados ${dinheiro(movimento.aplicado - movimento.resgatado)} no mês.`
                : "Aplicado igual ao resgatado no mês."}
          </Texto>
        </Cartao>
      ) : null}

      {!atual && !doMes.length ? (
        <View style={{ marginTop: 16 }}>
          <Vazio>
            {`Sem registro em ${nomeMes(mes)}. O app guarda o saldo de cada mês desde que foi instalado (a Pluggy só informa o saldo de hoje).`}
          </Vazio>
        </View>
      ) : null}

      {atual && !carregando && !(investimentos.data ?? []).length ? (
        <Cartao estilo={{ marginTop: 16 }}>
          <Texto forte>Nenhum investimento chegou da Pluggy</Texto>
          <Texto sec tamanho={13} estilo={{ marginTop: 6 }}>
            {investimentos.error && /does not exist|schema cache|PGRST205|42P01/i.test(investimentos.error.message)
              ? "O servidor ainda não tem a parte de investimentos. Rode o ATUALIZAR-BACKEND-TODOS.bat e sincronize."
              : investimentos.error
              ? `Não foi possível carregar os investimentos agora (${investimentos.error.message}). Puxe a tela para baixo para tentar de novo.`
              : sync.investimentosUltimaSync === null
                ? "A última sincronização foi feita antes da atualização. Puxe a tela para baixo para sincronizar de novo."
                : "A última sincronização não encontrou investimentos nas conexões cadastradas. Confira se a conexão que tem os investimentos está em Ajustes › Conexões."}
          </Texto>
          {sync.avisosUltimaSync.map((a, i) => (
            <Texto key={i} tamanho={12} cor={c.alerta} estilo={{ marginTop: 6 }}>
              {a}
            </Texto>
          ))}
        </Cartao>
      ) : null}

      {totais.total > 0 ? (
        <Cartao estilo={{ marginTop: 16, alignItems: "center" }}>
          <Rosca
            fatias={CLASSES.filter((k) => totais[k] > 0).map((k) => ({ nome: NOMES_CLASSE[k], valor: totais[k], cor: cores[k] }))}
          />
        </Cartao>
      ) : !atual ? null : (
        <View style={{ marginTop: 16 }}>
          <Vazio>
            {carregando
              ? "Carregando…"
              : "Nenhum investimento encontrado. Eles aparecem aqui quando o banco compartilha investimentos pelo Open Finance."}
          </Vazio>
        </View>
      )}

      <View style={{ flexDirection: "row", gap: 8, marginBottom: 12 }}>
        {CLASSES.map((k) => (
          <Pressable
            key={k}
            onPress={() => router.push(atual ? `/investimento/${k}` : `/investimento/${k}?mes=${mesDoHistorico(mes).slice(0, 7)}`)}
            style={{
              flex: 1,
              backgroundColor: c.superficie,
              borderColor: c.borda,
              borderWidth: 1,
              borderRadius: 14,
              padding: 12,
              minHeight: 104,
              justifyContent: "space-between",
            }}
          >
            <View>
              <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: cores[k], marginBottom: 6 }} />
              <Texto sec tamanho={12}>
                {NOMES_CLASSE[k]}
              </Texto>
            </View>
            <View>
              <Texto forte tamanho={15} linhas={1}>
                {curto(totais[k])}
              </Texto>
              <Texto sec tamanho={11}>
                {totais.total > 0 ? `${Math.round((totais[k] / totais.total) * 100)}% do total` : "—"}
              </Texto>
            </View>
          </Pressable>
        ))}
      </View>

      {totais.total > 0 ? (
        <>
          <Secao titulo="Distribuição" />
          <Cartao>
            <View style={{ flexDirection: "row", gap: 8, marginBottom: 14 }}>
              <Chip rotulo="Classes" ativo={visao === "classes"} onPress={() => setVisao("classes")} />
              <Chip rotulo="Instituições" ativo={visao === "instituicoes"} onPress={() => setVisao("instituicoes")} />
            </View>
            {linhasDistribuicao.map((l) => (
              <View key={l.nome} style={{ marginBottom: 14 }}>
                <Linha estilo={{ justifyContent: "space-between", marginBottom: 6 }}>
                  <Texto tamanho={14} linhas={1} estilo={{ flex: 1 }}>
                    {l.nome} <Texto sec tamanho={13}>({l.qtd})</Texto>
                  </Texto>
                  <Texto sec tamanho={13}>{((l.total / totais.total) * 100).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%</Texto>
                  <Texto forte tamanho={14} estilo={{ marginLeft: 12 }}>{dinheiro(l.total)}</Texto>
                </Linha>
                <Barra proporcao={l.total / totais.total} cor={l.cor} />
              </View>
            ))}
          </Cartao>
        </>
      ) : null}

      <Secao titulo="Evolução mês a mês" />
      <Cartao>
        {serie.length >= 2 ? (
          <BarrasEvolucao pontos={serie} />
        ) : (
          <Texto sec tamanho={13}>
            A Pluggy informa só o saldo de hoje, então o app guarda o saldo de cada mês a partir de agora. O gráfico aparece quando houver 2 meses registrados. Enquanto isso, cada investimento mostra a rentabilidade informada pelo banco (mês e 12 meses).
          </Texto>
        )}
      </Cartao>
    </Tela>
  );
}
