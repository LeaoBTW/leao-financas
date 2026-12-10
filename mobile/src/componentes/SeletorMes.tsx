import { Pressable } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { inicioDoMes, mesAno } from "@/lib/formatar";
import { useCores } from "@/tema";
import { Linha, Texto } from "./ui";

export function SeletorMes({
  mes,
  aoMudar,
  mesesAFrente = 0,
  minimo,
}: {
  mes: Date;
  aoMudar: (d: Date) => void;
  mesesAFrente?: number;
  /** Primeiro mês que dá para escolher (ex.: o primeiro com histórico). */
  minimo?: Date;
}) {
  const c = useCores();
  const noFuturo = inicioDoMes(mes, 1).getTime() > inicioDoMes(new Date(), mesesAFrente).getTime();
  const noInicio = !!minimo && inicioDoMes(mes).getTime() <= inicioDoMes(minimo).getTime();
  return (
    <Linha estilo={{ justifyContent: "space-between", marginBottom: 12 }}>
      <Pressable onPress={() => !noInicio && aoMudar(inicioDoMes(mes, -1))} hitSlop={12} disabled={noInicio}>
        <Ionicons name="chevron-back" size={22} color={noInicio ? c.trilho : c.primaria} />
      </Pressable>
      <Texto forte tamanho={17}>
        {mesAno(mes)}
      </Texto>
      <Pressable onPress={() => !noFuturo && aoMudar(inicioDoMes(mes, 1))} hitSlop={12} disabled={noFuturo}>
        <Ionicons name="chevron-forward" size={22} color={noFuturo ? c.trilho : c.primaria} />
      </Pressable>
    </Linha>
  );
}
