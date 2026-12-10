// Lista com "modo de edição": segura a alça (≡) e arrasta para mudar a ordem (pedido do dono, 09/10).
// Usada em Ajustes › Categorias (categoria › subcategorias) e em Personalizar Início.
// - A lista tem a própria rolagem (com cabeçalho e rodapé): perto da borda, ela rola sozinha.
// - "bloco": quantas linhas andam juntas a partir de uma (categoria com as subcategorias abertas).
// - "alvoValido": onde o bloco pode cair (ex.: subcategoria não pode ficar antes da 1ª categoria).
// Só usa o que já vem no app (PanResponder e Animated): não precisa de APK novo.
import { type ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { Animated, PanResponder, ScrollView, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { vibrar } from "@/lib/vibrar";
import { useCores } from "@/tema";

export interface ItemArrastavel {
  chave: string;
}

interface Arrasto {
  de: number;
  n: number;
  altura: number;
  topo: number; // y do bloco quando começou
  rolagemInicial: number;
}

const BORDA = 70; // perto disto da borda, a lista rola sozinha
const PASSO = 9;

export function ListaArrastavel<T extends ItemArrastavel>({
  itens,
  renderizar,
  editando,
  aoSoltar,
  bloco = () => 1,
  alvoValido = () => true,
  cabecalho,
  rodape,
  conteudoEstilo,
}: {
  itens: T[];
  /** alca: a alça (≡) para pôr na linha; só vem no modo de edição. */
  renderizar: (item: T, info: { indice: number; alca: ReactNode | null; arrastando: boolean }) => ReactNode;
  editando: boolean;
  /** de, quantas linhas, e a posição na lista sem o bloco. */
  aoSoltar: (de: number, n: number, para: number) => void;
  bloco?: (indice: number) => number;
  alvoValido?: (de: number, n: number, para: number) => boolean;
  cabecalho?: ReactNode;
  rodape?: ReactNode;
  conteudoEstilo?: object;
}) {
  const c = useCores();
  const rolagem = useRef<ScrollView>(null);
  const deslocamento = useRef(0);
  const janela = useRef({ y: 0, altura: 0 });
  const caixa = useRef<View>(null);
  const alturas = useRef(new Map<string, number>());
  const inicioLista = useRef(0); // y da lista dentro da rolagem (depois do cabeçalho)
  const dy = useRef(new Animated.Value(0)).current;
  const [arrasto, setArrasto] = useState<Arrasto | null>(null);
  const [alvo, setAlvo] = useState(0);
  const estado = useRef({ arrasto: null as Arrasto | null, alvo: 0, ultimoDy: 0, ultimoY: 0 });
  const quadro = useRef<number | null>(null);

  const altura = (i: number) => alturas.current.get(itens[i]?.chave) ?? 52;
  const topoDe = (i: number) => {
    let y = 0;
    for (let k = 0; k < i; k++) y += altura(k);
    return y;
  };

  /** Posição no resto da lista (sem o bloco) para o centro do bloco em y. */
  function calcularAlvo(a: Arrasto, centro: number): number {
    const resto: number[] = [];
    itens.forEach((_, i) => {
      if (i < a.de || i >= a.de + a.n) resto.push(i);
    });
    let y = 0;
    let k = 0;
    for (; k < resto.length; k++) {
      const h = altura(resto[k]);
      if (centro < y + h / 2) break;
      y += h;
    }
    if (alvoValido(a.de, a.n, k)) return k;
    // O mais perto que vale.
    for (let d = 1; d <= resto.length; d++) {
      if (k - d >= 0 && alvoValido(a.de, a.n, k - d)) return k - d;
      if (k + d <= resto.length && alvoValido(a.de, a.n, k + d)) return k + d;
    }
    return a.de;
  }

  function atualizar(movimento: number) {
    const a = estado.current.arrasto;
    if (!a) return;
    const total = movimento + deslocamento.current - a.rolagemInicial;
    dy.setValue(total);
    const novo = calcularAlvo(a, a.topo + total + a.altura / 2);
    if (novo !== estado.current.alvo) {
      estado.current.alvo = novo;
      setAlvo(novo);
      vibrar.selecao();
    }
  }

  function rolarSozinho() {
    const a = estado.current.arrasto;
    if (!a) return;
    const { y, altura: h } = janela.current;
    const dedo = estado.current.ultimoY;
    let v = 0;
    if (dedo < y + BORDA) v = -PASSO;
    else if (dedo > y + h - BORDA) v = PASSO;
    if (v) {
      const novo = Math.max(0, deslocamento.current + v);
      if (novo !== deslocamento.current) {
        deslocamento.current = novo;
        rolagem.current?.scrollTo({ y: novo, animated: false });
        atualizar(estado.current.ultimoDy);
      }
    }
    quadro.current = requestAnimationFrame(rolarSozinho);
  }

  function comecar(i: number) {
    const n = Math.max(1, bloco(i));
    let h = 0;
    for (let k = i; k < i + n; k++) h += altura(k);
    const a = { de: i, n, altura: h, topo: topoDe(i), rolagemInicial: deslocamento.current };
    estado.current = { arrasto: a, alvo: i, ultimoDy: 0, ultimoY: estado.current.ultimoY };
    dy.setValue(0);
    setArrasto(a);
    setAlvo(i);
    vibrar.toque();
    caixa.current?.measureInWindow((_x, y, _w, hh) => (janela.current = { y, altura: hh }));
    quadro.current = requestAnimationFrame(rolarSozinho);
  }

  function terminar() {
    if (quadro.current !== null) cancelAnimationFrame(quadro.current);
    quadro.current = null;
    const a = estado.current.arrasto;
    estado.current.arrasto = null;
    setArrasto(null);
    dy.setValue(0);
    if (a && estado.current.alvo !== a.de) aoSoltar(a.de, a.n, estado.current.alvo);
  }

  useEffect(() => () => {
    if (quadro.current !== null) cancelAnimationFrame(quadro.current);
  }, []);

  // Deslocamento de cada linha fora do bloco enquanto arrasta.
  const deslocamentos = useMemo(() => {
    const mapa = new Map<number, number>();
    if (!arrasto) return mapa;
    let resto = 0;
    let yNovo = 0;
    itens.forEach((_, i) => {
      if (i >= arrasto.de && i < arrasto.de + arrasto.n) return;
      if (resto === alvo) yNovo += arrasto.altura;
      mapa.set(i, yNovo - topoDe(i));
      yNovo += altura(i);
      resto++;
    });
    return mapa;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [arrasto, alvo, itens]);

  return (
    <View ref={caixa} style={{ flex: 1 }} onLayout={() => caixa.current?.measureInWindow((_x, y, _w, h) => (janela.current = { y, altura: h }))}>
      <ScrollView
        ref={rolagem}
        scrollEnabled={!arrasto}
        onScroll={(e) => (deslocamento.current = e.nativeEvent.contentOffset.y)}
        scrollEventThrottle={16}
        contentContainerStyle={conteudoEstilo ?? { padding: 16, paddingBottom: 40 }}
        keyboardShouldPersistTaps="handled"
      >
        {cabecalho}
        <View onLayout={(e) => (inicioLista.current = e.nativeEvent.layout.y)}>
          {itens.map((item, i) => {
            const noBloco = !!arrasto && i >= arrasto.de && i < arrasto.de + arrasto.n;
            const alca = editando ? <Alca aoComecar={() => comecar(i)} aoMover={(m, y) => {
              estado.current.ultimoDy = m;
              estado.current.ultimoY = y;
              atualizar(m);
            }} aoTerminar={terminar} cor={c.textoSec} /> : null;
            return (
              <Animated.View
                key={item.chave}
                onLayout={(e) => alturas.current.set(item.chave, e.nativeEvent.layout.height)}
                style={
                  noBloco
                    ? { transform: [{ translateY: dy }], zIndex: 10, elevation: 6, opacity: 0.95 }
                    : arrasto
                      ? { transform: [{ translateY: deslocamentos.get(i) ?? 0 }] }
                      : undefined
                }
              >
                {renderizar(item, { indice: i, alca, arrastando: noBloco })}
              </Animated.View>
            );
          })}
        </View>
        {rodape}
      </ScrollView>
    </View>
  );
}

function Alca({
  aoComecar,
  aoMover,
  aoTerminar,
  cor,
}: {
  aoComecar: () => void;
  aoMover: (dy: number, y: number) => void;
  aoTerminar: () => void;
  cor: string;
}) {
  const ref = useRef({ aoComecar, aoMover, aoTerminar });
  ref.current = { aoComecar, aoMover, aoTerminar };
  const gesto = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderTerminationRequest: () => false,
        onPanResponderGrant: (e) => {
          ref.current.aoMover(0, e.nativeEvent.pageY);
          ref.current.aoComecar();
        },
        onPanResponderMove: (_e, g) => ref.current.aoMover(g.dy, g.moveY),
        onPanResponderRelease: () => ref.current.aoTerminar(),
        onPanResponderTerminate: () => ref.current.aoTerminar(),
      }),
    [],
  );
  return (
    <View {...gesto.panHandlers} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }} style={{ paddingHorizontal: 8, paddingVertical: 6 }}>
      <Ionicons name="reorder-three" size={24} color={cor} />
    </View>
  );
}

/** Move o bloco [de, de+n) para a posição "para" da lista sem ele. */
export function moverBloco<T>(lista: T[], de: number, n: number, para: number): T[] {
  const bloco = lista.slice(de, de + n);
  const resto = [...lista.slice(0, de), ...lista.slice(de + n)];
  return [...resto.slice(0, para), ...bloco, ...resto.slice(para)];
}
