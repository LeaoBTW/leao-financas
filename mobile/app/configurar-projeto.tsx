// Passo 1 da configuração: qual projeto Supabase este aparelho usa.
import { useState } from "react";
import { router } from "expo-router";
import { normalizarUrl } from "@/lib/supabase";
import { useSessao } from "@/contexto/Sessao";
import { Aviso, Botao, Campo, Tela, Titulo } from "@/componentes/ui";

function problemaNaChave(chave: string): string | null {
  if (chave.startsWith("sb_secret_")) return "Essa é a chave secreta. Use a chave pública (publishable).";
  if (chave.startsWith("sb_publishable_")) return null;
  if (chave.startsWith("eyJ")) {
    try {
      let b64 = chave.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
      while (b64.length % 4) b64 += "=";
      const corpo = JSON.parse(atob(b64));
      if (corpo.role !== "anon") return "Essa chave não é a anon. Use a chave pública.";
      return null;
    } catch {
      return "Chave inválida.";
    }
  }
  return "Chave inválida. Ela começa com sb_publishable_ (ou eyJ, se for a anon antiga).";
}

export default function ConfigurarProjeto() {
  const { configurarProjeto } = useSessao();
  const [endereco, setEndereco] = useState("");
  const [chave, setChave] = useState("");
  const [erro, setErro] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);

  async function continuar() {
    setErro(null);
    const url = normalizarUrl(endereco);
    if (!url) return setErro("Endereço inválido. Use https://xxxx.supabase.co ou só o Project ID.");
    const problema = problemaNaChave(chave.trim());
    if (problema) return setErro(problema);
    setOcupado(true);
    try {
      await configurarProjeto({ url, chave: chave.trim() });
      router.replace("/");
    } catch (e) {
      setErro(e instanceof Error ? e.message : String(e));
    } finally {
      setOcupado(false);
    }
  }

  return (
    <Tela>
      <Titulo sub="Cada pessoa usa o próprio projeto Supabase. Os dados estão em Project Settings, no painel do Supabase.">
        Seu projeto
      </Titulo>
      <Campo
        rotulo="Endereço ou Project ID"
        value={endereco}
        onChangeText={setEndereco}
        placeholder="https://xxxx.supabase.co"
        keyboardType="url"
      />
      <Campo
        rotulo="Chave pública"
        value={chave}
        onChangeText={setChave}
        placeholder="sb_publishable_…"
        ajuda="Project Settings > API Keys. Nunca use a chave secret nem a service_role."
      />
      {erro ? <Aviso>{erro}</Aviso> : null}
      <Botao titulo="Continuar" onPress={continuar} carregando={ocupado} desativado={!endereco || !chave} />
    </Tela>
  );
}
