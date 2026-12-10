// Notificações: liga/desliga geral e por tipo, cada um com seus lembretes (antecedência + hora).
// Tipos: vencimento e fechamento de cada cartão, gastos fixos, lançamentos recorrentes, metas,
// resumo semanal e lembrete para abrir o app. Mostra os próximos avisos agendados.
import { type ReactNode, useState } from "react";
import { Linking, Switch, TextInput, View } from "react-native";
import { Stack } from "expo-router";
import { avisosDoCartao, fechamentoDoCartao, type GrupoAvisos, useNotificacoes } from "@/contexto/Notificacoes";
import { contasVisiveis, useContas } from "@/dados/consultas";
import { DIAS_SEMANA, usePlanoNotificacoes } from "@/componentes/AgendadorNotificacoes";
import { EditorLembretes } from "@/componentes/EditorLembretes";
import { ComDica } from "@/componentes/Dica";
import { notificacaoDeTeste, notificacoesDisponiveis, pedirPermissao } from "@/lib/notificacoes";
import { Aviso, Botao, Cartao, Chip, Linha, Secao, Tela, Texto, Vazio, ESCALA_MAX } from "@/componentes/ui";
import { useCores } from "@/tema";
import { aplicarMascara, exibirMascara } from "@/lib/mascaras";

function Interruptor({ valor, aoMudar }: { valor: boolean; aoMudar: (v: boolean) => void }) {
  const c = useCores();
  return <Switch value={valor} onValueChange={aoMudar} trackColor={{ true: c.primaria, false: c.trilho }} thumbColor={c.superficie} />;
}

/** Um tipo de aviso: título, explicação, interruptor e (ligado) os lembretes. */
function BlocoAviso({
  titulo,
  sub,
  dica,
  grupo,
  aoMudar,
  children,
}: {
  titulo: string;
  sub?: string;
  dica?: string;
  grupo: GrupoAvisos;
  aoMudar: (g: GrupoAvisos) => void;
  children?: ReactNode;
}) {
  const nome = <Texto forte tamanho={14}>{titulo}</Texto>;
  return (
    <View>
      <Linha>
        <View style={{ flex: 1 }}>
          {dica ? <ComDica dica={dica}>{nome}</ComDica> : nome}
          {sub ? <Texto sec tamanho={12}>{sub}</Texto> : null}
        </View>
        <Interruptor valor={grupo.ativo} aoMudar={(v) => aoMudar({ ...grupo, ativo: v })} />
      </Linha>
      {grupo.ativo ? (
        <View style={{ marginTop: 6 }}>
          <EditorLembretes lembretes={grupo.lembretes} aoMudar={(l) => aoMudar({ ...grupo, lembretes: l })} />
        </View>
      ) : null}
      {children}
    </View>
  );
}

const quandoCurto = (d: Date) =>
  `${DIAS_SEMANA[d.getDay()].slice(0, 3)} ${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")} ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;

export default function Notificacoes() {
  const c = useCores();
  const { config, salvar } = useNotificacoes();
  const contas = contasVisiveis(useContas().data).filter((a) => a.tipo === "CREDIT" && !a.manual);
  const { avisos } = usePlanoNotificacoes(config);
  const [semPermissao, setSemPermissao] = useState<"negada" | "bloqueada" | null>(null);
  const [testado, setTestado] = useState<string | null>(null);
  const [horaResumo, setHoraResumo] = useState(config.resumo.hora);

  async function ligarGeral(v: boolean) {
    if (!v) return salvar({ ...config, ativo: false });
    if (!notificacoesDisponiveis) return salvar({ ...config, ativo: true }); // só para configurar; no APK pede a permissão
    const r = await pedirPermissao();
    if (!r.ok) return setSemPermissao(r.podePerguntar ? "negada" : "bloqueada");
    setSemPermissao(null);
    salvar({ ...config, ativo: true });
  }

  function salvarHoraResumo(h: string) {
    setHoraResumo(h);
    const m = h.match(/^(\d{1,2}):(\d{2})$/);
    if (m && Number(m[1]) < 24 && Number(m[2]) < 60) {
      salvar({ ...config, resumo: { ...config.resumo, hora: `${m[1].padStart(2, "0")}:${m[2]}` } });
    }
  }

  return (
    <Tela bordas={[]}>
      <Stack.Screen options={{ title: "Notificações", headerShown: true }} />

      {!notificacoesDisponiveis ? (
        <Aviso tipo="info">
          Você está no Expo Go, que não permite notificações no Android. Dá para configurar tudo aqui, mas os avisos só chegam no app instalado pelo APK (GERAR-APK.bat).
        </Aviso>
      ) : null}

      <Cartao>
        <Linha>
          <View style={{ flex: 1 }}>
            <Texto forte>Notificações</Texto>
            <Texto sec tamanho={12}>Avisos agendados neste celular, mesmo com o app fechado. Tocar num aviso abre a tela dele.</Texto>
          </View>
          <Interruptor valor={config.ativo} aoMudar={(v) => void ligarGeral(v)} />
        </Linha>
        {semPermissao ? (
          <View style={{ marginTop: 10 }}>
            <Aviso>
              {semPermissao === "bloqueada"
                ? "As notificações deste app estão bloqueadas no Android. Libere em Configurações do celular > Apps > Leão Finanças > Notificações."
                : "Sem permissão para notificar. Toque de novo e escolha Permitir."}
            </Aviso>
            {semPermissao === "bloqueada" ? (
              <Botao titulo="Abrir configurações do celular" tipo="secundario" onPress={() => void Linking.openSettings()} />
            ) : null}
          </View>
        ) : null}
        {config.ativo ? (
          <Linha estilo={{ marginTop: 14 }}>
            <View style={{ flex: 1 }}>
              <ComDica dica="As notificações aparecem na tela de bloqueio. Desligado, elas avisam sem mostrar valores.">
                <Texto>Mostrar valores</Texto>
              </ComDica>
            </View>
            <Interruptor valor={config.mostrarValores} aoMudar={(v) => salvar({ ...config, mostrarValores: v })} />
          </Linha>
        ) : null}
      </Cartao>

      <Secao titulo="Dentro do app" />
      <Cartao>
        <Linha>
          <View style={{ flex: 1 }}>
            <ComDica dica="Não é notificação: é uma pergunta no topo do Início. Quando entra (ou sai) uma transação do banco com o valor e a pessoa de algo em A receber ou A pagar, o app pergunta se é o pagamento. Sim vincula; Não é deixa de perguntar sobre aquela transação.">
              <Texto forte tamanho={14}>Perguntar sobre pagamentos de acertos</Texto>
            </ComDica>
            <Texto sec tamanho={12}>"O João te pagou R$ 50?"</Texto>
          </View>
          <Interruptor valor={config.perguntasAcertos} aoMudar={(v) => salvar({ ...config, perguntasAcertos: v })} />
        </Linha>
      </Cartao>

      {config.ativo ? (
        <>
          <Secao titulo="Cartões" />
          {contas.map((conta) => (
            <Cartao key={conta.id}>
              <Texto forte estilo={{ marginBottom: 10 }}>
                {conta.banco ?? "Cartão"} · {conta.nome}
              </Texto>
              <BlocoAviso
                titulo="Vencimento da fatura"
                dica="Avisa antes do dia de pagar a fatura, para não atrasar. Fatura já paga não avisa. Na fatura ainda aberta, o valor pode mudar até fechar."
                grupo={avisosDoCartao(config, conta.id)}
                aoMudar={(g) => salvar({ ...config, cartoes: { ...config.cartoes, [conta.id]: g } })}
              />
              <View style={{ height: 1, backgroundColor: c.borda, marginVertical: 12 }} />
              <BlocoAviso
                titulo="Fechamento da fatura"
                dica="Avisa antes da fatura fechar. Compras feitas depois do fechamento só entram na fatura seguinte, o que dá quase um mês a mais para pagar."
                grupo={fechamentoDoCartao(config, conta.id)}
                aoMudar={(g) => salvar({ ...config, fechamentos: { ...config.fechamentos, [conta.id]: g } })}
              />
            </Cartao>
          ))}
          {!contas.length ? <Vazio>Nenhum cartão de crédito conectado.</Vazio> : null}

          <Secao titulo="Contas do mês" />
          <Cartao>
            <BlocoAviso
              titulo="Gastos fixos"
              dica="Para cada gasto fixo, avisa antes do dia em que ele costuma cair (aluguel, internet, academia...). Os já pagos no mês não avisam."
              grupo={config.fixos}
              aoMudar={(g) => salvar({ ...config, fixos: g })}
            />
            <View style={{ height: 1, backgroundColor: c.borda, marginVertical: 12 }} />
            <BlocoAviso
              titulo="Lançamentos recorrentes"
              dica="Avisa antes de cada lançamento recorrente de saída que você criou (ex.: diarista), para lembrar de pagar."
              grupo={config.recorrentes}
              aoMudar={(g) => salvar({ ...config, recorrentes: g })}
            />
          </Cartao>

          <Secao titulo="Metas" />
          <Cartao>
            <BlocoAviso
              titulo="Prazo das metas"
              dica="Para metas com data, avisa quando o prazo se aproxima. Metas já atingidas não avisam."
              grupo={config.metas}
              aoMudar={(g) => salvar({ ...config, metas: g })}
            />
          </Cartao>

          <Secao titulo="Lembretes gerais" />
          <Cartao>
            <Linha>
              <View style={{ flex: 1 }}>
                <ComDica dica="Um lembrete para dar uma olhada em quanto entrou e saiu na semana. O texto não leva valores, porque é escrito na hora de agendar.">
                  <Texto forte tamanho={14}>Resumo da semana</Texto>
                </ComDica>
              </View>
              <Interruptor valor={config.resumo.ativo} aoMudar={(v) => salvar({ ...config, resumo: { ...config.resumo, ativo: v } })} />
            </Linha>
            {config.resumo.ativo ? (
              <View style={{ marginTop: 8 }}>
                <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6, marginBottom: 8 }}>
                  {DIAS_SEMANA.map((d, i) => (
                    <Chip
                      key={d}
                      rotulo={d.slice(0, 3)}
                      ativo={config.resumo.diaSemana === i}
                      onPress={() => salvar({ ...config, resumo: { ...config.resumo, diaSemana: i } })}
                    />
                  ))}
                </View>
                <Linha estilo={{ gap: 8 }}>
                  <Texto tamanho={14}>às</Texto>
                  <TextInput maxFontSizeMultiplier={ESCALA_MAX}
                    value={exibirMascara("hora", horaResumo)}
                    onChangeText={(t) => salvarHoraResumo(aplicarMascara("hora", t))}
                    keyboardType="number-pad"
                    placeholder="19:00"
                    placeholderTextColor={c.textoSec}
                    style={{
                      borderWidth: 1,
                      borderColor: c.borda,
                      borderRadius: 8,
                      paddingHorizontal: 10,
                      paddingVertical: 6,
                      color: c.texto,
                      backgroundColor: c.superficie,
                      minWidth: 70,
                      fontSize: 15,
                    }}
                  />
                </Linha>
              </View>
            ) : null}

            <View style={{ height: 1, backgroundColor: c.borda, marginVertical: 12 }} />
            <Linha>
              <View style={{ flex: 1 }}>
                <ComDica dica="Os avisos são recalculados quando o app abre. Este lembrete aparece se você ficar alguns dias sem abrir; cada vez que abre, ele é empurrado para frente.">
                  <Texto forte tamanho={14}>Lembrar de abrir o app</Texto>
                </ComDica>
              </View>
              <Interruptor
                valor={config.inatividade.ativo}
                aoMudar={(v) => salvar({ ...config, inatividade: { ...config.inatividade, ativo: v } })}
              />
            </Linha>
            {config.inatividade.ativo ? (
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 8 }}>
                {[3, 7, 14, 30].map((d) => (
                  <Chip
                    key={d}
                    rotulo={`${d} dias sem abrir`}
                    ativo={config.inatividade.dias === d}
                    onPress={() => salvar({ ...config, inatividade: { ...config.inatividade, dias: d } })}
                  />
                ))}
              </View>
            ) : null}
          </Cartao>

          <Secao titulo="Próximos avisos" />
          <Cartao>
            {avisos.length ? (
              avisos.slice(0, 10).map((a) => (
                <View key={a.chave} style={{ paddingVertical: 6 }}>
                  <Texto tamanho={14}>{a.titulo}</Texto>
                  <Texto sec tamanho={12}>{quandoCurto(a.quando)}</Texto>
                </View>
              ))
            ) : (
              <Vazio>Nenhum aviso nos próximos dias.</Vazio>
            )}
            {avisos.length > 10 ? <Texto sec tamanho={12}>e mais {avisos.length - 10}</Texto> : null}
          </Cartao>

          <Botao
            titulo={testado ?? "Enviar notificação de teste"}
            tipo="secundario"
            onPress={() => {
              notificacaoDeTeste()
                .then((ok) => setTestado(ok ? "Enviada: chega em 5 segundos" : "Notificações não funcionam aqui (só no APK)"))
                .catch((e) => setTestado(`Não foi possível enviar: ${e instanceof Error ? e.message : String(e)}`));
            }}
          />
        </>
      ) : null}
    </Tela>
  );
}
