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
  { max: 50, label: "50 metrenin altı", durum: "çok sıkışık", sonuc: "kirlilik yere yakın birikebilir" },
  { max: 200, label: "50–200 m", durum: "sıkışık", sonuc: "kirlilik yere yakın birikebilir" },
  { max: 800, label: "200–800 m", durum: "kısmen karışıyor", sonuc: "kirliliğin bir kısmı yukarı dağılabilir" },
  { max: Infinity, label: "800 metrenin üstü", durum: "yükseğe karışıyor", sonuc: "kirlilik yukarı dağılabilir" },
];

/** Kademe koyuluğu (%), KARISIM ile aynı sırada; il kartı da kullanır. */
export const KOYULUK = [100, 66, 36, 10];

export function karisimLevel(blh: number): number {
  const i = KARISIM.findIndex((k) => blh < k.max);
  return i === -1 ? 0 : i;
}

/** Haritadaki meteoroloji ölçeğinin uçları (m). */
export const OLCEK_UCLARI: [number, number] = [10, 2000];

/**
 * Haritadaki noktanın koyuluğu (0,28–1): alçak = koyu. Ölçek SABİTTİR; o anki
 * en düşük/en yüksek değere göre kaymaz. Kaysaydı "Son 24 saat"te aynı renk her
 * saatte başka bir yüksekliği gösterirdi. Logaritmik: değerler geceden gündüze
 * yüz kat değişir, doğrusal ölçekte bütün gece tek renk olur.
 */
export function karisimKoyulugu(blh: number): number {
  const [alt, ust] = OLCEK_UCLARI;
  const t = Math.log(Math.min(ust, Math.max(alt, blh)) / alt) / Math.log(ust / alt);
  return 1 - t * 0.72;
}

/** Kademenin kısa adı, büyük harfle: "Sıkışık", "Kısmen karışıyor". */
export function karisimDurumu(level: number): string {
  const d = KARISIM[level].durum;
  return d.charAt(0).toLocaleUpperCase("tr") + d.slice(1);
}

/**
 * Sade cümle, sayıdan önce gösterilir: "Hava şu an sıkışık, kirlilik yere
 * yakın birikebilir." Hava durumu anlatır, kirliliği ölçmez: "kirli/temiz" demez.
 */
export function karisimCumlesi(level: number): string {
  return `Hava şu an ${KARISIM[level].durum}, ${KARISIM[level].sonuc}.`;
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
