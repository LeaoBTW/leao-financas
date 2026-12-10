// Gráficos desenhados com react-native-svg e Views.
import { View } from "react-native";
import Svg, { Circle, G } from "react-native-svg";
import { usePrivacidade } from "@/contexto/Privacidade";
import { mesCurto } from "@/lib/formatar";
import type { PontoMensal } from "@/dados/analises";
import { useCores } from "@/tema";
import { Linha, Texto } from "./ui";

/** Rosca de participação por categoria (até 6 fatias + "Outros"). Tocar numa fatia chama `aoTocar`. */
export function Rosca({
  fatias,
  tamanho = 180,
  aoTocar,
}: {
  fatias: { nome: string; valor: number; cor: string; chave?: string }[];
  tamanho?: number;
  aoTocar?: (chave: string) => void;
}) {
  const c = useCores();
  const total = fatias.reduce((s, f) => s + f.valor, 0);
  const espessura = 26;
  const r = (tamanho - espessura) / 2;
  const circunferencia = 2 * Math.PI * r;
  let acumulado = 0;
  return (
    <Svg width={tamanho} height={tamanho}>
      <G rotation={-90} origin={`${tamanho / 2}, ${tamanho / 2}`}>
        <Circle cx={tamanho / 2} cy={tamanho / 2} r={r} stroke={c.trilho} strokeWidth={espessura} fill="none" />
        {total > 0
          ? fatias.map((f) => {
              const parte = (f.valor / total) * circunferencia;
              const elemento = (
                <Circle
                  key={f.chave ?? f.nome}
                  cx={tamanho / 2}
                  cy={tamanho / 2}
                  r={r}
                  stroke={f.cor}
                  strokeWidth={espessura}
                  fill="none"
                  strokeDasharray={`${Math.max(parte - 2, 0.1)} ${circunferencia}`}
                  strokeDashoffset={-acumulado}
                  onPress={aoTocar ? () => aoTocar(f.chave ?? f.nome) : undefined}
                />
              );
              acumulado += parte;
              return elemento;
            })
          : null}
      </G>
    </Svg>
  );
}

/** Barras lado a lado de entrou x saiu por mês. */
export function BarrasMensais({ pontos, selecionado }: { pontos: PontoMensal[]; selecionado?: Date }) {
  const c = useCores();
  const { oculto } = usePrivacidade();
  const maximo = Math.max(1, ...pontos.flatMap((p) => [p.entrou, p.saiu]));
  const altura = 120;
  return (
    <View>
      <View style={{ flexDirection: "row", alignItems: "flex-end", justifyContent: "space-between", height: altura }}>
        {pontos.map((p) => {
          const ativo = selecionado && p.mes.getTime() === selecionado.getTime();
          return (
            <View key={p.mes.toISOString()} style={{ flex: 1, flexDirection: "row", alignItems: "flex-end", justifyContent: "center", gap: 3 }}>
              <View style={{ width: 10, height: Math.max(2, (p.entrou / maximo) * altura), backgroundColor: c.entrada, borderRadius: 3, opacity: ativo || !selecionado ? 1 : 0.45 }} />
              <View style={{ width: 10, height: Math.max(2, (p.saiu / maximo) * altura), backgroundColor: c.primaria, borderRadius: 3, opacity: ativo || !selecionado ? 1 : 0.45 }} />
            </View>
          );
        })}
      </View>
      <View style={{ flexDirection: "row", marginTop: 6 }}>
        {pontos.map((p) => (
          <Texto key={p.mes.toISOString()} sec tamanho={12} estilo={{ flex: 1, textAlign: "center" }}>
            {mesCurto(p.mes)}
          </Texto>
        ))}
      </View>
      <Linha estilo={{ marginTop: 10, gap: 16 }}>
        <Legenda cor={c.entrada} texto="Entrou" />
        <Legenda cor={c.primaria} texto="Saiu" />
        {oculto ? <Texto sec tamanho={12}>valores ocultos</Texto> : null}
      </Linha>
    </View>
  );
}

export function Legenda({ cor, texto }: { cor: string; texto: string }) {
  return (
    <Linha estilo={{ gap: 6 }}>
      <View style={{ width: 10, height: 10, borderRadius: 3, backgroundColor: cor }} />
      <Texto sec tamanho={12}>
        {texto}
      </Texto>
    </Linha>
  );
}

/** Barras simples de um valor por mês (evolução de saldo). */
export function BarrasEvolucao({ pontos, cor }: { pontos: { mes: Date; valor: number }[]; cor?: string }) {
  const c = useCores();
  const { dinheiro } = usePrivacidade();
  const maximo = Math.max(1, ...pontos.map((p) => p.valor));
  const altura = 110;
  const ultimo = pontos[pontos.length - 1];
  return (
    <View>
      <View style={{ flexDirection: "row", alignItems: "flex-end", height: altura, gap: 6 }}>
        {pontos.map((p, i) => (
          <View key={p.mes.toISOString()} style={{ flex: 1, alignItems: "center" }}>
            <View
              style={{
                width: "70%",
                height: Math.max(2, (p.valor / maximo) * altura),
                backgroundColor: cor ?? c.primaria,
                opacity: i === pontos.length - 1 ? 1 : 0.55,
                borderRadius: 4,
              }}
            />
          </View>
        ))}
      </View>
      <View style={{ flexDirection: "row", gap: 6, marginTop: 6 }}>
        {pontos.map((p) => (
          <Texto key={p.mes.toISOString()} sec tamanho={11} estilo={{ flex: 1, textAlign: "center" }}>
            {mesCurto(p.mes)}
          </Texto>
        ))}
      </View>
      {ultimo ? (
        <Texto sec tamanho={12} estilo={{ marginTop: 8 }}>
          {mesCurto(ultimo.mes)}: {dinheiro(ultimo.valor)}
        </Texto>
      ) : null}
    </View>
  );
}
