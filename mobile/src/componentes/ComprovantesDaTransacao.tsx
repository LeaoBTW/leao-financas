// Comprovantes de uma transação: um link discreto "Anexar comprovante" e miniaturas.
// Tocar numa miniatura abre a imagem (ou o PDF) com as opções de compartilhar e apagar.
import { useState } from "react";
import { ActivityIndicator, Alert, Image, Linking, Modal, Pressable, ScrollView, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { File, Paths } from "expo-file-system";
import * as Sharing from "expo-sharing";
import { useQueryClient } from "@tanstack/react-query";
import { anexar, apagarComprovantes, type Comprovante, escolherArquivo, type Origem } from "@/lib/comprovantes";
import { tamanhoLegivel, useComprovantesDaTransacao, useUrlComprovante } from "@/dados/comprovantes";
import { useCores } from "@/tema";
import { Aviso, Chip, Linha, Texto } from "./ui";

function Miniatura({ c, aoAbrir }: { c: Comprovante; aoAbrir: () => void }) {
  const cores = useCores();
  const url = useUrlComprovante(c.caminho);
  return (
    <Pressable onPress={aoAbrir} style={{ width: 56, height: 56, borderRadius: 8, overflow: "hidden", backgroundColor: cores.trilho, alignItems: "center", justifyContent: "center" }}>
      {c.tipo === "pdf" ? (
        <Ionicons name="document-text-outline" size={26} color={cores.textoSec} />
      ) : url.data ? (
        <Image source={{ uri: url.data }} style={{ width: 56, height: 56 }} />
      ) : url.isError ? (
        <Ionicons name="cloud-offline-outline" size={22} color={cores.textoSec} />
      ) : (
        <ActivityIndicator color={cores.textoSec} />
      )}
    </Pressable>
  );
}

function Visualizador({ c, aoFechar, aoApagar }: { c: Comprovante; aoFechar: () => void; aoApagar: () => void }) {
  const cores = useCores();
  const url = useUrlComprovante(c.caminho);
  const [ocupado, setOcupado] = useState(false);

  async function compartilhar() {
    if (!url.data) return;
    setOcupado(true);
    try {
      // Baixa direto para o disco (sem passar o arquivo pela memória do app).
      const arquivo = new File(Paths.cache, `comprovante.${c.tipo === "pdf" ? "pdf" : "webp"}`);
      await File.downloadFileAsync(url.data, arquivo, { idempotent: true });
      await Sharing.shareAsync(arquivo.uri);
    } catch (e) {
      // Alert aparece por cima do visualizador (um aviso na tela de trás ficaria escondido).
      Alert.alert("Não foi possível compartilhar", e instanceof Error ? e.message : String(e));
    } finally {
      setOcupado(false);
    }
  }

  return (
    <Modal visible animationType="fade" onRequestClose={aoFechar}>
      <SafeAreaView style={{ flex: 1, backgroundColor: "#000" }}>
        <Linha estilo={{ justifyContent: "space-between", padding: 16 }}>
          <Pressable onPress={aoFechar} hitSlop={10}>
            <Ionicons name="close" size={26} color="#fff" />
          </Pressable>
          <Linha estilo={{ gap: 22 }}>
            <Pressable onPress={() => void compartilhar()} hitSlop={10} disabled={ocupado}>
              <Ionicons name="share-outline" size={24} color="#fff" />
            </Pressable>
            <Pressable onPress={aoApagar} hitSlop={10}>
              <Ionicons name="trash-outline" size={24} color={cores.erro} />
            </Pressable>
          </Linha>
        </Linha>
        <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
          {c.tipo === "pdf" ? (
            <Pressable onPress={() => url.data && void Linking.openURL(url.data)} style={{ alignItems: "center", gap: 10 }}>
              <Ionicons name="document-text-outline" size={64} color="#fff" />
              <Texto cor="#fff">{c.nome ?? "Comprovante em PDF"}</Texto>
              <Texto cor="#bbb" tamanho={13}>Toque para abrir · {tamanhoLegivel(c.tamanho)}</Texto>
            </Pressable>
          ) : url.data ? (
            <Image source={{ uri: url.data }} style={{ width: "100%", height: "100%" }} resizeMode="contain" />
          ) : url.isError ? (
            <Pressable onPress={() => void url.refetch()} style={{ alignItems: "center", gap: 8 }}>
              <Ionicons name="cloud-offline-outline" size={48} color="#fff" />
              <Texto cor="#fff">Não foi possível carregar.</Texto>
              <Texto cor="#bbb" tamanho={13}>Confira a internet e toque para tentar de novo.</Texto>
            </Pressable>
          ) : (
            <ActivityIndicator color="#fff" />
          )}
        </View>
      </SafeAreaView>
    </Modal>
  );
}

export function ComprovantesDaTransacao({ transacao }: { transacao: { id: string; data: string } }) {
  const c = useCores();
  const qc = useQueryClient();
  const lista = useComprovantesDaTransacao(transacao.id);
  const [escolhendo, setEscolhendo] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [aberto, setAberto] = useState<Comprovante | null>(null);

  async function enviar(origem: Origem) {
    setEscolhendo(false);
    setErro(null);
    try {
      const arquivo = await escolherArquivo(origem);
      if (!arquivo) return;
      setEnviando(true);
      await anexar(arquivo, transacao);
      await qc.invalidateQueries({ queryKey: ["comprovantes"] });
    } catch (e) {
      setErro(e instanceof Error ? e.message : String(e));
    } finally {
      setEnviando(false);
    }
  }

  function apagar(item: Comprovante) {
    Alert.alert("Apagar este comprovante?", "Ele sai do app e do armazenamento. Não dá para desfazer.", [
      { text: "Cancelar", style: "cancel" },
      {
        text: "Apagar",
        style: "destructive",
        onPress: async () => {
          try {
            await apagarComprovantes([item]);
            setAberto(null);
            await qc.invalidateQueries({ queryKey: ["comprovantes"] });
          } catch (e) {
            // O visualizador está aberto por cima: o erro vai num Alert, que aparece na frente.
            Alert.alert("Não foi possível apagar", e instanceof Error ? e.message : String(e));
          }
        },
      },
    ]);
  }

  const itens = lista.data ?? [];
  return (
    <View style={{ marginBottom: 12 }}>
      {itens.length ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, marginBottom: 6 }}>
          {itens.map((x) => (
            <Miniatura key={x.id} c={x} aoAbrir={() => setAberto(x)} />
          ))}
        </ScrollView>
      ) : null}

      {enviando ? (
        <Linha estilo={{ gap: 8, paddingVertical: 4 }}>
          <ActivityIndicator color={c.primaria} />
          <Texto sec tamanho={13}>Comprimindo e enviando…</Texto>
        </Linha>
      ) : escolhendo ? (
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
          <Chip rotulo="Tirar foto" onPress={() => void enviar("camera")} />
          <Chip rotulo="Da galeria" onPress={() => void enviar("galeria")} />
          <Chip rotulo="Arquivo PDF" onPress={() => void enviar("pdf")} />
          <Chip rotulo="Cancelar" onPress={() => setEscolhendo(false)} />
        </View>
      ) : (
        <Pressable onPress={() => setEscolhendo(true)} hitSlop={8} style={{ alignSelf: "flex-start", paddingVertical: 4 }}>
          <Linha estilo={{ gap: 6 }}>
            <Ionicons name="camera-outline" size={18} color={c.primaria} />
            <Texto tamanho={14} cor={c.primaria}>{itens.length ? "Anexar outro comprovante" : "Anexar comprovante"}</Texto>
          </Linha>
        </Pressable>
      )}
      {erro ? <Aviso>{erro}</Aviso> : null}
      {aberto ? <Visualizador c={aberto} aoFechar={() => setAberto(null)} aoApagar={() => apagar(aberto)} /> : null}
    </View>
  );
}
