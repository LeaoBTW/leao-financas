// Temas: 10 cores x 3 modos (automático, claro, escuro). A escolha fica salva no aparelho.
import { createContext, createElement, type ReactNode, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { useColorScheme } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";

export interface Cores {
  fundo: string;
  superficie: string;
  texto: string;
  textoSec: string;
  borda: string;
  primaria: string;
  primariaTexto: string;
  entrada: string;
  alerta: string;
  erro: string;
  trilho: string;
  serie: string[];
  escuro: boolean;
}

export type CorTema = "padrao" | "azul" | "verde" | "laranja" | "vermelho" | "amarelo" | "roxo" | "rosa" | "cinza" | "bege";
export type ModoTema = "auto" | "claro" | "escuro";

export const CORES_TEMA: { id: CorTema; nome: string }[] = [
  { id: "padrao", nome: "Padrão" },
  { id: "azul", nome: "Azul" },
  { id: "verde", nome: "Verde" },
  { id: "laranja", nome: "Laranja" },
  { id: "vermelho", nome: "Vermelho" },
  { id: "amarelo", nome: "Amarelo" },
  { id: "roxo", nome: "Roxo" },
  { id: "rosa", nome: "Rosa" },
  { id: "cinza", nome: "Cinza" },
  { id: "bege", nome: "Bege" },
];

type Base = Pick<Cores, "fundo" | "superficie" | "texto" | "textoSec" | "borda" | "primaria" | "primariaTexto" | "trilho">;

const CLAROS: Record<CorTema, Base> = {
  padrao: { fundo: "#F6F7F9", superficie: "#FFFFFF", texto: "#14171F", textoSec: "#5D6472", borda: "#E3E6EB", primaria: "#1F6FEB", primariaTexto: "#FFFFFF", trilho: "#E9ECF1" },
  azul: { fundo: "#EFF5FF", superficie: "#FFFFFF", texto: "#0F1B33", textoSec: "#4B5B78", borda: "#D6E4FA", primaria: "#1D4ED8", primariaTexto: "#FFFFFF", trilho: "#DDE8F8" },
  verde: { fundo: "#EFF8F2", superficie: "#FFFFFF", texto: "#0F2418", textoSec: "#4A6556", borda: "#D3EBDC", primaria: "#15803D", primariaTexto: "#FFFFFF", trilho: "#DCEFE3" },
  laranja: { fundo: "#FFF5EC", superficie: "#FFFFFF", texto: "#2A1608", textoSec: "#6E5443", borda: "#F6DEC8", primaria: "#C2410C", primariaTexto: "#FFFFFF", trilho: "#F8E6D6" },
  vermelho: { fundo: "#FFF1F1", superficie: "#FFFFFF", texto: "#2A0D0D", textoSec: "#6F4B4B", borda: "#F5D5D5", primaria: "#B91C1C", primariaTexto: "#FFFFFF", trilho: "#F8E0E0" },
  amarelo: { fundo: "#FFFBEA", superficie: "#FFFFFF", texto: "#262006", textoSec: "#6B6235", borda: "#F1E5B8", primaria: "#A16207", primariaTexto: "#FFFFFF", trilho: "#F5ECC8" },
  roxo: { fundo: "#F6F2FF", superficie: "#FFFFFF", texto: "#1C1233", textoSec: "#5C5078", borda: "#E2D8F6", primaria: "#6D28D9", primariaTexto: "#FFFFFF", trilho: "#E9E1F8" },
  rosa: { fundo: "#FFF1F7", superficie: "#FFFFFF", texto: "#2A0E1C", textoSec: "#74506A", borda: "#F7D6E6", primaria: "#BE185D", primariaTexto: "#FFFFFF", trilho: "#F9E0EC" },
  cinza: { fundo: "#F2F2F2", superficie: "#FFFFFF", texto: "#18181B", textoSec: "#5F5F66", borda: "#DDDDDD", primaria: "#3F3F46", primariaTexto: "#FFFFFF", trilho: "#E4E4E4" },
  bege: { fundo: "#F6F0E6", superficie: "#FFFBF5", texto: "#2B2118", textoSec: "#6E604F", borda: "#E6DAC6", primaria: "#8B5E34", primariaTexto: "#FFFFFF", trilho: "#EDE3D3" },
};

const ESCUROS: Record<CorTema, Base> = {
  padrao: { fundo: "#0E1116", superficie: "#171B22", texto: "#E8EAEE", textoSec: "#9AA2AF", borda: "#2A303A", primaria: "#4C8DF6", primariaTexto: "#FFFFFF", trilho: "#252B35" },
  azul: { fundo: "#0B1220", superficie: "#121B2E", texto: "#E6EDF8", textoSec: "#93A3BF", borda: "#22304A", primaria: "#60A5FA", primariaTexto: "#0B1220", trilho: "#1C2740" },
  verde: { fundo: "#0B1510", superficie: "#111F17", texto: "#E3F2E8", textoSec: "#8FB09C", borda: "#1F3528", primaria: "#4ADE80", primariaTexto: "#06130B", trilho: "#1A2C21" },
  laranja: { fundo: "#1A0F08", superficie: "#24160C", texto: "#F8EADF", textoSec: "#BF9E86", borda: "#3A2616", primaria: "#FB923C", primariaTexto: "#1A0F08", trilho: "#2F1F12" },
  vermelho: { fundo: "#1A0B0B", superficie: "#251111", texto: "#F8E4E4", textoSec: "#C39595", borda: "#3D1E1E", primaria: "#F87171", primariaTexto: "#1A0B0B", trilho: "#331818" },
  amarelo: { fundo: "#171405", superficie: "#211D09", texto: "#F7F1D6", textoSec: "#BDB283", borda: "#3A3312", primaria: "#FACC15", primariaTexto: "#171405", trilho: "#2E280E" },
  roxo: { fundo: "#120D1F", superficie: "#1A142B", texto: "#EEE8FB", textoSec: "#A99CC6", borda: "#2F2547", primaria: "#A78BFA", primariaTexto: "#120D1F", trilho: "#271E3C" },
  rosa: { fundo: "#1C0B14", superficie: "#27101C", texto: "#FBE7F1", textoSec: "#C998B2", borda: "#40202F", primaria: "#F472B6", primariaTexto: "#1C0B14", trilho: "#351827" },
  cinza: { fundo: "#121212", superficie: "#1C1C1C", texto: "#EDEDED", textoSec: "#A1A1AA", borda: "#2E2E2E", primaria: "#D4D4D8", primariaTexto: "#121212", trilho: "#262626" },
  bege: { fundo: "#1A1611", superficie: "#241F18", texto: "#F2EADF", textoSec: "#B3A48F", borda: "#3A3226", primaria: "#D6B48A", primariaTexto: "#1A1611", trilho: "#2F281E" },
};

const SERIE_CLARA = ["#2563EB", "#16A34A", "#EA580C", "#9333EA", "#DC2626", "#0891B2", "#CA8A04", "#DB2777", "#64748B"];
const SERIE_ESCURA = ["#60A5FA", "#4ADE80", "#FB923C", "#C084FC", "#F87171", "#22D3EE", "#FACC15", "#F472B6", "#94A3B8"];

export function montarCores(cor: CorTema, escuro: boolean): Cores {
  const base = escuro ? ESCUROS[cor] : CLAROS[cor];
  return {
    ...base,
    entrada: escuro ? "#4ADE80" : "#15803D",
    alerta: escuro ? "#F59E0B" : "#B45309",
    erro: escuro ? "#F87171" : "#B91C1C",
    serie: escuro ? SERIE_ESCURA : SERIE_CLARA,
    escuro,
  };
}

interface ValorTema {
  cores: Cores;
  cor: CorTema;
  modo: ModoTema;
  escolherCor(c: CorTema): void;
  escolherModo(m: ModoTema): void;
}

const Contexto = createContext<ValorTema | null>(null);
const CHAVE = "tema_v1";

export function ProvedorTema({ children }: { children: ReactNode }) {
  const sistema = useColorScheme();
  const [cor, setCor] = useState<CorTema>("padrao");
  const [modo, setModo] = useState<ModoTema>("auto");

  useEffect(() => {
    AsyncStorage.getItem(CHAVE)
      .then((v) => {
        if (!v) return;
        const salvo = JSON.parse(v) as { cor?: CorTema; modo?: ModoTema };
        if (salvo.cor && CLAROS[salvo.cor]) setCor(salvo.cor);
        if (salvo.modo) setModo(salvo.modo);
      })
      .catch(() => undefined);
  }, []);

  const salvar = useCallback((c: CorTema, m: ModoTema) => {
    AsyncStorage.setItem(CHAVE, JSON.stringify({ cor: c, modo: m })).catch(() => undefined);
  }, []);

  const escuro = modo === "escuro" || (modo === "auto" && sistema === "dark");
  const valor = useMemo<ValorTema>(
    () => ({
      cores: montarCores(cor, escuro),
      cor,
      modo,
      escolherCor: (c) => {
        setCor(c);
        salvar(c, modo);
      },
      escolherModo: (m) => {
        setModo(m);
        salvar(cor, m);
      },
    }),
    [cor, modo, escuro, salvar],
  );

  return createElement(Contexto.Provider, { value: valor }, children);
}

export function useTema(): ValorTema {
  const v = useContext(Contexto);
  if (!v) throw new Error("useTema fora do ProvedorTema");
  return v;
}

export function useCores(): Cores {
  return useTema().cores;
}
