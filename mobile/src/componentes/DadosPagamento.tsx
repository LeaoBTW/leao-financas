// Quem pagou e quem recebeu: nome, CPF/CNPJ, banco, agência, conta, estabelecimento e detalhes do Pix/boleto.
import { Text, View } from "react-native";
import { useQuery } from "@tanstack/react-query";
import type { DadosPagamento, Transacao } from "@/dados/consultas";
import { consultarCnpj, formatarDocumento, nomeBanco, tipoDocumento } from "@/lib/documentos";
import { ehIntermediador, estabelecimentoReal } from "@/lib/estabelecimento";
import { useCores } from "@/tema";
import { BotaoCopiar } from "./BotaoCopiar";
import { Cartao, Linha, Secao, Texto, ESCALA_MAX } from "./ui";

/** `copiar`: true copia o valor como aparece; "digitos" copia só os números (CPF/CNPJ, linha digitável). */
function Campo({ rotulo, valor, nota, copiar }: { rotulo: string; valor: string | null | undefined; nota?: string; copiar?: true | "digitos" }) {
  const c = useCores();
  if (!valor) return null;
  const paraCopiar = copiar === "digitos" ? valor.replace(/\D/g, "") || valor : valor;
  return (
    <Linha estilo={{ justifyContent: "space-between", paddingVertical: 5, alignItems: "flex-start" }}>
      <Texto sec tamanho={14}>{rotulo}</Texto>
      <View style={{ flex: 1, marginLeft: 16 }}>
        <Text maxFontSizeMultiplier={ESCALA_MAX} selectable style={{ color: c.texto, fontSize: 14, textAlign: "right" }}>
          {valor}
        </Text>
        {nota ? (
          <Texto sec tamanho={11} estilo={{ textAlign: "right" }}>{nota}</Texto>
        ) : null}
      </View>
      {/* Documento mascarado pelo banco (***.123.456-**) não adianta copiar. */}
      {copiar && !valor.includes("*") ? <BotaoCopiar texto={paraCopiar} /> : null}
    </Linha>
  );
}

/** Nome público da empresa quando o banco só mandou o CNPJ. */
function useEmpresa(documento: string | null, jaTemNome: boolean) {
  const d = (documento ?? "").replace(/\D/g, "");
  return useQuery({
    queryKey: ["cnpj", d],
    enabled: d.length === 14 && !jaTemNome,
    staleTime: 30 * 86_400_000,
    queryFn: () => consultarCnpj(d),
  });
}

/** Linha discreta no fim do bloco: "Não informado pelo banco: CPF/CNPJ, agência." */
function Faltando({ itens }: { itens: (string | false | null | undefined)[] }) {
  const lista = itens.filter(Boolean) as string[];
  if (!lista.length) return null;
  return (
    <Texto sec tamanho={12} estilo={{ marginTop: 6 }}>
      Não informado pelo banco: {lista.join(", ")}.
    </Texto>
  );
}

function Lado({
  titulo,
  nome,
  documento,
  banco,
  agencia,
  conta,
}: {
  titulo: string;
  nome: string | null;
  documento: string | null;
  banco: string | null;
  agencia: string | null;
  conta: string | null;
}) {
  const empresa = useEmpresa(documento, !!nome);
  const nomePublico = empresa.data?.fantasia || empresa.data?.razao || null;
  if (!nome && !documento && !banco && !agencia && !conta) return null;
  return (
    <>
      <Secao titulo={titulo} />
      <Cartao estilo={{ paddingVertical: 10 }}>
        <Campo rotulo="Nome" valor={nome ?? nomePublico} nota={!nome && nomePublico ? "pelo CNPJ, na Receita Federal" : undefined} />
        {!nome && nomePublico && empresa.data?.razao && empresa.data.razao !== nomePublico ? (
          <Campo rotulo="Razão social" valor={empresa.data.razao} />
        ) : null}
        <Campo rotulo={tipoDocumento(documento)} valor={formatarDocumento(documento)} copiar="digitos" />
        <Campo rotulo="Banco" valor={nomeBanco(banco)} />
        <Campo rotulo="Agência" valor={agencia} copiar />
        <Campo rotulo="Conta" valor={conta} copiar />
        <Faltando
          itens={[
            !nome && !nomePublico && !empresa.isLoading && "nome",
            !documento && "CPF/CNPJ",
            !banco && "banco",
            !agencia && "agência",
            !conta && "conta",
          ]}
        />
      </Cartao>
    </>
  );
}

const METODOS: Record<string, string> = { PIX: "Pix", TED: "TED", DOC: "DOC", BOLETO: "Boleto", TEF: "Transferência" };

export function PartesDoPagamento({ t }: { t: Transacao & DadosPagamento }) {
  const c = useCores();
  const estabelecimentoSemRazao = !t.estabelecimento_razao;
  const empresa = useEmpresa(t.estabelecimento_documento, !estabelecimentoSemRazao);
  if (t.manual) return null;

  const pagador = (
    <Lado
      key="pagador"
      titulo={t.sentido === "saida" ? "De onde saiu" : "Quem pagou"}
      nome={t.pagador_nome}
      documento={t.pagador_documento}
      banco={t.pagador_banco}
      agencia={t.pagador_agencia}
      conta={t.pagador_conta}
    />
  );
  const recebedor = (
    <Lado
      key="recebedor"
      titulo={t.sentido === "saida" ? "Quem recebeu" : "Para onde foi"}
      nome={t.recebedor_nome}
      documento={t.recebedor_documento}
      banco={t.recebedor_banco}
      agencia={t.recebedor_agencia}
      conta={t.recebedor_conta}
    />
  );
  const temLados = [t.pagador_nome, t.pagador_documento, t.pagador_conta, t.recebedor_nome, t.recebedor_documento, t.recebedor_conta].some(Boolean);
  const temEstabelecimento = !!(t.estabelecimento || t.estabelecimento_razao || t.estabelecimento_documento || t.cartao_final);
  const temPagamento = !!(t.pagamento_metodo || t.pagamento_mensagem || t.pagamento_referencia || t.boleto_linha);
  const razaoPublica = empresa.data?.razao ?? null;
  // Compra por intermediador (PicPay, Mercado Pago...): a loja vem da descrição; razão social e CNPJ são do intermediador.
  const intermediador = ehIntermediador(t.estabelecimento_razao) || ehIntermediador(t.estabelecimento);
  const loja = estabelecimentoReal(t.descricao, t.estabelecimento);

  return (
    <>
      {t.sentido === "saida" ? [recebedor, pagador] : [pagador, recebedor]}

      {temEstabelecimento ? (
        <>
          <Secao titulo="Estabelecimento" />
          <Cartao estilo={{ paddingVertical: 10 }}>
            <Campo rotulo="Nome" valor={loja} />
            <Campo
              rotulo={intermediador ? "Pago via" : "Razão social"}
              valor={t.estabelecimento_razao ?? razaoPublica ?? (intermediador ? t.estabelecimento : null)}
              nota={!t.estabelecimento_razao && razaoPublica ? "pelo CNPJ, na Receita Federal" : undefined}
            />
            <Campo rotulo={intermediador ? "CNPJ do intermediador" : "CNPJ"} valor={formatarDocumento(t.estabelecimento_documento)} copiar="digitos" />
            <Campo rotulo="Cartão" valor={t.cartao_final ? `final ${t.cartao_final.replace(/\D/g, "").slice(-4) || t.cartao_final}` : null} />
            <Faltando
              itens={[
                !loja && "nome",
                !t.estabelecimento_razao && !razaoPublica && !empresa.isLoading && "razão social",
                !t.estabelecimento_documento && "CNPJ",
              ]}
            />
            {intermediador ? (
              <Texto sec tamanho={12} estilo={{ marginTop: 4 }}>
                A compra passou por um intermediador: o nome da loja vem da descrição; razão social e CNPJ são do intermediador, não da loja.
              </Texto>
            ) : t.conta_tipo === "CREDIT" ? (
              <Texto sec tamanho={12} estilo={{ marginTop: 4 }}>
                É o nome registrado na maquininha. Em carteiras e intermediadores (Samsung Pay, PicPay, Mercado Pago, PagSeguro) costuma aparecer o intermediador, não a loja.
              </Texto>
            ) : null}
          </Cartao>
        </>
      ) : null}

      {temPagamento ? (
        <>
          <Secao titulo="Detalhes do pagamento" />
          <Cartao estilo={{ paddingVertical: 10 }}>
            <Campo rotulo="Tipo" valor={t.pagamento_metodo ? METODOS[t.pagamento_metodo] ?? t.pagamento_metodo : null} />
            <Campo rotulo="Mensagem" valor={t.pagamento_mensagem} copiar />
            <Campo rotulo="Identificador" valor={t.pagamento_referencia} copiar />
            <Campo rotulo="Linha digitável" valor={t.boleto_linha} copiar="digitos" />
          </Cartao>
        </>
      ) : null}

      {!temLados && !temEstabelecimento && !temPagamento ? (
        <Texto sec tamanho={12} estilo={{ marginTop: 4, marginBottom: 8, color: c.textoSec }}>
          O banco não enviou dados de quem pagou ou recebeu nesta transação.
        </Texto>
      ) : null}
    </>
  );
}
