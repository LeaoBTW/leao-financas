// Escolha de repetição de um lançamento e o texto que descreve a regra.
import { useEffect, useState } from "react";
import { View } from "react-native";
import { Campo, Chip, Texto } from "./ui";

export type Frequencia = "nenhuma" | "diaria" | "dias_uteis" | "semanal" | "dias_semana" | "mensal_dia" | "mensal_semana";

export interface Recorrencia {
  frequencia: Frequencia;
  diasSemana: number[];
  diaMes: number;
  semanaMes: number;
  diaSemana: number;
  ate: string;
}

export const DIAS_CURTOS = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
const DIAS_LONGOS = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"];
const ORDINAIS = ["", "1ª", "2ª", "3ª", "4ª", "última"];
const ORDINAIS_M = ["", "1º", "2º", "3º", "4º", "último"];
/** Domingo e sábado são masculinos: "todo domingo", "último sábado". */
const masculino = (d: number) => d === 0 || d === 6;

const OPCOES: { id: Frequencia; nome: string }[] = [
  { id: "nenhuma", nome: "Não repete" },
  { id: "diaria", nome: "Todo dia" },
  { id: "dias_uteis", nome: "Seg a sex" },
  { id: "semanal", nome: "Toda semana" },
  { id: "dias_semana", nome: "Dias da semana" },
  { id: "mensal_dia", nome: "Todo mês no dia" },
  { id: "mensal_semana", nome: "Todo mês na semana" },
];

/** Valores iniciais a partir da data do lançamento. */
export function recorrenciaInicial(data: Date): Recorrencia {
  return {
    frequencia: "nenhuma",
    diasSemana: [data.getDay()],
    diaMes: data.getDate(),
    // Se não há outro igual depois dele no mês (dias 29 a 31, ou o último do mês), é "o último".
    semanaMes: data.getDate() + 7 > new Date(data.getFullYear(), data.getMonth() + 1, 0).getDate() ? 5 : Math.floor((data.getDate() - 1) / 7) + 1,
    diaSemana: data.getDay(),
    ate: "",
  };
}

export interface RegraRecorrencia {
  frequencia: Exclude<Frequencia, "nenhuma">;
  dias_semana?: number[] | null;
  dia_mes?: number | null;
  semana_mes?: number | null;
  dia_semana?: number | null;
  inicio: string;
  fim?: string | null;
}

export function descreverRegra(r: RegraRecorrencia): string {
  switch (r.frequencia) {
    case "diaria":
      return "Todo dia";
    case "dias_uteis":
      return "De segunda a sexta";
    case "semanal": {
      const d = new Date(r.inicio + "T12:00:00").getDay();
      return `${masculino(d) ? "Todo" : "Toda"} ${DIAS_LONGOS[d]}`;
    }
    case "dias_semana":
      return `Às ${(r.dias_semana ?? []).slice().sort().map((d) => DIAS_CURTOS[d].toLowerCase()).join(", ")}`;
    case "mensal_dia":
      return `Todo dia ${r.dia_mes} do mês${(r.dia_mes ?? 0) > 28 ? " (ou o último dia)" : ""}`;
    case "mensal_semana":
      return masculino(r.dia_semana ?? 1)
        ? `Todo ${ORDINAIS_M[r.semana_mes ?? 1]} ${DIAS_LONGOS[r.dia_semana ?? 1]} do mês`
        : `Toda ${ORDINAIS[r.semana_mes ?? 1]} ${DIAS_LONGOS[r.dia_semana ?? 1]} do mês`;
  }
}

export function SeletorRecorrencia({ valor, aoMudar }: { valor: Recorrencia; aoMudar: (r: Recorrencia) => void }) {
  const mudar = (parcial: Partial<Recorrencia>) => aoMudar({ ...valor, ...parcial });
  // "Dia do mês" como texto: dá para apagar tudo e digitar 25 (antes, apagar voltava para "1").
  const [textoDia, setTextoDia] = useState(String(valor.diaMes));
  useEffect(() => setTextoDia(String(valor.diaMes)), [valor.diaMes]);
  const alternarDia = (d: number) => {
    const tem = valor.diasSemana.includes(d);
    const novos = tem ? valor.diasSemana.filter((x) => x !== d) : [...valor.diasSemana, d];
    mudar({ diasSemana: novos.length ? novos : valor.diasSemana });
  };

  return (
    <View>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, marginBottom: 12 }}>
        {OPCOES.map((o) => (
          <Chip key={o.id} rotulo={o.nome} ativo={valor.frequencia === o.id} onPress={() => mudar({ frequencia: o.id })} />
        ))}
      </View>

      {valor.frequencia === "dias_semana" ? (
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6, marginBottom: 12 }}>
          {DIAS_CURTOS.map((nome, d) => (
            <Chip key={nome} rotulo={nome} ativo={valor.diasSemana.includes(d)} onPress={() => alternarDia(d)} />
          ))}
        </View>
      ) : null}

      {valor.frequencia === "mensal_dia" ? (
        <Campo
          rotulo="Dia do mês"
          value={textoDia}
          onChangeText={(t) => {
            const limpo = t.replace(/\D/g, "").slice(0, 2);
            setTextoDia(limpo);
            const n = Number(limpo);
            if (n >= 1 && n <= 31) mudar({ diaMes: n });
          }}
          onBlur={() => setTextoDia(String(valor.diaMes))}
          keyboardType="number-pad"
          ajuda="Nos meses mais curtos, cai no último dia."
        />
      ) : null}

      {valor.frequencia === "mensal_semana" ? (
        <>
          <Texto sec tamanho={13} estilo={{ marginBottom: 8 }}>
            Qual semana
          </Texto>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6, marginBottom: 12 }}>
            {[1, 2, 3, 4, 5].map((s) => (
              <Chip key={s} rotulo={ORDINAIS[s]} ativo={valor.semanaMes === s} onPress={() => mudar({ semanaMes: s })} />
            ))}
          </View>
          <Texto sec tamanho={13} estilo={{ marginBottom: 8 }}>
            Qual dia
          </Texto>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6, marginBottom: 12 }}>
            {DIAS_CURTOS.map((nome, d) => (
              <Chip key={nome} rotulo={nome} ativo={valor.diaSemana === d} onPress={() => mudar({ diaSemana: d })} />
            ))}
          </View>
        </>
      ) : null}

      {valor.frequencia !== "nenhuma" ? (
        <Campo
          rotulo="Repetir até (opcional)"
          value={valor.ate}
          onChangeText={(t) => mudar({ ate: t })}
          placeholder="dd/mm/aaaa"
          mascara="data"
          ajuda="A data e a hora acima definem o primeiro lançamento. Os seguintes são criados sozinhos no dia."
        />
      ) : null}
    </View>
  );
}
