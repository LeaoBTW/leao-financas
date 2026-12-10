# Leão Finanças: guia completo, do zero ao APK

Para quem vai montar tudo: baixar o código, criar as contas, instalar o servidor, rodar o app e gerar o APK. Inclui todos os passos do **[Guia do usuário](GUIA-USUARIO.md)**.

Tudo aqui é gratuito para uso pessoal. Os comandos são para **Windows**. Os passos mais usados viram arquivos `.bat`, na pasta `atalhos`: é só dar **dois cliques**.

---

## Sumário

1. [Como o sistema funciona](#1-como-o-sistema-funciona)
2. [Preparar o computador](#2-preparar-o-computador)
3. [Baixar o código](#3-baixar-o-código)
4. [Conectar os bancos (Meu Pluggy)](#4-conectar-os-bancos-meu-pluggy)
5. [Credenciais e conexões (Dashboard da Pluggy)](#5-credenciais-e-conexões-dashboard-da-pluggy)
6. [Criar o projeto no Supabase](#6-criar-o-projeto-no-supabase)
7. [Instalar o servidor](#7-instalar-o-servidor)
8. [Testar o servidor (opcional)](#8-testar-o-servidor-opcional)
9. [Instalar as bibliotecas do app](#9-instalar-as-bibliotecas-do-app)
10. [Rodar o app em desenvolvimento (Expo Go)](#10-rodar-o-app-em-desenvolvimento-expo-go)
11. [Gerar o APK](#11-gerar-o-apk)
12. [Instalar e configurar no celular](#12-instalar-e-configurar-no-celular)
13. [Atualizações e mais pessoas](#13-atualizações-e-mais-pessoas)
14. [Referência técnica](#14-referência-técnica)
15. [Solução de problemas](#15-solução-de-problemas)

---

## 1. Como o sistema funciona

```
Seus bancos ──Open Finance──▶ Pluggy (Meu Pluggy)
                                   │  API com Client ID/Secret
                                   ▼
                 Supabase (um projeto por pessoa)
                 ├─ Edge Functions: salvar-credenciais, validar-conexao, sync
                 ├─ Postgres: contas, transações, investimentos, orçamentos...
                 └─ Agendamentos: sync às 06:00 e recorrências às 00:05
                                   │  lê as tabelas já prontas
                                   ▼
                     App Android (Expo / React Native)
```

- **Só o servidor fala com a Pluggy.** O celular nunca vê o Client Secret, que fica criptografado no Vault do Supabase.
- **Cada pessoa tem o próprio projeto Supabase**, e o mesmo APK serve para todos: na primeira tela o app pergunta qual projeto usar.
- **Os dados ficam no servidor.** Reinstalar o app ou trocar de celular não perde nada.

---

## 2. Preparar o computador

Instale, se ainda não tiver:

| Programa | Onde | Para quê |
|---|---|---|
| **Node.js LTS** | nodejs.org | Rodar os scripts, o Supabase CLI e o Expo |
| **Git** | git-scm.com | Baixar e atualizar o código |
| VS Code (opcional) | code.visualstudio.com | Ver e editar o código |

Depois de instalar, abra um **PowerShell novo** e confira com `node -v` e `git --version`.

Contas que você vai criar ao longo do guia, todas gratuitas:

- Meu Pluggy
- Dashboard da Pluggy
- Supabase
- Expo (só para gerar o APK)
- GitHub, se o repositório for privado

No celular: um **Android** e, para testar em desenvolvimento, o app **Expo Go** da Play Store.

---

## 3. Baixar o código

No PowerShell, na pasta onde quer guardar o projeto:

```
git clone https://github.com/LeaoBTW/leao-financas.git
cd leao-financas
```

Se o repositório for privado, o Git pede o login do GitHub e precisa ter acesso liberado. Para pegar atualizações depois: `git pull`.

Na pasta `atalhos` ficam os atalhos:

| Arquivo | O que faz |
|---|---|
| `INSTALAR-BACKEND.bat` | Instala ou atualiza o servidor num projeto Supabase |
| `INSTALAR-DEPENDENCIAS.bat` | Instala as bibliotecas do app |
| `ABRIR-NO-EXPO-GO.bat` | Abre o app em modo de desenvolvimento (QR code) |
| `GERAR-APK.bat` | Gera o APK e baixa para a pasta `apk` |

---

## 4. Conectar os bancos (Meu Pluggy)

1. Acesse **meu.pluggy.ai** e crie uma conta.
2. Clique em **Nova conexão**, escolha o banco e **autorize no site ou app do banco**, até o fim.
3. A conexão fica com a **bolinha verde**. Repita para cada banco. O limite é de **5 conexões**.

**Dicas:**

- Autorize **contas, cartões e investimentos**. O que não for autorizado não chega ao app.
- Alguns bancos criam duas conexões numa autorização (o Inter fez isso). Se forem repetidas, apague uma, ficando com a que tem cartão e investimentos.
- Se ficarem as duas, o app junta contas e investimentos repetidos sozinho.

---

## 5. Credenciais e conexões (Dashboard da Pluggy)

### 5.1 Conta e credenciais

1. Acesse **dashboard.pluggy.ai** e crie uma conta.
2. Abra **Aplicações** e entre na aplicação (ex.: "Pluggy Demo App").
3. Em **Credenciais**, copie o **Client ID** e o **Client Secret**. **Não** clique em **Renovar Secret**.

**Pode ignorar:**

- o aviso de **15 dias de trial**: ele é da parte comercial, e o uso pessoal pelo conector MeuPluggy continua gratuito depois disso;
- "Solicitar acesso à produção", **webhooks** e "Falar com vendas";
- o aviso amarelo de "Conector offline", a não ser que o seu banco esteja nele.

### 5.2 Conector MeuPluggy

1. Vá em **Dados Financeiros > Customização > Conectores**.
2. Com **"Padrão para todos selecionados"** ligado, o **(200) MeuPluggy** já está ativo. Confira buscando **200**.

### 5.3 Vincular cada conexão e copiar o id

Faça isto para cada conexão do Meu Pluggy:

1. Clique em **Visão Geral > Conecte um item demo > Conectar**, ou em **Conectar Conta** dentro da aplicação.
2. Escolha o conector **MeuPluggy**, não o banco.
3. Clique em **Continuar**. Abre uma aba do Meu Pluggy: entre, escolha as conexões e autorize. A aba fecha sozinha.
4. Feche o widget e **atualize a página (F5)**.
5. Em **Itens Conectados**, abra a conexão e copie o **id** do topo (36 caracteres, ex.: `2ba89140-df9b-40a5-b34d-d48d14db3da3`).
6. Na aba **Investimentos** do item dá para conferir se os investimentos estão chegando.

**Se der "Um erro inesperado ocorreu":**

- permita pop-ups para dashboard.pluggy.ai;
- deixe o Meu Pluggy logado no mesmo navegador;
- apague o item com erro e tente de novo.

---

## 6. Criar o projeto no Supabase

1. Acesse **supabase.com** e crie uma conta.
2. Clique em **New project** e preencha:
   - **Name**: livre.
   - **Database Password**: forte, e **guarde**.
   - **Region**: **South America (São Paulo)**.
   - **Enable Data API**: ligado.
   - **Automatically expose new tables**: **desligado**.
   - **Enable automatic RLS**: ligado.
3. Anote:
   - **Project ID**: em **Project Settings > General** (20 caracteres).
   - **Chave pública**: em **Project Settings > API Keys**, a `sb_publishable_…`, ou a *anon* se só existirem as antigas. **Nunca** use a *secret* nem a *service_role*.
4. Crie o usuário do app em **Authentication > Users > Add user > Create new user**:
   - e-mail e senha, marcando **Auto Confirm User**;
   - o projeto aceita **um único usuário**; uma trava no banco impede um segundo.

---

## 7. Instalar o servidor

Dê dois cliques em **`INSTALAR-BACKEND.bat`**.

1. Digite o **Project ID**.
2. Responda se o projeto é de **outra pessoa**:
   - **s**: desconecta qualquer conta Supabase antes e depois. Use quando instalar para outra pessoa.
   - **n**: usa o seu login.
3. Na primeira vez, o navegador abre para **entrar no Supabase**. Se pedir um código de verificação, cole na janela.
4. Digite a **senha do banco de dados** (não aparece enquanto digita).
5. Confirme as migrações em **Yes** e aperte **Enter**.
6. Espere aparecer **"Backend instalado."**.

**O que o script faz,** usando o Supabase CLI via `npx`:

- `supabase login` e `supabase link --project-ref <ID>`;
- `supabase db push`: aplica todas as migrações de `supabase/migrations`, criando tabelas, segurança (RLS), Vault e agendamentos;
- `supabase functions deploy <função> --no-verify-jwt --use-api` para `salvar-credenciais`, `validar-conexao` e `sync`. Não precisa de Docker.

**Rode de novo sempre que algo em `supabase/` mudar,** por exemplo depois de um `git pull` com migração nova. Ele só aplica o que falta.

Pelo PowerShell, o equivalente é:
```
powershell -ExecutionPolicy Bypass -File scripts\instalar.ps1 -ProjectRef SEU_PROJECT_ID
```
Para o projeto de outra pessoa, acrescente `-Sair` no fim.

---

## 8. Testar o servidor (opcional)

Faz pelo terminal o mesmo que a configuração inicial do app faz, e mostra o resultado:

```
node scripts\testar-backend.mjs
```

Ele pede:

- a URL (`https://<ProjectID>.supabase.co`) e a chave pública;
- o login (a senha aparece como `*`);
- o Client ID e o Client Secret;
- os ids das conexões, separados por vírgula.

No fim mostra o status da sincronização, a contagem de transações, internas e investimentos, e os avisos. O Secret não é gravado em arquivo nenhum.

---

## 9. Instalar as bibliotecas do app

Dê dois cliques em **`INSTALAR-DEPENDENCIAS.bat`**. Leva alguns minutos.

- As versões ficam fixadas em `mobile/package.json` (Expo SDK 57, React 19.2.3, `react-dom` 19.2.3).
- O script roda `npm install` e `npx expo install --fix` para alinhar com o Expo.
- Avisos amarelos de `ERESOLVE overriding peer dependency` sobre `react-native-worklets` podem ser ignorados. Só importa o que vier como `npm error`.

---

## 10. Rodar o app em desenvolvimento (Expo Go)

Serve para testar mudanças no código sem gerar APK.

1. Dê dois cliques em **`ABRIR-NO-EXPO-GO.bat`**. Ele usa `--tunnel`, que funciona mesmo em redes que bloqueiam o acesso direto.
   - Na primeira vez, ele pergunta se pode instalar o **@expo/ngrok**: responda **yes**.
   - Se depois disso der "Install @expo/ngrok and try again", feche e abra de novo.
2. Escaneie o QR code com o **Expo Go** no celular.
3. Para carregar mudanças, chacoalhe o celular e toque em **Reload**.

Se celular e PC estiverem no mesmo Wi-Fi, `cd mobile` e `npx expo start` é mais rápido.

O aviso amarelo **"Cannot connect to Expo CLI"** com túnel só desliga a atualização automática. O app funciona; use o **Reload**.

---

## 11. Gerar o APK

Dê dois cliques em **`GERAR-APK.bat`**. É só isso, sem editar nenhum arquivo.

**Na primeira vez:**

1. Crie uma conta em **expo.dev**, se ainda não tiver, e entre com ela quando o script pedir.
2. Responda **Y** para:
   - criar o projeto na Expo. Isso grava um `projectId` em `mobile/app.json`: **faça commit dessa mudança**;
   - gerar a **chave Android (keystore)**. Ela fica guardada na conta Expo. **Use sempre a mesma conta**: com outra chave, o Android não aceita instalar por cima e seria preciso desinstalar.

**O que acontece:**

- O build roda na nuvem da Expo e leva de **10 a 30 minutos** na fila gratuita.
- O **número da versão sobe sozinho** a cada APK: `eas.json` usa `appVersionSource: remote` e `autoIncrement`. Isso só muda o número interno (versionCode); o que decide quais atualizações o APK recebe é a impressão digital (ver etapa 13).
- No fim, o APK é baixado para a pasta **`apk`**, como `LeaoFinancas.apk` e uma cópia com a data, e a pasta abre sozinha.
- Se o download automático falhar, o APK continua disponível no link mostrado na janela, ou em **expo.dev > projeto > Builds**.

Mande o `LeaoFinancas.apk` para o celular e instale. Veja a etapa 12.

---

## 12. Instalar e configurar no celular

Estas são as etapas 5 e 6 do **[Guia do usuário](GUIA-USUARIO.md)**.

1. Abra o `LeaoFinancas.apk` no celular.
   - Permita **instalar desta fonte**.
   - Se o Play Protect avisar, toque em **Instalar mesmo assim**.
2. No app, preencha na ordem:
   - **Seu projeto**: Project ID e chave pública.
   - **Entrar**: o usuário criado em *Authentication > Users*.
   - **Credenciais da Pluggy**: Client ID e Client Secret.
   - **Suas conexões**: cole cada id, toque em **Verificar**, dê um apelido se quiser e toque em **Adicionar**.
   - **Continuar**, depois **Sincronizar e concluir**. Leva de 1 a 2 minutos.

Para atualizar o app, instale o APK novo **por cima**.

---

## 13. Atualizações e mais pessoas

### Quando o código mudar

| Mudou | Faça |
|---|---|
| Telas, cálculos (código em `mobile/`) | `PUBLICAR-ATUALIZACAO.bat`: todos os celulares recebem sozinhos, sem APK novo |
| Algo em `supabase/` | `ATUALIZAR-BACKEND-TODOS.bat` (ou deixe o `PUBLICAR-ATUALIZACAO.bat` fazer antes de publicar) |
| Biblioteca nativa nova, permissão, ícone ou nome | `INSTALAR-DEPENDENCIAS.bat` e `GERAR-APK.bat`; instale o APK novo em cada celular |

**Atualizações pela nuvem (EAS Update)**

- Funcionam a partir do APK **1.1.0** (o primeiro com `expo-updates`).
- O `runtimeVersion` é uma **impressão digital** (`policy: fingerprint` no `app.json`), calculada a partir das bibliotecas nativas e da configuração do app. Uma atualização só chega aos APKs com a mesma impressão: se entrar biblioteca nativa nova, permissão, ícone ou mudar o `app.json`/`eas.json`, a impressão muda e é preciso **gerar e instalar um APK novo uma vez**; daí em diante as atualizações voltam a chegar normalmente. Um APK gerado antes dessa troca (com `appVersion`) não recebe atualizações novas: instale o APK novo por cima.
- O `PUBLICAR-ATUALIZACAO.bat` confere isso antes de publicar: se nenhum APK foi gerado com a impressão atual, ele para e pede o `GERAR-APK.bat`. Para ver a impressão atual: `npx expo-updates runtimeversion:resolve --platform android` (na pasta `mobile`).
- Canal `producao` (definido no `eas.json`). O app confere ao abrir e baixa em segundo plano. Quando termina, aparece no topo de qualquer tela o aviso "Atualização do app pronta", com "Reiniciar agora" e "Depois" (sem reiniciar, entra na abertura seguinte).
- **Novidades:** para mostrar "O que há de novo" uma vez depois da atualização, acrescente uma entrada no topo de `mobile/src/dados/novidades.ts` antes de publicar (novo `id`, data e itens; não mude as antigas). Quem pulou atualizações vê todas as novidades que perdeu, juntas. O Claude escreve esse texto junto com cada mudança e mostra no resumo para aprovação.
- Se a versão nova travar ao abrir, o `expo-updates` volta sozinho para a anterior. Para voltar todos de propósito: `DESFAZER-ATUALIZACAO.bat` (ou expo.dev › Updates › Republish).

**Servidor de todos de uma vez**

1. `CONFIGURAR-PROJETOS.bat` (uma vez): para cada pessoa, nome, Project ID, senha do banco e o token de acesso da conta Supabase dela (supabase.com/dashboard/account/tokens). No seu projeto, deixe o token vazio. Fica em `%APPDATA%\LeaoFinancas\projetos.json`, com senha e token cifrados pelo Windows (só abrem no seu usuário).
2. `ATUALIZAR-BACKEND-TODOS.bat`: aplica migrações e publica as funções em todos, sem perguntar, e mostra um resumo por pessoa. Grava a versão aplicada; o `PUBLICAR-ATUALIZACAO.bat` só roda o servidor de novo se algo em `supabase/` mudou, e não publica o app se o servidor de alguém falhar.
3. Atenção: o token e a senha do banco dão acesso total ao projeto da pessoa (inclusive aos dados). Combine com cada um antes.

Guarde as mudanças no Git:
```
git add -A
git commit -m "descrição da mudança"
git push
```

### Configurar para outra pessoa (ex.: mãe)

1. **Ela** faz as seções 4, 5 e 6 com as contas **dela**: Meu Pluggy, Pluggy e Supabase.
2. **Você** roda `INSTALAR-BACKEND.bat` com o Project ID dela, respondendo **s** para "outra pessoa". Ela entra na conta Supabase dela no navegador, e no fim a conta é desconectada do seu PC.
3. Ela instala o **mesmo APK** e faz a seção 12 com os dados dela.

Quem instala não fica com acesso a nada: o projeto, as credenciais e o login são dela.

---

## 14. Referência técnica

### Estrutura

```
atalhos/*.bat           atalhos (instalar, atualizar todos, publicar, desfazer, APK, Expo Go)
docs/                   GUIA-USUARIO.md e GUIA-COMPLETO.md
scripts/
  instalar.ps1          instala ou atualiza o servidor de um projeto
  configurar-projetos.ps1, atualizar-backend-todos.ps1, comum.ps1   servidor de todos
  publicar-atualizacao.ps1, desfazer-atualizacao.ps1                EAS Update
  testar-backend.mjs    teste de ponta a ponta pelo terminal
supabase/
  config.toml
  migrations/           esquema do banco, em ordem de data
  functions/
    salvar-credenciais/ valida na Pluggy e guarda o Secret no Vault
    validar-conexao/    confere um id e mostra banco e contas (e salva)
    sync/               contas, transações, investimentos e histórico mensal
    _shared/            cliente Pluggy, Supabase e utilitários
mobile/                 app Expo Router (React Native + TypeScript)
  app/                  telas (abas, detalhes, gerenciar, configuração)
  src/                  dados, contexto (sessão, sincronização, privacidade), tema, componentes
  eas.json              perfis de build (apk com versão automática)
  gerar-apk.ps1, instalar-dependencias.ps1
```

### Banco de dados (principais tabelas)

| Tabela | Conteúdo |
|---|---|
| `profiles` | Usuário único do projeto e se a configuração inicial terminou |
| `pluggy_credentials` | Client ID; o Secret fica no **Vault** (só o id do segredo aqui) |
| `connections` | Conexões MeuPluggy (id do item, banco, apelido, status) |
| `accounts` | Contas e cartões (e contas manuais), com junção de duplicadas. Cartão manual pode ter `dia_fechamento`, `dia_vencimento` e `limite_credito` (faturas como as dos bancos) |
| `contas_mesmo_cartao` | Resposta à pergunta "esses dois cartões são o mesmo?" (cartão com o mesmo final em duas conexões, uma sem banco) |
| `transactions` | Lançamentos, parcelas, fatura, categoria, natureza (compra, estorno, pagamento de fatura, investimento...), movimento interno e anotação |
| `faturas` | Faturas fechadas dos cartões (fechamento, vencimento, total, mínimo, pagamentos), vindas da Pluggy |
| `acertos`, `acertos_pagamentos` | A receber e a pagar, com pagamentos em partes e vínculo com a transação do banco |
| `investments` | Investimentos (renda fixa ou variável) vindos da Pluggy |
| `historico_saldos` | Saldo de cada mês por investimento e poupança (a Pluggy só dá o atual) |
| `categories`, `category_rules`, `budgets`, `metas`, `recorrencias` | Organização feita pelo usuário |
| `gastos_fixos` | Gastos fixos confirmados (e os descartados na revisão), com as descrições ou CPF/CNPJ (`doc:<números>`) que os identificam |
| `compras_categoria` | Categoria escolhida para uma compra parcelada inteira; as parcelas novas herdam na sincronização |
| `tags`, `transacao_tags`, `compras_tags` | Tags suas (nome e cor), quais transações têm cada tag e tags escolhidas para uma compra parcelada inteira (as parcelas novas recebem na sincronização) |
| `comprovantes` | Fotos e PDFs anexados às transações: caminho no Storage, tamanho e data da transação. Os arquivos ficam no bucket privado `comprovantes` (1 GB grátis, separado dos 500 MB do banco), cada usuário só na própria pasta |
| `sync_log` | Histórico das sincronizações, com erros e avisos |

As telas leem as views **`v_contas`**, **`v_transacoes`** e **`v_investimentos`**, que respeitam o RLS.

### Regras automáticas

- **Movimento interno**: fica fora dos totais de entrada e saída. É marcado quando:
  - a categoria da Pluggy é "Same person transfer" ou "Credit card payment";
  - a descrição tem "pagamento fatura" (na conta) ou "pagamento" como entrada no cartão;
  - o Pix ou TED tem o seu CPF do outro lado;
  - há uma saída e uma entrada de mesmo valor em contas suas em até 2 dias, sem terceiro identificado.
- **Categorias**: a efetiva é a sua (se houver); senão a da Pluggy corrigida por você (`pluggy_categoria_manual_id`, que a sincronização não sobrescreve); senão a original da Pluggy. Regras (`category_rules`) apontam para uma categoria sua ou uma da Pluggy e olham o CPF/CNPJ do outro lado, o nome do outro lado (contém/exato) ou a descrição (contém/exato), podendo valer só para saídas ou só para entradas. Prioridade: CPF/CNPJ > nome > descrição; exato > contém; depois o texto mais longo e a regra mais nova.
- **Gastos fixos**: cada um guarda descrições limpas (sem "Pix enviado", números, cidade) e/ou o CPF/CNPJ de quem recebe (`doc:<números>`, que tem preferência). Toda saída com a mesma descrição ou para o mesmo documento entra nele. O app sugere candidatos quando a mesma descrição aparece em 3 ou mais dos últimos 4 meses com valor parecido, ou em 2 meses seguidos com valor quase igual, no máximo uma vez por mês e com cobrança no mês atual ou no anterior. Lançamentos recorrentes de saída contam como fixos automaticamente.
- **Comprovantes**: fotos viram WebP comprimido no celular (tenta 200 KB reduzindo qualidade e largura; aceita até 400 KB para cupom comprido); PDF até 2 MB. Ao excluir um lançamento manual, o app pergunta se apaga os comprovantes junto; se a transação some de outro jeito, o comprovante fica sem vínculo e continua filtrável pela data. O ZIP é montado aos pedaços (cada arquivo vai direto para o disco, sem acumular na memória) e dividido em partes de até 200 MB, geradas uma de cada vez; a parte anterior é apagada do cache antes da próxima. O total usado vem da função `uso_comprovantes()` (soma no servidor).
- **Faturas**: a linha "TOTAL DA FATURA" que alguns bancos (ex.: Caixa) lançam no cartão vira movimento interno (não é gasto); o app usa o valor dela como total da fatura até o banco mandar a fatura pela Pluggy. Depois do fechamento previsto, a fatura aparece como fechada (a pagar), não mais como aberta. Compra feita no próprio dia do fechamento vai para a fatura seguinte; quando o banco manda a linha "TOTAL DA FATURA", vale a hora dela (o comprado antes entra na fatura que fechou).
- **Compras parceladas**: `chave_compra()` identifica a compra (cartão + descrição sem o número da parcela + nº de parcelas + total em reais); `categorizar_compra()` aplica a categoria a todas as parcelas e guarda em `compras_categoria`.
- **Quanto posso gastar**: modo "pela fatura" (padrão) soma as faturas que vencem no mês e tira as compras no cartão e os fixos cobrados no cartão; modo "pela compra" conta cada compra no dia.
- **Duplicadas**: a mesma conta, ou o mesmo investimento, vindo de duas conexões fica uma vez só.
- **Agendamentos (pg_cron)**:
  - `sync-diario` às 09:00 UTC (06:00 de Brasília);
  - `recorrencias-diarias` às 03:05 UTC (00:05 de Brasília).

### Cache no celular e hibernação

- O cache das consultas fica no AsyncStorage, cifrado (XChaCha20-Poly1305) e gravado em pedaços de até 512 KB, em base64 (o Android não lê itens acima de ~2 MB).
- Só ficam guardados o mês atual + 3 anteriores (`MESES_GUARDADOS` em `mobile/src/lib/janela.ts`) e as transações de cartão das faturas desse período. Buscas, histórico de 6 meses dos gráficos e meses antigos são buscados na hora e não são guardados.
- Gastos fixos usam a mesma janela (3 meses completos + o atual).
- Contra a hibernação do plano grátis: o app anota a hora de cada consulta e uma tarefa em segundo plano (`expo-background-task`, ~12 h, só no APK) chama `ping()` (migração `20261002200000_ping.sql`) se passarem 3 dias sem consulta.

### Segurança

- RLS em todas as tabelas; tabelas **não** expostas automaticamente, com permissões explícitas.
- O app só consegue alterar categoria, apelido, "ocultar" e se é movimento interno; valores vindos do banco são protegidos por gatilho.
- No celular:
  - sessão e cache ficam criptografados (XChaCha20-Poly1305), com a chave no Keystore do Android;
  - sair apaga tudo do aparelho;
  - `allowBackup: false`;
  - desbloqueio por digital.

### Trocar a senha do usuário do app

No Supabase, abra **SQL Editor** e rode, trocando o e-mail e a nova senha:
```sql
update auth.users
   set encrypted_password = extensions.crypt('NOVA_SENHA', extensions.gen_salt('bf'))
 where email = 'email@exemplo.com';
```
**Não apague o usuário**: todas as tabelas estão ligadas a ele e seriam apagadas junto.

---

## 15. Solução de problemas

| Sintoma | Causa e solução |
|---|---|
| `npx.ps1 não pode ser carregado` / política de execução | Use os `.bat`, ou `powershell -ExecutionPolicy Bypass -File ...`. |
| `ERESOLVE could not resolve` com `react-dom` | O `react-dom` precisa ter a mesma versão do `react`; já está fixado no `package.json`. Rode `INSTALAR-DEPENDENCIAS.bat` de novo. |
| `CommandError: Install @expo/ngrok and try again` | Rode de novo. Se persistir: `cd mobile` e `npm install --save-dev @expo/ngrok@^4.1.0`. |
| "Cannot connect to Expo CLI" no Expo Go | Normal com túnel; use **Reload**. |
| Erro 410 `ENDPOINT_DEPRECATED` na Pluggy | A Pluggy aposentou um endereço; o código já usa `/v2/transactions`. Se aparecer em outro endereço, atualize `supabase/functions/_shared/pluggy.ts` e rode `INSTALAR-BACKEND.bat`. |
| Sincronização "ok", mas faltam investimentos | Confira no Dashboard da Pluggy (item > Investimentos) em qual conexão eles estão e se ela está em **Ajustes > Conexões**. Os avisos da última sincronização aparecem em Ajustes. |
| "Conexão não encontrada" | O id não foi vinculado pelo conector MeuPluggy (seção 5.3) ou pertence a outra aplicação Pluggy. |
| "Client ID ou Client Secret da Pluggy inválidos" | Copie de novo em Aplicações > Credenciais. Se alguém clicou em **Renovar Secret**, cadastre o novo em Ajustes > Credenciais. |
| "Este projeto aceita apenas um usuário" | Já existe um usuário; use-o. |
| Transações novas demoram | O Open Finance entrega com atraso de horas até 1 dia; não é o app. |
| App sem dados / projeto pausado | Projetos gratuitos do Supabase sem uso por vários dias podem ser pausados: abra o projeto no site e clique em **Restore**. |
| Build do APK falhou | Abra o link do build na janela para ver o log. Se for dependência, rode `INSTALAR-DEPENDENCIAS.bat` e tente de novo. |
| APK novo não instala por cima | Foi gerado com outra conta Expo (outra keystore). Gere com a conta original, ou desinstale e instale de novo (os dados voltam ao entrar). |
