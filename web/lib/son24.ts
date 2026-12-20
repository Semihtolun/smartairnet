import { useCallback, useEffect, useRef, useState } from "react";
import { AYAR_OLAYI, hareketAzalt } from "@/lib/erisilebilirlik";

/** `v`: plaka sırasıyla 81 değer, kaydı olmayan il null. `zaman`: o saatteki son toplanma zamanı. */
export type Son24Alan = { v: (number | null)[]; zaman: string };

/** Alan hiç yoksa o saatte hiçbir ilin kaydı yoktur. */
export type Son24Saat = {
  /** Saatin başı (ISO). */
  ts: string;
  trafik?: Son24Alan;
  pm10?: Son24Alan;
  karisim?: Son24Alan;
  ruzgar?: (number | null)[];
  yon?: (number | null)[];
};

export type Son24 = { eski: boolean; saatler: Son24Saat[] };

const DILIM = "Europe/Istanbul";
const gun = (t: number) => new Date(t).toLocaleDateString("sv-SE", { timeZone: DILIM });

/** "18.45" */
export function saatYaz(ts: string | number): string {
  return new Date(ts)
    .toLocaleTimeString("tr-TR", { timeZone: DILIM, hour: "2-digit", minute: "2-digit" })
    .replace(":", ".");
}

/** "Dün 18.00", "Bugün 09.00" */
export function saatAdi(ts: string): string {
  const t = Date.parse(ts);
  const simdi = Date.now();
  const ad =
    gun(t) === gun(simdi)
      ? "Bugün"
      : gun(t) === gun(simdi - 86400_000)
        ? "Dün"
        : new Date(t).toLocaleDateString("tr-TR", { timeZone: DILIM, day: "numeric", month: "long" });
  return `${ad} ${saatYaz(ts)}`;
}

/** Cümle içinde: "dün saat 18.00 sularında". Ölçüm tam saatte değil, o saat içinde yapılır. */
export function saatCumlede(ts: string): string {
  const ad = saatAdi(ts);
  return `${ad.slice(0, -6).toLocaleLowerCase("tr")} saat ${saatYaz(ts)} sularında`.replace(/^(\d+ )(.)/, (_, g, h) => g + h.toLocaleUpperCase("tr"));
}

/** Oynatırken bir saatin ekranda kalma süresi (ms). */
const ADIM_MS = 900;
/** Veri bundan eskiyse çubuk yeniden açılınca tazelenir. */
const TAZE_MS = 10 * 60_000;

async function getir(): Promise<Son24> {
  const r = await fetch("/api/son24");
  const d = (await r.json()) as Son24 & { error?: string };
  if (!r.ok) throw new Error(d.error || "Geçmiş veri alınamadı.");
  return d;
}

/**
 * Zaman çubuğunun durumu. Veri yalnızca çubuk ilk kez açılınca istenir.
 * `secim`: saatler dizisindeki sıra; null = "Şimdi" (canlı veri).
 */
export function useSon24() {
  const [acik, setAcik] = useState(false);
  const [durum, setDurum] = useState<"bos" | "yukleniyor" | "hata" | "hazir">("bos");
  const [saatler, setSaatler] = useState<Son24Saat[]>([]);
  const [secim, setSecim] = useState<number | null>(null);
  const [oynuyor, setOynuyor] = useState(false);
  const alindi = useRef(0);
  const istek = useRef(0);

  // Hareketi azalt: oynat düğmesi "Sonraki saat" olur, kendiliğinden ilerlemez
  const [azalt, setAzalt] = useState(false);
  useEffect(() => {
    const bak = () => setAzalt(hareketAzalt());
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    bak();
    mq.addEventListener("change", bak);
    window.addEventListener(AYAR_OLAYI, bak);
    return () => {
      mq.removeEventListener("change", bak);
      window.removeEventListener(AYAR_OLAYI, bak);
    };
  }, []);
  useEffect(() => {
    if (azalt) setOynuyor(false);
  }, [azalt]);

  const yukle = useCallback(async () => {
    const no = ++istek.current;
    setDurum("yukleniyor");
    try {
      let d = await getir();
      if (d.eski) {
        // Sunucu önbelleği arka planda yenileniyor: kısa süre sonra bir kez daha sor
        await new Promise((r) => setTimeout(r, 2500));
        d = await getir().catch(() => d);
      }
      if (no !== istek.current) return;
      alindi.current = Date.now();
      setSaatler(d.saatler);
      setDurum("hazir");
    } catch {
      if (no === istek.current) setDurum("hata");
    }
  }, []);

  const simdi = useCallback(() => {
    setOynuyor(false);
    setSecim(null);
  }, []);
  const ac = useCallback(() => {
    setAcik(true);
    if (Date.now() - alindi.current > TAZE_MS) yukle();
  }, [yukle]);
  const kapat = useCallback(() => {
    simdi();
    setAcik(false);
  }, [simdi]);

  /** Sonraki saat; son saatten sonra "Şimdi"ye gelir ve durur. */
  const ilerle = useCallback(() => {
    setSecim((s) => (s === null ? 0 : s + 1 < saatler.length ? s + 1 : null));
  }, [saatler.length]);

  useEffect(() => {
    if (!oynuyor) return;
    if (secim === null) {
      setOynuyor(false); // sona gelindi
      return;
    }
    const t = setTimeout(ilerle, ADIM_MS);
    return () => clearTimeout(t);
  }, [oynuyor, secim, ilerle]);

  const oynat = useCallback(() => {
    if (!saatler.length) return;
    if (hareketAzalt()) return ilerle();
    if (oynuyor) return setOynuyor(false);
    if (secim === null) setSecim(0);
    setOynuyor(true);
  }, [saatler.length, ilerle, oynuyor, secim]);

  /** Çubuk sürüklenince ya da ok tuşlarıyla; oynatma durur. */
  const sec = useCallback((i: number | null) => {
    setOynuyor(false);
    setSecim(i);
  }, []);

  return { acik, durum, saatler, secim, oynuyor, azalt, ac, kapat, yukle, oynat, sec, simdi };
}
