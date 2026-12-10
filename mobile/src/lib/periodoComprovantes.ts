// Regras puras da tela "Comprovantes": escolher quais apagar por período,
// dividir o download em ZIPs de tamanho seguro e dar nome aos arquivos.

/** Cada ZIP tem no máximo 200 MB; acima disso o download vira várias partes, geradas uma de cada vez. */
export const LIMITE_ZIP_BYTES = 200 * 1024 * 1024;

export type FiltroPeriodo =
  | { tipo: "todos" }
  | { tipo: "anos"; anos: number } // mais antigos que N anos
  | { tipo: "intervalo"; de: Date; ate: Date }; // datas inclusivas (dia inteiro)

interface Base {
  id: string;
  tamanho: number;
  data_transacao: string | null;
  criado_em: string;
}

/** Data usada para filtrar: a da transação; se não houver, quando foi anexado. */
export function dataDoComprovante(c: Base): Date {
  return new Date(c.data_transacao ?? c.criado_em);
}

export function filtrarPorPeriodo<T extends Base>(lista: T[], filtro: FiltroPeriodo, hoje = new Date()): T[] {
  if (filtro.tipo === "todos") return [...lista];
  if (filtro.tipo === "anos") {
    const corte = new Date(hoje.getFullYear() - filtro.anos, hoje.getMonth(), hoje.getDate());
    return lista.filter((c) => dataDoComprovante(c) < corte);
  }
  const de = new Date(filtro.de.getFullYear(), filtro.de.getMonth(), filtro.de.getDate());
  const ate = new Date(filtro.ate.getFullYear(), filtro.ate.getMonth(), filtro.ate.getDate() + 1);
  return lista.filter((c) => {
    const d = dataDoComprovante(c);
    return d >= de && d < ate;
  });
}

/** Divide em partes de no máximo 200 MB, do mais antigo ao mais novo. */
export function dividirEmPartes<T extends Base>(lista: T[]): T[][] {
  const ordenada = [...lista].sort((a, b) => dataDoComprovante(a).getTime() - dataDoComprovante(b).getTime());
  const partes: T[][] = [];
  let atual: T[] = [];
  let bytes = 0;
  for (const c of ordenada) {
    const t = Number(c.tamanho);
    if (atual.length && bytes + t > LIMITE_ZIP_BYTES) {
      partes.push(atual);
      atual = [];
      bytes = 0;
    }
    atual.push(c);
    bytes += t;
  }
  if (atual.length) partes.push(atual);
  return partes;
}

const dois = (n: number) => String(n).padStart(2, "0");

/** "2024-03-15 Mercado Bom Preço R$ 123,45" — sem caracteres que o Windows não aceita. */
export function rotuloArquivo(data: Date, descricao: string | null | undefined, valor: string | null): string {
  const dia = `${data.getFullYear()}-${dois(data.getMonth() + 1)}-${dois(data.getDate())}`;
  const texto = (descricao ?? "")
    .replace(/[\\/:*?"<>|\u0000-\u001f]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 50)
    .trim();
  return [dia, texto || "comprovante", valor].filter(Boolean).join(" ").replace(/ /g, " ");
}

export function somaBytes(lista: { tamanho: number }[]): number {
  return lista.reduce((s, c) => s + Number(c.tamanho), 0);
}
