# Leão Finanças: como configurar o app num celular novo

Guia para quem vai **usar** o app, por exemplo um familiar. O arquivo do app (APK) já existe e alguém com o computador preparado ajuda em uma etapa.

Cada pessoa tem as próprias contas e o próprio servidor, e ninguém vê os dados de ninguém, nem quem ajudou a instalar.

**Tempo total:** cerca de 1 hora, a maior parte esperando bancos e sites.

**Você vai precisar de:**

- Celular Android
- Um e-mail
- O app do seu banco instalado e funcionando (para autorizar o Open Finance)
- O arquivo `LeaoFinancas.apk`, enviado por quem administra o app
- Na etapa 4, a ajuda de quem tem o computador com o projeto

> **Onde guardar as senhas:** ao longo do guia você cria algumas senhas e códigos (Client Secret, senha do banco de dados). Guarde num gerenciador de senhas ou num papel em lugar seguro. **Nunca mande essas informações por WhatsApp, e-mail ou chat.**

---

## Resumo das etapas

| Etapa | Onde | O que sai dela |
|---|---|---|
| 1. Conectar os bancos | meu.pluggy.ai | Bancos autorizados no Open Finance |
| 2. Liberar o acesso aos seus dados | dashboard.pluggy.ai | Client ID, Client Secret e o **id de cada conexão** |
| 3. Criar o seu servidor | supabase.com | Project ID, chave pública, seu login do app |
| 4. Instalar o servidor | Computador de quem administra | Servidor pronto |
| 5. Instalar o app | Celular | App instalado |
| 6. Configurar o app | Celular | App funcionando com seus dados |

---

## Etapa 1: Conectar os bancos no Meu Pluggy

O Meu Pluggy é o serviço gratuito, regulado pelo Banco Central, que busca seus dados nos bancos pelo Open Finance.

1. Acesse **meu.pluggy.ai** e crie uma conta.
2. Toque em **Nova conexão** e escolha o banco.
3. Você vai ser levado ao site ou app do banco para **autorizar o compartilhamento**. Vá até o fim da tela do banco e espere voltar para o Meu Pluggy.
4. A conexão aparece com uma **bolinha verde**. Repita para cada banco.

**Dicas:**

- O limite gratuito é de **5 conexões**.
- **Autorize tudo o que o banco oferecer**: contas, cartões e investimentos. O que não for autorizado não aparece no app.
- Alguns bancos criam **duas conexões numa autorização só** (aconteceu com o Inter). Se elas repetirem as mesmas contas, pode apagar uma. Antes, confira qual tem cartão e investimentos e fique com essa.

---

## Etapa 2: Liberar o acesso aos seus dados (Dashboard da Pluggy)

Aqui você cria a "chave" que o app usa para ler os seus dados do Meu Pluggy. É de graça para uso pessoal.

### 2.1 Criar a conta e copiar as credenciais

1. Acesse **dashboard.pluggy.ai** e crie uma conta. Use o **mesmo e-mail** do Meu Pluggy, se possível.
2. No menu da esquerda, abra **Aplicações** e entre na aplicação que aparece (ex.: "Pluggy Demo App").
3. Em **Credenciais**, copie o **Client ID** e o **Client Secret** (botão de copiar ao lado de cada um) e guarde em lugar seguro.
   - **Não** clique em **Renovar Secret**: o Secret atual para de funcionar.

**Pode ignorar:**

- o aviso "Você tem 15 dias restantes no seu trial": ele é da parte comercial e não afeta o uso pessoal;
- a lista "Solicitar acesso à produção", os **webhooks** e o "Falar com vendas";
- o aviso amarelo de "Conector offline", a não ser que o seu banco esteja nele.

### 2.2 Conferir se o conector MeuPluggy está ligado

1. No menu, vá em **Dados Financeiros > Customização > Conectores**.
2. Se **"Padrão para todos selecionados"** estiver ligado, está tudo certo.
3. Para conferir, busque **200**: deve aparecer **(200) MeuPluggy** ligado.

### 2.3 Vincular cada banco e copiar o id da conexão

Faça isto **uma vez para cada conexão** do Meu Pluggy:

1. Em **Visão Geral**, clique em **Conecte um item demo > Conectar**. Ou, dentro da aplicação, clique em **Conectar Conta**.
2. No seletor, **não escolha o seu banco**. Escolha o conector **MeuPluggy**.
3. Clique em **Continuar**. Vai abrir **outra aba** do Meu Pluggy: entre, escolha as conexões e **autorize até o fim**. A aba fecha sozinha.
4. Volte para o Dashboard, feche a janelinha e **atualize a página (F5)**.
5. Em **Itens Conectados** aparece a conexão MeuPluggy. Clique nela e copie o **id** que fica no topo, com um botão de copiar. É um código de 36 caracteres, assim: `2ba89140-df9b-40a5-b34d-d48d14db3da3`.
6. Anote de qual banco é cada id.

**Se der "Um erro inesperado ocorreu":**

- permita pop-ups para o dashboard.pluggy.ai, pelo ícone na barra de endereço do navegador;
- deixe o Meu Pluggy logado no mesmo navegador;
- apague o item com erro (ícone de lixeira) e tente de novo;
- se os bancos foram conectados agora há pouco, espere uns 30 minutos.

---

## Etapa 3: Criar o seu servidor (Supabase)

O Supabase guarda os seus dados na nuvem, de graça. O projeto fica na **sua** conta.

1. Acesse **supabase.com** e crie uma conta com o seu e-mail.
2. Clique em **New project** e preencha:
   - **Name**: qualquer nome, ex.: `financas`.
   - **Database Password**: crie uma senha forte e **guarde**. Ela é pedida na etapa 4.
   - **Region**: **South America (São Paulo)**.
   - Nas opções:
     - **Enable Data API**: ligado.
     - **Automatically expose new tables**: **desligado**.
     - **Enable automatic RLS**: ligado.
3. Espere o projeto ficar pronto (1 a 2 minutos) e anote:
   - **Project ID**: em **Project Settings > General**. São 20 letras e números.
   - **Chave pública**: em **Project Settings > API Keys**, a que começa com `sb_publishable_`. Se só aparecerem as chaves antigas, use a **anon**. **Nunca** use a *secret* nem a *service_role*.
4. Crie o seu login do app em **Authentication > Users > Add user > Create new user**:
   - e-mail e uma senha (é a senha que você vai usar no app);
   - marque **Auto Confirm User**;
   - o projeto aceita **só um usuário**, que é você.

---

## Etapa 4: Instalar o servidor no seu projeto

Essa etapa é feita **no computador de quem administra o app**, com você do lado.

1. No computador, dê dois cliques em **`INSTALAR-BACKEND.bat`**, na pasta atalhos do projeto.
2. Quando pedir o **Project ID**, digite o seu (etapa 3).
3. Quando perguntar se o projeto é de **outra pessoa**, responda **s**. Assim a sua conta é desconectada do computador no fim.
4. O navegador abre: **entre na SUA conta do Supabase** e confirme.
   - Se pedir um código de verificação, copie o que aparece no navegador e cole na janela preta.
5. Quando pedir a **senha do banco de dados**, digite a senha da etapa 3. Ela não aparece enquanto você digita, é normal.
6. Quando perguntar se quer aplicar as mudanças, deixe em **Yes** e aperte **Enter**.
7. Espere aparecer **"Backend instalado."**. Leva uns 3 minutos.

---

## Etapa 5: Instalar o app no celular

1. Receba o arquivo **`LeaoFinancas.apk`**, por WhatsApp, Google Drive ou cabo.
2. Toque no arquivo. O Android vai pedir para **permitir instalar apps desta fonte**: permita e toque em **Instalar**.
3. Se o Play Protect avisar que o app é desconhecido, toque em **Instalar mesmo assim**. O app é instalado direto, sem passar pela loja.

**Atualizações:** a partir da versão 1.1.0 o app se atualiza sozinho: ao abrir, ele baixa a versão nova e usa na próxima vez que abrir (ou na hora, tocando na faixa "Versão nova do app baixada" no Início). De vez em quando, quando entrar algo novo no celular (câmera, notificações...), quem administra manda um APK novo; é só instalar por cima. Nada se perde, porque os dados ficam no servidor.

---

## Etapa 6: Configurar o app

Abra o **Leão Finanças** e siga as telas:

1. **Seu projeto**
   - **Endereço ou Project ID**: o Project ID da etapa 3.
   - **Chave pública**: a `sb_publishable_…` da etapa 3.
2. **Entrar**: o e-mail e a senha criados em *Authentication > Users*.
3. **Credenciais da Pluggy**: o **Client ID** e o **Client Secret** da etapa 2.
   - O Secret vai direto para o servidor, guardado criptografado, e nunca fica no celular.
4. **Suas conexões**: para cada id da etapa 2.3:
   - toque em **Adicionar conexão**, cole o id e toque em **Verificar**;
   - o app mostra o banco e as contas encontradas;
   - se quiser, dê um apelido (ex.: "Inter") e toque em **Adicionar**.
5. Toque em **Continuar** e depois em **Sincronizar e concluir**. A primeira vez busca 12 meses e leva de 1 a 2 minutos.

Pronto. Na próxima vez que abrir o app, ele pede a **digital**, se o celular tiver uma cadastrada.

---

## Como o app funciona no dia a dia

**Atualização dos dados**

- O app abre na hora, com o que já tinha guardado. Se a última atualização tiver mais de 30 minutos, ele atualiza sozinho.
- **Puxe a tela para baixo** para atualizar na hora.
- O servidor também atualiza sozinho **todo dia às 6h**.
- O celular guarda o **mês atual e os 3 anteriores** (e as faturas desse período). Meses mais antigos são buscados quando você os abre, o que leva cerca de 1 segundo.
- **O servidor não hiberna:** o Supabase grátis pausa depois de 7 dias sem uso. No app instalado (APK), se ele ficar 3 dias sem falar com o servidor, faz sozinho uma consulta mínima, mesmo fechado. A sincronização das 6h também conta como uso.
- **Um Pix ou compra novo não aparece na hora:** o Open Finance leva de algumas horas até 1 dia para entregar.

**As abas**

- **Início**: saldo total, um bloco por conta (deslize para o lado), cartões, investimentos, avisos de orçamento, o mês atual, gastos fixos e as últimas transações. O **olho** esconde os valores; o **+** cria um lançamento manual.
- **Transações**: por mês ou busca em todos os meses (pela descrição, pelo nome ou pelo CPF/CNPJ de quem pagou ou recebeu). Ao abrir uma transação aparecem, quando o banco informa, o nome, CPF/CNPJ, banco, agência e conta dos dois lados; a chave Pix o Open Finance não envia. Os filtros ficam no topo (Tipo, Conta, Categoria, Gastos fixos, Transferências). Toque numa transação para trocar a categoria, marcar que é transferência entre suas contas ou que é gasto fixo.
- **Análise**: fechamento do mês, gastos por categoria, orçamentos, maiores gastos, os últimos 6 meses e gastos fixos.
- **Cartões**: escolha o mês no topo e veja a fatura de cada cartão que vence nele: fechamento, vencimento, total, mínimo, se já foi paga e os lançamentos. Os meses seguintes mostram a fatura aberta e as parcelas já previstas.
- **Investir**: renda fixa, renda variável e poupança. O seletor de mês no topo (na aba e em cada tipo) mostra como estava cada investimento no fim dos meses anteriores, desde a instalação. A comparação com o mês anterior começa a aparecer no mês seguinte à instalação.
- **Ajustes**: buscar o histórico de novo (12 meses, a partir de uma data ou por anos), gastos fixos, categorias e regras, orçamentos, metas, lançamentos recorrentes, comprovantes (espaço usado e liberar espaço), contas, conexões, aparência (10 cores, incluindo rosa, e modo escuro), sincronizar e sair.

**Categoria errada?** Abra a transação, toque em **Alterar** e em **Ver todas as categorias da Pluggy** para escolher a certa entre as categorias automáticas, sem criar uma sua. O app oferece criar uma regra para as próximas. A regra pode olhar o **CPF/CNPJ** ou o **nome** do outro lado (quem recebeu, se você pagou; quem pagou, se você recebeu) ou a **descrição**, que pode **conter** um trecho (ex.: "BOLADA" pega Clube Bolada e Cervejaria Bolada) ou ser **exatamente igual**. Também dá para limitar a só quando você paga ou só quando recebe. Antes de criar, o app mostra quantas transações a regra pega. Em *Ajustes > Categorias e regras* dá para ver a lista completa e criar regras para elas. **Compra parcelada** (ex.: 2/6): o app pergunta se a categoria vale **só para esta parcela** ou para **todas as parcelas** da compra, inclusive as que ainda vão chegar, sem mexer em outras compras na mesma loja.

**Transferências entre suas contas e pagamento de fatura** aparecem na lista, mas **não contam** como gasto nem como entrada. O app reconhece sozinho, e você pode corrigir tocando na transação.

**Tela inicial** (Ajustes > Tela inicial, ou o ícone de ajustes no topo do Início): escolha quais blocos aparecem e a ordem deles. Há blocos extras que vêm desligados: Faturas do mês, Orçamentos, Últimos 6 meses e Parcelas futuras.

**Quanto posso gastar** (bloco do Início): renda do mês − o que já saiu − o que ainda vai sair (− metas, se ligar), e quanto isso dá por dia até o fim do mês. Na interrogação ao lado aparece a conta detalhada e você escolhe de onde vem a renda (valor fixo, média dos últimos 3 meses ou só o que já entrou) e como o **cartão** conta: **pela fatura** (padrão: desconta as faturas que vencem no mês, como a que você paga dia 7; compras de agora ficam para o mês que vem) ou **pela compra** (cada compra conta no dia em que foi feita).

**Simular compra parcelada** (bloco do Início): informe cartão, valor (sem juros, ou com juros pelo valor da parcela e o preço à vista), parcelas e data. O app mostra em qual fatura cai a 1ª parcela, como ficam as próximas faturas, quanto do limite a compra ocupa, os juros e, se o bloco "Quanto posso gastar" estiver ligado, o efeito nele.

**A receber e a pagar** (bloco do Início): anote quem te deve e a quem você deve. Ao marcar "Recebi" ou "Paguei", dá para receber em partes e escolher: vincular à transação do banco (Pix/TED, que já entrou sozinha), criar um lançamento manual (dinheiro vivo) ou só registrar. Quando chega um Pix com o valor e o nome (ou CPF) da pessoa, o Início pergunta "O João te pagou?" (dá para desligar em Ajustes > Notificações > Dentro do app).

**Gastos fixos** são o que você paga todo mês: aluguel, internet, celular, academia, streaming. Abra pelo cartão **Gastos fixos** no Início (ou em Ajustes). O app procura pagamentos que se repetem e mostra um de cada vez: **arraste para a direita** se é fixo, **para a esquerda** se não é (ou use os botões ✓ e ✕; a seta desfaz). Também dá para marcar direto na transação, reconhecendo os próximos meses pela **descrição** ou pelo **CPF/CNPJ de quem recebe** (bom para aluguel e Pix para pessoas, em que a descrição muda). Depois disso os próximos meses entram sozinhos, e a tela mostra quanto é fixo por mês, o que já foi pago e o que falta, e avisa quando uma cobrança subiu ou não apareceu.

**Notificações** (Ajustes > Notificações): avisos agendados no próprio celular, mesmo com o app fechado, cada tipo com seus lembretes (antecedência e hora, como no Google Agenda):
- **Cartões**: vencimento e fechamento da fatura, cartão por cartão.
- **Gastos fixos** e **lançamentos recorrentes**: antes do dia em que costumam cair.
- **Metas**: quando o prazo se aproxima.
- **Resumo da semana** e **lembrar de abrir o app** depois de alguns dias.

Tocar num aviso abre a tela dele (o de cartão abre Cartões no mês da fatura, com o cartão destacado). "Mostrar valores" decide se o valor aparece na tela de bloqueio. Os avisos se atualizam sempre que o app abre.

**Comprovantes**: em qualquer transação (do banco ou manual), toque em **Anexar comprovante** para tirar foto, escolher da galeria ou anexar um PDF. A foto é comprimida antes de subir (cerca de 200 KB; cupom de mercado comprido até 400 KB), então 1 GB grátis guarda uns 4 a 5 mil comprovantes. Toque na miniatura para ver, compartilhar ou apagar. Em *Ajustes > Comprovantes* aparece o espaço usado e a opção **Liberar espaço**: escolha "mais de 1/2/3 anos", um período ou todos, baixe um ZIP (para salvar no Drive ou no computador) e depois apague. Acima de 200 MB o app gera vários ZIPs, um de cada vez: salve um, toque em Continuar e ele gera o próximo. Ao excluir um lançamento manual com comprovante, o app pergunta se apaga o comprovante junto. Quando passar de 90%, o Início avisa.

**Lançamentos manuais** são para o que o banco não informa: dinheiro vivo, cartão adicional, vale-refeição. Eles podem **repetir** sozinhos: todo dia, de segunda a sexta, toda semana, em dias escolhidos, todo mês no dia X ou na Nª semana (ex.: 2ª terça).

---

## Problemas comuns

| O que aparece | O que fazer |
|---|---|
| Uma conexão parou de atualizar ou pede nova autorização | A autorização do Open Finance tem prazo. Renove no **Meu Pluggy**, na conexão daquele banco. |
| "Conexão não encontrada" ao adicionar um id | O id não foi vinculado pelo conector MeuPluggy no Dashboard (etapa 2.3), ou foi copiado errado. |
| Investimentos zerados | Confira se a conexão com os investimentos está em **Ajustes > Conexões** e se o banco autorizou investimentos no Meu Pluggy. |
| "Este projeto aceita apenas um usuário" | Já existe um usuário no Supabase. Use esse login, ou apague o usuário em *Authentication > Users*. |
| Esqueci a senha do app | Peça a quem administra: o **Guia completo** tem o passo para trocar a senha pelo painel do Supabase. **Não apague o usuário**: isso apaga todos os dados do app. |
| Troquei de celular | Instale o APK e entre com o mesmo projeto e login. Tudo volta, porque os dados estão no servidor. |
| O app não abre os dados (servidor pausado) | Projetos gratuitos do Supabase sem uso por muitos dias podem ser pausados. Entre em supabase.com, abra o projeto e clique em **Restore**. |

## Segurança, em resumo

- Os dados ficam no **seu** projeto do Supabase. Quem ajudou a instalar não tem acesso depois da etapa 4.
- O Client Secret fica **só no servidor**, criptografado.
- No celular, o que fica guardado é criptografado, com a chave no cofre do Android.
- **Sair** (em Ajustes) apaga do celular a sessão e todos os dados guardados.
