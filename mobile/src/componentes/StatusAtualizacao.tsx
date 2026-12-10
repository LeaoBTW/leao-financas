// Ajustes › "Atualização do app": mostra o que o app está fazendo com as atualizações (procurando,
// baixando com a porcentagem, pronta para usar, em dia) e um botão para procurar agora.
// Pedido do dono (08/10): saber quando o app está baixando. No Expo Go e em desenvolvimento não aparece.
import { useState } from "react";
import { Pressable } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useCores } from "@/tema";
import { Cartao, Linha, Texto } from "./ui";

type Estado = {
  isChecking: boolean;
  isDownloading: boolean;
  isUpdatePending: boolean;
  isUpdateAvailable: boolean;
  downloadProgress?: number;
  checkError?: Error;
  downloadError?: Error;
  lastCheckForUpdateTimeSinceRestart?: Date;
};
type ModuloUpdates = {
  isEnabled: boolean;
  useUpdates(): Estado;
  checkForUpdateAsync(): Promise<{ isAvailable: boolean }>;
  fetchUpdateAsync(): Promise<unknown>;
  reloadAsync(): Promise<void>;
};

function carregar(): ModuloUpdates | null {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const m = require("expo-updates") as ModuloUpdates;
    return m.isEnabled ? m : null;
  } catch {
    return null;
  }
}

const Updates = carregar();
const dois = (n: number) => String(n).padStart(2, "0");

function Conteudo({ m }: { m: ModuloUpdates }) {
  const c = useCores();
  const e = m.useUpdates();
  const [procurando, setProcurando] = useState(false);
  const [semNovidade, setSemNovidade] = useState(false);

  async function procurar() {
    if (procurando) return;
    setProcurando(true);
    setSemNovidade(false);
    try {
      const r = await m.checkForUpdateAsync();
      if (r.isAvailable) await m.fetchUpdateAsync();
      else setSemNovidade(true);
    } catch {
      // o erro aparece pelo estado (checkError/downloadError)
    } finally {
      setProcurando(false);
    }
  }

  const ultima = e.lastCheckForUpdateTimeSinceRestart;
  let icone: keyof typeof Ionicons.glyphMap = "checkmark-circle-outline";
  let cor = c.entrada;
  let texto: string;
  let acao: { rotulo: string; fazer: () => void } | null = { rotulo: "Procurar agora", fazer: () => void procurar() };

  if (e.isDownloading) {
    icone = "cloud-download-outline";
    cor = c.primaria;
    const p = e.downloadProgress != null ? ` ${Math.round(e.downloadProgress * 100)}%` : "";
    texto = `Baixando a versão nova…${p}`;
    acao = null;
  } else if (e.isChecking || procurando) {
    icone = "sync-outline";
    cor = c.textoSec;
    texto = "Procurando atualização…";
    acao = null;
  } else if (e.isUpdatePending) {
    icone = "sparkles-outline";
    cor = c.primaria;
    texto = "Versão nova baixada. Reinicie para usar (ou ela entra na próxima vez que o app abrir).";
    acao = { rotulo: "Reiniciar agora", fazer: () => void m.reloadAsync() };
  } else if (e.downloadError || e.checkError) {
    icone = "alert-circle-outline";
    cor = c.alerta;
    texto = "Não deu para procurar ou baixar a atualização (sem internet?).";
  } else {
    texto = semNovidade
      ? "Em dia: você já está com a versão mais nova."
      : ultima
        ? `Em dia. Última procura às ${dois(ultima.getHours())}:${dois(ultima.getMinutes())}.`
        : "O app procura sozinho ao abrir.";
  }

  return (
    <Cartao>
      <Texto forte>Atualização do app</Texto>
      <Linha estilo={{ gap: 8, marginTop: 6, alignItems: "flex-start" }}>
        <Ionicons name={icone} size={18} color={cor} />
        <Texto sec tamanho={13} estilo={{ flex: 1 }}>
          {texto}
        </Texto>
      </Linha>
      {acao ? (
        <Pressable onPress={acao.fazer} hitSlop={8} style={{ marginTop: 8, alignSelf: "flex-start" }}>
          <Texto tamanho={14} forte cor={c.primaria}>
            {acao.rotulo}
          </Texto>
        </Pressable>
      ) : null}
    </Cartao>
  );
}

export function StatusAtualizacao() {
  return Updates ? <Conteudo m={Updates} /> : null;
}
