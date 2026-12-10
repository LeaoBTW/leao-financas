// "O que há de novo": uma entrada por atualização com novidade para o usuário, a MAIS NOVA PRIMEIRO.
// Quem escreve: o Claude, junto com a mudança (o texto vai no resumo para o dono aprovar antes de publicar).
// Cada celular guarda a última entrada que viu e mostra todas as mais novas que ela, juntas:
// quem pulou uma atualização vê as duas. O id nunca muda depois de publicado.
export interface Novidade {
  id: string; // data + assunto, ex.: "2026-10-07-tour"
  data: string; // como aparece no balão, ex.: "7 de outubro"
  itens: string[];
}

export const NOVIDADES: Novidade[] = [
  {
    id: "2026-10-16-escolher-categoria",
    data: "16 de outubro",
    itens: [
      "Escolher categoria ficou igual em todo o app: no lançamento manual, na tela da transação e ao arrastar um gasto em Transações abre direto a lista completa, com busca e subcategorias. No fim dela, \"+ Criar nova categoria\" avisa se já existe uma parecida.",
      "Lançamento manual sem categoria escolhida agora segue as suas regras na hora, também depois de editar a descrição (ex.: \"Abastecimento completo\" vai para a categoria da regra de Abastecimento).",
    ],
  },
  {
    id: "2026-10-15-classificar-tela",
    data: "15 de outubro",
    itens: [
      "Celular com letra grande: Classificar gastos e Revisar gastos fixos não ficam mais com o cartão por cima dos botões (quando não cabe tudo, a tela rola), e os textos do app não passam mais uns por cima dos outros nas letras maiores.",
    ],
  },
  {
    id: "2026-10-11-classificar-extrato",
    data: "11 de outubro",
    itens: [
      "Classificar gastos: ao trocar a categoria, se houver outros gastos parecidos na fila, o app pergunta se é para mudar todos ou só aquele.",
      "No cartão do gasto, \"Ver no extrato\" mostra os lançamentos da mesma conta nos dias em volta, para lembrar o que foi.",
    ],
  },
  {
    id: "2026-10-11-categorias-pluggy",
    data: "11 de outubro",
    itens: [
      "Categorias arrumadas: algumas automáticas apareciam soltas na lista (Água, Celular, Estacionamentos...). Agora cada uma fica dentro da categoria certa, ex.: Estacionamentos e Postos de gasolina dentro de Serviços automotivos, Água e Eletricidade dentro de Serviços de utilidade pública.",
      "Nas listas de categorias, escolha a ordem: Alfabética ou Personalizada (a sua arrumação). Trocar para Alfabética não apaga a sua; é só voltar para Personalizada.",
    ],
  },
  {
    id: "2026-10-10-reclassificar-busca",
    data: "10 de outubro",
    itens: [
      "Classificar gastos: quando não faltar nenhum, toque em \"Reclassificar tudo\" para conferir todos de novo. Nada é apagado: cada gasto aparece com a categoria de agora, e você mantém ou troca. O bloco do Início continua lá, mais clarinho, com 0.",
      "Ajustes › Categorias e regras ganhou uma busca, e cada regra tem um lápis para editar. Na hora de escolher uma categoria, toque no + para ver as subcategorias de dentro.",
      "Ao criar uma categoria, o app mostra as parecidas que já existem (ex.: Estacionamento acha Estacionamentos, dentro de Transporte). Toque nela para usar a que já existe.",
      "Pôr tag ou mudar a categoria de vários gastos de uma vez ficou bem mais rápido. Na compra parcelada, cada parcela aparece na fatura certa.",
    ],
  },
  {
    id: "2026-10-09-categorias",
    data: "9 de outubro",
    itens: [
      "Categorias e subcategorias do seu jeito: em Ajustes › Categorias, as suas e as da Pluggy ficam numa lista só. Toque para abrir; segure para organizar e arraste para mudar a ordem ou levar uma subcategoria para outra categoria (ex.: Estacionamento dentro de \"Carro\").",
      "O interruptor esconde uma categoria da lista de escolher. As regras ficam recolhidas, é só tocar para ver.",
      "O agrupamento vale no app todo: gráficos, orçamentos e Onde mais gastou. Em Transações, o filtro tem Categoria e Subcategoria, e dá para marcar várias de uma vez.",
      "Categoria ou tag? O ? ao lado de Categoria e de Tags explica: categoria é o tipo do gasto (mercado, combustível); tag junta gastos de tipos diferentes por um motivo seu, como uma viagem. Toque em \"Ver exemplos\".",
      "Em Transações, segure um gasto para selecionar vários e, de uma vez, pôr ou tirar uma tag ou mudar a categoria de todos (ex.: todos os gastos da viagem). Em Classificar gastos, o cartão ganhou \"+ Tag\".",
      "Sugestões de tags a um toque (Supérfluos, Viagem Bariloche, Reforma da Casa, Imposto de Renda e Presentes), na transação e em Ajustes › Tags.",
      "Em Análise, \"O que mais subiu\" ganhou \"Ver mais\". Em Personalizar Início, segure um bloco para arrastar.",
    ],
  },
  {
    id: "2026-10-09-classificar-gastos",
    data: "9 de outubro",
    itens: [
      "Novo bloco no Início: \"Classificar gastos\". Ele mostra, um por vez, os gastos com a categoria automática que você ainda não conferiu. Arraste para a direita se estiver certa, ou para a esquerda para escolher a certa.",
      "Ao escolher (ou criar uma categoria nova ali mesmo, em \"+ Criar nova categoria\"), dá para usar só naquele gasto ou criar uma regra para os que se repetem (a tela mostra quantos ela pega). Os gastos que a regra pegar saem da fila.",
      "O botão do meio desfaz o último. \"Pular\" guarda o gasto numa lista no fim da tela. Ao acabar os 50, toque em \"Classificar mais gastos\".",
    ],
  },
  {
    id: "2026-10-08-atualizacao-investimentos",
    data: "8 de outubro",
    itens: [
      "Em Ajustes, o cartão \"Atualização do app\" mostra quando o app está procurando ou baixando uma versão nova (com a porcentagem) e tem o botão \"Procurar agora\".",
      "A linha \"Investimentos\" do resumo mostra quanto do que entrou foi guardado, ex.: \"R$ 800 guardados · 29% do que entrou\".",
      "Em Análise, a nova seção \"Investimentos do mês\" lista cada aplicação e resgate.",
      "Em Análise › Por categoria, toque em \"Detalhar\" para ver categoria por categoria (ex.: Serviços automotivos vira Combustível, Estacionamento...). \"Agrupar\" volta, e o app lembra a escolha.",
    ],
  },
  {
    id: "2026-10-08-investimentos",
    data: "8 de outubro",
    itens: [
      "Resgates e aplicações de investimentos não contam mais como dinheiro que entrou ou saiu. Eles aparecem à parte, na linha \"Investimentos\" do resumo do mês (toque no ? para ver o resgatado e o aplicado).",
      "Estorno de compra no cartão agora diminui o gasto do mês, em vez de contar como entrada. E o \"Entrou\" ganhou um ? que mostra de onde veio o dinheiro.",
      "Quanto posso gastar: nova opção \"Contar resgates como renda do mês\", no ? do bloco.",
    ],
  },
  {
    id: "2026-10-08-data-pagamento",
    data: "8 de outubro",
    itens: [
      "Em Cartões, toda fatura paga mostra o dia em que foi paga (antes, alguns cartões mostravam só \"Paga\").",
      "Na transação, \"Transferência entre suas contas\" agora se chama \"Movimento entre Contas\" e tem um ? que explica para que serve.",
    ],
  },
  {
    id: "2026-10-07-tour",
    data: "7 de outubro",
    itens: [
      "Tour pelo aplicativo: em Ajustes › Tour pelo aplicativo, o app mostra o que cada botão faz.",
      "No Início, o ? ao lado de CARTÕES explica o valor de cada cartão (limite usado no total).",
      "Quando houver atualização, um aviso no topo da tela oferece reiniciar o app na hora.",
    ],
  },
];
