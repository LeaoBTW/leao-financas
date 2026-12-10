import { useState } from "react";
import { Alert, Pressable, View } from "react-native";
import { router } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { useSessao } from "@/contexto/Sessao";
import { useSincronizacao } from "@/contexto/Sincronizacao";
import { useConexoes } from "@/dados/consultas";
import { tamanhoLegivel, useUsoComprovantes } from "@/dados/comprovantes";
import { haQuantoTempo } from "@/lib/formatar";
import { EscolherPeriodo } from "@/componentes/EscolherPeriodo";
import { Aviso, Botao, Cartao, Linha, Secao, Tela, Texto, Titulo } from "@/componentes/ui";
import { CORES_TEMA, useCores, useTema } from "@/tema";
import { AlvoTour } from "@/contexto/Tour";
import { VersaoApp } from "@/componentes/VersaoApp";
import { StatusAtualizacao } from "@/componentes/StatusAtualizacao";

type NomeIcone = keyof typeof Ionicons.glyphMap;

function ItemMenu({ icone, titulo, detalhe, destino }: { icone: NomeIcone; titulo: string; detalhe?: string; destino: string }) {
  const c = useCores();
  return (
    <Pressable onPress={() => router.push(destino)}>
      <Linha estilo={{ paddingVertical: 12 }}>
        <Ionicons name={icone} size={20} color={c.primaria} />
        <View style={{ flex: 1 }}>
          <Texto>{titulo}</Texto>
          {detalhe ? (
            <Texto sec tamanho={12}>
              {detalhe}
            </Texto>
          ) : null}
        </View>
        <Ionicons name="chevron-forward" size={18} color={c.textoSec} />
      </Linha>
    </Pressable>
  );
}

export default function Ajustes() {
  const c = useCores();
  const { email, sair, trocarProjeto } = useSessao();
  const sync = useSincronizacao();
  const conexoes = useConexoes();
  const uso = useUsoComprovantes();
  const { cor, modo } = useTema();
  const [escolhendoPeriodo, setEscolhendoPeriodo] = useState(false);
  const qtd = conexoes.data?.length ?? 0;
  const nomeCor = CORES_TEMA.find((x) => x.id === cor)?.nome ?? "Padrão";
  const nomeModo = modo === "auto" ? "automático" : modo;

  function confirmar(titulo: string, texto: string, acao: () => Promise<void>) {
    Alert.alert(titulo, texto, [
      { text: "Cancelar", style: "cancel" },
      {
        text: "Confirmar",
        style: "destructive",
        onPress: async () => {
          await acao();
          router.replace("/");
        },
      },
    ]);
  }

  return (
    <Tela>
      <Titulo sub={email ?? undefined}>Ajustes</Titulo>

      <AlvoTour id="ajustes.sync">
      <Cartao>
        <Texto forte>Sincronização</Texto>
        <Texto sec tamanho={13} estilo={{ marginTop: 4 }}>
          Última: {haQuantoTempo(sync.ultimaSync)}. Automática todo dia às 6h e ao abrir o app (se passou de 30 min).
        </Texto>
        {sync.errosUltimaSync.map((e, i) => (
          <View key={i} style={{ marginTop: 8 }}>
            <Aviso>{e}</Aviso>
          </View>
        ))}
        {sync.avisosUltimaSync.map((a, i) => (
          <Texto key={`a${i}`} tamanho={12} cor={c.alerta} estilo={{ marginTop: 6 }}>
            {a}
          </Texto>
        ))}
        <Botao titulo="Sincronizar agora" onPress={() => sync.sincronizar()} carregando={sync.sincronizando} />
        <Botao
          titulo="Buscar o histórico de novo"
          tipo="secundario"
          onPress={() => setEscolhendoPeriodo(true)}
          desativado={sync.sincronizando}
        />
        <EscolherPeriodo
          visivel={escolhendoPeriodo}
          aoFechar={() => setEscolhendoPeriodo(false)}
          aoConfirmar={(p) => {
            setEscolhendoPeriodo(false);
            void sync.sincronizar(p);
          }}
        />
      </Cartao>
      </AlvoTour>

      <StatusAtualizacao />

      <Secao titulo="Organização" />
      <AlvoTour id="ajustes.organizacao">
      <Cartao estilo={{ paddingVertical: 4 }}>
        <ItemMenu icone="pricetags-outline" titulo="Categorias e regras" destino="/gerenciar/categorias" />
        <ItemMenu icone="pricetag-outline" titulo="Tags" detalhe="Criar, renomear, cor e excluir" destino="/gerenciar/tags" />
        <ItemMenu icone="calendar-outline" titulo="Gastos fixos" detalhe="Aluguel, assinaturas, contas do mês" destino="/fixos" />
        <ItemMenu icone="speedometer-outline" titulo="Orçamentos" destino="/gerenciar/orcamentos" />
        <ItemMenu icone="flag-outline" titulo="Metas de economia" destino="/gerenciar/metas" />
        <ItemMenu icone="create-outline" titulo="Novo lançamento manual" destino="/gerenciar/lancamento" />
        <ItemMenu icone="repeat-outline" titulo="Lançamentos recorrentes" destino="/gerenciar/recorrencias" />
        <ItemMenu
          icone="document-attach-outline"
          titulo="Comprovantes"
          detalhe={uso.quantidade ? `${tamanhoLegivel(uso.bytes)} de 1 GB · liberar espaço` : "Espaço usado pelas fotos e PDFs"}
          destino="/gerenciar/comprovantes"
        />
      </Cartao>
      </AlvoTour>

      <Secao titulo="Contas e dados" />
      <AlvoTour id="ajustes.contas">
      <Cartao estilo={{ paddingVertical: 4 }}>
        <ItemMenu icone="wallet-outline" titulo="Contas" detalhe="Apelidos, ocultar, contas manuais" destino="/gerenciar/contas" />
        <ItemMenu
          icone="link-outline"
          titulo="Conexões"
          detalhe={qtd === 1 ? "1 conexão" : `${qtd} conexões`}
          destino="/gerenciar/conexoes"
        />
        <ItemMenu icone="key-outline" titulo="Credenciais da Pluggy" destino="/gerenciar/credenciais" />
      </Cartao>
      </AlvoTour>

      <Secao titulo="App" />
      <AlvoTour id="ajustes.app">
      <Cartao estilo={{ paddingVertical: 4 }}>
        <ItemMenu icone="grid-outline" titulo="Tela inicial" detalhe="Escolher e ordenar os blocos do Início" destino="/gerenciar/inicio" />
        <ItemMenu icone="notifications-outline" titulo="Notificações" detalhe="Vencimento das faturas, gastos fixos" destino="/gerenciar/notificacoes" />
        <ItemMenu icone="color-palette-outline" titulo="Aparência" detalhe={`${nomeCor} · ${nomeModo}`} destino="/gerenciar/aparencia" />
        <ItemMenu icone="map-outline" titulo="Tour pelo aplicativo" detalhe="Conhecer cada parte do app" destino="/gerenciar/tour" />
      </Cartao>
      </AlvoTour>

      <View style={{ height: 8 }} />
      <Botao
        titulo="Sair"
        tipo="secundario"
        onPress={() => confirmar("Sair?", "A sessão e o cache deste aparelho serão apagados.", sair)}
      />
      <Botao
        titulo="Usar outro projeto"
        tipo="perigo"
        onPress={() =>
          confirmar(
            "Trocar de projeto?",
            "Apaga a sessão, o cache e o endereço do projeto deste aparelho. Seus dados continuam no Supabase.",
            trocarProjeto,
          )
        }
      />
      <VersaoApp />
    </Tela>
  );
}
