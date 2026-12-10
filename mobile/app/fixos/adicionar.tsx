// Adicionar gasto fixo escolhendo um pagamento dos últimos meses.
import { useMemo, useState } from "react";
import { Pressable, TextInput, View } from "react-native";
import { router, Stack } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { usePrivacidade } from "@/contexto/Privacidade";
import { type Transacao, useRecarregar, useTransacoesRecentes } from "@/dados/consultas";
import { chaveFixo, decidirFixo, elegivelFixo, fixoDe, indiceFixos, nomeBonito, useGastosFixos } from "@/dados/fixos";
import { normalizarDescricao } from "@/dados/analises";
import { diaMes } from "@/lib/formatar";
import { Aviso, Botao, Cartao, Linha, Tela, Texto, Vazio, ESCALA_MAX } from "@/componentes/ui";
import { useCores } from "@/tema";

interface Opcao {
  chave: string;
  nome: string;
  ultima: Transacao;
  meses: number;
  vezes: number;
}

export default function AdicionarFixo() {
  const c = useCores();
  const { dinheiro } = usePrivacidade();
  const recarregar = useRecarregar();
  const transacoes = useTransacoesRecentes();
  const fixos = useGastosFixos();
  const [busca, setBusca] = useState("");
  const [ocupado, setOcupado] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);

  const opcoes = useMemo(() => {
    const jaFixas = indiceFixos(fixos.data);
    const grupos = new Map<string, { ultima: Transacao; meses: Set<string>; vezes: number }>();
    for (const t of transacoes.data ?? []) {
      if (!elegivelFixo(t)) continue;
      const chave = chaveFixo(t);
      // Fora também as que já entram num fixo pelo CPF/CNPJ de quem recebe.
      if (chave.length < 3 || jaFixas.has(chave) || fixoDe(jaFixas, t)) continue;
      const g = grupos.get(chave) ?? { ultima: t, meses: new Set<string>(), vezes: 0 };
      const d = new Date(t.data); // mês no fuso do aparelho (22h do dia 31 ainda é o mês 31)
      g.meses.add(`${d.getFullYear()}-${d.getMonth()}`);
      g.vezes += 1;
      if (t.data > g.ultima.data) g.ultima = t;
      grupos.set(chave, g);
    }
    return [...grupos.entries()]
      .map(([chave, g]): Opcao => ({ chave, nome: nomeBonito(g.ultima), ultima: g.ultima, meses: g.meses.size, vezes: g.vezes }))
      .sort((a, b) => (a.ultima.data < b.ultima.data ? 1 : -1));
  }, [transacoes.data, fixos.data]);

  const termo = normalizarDescricao(busca);
  const filtradas = (termo
    ? opcoes.filter((o) => o.chave.includes(termo) || normalizarDescricao(o.ultima.descricao).includes(termo))
    : opcoes
  ).slice(0, 80);

  async function escolher(o: Opcao) {
    setErro(null);
    setOcupado(o.chave);
    try {
      const id = await decidirFixo(o.chave, o.nome, "fixo");
      await recarregar("fixos");
      router.replace(`/fixos/${id}`);
    } catch (e) {
      setErro(e instanceof Error ? e.message : String(e));
      setOcupado(null);
    }
  }

  return (
    <Tela bordas={[]}>
      <Stack.Screen options={{ title: "Adicionar gasto fixo", headerShown: true }} />
      <Texto sec tamanho={13} estilo={{ marginBottom: 12 }}>
        Escolha um pagamento. Ele e todos os outros com a mesma descrição (inclusive os próximos) passam a contar como gasto fixo.
      </Texto>

      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          gap: 8,
          borderWidth: 1,
          borderColor: c.borda,
          backgroundColor: c.superficie,
          borderRadius: 10,
          paddingHorizontal: 12,
          marginBottom: 12,
        }}
      >
        <Ionicons name="search" size={18} color={c.textoSec} />
        <TextInput maxFontSizeMultiplier={ESCALA_MAX}
          value={busca}
          onChangeText={setBusca}
          placeholder="Buscar pagamento"
          placeholderTextColor={c.textoSec}
          style={{ flex: 1, paddingVertical: 10, color: c.texto, fontSize: 15 }}
          autoCorrect={false}
        />
      </View>

      {erro ? <Aviso>{erro}</Aviso> : null}

      <Cartao estilo={{ paddingVertical: 4 }}>
        {filtradas.map((o) => (
          <Pressable key={o.chave} onPress={() => void escolher(o)} disabled={!!ocupado}>
            <Linha estilo={{ paddingVertical: 10, opacity: ocupado && ocupado !== o.chave ? 0.5 : 1 }}>
              <View style={{ flex: 1 }}>
                <Texto tamanho={15} linhas={1}>{o.nome}</Texto>
                <Texto sec tamanho={12} linhas={1}>
                  {o.ultima.descricao} · {diaMes(o.ultima.data)}
                  {o.meses > 1 ? ` · em ${o.meses} meses` : ""}
                </Texto>
              </View>
              <Texto forte tamanho={14}>{dinheiro(o.ultima.valor)}</Texto>
              <Ionicons name={ocupado === o.chave ? "hourglass-outline" : "add-circle-outline"} size={20} color={c.primaria} />
            </Linha>
          </Pressable>
        ))}
        {!filtradas.length ? <Vazio>{transacoes.isLoading ? "Carregando…" : "Nenhum pagamento encontrado."}</Vazio> : null}
      </Cartao>

      <Texto sec tamanho={13} estilo={{ marginTop: 8 }}>
        Paga algo fixo em dinheiro (diarista, mesada)? Crie um lançamento recorrente: ele entra nos gastos fixos sozinho.
      </Texto>
      <Botao titulo="Novo lançamento recorrente" tipo="secundario" onPress={() => router.push("/gerenciar/lancamento")} />
    </Tela>
  );
}
