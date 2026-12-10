// Armazenamento criptografado no aparelho.
// A chave (32 bytes aleatórios) fica no Android Keystore via expo-secure-store;
// os dados ficam no AsyncStorage cifrados com XChaCha20-Poly1305.
// Usado para a sessão de login e para o cache dos dados financeiros.
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as SecureStore from "expo-secure-store";
import * as Crypto from "expo-crypto";
import { xchacha20poly1305 } from "@noble/ciphers/chacha";
import { bytesToHex, hexToBytes } from "@noble/ciphers/utils";

const NOME_CHAVE = "chave_cache_v1";
const PREFIXO = "cifrado:";

let chavePromessa: Promise<Uint8Array> | null = null;

function obterChave(): Promise<Uint8Array> {
  if (!chavePromessa) {
    chavePromessa = (async () => {
      const salva = await SecureStore.getItemAsync(NOME_CHAVE);
      if (salva) return hexToBytes(salva);
      const nova = Crypto.getRandomBytes(32);
      await SecureStore.setItemAsync(NOME_CHAVE, bytesToHex(nova));
      return nova;
    })().catch((e) => {
      chavePromessa = null;
      throw e;
    });
  }
  return chavePromessa;
}

// ---------- Texto <-> bytes (UTF-8) ----------
// Usa TextEncoder/TextDecoder quando o motor JS tem; senão, a versão manual (com array já do tamanho certo).

type Codificador = { encode(t: string): Uint8Array };
type Decodificador = { decode(b: Uint8Array): string };
const global = globalThis as { TextEncoder?: new () => Codificador; TextDecoder?: new () => Decodificador };

function paraBytes(texto: string): Uint8Array {
  if (global.TextEncoder) return new global.TextEncoder().encode(texto);
  const saida = new Uint8Array(texto.length * 3);
  let j = 0;
  for (let i = 0; i < texto.length; i++) {
    let c = texto.charCodeAt(i);
    if (c >= 0xd800 && c <= 0xdbff && i + 1 < texto.length) {
      const d = texto.charCodeAt(i + 1);
      if (d >= 0xdc00 && d <= 0xdfff) {
        c = 0x10000 + ((c - 0xd800) << 10) + (d - 0xdc00);
        i++;
      }
    }
    if (c < 0x80) saida[j++] = c;
    else if (c < 0x800) {
      saida[j++] = 0xc0 | (c >> 6);
      saida[j++] = 0x80 | (c & 63);
    } else if (c < 0x10000) {
      saida[j++] = 0xe0 | (c >> 12);
      saida[j++] = 0x80 | ((c >> 6) & 63);
      saida[j++] = 0x80 | (c & 63);
    } else {
      saida[j++] = 0xf0 | (c >> 18);
      saida[j++] = 0x80 | ((c >> 12) & 63);
      saida[j++] = 0x80 | ((c >> 6) & 63);
      saida[j++] = 0x80 | (c & 63);
    }
  }
  return saida.subarray(0, j);
}

function deBytes(b: Uint8Array): string {
  if (global.TextDecoder) return new global.TextDecoder().decode(b);
  let s = "";
  let pedaco: number[] = [];
  const despejar = () => {
    s += String.fromCharCode.apply(null, pedaco);
    pedaco = [];
  };
  for (let i = 0; i < b.length;) {
    const x = b[i];
    let c: number;
    if (x < 0x80) { c = x; i += 1; }
    else if (x < 0xe0) { c = ((x & 31) << 6) | (b[i + 1] & 63); i += 2; }
    else if (x < 0xf0) { c = ((x & 15) << 12) | ((b[i + 1] & 63) << 6) | (b[i + 2] & 63); i += 3; }
    else { c = ((x & 7) << 18) | ((b[i + 1] & 63) << 12) | ((b[i + 2] & 63) << 6) | (b[i + 3] & 63); i += 4; }
    if (c > 0xffff) {
      c -= 0x10000;
      pedaco.push(0xd800 + (c >> 10), 0xdc00 + (c & 1023));
    } else {
      pedaco.push(c);
    }
    if (pedaco.length > 8000) despejar();
  }
  despejar();
  return s;
}

// ---------- Base64 (ocupa 1,33x; o formato antigo em hexadecimal ocupava 2x) ----------

const LETRAS = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
const VALOR = new Uint8Array(256);
for (let i = 0; i < LETRAS.length; i++) VALOR[LETRAS.charCodeAt(i)] = i;

export function paraBase64(b: Uint8Array): string {
  const partes: string[] = [];
  let linha: number[] = [];
  for (let i = 0; i < b.length; i += 3) {
    const n = (b[i] << 16) | ((b[i + 1] ?? 0) << 8) | (b[i + 2] ?? 0);
    linha.push(
      LETRAS.charCodeAt((n >> 18) & 63),
      LETRAS.charCodeAt((n >> 12) & 63),
      i + 1 < b.length ? LETRAS.charCodeAt((n >> 6) & 63) : 61,
      i + 2 < b.length ? LETRAS.charCodeAt(n & 63) : 61,
    );
    if (linha.length >= 8192) {
      partes.push(String.fromCharCode.apply(null, linha));
      linha = [];
    }
  }
  partes.push(String.fromCharCode.apply(null, linha));
  return partes.join("");
}

export function deBase64(texto: string): Uint8Array {
  let fim = texto.length;
  while (fim > 0 && texto.charCodeAt(fim - 1) === 61) fim--;
  const saida = new Uint8Array(Math.floor((fim * 3) / 4));
  let j = 0;
  for (let i = 0; i < fim; i += 4) {
    const n =
      (VALOR[texto.charCodeAt(i)] << 18) |
      (VALOR[texto.charCodeAt(i + 1)] << 12) |
      ((i + 2 < fim ? VALOR[texto.charCodeAt(i + 2)] : 0) << 6) |
      (i + 3 < fim ? VALOR[texto.charCodeAt(i + 3)] : 0);
    if (j < saida.length) saida[j++] = (n >> 16) & 255;
    if (j < saida.length) saida[j++] = (n >> 8) & 255;
    if (j < saida.length) saida[j++] = n & 255;
  }
  return saida;
}

// ---------- Gravação em pedaços ----------
// O Android lê no máximo ~2 MB por item do AsyncStorage; acima disso a leitura falha e o cache era perdido.
// Agora o conteúdo cifrado vai em pedaços de até 512 KB: "<nome>" guarda "v2:<qtd>:<nonce>" e "<nome>#0", "#1"... o resto.

const TAMANHO_PEDACO = 512 * 1024;
const pedacoDe = (nome: string, i: number) => `${PREFIXO}${nome}#${i}`;

async function apagarPedacosDesde(nome: string, primeiro: number): Promise<void> {
  const prefixo = `${PREFIXO}${nome}#`;
  const sobras = (await AsyncStorage.getAllKeys()).filter((k) => k.startsWith(prefixo) && Number(k.slice(prefixo.length)) >= primeiro);
  if (sobras.length) await AsyncStorage.multiRemove(sobras);
}

export const armazenamentoSeguro = {
  async getItem(nome: string): Promise<string | null> {
    let valor: string | null;
    try {
      valor = await AsyncStorage.getItem(PREFIXO + nome);
    } catch {
      // Item antigo (formato de um item só) grande demais para ler: descarta e o app busca de novo.
      await armazenamentoSeguro.removeItem(nome).catch(() => undefined);
      return null;
    }
    if (!valor) return null;
    let chave: Uint8Array;
    try {
      chave = await obterChave();
    } catch {
      // Keystore indisponível agora (ex.: logo após ligar o aparelho): não apaga nada, porque os dados
      // continuam válidos (o login inclusive). Só devolve vazio desta vez.
      return null;
    }
    try {
      if (valor.startsWith("v2:")) {
        const [, qtd, nonce] = valor.split(":");
        const nomes = Array.from({ length: Number(qtd) }, (_, i) => pedacoDe(nome, i));
        const pares = await AsyncStorage.multiGet(nomes);
        const texto = pares.map(([, v]) => {
          if (v == null) throw new Error("pedaço faltando");
          return v;
        });
        return deBytes(xchacha20poly1305(chave, deBase64(nonce)).decrypt(deBase64(texto.join(""))));
      }
      // Formato antigo (hexadecimal, um item só).
      const [nonce, cifrado] = valor.split(":");
      return deBytes(xchacha20poly1305(chave, hexToBytes(nonce)).decrypt(hexToBytes(cifrado)));
    } catch {
      // Chave lida, mas a cifra não confere (corrompido, gravação interrompida, chave trocada) ou faltou
      // pedaço: descarta e o app busca de novo.
      await armazenamentoSeguro.removeItem(nome).catch(() => undefined);
      return null;
    }
  },

  async setItem(nome: string, valor: string): Promise<void> {
    const nonce = Crypto.getRandomBytes(24);
    const cifrado = paraBase64(xchacha20poly1305(await obterChave(), nonce).encrypt(paraBytes(valor)));
    const pedacos: [string, string][] = [];
    for (let i = 0; i * TAMANHO_PEDACO < cifrado.length || i === 0; i++) {
      pedacos.push([pedacoDe(nome, i), cifrado.slice(i * TAMANHO_PEDACO, (i + 1) * TAMANHO_PEDACO)]);
    }
    // Pedaços primeiro, o índice por último. Se o app fechar no meio, a cifra não confere na leitura
    // e o cache é descartado (o app só busca de novo; nada se perde no servidor).
    await AsyncStorage.multiSet(pedacos);
    await AsyncStorage.setItem(PREFIXO + nome, `v2:${pedacos.length}:${paraBase64(nonce)}`);
    await apagarPedacosDesde(nome, pedacos.length);
  },

  async removeItem(nome: string): Promise<void> {
    await AsyncStorage.removeItem(PREFIXO + nome);
    await apagarPedacosDesde(nome, 0);
  },
};

/** Apaga todo o conteúdo cifrado e a chave. Usado ao sair da conta. */
export async function apagarArmazenamento(): Promise<void> {
  const chaves = (await AsyncStorage.getAllKeys()).filter((k) => k.startsWith(PREFIXO));
  if (chaves.length) await AsyncStorage.multiRemove(chaves);
  await SecureStore.deleteItemAsync(NOME_CHAVE);
  chavePromessa = null;
}
