// Tour pelo aplicativo: escurece a tela, destaca um botão ou bloco e explica o que ele faz.
// Partes (Início, Transações...) com "Próximo", "Pular esta parte" e "Sair". Abre em Ajustes ›
// Tour pelo aplicativo e sozinho uma vez, na primeira abertura. Usa os dados reais e pula o que
// estiver vazio. Sem biblioteca nova: o destaque é desenhado com react-native-svg.
import { createContext, type ReactNode, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { Modal, PixelRatio, Pressable, useWindowDimensions, View } from "react-native";
import Svg, { Path, Rect } from "react-native-svg";
import { router } from "expo-router";
import { type QueryClient, useQueryClient } from "@tanstack/react-query";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useBloqueado } from "@/lib/bloqueio";
import { type Rolagem, RolagemTour } from "@/lib/rolagemTour";
import { vibrar } from "@/lib/vibrar";
import { PARTES_TOUR } from "@/dados/passosTour";
import { Botao, ESCALA_MAX, Linha, Texto } from "@/componentes/ui";
import { useCores } from "@/tema";

export interface PassoTour {
  /** Id de um <AlvoTour>; "@abas" = barra de abas. Sem alvo: balão no meio da tela. */
  alvo?: string;
  titulo: string;
  texto: string;
  /** Pula o passo se o alvo não estiver na tela (ex.: sem cartão, sem transação). */
  opcional?: boolean;
}

export interface ParteTour {
  id: string;
  nome: string;
  /** Tela da parte. Função: calculada na hora (ex.: abrir uma transação de verdade); null = pula a parte. */
  tela: string | ((qc: QueryClient) => string | null);
  passos: PassoTour[];
}

// ---------- Alvos ----------


const alvos = new Map<string, { ref: View; rolagem: Rolagem | null }>();

/** Marca um pedaço da tela que o tour pode destacar. */
export function AlvoTour({ id, children, estilo }: { id: string; children: ReactNode; estilo?: object }) {
  const rolagem = useContext(RolagemTour);
  const ref = useRef<View>(null);
  useEffect(() => {
    const v = ref.current;
    if (!v) return;
    alvos.set(id, { ref: v, rolagem });
    return () => {
      if (alvos.get(id)?.ref === v) alvos.delete(id);
    };
  }, [id, rolagem]);
  return (
    <View ref={ref} collapsable={false} style={estilo}>
      {children}
    </View>
  );
}

interface Retangulo {
  x: number;
  y: number;
  w: number;
  h: number;
}

function medir(v: View): Promise<Retangulo | null> {
  return new Promise((ok) => {
    try {
      v.measureInWindow((x, y, w, h) => ok(w > 0 && h > 0 ? { x, y, w, h } : null));
    } catch {
      ok(null);
    }
  });
}

const esperar = (ms: number) => new Promise((ok) => setTimeout(ok, ms));

// ---------- Estado ----------

interface ValorTour {
  ativo: boolean;
  iniciar(parte?: number): void;
}

const Contexto = createContext<ValorTour>({ ativo: false, iniciar: () => undefined });
export const useTour = () => useContext(Contexto);

const CHAVE_VISTO = "tour_visto_v1";

export function ProvedorTour({ children }: { children: ReactNode }) {
  const [posicao, setPosicao] = useState<{ parte: number; passo: number } | null>(null);

  const iniciar = useCallback((parte = 0) => {
    AsyncStorage.setItem(CHAVE_VISTO, "1").catch(() => undefined);
    if (router.canDismiss()) router.dismissAll();
    setPosicao({ parte, passo: 0 });
  }, []);

  const valor = useMemo(() => ({ ativo: !!posicao, iniciar }), [posicao, iniciar]);
  return (
    <Contexto.Provider value={valor}>
      {children}
      {posicao ? <Sobreposicao posicao={posicao} mudar={setPosicao} /> : null}
    </Contexto.Provider>
  );
}

/** No Início: abre o tour sozinho uma vez (primeira abertura depois de instalar ou atualizar). */
export function useTourNaPrimeiraVez(pronto: boolean) {
  const { iniciar, ativo } = useTour();
  const bloqueado = useBloqueado();
  useEffect(() => {
    if (!pronto || ativo || bloqueado) return;
    let cancelado = false;
    const t = setTimeout(() => {
      AsyncStorage.getItem(CHAVE_VISTO)
        .then((v) => {
          if (!v && !cancelado) iniciar(0);
        })
        .catch(() => undefined);
    }, 2500);
    return () => {
      cancelado = true;
      clearTimeout(t);
    };
  }, [pronto, ativo, bloqueado, iniciar]);
}

// ---------- Sobreposição ----------

function retanguloArredondado(x: number, y: number, w: number, h: number, r: number): string {
  return `M${x + r} ${y} H${x + w - r} A${r} ${r} 0 0 1 ${x + w} ${y + r} V${y + h - r} A${r} ${r} 0 0 1 ${x + w - r} ${y + h} H${x + r} A${r} ${r} 0 0 1 ${x} ${y + h - r} V${y + r} A${r} ${r} 0 0 1 ${x + r} ${y} Z`;
}

function Sobreposicao({
  posicao,
  mudar,
}: {
  posicao: { parte: number; passo: number };
  mudar: (p: { parte: number; passo: number } | null) => void;
}) {
  const c = useCores();
  const qc = useQueryClient();
  const { width: L, height: alturaJanela } = useWindowDimensions();
  // Altura real da área do tour (a janela do Modal começa abaixo da barra de status, como as medidas
  // das telas; com "statusBarTranslucent" o destaque ficava deslocado para cima).
  const [A, setA] = useState(alturaJanela);
  const margens = useSafeAreaInsets();
  const bloqueado = useBloqueado();
  const [rect, setRect] = useState<Retangulo | null>(null);
  const [pronto, setPronto] = useState(false);
  const rotaAtual = useRef<string | null>(null);
  const empilhou = useRef(false); // abriu uma tela por cima das abas (ex.: uma transação)
  const vez = useRef(0);

  const parte = PARTES_TOUR[posicao.parte];
  const passo = parte?.passos[posicao.passo];

  const avancar = useCallback(() => {
    const p = PARTES_TOUR[posicao.parte];
    if (posicao.passo + 1 < p.passos.length) mudar({ parte: posicao.parte, passo: posicao.passo + 1 });
    else if (posicao.parte + 1 < PARTES_TOUR.length) mudar({ parte: posicao.parte + 1, passo: 0 });
    else encerrar();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [posicao, mudar]);

  function pularParte() {
    if (posicao.parte + 1 < PARTES_TOUR.length) mudar({ parte: posicao.parte + 1, passo: 0 });
    else encerrar();
  }

  function encerrar() {
    if (empilhou.current && router.canGoBack()) router.back();
    empilhou.current = false;
    mudar(null);
    setTimeout(() => router.navigate("/"), 50);
  }

  // A cada passo: vai para a tela da parte, acha o alvo (rolando se precisar) e mede.
  useEffect(() => {
    if (!parte || !passo) return;
    const minha = ++vez.current;
    const valendo = () => minha === vez.current;
    setPronto(false);
    (async () => {
      const rota = typeof parte.tela === "function" ? parte.tela(qc) : parte.tela;
      if (!rota) return valendo() && pularParte();
      if (rotaAtual.current !== rota) {
        if (empilhou.current && router.canGoBack()) {
          router.back();
          empilhou.current = false;
          await esperar(300);
        }
        if (rota.startsWith("/transacao/")) {
          router.push(rota as never);
          empilhou.current = true;
        } else {
          router.navigate(rota as never);
        }
        rotaAtual.current = rota;
        await esperar(700);
      }
      if (!valendo()) return;

      let r: Retangulo | null = null;
      if (passo.alvo === "@abas") {
        // A barra de abas começa onde termina a rolagem da tela (medida na tela atual).
        const comRolagem = [...alvos.values()].find((x) => x.rolagem?.ref.current);
        const tela = comRolagem?.rolagem?.ref.current;
        const noNativo = tela ? ((tela as unknown as { getNativeScrollRef?: () => View | null }).getNativeScrollRef?.() ?? (tela as unknown as View)) : null;
        const vista = noNativo ? await medir(noNativo) : null;
        const topo = vista ? vista.y + vista.h : A - 56 - margens.bottom;
        r = { x: 0, y: topo, w: L, h: Math.max(48, A - topo) };
      } else if (passo.alvo) {
        const alvo = alvos.get(passo.alvo);
        r = alvo ? await medir(alvo.ref) : null;
        // Fora da vista: rola a tela até o alvo e mede de novo.
        const limite = A - margens.bottom - 120;
        // Só rola se o alvo estiver fora da vista (acima do topo ou abaixo do fim); o que já aparece fica parado.
        if (alvo && r && (r.y < 0 || r.y + Math.min(r.h, 220) > limite) && alvo.rolagem?.ref.current) {
          alvo.rolagem.ref.current.scrollTo({ y: Math.max(0, alvo.rolagem.deslocamento.current + r.y - 80), animated: true });
          await esperar(450);
          if (!valendo()) return;
          r = await medir(alvo.ref);
        }
        if (!r && passo.opcional) return valendo() && avancar();
      }
      if (!valendo()) return;
      setRect(r);
      setPronto(true);
    })().catch(() => {
      if (valendo()) {
        setRect(null);
        setPronto(true);
      }
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [posicao.parte, posicao.passo]);

  if (!parte || !passo || bloqueado) return null;

  // Buraco em volta do alvo (com folga) e balão embaixo ou em cima dele.
  const f = 6;
  const buraco = rect
    ? { x: Math.max(4, rect.x - f), y: Math.max(4, rect.y - f), w: Math.min(L - 8, rect.w + 2 * f), h: Math.min(rect.h + 2 * f, A * 0.45) }
    : null;
  // O balão fica mais alto com a letra grande do celular.
  const alturaBalao = 240 * Math.min(Math.max(PixelRatio.getFontScale(), 1), ESCALA_MAX);
  const abaixo = buraco ? A - (buraco.y + buraco.h) - margens.bottom > alturaBalao : false;
  const posBalao = !buraco
    ? { top: A / 2 - 140 }
    : abaixo
      ? { top: buraco.y + buraco.h + 12 }
      : { bottom: Math.max(margens.bottom + 12, A - buraco.y + 12) };
  const contagem = `${parte.nome} · ${posicao.passo + 1} de ${parte.passos.length}`;
  const ultimo = posicao.parte === PARTES_TOUR.length - 1 && posicao.passo === parte.passos.length - 1;

  return (
    <Modal visible transparent animationType="fade" onRequestClose={encerrar}>
      <View style={{ flex: 1 }} onLayout={(e) => setA(e.nativeEvent.layout.height)}>
        <Svg width={L} height={A} style={{ position: "absolute", left: 0, top: 0 }}>
          <Path
            d={`M0 0 H${L} V${A} H0 Z ${buraco ? retanguloArredondado(buraco.x, buraco.y, buraco.w, buraco.h, 12) : ""}`}
            fill="rgba(0,0,0,0.68)"
            fillRule="evenodd"
          />
          {buraco && pronto ? (
            <Rect x={buraco.x} y={buraco.y} width={buraco.w} height={buraco.h} rx={12} ry={12} fill="none" stroke={c.primaria} strokeWidth={3} />
          ) : null}
        </Svg>
        {pronto ? (
          <View
            style={{
              position: "absolute",
              left: 16,
              right: 16,
              ...posBalao,
              backgroundColor: c.superficie,
              borderRadius: 16,
              padding: 16,
              borderWidth: 1,
              borderColor: c.borda,
            }}
          >
            <Texto sec tamanho={12}>
              {contagem} · parte {posicao.parte + 1} de {PARTES_TOUR.length}
            </Texto>
            <Texto forte tamanho={17} estilo={{ marginTop: 4 }}>
              {passo.titulo}
            </Texto>
            <Texto tamanho={14} estilo={{ marginTop: 6, lineHeight: 20 }}>
              {passo.texto}
            </Texto>
            <Linha estilo={{ justifyContent: "space-between", marginTop: 12, gap: 8 }}>
              <Pressable onPress={encerrar} hitSlop={10}>
                <Texto sec tamanho={13}>Sair do tour</Texto>
              </Pressable>
              {!ultimo && posicao.parte + 1 < PARTES_TOUR.length ? (
                <Pressable onPress={pularParte} hitSlop={10}>
                  <Texto tamanho={13} cor={c.primaria}>Pular esta parte</Texto>
                </Pressable>
              ) : null}
              <View style={{ minWidth: 110 }}>
                <Botao
                  titulo={ultimo ? "Concluir" : "Próximo"}
                  onPress={() => {
                    if (ultimo) {
                      vibrar.sucesso();
                      encerrar();
                    } else avancar();
                  }}
                />
              </View>
            </Linha>
          </View>
        ) : null}
      </View>
    </Modal>
  );
}
