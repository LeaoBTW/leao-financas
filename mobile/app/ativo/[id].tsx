// Detalhe de um investimento: saldo, rendimento, taxas, datas e evolução mês a mês.
import { useMemo } from "react";
import { View } from "react-native";
import { Stack, useLocalSearchParams } from "expo-router";
import { usePrivacidade } from "@/contexto/Privacidade";
import { useHistoricoSaldos, useInvestimentos } from "@/dados/consultas";
import {
  dataBR,
  etiqueta,
  NOMES_CLASSE,
  nomeTipo,
  pct,
  rendimento,
  saldoMesPassado,
  textoTaxa,
} from "@/dados/investimentos";
import { BarrasEvolucao } from "@/componentes/Graficos";
import { Aviso, Carregando, Cartao, Linha, Secao, Tela, Texto } from "@/componentes/ui";
import { useCores } from "@/tema";

function Dado({ rotulo, valor, cor }: { rotulo: string; valor: string | null | undefined; cor?: string }) {
  if (!valor) return null;
  return (
    <Linha estilo={{ justifyContent: "space-between", paddingVertical: 7 }}>
      <Texto sec tamanho={14}>{rotulo}</Texto>
      <Texto tamanho={14} cor={cor} estilo={{ flex: 1, textAlign: "right", marginLeft: 16 }}>
        {valor}
      </Texto>
    </Linha>
  );
}

export default function Ativo() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const c = useCores();
  const { dinheiro } = usePrivacidade();
  const investimentos = useInvestimentos();
  const historico = useHistoricoSaldos();
  const inv = (investimentos.data ?? []).find((i) => i.id === id);

  const serie = useMemo(() => {
    if (!inv) return [];
    return (historico.data ?? [])
      .filter((p) => p.chave === `inv|${inv.chave_dedup}`)
      .map((p) => {
        const [a, m] = p.mes.split("-").map(Number);
        return { mes: new Date(a, m - 1, 1), valor: Number(p.saldo) };
      });
  }, [historico.data, inv]);

  if (investimentos.isLoading) return <Carregando />;
  if (!inv) {
    return (
      <Tela bordas={[]}>
        <Stack.Screen options={{ title: "Investimento", headerShown: true }} />
        <Aviso>Investimento não encontrado. Ele pode ter sido resgatado.</Aviso>
      </Tela>
    );
  }

  const ganho = rendimento(inv);
  const aplicado = inv.valor_aplicado != null ? Number(inv.valor_aplicado) : null;
  const ganhoPct = ganho != null && aplicado && aplicado > 0 ? (ganho / aplicado) * 100 : null;
  const antes = saldoMesPassado(historico.data, `inv|${inv.chave_dedup}`);
  const noMes = antes !== null ? Number(inv.saldo) - antes : null;

  return (
    <Tela bordas={[]}>
      <Stack.Screen options={{ title: nomeTipo(inv), headerShown: true }} />
      <Texto sec tamanho={13}>
        {[NOMES_CLASSE[inv.classe], etiqueta(inv)].filter(Boolean).join(" · ")}
      </Texto>
      <Texto forte tamanho={20} estilo={{ marginTop: 4 }}>
        {inv.nome}
      </Texto>
      <Texto forte tamanho={32} estilo={{ marginTop: 12 }}>
        {dinheiro(inv.saldo)}
      </Texto>
      {ganho != null ? (
        <Texto tamanho={15} cor={ganho >= 0 ? c.entrada : c.erro} estilo={{ marginTop: 2 }}>
          {ganho >= 0 ? "↑" : "↓"} {dinheiro(Math.abs(ganho))}
          {ganhoPct !== null ? ` (${pct(ganhoPct)})` : ""} de rendimento
        </Texto>
      ) : null}
      {noMes !== null ? (
        <Texto sec tamanho={13} estilo={{ marginTop: 2 }}>
          {noMes >= 0 ? "+" : "−"}
          {dinheiro(Math.abs(noMes))} desde o mês passado
        </Texto>
      ) : null}

      <Secao titulo="Valores" />
      <Cartao>
        <Dado rotulo="Valor aplicado" valor={aplicado != null ? dinheiro(aplicado) : null} />
        <Dado rotulo="Valor bruto" valor={inv.valor_bruto != null ? dinheiro(inv.valor_bruto) : null} />
        <Dado rotulo="Valor líquido" valor={dinheiro(inv.saldo)} />
        <Dado
          rotulo="Rendimento"
          valor={ganho != null ? dinheiro(ganho) : null}
          cor={ganho != null ? (ganho >= 0 ? c.entrada : c.erro) : undefined}
        />
        <Dado
          rotulo="Quantidade"
          valor={inv.quantidade != null && Number(inv.quantidade) !== 1 ? Number(inv.quantidade).toLocaleString("pt-BR") : null}
        />
      </Cartao>

      <Secao titulo="Rentabilidade" />
      <Cartao>
        <Dado rotulo="Taxa contratada" valor={textoTaxa(inv) ?? "Não informada"} />
        <Dado rotulo="No mês passado" valor={pct(inv.rent_mes)} />
        <Dado rotulo="Nos últimos 12 meses" valor={pct(inv.rent_12m)} />
        <Dado rotulo="No ano" valor={pct(inv.rent_ano)} />
      </Cartao>

      <Secao titulo="Informações" />
      <Cartao>
        <Dado rotulo="Tipo" valor={nomeTipo(inv)} />
        <Dado rotulo="Emissor" valor={inv.emissor} />
        <Dado rotulo="Instituição" valor={inv.instituicao ?? inv.banco} />
        <Dado rotulo="Código" valor={inv.codigo} />
        <Dado rotulo="Data da compra" valor={dataBR(inv.data_compra)} />
        <Dado rotulo="Vencimento" valor={dataBR(inv.vencimento) ?? (inv.tipo === "FIXED_INCOME" ? "Sem vencimento" : null)} />
        <Dado rotulo="Atualizado em" valor={dataBR(inv.atualizado_em)} />
      </Cartao>

      <Secao titulo="Evolução" />
      <Cartao>
        {serie.length >= 2 ? (
          <BarrasEvolucao pontos={serie} cor={c.entrada} />
        ) : (
          <View>
            <Texto sec tamanho={13}>
              O saldo de cada mês é registrado a partir de agora; o gráfico aparece a partir do segundo mês.
            </Texto>
          </View>
        )}
      </Cartao>
    </Tela>
  );
}
