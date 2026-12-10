// Quando o app falou com o servidor pela última vez (usado para o projeto não hibernar; ver manterAtivo.ts).
import AsyncStorage from "@react-native-async-storage/async-storage";

export const CHAVE_ULTIMA_CONSULTA = "ultima_consulta_servidor";
const UMA_HORA = 60 * 60 * 1000;
let ultimaAnotada = 0;

/** Chamado a cada consulta ao Supabase. Grava no máximo uma vez por hora (é só um número). */
export function marcarConsulta(agora = Date.now(), forcar = false): void {
  if (!forcar && agora - ultimaAnotada < UMA_HORA) return;
  ultimaAnotada = agora;
  AsyncStorage.setItem(CHAVE_ULTIMA_CONSULTA, String(agora)).catch(() => undefined);
}

export async function lerUltimaConsulta(): Promise<number> {
  return Number((await AsyncStorage.getItem(CHAVE_ULTIMA_CONSULTA).catch(() => null)) ?? 0);
}
