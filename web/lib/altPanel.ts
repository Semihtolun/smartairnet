import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { hareketAzalt } from "@/lib/erisilebilirlik";

/** Telefon/tablet düzeni; globals.css'teki "Mobil" bölümüyle aynı sınır. */
export const MOBIL = "(max-width: 860px)";
export const mobilMi = () => window.matchMedia(MOBIL).matches;

/** Parmak bu kadar oynamadan dokunuş sayılır; düğmeler çalışmaya devam eder. */
const ESIK = 8;
/** Kart bu kadar sürüklenince bir sonraki konuma geçer. */
const GECIS = 48;
/** Kapanış süresi: globals.css'teki `bottom` geçişiyle aynı. */
const SURE = 220;

type Surukleme = {
  id: number;
  basX: number;
  basY: number;
  /** Sürükleme başlarken kartın ekranda görünen yüksekliği. */
  basAcik: number;
  acik: number;
  sonY: number;
  sonT: number;
  hiz: number; // piksel/ms, aşağı +
  basladi: boolean;
};

/**
 * Telefonda alttan açılan il kartı: "özet" → "tam" → kapalı.
 *
 * Kart her zaman tam boydadır; özet konumunda alt kısmı ekranın dışında kalır
 * (`bottom` eksi değer alır). `transform` KULLANMAYIN: "?" açıklamaları
 * (Terim.tsx) position: fixed ile ekrana göre konumlanır, transform bunu bozar.
 *
 * Kaydırma ile sürükleme karışmaz: özette içerik kaymaz, kart her yerinden
 * sürüklenir; tam açıkken yalnızca tutamaktan ve başlıktan sürüklenir.
 * Aynı işler: tutamak düğmesi (tıklama, Enter/Boşluk, ↑ ↓), kapat düğmesi, Escape.
 * Masaüstünde (MOBIL dışında) hiçbir etkisi yoktur.
 */
export function useAltPanel(plate: number, onClose: () => void) {
  const kart = useRef<HTMLElement>(null);
  const tutamak = useRef<HTMLButtonElement>(null);
  const [tam, setTam] = useState(false);
  const surukleme = useRef<Surukleme | null>(null);
  const tiklamaYut = useRef(false);
  const sayac = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  // Başka il seçilince kart yeniden özetten başlar; süren kapanış iptal olur
  useEffect(() => {
    setTam(false);
    return () => {
      clearTimeout(sayac.current);
      surukleme.current = null;
      kart.current?.classList.remove("surukleniyor");
      kart.current?.style.removeProperty("bottom");
    };
  }, [plate]);

  // Özet yüksekliği: üç değerin altına kadar. Yazı boyutuna göre değişir;
  // <html>'e yazılır çünkü sayfanın alt boşluğu da bunu kullanır.
  useLayoutEffect(() => {
    const k = kart.current;
    const ozet = k?.querySelector<HTMLElement>(".ik-ozet");
    const govde = k?.querySelector<HTMLElement>(".ik-govde");
    if (!k || !ozet || !govde) return;
    const kok = document.documentElement;
    const olc = () => {
      const h = ozet.getBoundingClientRect().bottom - k.getBoundingClientRect().top + govde.scrollTop + 12;
      kok.style.setProperty("--ik-ozet", `${Math.round(Math.min(h, window.innerHeight * 0.6))}px`);
    };
    olc();
    const g = new ResizeObserver(olc);
    k.querySelectorAll(".ik-tutamak, .ik-baslik, .ik-ozet").forEach((e) => g.observe(e));
    window.addEventListener("resize", olc);
    return () => {
      g.disconnect();
      window.removeEventListener("resize", olc);
      kok.style.removeProperty("--ik-ozet");
    };
  }, []);

  const ac = useCallback(() => setTam(true), []);
  const kucult = useCallback(() => {
    setTam(false);
    const k = kart.current;
    if (!k || !mobilMi()) return;
    const govde = k.querySelector(".ik-govde");
    if (govde) govde.scrollTop = 0;
    // Odak gizlenen bölümde kalmasın
    if (document.activeElement?.closest(".ik-bolum, .ik-alt")) tutamak.current?.focus({ preventScroll: true });
  }, []);
  const kapat = useCallback(() => {
    const k = kart.current;
    if (!k || !mobilMi() || hareketAzalt()) return onClose();
    k.style.bottom = `${-k.offsetHeight}px`;
    clearTimeout(sayac.current);
    sayac.current = setTimeout(onClose, SURE);
  }, [onClose]);

  const onPointerDown = (e: React.PointerEvent<HTMLElement>) => {
    if (!mobilMi() || !e.isPrimary || e.button !== 0) return;
    const hedef = e.target as Element;
    if (hedef.closest(".terim-kutu, input")) return;
    if (tam && hedef.closest(".ik-govde, .ik-alt")) return; // içerik kaydırması
    const acik = window.innerHeight - e.currentTarget.getBoundingClientRect().top;
    surukleme.current = {
      id: e.pointerId, basX: e.clientX, basY: e.clientY, basAcik: acik, acik,
      sonY: e.clientY, sonT: e.timeStamp, hiz: 0, basladi: false,
    };
  };

  const onPointerMove = (e: React.PointerEvent<HTMLElement>) => {
    const s = surukleme.current;
    const k = kart.current;
    if (!s || !k || s.id !== e.pointerId) return;
    const dy = e.clientY - s.basY;
    if (!s.basladi) {
      if (Math.abs(dy) < ESIK || Math.abs(dy) < Math.abs(e.clientX - s.basX)) return;
      s.basladi = true;
      k.setPointerCapture(e.pointerId);
      k.classList.add("surukleniyor");
    }
    const gecen = e.timeStamp - s.sonT;
    if (gecen > 0) s.hiz = (e.clientY - s.sonY) / gecen;
    s.sonY = e.clientY;
    s.sonT = e.timeStamp;
    s.acik = Math.max(0, Math.min(k.offsetHeight, s.basAcik - dy));
    k.style.bottom = `${s.acik - k.offsetHeight}px`;
  };

  const birak = (e: React.PointerEvent<HTMLElement>, iptal: boolean) => {
    const s = surukleme.current;
    const k = kart.current;
    if (!s || s.id !== e.pointerId) return;
    surukleme.current = null;
    if (!s.basladi || !k) return;
    // Sürükleme bir düğmenin üstünde bittiyse o düğme çalışmasın
    tiklamaYut.current = true;
    setTimeout(() => (tiklamaYut.current = false), 60);

    const ozetBoyu = parseFloat(document.documentElement.style.getPropertyValue("--ik-ozet")) || 230;
    k.classList.remove("surukleniyor");
    k.getBoundingClientRect(); // geçiş bırakıldığı yerden başlasın
    k.style.removeProperty("bottom");
    if (iptal) return; // eski konumuna döner

    // Bırakınca elin hızıyla biraz daha gidecekmiş gibi hesapla
    const hiz = e.timeStamp - s.sonT > 80 ? 0 : s.hiz;
    const varis = s.acik - hiz * 150;
    const fark = varis - s.basAcik; // büyüme +
    if (varis < ozetBoyu * 0.6 || (!tam && fark < -GECIS)) kapat();
    else if (!tam && fark > GECIS) ac();
    else if (tam && fark < -GECIS) kucult();
  };

  const onTutamakTusu = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowUp") {
      e.preventDefault();
      ac();
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      if (tam) kucult();
      else kapat();
    }
  };

  return {
    tam,
    kucult,
    kapat,
    tutamak: { ref: tutamak, onClick: () => (tam ? kucult() : ac()), onKeyDown: onTutamakTusu },
    kart: {
      ref: kart,
      onPointerDown,
      onPointerMove,
      onPointerUp: (e: React.PointerEvent<HTMLElement>) => birak(e, false),
      onPointerCancel: (e: React.PointerEvent<HTMLElement>) => birak(e, true),
      onClickCapture: (e: React.MouseEvent) => {
        if (!tiklamaYut.current) return;
        e.preventDefault();
        e.stopPropagation();
      },
    },
  };
}
