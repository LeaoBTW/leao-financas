// Uso: node --experimental-strip-types scripts/comparar-natureza.mts pessoa1.csv pessoa2.csv pessoa3.csv  (CSVs do exportar-classificacao.sql)
// Etapa 1: compara a classificação de hoje (interno = fora das somas) com a natureza proposta.
import fs from "node:fs";

function ler(arq: string) {
  let b = fs.readFileSync(arq, "utf8");
  if (!b.trimStart().startsWith("{")) {
    b = b.slice(b.indexOf("\n") + 1).trim();
    if (b.startsWith('"')) b = b.slice(1, -1).replace(/""/g, '"');
  }
  return JSON.parse(b);
}

type Nat = "compra" | "estorno" | "pagamento_fatura" | "total_fatura" | "ajuste" | "transferencia" | "investimento" | "entrada" | "saida";
const FORA: Nat[] = ["pagamento_fatura", "total_fatura", "ajuste", "transferencia", "investimento"];

const RE_TOTAL = /^\s*total\s+(da\s+)?fatura/i;
const RE_PAG_CARTAO = /\b(pgto|pagto|pagamento)\b/i;
const RE_PAG_FATURA_CONTA = /(pagamento|pagto|pgto|pag)[^a-z]*(de )?fatura|fatura\s+(do\s+)?cart|pagamento\s+(de\s+)?cart[aã]o/i;
const RE_INVEST = /aplica[cç][aã]o|aplic\b|resgate|\bcdb\b|\brdb\b|\blci\b|\blca\b|cofrinho|caixinha|tesouro|poupan[cç]a|investimento|porquinho/i;
const RE_AJUSTE = /ajuste/i;

export function natureza(t: any, conta: any, cats: Map<string, any>): { nat: Nat; motivo: string } {
  const cat = cats.get(t.cat);
  const catTxt = `${cat?.descricao ?? ""} ${cat?.pai ?? ""}`;
  const desc = t.descricao ?? "";
  if (conta?.tipo === "CREDIT") {
    if (t.sentido === "saida") return RE_TOTAL.test(desc) ? { nat: "total_fatura", motivo: "linha TOTAL DA FATURA" } : { nat: "compra", motivo: "compra no cartão" };
    if (t.cat === "05100000") return { nat: "pagamento_fatura", motivo: "categoria pagamento de cartão" };
    if (RE_PAG_CARTAO.test(desc) && !/estorno/i.test(desc)) return { nat: "pagamento_fatura", motivo: "descrição de pagamento" };
    if (Number(t.valor) < 1 && RE_AJUSTE.test(desc)) return { nat: "ajuste", motivo: "ajuste de centavos" };
    return { nat: "estorno", motivo: "crédito no cartão" };
  }
  // Conta (BANK) ou manual
  if (t.sentido === "saida" && (t.cat === "05100000" || RE_PAG_FATURA_CONTA.test(desc))) return { nat: "pagamento_fatura", motivo: t.cat === "05100000" ? "categoria pagamento de cartão" : "descrição pagamento de fatura" };
  // Aplicar/resgatar (03000000 e 0301..0305). Rendimentos (03060000) e aposentadoria/INSS (03070000) são renda: ficam como entrada.
  const catInvest = /^030[0-5]/.test(t.cat ?? "") && t.cat !== "03060000" && t.cat !== "03070000";
  if (catInvest || RE_INVEST.test(desc)) return { nat: "investimento", motivo: catInvest ? `categoria ${cat?.descricao}` : "descrição de aplicação/resgate" };
  if (/same person/i.test(catTxt)) return { nat: "transferencia", motivo: "categoria transferência mesma pessoa" };
  if (t.titular) return { nat: "transferencia", motivo: "outro lado é você" };
  if (t.par) return { nat: "transferencia", motivo: "par saída/entrada entre suas contas" };
  return { nat: t.sentido === "entrada" ? "entrada" : "saida", motivo: "" };
}

/** Com a escolha manual: true = fora das somas; false = conta. */
function contaNasSomasNova(t: any, n: Nat): boolean {
  if (t.mi_manual === true) return false;
  if (t.mi_manual === false) return n !== "total_fatura";
  return !FORA.includes(n);
}

const fmt = (n: number) => n.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

for (const arq of process.argv.slice(2)) {
  const d = ler(arq);
  const contas = new Map(d.contas.map((c: any) => [c.id, c]));
  const cats = new Map(d.categorias_pluggy.map((c: any) => [c.id, c]));
  const internoHoje = (t: any) => (t.mi_manual ?? t.mi) === true;
  const totalHoje = (t: any, c: any) => c?.tipo === "CREDIT" && t.sentido === "saida" && /^\s*total\s+(da\s+)?fatura\b/i.test(t.descricao ?? "");
  console.log(`\n################ ${arq} · ${d.transacoes.length} lançamentos ################`);
  const porNat = new Map<string, { qtd: number; soma: number }>();
  const difs = new Map<string, { qtd: number; soma: number; ex: string[] }>();
  const meses = new Map<string, { eH: number; sH: number; eN: number; sN: number }>();
  for (const t of d.transacoes) {
    const c: any = contas.get(t.account_id);
    if (!c || c.oculta) continue;
    const { nat, motivo } = natureza(t, c, cats);
    const v = Number(t.valor);
    const k = porNat.get(nat) ?? { qtd: 0, soma: 0 };
    k.qtd++; k.soma += v; porNat.set(nat, k);
    // hoje
    const foraHoje = internoHoje(t) || totalHoje(t, c);
    const contaNova = contaNasSomasNova(t, nat);
    const mes = String(t.data).slice(0, 7);
    const m = meses.get(mes) ?? { eH: 0, sH: 0, eN: 0, sN: 0 };
    if (!foraHoje) { if (t.sentido === "entrada") m.eH += v; else m.sH += v; }
    if (contaNova) {
      if (nat === "estorno") m.sN -= v; // estorno no cartão diminui o gasto, não é "dinheiro que entrou"
      else if (t.sentido === "entrada") m.eN += v; else m.sN += v;
    }
    meses.set(mes, m);
    const hojeTxt = foraHoje ? "fora" : t.sentido === "entrada" ? "Entrou" : "Saiu";
    const novoTxt = !contaNova ? "fora" : nat === "estorno" ? "abate do Saiu" : t.sentido === "entrada" ? "Entrou" : "Saiu";
    if (hojeTxt !== novoTxt) {
      const chave = `${c.banco ?? "?"} ${c.tipo} | ${t.sentido} | hoje: ${hojeTxt} → novo: ${novoTxt} (${nat}${motivo ? ": " + motivo : ""})`;
      const x = difs.get(chave) ?? { qtd: 0, soma: 0, ex: [] };
      x.qtd++; x.soma += v;
      if (x.ex.length < 3) x.ex.push(`${String(t.data).slice(0, 10)} ${String(t.descricao ?? "").slice(0, 40)} R$ ${fmt(v)}`);
      difs.set(chave, x);
    }
  }
  console.log("\nNatureza nova (quantidade · soma):");
  for (const [n, k] of [...porNat.entries()].sort()) console.log(`  ${n.padEnd(17)} ${String(k.qtd).padStart(5)} · R$ ${fmt(k.soma)}`);
  console.log("\nDiferenças (o que muda nas somas do mês):");
  for (const [ch, x] of [...difs.entries()].sort((a, b) => b[1].soma - a[1].soma)) {
    console.log(`  [${x.qtd}x · R$ ${fmt(x.soma)}] ${ch}`);
    for (const e of x.ex) console.log(`        ex.: ${e}`);
  }
  console.log("\nPor mês (hoje → novo):");
  for (const [mes, m] of [...meses.entries()].sort().filter(([k]) => k <= "2026-10").slice(-7)) {
    console.log(`  ${mes} | Entrou ${fmt(m.eH)} → ${fmt(m.eN)} | Saiu ${fmt(m.sH)} → ${fmt(m.sN)}`);
  }
}
