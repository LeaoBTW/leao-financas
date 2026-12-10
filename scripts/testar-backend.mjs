// Teste de ponta a ponta do backend, pelo terminal, antes de existir o app.
// Faz o mesmo que a configuração inicial do app vai fazer:
//   login -> salvar credenciais da Pluggy -> validar e salvar conexões -> sincronizar.
//
// Uso, na pasta do projeto:  node scripts/testar-backend.mjs
// Nada do que você digita aqui é gravado em arquivo.

import readline from "node:readline";

function perguntar(texto, { oculto = false } = {}) {
  return new Promise((resolve) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    rl.question(texto, (resposta) => {
      rl.close();
      if (oculto) process.stdout.write("\n");
      resolve(resposta.trim());
    });
    if (oculto) {
      rl._writeToOutput = (s) => {
        if (s.includes("\n") || s.includes("\r")) return;
        rl.output.write("*");
      };
    }
  });
}

const esperar = (ms) => new Promise((r) => setTimeout(r, ms));

function sair(msg) {
  console.error(`\n✖ ${msg}`);
  process.exit(1);
}

async function main() {
  console.log("\nTeste do backend — app de finanças\n");

  const url = (process.env.SUPABASE_URL || (await perguntar("URL do projeto (https://xxxx.supabase.co): "))).replace(/\/+$/, "");
  const chave = process.env.SUPABASE_KEY || (await perguntar("Chave pública (publishable ou anon): "));
  if (!/^https:\/\/[a-z0-9]{20}\.supabase\.co$/.test(url)) sair("URL inválida.");

  const email = await perguntar("E-mail do usuário do Supabase: ");
  const senha = await perguntar("Senha: ", { oculto: true });

  const login = await fetch(`${url}/auth/v1/token?grant_type=password`, {
    method: "POST",
    headers: { apikey: chave, "Content-Type": "application/json" },
    body: JSON.stringify({ email, password: senha }),
  });
  const sessao = await login.json().catch(() => ({}));
  if (!login.ok || !sessao.access_token) sair(`Login falhou: ${sessao.error_description || sessao.msg || login.status}`);
  console.log("✔ Login ok");

  const cabecalhos = {
    apikey: chave,
    Authorization: `Bearer ${sessao.access_token}`,
    "Content-Type": "application/json",
  };
  const funcao = async (nome, corpo) => {
    const r = await fetch(`${url}/functions/v1/${nome}`, { method: "POST", headers: cabecalhos, body: JSON.stringify(corpo) });
    const j = await r.json().catch(() => ({}));
    return { ok: r.ok, status: r.status, ...j };
  };
  const tabela = async (caminho, extra = {}) => {
    const r = await fetch(`${url}/rest/v1/${caminho}`, { headers: { ...cabecalhos, ...extra } });
    return r;
  };

  // 1) Credenciais
  const trocar = (await perguntar("\nCadastrar ou trocar Client ID e Secret da Pluggy? (s/n): ")).toLowerCase() === "s";
  if (trocar) {
    const clientId = await perguntar("Client ID: ");
    const clientSecret = await perguntar("Client Secret: ", { oculto: true });
    const r = await funcao("salvar-credenciais", { clientId, clientSecret });
    if (!r.ok) sair(r.erro || `salvar-credenciais respondeu ${r.status}`);
    console.log(`✔ Credenciais salvas no Vault${r.agendamentoDiario ? " e sincronização diária ligada" : ""}`);
  }

  // 2) Conexões
  const ids = (await perguntar("\nIds das conexões MeuPluggy, separados por vírgula (Enter para pular): "))
    .split(",").map((s) => s.trim()).filter(Boolean);
  for (const itemId of ids) {
    const r = await funcao("validar-conexao", { itemId, salvar: true });
    if (!r.ok) {
      console.log(`✖ ${itemId}: ${r.erro || r.status}`);
      continue;
    }
    console.log(`✔ ${itemId}: ${r.conexao.banco ?? "banco não identificado"} (${r.conexao.status})`);
    for (const c of r.contas) console.log(`    - ${c.nome ?? c.tipo} [${c.subtipo ?? c.tipo}] saldo ${c.saldo}`);
  }

  // 3) Sincronização
  if ((await perguntar("\nSincronizar agora? (s/n): ")).toLowerCase() !== "s") return;
  const completo = (await perguntar("Buscar os últimos 12 meses completos? (s/n): ")).toLowerCase() === "s";
  const s = await funcao("sync", { completo });
  if (!s.ok) sair(s.erro || `sync respondeu ${s.status}`);
  console.log(s.jaRodando ? "… já havia uma sincronização rodando, acompanhando ela" : "… sincronizando");

  for (let i = 0; i < 100; i++) {
    await esperar(3000);
    const r = await tabela(`sync_log?id=eq.${s.logId}&select=status,resumo`);
    const [log] = await r.json();
    if (log && log.status !== "rodando") {
      const res = log.resumo ?? {};
      console.log(`\n${log.status === "ok" ? "✔" : "⚠"} Sincronização: ${log.status}`);
      console.log(`   conexões ${res.conexoes ?? 0} · contas ${res.contas ?? 0} · transações ${res.transacoes ?? 0} · removidas ${res.removidas ?? 0}`);
      console.log(`   investimentos ${res.investimentos ?? 0}`);
      for (const e of res.erros ?? []) console.log(`   erro: ${e}`);
      for (const a of res.avisos ?? []) console.log(`   aviso: ${a}`);
      break;
    }
    process.stdout.write(".");
  }

  const total = await tabela("v_transacoes?select=id", { Prefer: "count=exact", Range: "0-0" });
  const internas = await tabela("v_transacoes?select=id&interno=is.true", { Prefer: "count=exact", Range: "0-0" });
  const contar = (r) => r.headers.get("content-range")?.split("/")[1] ?? "?";
  console.log(`\nNo banco: ${contar(total)} transações, ${contar(internas)} marcadas como movimento interno.`);

  const contas = await (await tabela("v_contas?select=nome,banco,subtipo,saldo&order=banco")).json();
  console.log("Contas:");
  for (const c of contas) console.log(`   ${c.banco ?? "?"} · ${c.nome} [${c.subtipo}] saldo ${c.saldo}`);
}

main().catch((e) => sair(e.message));
