"use client";

import { useId, useMemo, useRef, useState } from "react";

/**
 * Harita sayfasındaki il arama kutusu (WAI-ARIA 1.2 combobox + listbox).
 *
 * - Ad ya da plaka koduyla arar; büyük/küçük harf ve Türkçe karakter fark
 *   etmez ("ISTANBUL", "sanliurfa", "mus", "61").
 * - Klavye: ↓/↑ seçenekler arasında gezer, Enter seçer (vurgulu yoksa ilk
 *   eşleşmeyi), Escape listeyi kapatır, ikinci Escape kutuyu temizler.
 * - Seçim `onSelect(plaka)` ile bildirilir; harita ve il kartı çağıranda.
 */

type Il = { plate: number; name: string };

const EN_FAZLA = 8;

/**
 * Karşılaştırma için sadeleştirir: Türkçe küçük harf (I → ı, İ → i), ı → i,
 * sonra aksanlar atılır (ç → c, ğ → g, ö → o, ş → s, ü → u, â → a).
 * Türkçe harflerde uzunluk değişmez; eşleşen kısmı vurgularken bu kullanılır.
 */
export function sadelestir(s: string): string {
  return s
    .normalize("NFC")
    .toLocaleLowerCase("tr")
    .replace(/ı/g, "i")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim();
}

type Sonuc = { il: Il; bas: number; uzunluk: number };

function ara(iller: Il[], sorgu: string): Sonuc[] {
  const q = sadelestir(sorgu);
  if (!q) return [];

  // Plaka: "61" → 61 önce, sonra 61 ile başlayanlar (tek hane: "6" → 6, 60–69)
  if (/^\d{1,2}$/.test(q)) {
    const n = Number(q);
    return iller
      .filter((il) => String(il.plate).startsWith(String(n)) || String(il.plate).padStart(2, "0") === q)
      .sort((a, b) => Number(b.plate === n) - Number(a.plate === n) || a.plate - b.plate)
      .slice(0, EN_FAZLA)
      .map((il) => ({ il, bas: -1, uzunluk: 0 }));
  }

  const basta: Sonuc[] = [];
  const icinde: Sonuc[] = [];
  for (const il of iller) {
    const ad = sadelestir(il.name);
    const i = ad.indexOf(q);
    if (i === 0) basta.push({ il, bas: 0, uzunluk: q.length });
    else if (i > 0) icinde.push({ il, bas: i, uzunluk: q.length });
  }
  const sirala = (a: Sonuc, b: Sonuc) => a.il.name.localeCompare(b.il.name, "tr");
  return [...basta.sort(sirala), ...icinde.sort(sirala)].slice(0, EN_FAZLA);
}

/** Eşleşen kısmı kalın yazar; sadeleştirme uzunluğu değiştirdiyse yazmaz. */
function Vurgu({ ad, bas, uzunluk }: { ad: string; bas: number; uzunluk: number }) {
  if (bas < 0 || uzunluk === 0 || sadelestir(ad).length !== ad.length) return <>{ad}</>;
  return (
    <>
      {ad.slice(0, bas)}
      <b>{ad.slice(bas, bas + uzunluk)}</b>
      {ad.slice(bas + uzunluk)}
    </>
  );
}

export default function IlArama({ iller, onSelect }: { iller: Il[]; onSelect: (plate: number) => void }) {
  const kimlik = useId();
  const listeId = `${kimlik}-liste`;
  const girdi = useRef<HTMLInputElement>(null);
  const [sorgu, setSorgu] = useState("");
  const [acik, setAcik] = useState(false);
  const [etkin, setEtkin] = useState(-1);

  const sonuclar = useMemo(() => ara(iller, sorgu), [iller, sorgu]);
  const dolu = sorgu.trim().length > 0;
  const listeGorunur = acik && dolu && sonuclar.length > 0;
  const bulunamadi = acik && dolu && sonuclar.length === 0;

  const sec = (il: Il) => {
    setSorgu("");
    setAcik(false);
    setEtkin(-1);
    onSelect(il.plate);
  };

  const tus = (e: React.KeyboardEvent<HTMLInputElement>) => {
    switch (e.key) {
      case "ArrowDown":
        e.preventDefault();
        if (!dolu) return;
        setAcik(true);
        if (sonuclar.length) setEtkin((i) => (i + 1) % sonuclar.length);
        break;
      case "ArrowUp":
        e.preventDefault();
        if (!dolu) return;
        setAcik(true);
        if (sonuclar.length) setEtkin((i) => (i <= 0 ? sonuclar.length - 1 : i - 1));
        break;
      case "Enter": {
        // Liste açıkken: vurgulu seçenek, yoksa ilk eşleşme ("61" + Enter → Trabzon)
        const il = sonuclar[etkin >= 0 ? etkin : 0]?.il;
        if (il && listeGorunur) {
          e.preventDefault();
          sec(il);
        }
        break;
      }
      case "Escape":
        // Sayfadaki başka Escape dinleyicileri (il kartı) tetiklenmesin
        if (acik && dolu) {
          e.preventDefault();
          e.stopPropagation();
          setAcik(false);
          setEtkin(-1);
        } else if (sorgu) {
          e.preventDefault();
          e.stopPropagation();
          setSorgu("");
        }
        break;
      case "Tab":
        setAcik(false);
        break;
    }
  };

  const durum = !dolu
    ? ""
    : sonuclar.length === 0
      ? "İl bulunamadı"
      : `${sonuclar.length} il bulundu. Seçmek için aşağı ok ve Enter.`;

  return (
    <div className="il-arama">
      <label htmlFor={`${kimlik}-girdi`} className="sr-only">
        İl ara
      </label>
      <div className="ia-kutu">
        <svg className="ia-ikon" width="16" height="16" viewBox="0 0 24 24" aria-hidden="true">
          <circle cx="11" cy="11" r="6.5" fill="none" stroke="currentColor" strokeWidth="2" />
          <path d="m16 16 4.5 4.5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
        </svg>
        <input
          ref={girdi}
          id={`${kimlik}-girdi`}
          type="text"
          role="combobox"
          aria-expanded={listeGorunur}
          aria-controls={listeId}
          aria-autocomplete="list"
          aria-activedescendant={listeGorunur && etkin >= 0 ? `${kimlik}-s${etkin}` : undefined}
          aria-describedby={`${kimlik}-ipucu`}
          placeholder="İl adı ya da plaka"
          autoComplete="off"
          autoCorrect="off"
          autoCapitalize="off"
          spellCheck={false}
          enterKeyHint="search"
          value={sorgu}
          onChange={(e) => {
            setSorgu(e.target.value);
            setAcik(true);
            setEtkin(-1);
          }}
          onFocus={() => setAcik(true)}
          onBlur={() => setAcik(false)}
          onKeyDown={tus}
        />
        {sorgu && (
          <button
            type="button"
            className="ia-temizle"
            aria-label="Aramayı temizle"
            // Odak kutuda kalsın
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => {
              setSorgu("");
              setEtkin(-1);
              girdi.current?.focus();
            }}
          >
            <svg width="14" height="14" viewBox="0 0 24 24" aria-hidden="true">
              <path d="M6 6l12 12M18 6 6 18" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
            </svg>
          </button>
        )}
      </div>
      <span id={`${kimlik}-ipucu`} className="sr-only">
        Yazdıkça eşleşen iller listelenir; seçince harita o ile gider ve bilgi kartı açılır.
      </span>

      <ul id={listeId} role="listbox" aria-label="Eşleşen iller" className="ia-liste" hidden={!listeGorunur}>
        {listeGorunur &&
          sonuclar.map((s, i) => (
            <li
              key={s.il.plate}
              id={`${kimlik}-s${i}`}
              role="option"
              aria-selected={i === etkin}
              className={i === etkin ? "etkin" : undefined}
              // Tıklama bitmeden kutu odağı kaybedip listeyi kapatmasın
              onMouseDown={(e) => e.preventDefault()}
              onMouseMove={() => i !== etkin && setEtkin(i)}
              onClick={() => sec(s.il)}
            >
              <span className="ia-plaka" aria-hidden="true">
                {String(s.il.plate).padStart(2, "0")}
              </span>
              <span className="ia-ad">
                <Vurgu ad={s.il.name} bas={s.bas} uzunluk={s.uzunluk} />
              </span>
              <span className="sr-only">, plaka {s.il.plate}</span>
            </li>
          ))}
      </ul>
      {bulunamadi && <p className="ia-bos">İl bulunamadı</p>}

      <span role="status" aria-live="polite" className="sr-only">
        {acik ? durum : ""}
      </span>
    </div>
  );
}
