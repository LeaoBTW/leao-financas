// Sincronização com a Pluggy: automática ao abrir (se a última tiver mais de 30 min)
// e manual ao puxar a tela para baixo. Fica na raiz do app e só age com o usuário logado.
import { createContext, type ReactNode, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { AppState } from "react-native";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { type LogSync, type PeriodoSync, sincronizar as chamarSync } from "@/lib/api";
import { supabase } from "@/lib/supabase";
import { useSessao } from "./Sessao";
import { vibrar } from "@/lib/vibrar";

const INTERVALO_AUTOMATICO = 30 * 60_000;

interface ValorSync {
  sincronizando: boolean;
  erro: string | null;
  ultimaSync: string | null;
  errosUltimaSync: string[];
  avisosUltimaSync: string[];
  investimentosUltimaSync: number | null;
  sincronizar(periodo?: PeriodoSync): Promise<void>;
}

const Contexto = createContext<ValorSync | null>(null);

export function ProvedorSincronizacao({ children }: { children: ReactNode }) {
  const qc = useQueryClient();
  const { estado } = useSessao();
  const ativo = estado === "pronto";
  const [sincronizando, setSincronizando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const emAndamento = useRef(false);

  const ultima = useQuery({
    queryKey: ["ultima-sync"],
    enabled: ativo,
    queryFn: async () => {
      const { data, error } = await supabase()
        .from("sync_log")
        .select("id, status, inicio, fim, resumo")
        .neq("status", "rodando")
        .order("inicio", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (error) throw new Error(error.message);
      return (data as LogSync | null) ?? null;
    },
  });

  const sincronizar = useCallback(
    async (periodo: PeriodoSync = {}, automatica = false) => {
      if (emAndamento.current || !ativo) return;
      emAndamento.current = true;
      setSincronizando(true);
      setErro(null);
      try {
        const log = await chamarSync(periodo);
        if (log.status === "erro") {
          setErro(log.resumo?.erros?.[0] ?? "A sincronização falhou.");
          if (!automatica) vibrar.erro();
        } else if (!automatica) vibrar.sucesso(); // a automática (ao abrir o app) não vibra
      } catch (e) {
        setErro(e instanceof Error ? e.message : String(e));
        if (!automatica) vibrar.erro();
      } finally {
        await qc.invalidateQueries();
        emAndamento.current = false;
        setSincronizando(false);
      }
    },
    [qc, ativo],
  );

  const ultimaSync = ultima.data?.fim ?? null;
  const ultimaRef = useRef<string | null>(null);
  ultimaRef.current = ultimaSync;
  const carregouUltima = ultima.isFetched;

  // Ao abrir e ao voltar para o app: sincroniza se estiver desatualizado.
  useEffect(() => {
    if (!ativo || !carregouUltima) return;
    const talvez = () => {
      // Lançamentos recorrentes que venceram desde a última vez.
      supabase()
        .rpc("gerar_minhas_recorrencias")
        .then(({ data }) => {
          if (Number(data) > 0) void qc.invalidateQueries();
        });
      const u = ultimaRef.current;
      if (!u || Date.now() - new Date(u).getTime() > INTERVALO_AUTOMATICO) void sincronizar({}, true);
    };
    talvez();
    const sub = AppState.addEventListener("change", (s) => {
      if (s === "active") talvez();
    });
    return () => sub.remove();
  }, [ativo, carregouUltima, sincronizar, qc]);

  const valor = useMemo(
    () => ({
      sincronizando,
      erro,
      ultimaSync,
      errosUltimaSync: ultima.data?.resumo?.erros ?? [],
      avisosUltimaSync: ultima.data?.resumo?.avisos ?? [],
      investimentosUltimaSync: ultima.data?.resumo?.investimentos ?? null,
      sincronizar,
    }),
    [sincronizando, erro, ultimaSync, ultima.data, sincronizar],
  );

  return <Contexto.Provider value={valor}>{children}</Contexto.Provider>;
}

export function useSincronizacao(): ValorSync {
  const v = useContext(Contexto);
  if (!v) throw new Error("useSincronizacao fora do ProvedorSincronizacao");
  return v;
}
