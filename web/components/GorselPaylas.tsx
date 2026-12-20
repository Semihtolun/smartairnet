"use client";

import { useEffect, useRef, useState } from "react";

/**
 * İl kartındaki "Görsel olarak paylaş": ilin anlık durumunu 1080×1350 görsel
 * olarak hazırlar (/api/il-gorseli/[plate]/dikey).
 *
 * - Telefonda dosya paylaşma menüsü açılır; desteklenmiyorsa (masaüstü, http
 *   ile açılmış sayfa) görsel indirilir.
 * - iPhone, paylaşma menüsünü yalnızca dokunuştan hemen sonra açtırır. Görsel
 *   geç hazırlanırsa menü reddedilir; dosya saklanır ve düğme "Görsel hazır,
 *   paylaş" olur: ikinci dokunuşta beklemeden açılır.
 * - Durum role="status" ile ekran okuyucuya da duyurulur.
 */

type Asama = "bos" | "hazirlaniyor" | "hazir";

const ZAMAN_ASIMI = 30_000;

/** "Şanlıurfa" → "sanliurfa" */
const dosyaAdi = (ad: string) => {
  const harf: Record<string, string> = { ş: "s", ı: "i", ğ: "g", ç: "c", ö: "o", ü: "u" };
  return `smartairnet-${ad.toLocaleLowerCase("tr").replace(/[şığçöü]/g, (h) => harf[h])}.png`;
};

const paylasilabilir = (dosya: File) =>
  window.matchMedia("(pointer: coarse)").matches &&
  typeof navigator.canShare === "function" &&
  navigator.canShare({ files: [dosya] });

function indir(dosya: File) {
  const adres = URL.createObjectURL(dosya);
  const a = document.createElement("a");
  a.href = adres;
  a.download = dosya.name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  // Hemen silinirse bazı tarayıcılarda indirme yarıda kalır
  setTimeout(() => URL.revokeObjectURL(adres), 60_000);
}

export default function GorselPaylas({ plate, name }: { plate: number; name: string }) {
  const [asama, setAsama] = useState<Asama>("bos");
  const [ileti, setIleti] = useState<{ metin: string; hata?: boolean } | null>(null);
  const dosya = useRef<File | null>(null);
  const istek = useRef<AbortController | null>(null);

  // Başka il açılınca ya da kart kapanınca hazırlanan görsel bırakılır
  useEffect(() => {
    setAsama("bos");
    setIleti(null);
    dosya.current = null;
    return () => {
      istek.current?.abort();
      istek.current = null;
    };
  }, [plate]);

  // Başarı iletisi bir süre sonra kalkar, hata kalır
  useEffect(() => {
    if (!ileti || ileti.hata || asama !== "bos") return;
    const s = setTimeout(() => setIleti(null), 5000);
    return () => clearTimeout(s);
  }, [ileti, asama]);

  /** Menüyü açar. false: dokunuşun üzerinden çok zaman geçmiş, yeniden dokunulmalı. */
  const menuyuAc = async (f: File): Promise<boolean> => {
    try {
      await navigator.share({ files: [f], title: `${name} — SmartAirNet` });
    } catch (e) {
      const ad = (e as DOMException)?.name;
      if (ad === "NotAllowedError") return false;
      // Kullanıcı vazgeçti (AbortError): sessiz kal. Başka bir sorun: indir.
      if (ad !== "AbortError") {
        indir(f);
        setIleti({ metin: "Görsel indirildi" });
      }
    }
    return true;
  };

  const bas = async () => {
    if (asama === "hazirlaniyor") return;

    if (asama === "hazir" && dosya.current) {
      const f = dosya.current;
      if (!(await menuyuAc(f))) {
        indir(f);
        setIleti({ metin: "Paylaşma menüsü açılamadı, görsel indirildi" });
      } else setIleti((i) => (i?.metin === "Görsel indirildi" ? i : null));
      dosya.current = null;
      setAsama("bos");
      return;
    }

    const kontrol = new AbortController();
    istek.current = kontrol;
    const sure = setTimeout(() => kontrol.abort("sure"), ZAMAN_ASIMI);
    setAsama("hazirlaniyor");
    setIleti({ metin: "Görsel hazırlanıyor…" });
    try {
      const r = await fetch(`/api/il-gorseli/${plate}/dikey`, { signal: kontrol.signal });
      if (!r.ok) throw new Error(((await r.json().catch(() => null)) as { error?: string } | null)?.error);
      const f = new File([await r.blob()], dosyaAdi(name), { type: "image/png" });
      // Beklerken başka ile geçildi
      if (istek.current !== kontrol) return;
      if (!paylasilabilir(f)) {
        indir(f);
        setAsama("bos");
        setIleti({ metin: "Görsel indirildi" });
      } else if (await menuyuAc(f)) {
        if (istek.current !== kontrol) return;
        setAsama("bos");
        setIleti((i) => (i?.metin === "Görsel indirildi" ? i : null));
      } else if (istek.current === kontrol) {
        dosya.current = f;
        setAsama("hazir");
        setIleti({ metin: "Görsel hazır. Paylaşmak için düğmeye yeniden dokunun." });
      }
    } catch (e) {
      if (istek.current !== kontrol) return;
      setAsama("bos");
      const neden = kontrol.signal.aborted || e instanceof TypeError ? "" : (e as Error).message;
      setIleti({ metin: `${neden || "Görsel hazırlanamadı."} Yeniden deneyin.`, hata: true });
    } finally {
      clearTimeout(sure);
    }
  };

  return (
    <>
      <button type="button" className="ilim-dugme ik-ilim ik-gorsel" onClick={bas} aria-busy={asama === "hazirlaniyor"} aria-disabled={asama === "hazirlaniyor"}>
        <svg width="15" height="15" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <rect x="3" y="4" width="18" height="16" rx="2.5" />
          <circle cx="8.5" cy="9.5" r="1.6" />
          <path d="m4 18 5.5-5 3.5 3 3-2.5 5 4.5" />
        </svg>
        {asama === "hazirlaniyor" ? "Hazırlanıyor…" : asama === "hazir" ? "Görsel hazır, paylaş" : "Görsel olarak paylaş"}
      </button>
      <p className={ileti?.hata ? "ik-paylas-ileti hata" : "ik-paylas-ileti"} role="status">
        {ileti?.metin}
      </p>
    </>
  );
}
