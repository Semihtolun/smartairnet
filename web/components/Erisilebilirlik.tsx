"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type KeyboardEvent as TusOlayi, type ReactNode } from "react";
import { usePathname } from "next/navigation";
import {
  ANAHTAR,
  acikAyarlar,
  ayarDegistir,
  BOS_DURUM,
  durumDegistir,
  durumDinle,
  durumVarMi,
  durumYenile,
  etkin,
  guncelDurum,
  PROFILLER,
  profilAcik,
  profilDegistir,
  uygula,
  VARSAYILAN,
  YAZI_OLCEK,
  type Ayarlar,
  type Durum,
  type TemaSecimi,
} from "@/lib/erisilebilirlik";

/**
 * Erişilebilirlik düğmesi ve paneli (her sayfada, layout.tsx).
 *
 * Sağ kenardaki düğme (ya da Alt+A) paneli açar. "Hızlı Profiller" ihtiyaca
 * göre birkaç ayarı birlikte açar; "Özel Ayarlar" her birini tek tek
 * değiştirir. Ayarlar anında uygulanır ve bu tarayıcıda saklanır
 * (lib/erisilebilirlik.ts). Panel açıkken sayfa karartılmaz: değişikliğin
 * etkisi hemen görülsün.
 *
 * Panelin kendisi de erişilebilir: klavyeyle gezilir (Tab, ok tuşları),
 * Esc kapatır, odak panelin içinde kalır ve kapanınca düğmeye döner.
 */

type Sekme = "profil" | "ozel";
type SesDurumu = "yok" | "tr-yok" | "var";

// Ekran okuyucu bildirimleri için ayar adları ("Okuma şeridi açıldı")
const AYAR_ADI: Record<keyof Ayarlar, string> = {
  yazi: "Yazı boyutu",
  aralik: "Geniş aralık",
  okunakli: "Okunaklı yazı tipi",
  kontrast: "Yüksek kontrast",
  krem: "Krem zemin",
  tema: "Tema",
  baglanti: "Bağlantı vurgusu",
  imlec: "Büyük imleç",
  hareket: "Animasyonları durdurma",
  kilavuz: "Okuma şeridi",
  tiklama: "Kolay tıklama",
  ses: "Sesli okuma",
};
const TEMA_ADI: Record<TemaSecimi, string> = { auto: "otomatik", light: "açık", dark: "koyu" };

function bildirim<K extends keyof Ayarlar>(k: K, v: Ayarlar[K]): string {
  if (k === "yazi") return `Yazı boyutu yüzde ${Math.round((YAZI_OLCEK[v as number] ?? 1) * 100)}`;
  if (k === "tema") return `Tema ${TEMA_ADI[v as TemaSecimi]}`;
  return `${AYAR_ADI[k]} ${v ? "açıldı" : "kapatıldı"}`;
}

export default function Erisilebilirlik() {
  const [acik, setAcik] = useState(false);
  const [sekme, setSekme] = useState<Sekme>("profil");
  // Açık profiller + elle yapılan ayarlar; sayfaya uygulanan ayar bundan türetilir.
  // Üst menüdeki tema düğmesiyle (TemaDugmesi) ortak durum.
  const durum = useSyncExternalStore(durumDinle, guncelDurum, () => BOS_DURUM);
  const ayar = etkin(durum);
  const [ses, setSes] = useState<SesDurumu>("var");
  const dugme = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const kapatDugmesi = useRef<HTMLButtonElement>(null);

  // Ekran okuyucuya kısa bildirim ("DEHB profili açıldı"); panelin tamamı okunmaz
  const [duyuru, setDuyuru] = useState("");

  // ON_YUKLEME betiği kayıtlı durumu sayfa çizilmeden zaten uyguladı; burada
  // yeniden uygulamak, betik bir şeyi kaçırırsa onu düzeltir.
  useEffect(() => {
    uygula(etkin(guncelDurum()));
    // Başka sekmede değiştirilirse bu sekme de güncellensin
    const onStorage = (e: StorageEvent) => {
      if (e.key === ANAHTAR || e.key === null) durumYenile();
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  // Tarayıcıda Türkçe ses var mı (sesler geç yüklenebilir)
  useEffect(() => {
    if (!("speechSynthesis" in window)) return setSes("yok");
    const bak = () => {
      const sesler = window.speechSynthesis.getVoices();
      if (sesler.length === 0) return;
      setSes(sesler.some((v) => v.lang.toLowerCase().startsWith("tr")) ? "var" : "tr-yok");
    };
    bak();
    window.speechSynthesis.addEventListener("voiceschanged", bak);
    return () => window.speechSynthesis.removeEventListener("voiceschanged", bak);
  }, []);

  const degistir = useCallback((yeni: Durum, mesaj?: string) => {
    durumDegistir(yeni);
    // Aynı bildirim üst üste gelirse ekran okuyucu yeniden okusun diye sonuna boşluk eklenir
    if (mesaj) setDuyuru((eski) => (eski === mesaj ? `${mesaj}\u00a0` : mesaj));
  }, []);

  const set = <K extends keyof Ayarlar>(k: K, v: Ayarlar[K]) => degistir(ayarDegistir(durum, k, v), bildirim(k, v));

  const kapat = useCallback(() => {
    setAcik(false);
    dugme.current?.focus();
  }, []);

  // Alt+A her sayfada paneli açar/kapatır
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.altKey && !e.ctrlKey && !e.metaKey && e.code === "KeyA") {
        e.preventDefault();
        setAcik((v) => {
          if (v) dugme.current?.focus();
          return !v;
        });
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // Açılınca odağı panele al; Esc ile kapat
  useEffect(() => {
    if (!acik) return;
    kapatDugmesi.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") kapat();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [acik, kapat]);

  // Odak panelin içinde dolaşsın (Tab / Shift+Tab)
  const odakTuzagi = (e: TusOlayi<HTMLDivElement>) => {
    if (e.key !== "Tab" || !panel.current) return;
    const ogeler = panel.current.querySelectorAll<HTMLElement>(
      'button:not([disabled]), [href], [tabindex]:not([tabindex="-1"])'
    );
    if (ogeler.length === 0) return;
    const ilk = ogeler[0];
    const son = ogeler[ogeler.length - 1];
    if (e.shiftKey && document.activeElement === ilk) {
      e.preventDefault();
      son.focus();
    } else if (!e.shiftKey && document.activeElement === son) {
      e.preventDefault();
      ilk.focus();
    }
  };

  // Sekmeler arasında ok tuşlarıyla geçiş
  const sekmeTusu = (e: TusOlayi<HTMLDivElement>) => {
    if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
    e.preventDefault();
    const yeni: Sekme = sekme === "profil" ? "ozel" : "profil";
    setSekme(yeni);
    panel.current?.querySelector<HTMLButtonElement>(`#a11y-sekme-${yeni}`)?.focus();
  };

  const aciklar = acikAyarlar(ayar);
  const acikProfiller = PROFILLER.filter((p) => profilAcik(p, durum)).map((p) => p.ad);
  const sesAciklama =
    ses === "yok"
      ? "Bu tarayıcı sesli okumayı desteklemiyor"
      : ses === "tr-yok"
        ? "Bu cihazda Türkçe ses yok; okuma başka bir sesle yapılır"
        : "Paragrafa tıklayın ya da metni seçip Alt+O'ya basın";

  return (
    <>
      <button
        ref={dugme}
        type="button"
        className={aciklar.length ? "a11y-dugme etkin" : "a11y-dugme"}
        aria-label={`Erişilebilirlik ayarları${aciklar.length ? ` (${aciklar.length} ayar açık)` : ""}. Kısayol: Alt+A`}
        aria-haspopup="dialog"
        aria-expanded={acik}
        aria-controls="a11y-panel"
        title="Erişilebilirlik (Alt+A)"
        onClick={() => setAcik((v) => !v)}
      >
        <IkonErisim size={26} />
        {aciklar.length > 0 && (
          <span className="a11y-sayac" aria-hidden="true">
            {aciklar.length}
          </span>
        )}
      </button>

      {/* Ekran okuyucu bildirimi (görünmez) */}
      <div className="sr-only" role="status" aria-live="polite">
        {duyuru}
      </div>

      {/* Karartmasız örtü: dışarı tıklayınca panel kapanır, sayfa görünür kalır */}
      {acik && <div className="a11y-perde" onClick={kapat} aria-hidden="true" />}

      {acik && (
        <div
          ref={panel}
          id="a11y-panel"
          className="a11y-panel"
          role="dialog"
          aria-modal="true"
          aria-labelledby="a11y-baslik"
          onKeyDown={odakTuzagi}
        >
          <header className="a11y-ust">
            <h2 id="a11y-baslik">
              <IkonErisim size={24} />
              Erişilebilirlik
            </h2>
            <button
              ref={kapatDugmesi}
              type="button"
              className="a11y-kapat"
              onClick={kapat}
              aria-label="Paneli kapat"
              title="Kapat (Esc)"
            >
              <IkonCarpi />
            </button>
          </header>

          {/* Açık ayarlar: ne değiştiği her an görünsün, tek tıkla kapatılsın */}
          <div className="a11y-ozet">
            {aciklar.length === 0 ? (
              <p>Varsayılan görünüm. Bir profil ya da ayar seçin; değişiklik hemen uygulanır.</p>
            ) : (
              <>
                <p>
                  {acikProfiller.length > 0 && (
                    <>
                      <b>Profil: {acikProfiller.join(", ")}.</b>{" "}
                    </>
                  )}
                  <b>{aciklar.length} ayar açık.</b> Kapatmak için üzerine tıklayın.
                </p>
                <ul>
                  {aciklar.map((a) => (
                    <li key={a.anahtar}>
                      <button
                        type="button"
                        className="a11y-cip"
                        onClick={() => set(a.anahtar, VARSAYILAN[a.anahtar])}
                        aria-label={`${a.ad} ayarını kapat`}
                      >
                        {a.ad}
                        <IkonCarpi size={14} />
                      </button>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </div>

          <div className="a11y-sekmeler" role="tablist" aria-label="Ayar türü" onKeyDown={sekmeTusu}>
            {(
              [
                ["profil", "Hızlı Profiller"],
                ["ozel", "Özel Ayarlar"],
              ] as const
            ).map(([id, ad]) => (
              <button
                key={id}
                id={`a11y-sekme-${id}`}
                type="button"
                role="tab"
                aria-selected={sekme === id}
                aria-controls={`a11y-bolum-${id}`}
                tabIndex={sekme === id ? 0 : -1}
                className={sekme === id ? "secili" : ""}
                onClick={() => setSekme(id)}
              >
                {ad}
              </button>
            ))}
          </div>

          <div className="a11y-govde">
            {sekme === "profil" ? (
              <div id="a11y-bolum-profil" role="tabpanel" aria-labelledby="a11y-sekme-profil">
                <div className="a11y-profiller">
                  {PROFILLER.map((p) => {
                    const on = profilAcik(p, durum);
                    const Ikon = PROFIL_IKON[p.id];
                    return (
                      <button
                        key={p.id}
                        type="button"
                        className={on ? "a11y-profil acik" : "a11y-profil"}
                        aria-pressed={on}
                        onClick={() => degistir(profilDegistir(p, durum), `${p.ad} profili ${on ? "kapatıldı" : "açıldı"}`)}
                      >
                        <span className="a11y-profil-ikon">
                          <Ikon />
                        </span>
                        <span className="a11y-profil-ad">{p.ad}</span>
                        <span className="a11y-profil-aciklama">{p.aciklama}</span>
                        <span className="a11y-profil-durum" aria-hidden="true">
                          {on ? (
                            <>
                              <IkonTik /> Açık
                            </>
                          ) : (
                            "Aç"
                          )}
                        </span>
                      </button>
                    );
                  })}
                </div>
                <p className="a11y-not">
                  Birden fazla profili birlikte açabilirsiniz. İnce ayar için <b>Özel Ayarlar</b> sekmesine geçin.
                </p>

                {/* Her profilin neden bu ayarları açtığı ve dayandığı yönerge */}
                <details className="a11y-dayanak">
                  <summary>Profillerin tıbbi ve teknik dayanağı</summary>
                  <dl>
                    {PROFILLER.map((p) => (
                      <div key={p.id}>
                        <dt>{p.ad}</dt>
                        <dd>
                          {p.gerekce}
                          <span className="a11y-kaynak">Kaynak: {p.kaynak}</span>
                        </dd>
                      </div>
                    ))}
                  </dl>
                  <p className="a11y-uyari">
                    Bu ayarlar tanı ya da tedavi yerine geçmez; ekranı okumayı kolaylaştırmak içindir. Kaynaklar: W3C
                    WCAG 2.2; İngiliz Disleksi Derneği (BDA) Dyslexia Style Guide; RNIB Clear Print; W3C bilişsel
                    erişilebilirlik (COGA) ve yaşlı kullanıcılar (WAI-Age) yönergeleri.
                  </p>
                </details>
              </div>
            ) : (
              <div id="a11y-bolum-ozel" role="tabpanel" aria-labelledby="a11y-sekme-ozel" className="a11y-ozel">
                <Grup baslik="Yazı ve okuma">
                  <div className="a11y-satir a11y-satir-dikey">
                    <div className="a11y-satir-ad" id="a11y-yazi-ad">
                      Yazı boyutu
                    </div>
                    <div className="a11y-boyutlar" role="group" aria-labelledby="a11y-yazi-ad">
                      {YAZI_OLCEK.map((o, i) => (
                        <button
                          key={o}
                          type="button"
                          aria-pressed={ayar.yazi === i}
                          aria-label={`Yazı boyutu yüzde ${Math.round(o * 100)}`}
                          className={ayar.yazi === i ? "secili" : ""}
                          onClick={() => set("yazi", i)}
                        >
                          <span style={{ fontSize: `${0.8 + i * 0.2}em` }} aria-hidden="true">
                            A
                          </span>
                          <small aria-hidden="true">%{Math.round(o * 100)}</small>
                        </button>
                      ))}
                    </div>
                    <div className="a11y-satir-aciklama">%200'e kadar büyütülebilir (WCAG 1.4.4).</div>
                  </div>
                  <Anahtar ad="Okunaklı yazı tipi" aciklama="Tırnaksız Verdana; italik kaldırılır, metin sola yaslanır" acik={ayar.okunakli} onChange={(v) => set("okunakli", v)} />
                  <Anahtar ad="Geniş aralık" aciklama="Satır 1,8; harf 0,12; sözcük 0,16 em (WCAG 1.4.12)" acik={ayar.aralik} onChange={(v) => set("aralik", v)} />
                  <Anahtar ad="Okuma şeridi" aciklama="Fareyi ya da klavye odağını izler, dışını karartır" acik={ayar.kilavuz} onChange={(v) => set("kilavuz", v)} />
                  <Anahtar
                    ad="Sesli okuma"
                    aciklama={sesAciklama}
                    acik={ayar.ses}
                    devreDisi={ses === "yok"}
                    onChange={(v) => set("ses", v)}
                  />
                </Grup>

                <Grup baslik="Renk ve görünüm">
                  <div className="a11y-satir a11y-satir-dikey">
                    <div className="a11y-satir-ad" id="a11y-tema-ad">
                      Tema
                    </div>
                    <div className="a11y-secim" role="group" aria-labelledby="a11y-tema-ad">
                      {(
                        [
                          ["auto", "Otomatik"],
                          ["light", "Açık"],
                          ["dark", "Koyu"],
                        ] as [TemaSecimi, string][]
                      ).map(([v, ad]) => (
                        <button
                          key={v}
                          type="button"
                          aria-pressed={ayar.tema === v}
                          className={ayar.tema === v ? "secili" : ""}
                          onClick={() => set("tema", v)}
                        >
                          {ad}
                        </button>
                      ))}
                    </div>
                    <div className="a11y-satir-aciklama">Otomatik, cihazınızın ayarını izler. Koyu tema parlamayı azaltır.</div>
                  </div>
                  <Anahtar ad="Yüksek kontrast" aciklama="Yazı ile zemin arasında en az 7:1 kontrast (WCAG AAA)" acik={ayar.kontrast} onChange={(v) => set("kontrast", v)} />
                  <Anahtar
                    ad="Krem zemin"
                    aciklama={ayar.tema === "dark" ? "Yalnızca açık temada geçerli" : "Beyaz zeminin parlamasını azaltır (BDA)"}
                    acik={ayar.krem}
                    onChange={(v) => set("krem", v)}
                  />
                  <Anahtar ad="Bağlantıları vurgula" aciklama="Tüm bağlantıların altını çizer" acik={ayar.baglanti} onChange={(v) => set("baglanti", v)} />
                </Grup>

                <Grup baslik="Gezinme ve hareket">
                  <Anahtar ad="Büyük imleç" aciklama="Fare imlecini büyütür" acik={ayar.imlec} onChange={(v) => set("imlec", v)} />
                  <Anahtar ad="Kolay tıklama" aciklama="En az 44×44 px düğmeler, kalın odak çerçevesi" acik={ayar.tiklama} onChange={(v) => set("tiklama", v)} />
                  <Anahtar ad="Animasyonları durdur" aciklama="Hareketli zemini ve harita uçuşlarını durdurur" acik={ayar.hareket} onChange={(v) => set("hareket", v)} />
                </Grup>
              </div>
            )}
          </div>

          <footer className="a11y-alt">
            <div className="a11y-alt-dugmeler">
              <button type="button" className="a11y-sifirla" onClick={() => degistir(BOS_DURUM, "Tüm erişilebilirlik ayarları sıfırlandı")} disabled={!durumVarMi(durum)}>
                <IkonSifirla />
                Tümünü sıfırla
              </button>
              <button type="button" className="a11y-tamam" onClick={kapat}>
                Tamam
              </button>
            </div>
            <p>
              Kısayol: <kbd>Alt</kbd> + <kbd>A</kbd> · Ayarlar bu tarayıcıda saklanır.
            </p>
          </footer>
        </div>
      )}

      {ayar.kilavuz && <OkumaSeridi />}
      {ayar.ses && ses !== "yok" && <SesliOkuma />}
    </>
  );
}

function Grup({ baslik, children }: { baslik: string; children: ReactNode }) {
  return (
    <section className="a11y-grup" aria-label={baslik}>
      <h3>{baslik}</h3>
      {children}
    </section>
  );
}

function Anahtar({
  ad,
  aciklama,
  acik,
  devreDisi,
  onChange,
}: {
  ad: string;
  aciklama: string;
  acik: boolean;
  devreDisi?: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={acik}
      disabled={devreDisi}
      className="a11y-satir a11y-anahtar"
      onClick={() => onChange(!acik)}
    >
      <span>
        <span className="a11y-satir-ad">{ad}</span>
        <span className="a11y-satir-aciklama">{aciklama}</span>
      </span>
      <span className="a11y-kaydirac" aria-hidden="true">
        <span />
      </span>
    </button>
  );
}

/**
 * Okuma şeridi: fareyi, dokunuşu ya da klavye odağını (Tab ile gezerken)
 * izleyen açık bant; şeridin dışı kararır.
 */
function OkumaSeridi() {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const yerlestir = (y: number) => {
      if (ref.current) ref.current.style.transform = `translateY(${Math.round(y)}px)`;
    };
    const fare = (e: PointerEvent) => yerlestir(e.clientY);
    const odak = (e: FocusEvent) => {
      const el = e.target as HTMLElement | null;
      if (!el?.getBoundingClientRect || el.closest(".a11y-panel")) return;
      const r = el.getBoundingClientRect();
      yerlestir(r.top + r.height / 2);
    };
    window.addEventListener("pointermove", fare, { passive: true });
    window.addEventListener("pointerdown", fare, { passive: true });
    document.addEventListener("focusin", odak);
    return () => {
      window.removeEventListener("pointermove", fare);
      window.removeEventListener("pointerdown", fare);
      document.removeEventListener("focusin", odak);
    };
  }, []);
  return <div ref={ref} className="a11y-serit" aria-hidden="true" style={{ transform: "translateY(50vh)" }} />;
}

// Tıklanınca okunacak metin öğeleri; bağlantı, düğme, harita gibi etkileşimli öğeler hariç
const OKUNUR = "p, h1, h2, h3, h4, li, td, th, dt, dd, figcaption, blockquote, .sa-tip, .legend";
const OKUNMAZ =
  'a, button, input, select, textarea, label, summary, [role="button"], [role="tab"], [role="switch"], .a11y-panel, .a11y-durdur, canvas';

/**
 * Metni cümlelere böler (uzun cümleyi ~220 karakterde keser). Chrome, tek
 * parçada uzun metni yaklaşık 15 saniyede kesebiliyor; kısa parçalar
 * art arda sıraya konur.
 */
function parcala(metin: string): string[] {
  const cumleler = metin.match(/[^.!?…]+[.!?…]*/g) ?? [metin];
  const sonuc: string[] = [];
  for (const c of cumleler) {
    let s = c.trim();
    while (s.length > 220) {
      const bosluk = s.lastIndexOf(" ", 220);
      const kes = bosluk > 80 ? bosluk : 220;
      sonuc.push(s.slice(0, kes));
      s = s.slice(kes).trim();
    }
    if (s) sonuc.push(s);
  }
  return sonuc;
}

/**
 * Sesli okuma: açıkken tıklanan paragraf (ya da seçili metin) tarayıcının
 * Türkçe sesiyle okunur. Klavyeyle: metni seçip ya da bir öğeye odaklanıp
 * Alt+O. Okunan öğe vurgulanır; ekranın altında "Okumayı durdur" çıkar.
 * Başka sayfaya geçilince okuma durur.
 */
function SesliOkuma() {
  const [okuyor, setOkuyor] = useState(false);
  const okunan = useRef<HTMLElement | null>(null);
  // Her yeni okuma bir öncekinin geç gelen olaylarını geçersiz kılar
  const oturum = useRef(0);
  const yol = usePathname();

  const bitir = useCallback(() => {
    okunan.current?.classList.remove("a11y-okunuyor");
    okunan.current = null;
    setOkuyor(false);
  }, []);

  const durdur = useCallback(() => {
    oturum.current++;
    window.speechSynthesis.cancel();
    bitir();
  }, [bitir]);

  const seslendir = useCallback(
    (metin: string, el: HTMLElement | null) => {
      const parcalar = parcala(metin.replace(/\s+/g, " ").trim().slice(0, 6000));
      if (parcalar.length === 0) return;
      durdur();
      const bu = oturum.current;
      const synth = window.speechSynthesis;
      const tr = synth.getVoices().find((v) => v.lang.toLowerCase().startsWith("tr"));
      parcalar.forEach((p, i) => {
        const soz = new SpeechSynthesisUtterance(p);
        soz.lang = "tr-TR";
        if (tr) soz.voice = tr;
        soz.rate = 0.95;
        if (i === parcalar.length - 1) {
          soz.onend = () => {
            if (oturum.current === bu) bitir();
          };
        }
        soz.onerror = (e) => {
          if (oturum.current === bu && e.error !== "interrupted" && e.error !== "canceled") bitir();
        };
        synth.speak(soz);
      });
      if (el) {
        el.classList.add("a11y-okunuyor");
        okunan.current = el;
      }
      setOkuyor(true);
    },
    [durdur, bitir]
  );

  // Başka sayfaya geçilince eski sayfanın okunması dursun
  useEffect(() => durdur, [yol, durdur]);

  useEffect(() => {
    const secili = () => window.getSelection()?.toString().trim() ?? "";

    const tikla = (e: MouseEvent) => {
      const hedef = e.target as HTMLElement | null;
      if (!hedef || hedef.closest(OKUNMAZ)) return;
      // Fareyle metin seçildiyse seçili kısmı oku
      const s = secili();
      if (s.length > 1) return seslendir(s, null);
      const el = hedef.closest<HTMLElement>(OKUNUR);
      if (el) seslendir(el.innerText, el);
    };

    // Alt+O: seçili metni, yoksa odaktaki öğeyi oku (klavye kullanıcıları için)
    const tus = (e: KeyboardEvent) => {
      if (!e.altKey || e.ctrlKey || e.metaKey || e.code !== "KeyO") return;
      e.preventDefault();
      const s = secili();
      if (s) return seslendir(s, null);
      const el = document.activeElement as HTMLElement | null;
      if (!el || el === document.body) return;
      const metin = el.getAttribute("aria-label") || el.innerText;
      if (metin) seslendir(metin, el);
    };

    document.addEventListener("click", tikla);
    window.addEventListener("keydown", tus);
    return () => {
      document.removeEventListener("click", tikla);
      window.removeEventListener("keydown", tus);
      oturum.current++;
      window.speechSynthesis.cancel();
      bitir();
    };
  }, [seslendir, bitir]);

  if (!okuyor) return null;
  return (
    <button type="button" className="a11y-durdur" onClick={durdur}>
      <IkonDur /> Okumayı durdur
    </button>
  );
}

// --- Simgeler (currentColor ile çizilir) --------------------------------------

type P = { size?: number };

function Svg({ size = 26, children }: P & { children: ReactNode }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.9"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {children}
    </svg>
  );
}

function IkonErisim({ size }: P) {
  return (
    <Svg size={size}>
      <circle cx="12" cy="12" r="10" />
      <circle cx="12" cy="6.8" r="1.4" fill="currentColor" stroke="none" />
      <path d="M7 9.6l5 1.1 5-1.1" />
      <path d="M12 10.7v3.8M12 14.5l-2.6 4.2M12 14.5l2.6 4.2" />
    </Svg>
  );
}

const IkonCarpi = ({ size = 20 }: P) => (
  <Svg size={size}>
    <path d="M6 6l12 12M18 6 6 18" />
  </Svg>
);

const IkonTik = () => (
  <Svg size={14}>
    <path d="M5 12.5l4.5 4.5L19 7.5" />
  </Svg>
);

const IkonSifirla = () => (
  <Svg size={18}>
    <path d="M3.5 12a8.5 8.5 0 1 0 2.6-6.1L3.5 8.5" />
    <path d="M3.5 3.5v5h5" />
  </Svg>
);

const IkonDur = () => (
  <Svg size={18}>
    <rect x="6" y="6" width="12" height="12" rx="2" fill="currentColor" />
  </Svg>
);

const PROFIL_IKON: Record<string, () => JSX.Element> = {
  // Göz ve büyüteç
  "az-goren": () => (
    <Svg>
      <path d="M2 11s3.4-6 9-6 9 6 9 6" />
      <path d="M2 11s3.4 6 9 6" />
      <circle cx="11" cy="11" r="2.6" />
      <circle cx="17.5" cy="17.5" r="2.6" />
      <path d="M19.4 19.4 22 22" />
    </Svg>
  ),
  // Açık kitap
  disleksi: () => (
    <Svg>
      <path d="M2.5 5h6a3.5 3.5 0 0 1 3.5 3.5V20a2.5 2.5 0 0 0-2.5-2.5h-7Z" />
      <path d="M21.5 5h-6A3.5 3.5 0 0 0 12 8.5V20a2.5 2.5 0 0 1 2.5-2.5h7Z" />
    </Svg>
  ),
  // Hedef: odak
  dehb: () => (
    <Svg>
      <circle cx="12" cy="12" r="9" />
      <circle cx="12" cy="12" r="5" />
      <circle cx="12" cy="12" r="1.2" fill="currentColor" stroke="none" />
    </Svg>
  ),
  // Yıldırım
  epilepsi: () => (
    <Svg>
      <path d="M13 2 4.5 13.5H11L10 22l8.5-11.5H12Z" />
    </Svg>
  ),
  // Yarısı dolu damla
  renk: () => (
    <Svg>
      <path d="M12 2.8s6.5 7 6.5 11.7a6.5 6.5 0 0 1-13 0C5.5 9.8 12 2.8 12 2.8Z" />
      <path d="M12 2.8V21a6.5 6.5 0 0 1-6.5-6.5C5.5 9.8 12 2.8 12 2.8Z" fill="currentColor" />
    </Svg>
  ),
  // Güneş: parlama
  katarakt: () => (
    <Svg>
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2v2.5M12 19.5V22M2 12h2.5M19.5 12H22M4.9 4.9l1.8 1.8M17.3 17.3l1.8 1.8M4.9 19.1l1.8-1.8M17.3 6.7l1.8-1.8" />
    </Svg>
  ),
  // Bastonlu kişi
  yasli: () => (
    <Svg>
      <circle cx="10" cy="4.2" r="1.7" />
      <path d="M10 7.5v6l-2.5 7.5M10 13.5l3 7.5M10 9.5l4.5 2" />
      <path d="M16.5 11.5V22" />
    </Svg>
  ),
  // El
  motor: () => (
    <Svg>
      <path d="M8 13V5.5a1.5 1.5 0 0 1 3 0V11" />
      <path d="M11 10.5V4a1.5 1.5 0 0 1 3 0v6.5" />
      <path d="M14 10.5V5.5a1.5 1.5 0 0 1 3 0v5" />
      <path d="M17 10.5V8.5a1.5 1.5 0 0 1 3 0V14a8 8 0 0 1-8 8h-.5a7 7 0 0 1-5.6-2.8L3.3 15.7a1.6 1.6 0 0 1 2.4-2L8 16" />
    </Svg>
  ),
};
