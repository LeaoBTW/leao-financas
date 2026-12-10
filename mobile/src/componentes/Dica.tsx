// Interrogação pequena ao lado de um texto; ao tocar, abre um balão com a explicação logo abaixo.
import { type ReactNode, useState } from "react";
import { Pressable, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useCores } from "@/tema";
import { Texto } from "./ui";

/** Só o ícone "?" (para quando o balão precisa abrir em outro lugar, ex.: largura toda do cartão). */
export function IconeDica({ aberta, aoTocar }: { aberta: boolean; aoTocar: () => void }) {
  const c = useCores();
  return (
    <Pressable onPress={aoTocar} hitSlop={12} accessibilityRole="button" accessibilityLabel="Explicação">
      <Ionicons name={aberta ? "help-circle" : "help-circle-outline"} size={16} color={aberta ? c.primaria : c.textoSec} />
    </Pressable>
  );
}

/** O balão da explicação, sem o ícone (par do IconeDica). */
export function BalaoDica({ children, aoTocar }: { children: ReactNode; aoTocar?: () => void }) {
  const c = useCores();
  return (
    <Pressable onPress={aoTocar} disabled={!aoTocar} style={{ marginTop: 8, marginBottom: 4 }}>
      <View style={{ backgroundColor: c.trilho, borderRadius: 10, borderWidth: 1, borderColor: c.borda, paddingHorizontal: 12, paddingVertical: 9 }}>
        {typeof children === "string" ? (
          <Texto tamanho={12} estilo={{ lineHeight: 17 }}>{children}</Texto>
        ) : (
          children
        )}
      </View>
    </Pressable>
  );
}

export function ComDica({
  children,
  dica,
  estilo,
  fecharAoTocar = true,
}: {
  children: ReactNode;
  dica: ReactNode;
  estilo?: object;
  /** false quando o balão tem botões ou campos dentro. */
  fecharAoTocar?: boolean;
}) {
  const c = useCores();
  const [aberta, setAberta] = useState(false);
  return (
    <View style={estilo}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
        {children}
        <Pressable onPress={() => setAberta((v) => !v)} hitSlop={12} accessibilityRole="button" accessibilityLabel="Explicação">
          <Ionicons name={aberta ? "help-circle" : "help-circle-outline"} size={16} color={aberta ? c.primaria : c.textoSec} />
        </Pressable>
      </View>
      {aberta ? (
        <Pressable onPress={() => setAberta(false)} disabled={!fecharAoTocar} style={{ marginTop: 6, marginBottom: 4 }}>
          <View
            style={{
              width: 10,
              height: 10,
              marginLeft: 14,
              marginBottom: -5,
              transform: [{ rotate: "45deg" }],
              backgroundColor: c.trilho,
              borderLeftWidth: 1,
              borderTopWidth: 1,
              borderColor: c.borda,
              zIndex: 1,
            }}
          />
          <View style={{ backgroundColor: c.trilho, borderRadius: 10, borderWidth: 1, borderColor: c.borda, paddingHorizontal: 12, paddingVertical: 9 }}>
            {typeof dica === "string" ? (
              <Texto tamanho={12} estilo={{ lineHeight: 17 }}>{dica}</Texto>
            ) : (
              dica
            )}
          </View>
        </Pressable>
      ) : null}
    </View>
  );
}

/** Lista de itens dentro de um balão. */
export function ItensDica({ itens }: { itens: string[] }) {
  return (
    <View style={{ gap: 5 }}>
      {itens.map((t) => (
        <Texto key={t} tamanho={12} estilo={{ lineHeight: 17 }}>
          • {t}
        </Texto>
      ))}
    </View>
  );
}

/** Título de seção (como Secao) com "?" ao lado e o balão embaixo, na largura toda. */
export function SecaoComDica({ titulo, dica, acao }: { titulo: string; dica: ReactNode; acao?: ReactNode }) {
  const c = useCores();
  const [aberta, setAberta] = useState(false);
  return (
    <View style={{ marginTop: 8, marginBottom: 8 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
        <Texto sec forte tamanho={13} estilo={{ textTransform: "uppercase", letterSpacing: 0.5, color: c.textoSec }}>
          {titulo}
        </Texto>
        <IconeDica aberta={aberta} aoTocar={() => setAberta((v) => !v)} />
        <View style={{ flex: 1 }} />
        {acao}
      </View>
      {aberta ? <BalaoDica aoTocar={() => setAberta(false)}>{typeof dica === "string" ? <Texto tamanho={12} estilo={{ lineHeight: 17 }}>{dica}</Texto> : dica}</BalaoDica> : null}
    </View>
  );
}

/** Texto da explicação e, tocando em "Ver exemplos", a lista de exemplos. */
function ComExemplos({ texto, exemplos, outro }: { texto: string; exemplos: string[]; outro: string }) {
  const c = useCores();
  const [ver, setVer] = useState(false);
  return (
    <View>
      <Texto tamanho={12} estilo={{ lineHeight: 17 }}>{texto}</Texto>
      <Pressable onPress={() => setVer((v) => !v)} hitSlop={8} style={{ marginTop: 6, alignSelf: "flex-start" }}>
        <Texto tamanho={12} forte cor={c.primaria}>{ver ? "Esconder exemplos" : "Ver exemplos"}</Texto>
      </Pressable>
      {ver ? (
        <View style={{ marginTop: 6, gap: 3 }}>
          {exemplos.map((e) => (
            <Texto key={e} tamanho={12}>• {e}</Texto>
          ))}
          <Texto sec tamanho={12} estilo={{ marginTop: 4, lineHeight: 17 }}>{outro}</Texto>
        </View>
      ) : null}
    </View>
  );
}

const JUNTOS = "Juntos: o Pix para o pedreiro Jorge tem a categoria “Pagamento de pedreiro” (o tipo) e a tag “Reforma da casa 2” (o motivo).";

/** Categoria × tag (pedido do dono, 09/10): mesmo texto e exemplos em todo lugar. */
export const DICA_CATEGORIA = (
  <ComExemplos
    texto="Categoria é o tipo do gasto. Cada gasto tem uma só, e é por ela que o app soma os gráficos e os orçamentos. Para juntar gastos de tipos diferentes por um motivo seu (ex.: uma viagem), use tags."
    exemplos={[
      "Combustível",
      "Mercado",
      "Aluguel",
      "Conta de luz",
      "Restaurantes",
      "Farmácia",
      "Academia",
      "Streaming (Netflix, Spotify)",
      "Uber e táxi",
      "Pagamento de pedreiro (ou “Pedreiro Jorge”)",
    ]}
    outro={JUNTOS}
  />
);
export const DICA_TAG = (
  <ComExemplos
    texto="Tag junta gastos de categorias diferentes por um motivo seu. Um gasto pode ter várias tags, mas só uma categoria (o tipo do gasto)."
    exemplos={[
      "Viagem Bariloche (passagem, hotel, comida, passeio)",
      "Reforma da casa 2 (material, pedreiro, móveis)",
      "Pets (ração, veterinário, banho)",
      "Supérfluos (o que dava para evitar)",
      "Presentes de Natal",
      "Imposto de Renda (saúde e educação para declarar)",
      "Casamento da Ana",
      "Faculdade",
      "Carro novo (entrada, documentos, seguro)",
      "Aniversário do Pedro",
    ]}
    outro={JUNTOS}
  />
);
