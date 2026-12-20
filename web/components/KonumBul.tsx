"use client";

import { useEffect, useRef, useState } from "react";
import { inside, sinirUzakligiKm } from "@/lib/geo";
import { sinirlariYukle, type Sinirlar } from "@/lib/sinirlar";

/**
 * "Konumumu bul": kullanıcının ilini TARAYICIDA bulur.
 *
 * - Konum izni yalnızca düğmeye basınca istenir; sayfa açılışında asla.
 * - Konum sunucuya gönderilmez, kaydedilmez (localStorage dahil); yalnızca
 *   bu işlevin içinde il sınırlarıyla karşılaştırılır.
 * - İl sınırları dinamik import ile yüklenir (lib/sinirlar.ts); harita boyası
 *   için zaten indiyse aynı kopya kullanılır.
 * - Sınırlar sadeleştirilmiş: nokta hiçbir ile düşmezse sınırı en yakın il
 *   seçilir; en yakın sınır 20 km'den uzaksa Türkiye dışı sayılır.
 *
 * İki parça döndürür (düğme + not/ileti); çağıran bunları ızgaraya yerleştirir.
 */

type Il = { plate: number; name: string };
type Ileti = { tur: "bilgi" | "hata"; metin: string } | null;

const AZAMI_SINIR_KM = 20;
const ZAMAN_ASIMI_MS = 15000;


/** Noktanın düştüğü il; yoksa sınırı en yakın il ve uzaklığı. */
function ilBul(lon: number, lat: number, sinirlar: Sinirlar) {
  for (const [plaka, halkalar] of Object.entries(sinirlar)) {
    if (inside(lon, lat, halkalar)) return { plate: Number(plaka), km: 0 };
  }
  let enYakin = { plate: 0, km: Infinity };
  for (const [plaka, halkalar] of Object.entries(sinirlar)) {
    const km = sinirUzakligiKm(lon, lat, halkalar);
    if (km < enYakin.km) enYakin = { plate: Number(plaka), km };
  }
  return enYakin;
}

function hataMetni(err: GeolocationPositionError): string {
  switch (err.code) {
    case err.PERMISSION_DENIED:
      return window.isSecureContext
        ? "Konum izni verilmedi. İzin vermek için adres çubuğundaki kilit simgesinden konum iznini açabilir ya da ilinizi arama kutusuna yazabilirsiniz."
        : "Konum yalnızca güvenli (https) bağlantıda bulunabilir. İlinizi arama kutusuna yazabilirsiniz.";
    case err.TIMEOUT:
      return "Konumunuz zamanında bulunamadı. Tekrar deneyin ya da ilinizi arama kutusuna yazın.";
    default:
      return "Konumunuz belirlenemedi. Cihazınızda konum servisinin açık olduğundan emin olup tekrar deneyin.";
  }
}

export default function KonumBul({ iller, onFound }: { iller: Il[]; onFound: (plate: number) => void }) {
  const [araniyor, setAraniyor] = useState(false);
  const [ileti, setIleti] = useState<Ileti>(null);
  const bagli = useRef(true);
  useEffect(() => {
    bagli.current = true;
    return () => {
      bagli.current = false;
    };
  }, []);

  const bul = () => {
    if (araniyor) return;
    if (typeof navigator === "undefined" || !("geolocation" in navigator)) {
      setIleti({ tur: "hata", metin: "Tarayıcınız konum bulmayı desteklemiyor. İlinizi arama kutusuna yazabilirsiniz." });
      return;
    }
    setAraniyor(true);
    setIleti(null);
    // Sınırları konumla aynı anda yüklemeye başla (izin beklenirken iner)
    const sinirlar = sinirlariYukle();
    sinirlar.catch(() => {}); // hata aşağıda ele alınır

    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const { longitude: lon, latitude: lat, accuracy } = pos.coords;
        try {
          const sonuc = ilBul(lon, lat, await sinirlar);
          if (!bagli.current) return;
          if (sonuc.km > AZAMI_SINIR_KM) {
            setIleti({ tur: "bilgi", metin: "Türkiye dışında görünüyorsunuz. İl seçmek için arama kutusunu kullanabilirsiniz." });
            return;
          }
          const ad = iller.find((i) => i.plate === sonuc.plate)?.name ?? `${sonuc.plate} plakalı il`;
          const notlar = [
            sonuc.km > 0 ? "sınıra yakın, en yakın il seçildi" : "",
            accuracy > 2000 ? `konum yaklaşık, ±${Math.round(accuracy / 1000)} km` : "",
          ].filter(Boolean);
          setIleti({ tur: "bilgi", metin: `Konumunuza göre il: ${ad}${notlar.length ? ` (${notlar.join("; ")})` : ""}.` });
          onFound(sonuc.plate);
        } catch {
          if (bagli.current) {
            setIleti({ tur: "hata", metin: "İl sınırları yüklenemedi. Bağlantınızı kontrol edip tekrar deneyin." });
          }
        } finally {
          if (bagli.current) setAraniyor(false);
        }
      },
      (err) => {
        if (!bagli.current) return;
        setIleti({ tur: "hata", metin: hataMetni(err) });
        setAraniyor(false);
      },
      // Yüksek doğruluk gerekmez: il düzeyi yeter, pil ve süre tasarrufu.
      // maximumAge 0: önbellekteki eski konum verilmesin (yer değişince de doğru il)
      { enableHighAccuracy: false, timeout: ZAMAN_ASIMI_MS, maximumAge: 0 }
    );
  };

  return (
    <>
      <button
        type="button"
        className="konum-dugme"
        onClick={bul}
        disabled={araniyor}
        aria-busy={araniyor}
        aria-describedby="konum-not"
      >
        <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true">
          <circle cx="12" cy="12" r="6.5" fill="none" stroke="currentColor" strokeWidth="2" />
          <circle cx="12" cy="12" r="2.2" fill="currentColor" />
          <path d="M12 2v3.5M12 18.5V22M2 12h3.5M18.5 12H22" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
        </svg>
        <span>{araniyor ? "Aranıyor…" : "Konumumu bul"}</span>
      </button>
      <p id="konum-not" className="konum-not">
        {/* Telefonda tek satıra insin diye ortası gizlenir (globals.css) */}
        Konumunuz <span className="konum-not-uzun">yalnızca bu tarayıcıda ilinizi bulmak için kullanılır; </span>
        sunucuya gönderilmez, kaydedilmez.
      </p>
      <p className={ileti?.tur === "hata" ? "konum-ileti hata" : "konum-ileti"} role="status" aria-live="polite">
        {ileti?.metin}
      </p>
    </>
  );
}
