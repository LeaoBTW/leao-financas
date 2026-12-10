// A Tela informa a rolagem para o tour pelo app poder rolar até um alvo fora da vista.
// Arquivo à parte (sem importar telas) para não criar import circular entre ui.tsx e o tour.
import { createContext, type RefObject } from "react";
import type { ScrollView } from "react-native";

export interface Rolagem {
  ref: RefObject<ScrollView | null>;
  deslocamento: { current: number };
}

export const RolagemTour = createContext<Rolagem | null>(null);
