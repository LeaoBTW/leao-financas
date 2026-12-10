// Ajustes › Tags: criar, renomear, trocar a cor e excluir. Pôr e tirar tags é na tela da transação.
import { useState } from "react";
import { Alert, Pressable, View } from "react-native";
import { router, Stack } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { useRecarregar } from "@/dados/consultas";
import { CORES_TAG, criarTag, editarTag, excluirTag, sugestoesDeTag, type Tag, useTags } from "@/dados/tags";
import { Aviso, Botao, Campo, Cartao, Chip, Linha, Secao, Tela, Texto, Vazio } from "@/componentes/ui";
import { useCores } from "@/tema";

function SeletorCor({ valor, aoEscolher }: { valor: string | null; aoEscolher: (cor: string) => void }) {
  const c = useCores();
  return (
    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10, marginBottom: 12 }}>
      {CORES_TAG.map((cor) => (
        <Pressable
          key={cor}
          onPress={() => aoEscolher(cor)}
          style={{ width: 28, height: 28, borderRadius: 14, backgroundColor: cor, borderWidth: valor === cor ? 3 : 0, borderColor: c.texto }}
        />
      ))}
    </View>
  );
}

function ItemTag({ tag }: { tag: Tag }) {
  const c = useCores();
  const recarregar = useRecarregar();
  const [editando, setEditando] = useState(false);
  const [nome, setNome] = useState(tag.nome);
  const [cor, setCor] = useState<string | null>(tag.cor);
  const [erro, setErro] = useState<string | null>(null);

  async function salvar() {
    setErro(null);
    try {
      await editarTag(tag.id, { nome, cor });
      setEditando(false);
      await recarregar("tags");
    } catch (e) {
      setErro(e instanceof Error ? e.message : String(e));
    }
  }

  function excluir() {
    Alert.alert(`Excluir a tag "${tag.nome}"?`, "Ela sai de todas as transações. As transações continuam no app.", [
      { text: "Cancelar", style: "cancel" },
      {
        text: "Excluir",
        style: "destructive",
        onPress: async () => {
          try {
            await excluirTag(tag.id);
            await recarregar("tags", "transacoes");
          } catch (e) {
            setErro(e instanceof Error ? e.message : String(e));
          }
        },
      },
    ]);
  }

  return (
    <Cartao>
      <Linha>
        <View style={{ width: 14, height: 14, borderRadius: 7, backgroundColor: tag.cor ?? c.primaria }} />
        <Texto forte estilo={{ flex: 1 }} linhas={1}>{tag.nome}</Texto>
        <Pressable onPress={() => setEditando((v) => !v)} hitSlop={10}>
          <Ionicons name="pencil" size={18} color={c.textoSec} />
        </Pressable>
        <Pressable onPress={excluir} hitSlop={10}>
          <Ionicons name="trash-outline" size={18} color={c.erro} />
        </Pressable>
      </Linha>
      {editando ? (
        <View style={{ marginTop: 12 }}>
          <Campo rotulo="Nome" value={nome} onChangeText={setNome} autoCapitalize="sentences" maxLength={40} />
          <SeletorCor valor={cor} aoEscolher={setCor} />
          <Botao titulo="Salvar" onPress={salvar} desativado={!nome.trim()} />
        </View>
      ) : null}
      {erro ? <Aviso>{erro}</Aviso> : null}
    </Cartao>
  );
}

export default function Tags() {
  const tags = useTags();
  const recarregar = useRecarregar();
  const [nome, setNome] = useState("");
  const [cor, setCor] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const lista = tags.data ?? [];

  async function criar(sugerida?: string) {
    setErro(null);
    setOcupado(true);
    try {
      await criarTag(sugerida ?? nome, cor ?? CORES_TAG[lista.length % CORES_TAG.length]);
      if (!sugerida) setNome("");
      setCor(null);
      await recarregar("tags");
    } catch (e) {
      setErro(e instanceof Error ? e.message : String(e));
    } finally {
      setOcupado(false);
    }
  }

  return (
    <Tela bordas={[]}>
      <Stack.Screen options={{ title: "Tags", headerShown: true }} />
      <Texto sec tamanho={13} estilo={{ marginBottom: 12 }}>
        Tag junta gastos de categorias diferentes por um motivo seu (ex.: “Férias na praia” com hotel, comida e
        passeio). Uma transação pode ter várias tags, mas só uma categoria, que é o tipo do gasto. Para pôr ou
        tirar, abra a transação.
      </Texto>
      <Botao titulo="Ver gastos por tag" tipo="secundario" onPress={() => router.push("/tags")} />

      <Secao titulo="Suas tags" />
      {lista.map((g) => (
        <ItemTag key={g.id} tag={g} />
      ))}
      {!lista.length ? (
        <Vazio>{tags.isLoading ? "Carregando…" : tags.isError ? "Não foi possível carregar as tags. Confira a internet." : "Nenhuma tag ainda."}</Vazio>
      ) : null}

      <Cartao>
        <Texto forte estilo={{ marginBottom: 10 }}>Nova tag</Texto>
        <Campo rotulo="Nome" value={nome} onChangeText={setNome} autoCapitalize="sentences" placeholder="Ex.: Viagem Rio" maxLength={40} />
        <SeletorCor valor={cor} aoEscolher={setCor} />
        {erro ? <Aviso>{erro}</Aviso> : null}
        <Botao titulo="Criar tag" onPress={() => void criar()} desativado={!nome.trim()} carregando={ocupado} />
        {sugestoesDeTag(lista).length ? (
          <>
            <Texto sec tamanho={12} estilo={{ marginTop: 12, marginBottom: 8 }}>Sugestões (tocar cria)</Texto>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
              {sugestoesDeTag(lista).map((s) => (
                <Chip key={s} rotulo={`+ ${s}`} onPress={() => !ocupado && void criar(s)} />
              ))}
            </View>
          </>
        ) : null}
      </Cartao>
    </Tela>
  );
}
