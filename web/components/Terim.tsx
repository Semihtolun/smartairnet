"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { TERIMLER, type TerimAnahtari } from "@/lib/terimler";

/**
 * Teknik terimin yanında küçük "?" düğmesi: basınca 1–2 cümlelik açıklama
 * açılır (metinler lib/terimler.ts).
 *
 * - Fare, dokunma ve klavye (Enter/Boşluk) ile açılır; yalnızca üzerine
 *   gelmeye bağlı değildir. Yeniden basınca, dışarı dokununca ya da Escape
 *   ile kapanır. Escape il kartını kapatmaz, yalnızca açıklamayı kapatır.
 * - Ekran okuyucu: düğme aria-expanded taşır; açıklama her zaman DOM'da
 *   duran bir role="status" alanına yazılır ve açılınca okunur.
 * - Görünen kutu position: fixed ile ekrana göre konumlanır ve ekranın içinde
 *   kalır: il kartının kaydırma alanında kesilmez, telefonda ekrandan taşmaz.
 *   Dikkat: bir üst öğeye kalıcı transform/filter verilirse fixed o öğeye
 *   göre hesaplanır ve kutu kayar (il kartının giriş animasyonu kalıcı değil).
 */
export default function Terim({ k, children }: { k: TerimAnahtari; children?: ReactNode }) {
  const t = TERIMLER[k];
  const [acik, setAcik] = useState(false);
  const [konum, setKonum] = useState<{ left: number; top: number; width: number } | null>(null);
  const dugme = useRef<HTMLButtonElement>(null);
  const kutu = useRef<HTMLSpanElement>(null);

  const yerlestir = useCallback(() => {
    const b = dugme.current;
    if (!b) return;
    const r = b.getBoundingClientRect();
    const vw = document.documentElement.clientWidth;
    const vh = window.innerHeight;
    const width = Math.min(300, vw - 16);
    const left = Math.max(8, Math.min(r.left + r.width / 2 - width / 2, vw - width - 8));
    const h = kutu.current?.offsetHeight ?? 0;
    // Altta yer yoksa düğmenin üstüne aç
    const alt = r.bottom + 8;
    const top = alt + h > vh - 8 && r.top - 8 - h >= 8 ? r.top - 8 - h : Math.min(alt, Math.max(8, vh - h - 8));
    setKonum({ left, top, width });
  }, []);

  // Açılınca iki kez ölç: önce genişlik, sonra yüksekliğe göre üst/alt
  useLayoutEffect(() => {
    if (!acik) {
      setKonum(null);
      return;
    }
    yerlestir();
  }, [acik, yerlestir]);
  useLayoutEffect(() => {
    if (acik && konum && kutu.current) {
      const h = kutu.current.offsetHeight;
      if (kutu.current.dataset.h !== String(h)) {
        kutu.current.dataset.h = String(h);
        yerlestir();
      }
    }
  });

  useEffect(() => {
    if (!acik) return;
    const disari = (e: PointerEvent) => {
      const n = e.target as Node;
      if (dugme.current?.contains(n) || kutu.current?.contains(n)) return;
      setAcik(false);
    };
    const tus = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        setAcik(false);
        dugme.current?.focus();
      }
    };
    document.addEventListener("pointerdown", disari, true);
    // Yakalama evresinde: il kartının ve aramanın Escape'inden önce
    document.addEventListener("keydown", tus, true);
    window.addEventListener("resize", yerlestir);
    window.addEventListener("scroll", yerlestir, true);
    return () => {
      document.removeEventListener("pointerdown", disari, true);
      document.removeEventListener("keydown", tus, true);
      window.removeEventListener("resize", yerlestir);
      window.removeEventListener("scroll", yerlestir, true);
    };
  }, [acik, yerlestir]);

  return (
    <span className="terim">
      {children ?? t.ad}
      <button
        ref={dugme}
        type="button"
        className="terim-dugme"
        aria-expanded={acik}
        aria-label={`${t.ad} nedir?`}
        onClick={(e) => {
          // Satır ya da kart düğmesinin içinde değil; yine de tıklama yukarı gitmesin
          e.stopPropagation();
          setAcik((v) => !v);
        }}
      >
        ?
      </button>
      {/* Ekran okuyucu için: açılınca açıklama burada okunur */}
      <span className="sr-only" role="status">
        {acik ? `${t.ad}: ${t.aciklama}` : ""}
      </span>
      {acik && (
        <span
          ref={kutu}
          className="terim-kutu"
          aria-hidden="true"
          style={konum ? { left: konum.left, top: konum.top, width: konum.width } : { visibility: "hidden", left: 0, top: 0 }}
        >
          <b>{t.ad}</b>
          {t.aciklama}
        </span>
      )}
    </span>
  );
}
