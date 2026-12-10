// Confirma que é o dono do celular (digital, rosto ou senha/PIN do aparelho) antes de ações sensíveis.
import * as LocalAuthentication from "expo-local-authentication";

/**
 * true se confirmou. Em aparelho sem nenhum bloqueio de tela configurado, não há como confirmar: libera.
 * Se não der para saber (erro ao consultar), tenta pedir a confirmação mesmo assim, em vez de liberar.
 */
export async function confirmarIdentidade(mensagem: string): Promise<boolean> {
  const nivel = await LocalAuthentication.getEnrolledLevelAsync().catch(() => null);
  if (nivel === LocalAuthentication.SecurityLevel.NONE) return true;
  const r = await LocalAuthentication.authenticateAsync({ promptMessage: mensagem, cancelLabel: "Cancelar" });
  return r.success;
}
