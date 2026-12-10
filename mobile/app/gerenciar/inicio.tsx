// Tela inicial: mostrar/esconder cada bloco do Início e mudar a ordem.
// Segurar um bloco (ou tocar em "Mudar ordem") entra no modo de edição: arraste pela alça (≡).
import { useState } from "react";
import { Pressable, Switch, View } from "react-native";
import { Stack } from "expo-router";
import { BLOCOS, type IdBloco, INICIO_PADRAO, useTelaInicial } from "@/contexto/TelaInicial";
import { ListaArrastavel, moverBloco } from "@/componentes/ListaArrastavel";
import { Botao, Linha, Tela, Texto } from "@/componentes/ui";
import { vibrar } from "@/lib/vibrar";
import { useCores } from "@/tema";

export default function TelaInicial() {
  const c = useCores();
  const { config, salvar } = useTelaInicial();
  const [editando, setEditando] = useState(false);
  const info = new Map(BLOCOS.map((b) => [b.id, b]));
  const ocultos = new Set(config.ocultos);
  const itens = config.ordem.filter((id) => info.has(id)).map((id) => ({ chave: id }));

  function alternar(id: IdBloco, mostrar: boolean) {
    salvar({ ...config, ocultos: mostrar ? config.ocultos.filter((x) => x !== id) : [...config.ocultos, id] });
  }

  function entrarNaEdicao() {
    if (editando) return;
    vibrar.toque();
    setEditando(true);
  }

  return (
    <Tela bordas={[]} rolar={false}>
      <Stack.Screen
        options={{
          title: "Tela inicial",
          headerShown: true,
          headerRight: () => (
            <Pressable onPress={() => setEditando((v) => !v)} hitSlop={10}>
              <Texto forte tamanho={15} cor={c.primaria}>
                {editando ? "Concluir" : "Mudar ordem"}
              </Texto>
            </Pressable>
          ),
        }}
      />
      <ListaArrastavel
        conteudoEstilo={{ paddingBottom: 40 }}
        itens={itens}
        editando={editando}
        aoSoltar={(de, n, para) => salvar({ ...config, ordem: moverBloco(itens, de, n, para).map((i) => i.chave as IdBloco) })}
        cabecalho={
          <Texto sec tamanho={13} estilo={{ marginBottom: 12 }}>
            {editando
              ? "Arraste pela alça (≡) para mudar a ordem. Toque em Concluir quando terminar."
              : "Ligue os blocos que quer ver no Início. Para mudar a ordem, segure um bloco (ou toque em Mudar ordem). O topo (atualização dos bancos e o olho de esconder valores) fica sempre."}
          </Texto>
        }
        rodape={<Botao titulo="Restaurar padrão" tipo="secundario" onPress={() => salvar(INICIO_PADRAO)} />}
        renderizar={(item, { alca, arrastando }) => {
          const id = item.chave as IdBloco;
          const b = info.get(id)!;
          const visivel = !ocultos.has(id);
          return (
            <View style={{ paddingBottom: 8 }}>
              <Pressable onLongPress={entrarNaEdicao} delayLongPress={500}>
                <Linha
                  estilo={{
                    paddingVertical: 10,
                    paddingHorizontal: 12,
                    borderRadius: 12,
                    borderWidth: 1,
                    borderColor: arrastando ? c.primaria : c.borda,
                    backgroundColor: c.superficie,
                  }}
                >
                  <View style={{ flex: 1, opacity: visivel ? 1 : 0.5 }}>
                    <Texto tamanho={15}>{b.nome}</Texto>
                    <Texto sec tamanho={12}>{b.descricao}</Texto>
                  </View>
                  {alca ?? (
                    <Switch
                      value={visivel}
                      onValueChange={(v) => alternar(id, v)}
                      trackColor={{ true: c.primaria, false: c.trilho }}
                      thumbColor={c.superficie}
                    />
                  )}
                </Linha>
              </Pressable>
            </View>
          );
        }}
      />
    </Tela>
  );
}
