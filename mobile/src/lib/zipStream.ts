// Monta um ZIP aos pedaços: cada arquivo entra, é escrito no disco e sai da memória.
// Assim a memória usada fica em poucos MB, seja o ZIP de 10 MB ou de 200 MB.
import { Zip, ZipPassThrough } from "fflate";

const TAMANHO_DO_LOTE = 1024 * 1024; // junta ~1 MB antes de escrever no disco

export interface EscritorZip {
  /** Acrescenta um arquivo (sem recomprimir: fotos e PDFs já são comprimidos). */
  adicionar(nome: string, bytes: Uint8Array, data?: Date): void;
  /** Fecha o ZIP e escreve o que falta. */
  terminar(): void;
}

function juntar(pedacos: Uint8Array[], total: number): Uint8Array {
  if (pedacos.length === 1) return pedacos[0];
  const saida = new Uint8Array(total);
  let pos = 0;
  for (const p of pedacos) {
    saida.set(p, pos);
    pos += p.length;
  }
  return saida;
}

/** `gravar` recebe os bytes do ZIP em ordem, em pedaços de ~1 MB (para acrescentar ao arquivo). */
export function criarEscritorZip(gravar: (pedaco: Uint8Array) => void): EscritorZip {
  let pendentes: Uint8Array[] = [];
  let tamanhoPendente = 0;
  let erro: Error | null = null;

  const despejar = () => {
    if (!tamanhoPendente) return;
    gravar(juntar(pendentes, tamanhoPendente));
    pendentes = [];
    tamanhoPendente = 0;
  };

  const zip = new Zip((e, dados, final) => {
    if (e) {
      erro = e;
      return;
    }
    if (dados.length) {
      pendentes.push(dados);
      tamanhoPendente += dados.length;
    }
    if (final || tamanhoPendente >= TAMANHO_DO_LOTE) despejar();
  });

  const conferir = () => {
    if (erro) throw erro;
  };

  return {
    adicionar(nome, bytes, data) {
      conferir();
      const entrada = new ZipPassThrough(nome);
      if (data) entrada.mtime = data;
      zip.add(entrada);
      entrada.push(bytes, true);
      conferir();
    },
    terminar() {
      zip.end();
      despejar();
      conferir();
    },
  };
}
