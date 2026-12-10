// Rosca + lista com valores e porcentagens. Usada em Análise (categorias e tags) e na tela Tags.
// - Tocar numa linha (ou numa fatia) esconde aquele item do gráfico; tocar de novo mostra.
//   As porcentagens passam a ser sobre o que ficou visível. "Redefinir gráfico" mostra tudo de novo.
// - Com mais de 6 itens, os menores viram "Outros"; "Expandir" mostra todos.
// - `reiniciarCom` (ex.: o mês): quando muda, o gráfico volta ao normal.
import { useEffect, useMemo, useState } from "react";
import { Pressable, View } from "react-native";
import { usePrivacidade } from "@/contexto/Privacidade";
import { useCores } from "@/tema";
import { Rosca } from "./Graficos";
import { Linha, Texto } from "./ui";

export interface ItemRosca {
  chave: string;
  nome: string;
  valor: number;
  /** Cor própria (ex.: cor da tag); sem ela, usa a paleta do tema. */
  cor?: string | null;
}

const MAXIMO = 6;
const OUTROS = "__outros";

export function RoscaDetalhada({
  itens,
  reiniciarCom,
  tamanho = 180,
}: {
  itens: ItemRosca[];
  reiniciarCom?: unknown;
  tamanho?: number;
}) {
  const c = useCores();
  const { dinheiro } = usePrivacidade();
  const [ocultos, setOcultos] = useState<Set<string>>(new Set());
  const [expandido, setExpandido] = useState(false);

  // Trocar de mês (ou de período) volta o gráfico ao normal.
  useEffect(() => {
    setOcultos(new Set());
    setExpandido(false);
  }, [reiniciarCom]);

  const ordenados = useMemo(() => [...itens].filter((i) => i.valor > 0).sort((a, b) => b.valor - a.valor), [itens]);
  const temOutros = ordenados.length > MAXIMO + 1;

  const fatias = useMemo(() => {
    // Depois das cores da paleta, cores extras bem separadas no círculo de matizes.
    const cor = (i: number) =>
      i < c.serie.length - 1 ? c.serie[i] : `hsl(${Math.round((i * 137.5) % 360)}, 55%, ${c.escuro ? 62 : 46}%)`;
    const comCor = ordenados.map((g, i) => ({ chave: g.chave, nome: g.nome, valor: g.valor, cor: g.cor || cor(i) }));
    if (expandido || !temOutros) return comCor;
    const principais = comCor.slice(0, MAXIMO);
    const resto = comCor.slice(MAXIMO).reduce((s, g) => s + g.valor, 0);
    principais.push({ chave: OUTROS, nome: "Outros", valor: resto, cor: c.serie[c.serie.length - 1] });
    return principais;
  }, [ordenados, expandido, temOutros, c.serie, c.escuro]);

  const visiveis = fatias.filter((f) => !ocultos.has(f.chave));
  const totalVisivel = visiveis.reduce((s, f) => s + f.valor, 0);

  function alternar(chave: string) {
    setOcultos((atual) => {
      const novo = new Set(atual);
      if (novo.has(chave)) novo.delete(chave);
      else novo.add(chave);
      return novo;
    });
  }

  return (
    <View>
      <View style={{ alignItems: "center", marginBottom: ocultos.size ? 4 : 16 }}>
        <Rosca fatias={visiveis} tamanho={tamanho} aoTocar={alternar} />
      </View>
      {ocultos.size ? (
        <Pressable onPress={() => setOcultos(new Set())} hitSlop={8} style={{ alignSelf: "center", marginBottom: 12 }}>
          <Texto sec tamanho={12}>Redefinir gráfico</Texto>
        </Pressable>
      ) : null}
      {fatias.map((f) => {
        const oculto = ocultos.has(f.chave);
        return (
          <Pressable key={f.chave} onPress={() => alternar(f.chave)}>
            <Linha estilo={{ paddingVertical: 5, opacity: oculto ? 0.45 : 1 }}>
              <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: oculto ? c.trilho : f.cor }} />
              <Texto tamanho={14} linhas={1} estilo={{ flex: 1, textDecorationLine: oculto ? "line-through" : "none" }}>
                {f.nome}
              </Texto>
              <Texto sec tamanho={12}>{oculto ? "—" : `${Math.round((f.valor / (totalVisivel || 1)) * 100)}%`}</Texto>
              <Texto forte tamanho={14} estilo={{ textDecorationLine: oculto ? "line-through" : "none" }}>
                {dinheiro(f.valor)}
              </Texto>
            </Linha>
          </Pressable>
        );
      })}
      {temOutros ? (
        <Pressable
          onPress={() => {
            // As fatias mudam (o "Outros" some ou volta): começa de novo sem nada escondido.
            setOcultos(new Set());
            setExpandido((v) => !v);
          }}
          hitSlop={8}
          style={{ alignSelf: "flex-start", marginTop: 4, marginLeft: 22 }}
        >
          <Texto tamanho={12} cor={c.primaria}>{expandido ? "Recolher" : "Expandir"}</Texto>
        </Pressable>
      ) : null}
    </View>
  );
}
