"use client";

import { useEffect, useLayoutEffect, useRef } from "react";
import { saatAdi, type useSon24 } from "@/lib/son24";

/**
 * Haritanın altındaki "Son 24 saat" çubuğu. Durumu lib/son24.ts tutar.
 *
 * - Çubuğun son konumu "Şimdi"dir (canlı veri); öncekiler geçmiş saatler.
 * - Klavye: ← → bir saat, Home/End ilk saat/şimdi (tarayıcının kendi çubuğu),
 *   Boşluk oynatır/duraklatır.
 * - Hareketi azalt açıkken oynat düğmesi "Sonraki saat" olur; her basışta bir
 *   saat ilerler, hiçbir şey kendiliğinden oynamaz.
 */
export default function ZamanCubugu({
  z,
  kayitli,
  toplandi,
}: {
  z: ReturnType<typeof useSon24>;
  /** Seçili saatte, seçili katmanda kaydı olan il sayısı (şimdi: null). */
  kayitli: number | null;
  /** O saatteki verinin toplanma zamanı ve türü: "18.45 ölçümü". */
  toplandi?: string;
}) {
  const kok = useRef<HTMLDivElement>(null);
  const oynat = useRef<HTMLButtonElement>(null);
  const son = z.saatler.length; // "Şimdi"nin çubuktaki yeri
  const gecmis = z.secim !== null ? z.saatler[z.secim] : null;
  const ad = gecmis ? saatAdi(gecmis.ts) : "Şimdi";

  // Masaüstünde harita ve lejant çubuğun üstüne çekilir (globals.css, --zc)
  useLayoutEffect(() => {
    const el = kok.current;
    const alan = el?.parentElement;
    if (!el || !alan) return;
    const olc = () => alan.style.setProperty("--zc", `${el.offsetHeight + 8}px`);
    olc();
    const g = new ResizeObserver(olc);
    g.observe(el);
    return () => {
      g.disconnect();
      alan.style.removeProperty("--zc");
    };
  }, []);

  // Açan düğme gizlendi: odak çubukta sürsün
  useEffect(() => {
    if (z.durum === "hazir") oynat.current?.focus({ preventScroll: true });
  }, [z.durum]);

  const bosMu = z.durum === "hazir" && son === 0;

  return (
    <div
      ref={kok}
      className={gecmis ? "zaman-cubugu gecmiste" : "zaman-cubugu"}
      role="group"
      aria-label="Son 24 saat"
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          e.stopPropagation();
          z.kapat();
        }
      }}
    >
      {z.durum === "hazir" && !bosMu ? (
        <>
          <button ref={oynat} type="button" className="zc-oynat" onClick={z.oynat}>
            <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true">
              {z.azalt ? (
                <path d="M5 4.5v15l10-7.500zM17 4.500h3v15h-3z" fill="currentColor" />
              ) : z.oynuyor ? (
                <path d="M6 4.500h4v15H6zM14 4.500h4v15h-4z" fill="currentColor" />
              ) : (
                <path d="M7 4v16l13-8z" fill="currentColor" />
              )}
            </svg>
            <span>{z.azalt ? "Sonraki saat" : z.oynuyor ? "Duraklat" : "Oynat"}</span>
          </button>
          <div className="zc-saat">
            <b>{ad}</b>
            <span>
              {!gecmis
                ? "Canlı veri"
                : kayitli
                  ? `${kayitli} ilde kayıt${toplandi ? `, ${toplandi}` : ""}`
                  : "Bu saatte kayıt yok"}
            </span>
          </div>
          <div className="zc-kaydirac">
            <input
              type="range"
              min={0}
              max={son}
              step={1}
              value={z.secim ?? son}
              aria-label="Gösterilen saat"
              aria-valuetext={gecmis ? `${ad}, geçmiş${kayitli ? "" : ", kayıt yok"}` : "Şimdi, canlı veri"}
              style={{ "--dolu": `${((z.secim ?? son) / son) * 100}%` } as React.CSSProperties}
              onChange={(e) => {
                const i = Number(e.target.value);
                z.sec(i >= son ? null : i);
              }}
              onKeyDown={(e) => {
                if (e.key === " ") {
                  e.preventDefault();
                  z.oynat();
                }
              }}
            />
            <div className="zc-uclar" aria-hidden="true">
              <span>{saatAdi(z.saatler[0].ts)}</span>
              <span>Şimdi</span>
            </div>
          </div>
          <button type="button" className="zc-simdi" onClick={z.simdi} disabled={!gecmis}>
            Şimdi
          </button>
        </>
      ) : (
        <p className="zc-ileti" role="status">
          {z.durum === "hata" ? (
            <>
              Geçmiş veri alınamadı.{" "}
              <button type="button" className="zc-simdi" onClick={z.yukle}>
                Yeniden dene
              </button>
            </>
          ) : bosMu ? (
            "Son 24 saatte kayıt bulunamadı."
          ) : (
            "Son 24 saat yükleniyor…"
          )}
        </p>
      )}
      <button type="button" className="zc-kapat" onClick={z.kapat} aria-label="Son 24 saat çubuğunu kapat">
        <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true">
          <path d="M6 6l12 12M18 6 6 18" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
        </svg>
      </button>
    </div>
  );
}
