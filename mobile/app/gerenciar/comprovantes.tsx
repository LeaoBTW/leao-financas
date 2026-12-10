// Comprovantes: espaço usado no armazenamento grátis (1 GB) e "Liberar espaço":
// escolher um período, baixar esses comprovantes num ZIP e depois apagar.
import { useEffect, useMemo, useRef, useState } from "react";
import { Alert, View } from "react-native";
import { Stack } from "expo-router";
import { useQueryClient } from "@tanstack/react-query";
import { apagarComprovantes, baixarZipEmPartes, comRotulos, LIMITE_GRATIS, limparZipsAntigos } from "@/lib/comprovantes";
import {
  dataDoComprovante,
  dividirEmPartes,
  type FiltroPeriodo,
  filtrarPorPeriodo,
  somaBytes,
} from "@/lib/periodoComprovantes";
import { lerDataHora, paraCampoData } from "@/lib/formatar";
import { tamanhoLegivel, useTodosComprovantes } from "@/dados/comprovantes";
import { ComDica, ItensDica } from "@/componentes/Dica";
import { Aviso, Barra, Botao, Campo, Cartao, Chip, Linha, Secao, Tela, Texto, Vazio } from "@/componentes/ui";
import { useCores } from "@/tema";

type Opcao = "1" | "2" | "3" | "periodo" | "todos";

const OPCOES: { id: Opcao; rotulo: string }[] = [
  { id: "1", rotulo: "Mais de 1 ano" },
  { id: "2", rotulo: "Mais de 2 anos" },
  { id: "3", rotulo: "Mais de 3 anos" },
  { id: "periodo", rotulo: "Período…" },
  { id: "todos", rotulo: "Todos" },
];

export default function Comprovantes() {
  const c = useCores();
  const qc = useQueryClient();
  const todos = useTodosComprovantes();
  const lista = todos.data ?? [];
  const bytes = somaBytes(lista);
  const proporcao = bytes / LIMITE_GRATIS;

  const [opcao, setOpcao] = useState<Opcao>("1");
  const [de, setDe] = useState("");
  const [ate, setAte] = useState(paraCampoData(new Date()));
  const [baixado, setBaixado] = useState<string | null>(null); // ids da seleção já baixada por inteiro
  const [baixando, setBaixando] = useState(false);
  const [progresso, setProgresso] = useState("");
  const parar = useRef(false);

  // Sobras de ZIPs gerados antes (a última parte fica no cache até aqui).
  useEffect(() => limparZipsAntigos(), []);
  const [apagando, setApagando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);

  const filtro: FiltroPeriodo | null = useMemo(() => {
    if (opcao === "todos") return { tipo: "todos" };
    if (opcao !== "periodo") return { tipo: "anos", anos: Number(opcao) };
    const d1 = lerDataHora(de, "00:00");
    const d2 = lerDataHora(ate, "00:00");
    return d1 && d2 && d1 <= d2 ? { tipo: "intervalo", de: d1, ate: d2 } : null;
  }, [opcao, de, ate]);

  const escolhidos = useMemo(() => (filtro ? filtrarPorPeriodo(lista, filtro) : []), [lista, filtro]);
  const partes = useMemo(() => dividirEmPartes(escolhidos), [escolhidos]);
  const chaveSelecao = escolhidos.map((x) => x.id).join(",");
  const tudoBaixado = !!escolhidos.length && baixado === chaveSelecao;

  function trocar(o: Opcao) {
    setOpcao(o);
    setErro(null);
    setOk(null);
  }

  /** Pergunta entre uma parte e outra: dá tempo de o Drive terminar de copiar a anterior. */
  function perguntarProxima(proxima: number, total: number): Promise<boolean> {
    return new Promise((responder) =>
      Alert.alert(
        `Parte ${proxima - 1} de ${total} pronta`,
        `Quando terminar de salvar, toque em Continuar para gerar a parte ${proxima}. A parte anterior é apagada do celular para liberar espaço.`,
        [
          { text: "Parar", style: "cancel", onPress: () => responder(false) },
          { text: "Continuar", onPress: () => responder(true) },
        ],
        { cancelable: false },
      ),
    );
  }

  async function baixar() {
    setErro(null);
    setOk(null);
    setBaixando(true);
    parar.current = false;
    setProgresso("Preparando…");
    const selecao = chaveSelecao;
    try {
      const comNomes = await Promise.all(partes.map((p) => comRotulos(p)));
      const nome = (i: number) => {
        const datas = partes[i].map(dataDoComprovante);
        const dia = (d: Date) => paraCampoData(d).split("/").reverse().join("-");
        const sufixo = partes.length > 1 ? ` parte ${i + 1} de ${partes.length}` : "";
        return `Comprovantes ${dia(datas[0])} a ${dia(datas[datas.length - 1])}${sufixo}.zip`;
      };
      const r = await baixarZipEmPartes(comNomes, nome, {
        parar: () => parar.current,
        continuar: perguntarProxima,
        progresso: (p) =>
          setProgresso(
            `${p.partes > 1 ? `Parte ${p.parte} de ${p.partes} · ` : ""}${p.etapa === "salvando" ? "escolha onde salvar…" : `${p.feitos} de ${p.total}`}`,
          ),
      });
      if (r.interrompido) {
        setOk(r.partesSalvas ? `Parou depois de ${r.partesSalvas} de ${partes.length} partes.` : "Download interrompido.");
      } else if (r.falhas) {
        setErro(`${r.falhas} ${r.falhas === 1 ? "comprovante não pôde" : "comprovantes não puderam"} ser baixados. Tente de novo antes de apagar.`);
      } else {
        setBaixado(selecao);
        setOk(partes.length > 1 ? `As ${partes.length} partes foram geradas.` : "ZIP gerado.");
      }
    } catch (e) {
      setErro(e instanceof Error ? e.message : String(e));
    } finally {
      setBaixando(false);
      setProgresso("");
    }
  }

  function apagar() {
    const n = escolhidos.length;
    const texto = `${n} ${n === 1 ? "comprovante" : "comprovantes"} (${tamanhoLegivel(somaBytes(escolhidos))}) somem do app e do armazenamento. As transações continuam.`;
    Alert.alert(
      tudoBaixado ? "Apagar estes comprovantes?" : "Apagar sem baixar antes?",
      tudoBaixado ? texto : `Você ainda não baixou o ZIP deste período. ${texto} Não dá para desfazer.`,
      [
        { text: "Cancelar", style: "cancel" },
        {
          text: "Apagar",
          style: "destructive",
          onPress: async () => {
            setApagando(true);
            setErro(null);
            try {
              await apagarComprovantes(escolhidos);
              setOk(`${n} ${n === 1 ? "comprovante apagado" : "comprovantes apagados"}. Espaço liberado.`);
              setBaixado(null);
            } catch (e) {
              setErro(e instanceof Error ? e.message : String(e));
            } finally {
              setApagando(false);
              // Também depois de uma falha no meio: parte pode já ter sido apagada.
              await qc.invalidateQueries({ queryKey: ["comprovantes"] });
            }
          },
        },
      ],
    );
  }

  const corBarra = proporcao >= 0.9 ? c.erro : proporcao >= 0.7 ? c.alerta : c.primaria;

  return (
    <Tela bordas={[]}>
      <Stack.Screen options={{ title: "Comprovantes", headerShown: true }} />

      <Cartao>
        <ComDica
          dica={
            <ItensDica
              itens={[
                "Os comprovantes ficam no armazenamento de arquivos do Supabase: 1 GB grátis, separado do banco de dados.",
                "Fotos são comprimidas antes de enviar (cerca de 200 KB; cupons compridos até 400 KB). Dá uns 4 a 5 mil comprovantes em 1 GB.",
                "PDFs vão como estão (até 2 MB cada).",
                "Ao chegar em 90%, o Início avisa para baixar e apagar os mais antigos.",
              ]}
            />
          }
        >
          <Texto sec tamanho={13}>Espaço usado</Texto>
        </ComDica>
        <Texto forte tamanho={22} estilo={{ marginTop: 4, marginBottom: 8 }}>
          {tamanhoLegivel(bytes)} <Texto sec tamanho={15}>de 1 GB</Texto>
        </Texto>
        <Barra proporcao={proporcao} cor={corBarra} altura={8} />
        <Texto sec tamanho={13} estilo={{ marginTop: 8 }}>
          {lista.length} {lista.length === 1 ? "comprovante" : "comprovantes"} · {Math.round(proporcao * 1000) / 10}% usado
        </Texto>
      </Cartao>

      {proporcao >= 0.9 ? (
        <Aviso tipo={proporcao >= 1 ? "erro" : "info"}>
          {proporcao >= 1
            ? "O espaço grátis acabou: novos comprovantes não vão subir. Baixe e apague os mais antigos abaixo."
            : "Quase cheio. Baixe os comprovantes mais antigos e apague para liberar espaço."}
        </Aviso>
      ) : null}

      <Secao titulo="Liberar espaço" />
      <Texto sec tamanho={13} estilo={{ marginBottom: 10 }}>
        Escolha quais apagar pela data da transação. Antes, baixe um ZIP para guardar no Drive ou no computador.
      </Texto>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, marginBottom: 12 }}>
        {OPCOES.map((o) => (
          <Chip key={o.id} rotulo={o.rotulo} ativo={opcao === o.id} onPress={() => trocar(o.id)} />
        ))}
      </View>

      {opcao === "periodo" ? (
        <Linha estilo={{ alignItems: "flex-start" }}>
          <View style={{ flex: 1 }}>
            <Campo rotulo="De" placeholder="dd/mm/aaaa" value={de} onChangeText={setDe} mascara="data" />
          </View>
          <View style={{ flex: 1 }}>
            <Campo rotulo="Até" placeholder="dd/mm/aaaa" value={ate} onChangeText={setAte} mascara="data" />
          </View>
        </Linha>
      ) : null}

      {erro ? <Aviso>{erro}</Aviso> : null}
      {ok ? <Aviso tipo="ok">{ok}</Aviso> : null}

      {todos.isError ? (
        <Cartao>
          <Texto sec tamanho={13} estilo={{ marginBottom: 10 }}>
            Não consegui carregar a lista de comprovantes. Confira a internet e tente de novo.
          </Texto>
          <Botao titulo="Tentar de novo" tipo="secundario" onPress={() => void todos.refetch()} />
        </Cartao>
      ) : !filtro ? (
        <Texto sec tamanho={13}>Preencha as duas datas (dd/mm/aaaa), com a primeira antes da segunda.</Texto>
      ) : todos.isLoading ? (
        <Texto sec tamanho={13}>Carregando…</Texto>
      ) : !escolhidos.length ? (
        <Vazio>Nenhum comprovante nesse período.</Vazio>
      ) : (
        <Cartao>
          <Texto forte>
            {escolhidos.length} {escolhidos.length === 1 ? "comprovante" : "comprovantes"} · {tamanhoLegivel(somaBytes(escolhidos))}
          </Texto>
          <Texto sec tamanho={13} estilo={{ marginTop: 2 }}>
            De {paraCampoData(dataDoComprovante(partes[0][0]))} a{" "}
            {paraCampoData(dataDoComprovante(partes[partes.length - 1][partes[partes.length - 1].length - 1]))}
          </Texto>
          {partes.length > 1 ? (
            <Texto sec tamanho={13} estilo={{ marginTop: 6 }}>
              Passa de 200 MB, então vão ser {partes.length} arquivos ZIP, gerados um de cada vez: salva um, o app apaga a cópia dele do celular e gera o próximo.
            </Texto>
          ) : null}

          <Botao
            titulo={
              baixando
                ? progresso || "Baixando…"
                : tudoBaixado
                  ? "Baixado ✓ (baixar de novo)"
                  : partes.length > 1
                    ? `Baixar em ${partes.length} ZIPs`
                    : "Baixar em ZIP"
            }
            tipo="secundario"
            desativado={baixando || apagando}
            onPress={() => void baixar()}
          />
          {baixando ? (
            <>
              <Texto sec tamanho={12} estilo={{ marginTop: 6 }}>
                Ao terminar cada ZIP, escolha onde salvar (Drive, Arquivos…). Arquivos grandes não vão pelo WhatsApp.
              </Texto>
              <Botao titulo="Parar" tipo="secundario" onPress={() => (parar.current = true)} />
            </>
          ) : null}

          <Botao
            titulo={`Apagar ${escolhidos.length} ${escolhidos.length === 1 ? "comprovante" : "comprovantes"}`}
            tipo="perigo"
            carregando={apagando}
            desativado={baixando}
            onPress={apagar}
          />
        </Cartao>
      )}
    </Tela>
  );
}
