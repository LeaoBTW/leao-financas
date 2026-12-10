const moeda = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });

export function reais(valor: number | null | undefined): string {
  return moeda.format(Number(valor ?? 0));
}

export const MESES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
const MESES_LONGOS = [
  "janeiro", "fevereiro", "março", "abril", "maio", "junho",
  "julho", "agosto", "setembro", "outubro", "novembro", "dezembro",
];
const DIAS_SEMANA = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"];

const dois = (n: number) => String(n).padStart(2, "0");

export function diaMes(iso: string): string {
  const d = new Date(iso);
  return `${d.getDate()} ${MESES[d.getMonth()]}`;
}

/** "29 set · 14:32" (com o ano se não for o atual: "29 set 2025"). Sem hora quando o banco só informa o dia. */
export function dataHora(iso: string): string {
  const d = new Date(iso);
  const semHora = d.getHours() === 0 && d.getMinutes() === 0;
  const dia = d.getFullYear() === new Date().getFullYear() ? diaMes(iso) : `${diaMes(iso)} ${d.getFullYear()}`;
  return semHora ? dia : `${dia} · ${dois(d.getHours())}:${dois(d.getMinutes())}`;
}

export function hora(iso: string): string | null {
  const d = new Date(iso);
  if (d.getHours() === 0 && d.getMinutes() === 0) return null;
  return `${dois(d.getHours())}:${dois(d.getMinutes())}`;
}

/** "Hoje", "Ontem" ou "segunda, 22 set". */
export function tituloDia(chave: string): string {
  const [a, m, d] = chave.split("-").map(Number);
  const dia = new Date(a, m - 1, d);
  const hoje = new Date();
  const ontem = new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate() - 1);
  if (dia.toDateString() === hoje.toDateString()) return "Hoje";
  if (dia.toDateString() === ontem.toDateString()) return "Ontem";
  return `${DIAS_SEMANA[dia.getDay()]}, ${d} ${MESES[m - 1]}${a !== hoje.getFullYear() ? ` ${a}` : ""}`;
}

/** Chave AAAA-MM-DD no fuso do aparelho. */
export function chaveDia(iso: string): string {
  const d = new Date(iso);
  return `${d.getFullYear()}-${dois(d.getMonth() + 1)}-${dois(d.getDate())}`;
}

export function nomeMes(d: Date): string {
  return MESES_LONGOS[d.getMonth()];
}

export function mesAno(d: Date): string {
  const nome = MESES_LONGOS[d.getMonth()];
  return `${nome.charAt(0).toUpperCase()}${nome.slice(1)} ${d.getFullYear()}`;
}

export function mesCurto(d: Date): string {
  return MESES[d.getMonth()];
}

export function haQuantoTempo(iso: string | null | undefined): string {
  if (!iso) return "nunca";
  const min = Math.round((Date.now() - new Date(iso).getTime()) / 60_000);
  if (min < 1) return "agora";
  if (min < 60) return `há ${min} min`;
  const h = Math.round(min / 60);
  if (h < 24) return `há ${h} h`;
  const dias = Math.round(h / 24);
  return dias === 1 ? "ontem" : `há ${dias} dias`;
}

/** Variação percentual arredondada, ou null se não há base. */
export function variacao(atual: number, anterior: number): number | null {
  if (anterior <= 0) return null;
  return Math.round(((atual - anterior) / anterior) * 100);
}

/**
 * "1.234,56", "2.000", "1234.56" ou "12,5" -> número; null se inválido.
 * Sem vírgula, pontos separando grupos de 3 dígitos são de milhar ("2.000" = dois mil);
 * só "12.5" ou "1234.56" usam o ponto como decimal.
 */
export function lerValor(texto: string): number | null {
  const t = texto.trim().replace(/[R$\s]/g, "");
  if (!t) return null;
  const normal = t.includes(",")
    ? t.replace(/\./g, "").replace(",", ".")
    : /^\d{1,3}(\.\d{3})+$/.test(t)
      ? t.replace(/\./g, "")
      : t;
  const n = Number(normal);
  return Number.isFinite(n) && n > 0 ? Math.round(n * 100) / 100 : null;
}

/** "dd/mm/aaaa" + "hh:mm" -> Date local; null se inválido. */
export function lerDataHora(data: string, horaTexto: string): Date | null {
  const md = data.trim().match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  const mh = (horaTexto.trim() || "12:00").match(/^(\d{1,2}):(\d{2})$/);
  if (!md || !mh) return null;
  const [dia, mes, ano, h, min] = [Number(md[1]), Number(md[2]), Number(md[3]), Number(mh[1]), Number(mh[2])];
  if (mes < 1 || mes > 12 || h > 23 || min > 59) return null;
  const d = new Date(ano, mes - 1, dia, h, min);
  // "31/02" vira 03/03 no Date: confere se o dia e o mês continuam os digitados.
  return Number.isNaN(d.getTime()) || d.getDate() !== dia || d.getMonth() !== mes - 1 ? null : d;
}

export function paraCampoData(d: Date): string {
  return `${dois(d.getDate())}/${dois(d.getMonth() + 1)}/${d.getFullYear()}`;
}

export function paraCampoHora(d: Date): string {
  return `${dois(d.getHours())}:${dois(d.getMinutes())}`;
}

export function inicioDoMes(d: Date, deslocamento = 0): Date {
  return new Date(d.getFullYear(), d.getMonth() + deslocamento, 1);
}
