import type { CSSProperties } from "react";
import { METEO_DOT } from "@/lib/palette";

/**
 * Karışım yüksekliği: kirli havanın yerden kaç metreye kadar
 * karışabildiği. Alçaksa kirlilik yere yakın birikir.
 *
 * Tek renk, dört koyuluk: koyu = alçak (hava sıkışık). Değerler geceden
 * gündüze 10 metreden 2.000 metreye çıktığı için sınırlar yaklaşık
 * dörder kat aralıklı. Bunlar görsel kademelerdir; bir "iyi/kötü"
 * sınıflaması ya da sağlık eşiği DEĞİLDİR.
 */
export const KARISIM = [
  { max: 50, label: "50 metrenin altı" },
  { max: 200, label: "50–200 m" },
  { max: 800, label: "200–800 m" },
  { max: Infinity, label: "800 metrenin üstü" },
];

const KOYULUK = [100, 66, 36, 10];

export function karisimLevel(blh: number): number {
  return KARISIM.findIndex((k) => blh < k.max);
}

/** İki tema değeri; hangisinin geçerli olduğunu CSS seçer (.il-dot, .swatch). */
export function karisimRenk(level: number): CSSProperties {
  const mix = (hex: string) => `color-mix(in oklab, ${hex} ${KOYULUK[level]}%, var(--surface))`;
  return { "--sw-light": mix(METEO_DOT.light), "--sw-dark": mix(METEO_DOT.dark) } as CSSProperties;
}

export function ortanca(values: number[]): number {
  const s = [...values].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}
