// Peças visuais dos gastos fixos: texto da situação no mês e barrinhas mês a mês.
import { View } from "react-native";
import type { ItemFixo } from "@/dados/fixos";
import { diaMes, mesCurto } from "@/lib/formatar";
import { type Cores, useCores } from "@/tema";
import { Texto } from "./ui";

export function situacaoDoFixo(x: ItemFixo, c: Cores): { texto: string; cor: string } {
  switch (x.situacao) {
    case "pago":
      return { texto: `Pago em ${diaMes(x.pagoEm!)}`, cor: c.entrada };
    case "atrasado":
      return { texto: `Costuma cair dia ${x.dia} · ainda não apareceu`, cor: c.alerta };
    case "parado":
      return {
        texto: `Sem cobrança desde ${x.ultimaCobranca ? mesCurto(new Date(x.ultimaCobranca)) : "há meses"} · cancelado?`,
        cor: c.textoSec,
      };
    default:
      return { texto: x.dia ? `Previsto para o dia ${x.dia}` : "Ainda não apareceu este mês", cor: c.textoSec };
  }
}

/** Uma barrinha por mês; meses sem cobrança ficam só com o trilho. */
export function BarrasMeses({ pontos, altura = 56, cor }: { pontos: { mes: Date; valor: number }[]; altura?: number; cor?: string }) {
  const c = useCores();
  const maximo = Math.max(1, ...pontos.map((p) => p.valor));
  return (
    <View>
      <View style={{ flexDirection: "row", alignItems: "flex-end", height: altura, gap: 6 }}>
        {pontos.map((p) => (
          <View key={p.mes.toISOString()} style={{ flex: 1, height: altura, justifyContent: "flex-end" }}>
            <View
              style={{
                height: p.valor > 0 ? Math.max(4, (p.valor / maximo) * altura) : 4,
                borderRadius: 3,
                backgroundColor: p.valor > 0 ? cor ?? c.primaria : c.trilho,
              }}
            />
          </View>
        ))}
      </View>
      <View style={{ flexDirection: "row", gap: 6, marginTop: 4 }}>
        {pontos.map((p) => (
          <Texto key={p.mes.toISOString()} sec tamanho={11} estilo={{ flex: 1, textAlign: "center" }}>
            {mesCurto(p.mes)}
          </Texto>
        ))}
      </View>
    </View>
  );
}
