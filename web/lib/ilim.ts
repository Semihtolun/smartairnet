"use client";

import { useEffect, useState } from "react";

/**
 * Kullanıcının ili: kayıtlı (favori) il ve son bakılan il.
 *
 * - Yalnızca bu tarayıcıda (localStorage) tutulur; sunucuya gitmez.
 * - localStorage kapalı/dolu olabilir (gizli pencere, kota, tarayıcı
 *   ayarı): her okuma ve yazma try/catch içinde; hata olursa "kayıt yok"
 *   sayılır, site çalışmaya devam eder.
 * - Değişince ILIM_OLAYI yayılır; menü (TopBar), il kartı, il grafikleri ve
 *   harita kısayolu bununla güncellenir. Başka sekmedeki değişiklik
 *   "storage" olayıyla gelir.
 * - Hydration: sunucuda localStorage yok. Bileşenler ilk çizimde varsayılanı
 *   gösterir, kayıtlı ili useEffect içinde okur (useFavoriIl, grafikIli).
 */

const FAVORI_ANAHTAR = "sa-ilim";
const SON_ANAHTAR = "sa-son-il";
export const ILIM_OLAYI = "sa-ilim";

/** Kayıt yoksa "İl grafikleri" menüsünün açtığı il (Trabzon, KTÜ). */
export const VARSAYILAN_IL = 61;

function gecerli(n: number): boolean {
  return Number.isInteger(n) && n >= 1 && n <= 81;
}

/**
 * localStorage'a yazılamayan değerler (gizli pencere, kota, tarayıcı ayarı):
 * sayfa açık kaldıkça buradan okunur, kalıcı olmaz. Yazma başarılıysa silinir.
 */
const bellek = new Map<string, number | null>();

function oku(anahtar: string): number | null {
  if (bellek.has(anahtar)) return bellek.get(anahtar) ?? null;
  try {
    const v = window.localStorage.getItem(anahtar);
    if (v == null) return null;
    const n = Number(v);
    return gecerli(n) ? n : null;
  } catch {
    return null;
  }
}

function yaz(anahtar: string, plate: number | null): void {
  if (plate != null && !gecerli(plate)) return;
  try {
    if (plate == null) window.localStorage.removeItem(anahtar);
    else window.localStorage.setItem(anahtar, String(plate));
    bellek.delete(anahtar);
  } catch {
    bellek.set(anahtar, plate);
  }
  try {
    window.dispatchEvent(new Event(ILIM_OLAYI));
  } catch {}
}

export const favoriIl = (): number | null => oku(FAVORI_ANAHTAR);
export const sonIl = (): number | null => oku(SON_ANAHTAR);

/** Tek favori il; null kaldırır. */
export function favoriAyarla(plate: number | null): void {
  yaz(FAVORI_ANAHTAR, plate);
}

/** Son bakılan il (il kartı açılınca, il grafikleri sayfasında il değişince). */
export function sonIlKaydet(plate: number): void {
  if (oku(SON_ANAHTAR) === plate) return;
  yaz(SON_ANAHTAR, plate);
}

/** "İl grafikleri" menüsünün ili: favori → son bakılan → 61. */
export function grafikIli(): number {
  return favoriIl() ?? sonIl() ?? VARSAYILAN_IL;
}

/** İl kaydı değişince (bu sekmede ya da başka sekmede) çağrılır; dinlemeyi bırakan işlevi döndürür. */
export function ilimDegisince(cb: () => void): () => void {
  const depo = (e: StorageEvent) => {
    if (e.key === null || e.key === FAVORI_ANAHTAR || e.key === SON_ANAHTAR) cb();
  };
  window.addEventListener(ILIM_OLAYI, cb);
  window.addEventListener("storage", depo);
  return () => {
    window.removeEventListener(ILIM_OLAYI, cb);
    window.removeEventListener("storage", depo);
  };
}

/**
 * Favori il (yoksa null). İlk çizimde her zaman null: sunucu çıktısıyla
 * aynı olsun diye kayıt useEffect içinde okunur.
 */
export function useFavoriIl(): number | null {
  const [favori, setFavori] = useState<number | null>(null);
  useEffect(() => {
    const guncelle = () => setFavori(favoriIl());
    guncelle();
    return ilimDegisince(guncelle);
  }, []);
  return favori;
}
