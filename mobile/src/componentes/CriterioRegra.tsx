// Critério de uma regra de categoria: descrição, nome ou CPF/CNPJ do outro lado,
// "contém" ou "exatamente igual", e se vale para saídas, entradas ou as duas.
// Mostra quantas transações a regra pegaria antes de criar.
import { useEffect, useState } from "react";
import { View } from "react-native";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/lib/supabase";
import { formatarDocumento, tipoDocumento } from "@/lib/documentos";
import { useCores } from "@/tema";
import { ComDica, ItensDica } from "./Dica";
import { Campo, Chip, Texto } from "./ui";

export type CampoRegra = "descricao" | "nome" | "documento";
export type ModoRegra = "contem" | "exato";
export type SentidoRegra = "ambos" | "saida" | "entrada";

export interface Criterio {
  campo: CampoRegra;
  modo: ModoRegra;
  sentido: SentidoRegra;
  texto: string;
}

export interface SugestoesRegra {
  documento?: string | null;
  nome?: string | null;
  descricao?: string | null;
  trecho?: string | null;
}

export const CRITERIO_VAZIO: Criterio = { campo: "descricao", modo: "contem", sentido: "ambos", texto: "" };

const soDigitos = (t: string) => t.replace(/\D/g, "");

/** CPF/CNPJ completo (o banco às vezes manda escondido, com asteriscos: aí não serve para regra). */
const documentoCompleto = (d: string | null | undefined): string | null =>
  d && !d.includes("*") && [11, 14].includes(soDigitos(d).length) ? d : null;

export function criterioValido(c: Criterio): boolean {
  if (c.campo === "documento") return [11, 14].includes(soDigitos(c.texto).length);
  return c.texto.trim().length >= (c.modo === "exato" ? 2 : 3);
}

/** Campos prontos para gravar em category_rules. */
export function camposDaRegra(c: Criterio) {
  return {
    campo: c.campo,
    modo: c.campo === "documento" ? "exato" : c.modo,
    sentido: c.sentido,
    texto_contem: c.campo === "documento" ? soDigitos(c.texto) : c.texto.trim().replace(/\s+/g, " "),
  };
}

/** Critério inicial a partir de uma transação: CPF/CNPJ do outro lado, se houver; senão nome; senão descrição. */
export function criterioSugerido(s: SugestoesRegra, sentido: "entrada" | "saida"): Criterio {
  const doc = documentoCompleto(s.documento);
  if (doc) return { campo: "documento", modo: "exato", sentido, texto: formatarDocumento(doc) ?? doc };
  if (s.nome) return { campo: "nome", modo: "contem", sentido, texto: s.nome };
  return { campo: "descricao", modo: "contem", sentido: "ambos", texto: s.trecho ?? s.descricao ?? "" };
}

/** Explicação de qual regra vence quando mais de uma serve (usada aqui e na tela de regras). */
export const DICA_PRIORIDADE = [
  "Se mais de uma regra servir para a mesma transação, vale a mais específica:",
  "CPF/CNPJ vence nome, e nome vence descrição.",
  "“Exatamente igual” vence “Contém”.",
  "Se ainda empatar: a de texto mais longo; depois, a mais nova.",
  "Categoria que você escolheu à mão numa transação nunca é trocada por regra. Para a regra valer nela, abra a transação e toque em “Voltar à categoria automática”.",
];

const SENTIDOS: Record<string, string> = { saida: "só quando você paga", entrada: "só quando você recebe" };

/** "Descrição contém “Bolada”", "CPF 123.456.789-01 · só quando você paga"... */
export function descreverCriterio(r: { campo?: string | null; modo?: string | null; sentido?: string | null; texto_contem: string }): string {
  const sufixo = r.sentido && SENTIDOS[r.sentido] ? ` · ${SENTIDOS[r.sentido]}` : "";
  if (r.campo === "documento") return `${tipoDocumento(r.texto_contem)} ${formatarDocumento(r.texto_contem)}${sufixo}`;
  const quem = r.campo === "nome" ? "Nome de quem paga/recebe" : "Descrição";
  const verbo = r.modo === "exato" ? "é exatamente" : "contém";
  return `${quem} ${verbo} “${r.texto_contem}”${sufixo}`;
}

function usePrevia(c: Criterio) {
  const [atrasado, setAtrasado] = useState(c);
  useEffect(() => {
    const id = setTimeout(() => setAtrasado(c), 400);
    return () => clearTimeout(id);
  }, [c.campo, c.modo, c.sentido, c.texto]);
  const g = camposDaRegra(atrasado);
  return useQuery({
    queryKey: ["previa-regra", g.campo, g.modo, g.sentido, g.texto_contem],
    enabled: criterioValido(atrasado),
    queryFn: async () => {
      const { data, error } = await supabase().rpc("previa_regra", {
        p_campo: g.campo,
        p_modo: g.modo,
        p_texto: g.texto_contem,
        p_sentido: g.sentido,
      });
      if (error) throw new Error(error.message);
      const linha = (Array.isArray(data) ? data[0] : data) as { total: number; manuais: number } | undefined;
      return { total: Number(linha?.total ?? 0), manuais: Number(linha?.manuais ?? 0) };
    },
  });
}

export function CriterioRegra({
  valor,
  aoMudar,
  sugestoes = {},
}: {
  valor: Criterio;
  aoMudar: (c: Criterio) => void;
  sugestoes?: SugestoesRegra;
}) {
  const c = useCores();
  const previa = usePrevia(valor);
  const ehTexto = valor.campo !== "documento";
  // Aberto a partir de uma transação (Classificar gastos, tela da transação): sabe se ela tem o CPF/CNPJ.
  const deUmaTransacao = "documento" in sugestoes;
  const documento = documentoCompleto(sugestoes.documento);

  function trocarCampo(campo: CampoRegra) {
    let texto = "";
    if (campo === "documento") texto = documento ? formatarDocumento(documento) ?? documento : "";
    else if (campo === "nome") texto = sugestoes.nome ?? "";
    else texto = (valor.modo === "exato" ? sugestoes.descricao : sugestoes.trecho ?? sugestoes.descricao) ?? "";
    aoMudar({ ...valor, campo, modo: campo === "documento" ? "exato" : valor.modo, texto });
  }

  function trocarModo(modo: ModoRegra) {
    let texto = valor.texto;
    if (valor.campo === "descricao" && sugestoes.descricao) {
      // Troca a sugestão junto: trecho para "contém", descrição inteira para "exatamente".
      if (modo === "exato" && texto === (sugestoes.trecho ?? "")) texto = sugestoes.descricao;
      if (modo === "contem" && texto === sugestoes.descricao && sugestoes.trecho) texto = sugestoes.trecho;
    }
    aoMudar({ ...valor, modo, texto });
  }

  const rotulo =
    valor.campo === "documento"
      ? "Quando o CPF/CNPJ do outro lado for"
      : `Quando ${valor.campo === "nome" ? "o nome do outro lado" : "a descrição"} ${valor.modo === "exato" ? "for exatamente" : "contiver"}`;

  return (
    <View>
      <ComDica dica={<ItensDica itens={DICA_PRIORIDADE} />} estilo={{ marginBottom: 8 }}>
        <Texto sec tamanho={13}>Olhar para</Texto>
      </ComDica>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, marginBottom: 12 }}>
        <Chip rotulo="Descrição" ativo={valor.campo === "descricao"} onPress={() => trocarCampo("descricao")} />
        <Chip rotulo="Nome" ativo={valor.campo === "nome"} onPress={() => trocarCampo("nome")} />
        <Chip rotulo="CPF/CNPJ" ativo={valor.campo === "documento"} onPress={() => trocarCampo("documento")} />
      </View>
      {valor.campo !== "descricao" ? (
        <Texto sec tamanho={12} estilo={{ marginTop: -4, marginBottom: 10 }}>
          Do outro lado: quem recebeu quando você paga, quem pagou quando você recebe.
        </Texto>
      ) : null}
      {valor.campo === "documento" ? (
        <ComDica
          estilo={{ marginTop: -4, marginBottom: 10 }}
          dica={
            <ItensDica
              itens={[
                "Só funciona quando o banco envia o CPF/CNPJ do outro lado. Sem ele, a regra não pega a transação; para esses casos, crie também uma regra por nome ou descrição.",
                "Cuidado com intermediadores (PicPay, Mercado Pago, PagSeguro, Stone, Cielo): o CNPJ deles aparece em compras de lojas bem diferentes.",
              ]}
            />
          }
        >
          <Texto sec tamanho={12}>Quando usar CPF/CNPJ</Texto>
        </ComDica>
      ) : null}

      {valor.campo === "documento" && deUmaTransacao && !documento ? (
        <Texto tamanho={13} cor={c.alerta} estilo={{ marginTop: -2, marginBottom: 10 }}>
          {sugestoes.documento
            ? "O banco mandou o CPF/CNPJ do outro lado escondido (com asteriscos), então não dá para preencher. Digite, se souber, ou use Nome ou Descrição."
            : "Esta transação não tem o CPF/CNPJ do outro lado (o banco não enviou), então não dá para preencher. Digite, se souber, ou use Nome ou Descrição."}
        </Texto>
      ) : null}

      {ehTexto ? (
        <ComDica
          estilo={{ marginBottom: 8 }}
          dica={
            <ItensDica
              itens={[
                "Contém: pega qualquer texto que tenha o trecho. “BOLADA” pega Clube Bolada e Cervejaria Bolada.",
                "Exatamente igual: só o texto idêntico. “Clube Bolada” não pega “Clube Bolada 2”.",
                "Maiúsculas, minúsculas e espaços a mais não fazem diferença.",
                "Símbolos como % e _ contam como texto normal: “50%” procura exatamente “50%”.",
                "Acentos fazem diferença: “credito” não pega “crédito”. Digite como aparece no extrato.",
              ]}
            />
          }
        >
          <Texto sec tamanho={13}>Como comparar</Texto>
        </ComDica>
      ) : null}
      {ehTexto ? (
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, marginBottom: 12 }}>
          <Chip rotulo="Contém" ativo={valor.modo === "contem"} onPress={() => trocarModo("contem")} />
          <Chip rotulo="Exatamente igual" ativo={valor.modo === "exato"} onPress={() => trocarModo("exato")} />
        </View>
      ) : null}

      <Campo
        rotulo={rotulo}
        value={valor.texto}
        onChangeText={(texto: string) => aoMudar({ ...valor, texto })}
        keyboardType={valor.campo === "documento" ? "number-pad" : "default"}
        autoCapitalize={valor.campo === "documento" ? "none" : "characters"}
        placeholder={valor.campo === "documento" ? "Só números" : valor.modo === "exato" ? "Ex.: CLUBE BOLADA" : "Ex.: BOLADA"}
        ajuda={
          valor.campo === "documento"
            ? valor.texto && !criterioValido(valor)
              ? "CPF tem 11 números; CNPJ, 14."
              : sugestoes.nome
                ? `Nesta transação: ${sugestoes.nome}`
                : undefined
            : valor.modo === "contem"
              ? "Pega qualquer texto que tenha este trecho."
              : "Só o texto idêntico."
        }
      />

      <ComDica
        estilo={{ marginBottom: 8 }}
        dica="Pagar e receber: a regra vale nos dois sentidos. Útil limitar quando a mesma pessoa aparece nos dois, por exemplo Pix da sua mãe para você (Mesada) e seu Pix para ela (Família)."
      >
        <Texto sec tamanho={13}>Vale para</Texto>
      </ComDica>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, marginBottom: 10 }}>
        <Chip rotulo="Pagar e receber" ativo={valor.sentido === "ambos"} onPress={() => aoMudar({ ...valor, sentido: "ambos" })} />
        <Chip rotulo="Só quando pago" ativo={valor.sentido === "saida"} onPress={() => aoMudar({ ...valor, sentido: "saida" })} />
        <Chip rotulo="Só quando recebo" ativo={valor.sentido === "entrada"} onPress={() => aoMudar({ ...valor, sentido: "entrada" })} />
      </View>

      {criterioValido(valor) ? (
        <ComDica
          estilo={{ marginBottom: 4 }}
          dica="É quantas transações já salvas combinam com o critério. Se uma regra mais forte também servir para alguma delas, a mais forte vence. Transações novas que combinarem entram sozinhas."
        >
        <Texto tamanho={13} cor={previa.data && previa.data.total > 50 ? c.alerta : c.textoSec} estilo={{ flexShrink: 1 }}>
          {previa.isError
            ? "Não foi possível contar agora (sem internet?). A regra funciona do mesmo jeito."
            : previa.isLoading || !previa.data
            ? "Contando transações…"
            : previa.data.total === 0
              ? "Nenhuma transação hoje combina; vale para as próximas."
              : `Pega ${previa.data.total} ${previa.data.total === 1 ? "transação" : "transações"}${
                  previa.data.manuais ? ` (${previa.data.manuais} com categoria escolhida à mão não mudam)` : ""
                }${previa.data.total > 50 ? ". Confira se não ficou ampla demais." : "."}`}
        </Texto>
        </ComDica>
      ) : null}
    </View>
  );
}
