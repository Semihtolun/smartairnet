"use client";

import { useEffect, useRef, useState } from "react";
import type { Katman } from "@/components/IlKarti";
import { haritaBaglantisi } from "@/lib/haritaAdresi";

/**
 * İl kartındaki "Paylaş" düğmesi: o ilin kartını ve seçili katmanı açan
 * bağlantı (/harita?il=34&katman=trafik).
 *
 * - Telefonda (dokunmatik ekran) paylaşım menüsü (navigator.share) açılır.
 * - Masaüstünde ya da paylaşım desteklenmiyorsa bağlantı panoya kopyalanır
 *   ve "Bağlantı kopyalandı" yazılır; yazı role="status" ile ekran okuyucuya
 *   da duyurulur.
 * - Kullanıcı paylaşım menüsünü kapatırsa (AbortError) hiçbir şey gösterilmez.
 */

type Ileti = { metin: string; hata?: boolean; baglanti?: string } | null;

/** Panoya kopyalar; Clipboard API yoksa (http üzerinden açılmış sayfa) eski yöntem. */
async function kopyala(metin: string): Promise<boolean> {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(metin);
      return true;
    }
  } catch {
    // izin verilmedi: eski yöntemi dene
  }
  try {
    const alan = document.createElement("textarea");
    alan.value = metin;
    alan.setAttribute("readonly", "");
    alan.style.position = "fixed";
    alan.style.opacity = "0";
    document.body.appendChild(alan);
    alan.select();
    const tamam = document.execCommand("copy");
    alan.remove();
    return tamam;
  } catch {
    return false;
  }
}

export default function PaylasDugmesi({ plate, name, layer }: { plate: number; name: string; layer: Katman }) {
  const [ileti, setIleti] = useState<Ileti>(null);
  const sayac = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Başka il açılınca eski ileti kalmasın
  useEffect(() => {
    setIleti(null);
  }, [plate]);
  useEffect(() => () => {
    if (sayac.current) clearTimeout(sayac.current);
  }, []);

  const goster = (i: NonNullable<Ileti>) => {
    if (sayac.current) clearTimeout(sayac.current);
    // Aynı yazı art arda gelince de duyurulsun: önce boşalt
    setIleti(null);
    sayac.current = setTimeout(() => {
      setIleti(i);
      if (!i.hata) sayac.current = setTimeout(() => setIleti(null), 5000);
    }, 60);
  };

  const paylas = async () => {
    const url = haritaBaglantisi(plate, layer);
    const dokunmatik = window.matchMedia("(pointer: coarse)").matches;
    if (dokunmatik && typeof navigator.share === "function") {
      try {
        await navigator.share({ title: `${name} — SmartAirNet`, text: `${name}: trafik ve hava kalitesi haritası`, url });
        return;
      } catch (e) {
        // Kullanıcı vazgeçti: hata değil, sessiz kal
        if ((e as DOMException)?.name === "AbortError") return;
        // Başka bir sorun (izin, desteklenmeyen veri): kopyalamaya geç
      }
    }
    if (await kopyala(url)) goster({ metin: "Bağlantı kopyalandı" });
    else goster({ metin: "Bağlantı kopyalanamadı. Elle kopyalayabilirsiniz:", hata: true, baglanti: url });
  };

  return (
    <>
      <button type="button" className="ilim-dugme ik-ilim ik-paylas" onClick={paylas}>
        <svg width="15" height="15" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="18" cy="5" r="3" />
          <circle cx="6" cy="12" r="3" />
          <circle cx="18" cy="19" r="3" />
          <path d="m8.6 13.5 6.8 4M15.4 6.5l-6.8 4" />
        </svg>
        Paylaş
      </button>
      {/* Her zaman DOM'da: içerik değişince ekran okuyucu duyurur */}
      <p className={ileti?.hata ? "ik-paylas-ileti hata" : "ik-paylas-ileti"} role="status">
        {ileti?.metin}
        {ileti?.baglanti && (
          <input
            className="ik-paylas-adres"
            readOnly
            value={ileti.baglanti}
            aria-label="Paylaşım bağlantısı"
            onFocus={(e) => e.currentTarget.select()}
          />
        )}
      </p>
    </>
  );
}
