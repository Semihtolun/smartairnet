import type { Map as HaritaNesnesi } from "maplibre-gl";
import type { Theme } from "@/lib/palette";

/** Harita bileşenlerinin (MapView, YogunHarita) ortak ayarları. */

export const TOMTOM_KEY = process.env.NEXT_PUBLIC_TOMTOM_KEY ?? "";

// relative0: akıcı yollar dahil TÜM yolları serbest akışa göre renklendirir (CLAUDE.md, karar 8).
// thickness parametresi EKLEMEYİN: relative0 ile TomTom 400 döndürür.
export const FLOW_TILES = `https://api.tomtom.com/traffic/map/4/tile/flow/relative0/{z}/{x}/{y}.png?key=${TOMTOM_KEY}`;

// Taban harita: OpenFreeMap vektör, anahtarsız (karar 6).
export const STYLE_URL: Record<Theme, string> = {
  light: "https://tiles.openfreemap.org/styles/positron",
  dark: "https://tiles.openfreemap.org/styles/dark",
};

/** Stildeki ilk yazı katmanı; çizgiler yazıların altında kalsın diye. */
export function firstSymbolLayer(m: HaritaNesnesi): string | undefined {
  return m.getStyle().layers?.find((l) => l.type === "symbol")?.id;
}

/** MapLibre'nin kullanıcıya görünen İngilizce metinleri. */
export const HARITA_DILI: Record<string, string> = {
  "NavigationControl.ZoomIn": "Yakınlaştır",
  "NavigationControl.ZoomOut": "Uzaklaştır",
  "CooperativeGesturesHandler.WindowsHelpText": "Yakınlaştırmak için Ctrl tuşuna basarak kaydırın",
  "CooperativeGesturesHandler.MacHelpText": "Yakınlaştırmak için ⌘ tuşuna basarak kaydırın",
  "CooperativeGesturesHandler.MobileHelpText": "Haritayı iki parmakla kaydırın",
};
