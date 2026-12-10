// Mantém o projeto Supabase acordado: o plano grátis hiberna depois de 7 dias sem uso.
// O app anota quando falou com o servidor pela última vez. Uma tarefa em segundo plano do Android
// (WorkManager, roda a cada ~12 h mesmo com o app fechado) confere: se passaram 3 dias, chama a
// função ping() do servidor. Qualquer uso do app antes disso adia o próximo cutucão.
// Só funciona no APK; no Expo Go a tarefa não é registrada.
import Constants, { ExecutionEnvironment } from "expo-constants";
import { lerConfig } from "@/lib/supabase";
import { lerUltimaConsulta, marcarConsulta } from "./ultimaConsulta";

const TAREFA = "manter-servidor-ativo";
const TRES_DIAS = 3 * 24 * 60 * 60 * 1000;

export type ResultadoCutucao = "recente" | "cutucado" | "sem-projeto" | "falhou";

/** Se o servidor está há 3 dias sem consulta, faz uma consulta mínima (ping). */
export async function cutucarSeParado(agora = Date.now()): Promise<ResultadoCutucao> {
  const ultima = await lerUltimaConsulta();
  if (ultima && agora - ultima < TRES_DIAS) return "recente";
  const config = await lerConfig().catch(() => null);
  if (!config) return "sem-projeto";
  try {
    // Só a chave pública: não precisa de login nem toca nos seus dados.
    const r = await fetch(`${config.url}/rest/v1/rpc/ping`, {
      method: "POST",
      headers: { apikey: config.chave, "Content-Type": "application/json" },
      body: "{}",
    });
    if (!r.ok) return "falhou";
    marcarConsulta(agora, true);
    return "cutucado";
  } catch {
    return "falhou";
  }
}

// ---------- Tarefa em segundo plano ----------

const noExpoGo = Constants.executionEnvironment === ExecutionEnvironment.StoreClient;

type ModuloTarefas = { defineTask(nome: string, f: () => Promise<unknown>): void; isTaskDefined(nome: string): boolean };
type ModuloSegundoPlano = {
  BackgroundTaskResult: { Success: number; Failed: number };
  registerTaskAsync(nome: string, o: { minimumInterval: number }): Promise<void>;
};

function carregar(): { tarefas: ModuloTarefas; segundoPlano: ModuloSegundoPlano } | null {
  if (noExpoGo) return null;
  try {
    /* eslint-disable @typescript-eslint/no-require-imports */
    return {
      tarefas: require("expo-task-manager") as ModuloTarefas,
      segundoPlano: require("expo-background-task") as ModuloSegundoPlano,
    };
  } catch {
    return null; // biblioteca ainda não instalada
  }
}

const modulos = carregar();

// Precisa ser definida logo que o app carrega (o Android pode abrir o app só para rodar a tarefa).
if (modulos && !modulos.tarefas.isTaskDefined(TAREFA)) {
  modulos.tarefas.defineTask(TAREFA, async () => {
    const r = await cutucarSeParado();
    return r === "falhou" ? modulos.segundoPlano.BackgroundTaskResult.Failed : modulos.segundoPlano.BackgroundTaskResult.Success;
  });
}

/** Registra a tarefa (a cada ~12 h; o Android decide o horário exato para poupar bateria). */
export async function registrarManterAtivo(): Promise<boolean> {
  if (!modulos) return false;
  try {
    await modulos.segundoPlano.registerTaskAsync(TAREFA, { minimumInterval: 12 * 60 });
    return true;
  } catch {
    return false;
  }
}
