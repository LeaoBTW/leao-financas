// Na tela da transação: a anotação (texto livre seu) e as tags.
// Compra parcelada: a anotação fica só na parcela; a tag pergunta "só esta" ou "todas as parcelas".
import { useState } from "react";
import { Alert, Pressable, TextInput, View } from "react-native";
import { router } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { supabase } from "@/lib/supabase";
import { type Transacao, useAtualizarTransacoes, useRecarregar } from "@/dados/consultas";
import { CORES_TAG, criarTag, marcarTag, marcarTagCompra, sugestoesDeTag, type Tag, useTags } from "@/dados/tags";
import { useCores } from "@/tema";
import { Aviso, Botao, Cartao, Chip, Linha, Secao, Texto, ESCALA_MAX } from "./ui";
import { DICA_TAG, SecaoComDica } from "./Dica";

export function ChipTag({ tag, ativo = true, onPress }: { tag: Pick<Tag, "nome" | "cor">; ativo?: boolean; onPress?: () => void }) {
  const c = useCores();
  const cor = tag.cor ?? c.primaria;
  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: 6,
        borderRadius: 999,
        borderWidth: 1,
        borderColor: ativo ? cor : c.borda,
        backgroundColor: ativo ? `${cor}22` : "transparent",
        paddingHorizontal: 10,
        paddingVertical: 5,
      }}
    >
      <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: ativo ? cor : c.trilho }} />
      <Texto tamanho={13} cor={ativo ? c.texto : c.textoSec}>{tag.nome}</Texto>
    </Pressable>
  );
}

export function AnotacaoETags({ tx }: { tx: Transacao }) {
  const c = useCores();
  const tags = useTags();
  const atualizarTransacoes = useAtualizarTransacoes();
  const recarregar = useRecarregar();
  const [editandoNota, setEditandoNota] = useState(false);
  const [nota, setNota] = useState(tx.anotacao ?? "");
  const [editandoTags, setEditandoTags] = useState(false);
  const [novaTag, setNovaTag] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  const minhas = tx.tags ?? [];
  const todas = tags.data ?? [];
  const daTransacao = todas.filter((g) => minhas.includes(g.id));
  const parcelada = !!tx.total_parcelas && tx.total_parcelas > 1 && tx.sentido === "saida";

  async function executar(acao: () => Promise<string[] | void>) {
    if (ocupado) return; // toque duplo
    setErro(null);
    setOcupado(true);
    try {
      const ids = await acao();
      await atualizarTransacoes([...new Set([tx.id, ...(ids ?? [])])]);
      await recarregar("tags");
    } catch (e) {
      setErro(e instanceof Error ? e.message : String(e));
      await recarregar("tags").catch(() => undefined); // ex.: a tag foi criada mas não foi posta
    } finally {
      setOcupado(false);
    }
  }

  function salvarNota() {
    const texto = nota.trim();
    void executar(async () => {
      const { error } = await supabase().from("transactions").update({ anotacao: texto || null }).eq("id", tx.id);
      if (error) throw new Error(error.message);
      setEditandoNota(false);
    });
  }

  function alternarTag(tag: Tag) {
    const marcar = !minhas.includes(tag.id);
    if (!parcelada) return void executar(() => marcarTag(tx.id, tag.id, marcar));
    Alert.alert(`Compra em ${tx.total_parcelas} parcelas`, `${marcar ? "Pôr" : "Tirar"} a tag “${tag.nome}” em:`, [
      { text: "Cancelar", style: "cancel" },
      { text: "Só esta parcela", onPress: () => void executar(() => marcarTag(tx.id, tag.id, marcar)) },
      { text: "Todas as parcelas", onPress: () => void executar(() => marcarTagCompra(tx.id, tag.id, marcar)) },
    ]);
  }

  function criarEUsar(sugerida?: string) {
    const nome = (sugerida ?? novaTag).trim();
    if (!nome || ocupado) return;
    const cor = CORES_TAG[todas.length % CORES_TAG.length];
    const criarE = (porNaCompra: boolean) =>
      void executar(async () => {
        const id = await criarTag(nome, cor);
        if (!sugerida) setNovaTag("");
        if (porNaCompra) return marcarTagCompra(tx.id, id, true);
        await marcarTag(tx.id, id, true);
      });
    if (!parcelada) return criarE(false);
    Alert.alert(`Compra em ${tx.total_parcelas} parcelas`, `Pôr a tag “${nome}” em:`, [
      { text: "Cancelar", style: "cancel" },
      { text: "Só esta parcela", onPress: () => criarE(false) },
      { text: "Todas as parcelas", onPress: () => criarE(true) },
    ]);
  }

  return (
    <>
      <Secao titulo="Anotação" />
      <Cartao>
        {editandoNota ? (
          <>
            <TextInput maxFontSizeMultiplier={ESCALA_MAX}
              value={nota}
              onChangeText={setNota}
              multiline
              maxLength={500}
              autoFocus
              placeholder="Ex.: presente de aniversário da Ana, dividido com o João"
              placeholderTextColor={c.textoSec}
              style={{
                minHeight: 70,
                borderWidth: 1,
                borderColor: c.borda,
                borderRadius: 8,
                padding: 10,
                color: c.texto,
                fontSize: 15,
                textAlignVertical: "top",
                marginBottom: 10,
              }}
            />
            {parcelada ? <Texto sec tamanho={12} estilo={{ marginBottom: 8 }}>Fica só nesta parcela.</Texto> : null}
            <Linha estilo={{ gap: 8 }}>
              <View style={{ flex: 1 }}>
                <Botao titulo="Salvar" onPress={salvarNota} carregando={ocupado} />
              </View>
              <View style={{ flex: 1 }}>
                <Botao
                  titulo="Cancelar"
                  tipo="secundario"
                  onPress={() => {
                    setNota(tx.anotacao ?? "");
                    setEditandoNota(false);
                  }}
                />
              </View>
            </Linha>
          </>
        ) : tx.anotacao ? (
          <Pressable onPress={() => setEditandoNota(true)}>
            <Texto tamanho={14}>{tx.anotacao}</Texto>
            <Texto tamanho={12} cor={c.primaria} estilo={{ marginTop: 6 }}>Editar</Texto>
          </Pressable>
        ) : (
          <Pressable onPress={() => setEditandoNota(true)} hitSlop={8}>
            <Linha estilo={{ gap: 6 }}>
              <Ionicons name="create-outline" size={18} color={c.primaria} />
              <Texto tamanho={14} cor={c.primaria}>Adicionar anotação</Texto>
            </Linha>
          </Pressable>
        )}
      </Cartao>

      <SecaoComDica
        titulo="Tags"
        dica={DICA_TAG}
        acao={
          <Pressable onPress={() => setEditandoTags((v) => !v)} hitSlop={10}>
            <Texto tamanho={13} cor={c.primaria}>{editandoTags ? "Fechar" : daTransacao.length ? "Alterar" : "Adicionar"}</Texto>
          </Pressable>
        }
      />
      <Cartao>
        {editandoTags ? (
          <>
            {todas.length ? (
              <>
                <Texto sec tamanho={12} estilo={{ marginBottom: 8 }}>Toque para pôr ou tirar. Pode escolher várias.</Texto>
                <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, marginBottom: 14 }}>
                  {todas.map((g) => (
                    <ChipTag key={g.id} tag={g} ativo={minhas.includes(g.id)} onPress={ocupado ? undefined : () => alternarTag(g)} />
                  ))}
                </View>
              </>
            ) : null}
            <Linha estilo={{ gap: 8, alignItems: "center" }}>
              <TextInput maxFontSizeMultiplier={ESCALA_MAX}
                value={novaTag}
                onChangeText={setNovaTag}
                maxLength={40}
                placeholder="Nova tag (ex.: Viagem Rio)"
                placeholderTextColor={c.textoSec}
                style={{ flex: 1, borderWidth: 1, borderColor: c.borda, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 8, color: c.texto, fontSize: 15 }}
              />
              <Chip rotulo="Criar e pôr" onPress={() => criarEUsar()} />
            </Linha>
            {sugestoesDeTag(todas).length ? (
              <>
                <Texto sec tamanho={12} estilo={{ marginTop: 12, marginBottom: 8 }}>Sugestões (tocar cria e põe)</Texto>
                <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
                  {sugestoesDeTag(todas).map((s) => (
                    <Chip key={s} rotulo={`+ ${s}`} onPress={() => criarEUsar(s)} />
                  ))}
                </View>
              </>
            ) : null}
            <Pressable onPress={() => router.push("/gerenciar/tags")} hitSlop={8} style={{ marginTop: 10 }}>
              <Texto tamanho={12} cor={c.primaria}>Gerenciar tags (nomes e cores)</Texto>
            </Pressable>
          </>
        ) : daTransacao.length ? (
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
            {daTransacao.map((g) => (
              <ChipTag key={g.id} tag={g} />
            ))}
          </View>
        ) : (
          <Texto sec tamanho={13}>Sem tags. Use para juntar gastos de categorias diferentes (ex.: uma viagem, uma reforma).</Texto>
        )}
        {erro ? <Aviso>{erro}</Aviso> : null}
      </Cartao>
    </>
  );
}
