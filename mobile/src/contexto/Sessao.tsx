// Estado global de acesso: projeto configurado? logado? configuração inicial concluída?
import { createContext, type ReactNode, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import * as SecureStore from "expo-secure-store";
import type { SupabaseClient } from "@supabase/supabase-js";
import { apagarConfig, type ConfigProjeto, criarCliente, lerConfig, salvarConfig } from "@/lib/supabase";
import { apagarArmazenamento } from "@/lib/armazenamento";
import { persister, queryClient } from "@/lib/cache";
import { cancelarTodas } from "@/lib/notificacoes";
import { limparZipsAntigos } from "@/lib/comprovantes";
import { apagarExportacoes } from "@/lib/exportar";

export type EstadoSessao = "carregando" | "sem-projeto" | "sem-sessao" | "configurando" | "pronto";

interface ValorSessao {
  estado: EstadoSessao;
  email: string | null;
  configurarProjeto(c: ConfigProjeto): Promise<void>;
  entrar(email: string, senha: string): Promise<void>;
  concluirConfiguracao(): Promise<void>;
  sair(): Promise<void>;
  trocarProjeto(): Promise<void>;
}

const Contexto = createContext<ValorSessao | null>(null);
const FLAG_CONFIGURADO = "configuracao_ok_v1";

/** Sem internet (ou servidor fora): não é motivo para pedir a senha de novo. */
function ehErroDeRede(e: unknown): boolean {
  const nome = (e as { name?: string } | null)?.name ?? "";
  const msg = (e as { message?: string } | null)?.message ?? "";
  return nome === "AuthRetryableFetchError" || /network|fetch|internet|timeout/i.test(msg);
}

export function ProvedorSessao({ children }: { children: ReactNode }) {
  const [estado, setEstado] = useState<EstadoSessao>("carregando");
  const [email, setEmail] = useState<string | null>(null);
  const cliente = useRef<SupabaseClient | null>(null);
  const configAtual = useRef<string | null>(null);

  const prepararCliente = useCallback((c: ConfigProjeto) => {
    const assinatura = `${c.url}|${c.chave}`;
    if (!cliente.current || configAtual.current !== assinatura) {
      cliente.current = criarCliente(c);
      configAtual.current = assinatura;
      cliente.current.auth.onAuthStateChange((evento) => {
        if (evento === "SIGNED_OUT") setEstado((e) => (e === "sem-projeto" ? e : "sem-sessao"));
      });
    }
    return cliente.current;
  }, []);

  const avaliar = useCallback(async () => {
    const config = await lerConfig();
    if (!config) {
      setEstado("sem-projeto");
      return;
    }
    const sb = prepararCliente(config);
    const { data, error } = await sb.auth.getSession();
    const sessao = data.session;
    if (!sessao) {
      // Token vencido e sem internet para renovar: a sessão continua guardada. Abre com o cache;
      // quando a internet voltar, o próprio cliente renova (ou avisa SIGNED_OUT se a sessão acabou).
      if (error && ehErroDeRede(error) && (await SecureStore.getItemAsync(FLAG_CONFIGURADO))) {
        setEstado("pronto");
        return;
      }
      setEstado("sem-sessao");
      return;
    }
    setEmail(sessao.user.email ?? null);

    // Guardado no aparelho para o app abrir mesmo sem internet.
    if ((await SecureStore.getItemAsync(FLAG_CONFIGURADO)) === sessao.user.id) {
      setEstado("pronto");
      return;
    }
    const { data: perfil, error: erroPerfil } = await sb.from("profiles").select("configuracao_concluida").maybeSingle();
    // Falha de rede aqui não quer dizer "projeto novo": não manda para a configuração inicial.
    if (erroPerfil) throw new Error("Não consegui falar com o servidor. Confira a internet e tente de novo.");
    if (perfil?.configuracao_concluida) {
      await SecureStore.setItemAsync(FLAG_CONFIGURADO, sessao.user.id);
      setEstado("pronto");
    } else {
      setEstado("configurando");
    }
  }, [prepararCliente]);

  useEffect(() => {
    avaliar().catch(() => setEstado("sem-sessao"));
  }, [avaliar]);

  const configurarProjeto = useCallback(
    async (c: ConfigProjeto) => {
      const r = await fetch(`${c.url}/auth/v1/settings`, { headers: { apikey: c.chave } }).catch(() => null);
      if (!r) throw new Error("Não consegui acessar o projeto. Confira a internet e o endereço.");
      if (r.status === 401 || r.status === 403) throw new Error("A chave pública não confere com esse projeto.");
      if (!r.ok) throw new Error(`O projeto respondeu ${r.status}. Confira o endereço.`);
      await salvarConfig(c);
      await avaliar();
    },
    [avaliar],
  );

  const entrar = useCallback(
    async (emailDigitado: string, senha: string) => {
      const config = await lerConfig();
      if (!config) throw new Error("Configure o projeto primeiro.");
      const { error } = await prepararCliente(config).auth.signInWithPassword({ email: emailDigitado, password: senha });
      if (error) {
        throw new Error(error.message.includes("Invalid login") ? "E-mail ou senha incorretos." : error.message);
      }
      await avaliar();
    },
    [avaliar, prepararCliente],
  );

  const concluirConfiguracao = useCallback(async () => {
    const sb = cliente.current;
    if (!sb) return;
    const { data } = await sb.auth.getUser();
    if (!data.user) throw new Error("Faça login de novo.");
    const { error } = await sb.from("profiles").update({ configuracao_concluida: true }).eq("user_id", data.user.id);
    if (error) throw new Error(error.message);
    await SecureStore.setItemAsync(FLAG_CONFIGURADO, data.user.id);
    setEstado("pronto");
  }, []);

  // Cada passo em separado: se um falhar, os outros ainda limpam o que der.
  const limparAparelho = useCallback(async () => {
    const passos: (() => unknown)[] = [
      () => queryClient.clear(),
      () => persister.removeClient(),
      () => cliente.current?.auth.signOut({ scope: "local" }),
      () => SecureStore.deleteItemAsync(FLAG_CONFIGURADO),
      () => apagarArmazenamento(),
      () => cancelarTodas(), // lembretes com valores não podem continuar chegando depois de sair
      () => limparZipsAntigos(),
      () => apagarExportacoes(),
    ];
    for (const passo of passos) {
      try {
        await passo();
      } catch {
        // segue para o próximo
      }
    }
    setEmail(null);
  }, []);

  const sair = useCallback(async () => {
    await limparAparelho();
    setEstado("sem-sessao");
  }, [limparAparelho]);

  const trocarProjeto = useCallback(async () => {
    await limparAparelho();
    await apagarConfig();
    cliente.current = null;
    configAtual.current = null;
    setEstado("sem-projeto");
  }, [limparAparelho]);

  const valor = useMemo(
    () => ({ estado, email, configurarProjeto, entrar, concluirConfiguracao, sair, trocarProjeto }),
    [estado, email, configurarProjeto, entrar, concluirConfiguracao, sair, trocarProjeto],
  );

  return <Contexto.Provider value={valor}>{children}</Contexto.Provider>;
}

export function useSessao(): ValorSessao {
  const v = useContext(Contexto);
  if (!v) throw new Error("useSessao fora do ProvedorSessao");
  return v;
}
