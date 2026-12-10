// Notificações locais: agendadas no próprio celular, sem servidor.
// No Expo Go do Android a biblioteca de notificações nem carrega (dá erro ao importar),
// então ela só é carregada no APK; no Expo Go tudo aqui vira "não faz nada".
import { Platform } from "react-native";
import Constants, { ExecutionEnvironment } from "expo-constants";
import type * as TiposNotificacoes from "expo-notifications";
import type { Lembrete } from "@/contexto/Notificacoes";

export const CANAL = "lembretes";

/** false no Expo Go do Android: lá as notificações não funcionam. */
export const notificacoesDisponiveis = !(
  Platform.OS === "android" && Constants.executionEnvironment === ExecutionEnvironment.StoreClient
);

let modulo: typeof TiposNotificacoes | null = null;
function N(): typeof TiposNotificacoes | null {
  if (!notificacoesDisponiveis) return null;
  if (!modulo) modulo = require("expo-notifications") as typeof TiposNotificacoes;
  return modulo;
}

export interface Aviso {
  chave: string;
  quando: Date;
  titulo: string;
  corpo: string;
  url: string;
}

/** Como o celular mostra a notificação com o app aberto. */
export function configurarNotificacoes() {
  const n = N();
  if (!n) return;
  n.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: false,
      shouldSetBadge: false,
    }),
  });
  if (Platform.OS === "android") {
    n.setNotificationChannelAsync(CANAL, { name: "Lembretes", importance: n.AndroidImportance.DEFAULT }).catch(() => undefined);
  }
}

export async function temPermissao(): Promise<boolean> {
  const n = N();
  if (!n) return false;
  return (await n.getPermissionsAsync()).granted;
}

/** Pede a permissão (Android 13+ mostra a pergunta do sistema). */
export async function pedirPermissao(): Promise<{ ok: boolean; podePerguntar: boolean }> {
  const n = N();
  if (!n) return { ok: false, podePerguntar: false };
  const atual = await n.getPermissionsAsync();
  if (atual.granted) return { ok: true, podePerguntar: true };
  const r = await n.requestPermissionsAsync();
  return { ok: r.granted, podePerguntar: r.canAskAgain };
}

// Uma troca de cada vez: depois de uma sincronização a lista muda várias vezes seguidas, e duas
// trocas ao mesmo tempo se misturavam (avisos duplicados ou da lista velha). Só a última pedida vale.
let fila: Promise<void> = Promise.resolve();
let ultimoPedido = 0;

/** Troca todos os avisos agendados por esta lista. */
export function reagendar(avisos: Aviso[]): Promise<void> {
  const n = N();
  if (!n) return Promise.resolve();
  const pedido = ++ultimoPedido;
  const vez = fila.then(async () => {
    if (pedido !== ultimoPedido) return; // já há uma lista mais nova esperando
    await n.cancelAllScheduledNotificationsAsync();
    for (const a of avisos) {
      if (pedido !== ultimoPedido) return; // a mais nova vai cancelar e agendar de novo
      await n.scheduleNotificationAsync({
        content: { title: a.titulo, body: a.corpo, data: { url: a.url } },
        trigger: { type: n.SchedulableTriggerInputTypes.DATE, date: a.quando, channelId: CANAL },
      });
    }
  });
  fila = vez.catch(() => undefined);
  return vez;
}

export function cancelarTodas(): Promise<void> {
  return reagendar([]);
}

/** Agenda um aviso de teste para daqui a 5 s; false se as notificações não funcionam aqui. */
export async function notificacaoDeTeste(): Promise<boolean> {
  const n = N();
  if (!n) return false;
  await n.scheduleNotificationAsync({
    content: { title: "Leão Finanças", body: "Notificações funcionando.", data: { url: "/gerenciar/notificacoes" } },
    trigger: { type: n.SchedulableTriggerInputTypes.TIME_INTERVAL, seconds: 5, channelId: CANAL },
  });
  return true;
}

/** Ao tocar numa notificação, abre a tela dela (também quando o app estava fechado). */
export function aoTocarNotificacao(abrir: (url: string) => void): () => void {
  const n = N();
  if (!n) return () => undefined;
  const abrirDe = (r: TiposNotificacoes.NotificationResponse | null) => {
    const url = r?.notification.request.content.data?.url;
    if (typeof url === "string") abrir(url);
  };
  // App aberto pelo toque numa notificação: abre a tela uma vez e esquece.
  abrirDe(n.getLastNotificationResponse());
  n.clearLastNotificationResponse();
  const sub = n.addNotificationResponseReceivedListener(abrirDe);
  return () => sub.remove();
}

// ---------- Lembretes ----------

export function diasDe(l: Lembrete): number {
  return l.unidade === "semanas" ? l.quantidade * 7 : l.quantidade;
}

/** "1 semana antes às 09:00", "No dia às 09:00". */
export function descreverLembrete(l: Lembrete): string {
  const quando =
    l.quantidade === 0
      ? "No dia"
      : `${l.quantidade} ${l.unidade === "semanas" ? (l.quantidade === 1 ? "semana" : "semanas") : l.quantidade === 1 ? "dia" : "dias"} antes`;
  return `${quando} às ${l.hora}`;
}

/** "hoje", "amanhã", "em 1 semana", "em 3 dias". */
export function emQuanto(l: Lembrete): string {
  if (l.quantidade === 0) return "hoje";
  if (l.unidade === "dias" && l.quantidade === 1) return "amanhã";
  if (l.unidade === "semanas") return `em ${l.quantidade} ${l.quantidade === 1 ? "semana" : "semanas"}`;
  return `em ${l.quantidade} dias`;
}

/** Data e hora do aviso: dia do evento menos a antecedência, na hora escolhida. */
export function momentoDoAviso(evento: string, l: Lembrete): Date {
  const [a, m, d] = evento.split("-").map(Number);
  const [h, min] = l.hora.split(":").map(Number);
  // "00:30" é meia-noite e meia, não "sem hora".
  return new Date(a, m - 1, d - diasDe(l), Number.isFinite(h) ? h : 9, Number.isFinite(min) ? min : 0);
}
