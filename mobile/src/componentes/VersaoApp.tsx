// Rodapé de Ajustes: qual versão está rodando neste celular (para conferir se o APK e a atualização
// são os mais novos). "Base" = versão nativa do APK (impressão digital); "atualização" = código
// recebido pelo PUBLICAR-ATUALIZACAO. APKs antigos (antes de 07/10) mostram a base "1.1.0".
import Constants from "expo-constants";
import { Texto } from "./ui";

type ModuloUpdates = { isEnabled: boolean; runtimeVersion: string | null; createdAt: Date | null; isEmbeddedLaunch: boolean };

function carregar(): ModuloUpdates | null {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return require("expo-updates") as ModuloUpdates;
  } catch {
    return null;
  }
}

const dois = (n: number) => String(n).padStart(2, "0");

export function VersaoApp() {
  const u = carregar();
  const versao = Constants.expoConfig?.version ?? "?";
  if (!u?.isEnabled) return <Texto sec tamanho={11} estilo={{ textAlign: "center", marginTop: 12 }}>Versão {versao} · modo de desenvolvimento</Texto>;
  const base = (u.runtimeVersion ?? "?").slice(0, 7);
  const quando = u.createdAt;
  const atualizacao = u.isEmbeddedLaunch || !quando
    ? "código do APK"
    : `atualização de ${dois(quando.getDate())}/${dois(quando.getMonth() + 1)} ${dois(quando.getHours())}:${dois(quando.getMinutes())}`;
  return (
    <Texto sec tamanho={11} estilo={{ textAlign: "center", marginTop: 12 }}>
      Versão {versao} · base {base} · {atualizacao}
    </Texto>
  );
}
