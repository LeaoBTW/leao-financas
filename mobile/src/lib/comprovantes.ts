// Comprovantes: escolher (câmera, galeria ou PDF), comprimir, enviar ao Storage do Supabase,
// abrir, apagar e baixar vários num ZIP.
import * as ImagePicker from "expo-image-picker";
import * as DocumentPicker from "expo-document-picker";
import { manipulateAsync, SaveFormat } from "expo-image-manipulator";
import { Directory, File, Paths } from "expo-file-system";
import * as Sharing from "expo-sharing";
import { supabase } from "@/lib/supabase";
import { dataDoComprovante, rotuloArquivo } from "./periodoComprovantes";
import { criarEscritorZip } from "./zipStream";
import { reais } from "./formatar";

export const BUCKET = "comprovantes";
export const LIMITE_GRATIS = 1024 * 1024 * 1024; // 1 GB do plano grátis
const ALVO = 200 * 1024; // tenta chegar aqui
const TETO_IMAGEM = 400 * 1024; // cupom comprido: aceita até aqui para não borrar o texto
const TETO_PDF = 2 * 1024 * 1024;

export interface Comprovante {
  id: string;
  transaction_id: string | null;
  data_transacao: string | null;
  caminho: string;
  tipo: "imagem" | "pdf";
  tamanho: number;
  nome: string | null;
  criado_em: string;
}

export type Origem = "camera" | "galeria" | "pdf";

// ---------- base64 <-> bytes (sem depender de atob) ----------

const LETRAS = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
const TABELA = new Uint8Array(256);
for (let i = 0; i < LETRAS.length; i++) TABELA[LETRAS.charCodeAt(i)] = i;

export function base64ParaBytes(b64: string): Uint8Array {
  const limpo = b64.replace(/[^A-Za-z0-9+/]/g, "");
  const tamanho = Math.floor((limpo.length * 3) / 4);
  const saida = new Uint8Array(tamanho);
  let j = 0;
  for (let i = 0; i < limpo.length; i += 4) {
    const a = TABELA[limpo.charCodeAt(i)];
    const b = TABELA[limpo.charCodeAt(i + 1)];
    const c = TABELA[limpo.charCodeAt(i + 2)];
    const d = TABELA[limpo.charCodeAt(i + 3)];
    const n = (a << 18) | (b << 12) | (c << 6) | d;
    if (j < tamanho) saida[j++] = (n >> 16) & 255;
    if (j < tamanho) saida[j++] = (n >> 8) & 255;
    if (j < tamanho) saida[j++] = n & 255;
  }
  return saida;
}

// ---------- Escolher e comprimir ----------

interface ArquivoPronto {
  bytes: Uint8Array;
  tipo: "imagem" | "pdf";
  contentType: string;
  extensao: string;
  nome: string | null;
}

/** Reduz a foto até ~200 KB (WebP), diminuindo qualidade e largura aos poucos. */
async function comprimir(uri: string, largura: number): Promise<Uint8Array> {
  const tentativas: [number, number][] = [
    [1600, 0.7],
    [1600, 0.55],
    [1280, 0.55],
    [1280, 0.45],
    [1100, 0.45],
    [1000, 0.4],
  ];
  let melhor: Uint8Array | null = null;
  for (const [w, q] of tentativas) {
    const r = await manipulateAsync(uri, largura > w ? [{ resize: { width: w } }] : [], {
      compress: q,
      format: SaveFormat.WEBP,
      base64: true,
    });
    const bytes = base64ParaBytes(r.base64 ?? "");
    melhor = bytes;
    if (bytes.length <= ALVO) return bytes;
  }
  if (melhor && melhor.length <= TETO_IMAGEM) return melhor;
  throw new Error("A imagem ficou grande demais mesmo comprimida. Tente uma foto mais de perto do comprovante.");
}

/** Abre a câmera, a galeria ou o seletor de PDF. null = a pessoa cancelou. */
export async function escolherArquivo(origem: Origem): Promise<ArquivoPronto | null> {
  if (origem === "pdf") {
    const r = await DocumentPicker.getDocumentAsync({ type: "application/pdf", copyToCacheDirectory: true });
    if (r.canceled || !r.assets?.length) return null;
    const a = r.assets[0];
    const bytes = await new File(a.uri).bytes();
    if (bytes.length > TETO_PDF) throw new Error("PDF maior que 2 MB. Comprovantes de banco costumam ter bem menos; confira se é o arquivo certo.");
    return { bytes, tipo: "pdf", contentType: "application/pdf", extensao: "pdf", nome: a.name ?? null };
  }
  if (origem === "camera") {
    const p = await ImagePicker.requestCameraPermissionsAsync();
    if (!p.granted) throw new Error("Sem permissão para usar a câmera. Libere nas configurações do celular.");
  }
  const r =
    origem === "camera"
      ? await ImagePicker.launchCameraAsync({ mediaTypes: ["images"], quality: 1 })
      : await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], quality: 1 });
  if (r.canceled || !r.assets?.length) return null;
  const a = r.assets[0];
  const bytes = await comprimir(a.uri, a.width ?? 4000);
  return { bytes, tipo: "imagem", contentType: "image/webp", extensao: "webp", nome: a.fileName ?? null };
}

/** Envia o arquivo para a pasta do usuário e registra na tabela. */
export async function anexar(arquivo: ArquivoPronto, transacao: { id: string; data: string }): Promise<void> {
  const { data: sessao } = await supabase().auth.getSession();
  const usuario = sessao.session?.user.id;
  if (!usuario) throw new Error("Faça login de novo.");
  const d = new Date(transacao.data);
  const caminho = `${usuario}/${d.getFullYear()}/${String(d.getMonth() + 1).padStart(2, "0")}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${arquivo.extensao}`;
  const envio = await supabase().storage.from(BUCKET).upload(caminho, arquivo.bytes, { contentType: arquivo.contentType, upsert: false });
  if (envio.error) throw new Error(envio.error.message);
  const { error } = await supabase().from("comprovantes").insert({
    transaction_id: transacao.id,
    data_transacao: transacao.data,
    caminho,
    tipo: arquivo.tipo,
    tamanho: arquivo.bytes.length,
    nome: arquivo.nome,
  });
  if (error) {
    await supabase().storage.from(BUCKET).remove([caminho]);
    throw new Error(error.message);
  }
}

export async function urlTemporaria(caminho: string): Promise<string> {
  const { data, error } = await supabase().storage.from(BUCKET).createSignedUrl(caminho, 3600);
  if (error || !data) throw new Error(error?.message ?? "Não foi possível abrir o comprovante.");
  return data.signedUrl;
}

/**
 * Apaga da tabela e do Storage, em lotes de 100. Primeiro a linha: se o arquivo falhar depois,
 * sobra só um arquivo sem uso (em vez de um comprovante na lista que não abre).
 * Se um lote falhar no meio, o erro diz quantos já foram apagados.
 */
export async function apagarComprovantes(lista: Pick<Comprovante, "id" | "caminho">[]): Promise<void> {
  let feitos = 0;
  for (let i = 0; i < lista.length; i += 100) {
    const lote = lista.slice(i, i + 100);
    const { error } = await supabase().from("comprovantes").delete().in("id", lote.map((x) => x.id));
    if (error) throw new Error(feitos ? `${feitos} de ${lista.length} apagados; o resto falhou: ${error.message}` : error.message);
    await supabase().storage.from(BUCKET).remove(lote.map((x) => x.caminho)); // arquivo que sobrar não aparece no app
    feitos += lote.length;
  }
}


/** Dá a cada comprovante um nome legível ("2024-03-15 Mercado R$ 45,90") usando a transação ligada a ele. */
export async function comRotulos(lista: Comprovante[]): Promise<(Comprovante & { rotulo: string })[]> {
  const ids = [...new Set(lista.map((c) => c.transaction_id).filter((x): x is string => !!x))];
  const info = new Map<string, { descricao: string | null; estabelecimento: string | null; valor: number }>();
  for (let i = 0; i < ids.length; i += 150) {
    const { data } = await supabase()
      .from("v_transacoes")
      .select("id, descricao, estabelecimento, valor")
      .in("id", ids.slice(i, i + 150));
    for (const t of (data ?? []) as { id: string; descricao: string | null; estabelecimento: string | null; valor: number }[]) info.set(t.id, t);
  }
  return lista.map((c) => {
    const t = c.transaction_id ? info.get(c.transaction_id) : undefined;
    return { ...c, rotulo: rotuloArquivo(dataDoComprovante(c), t?.estabelecimento || t?.descricao, t ? reais(Math.abs(Number(t.valor))) : null) };
  });
}

export interface ProgressoZip {
  parte: number; // 1, 2, 3...
  partes: number;
  feitos: number; // comprovantes já colocados nesta parte
  total: number;
  etapa: "baixando" | "salvando";
}

const PASTA_ZIP = "comprovantes-zip";

/** Apaga ZIPs que sobraram de downloads anteriores (ficam no cache do app). */
export function limparZipsAntigos(): void {
  try {
    const pasta = new Directory(Paths.cache, PASTA_ZIP);
    if (pasta.exists) pasta.delete();
  } catch {
    // se não der, o Android limpa o cache sozinho quando precisar de espaço
  }
}

/**
 * Gera um ZIP por parte (até 200 MB cada), um de cada vez: baixa cada comprovante direto para o disco,
 * acrescenta ao ZIP e tira da memória; ao terminar, abre o menu de compartilhar (Drive, Arquivos...).
 * Entre uma parte e outra pergunta se continua (dá tempo de o Drive terminar de copiar) e apaga a anterior.
 */
export async function baixarZipEmPartes(
  partes: (Comprovante & { rotulo: string })[][],
  nomeDaParte: (indice: number) => string,
  opcoes: {
    progresso: (p: ProgressoZip) => void;
    parar: () => boolean;
    continuar: (proxima: number, partes: number) => Promise<boolean>;
  },
): Promise<{ partesSalvas: number; falhas: number; interrompido: boolean }> {
  if (!(await Sharing.isAvailableAsync())) throw new Error("Compartilhamento indisponível neste aparelho.");
  limparZipsAntigos();
  let falhas = 0;
  let partesSalvas = 0;

  for (let i = 0; i < partes.length; i++) {
    if (i > 0) {
      if (!(await opcoes.continuar(i + 1, partes.length))) return { partesSalvas, falhas, interrompido: true };
      limparZipsAntigos(); // apaga a parte anterior antes de gerar a próxima
    }
    const pasta = new Directory(Paths.cache, PASTA_ZIP);
    pasta.create();
    const destino = new File(pasta, nomeDaParte(i));
    destino.create();
    const zip = criarEscritorZip((pedaco) => destino.write(pedaco, { append: true }));
    const lista = partes[i];
    const usados = new Set<string>();
    const temporario = new File(pasta, "baixando.tmp");

    for (let j = 0; j < lista.length; j += 50) {
      const lote = lista.slice(j, j + 50);
      const { data, error } = await supabase().storage.from(BUCKET).createSignedUrls(lote.map((x) => x.caminho), 600);
      if (error || !data) throw new Error(error?.message ?? "Falha ao preparar o download.");
      for (let k = 0; k < lote.length; k++) {
        if (opcoes.parar()) {
          limparZipsAntigos();
          return { partesSalvas, falhas, interrompido: true };
        }
        const item = lote[k];
        const url = data[k]?.signedUrl;
        try {
          if (!url) throw new Error("sem link");
          await File.downloadFileAsync(url, temporario, { idempotent: true });
          const bytes = await temporario.bytes();
          temporario.delete();
          const ext = item.tipo === "pdf" ? "pdf" : "webp";
          let nome = `${item.rotulo}.${ext}`;
          for (let n = 2; usados.has(nome); n++) nome = `${item.rotulo} (${n}).${ext}`;
          usados.add(nome);
          zip.adicionar(nome, bytes, dataDoComprovante(item));
        } catch {
          falhas++;
        }
        opcoes.progresso({ parte: i + 1, partes: partes.length, feitos: j + k + 1, total: lista.length, etapa: "baixando" });
      }
    }
    zip.terminar();
    opcoes.progresso({ parte: i + 1, partes: partes.length, feitos: lista.length, total: lista.length, etapa: "salvando" });
    await Sharing.shareAsync(destino.uri, { mimeType: "application/zip", dialogTitle: "Salvar comprovantes" });
    partesSalvas++;
  }
  // A última parte fica no cache até o próximo download ou a próxima vez que a tela abrir,
  // para não sumir enquanto o Drive (ou outro app) ainda está copiando.
  return { partesSalvas, falhas, interrompido: false };
}
