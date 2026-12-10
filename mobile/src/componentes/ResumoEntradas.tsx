// Peças do resumo do mês (Início e Análise), decididas pelo dono em 08/10:
// - "Entrou ?": o ? mostra de onde veio (salário, Pix recebidos, rendimentos...);
// - "Investimentos ?": aplicar e resgatar ficam fora de Entrou/Saiu, mas aparecem aqui, com o
//   balanço do mês (resgatado − aplicado) e a palavra que diz o lado ("resgatados" ou "guardados").
// Os balões abrem na largura toda do cartão (as colunas do resumo são estreitas).
import { useState } from "react";
import { View } from "react-native";
import type { ResumoMes } from "@/dados/analises";
import { usePrivacidade } from "@/contexto/Privacidade";
import { useCores } from "@/tema";
import { BalaoDica, IconeDica, ItensDica } from "./Dica";
import { Linha, Texto } from "./ui";

/** Estado dos dois balões do resumo. */
export function useDicasResumo() {
  const [aberta, setAberta] = useState<"entrou" | "investimentos" | null>(null);
  return {
    aberta,
    alternar: (q: "entrou" | "investimentos") => setAberta((a) => (a === q ? null : q)),
    fechar: () => setAberta(null),
  };
}

type Dicas = ReturnType<typeof useDicasResumo>;

/** Rótulo "Entrou ?". */
export function RotuloEntrou({ resumo, dicas, tamanho = 13 }: { resumo: ResumoMes; dicas: Dicas; tamanho?: number }) {
  return (
    <Linha estilo={{ gap: 5 }}>
      <Texto sec tamanho={tamanho}>Entrou</Texto>
      {resumo.entradasPorGrupo.length ? <IconeDica aberta={dicas.aberta === "entrou"} aoTocar={() => dicas.alternar("entrou")} /> : null}
    </Linha>
  );
}

/** Balão do "Entrou", a linha "Investimentos ?" (some sem aplicação nem resgate no mês) e o balão dela. */
export function DetalhesResumo({ resumo, dicas }: { resumo: ResumoMes; dicas: Dicas }) {
  const c = useCores();
  const { dinheiro } = usePrivacidade();
  const temInvest = resumo.resgatado >= 0.005 || resumo.aplicado >= 0.005;
  const balanco = resumo.resgatado - resumo.aplicado;
  const lado = balanco > 0.005 ? "resgatados" : balanco < -0.005 ? "guardados" : "aplicado = resgatado";
  const frase =
    balanco > 0.005
      ? `Balanço: ${dinheiro(balanco)} saíram dos investimentos no mês.`
      : balanco < -0.005
        ? `Balanço: ${dinheiro(-balanco)} foram guardados nos investimentos no mês.`
        : "Balanço: o que foi aplicado é igual ao que foi resgatado.";
  // "· 29% do que entrou" (guardado sobre o Entrou) ou "· 40% do que saiu" (resgatado sobre o Saiu).
  const base = balanco < -0.005 ? resumo.entrou : resumo.saiu;
  const pct = Math.abs(balanco) > 0.005 && base > 0.005 ? Math.round((Math.abs(balanco) / base) * 100) : null;
  const proporcao = pct != null && pct <= 999 ? ` · ${pct}% do que ${balanco < 0 ? "entrou" : "saiu"}` : "";

  const itensEntrou = resumo.entradasPorGrupo.slice(0, 6).map((g) => `${g.nome}: ${dinheiro(g.valor)}`);
  if (resumo.entradasPorGrupo.length > 6) {
    itensEntrou.push(`Outros: ${dinheiro(resumo.entradasPorGrupo.slice(6).reduce((s, g) => s + g.valor, 0))}`);
  }

  return (
    <View>
      {dicas.aberta === "entrou" ? (
        <BalaoDica aoTocar={dicas.fechar}>
          <ItensDica itens={[...itensEntrou, "Resgates de investimento e dinheiro entre suas contas não entram aqui."]} />
        </BalaoDica>
      ) : null}
      {temInvest ? (
        <>
          <Linha estilo={{ justifyContent: "space-between", marginTop: 10 }}>
            <Linha estilo={{ gap: 5 }}>
              <Texto sec tamanho={13}>Investimentos</Texto>
              <IconeDica aberta={dicas.aberta === "investimentos"} aoTocar={() => dicas.alternar("investimentos")} />
            </Linha>
            <Texto tamanho={14} cor={balanco > 0.005 ? c.alerta : balanco < -0.005 ? c.entrada : c.textoSec}>
              {dinheiro(Math.abs(balanco))} {lado}
              {proporcao}
            </Texto>
          </Linha>
          {dicas.aberta === "investimentos" ? (
            <BalaoDica aoTocar={dicas.fechar}>
              <ItensDica
                itens={[`Resgatado: ${dinheiro(resumo.resgatado)}`, `Aplicado: ${dinheiro(resumo.aplicado)}`, frase, "Aplicar e resgatar não contam em Entrou e Saiu."]}
              />
            </BalaoDica>
          ) : null}
        </>
      ) : null}
    </View>
  );
}
