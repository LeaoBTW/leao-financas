// Consultas ao Supabase usadas pelas telas (todas passam pelo cache criptografado).
import { useCallback, useMemo } from "react";
import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/lib/supabase";
import { traduzirCategoria } from "@/lib/categorias";
import { inicioDoMes } from "@/lib/formatar";
import { chaveDoMes, inicioDaJanela, mesGuardado } from "@/lib/janela";
import { mesclarTransacoes } from "./cacheTransacoes";

export interface Conta {
  id: string;
  connection_id: string | null;
  tipo: "BANK" | "CREDIT";
  subtipo: string | null;
  nome: string | null;
  nome_original: string | null;
  apelido: string | null;
  banco: string | null;
  saldo: number | null;
  limite_credito: number | null;
  limite_disponivel: number | null;
  fechamento_fatura: string | null;
  vencimento_fatura: string | null;
  oculta: boolean;
  manual: boolean;
  chave_dedup: string;
  /** Cartão manual com fatura (M7): dia do fechamento e do vencimento. */
  dia_fechamento?: number | null;
  dia_vencimento?: number | null;
  /** Cartão manual: no dia do vencimento o limite volta sozinho (interruptor em Ajustes › Contas). */
  limite_volta_no_vencimento?: boolean;
}

export interface Transacao {
  id: string;
  account_id: string;
  data: string;
  descricao: string | null;
  valor: number;
  sentido: "entrada" | "saida";
  status: string | null;
  forma_pagamento: string | null;
  interno: boolean;
  movimento_interno: boolean;
  movimento_interno_manual: boolean | null;
  categoria_nome: string;
  categoria_propria_id: string | null;
  categoria_manual: boolean;
  categoria_cor: string | null;
  pluggy_grupo_id: string | null;
  pluggy_grupo_nome: string | null;
  conta_nome: string | null;
  conta_tipo: "BANK" | "CREDIT";
  banco: string | null;
  parcela_atual: number | null;
  total_parcelas: number | null;
  valor_total_compra: number | null;
  fatura_id: string | null;
  estabelecimento: string | null;
  par_id: string | null;
  manual: boolean;
  recorrencia_id: string | null;
  pluggy_categoria_manual_id: string | null;
  pluggy_categoria_id: string | null; // categoria da Pluggy que vale (a corrigida por você, se houver)
  pagador_documento: string | null; // CPF/CNPJ de quem pagou (Pix/TED), quando o banco informa
  recebedor_documento: string | null; // CPF/CNPJ de quem recebeu
  anotacao: string | null; // texto livre escrito por você
  tags: string[]; // ids das suas tags
  data_compra?: string | null; // dia da compra informado pelo banco (só na consulta das parceladas)
  /** O que o lançamento é (servidor, migração 20261008120000): compra, estorno, pagamento_fatura,
   *  total_fatura, ajuste, transferencia, investimento, entrada, saida. Vazio em servidor antigo. */
  natureza?: string | null;
  /** Categoria do jeito que você agrupou (migração 20261009140000): p:<sua>, g:<grupo da Pluggy>, c:<subcategoria>. */
  grupo_chave?: string | null;
  grupo_nome?: string | null;
  grupo_cor?: string | null;
  /** Subcategoria: p:<sua> ou c:<da Pluggy>. */
  sub_chave?: string | null;
}

/** Dados de quem pagou e quem recebeu (só no detalhe da transação). */
export interface DadosPagamento {
  pagador_nome: string | null;
  pagador_documento: string | null;
  pagador_banco: string | null;
  pagador_agencia: string | null;
  pagador_conta: string | null;
  recebedor_nome: string | null;
  recebedor_documento: string | null;
  recebedor_banco: string | null;
  recebedor_agencia: string | null;
  recebedor_conta: string | null;
  pagamento_metodo: string | null;
  pagamento_mensagem: string | null;
  pagamento_referencia: string | null;
  boleto_linha: string | null;
  estabelecimento_razao: string | null;
  estabelecimento_documento: string | null;
  cartao_final: string | null;
}

// (os documentos já vêm em CAMPOS_BASE)
const CAMPOS_PAGAMENTO =
  "pagador_nome, pagador_banco, pagador_agencia, pagador_conta, recebedor_nome, recebedor_banco, recebedor_agencia, recebedor_conta, pagamento_metodo, pagamento_mensagem, pagamento_referencia, boleto_linha, estabelecimento_razao, estabelecimento_documento, cartao_final";

export interface Conexao {
  id: string;
  item_id: string;
  banco: string | null;
  apelido: string | null;
  status: string | null;
  erro: string | null;
  ultima_sincronizacao: string | null;
  pluggy_atualizado_em: string | null; // última vez que o banco entregou dados ao Open Finance
}

export interface Categoria {
  id: string;
  nome: string;
  icone: string | null;
  cor: string | null;
}

export interface Regra {
  id: string;
  texto_contem: string;
  category_id: string | null;        // categoria sua...
  pluggy_categoria_id: string | null; // ...ou uma categoria da Pluggy
  campo: "descricao" | "nome" | "documento";
  modo: "contem" | "exato";
  sentido: "ambos" | "saida" | "entrada";
}

/** Uma categoria da Pluggy, com o nome em português e o grupo (categoria-mãe). */
export interface CategoriaPluggy {
  id: string;
  nome: string;
  grupoId: string;
  grupoNome: string;
  ehGrupo: boolean;
}

export interface Orcamento {
  id: string;
  categoria_propria_id: string | null;
  pluggy_categoria_id: string | null;
  valor_limite: number;
}

export interface GrupoPluggy {
  id: string;
  nome: string;
}

export interface Meta {
  id: string;
  nome: string;
  valor_alvo: number;
  data_alvo: string | null;
  account_id: string | null;
  valor_guardado: number;
}

const CAMPOS_BASE =
  "id, account_id, data, descricao, valor, sentido, status, forma_pagamento, interno, movimento_interno, movimento_interno_manual, categoria_nome, categoria_propria_id, categoria_manual, categoria_cor, pluggy_grupo_id, pluggy_grupo_nome, conta_nome, conta_tipo, banco, parcela_atual, total_parcelas, valor_total_compra, fatura_id, estabelecimento, par_id, manual, recorrencia_id, pluggy_categoria_manual_id, pluggy_categoria_id, pagador_documento, recebedor_documento";

// Anotação e tags vêm da migração 20261006130000. Se o app atualizar antes do servidor, a consulta
// falharia ("coluna não existe") e todas as listas ficariam vazias: na primeira falha desse tipo, passa
// a pedir só os campos antigos (as listas mostram tudo, só sem anotação e tags) até o app reabrir.
let servidorSemTags = false;
// A natureza vem da migração 20261008120000; sem ela, o app segue com a regra antiga (interno).
let servidorSemNatureza = false;
// Categoria e subcategoria agrupadas vêm da migração 20261009140000; sem elas, agrupa como antes.
let servidorSemGrupos = false;
export const camposTransacao = () =>
  servidorSemTags
    ? CAMPOS_BASE
    : `${CAMPOS_BASE}, anotacao, tags${servidorSemNatureza ? "" : ", natureza"}${servidorSemGrupos ? "" : ", grupo_chave, grupo_nome, grupo_cor, sub_chave"}`;

const CAMPOS_CONTA =
  "id, connection_id, tipo, subtipo, nome, nome_original, apelido, banco, saldo, limite_credito, limite_disponivel, fechamento_fatura, vencimento_fatura, oculta, manual, chave_dedup";

/**
 * O servidor ainda não tem a tabela ou a função (backend não atualizado). Só nesse caso uma
 * consulta "opcional" pode seguir como vazia; erro de rede ou de sessão tem de virar erro,
 * senão o vazio substitui os dados bons do cache e fica gravado no celular.
 */
export function faltaNoServidor(error: { code?: string; message?: string } | null | undefined): boolean {
  if (!error) return false;
  return ["42P01", "42883", "PGRST202", "PGRST205"].includes(error.code ?? "");
}

export async function checar<T>(p: PromiseLike<{ data: T | null; error: { message: string; code?: string } | null }>): Promise<T> {
  const { data, error } = await p;
  if (error) {
    if (error.code === "42703" && /grupo_chave|grupo_nome|grupo_cor|sub_chave/.test(error.message)) {
      servidorSemGrupos = true;
      throw new Error("O servidor ainda não tem as categorias agrupadas (rode o ATUALIZAR-BACKEND-TODOS). Puxe a tela para atualizar.");
    }
    if (error.code === "42703" && /natureza/.test(error.message)) {
      servidorSemNatureza = true;
      throw new Error("O servidor ainda não tem a classificação nova (rode o ATUALIZAR-BACKEND-TODOS). Puxe a tela para atualizar.");
    }
    if (error.code === "42703" && /anotacao|tags/.test(error.message)) {
      servidorSemTags = true;
      throw new Error("O servidor ainda não tem anotação e tags (rode o ATUALIZAR-BACKEND-TODOS). Puxe a tela para atualizar.");
    }
    throw new Error(error.message);
  }
  return data as T;
}

/**
 * Parcela futura que o banco já mandou (a Caixa manda as próximas parcelas como pendentes, cada uma com
 * a data do seu mês, até um ano à frente). Fica fora das listas e somas do mês até a data chegar e
 * aparece no bloco "Lançamentos futuros". Cartões continua recebendo (a fatura põe cada parcela no mês certo).
 */
export function lancamentoFuturo(t: Pick<Transacao, "data" | "status" | "total_parcelas">, agora = Date.now()): boolean {
  return t.status === "PENDING" && (t.total_parcelas ?? 0) >= 2 && Date.parse(t.data) > agora;
}

/** O Supabase devolve no máximo 1000 linhas por vez; busca página por página. */
async function transacoesEntre(
  inicio: Date,
  fim: Date | null,
  extra?: { tipoConta?: "CREDIT"; faturas?: string[]; comFuturas?: boolean },
): Promise<Transacao[]> {
  // Map por id: se uma sincronização inserir linhas no meio da leitura, as páginas se deslocam
  // e a mesma transação poderia vir duas vezes (e somar em dobro).
  const todas = new Map<string, Transacao>();
  for (let de = 0; de < 20000; de += 1000) {
    let q = supabase().from("v_transacoes").select(camposTransacao()).order("data", { ascending: false }).order("id").range(de, de + 999);
    // Cartão: também as transações das faturas do período, mesmo com data antiga
    // (alguns bancos lançam a parcela 10/12 com a data da compra original).
    if (extra?.faturas?.length) {
      q = q.or(`data.gte."${inicio.toISOString()}",fatura_id.in.(${extra.faturas.map((f) => `"${f}"`).join(",")})`);
    } else {
      q = q.gte("data", inicio.toISOString());
    }
    if (fim) q = q.lt("data", fim.toISOString());
    if (extra?.tipoConta) q = q.eq("conta_tipo", extra.tipoConta);
    const pagina = await checar<Transacao[]>(q);
    for (const t of pagina) todas.set(t.id, t);
    if (pagina.length < 1000) break;
  }
  const agora = Date.now();
  return [...todas.values()].filter((t) => extra?.comFuturas || !lancamentoFuturo(t, agora));
}

/** Parcelas futuras que o banco já mandou, da mais próxima para a mais distante. */
export function useLancamentosFuturos() {
  return useQuery({
    queryKey: ["transacoes", "futuros"],
    queryFn: async () => {
      const linhas = await checar<Transacao[]>(
        supabase()
          .from("v_transacoes")
          .select<string, Transacao>(camposTransacao())
          .eq("status", "PENDING")
          .gte("total_parcelas", 2)
          .gt("data", new Date().toISOString())
          .order("data")
          .limit(1000),
      );
      return linhas;
    },
  });
}

// Servidor sem a migração 20261007130000 (cartão manual com fatura): busca sem os dias.
let servidorSemDiasCartao = false;
// Servidor sem a migração 20261016120000 (limite volta no vencimento): busca sem o interruptor.
let servidorSemLimiteNoVencimento = false;

export function useContas() {
  return useQuery({
    queryKey: ["contas"],
    queryFn: async () => {
      if (!servidorSemDiasCartao && !servidorSemLimiteNoVencimento) {
        const { data, error } = await supabase()
          .from("v_contas")
          .select<string, Conta>(`${CAMPOS_CONTA}, dia_fechamento, dia_vencimento, limite_volta_no_vencimento`)
          .order("banco")
          .order("subtipo");
        if (!error) return data ?? [];
        if (!(error.code === "42703" && /limite_volta|dia_/.test(error.message))) throw new Error(error.message);
        servidorSemLimiteNoVencimento = true;
      }
      if (!servidorSemDiasCartao) {
        const { data, error } = await supabase()
          .from("v_contas")
          .select<string, Conta>(`${CAMPOS_CONTA}, dia_fechamento, dia_vencimento`)
          .order("banco")
          .order("subtipo");
        if (!error) return data ?? [];
        if (!(error.code === "42703" && /dia_/.test(error.message))) throw new Error(error.message);
        servidorSemDiasCartao = true;
      }
      return checar<Conta[]>(supabase().from("v_contas").select(CAMPOS_CONTA).order("banco").order("subtipo"));
    },
  });
}

/** Contas visíveis (sem as ocultas). */
export function contasVisiveis(contas: Conta[] | undefined): Conta[] {
  return (contas ?? []).filter((c) => !c.oculta);
}

/** Mês atual + os 3 anteriores. Base do Início, dos gastos fixos e do "Quanto posso gastar". Fica guardado no celular. */
export function useTransacoesRecentes() {
  const inicio = inicioDaJanela();
  return useQuery({
    queryKey: ["transacoes", "recentes", chaveDoMes(inicio)],
    queryFn: () => transacoesEntre(inicio, null),
  });
}

/**
 * Mês atual + 5 anteriores, para os gráficos de 6 meses. Não fica guardado no celular:
 * é buscado quando o gráfico aparece e some da memória 30 min depois.
 */
export function useHistoricoTransacoes(ativo = true) {
  const inicio = inicioDoMes(new Date(), -5);
  return useQuery({
    queryKey: ["transacoes", "historico", chaveDoMes(inicio)],
    enabled: ativo,
    gcTime: 30 * 60_000,
    queryFn: () => transacoesEntre(inicio, null),
  });
}

/** Um mês. Os 3 últimos ficam guardados; meses mais antigos são buscados ao abrir e não ficam guardados. */
export function useTransacoesMes(mes: Date) {
  const inicio = inicioDoMes(mes);
  const fim = inicioDoMes(mes, 1);
  const chave = chaveDoMes(inicio);
  return useQuery({
    queryKey: ["transacoes", "mes", chave],
    gcTime: mesGuardado(chave) ? undefined : 30 * 60_000,
    queryFn: () => transacoesEntre(inicio, fim),
  });
}

/**
 * Transações de cartão: as faturas dos últimos 3 meses, a aberta e o que entrou desde então
 * (as próximas faturas e parcelas futuras saem daqui). Fica guardado no celular.
 * Com `desde` antes disso (ex.: Cartões num mês antigo), busca a partir dele, sem guardar.
 */
export function useTransacoesCartao(desde?: Date) {
  const padrao = inicioDaJanela();
  const inicio = desde && desde < padrao ? inicioDoMes(desde) : padrao;
  const chave = chaveDoMes(inicio);
  return useQuery({
    queryKey: ["transacoes", "cartao", chave],
    gcTime: mesGuardado(chave) ? undefined : 30 * 60_000,
    placeholderData: keepPreviousData,
    queryFn: async () => {
      const { data, error } = await supabase().from("faturas").select("id").gte("vencimento", `${chave}-01`);
      // Sem as faturas, as parcelas lançadas com data antiga sumiriam e a lista incompleta ficaria guardada.
      if (error && !faltaNoServidor(error)) throw new Error(error.message);
      const faturas = ((data ?? []) as { id: string }[]).map((f) => f.id);
      return transacoesEntre(inicio, null, { tipoConta: "CREDIT", faturas, comFuturas: true });
    },
  });
}

function filtroBusca(termo: string): string {
  const campos = ["descricao", "estabelecimento", "recebedor_nome", "pagador_nome", "anotacao"].map((c) => `${c}.ilike."%${termo}%"`);
  const digitos = termo.replace(/\D/g, "");
  if (digitos.length >= 4 && digitos.length === termo.replace(/[\s./-]/g, "").length) {
    campos.push(`recebedor_documento.like."%${digitos}%"`, `pagador_documento.like."%${digitos}%"`);
  }
  return campos.join(",");
}

/** Busca na descrição, no estabelecimento, no nome e no CPF/CNPJ de quem pagou ou recebeu. */
export function useBuscaTransacoes(texto: string) {
  const t = texto.trim();
  const termo = t.replace(/[%_,()*\\"]/g, " ").trim();
  return useQuery({
    queryKey: ["transacoes", "busca", termo.toLowerCase()],
    enabled: termo.length >= 2, // só "%%" ou "((" não é busca: viraria "as 300 mais recentes"
    gcTime: 5 * 60_000, // buscas não ficam guardadas: somem 5 min depois de sair da tela
    placeholderData: keepPreviousData, // enquanto busca "mercad", continua mostrando o resultado de "merca"
    queryFn: () =>
      checar<Transacao[]>(
        supabase()
          .from("v_transacoes")
          .select(camposTransacao())
          .or(filtroBusca(termo))
          .order("data", { ascending: false })
          .limit(300),
      ),
  });
}

export function useTransacao(id: string | undefined) {
  return useQuery({
    queryKey: ["transacoes", "uma", id],
    enabled: !!id,
    queryFn: async () => {
      const linhas = await checar<(Transacao & DadosPagamento)[]>(
        supabase().from("v_transacoes").select(`${camposTransacao()}, ${CAMPOS_PAGAMENTO}`).eq("id", id!),
      );
      return linhas[0] ?? null;
    },
  });
}

export function useConexoes() {
  return useQuery({
    queryKey: ["conexoes"],
    queryFn: () =>
      checar<Conexao[]>(
        supabase()
          .from("connections")
          .select("id, item_id, banco, apelido, status, erro, ultima_sincronizacao, pluggy_atualizado_em")
          .order("criado_em"),
      ),
  });
}

export function useCredenciais() {
  return useQuery({
    queryKey: ["credenciais"],
    queryFn: async () => {
      const linhas = await checar<{ client_id: string; atualizado_em: string }[]>(
        supabase().from("pluggy_credentials").select("client_id, atualizado_em").limit(1),
      );
      return linhas[0] ?? null;
    },
  });
}

export function useCategorias() {
  return useQuery({
    queryKey: ["categorias"],
    queryFn: () => checar<Categoria[]>(supabase().from("categories").select("id, nome, icone, cor").order("nome")),
  });
}

export function useRegras() {
  return useQuery({
    queryKey: ["regras"],
    queryFn: () =>
      checar<Regra[]>(supabase().from("category_rules").select("id, texto_contem, category_id, pluggy_categoria_id, campo, modo, sentido").order("texto_contem")),
  });
}

export function useOrcamentos() {
  return useQuery({
    queryKey: ["orcamentos"],
    queryFn: () =>
      checar<Orcamento[]>(
        supabase().from("budgets").select("id, categoria_propria_id, pluggy_categoria_id, valor_limite").order("criado_em"),
      ),
  });
}

/** Categorias principais da Pluggy, em português. */
export function useGruposPluggy() {
  return useQuery({
    queryKey: ["grupos-pluggy"],
    queryFn: async () => {
      const linhas = await checar<{ id: string; descricao: string | null; descricao_pt: string | null }[]>(
        supabase().from("pluggy_categories").select("id, descricao, descricao_pt").is("pai_id", null),
      );
      return linhas
        .map((l) => ({ id: l.id, nome: l.descricao_pt ?? traduzirCategoria(l.descricao) }))
        .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR")) as GrupoPluggy[];
    },
  });
}

/** Todas as categorias automáticas da Pluggy (grupos e subcategorias), em português. */
export function useCategoriasPluggy() {
  return useQuery({
    // "v2": a lista guardada no aparelho antes da regra dos três níveis não serve mais (11/10).
    queryKey: ["categorias-pluggy", "v2"],
    queryFn: async () => {
      const linhas = await checar<
        { id: string; descricao: string | null; descricao_pt: string | null; pai_id: string | null; pai_descricao: string | null }[]
      >(supabase().from("pluggy_categories").select("id, descricao, descricao_pt, pai_id, pai_descricao"));
      const nome = (l: { descricao: string | null; descricao_pt: string | null }) => l.descricao_pt ?? traduzirCategoria(l.descricao);
      const porId = new Map(linhas.map((l) => [l.id, l]));
      // A Pluggy tem três níveis em alguns casos (Transporte › Serviços automotivos › Estacionamentos).
      // Uma camada só, como no servidor (pluggy_eh_grupo, migração 20261011120000): é grupo quem não tem
      // pai ou tem subcategorias; o resto fica dentro do pai direto.
      const temFilhos = new Set(linhas.map((l) => l.pai_id).filter((x): x is string => !!x));
      return linhas
        .map((l): CategoriaPluggy => {
          const ehGrupo = !l.pai_id || temFilhos.has(l.id);
          const pai = l.pai_id ? porId.get(l.pai_id) : undefined;
          return {
            id: l.id,
            nome: nome(l),
            grupoId: ehGrupo ? l.id : l.pai_id!,
            grupoNome: ehGrupo ? nome(l) : pai ? nome(pai) : traduzirCategoria(l.pai_descricao),
            ehGrupo,
          };
        })
        .sort((a, b) => a.grupoNome.localeCompare(b.grupoNome, "pt-BR") || Number(b.ehGrupo) - Number(a.ehGrupo) || a.nome.localeCompare(b.nome, "pt-BR"));
    },
  });
}

/** Nome de uma categoria de orçamento: sua ("p:") ou da Pluggy, grupo ou subcategoria. */
export function useNomeOrcamento(): (o: Orcamento) => string {
  const categorias = useCategorias();
  const pluggy = useCategoriasPluggy();
  const grupos = useGruposPluggy();
  return useMemo(() => {
    const proprias = new Map((categorias.data ?? []).map((x) => [x.id, x.nome]));
    const daPluggy = new Map<string, string>([
      ...(grupos.data ?? []).map((x) => [x.id, x.nome] as [string, string]),
      ...(pluggy.data ?? []).map((x) => [x.id, x.ehGrupo ? x.nome : `${x.nome} (${x.grupoNome})`] as [string, string]),
    ]);
    return (o: Orcamento) =>
      (o.categoria_propria_id ? proprias.get(o.categoria_propria_id) : daPluggy.get(o.pluggy_categoria_id ?? "")) ?? "Categoria";
  }, [categorias.data, pluggy.data, grupos.data]);
}

export function useMetas() {
  return useQuery({
    queryKey: ["metas"],
    queryFn: () =>
      checar<Meta[]>(
        supabase().from("metas").select("id, nome, valor_alvo, data_alvo, account_id, valor_guardado").order("criado_em"),
      ),
  });
}

/**
 * Chave da categoria (o nível de cima): do jeito que você agrupou, se o servidor já manda;
 * senão a sua ("p:<id>") ou o grupo da Pluggy ("g:<id>").
 */
export function chaveGrupo(t: Transacao): string {
  if (t.grupo_chave) return t.grupo_chave;
  return t.categoria_propria_id ? `p:${t.categoria_propria_id}` : `g:${t.pluggy_grupo_id ?? "nenhum"}`;
}

/** Nome da categoria (o nível de cima) em português. */
export function grupoDaCategoria(t: Transacao): string {
  if (t.grupo_chave) return t.grupo_chave.startsWith("p:") ? t.grupo_nome ?? "Categoria" : traduzirCategoria(t.grupo_nome);
  return t.categoria_propria_id ? t.categoria_nome : traduzirCategoria(t.pluggy_grupo_nome);
}

/** Cor da categoria (só as suas têm cor própria). */
export function corDoGrupo(t: Transacao): string | null {
  if (t.grupo_chave) return t.grupo_cor ?? null;
  return t.categoria_propria_id ? t.categoria_cor : null;
}

/** Chave da subcategoria: a sua ("p:<id>") ou a da Pluggy ("c:<id>"). */
export function chaveSub(t: Transacao): string {
  if (t.sub_chave) return t.sub_chave;
  return t.categoria_propria_id ? `p:${t.categoria_propria_id}` : `c:${t.pluggy_categoria_id ?? "nenhum"}`;
}

/** Nome da categoria para exibir numa transação. */
export function nomeDaCategoria(t: Transacao): string {
  return t.categoria_propria_id ? t.categoria_nome : traduzirCategoria(t.categoria_nome);
}

/** O que uma mudança afeta. Cada item recarrega só as consultas ligadas a ele. */
export type Afeta = "transacoes" | "contas" | "categorias" | "regras" | "orcamentos" | "metas" | "recorrencias" | "fixos" | "acertos" | "tags";

const CONSULTAS_AFETADAS: Record<Afeta, string[]> = {
  transacoes: ["transacoes", "acertos-transacoes"],
  contas: ["contas", "investimentos", "pares-cartao"],
  categorias: ["categorias", "categorias-arranjo"],
  regras: ["regras"],
  orcamentos: ["orcamentos"],
  metas: ["metas"],
  recorrencias: ["recorrencias"],
  fixos: ["gastos-fixos"],
  acertos: ["acertos"],
  tags: ["tags", "tags-historico"],
};

/**
 * Recarrega só o que a mudança afeta: recarregar("metas"), recarregar("regras", "transacoes")...
 * Sem argumentos recarrega tudo (usar só quando muda muita coisa, como trocar de conexão).
 */
export function useRecarregar() {
  const qc = useQueryClient();
  return useCallback(
    async (...afeta: Afeta[]) => {
      if (!afeta.length) return qc.invalidateQueries();
      const raizes = new Set(afeta.flatMap((a) => CONSULTAS_AFETADAS[a]));
      return qc.invalidateQueries({ predicate: (q) => raizes.has(String(q.queryKey[0])) });
    },
    [qc],
  );
}

/**
 * Depois de mudar poucas transações (categoria, transferência, lançamento manual criado, editado ou apagado):
 * busca só essas linhas e troca nas listas do cache, sem baixar os meses inteiros de novo.
 */
export function useAtualizarTransacoes() {
  const qc = useQueryClient();
  return useCallback(
    async (ids: string[], apagadas: string[] = []) => {
      const novas = ids.length
        ? await checar<Transacao[]>(supabase().from("v_transacoes").select(camposTransacao()).in("id", ids))
        : [];
      // Sumiu da view (ex.: conta oculta): sai das listas também.
      const removidas = new Set([...apagadas, ...ids.filter((id) => !novas.some((n) => n.id === id))]);
      for (const [chave, lista] of qc.getQueriesData<Transacao[]>({ queryKey: ["transacoes"] })) {
        if (chave[1] === "uma" || !Array.isArray(lista)) continue;
        const nova = mesclarTransacoes(lista, chave, novas, removidas);
        if (nova !== lista) qc.setQueryData(chave, nova);
      }
      for (const id of removidas) qc.removeQueries({ queryKey: ["transacoes", "uma", id], exact: true });
      await Promise.all(ids.filter((id) => !removidas.has(id)).map((id) => qc.invalidateQueries({ queryKey: ["transacoes", "uma", id], exact: true })));
      // Lista de transações para vincular aos acertos: fica para quando aquela tela abrir.
      await qc.invalidateQueries({ queryKey: ["acertos-transacoes"], refetchType: "none" });
    },
    [qc],
  );
}

// ---------- Faturas do cartão ----------

export interface Fatura {
  id: string;
  account_id: string;
  vencimento: string | null;
  fechamento: string | null;
  total: number | null;
  minimo: number | null;
  valor_pago: number | null;
  pago_em: string | null;
}

/** Faturas fechadas dos últimos 14 meses (se o banco informar). */
export function useFaturas() {
  const inicio = inicioDoMes(new Date(), -14);
  const iso = `${inicio.getFullYear()}-${String(inicio.getMonth() + 1).padStart(2, "0")}-01`;
  return useQuery({
    queryKey: ["faturas", iso],
    queryFn: async () => {
      const { data, error } = await supabase()
        .from("faturas")
        .select("id, account_id, vencimento, fechamento, total, minimo, valor_pago, pago_em")
        .gte("vencimento", iso)
        .order("vencimento", { ascending: false });
      // Servidor ainda sem a tabela (backend não atualizado): segue sem faturas.
      // Outros erros (rede, sessão) mantêm as faturas que já estavam no cache.
      if (faltaNoServidor(error)) return [] as Fatura[];
      if (error) throw new Error(error.message);
      return (data ?? []) as Fatura[];
    },
  });
}

// ---------- Recorrências ----------

export interface RecorrenciaLinha {
  id: string;
  account_id: string;
  descricao: string | null;
  valor: number;
  sentido: "entrada" | "saida";
  categoria_propria_id: string | null;
  frequencia: "diaria" | "dias_uteis" | "semanal" | "dias_semana" | "mensal_dia" | "mensal_semana";
  dias_semana: number[] | null;
  dia_mes: number | null;
  semana_mes: number | null;
  dia_semana: number | null;
  hora: string;
  inicio: string;
  fim: string | null;
  ativo: boolean;
}

export interface Ocorrencia {
  recorrencia_id: string;
  dia: string;
  descricao: string | null;
  valor: number;
  sentido: "entrada" | "saida";
}

export function useRecorrencias() {
  return useQuery({
    queryKey: ["recorrencias"],
    queryFn: () =>
      checar<RecorrenciaLinha[]>(
        supabase()
          .from("recorrencias")
          .select("id, account_id, descricao, valor, sentido, categoria_propria_id, frequencia, dias_semana, dia_mes, semana_mes, dia_semana, hora, inicio, fim, ativo")
          .order("criado_em"),
      ),
  });
}

export function useProximasRecorrencias(dias = 7) {
  return useQuery({
    queryKey: ["recorrencias", "proximas", dias],
    queryFn: () => checar<Ocorrencia[]>(supabase().rpc("proximas_recorrencias", { p_dias: dias })),
  });
}

// ---------- Investimentos ----------

export type ClasseInvestimento = "renda_fixa" | "renda_variavel" | "poupanca";

export interface Investimento {
  id: string;
  classe: "renda_fixa" | "renda_variavel";
  tipo: string;
  subtipo: string | null;
  nome: string | null;
  codigo: string | null;
  emissor: string | null;
  instituicao: string | null;
  saldo: number;
  valor_bruto: number | null;
  valor_aplicado: number | null;
  lucro: number | null;
  quantidade: number | null;
  taxa: number | null;
  tipo_taxa: string | null;
  taxa_fixa_anual: number | null;
  rent_mes: number | null;
  rent_12m: number | null;
  rent_ano: number | null;
  vencimento: string | null;
  data_compra: string | null;
  chave_dedup: string;
  banco: string | null;
  atualizado_em: string;
}

export interface PontoHistorico {
  chave: string;
  mes: string;
  classe: ClasseInvestimento;
  nome: string | null;
  saldo: number;
}

export function useInvestimentos() {
  return useQuery({
    queryKey: ["investimentos"],
    queryFn: () =>
      checar<Investimento[]>(
        supabase()
          .from("v_investimentos")
          .select(
            "id, classe, tipo, subtipo, nome, codigo, emissor, instituicao, saldo, valor_bruto, valor_aplicado, lucro, quantidade, taxa, tipo_taxa, taxa_fixa_anual, rent_mes, rent_12m, rent_ano, vencimento, data_compra, chave_dedup, banco, atualizado_em",
          )
          .order("saldo", { ascending: false }),
      ),
  });
}

/** Saldos mês a mês dos últimos 13 meses (investimentos e poupança). */
export function useHistoricoSaldos() {
  const inicio = inicioDoMes(new Date(), -12);
  const iso = `${inicio.getFullYear()}-${String(inicio.getMonth() + 1).padStart(2, "0")}-01`;
  return useQuery({
    queryKey: ["historico-saldos", iso],
    queryFn: () =>
      checar<PontoHistorico[]>(
        supabase().from("historico_saldos").select("chave, mes, classe, nome, saldo").gte("mes", iso).order("mes"),
      ),
  });
}
