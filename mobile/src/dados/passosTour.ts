// Textos do tour pelo aplicativo, parte por parte. Cada passo destaca um <AlvoTour id="..."> da tela.
// Passo "opcional" some quando a pessoa não tem aquilo (ex.: sem cartão, sem transação no mês).
import type { QueryClient } from "@tanstack/react-query";
import type { ParteTour } from "@/contexto/Tour";
import type { Transacao } from "./consultas";

/** Uma transação de verdade (a saída mais recente que não é transferência) para mostrar a tela da transação. */
function transacaoDeExemplo(qc: QueryClient): string | null {
  for (const [, lista] of qc.getQueriesData<Transacao[]>({ queryKey: ["transacoes", "recentes"] })) {
    const t = (lista ?? []).find((x) => x.sentido === "saida" && !x.interno && !x.manual) ?? (lista ?? [])[0];
    if (t) return `/transacao/${encodeURIComponent(t.id)}`;
  }
  return null;
}

export const PARTES_TOUR: ParteTour[] = [
  {
    id: "inicio",
    nome: "Início",
    tela: "/",
    passos: [
      {
        alvo: "inicio.topo",
        titulo: "Botões do topo",
        texto: "O olho esconde os valores (bom para usar em público). O + cria um lançamento manual, como um gasto em dinheiro. O primeiro ícone escolhe e ordena os blocos do Início.",
      },
      {
        alvo: "inicio.atualizado",
        titulo: "Quando os bancos atualizaram",
        texto: "Mostra quando os bancos mandaram dados pela última vez. Toque no ? para ver banco por banco. Para buscar agora, puxe a tela para baixo.",
      },
      {
        alvo: "inicio.saldo",
        opcional: true,
        titulo: "Saldo em contas",
        texto: "Soma das suas contas. Arraste os blocos para o lado para ver cada conta; tocar numa conta abre as transações dela.",
      },
      {
        alvo: "inicio.cartoes",
        opcional: true,
        titulo: "Cartões",
        texto: "Cada cartão mostra o limite usado no total e quanto ainda está livre. A fatura de cada mês fica na aba Cartões.",
      },
      {
        alvo: "inicio.livre",
        opcional: true,
        titulo: "Quanto posso gastar",
        texto: "Quanto ainda dá para gastar no mês, pela sua renda e pelo que já saiu, e quanto dá por dia. Toque no ? do bloco para ver a conta e escolher de onde vem a renda.",
      },
      {
        alvo: "inicio.fixos",
        opcional: true,
        titulo: "Gastos fixos",
        texto: "Aluguel, contas e assinaturas que se repetem todo mês: o total por mês e quanto ainda falta pagar neste mês. O app sugere os que encontra nas suas transações; toque para ver e confirmar.",
      },
      {
        alvo: "inicio.classificar",
        opcional: true,
        titulo: "Classificar gastos",
        texto: "Gastos com a categoria automática que você ainda não conferiu. Toque e arraste: para a direita, está certa; para a esquerda, escolha a certa (e, se quiser, crie uma regra para os que se repetem). Quando não faltar nenhum, lá dentro tem \"Reclassificar tudo\" para conferir de novo.",
      },
      {
        alvo: "inicio.receber",
        opcional: true,
        titulo: "A receber e a pagar",
        texto: "Para combinados com outras pessoas, como \"o João me deve R$ 50\". Quando chegar um Pix com esse valor e o nome dele, o app pergunta no Início se é o pagamento e, se você confirmar, dá baixa.",
      },
      {
        alvo: "inicio.simulador",
        opcional: true,
        titulo: "Simular compra parcelada",
        texto: "Antes de comprar parcelado, veja como a compra fica nas próximas faturas de cada cartão e se o parcelado sai mais caro que à vista.",
      },
      {
        alvo: "@abas",
        titulo: "As abas",
        texto: "Aqui embaixo ficam as partes do app: Início, Transações, Análise, Cartões, Investir e Ajustes. O tour passa por cada uma.",
      },
    ],
  },
  {
    id: "transacoes",
    nome: "Transações",
    tela: "/transacoes",
    passos: [
      {
        alvo: "transacoes.busca",
        titulo: "Busca",
        texto: "Procure pela descrição, pelo nome de quem pagou ou recebeu, pelo CPF/CNPJ ou pela sua anotação. A busca olha todos os meses.",
      },
      {
        alvo: "transacoes.mes",
        titulo: "Mês",
        texto: "Troque o mês com as setas.",
      },
      {
        alvo: "transacoes.filtros",
        titulo: "Filtros",
        texto: "Tipo, conta, categoria, tag, gastos fixos e transferências entre suas contas. Arraste para o lado para ver todos.",
      },
      {
        alvo: "transacoes.botoes",
        titulo: "Exportar e lançar",
        texto: "O ícone de compartilhar exporta a lista da tela numa planilha (CSV). O + cria um lançamento manual.",
      },
      {
        alvo: "transacoes.primeira",
        opcional: true,
        titulo: "Cada transação",
        texto: "Toque para ver os detalhes. Arraste para a direita para pôr tags e para a esquerda para mudar a categoria. Compra parcelada aparece uma vez só, no dia da compra, com o valor total.",
      },
    ],
  },
  {
    id: "transacao",
    nome: "Transação aberta",
    tela: transacaoDeExemplo,
    passos: [
      {
        alvo: "transacao.valor",
        titulo: "Valor",
        texto: "O ícone ao lado do valor copia o número, pronto para colar no app do banco. CPF/CNPJ, conta e código de barras também têm o botão de copiar, mais abaixo.",
      },
      {
        alvo: "transacao.comprovantes",
        opcional: true,
        titulo: "Comprovantes",
        texto: "Anexe a foto ou o PDF do comprovante. Fica guardado junto com a transação.",
      },
      {
        alvo: "transacao.anotacao",
        opcional: true,
        titulo: "Anotação e tags",
        texto: "Escreva uma anotação (ela entra na busca) e ponha tags, como \"Viagem\" ou \"Presentes\". Em compra parcelada, a tag pode valer só para esta parcela ou para todas.",
      },
      {
        alvo: "transacao.categoria",
        opcional: true,
        titulo: "Categoria",
        texto: "Toque em Alterar para escolher a categoria. Em compra parcelada, você escolhe se vale só para esta parcela ou para todas. Depois o app oferece criar uma regra para as próximas.",
      },
      {
        alvo: "transacao.transferencia",
        opcional: true,
        titulo: "Movimento entre Contas",
        texto: "Pagar a fatura ou mandar dinheiro para outra conta sua não conta como gasto nem como entrada, para nada aparecer duas vezes. O app decide sozinho; mude aqui só se ele errou.",
      },
    ],
  },
  {
    id: "analise",
    nome: "Análise",
    tela: "/analise",
    passos: [
      {
        alvo: "analise.resumo",
        titulo: "Fechamento do mês",
        texto: "Quanto entrou, quanto saiu e quanto sobrou no mês escolhido.",
      },
      {
        alvo: "analise.categorias",
        opcional: true,
        titulo: "Gastos por categoria",
        texto: "Toque numa fatia ou numa linha para tirar a categoria do gráfico; as porcentagens se refazem. \"Redefinir gráfico\" volta tudo. Mais abaixo: tags, orçamentos e o que mais subiu.",
      },
    ],
  },
  {
    id: "cartoes",
    nome: "Cartões",
    tela: "/cartoes",
    passos: [
      {
        alvo: "cartoes.total",
        opcional: true,
        titulo: "Faturas do mês",
        texto: "Soma das faturas de todos os cartões que vencem no mês escolhido, quanto já foi pago e quanto falta.",
      },
      {
        alvo: "cartoes.primeiro",
        opcional: true,
        titulo: "Cada cartão",
        texto: "A fatura do mês: aberta, fechada ou paga, com as datas, o limite livre e os lançamentos.",
      },
      {
        alvo: "cartoes.extrato",
        opcional: true,
        titulo: "Ver no extrato",
        texto: "Abre em Transações só os lançamentos deste cartão, com busca e filtros.",
      },
      {
        alvo: "cartoes.parcelas",
        opcional: true,
        titulo: "Parcelas futuras",
        texto: "Quanto já está comprometido nos próximos meses com compras parceladas.",
      },
    ],
  },
  {
    id: "investimentos",
    nome: "Investir",
    tela: "/investimentos",
    passos: [
      {
        alvo: "investimentos.total",
        titulo: "Investimentos",
        texto: "Total investido no mês escolhido e a diferença para o mês anterior. Mais abaixo, cada tipo de investimento; toque num tipo para ver as aplicações.",
      },
    ],
  },
  {
    id: "ajustes",
    nome: "Ajustes",
    tela: "/ajustes",
    passos: [
      {
        alvo: "ajustes.sync",
        titulo: "Sincronização",
        texto: "O app busca os dados sozinho todo dia às 6h e ao abrir. Aqui dá para buscar agora ou buscar o histórico de novo. Se algum banco falhar, o aviso aparece aqui.",
      },
      {
        alvo: "ajustes.organizacao",
        titulo: "Organização",
        texto: "Categorias e regras, tags, gastos fixos, orçamentos, metas, lançamentos recorrentes e comprovantes.",
      },
      {
        alvo: "ajustes.contas",
        titulo: "Contas e dados",
        texto: "Apelidos, esconder contas, contas manuais (como dinheiro vivo) e as conexões com os bancos.",
      },
      {
        alvo: "ajustes.app",
        titulo: "App",
        texto: "Blocos do Início, notificações, aparência (cores e vibrar ao tocar) e este tour, para ver de novo quando quiser.",
      },
    ],
  },
];
