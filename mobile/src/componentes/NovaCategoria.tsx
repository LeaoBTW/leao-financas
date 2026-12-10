// Formulário "Nova categoria" (nome e cor). Usado em Ajustes › Categorias e na lista de escolher categoria.
// Nome parecido com uma categoria que já existe, sua ou da Pluggy (pedido do dono, 10/10): enquanto digita,
// mostra as parecidas (ex.: "Estacionamento" acha "Estacionamentos", dentro de "Transporte") para usar a
// que já existe. Nome igual não cria; parecido pergunta antes de criar.
import { useMemo, useState } from "react";
import { Alert, Pressable, View } from "react-native";
import { supabase } from "@/lib/supabase";
import { useCategorias, useRecarregar } from "@/dados/consultas";
import { type NoCategoria, useArvoreCategorias } from "@/dados/arvoreCategorias";
import { useCores } from "@/tema";
import { Aviso, Botao, Campo, Texto } from "./ui";

export function SeletorCor({ valor, aoEscolher }: { valor: string | null; aoEscolher: (cor: string) => void }) {
  const c = useCores();
  return (
    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10, marginBottom: 12 }}>
      {c.serie.map((cor) => (
        <Pressable
          key={cor}
          onPress={() => aoEscolher(cor)}
          style={{ width: 28, height: 28, borderRadius: 14, backgroundColor: cor, borderWidth: valor === cor ? 3 : 0, borderColor: c.texto }}
        />
      ))}
    </View>
  );
}

const comparavel = (t: string) =>
  t
    .trim()
    .replace(/\s+/g, " ")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "");

interface Parecida {
  no: NoCategoria;
  /** Nome da categoria principal onde ela está (subcategoria). */
  dentro: string | null;
  igual: boolean;
}

/** Categorias com nome igual ou que contém (ou está contido em) o que foi digitado, a partir de 4 letras. */
function parecidas(arvore: NoCategoria[], digitado: string): Parecida[] {
  const d = comparavel(digitado);
  if (d.length < 4) return [];
  const lista: Parecida[] = [];
  const olhar = (no: NoCategoria, dentro: string | null) => {
    const n = comparavel(no.nome);
    if (n === d || n.includes(d) || (n.length >= 4 && d.includes(n))) lista.push({ no, dentro, igual: n === d });
  };
  for (const n of arvore) {
    olhar(n, null);
    for (const f of n.filhos) olhar(f, n.nome);
  }
  return lista.sort((a, b) => Number(b.igual) - Number(a.igual) || a.no.nome.length - b.no.nome.length).slice(0, 4);
}

const ondeEsta = (p: Parecida) => [p.no.sua ? "Sua" : "Pluggy", p.dentro ? `dentro de “${p.dentro}”` : null].filter(Boolean).join(" · ");

/**
 * "aoCriar" recebe a categoria nova (ex.: para já usar no gasto). "aoUsarExistente": tocar numa parecida
 * usa ela no lugar de criar (sem ele, a lista só avisa que ela já existe).
 */
export function NovaCategoria({
  aoCriar,
  aoUsarExistente,
  titulo = "Nova categoria",
}: {
  aoCriar?: (cat: { id: string; nome: string }) => void;
  aoUsarExistente?: (cat: { categoria: string | null; pluggy: string | null; nome: string }) => void;
  titulo?: string;
}) {
  const c = useCores();
  const categorias = useCategorias();
  const { arvore } = useArvoreCategorias();
  const recarregar = useRecarregar();
  const [nome, setNome] = useState("");
  const [cor, setCor] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  const achadas = useMemo(() => parecidas(arvore, nome), [arvore, nome]);

  function usar(p: Parecida) {
    if (!aoUsarExistente) return;
    setNome("");
    aoUsarExistente({ categoria: p.no.categoriaId, pluggy: p.no.categoriaId ? null : p.no.pluggyId, nome: p.no.nome });
  }

  async function gravar(limpo: string) {
    setOcupado(true);
    const { data, error } = await supabase()
      .from("categories")
      .insert({ nome: limpo, cor: cor ?? c.serie[(categorias.data?.length ?? 0) % c.serie.length] })
      .select("id")
      .single();
    setOcupado(false);
    if (error) return setErro(error.message.includes("duplicate") ? "Já existe uma categoria com esse nome." : error.message);
    setNome("");
    setCor(null);
    await recarregar("categorias");
    aoCriar?.({ id: (data as { id: string }).id, nome: limpo });
  }

  function criar() {
    setErro(null);
    const limpo = nome.trim();
    const primeira = achadas[0];
    if (!primeira) return void gravar(limpo);
    const usarBotao = aoUsarExistente ? [{ text: `Usar “${primeira.no.nome}”`, onPress: () => usar(primeira) }] : [];
    if (primeira.igual) {
      Alert.alert(
        "Essa categoria já existe",
        `“${primeira.no.nome}” já existe (${ondeEsta(primeira)}). Use a que já existe em vez de criar outra igual: assim os gastos ficam todos juntos.`,
        aoUsarExistente ? [{ text: "Voltar", style: "cancel" }, ...usarBotao] : [{ text: "Entendi" }],
      );
      return;
    }
    Alert.alert(
      "Já existe uma parecida",
      `“${primeira.no.nome}” (${ondeEsta(primeira)}) parece ser a mesma coisa. Usar a que já existe deixa os gastos todos juntos.`,
      [{ text: "Voltar", style: "cancel" }, ...usarBotao, { text: "Criar mesmo assim", onPress: () => void gravar(limpo) }],
    );
  }

  return (
    <View>
      <Texto forte estilo={{ marginBottom: 10 }}>{titulo}</Texto>
      <Campo rotulo="Nome" value={nome} onChangeText={setNome} autoCapitalize="sentences" placeholder="Ex.: Mercado" />
      {achadas.length ? (
        <View style={{ marginTop: -4, marginBottom: 12 }}>
          <Texto tamanho={13} cor={c.alerta} estilo={{ marginBottom: 6 }}>
            {aoUsarExistente ? "Já existe parecida. Toque para usar ela:" : "Já existe parecida (ela já está na lista):"}
          </Texto>
          {achadas.map((p) => (
            <Pressable
              key={p.no.chave}
              onPress={aoUsarExistente ? () => usar(p) : undefined}
              disabled={!aoUsarExistente}
              style={{ borderWidth: 1, borderColor: aoUsarExistente ? c.primaria : c.borda, borderRadius: 10, paddingVertical: 8, paddingHorizontal: 12, marginBottom: 6 }}
            >
              <Texto forte tamanho={14} cor={aoUsarExistente ? c.primaria : undefined}>
                {p.no.nome}
              </Texto>
              <Texto sec tamanho={12}>{ondeEsta(p)}</Texto>
            </Pressable>
          ))}
        </View>
      ) : null}
      <SeletorCor valor={cor} aoEscolher={setCor} />
      <Botao titulo="Criar categoria" onPress={criar} desativado={!nome.trim()} carregando={ocupado} />
      {erro ? <Aviso>{erro}</Aviso> : null}
    </View>
  );
}
