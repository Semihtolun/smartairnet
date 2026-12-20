/**
 * Erişilebilirlik ayarları: durum, profiller, kayıt ve uygulama.
 *
 * Ayarlar <html> öğesine sınıf (a11y-*), --a11y-olcek değişkeni ve
 * data-theme olarak uygulanır; görünüm app/erisilebilirlik.css içindedir.
 * Tarayıcının localStorage'ında saklanır (sunucuya gitmez).
 *
 * VERİ RENKLERİNE DOKUNULMAZ (CLAUDE.md, karar 7): yüksek kontrast yalnızca
 * arayüz renklerini (yazı, kenarlık) güçlendirir; harita ve grafik renkleri,
 * renk körlüğüne göre ayarlanmış paletle aynı kalır. Bu yüzden gri tonlama
 * ya da doygunluk filtresi bilerek eklenmedi.
 */

import { TEMA_OLAYI, type Theme } from "@/lib/palette";

export type TemaSecimi = "auto" | "light" | "dark";

export type Ayarlar = {
  /** Yazı boyutu kademesi: YAZI_OLCEK dizisindeki sıra. */
  yazi: number;
  /** Satır, harf ve sözcük aralığını açar. */
  aralik: boolean;
  /** Ayırt etmesi kolay sistem yazı tipi (Verdana). */
  okunakli: boolean;
  /** Arayüz yazı ve kenarlıklarını koyulaştırır (WCAG 1.4.6: en az 7:1). */
  kontrast: boolean;
  /** Beyaz yerine krem zemin (BDA Dyslexia Style Guide); yalnızca açık temada. */
  krem: boolean;
  tema: TemaSecimi;
  /** Tüm bağlantıların altını çizer (renge bağlı kalmasın). */
  baglanti: boolean;
  /** Büyük fare imleci. */
  imlec: boolean;
  /** Animasyon, geçiş ve harita uçuşlarını durdurur. */
  hareket: boolean;
  /** Fareyi izleyen okuma şeridi; sayfanın gerisini karartır. */
  kilavuz: boolean;
  /** Büyük tıklama alanları ve belirgin odak çerçevesi. */
  tiklama: boolean;
  /** Tıklanan paragrafı tarayıcının Türkçe sesiyle okur (Web Speech API). */
  ses: boolean;
};

export const VARSAYILAN: Ayarlar = {
  yazi: 0,
  aralik: false,
  okunakli: false,
  kontrast: false,
  krem: false,
  tema: "auto",
  baglanti: false,
  imlec: false,
  hareket: false,
  kilavuz: false,
  tiklama: false,
  ses: false,
};

// WCAG 1.4.4: metin %200'e kadar büyütülebilmeli. Gövde metni 15 px olduğu için
// %125 ≈ 19 px (BDA: 12–14 punto), %150 ≈ 23 px (RNIB büyük baskı: 16 punto ve üstü).
export const YAZI_OLCEK = [1, 1.25, 1.5, 1.75, 2];

export const ANAHTAR = "sa-erisilebilirlik";

/** Ayarlar her değiştiğinde yayılan olay (AirField gibi bileşenler dinler). */
export const AYAR_OLAYI = "sa-erisilebilirlik";

// Açık/kapalı ayarların <html> sınıfları
const SINIFLAR: Partial<Record<keyof Ayarlar, string>> = {
  aralik: "a11y-aralik",
  okunakli: "a11y-okunakli",
  kontrast: "a11y-kontrast",
  krem: "a11y-krem",
  baglanti: "a11y-baglanti",
  imlec: "a11y-imlec",
  hareket: "a11y-hareket",
  tiklama: "a11y-tiklama",
  ses: "a11y-ses",
};

/** Paneldeki "Açık ayarlar" satırı için kısa adlar. */
export function acikAyarlar(a: Ayarlar): { anahtar: keyof Ayarlar; ad: string }[] {
  const adlar: Record<keyof Ayarlar, string> = {
    yazi: `Yazı %${Math.round((YAZI_OLCEK[a.yazi] ?? 1) * 100)}`,
    tema: a.tema === "dark" ? "Koyu tema" : "Açık tema",
    kontrast: "Yüksek kontrast",
    krem: "Krem zemin",
    okunakli: "Okunaklı yazı",
    aralik: "Geniş aralık",
    baglanti: "Bağlantı vurgusu",
    imlec: "Büyük imleç",
    hareket: "Animasyon kapalı",
    kilavuz: "Okuma şeridi",
    tiklama: "Kolay tıklama",
    ses: "Sesli okuma",
  };
  return (Object.keys(VARSAYILAN) as (keyof Ayarlar)[])
    .filter((k) => a[k] !== VARSAYILAN[k])
    .map((k) => ({ anahtar: k, ad: adlar[k] }));
}

export type Profil = {
  id: string;
  ad: string;
  aciklama: string;
  ayar: Partial<Ayarlar>;
  /** Durumun ekrana etkisi: ayarların neden seçildiği. */
  gerekce: string;
  /** Ayarların dayandığı yönerge(ler). */
  kaynak: string;
};

/**
 * PROFİLLER VE DAYANAKLARI
 *
 * Her profil, o durum için yayımlanmış yönergelerin önerdiği ayarları açar.
 * Kaynaklar panelde "Profillerin dayanağı" bölümünde kullanıcıya da gösterilir.
 * Değiştirirken kaynakla tutarlı kalın; tahmine dayalı ayar eklemeyin.
 *
 *  WCAG 2.2  W3C Web İçeriği Erişilebilirlik Yönergeleri (2023)
 *  BDA       British Dyslexia Association, Dyslexia Style Guide (2023)
 *  RNIB      Royal National Institute of Blind People, Clear Print yönergesi
 *  COGA      W3C, Making Content Usable for People with Cognitive and
 *            Learning Disabilities (2021)
 *  WAI-Age   W3C WAI, Older Users and Web Accessibility
 */
export const PROFILLER: Profil[] = [
  {
    id: "az-goren",
    ad: "Az Gören",
    aciklama: "Yazı %150, yüksek kontrast, büyük imleç",
    ayar: { yazi: 2, kontrast: true, imlec: true, baglanti: true },
    gerekce:
      "Görme keskinliği ve kontrast duyarlılığı azalmıştır. Büyük baskı (16 punto ve üstü), en az 7:1 kontrast ve renge bağlı olmayan bağlantı işareti önerilir.",
    kaynak: "WCAG 2.2: 1.4.4, 1.4.6, 1.4.1 · RNIB Clear Print",
  },
  {
    id: "disleksi",
    ad: "Disleksi",
    aciklama: "Okunaklı yazı, geniş aralık, krem zemin",
    ayar: { okunakli: true, aralik: true, krem: true, yazi: 1 },
    gerekce:
      "Harf ve sözcükleri ayırt etmek güçtür; beyaz zeminin parlaklığı okumayı zorlaştırabilir. Tırnaksız yazı tipi, 12–14 punto, en az 1,5 satır aralığı, açık harf aralığı, krem zemin, sola yaslı ve italiksiz metin önerilir.",
    kaynak: "BDA Dyslexia Style Guide · WCAG 2.2: 1.4.8, 1.4.12",
  },
  {
    id: "dehb",
    ad: "DEHB",
    aciklama: "Okuma şeridi, hareketsiz sayfa",
    ayar: { kilavuz: true, hareket: true },
    gerekce:
      "Dikkat kolay dağılır. Hareketli öğelerin durdurulabilmesi ve okunan satıra odaklanmayı kolaylaştıran araçlar önerilir.",
    kaynak: "W3C COGA · WCAG 2.2: 2.2.2",
  },
  {
    id: "epilepsi",
    ad: "Epilepsi",
    aciklama: "Tüm hareketi durdurur",
    ayar: { hareket: true },
    gerekce:
      "Işığa duyarlı epilepside saniyede 3'ten fazla yanıp sönme nöbet tetikleyebilir. Sitede yanıp sönen içerik yoktur; bu profil kalan tüm hareketi (rüzgâr zemini, harita uçuşları, geçişler) de durdurur.",
    kaynak: "WCAG 2.2: 2.3.1, 2.3.3, 2.2.2",
  },
  {
    id: "renk",
    ad: "Renk Körlüğü",
    aciklama: "Bilgi yalnızca renkle verilmez",
    ayar: { baglanti: true, kontrast: true },
    gerekce:
      "Kırmızı–yeşil (döteranopi, protanopi) ya da mavi–sarı (tritanopi) ayrımı güçtür. Bilgi yalnızca renkle verilmemeli; bağlantıların altı çizilir, kenarlıklar koyulaşır. Harita renkleri zaten renk körlüğüne göre seçilmiştir; bilgi kutularında kategori simge ve yazıyla da belirtilir.",
    kaynak: "WCAG 2.2: 1.4.1, 1.4.11",
  },
  {
    id: "katarakt",
    ad: "Katarakt",
    aciklama: "Koyu tema, yüksek kontrast, yazı %125",
    ayar: { tema: "dark", kontrast: true, yazi: 1 },
    gerekce:
      "Bulanık mercek kontrast duyarlılığını azaltır ve parlak ışıkta kamaşmaya yol açar. Yüksek kontrast, büyük yazı ve parlak beyaz zeminden kaçınmak önerilir.",
    kaynak: "WCAG 2.2: 1.4.6, 1.4.8 · RNIB Clear Print",
  },
  {
    id: "yasli",
    ad: "Yaşlı Dostu",
    aciklama: "Büyük yazı ve düğmeler, yüksek kontrast",
    ayar: { yazi: 1, aralik: true, kontrast: true, imlec: true, tiklama: true, baglanti: true },
    gerekce:
      "Yaşla görme, kontrast duyarlılığı ve el hassasiyeti azalır. Büyük yazı, yüksek kontrast, en az 44 piksel tıklama alanı ve açıkça işaretli bağlantılar önerilir.",
    kaynak: "W3C WAI-Age · WCAG 2.2: 1.4.4, 1.4.6, 2.5.5",
  },
  {
    id: "motor",
    ad: "Motor Bozukluk",
    aciklama: "44 px tıklama alanı, belirgin odak",
    ayar: { tiklama: true, imlec: true, hareket: true },
    gerekce:
      "Titreme ya da kas güçsüzlüğü küçük hedeflere tıklamayı zorlaştırır; klavyeyle gezenler odağın nerede olduğunu açıkça görmelidir. En az 44×44 piksel hedef ve kalın odak çerçevesi önerilir; hareketli hedefler durdurulur.",
    kaynak: "WCAG 2.2: 2.5.5, 2.5.8, 2.4.7, 2.4.13",
  },
];

// --- Durum: açık profiller + elle yapılan ayarlar ----------------------------
//
// Hangi profillerin açık olduğu AYRICA tutulur, ayarlardan tahmin edilmez.
// Eskiden "profilin bütün ayarları açıksa profil açık" sayılıyordu: DEHB
// (okuma şeridi + hareket) açılınca Epilepsi (yalnızca hareket) de açık
// görünüyor, Epilepsi kapatılınca okuma şeridi ekranda kalıyordu.
//
// Etkin ayar = varsayılan ← açık profillerin birleşimi ← elle yapılan ayarlar.
// Bir profil kapanınca yalnızca onun katkısı kalkar; aynı ayarı isteyen başka
// açık profil varsa ayar açık kalır.

export type Durum = {
  /** Açık profillerin kimlikleri. */
  profiller: string[];
  /** Özel Ayarlar'da elle değiştirilenler; profillerin üstüne yazar. */
  ozel: Partial<Ayarlar>;
};

export const BOS_DURUM: Durum = { profiller: [], ozel: {} };

/** Açık profillerin birleşimi: açık/kapalı ayarlarda "biri isterse açık",
 *  yazıda en büyüğü, temada profilin seçtiği. */
function profilAyarlari(profiller: string[]): Ayarlar {
  const a: Ayarlar = { ...VARSAYILAN };
  for (const p of PROFILLER) {
    if (!profiller.includes(p.id)) continue;
    for (const [k, v] of Object.entries(p.ayar) as [keyof Ayarlar, Ayarlar[keyof Ayarlar]][]) {
      if (k === "yazi") a.yazi = Math.max(a.yazi, v as number);
      else if (k === "tema") a.tema = v as TemaSecimi;
      else if (v === true) (a as any)[k] = true;
    }
  }
  return a;
}

export function etkin(d: Durum): Ayarlar {
  return { ...profilAyarlari(d.profiller), ...d.ozel };
}

export function profilAcik(p: Profil, d: Durum): boolean {
  return d.profiller.includes(p.id);
}

/** Profili açar ya da kapatır. Açarken o profilin ayarlarındaki elle yapılmış
 *  değişiklikler silinir; yoksa ör. elle kapatılmış "hareket" profili etkisiz bırakırdı. */
export function profilDegistir(p: Profil, d: Durum): Durum {
  if (profilAcik(p, d)) return { ...d, profiller: d.profiller.filter((x) => x !== p.id) };
  const ozel = { ...d.ozel };
  for (const k of Object.keys(p.ayar) as (keyof Ayarlar)[]) delete ozel[k];
  return { profiller: [...d.profiller, p.id], ozel };
}

/** Tek bir ayarı elle değiştirir. Profillerin zaten verdiği değerse elle kayıt tutulmaz. */
export function ayarDegistir<K extends keyof Ayarlar>(d: Durum, k: K, v: Ayarlar[K]): Durum {
  const ozel = { ...d.ozel };
  if (profilAyarlari(d.profiller)[k] === v) delete ozel[k];
  else ozel[k] = v;
  return { ...d, ozel };
}

export function ayarVarMi(a: Ayarlar): boolean {
  return (Object.keys(VARSAYILAN) as (keyof Ayarlar)[]).some((k) => a[k] !== VARSAYILAN[k]);
}

export function durumVarMi(d: Durum): boolean {
  return d.profiller.length > 0 || ayarVarMi(etkin(d));
}

/** Ayar nesnesini doğrular: bilinmeyen anahtar ve yanlış türdeki değer atılır. */
function temizle(ham: any): Partial<Ayarlar> {
  const a: Partial<Ayarlar> = {};
  if (!ham || typeof ham !== "object") return a;
  for (const k of Object.keys(VARSAYILAN) as (keyof Ayarlar)[]) {
    if (typeof ham[k] === typeof VARSAYILAN[k]) (a as any)[k] = ham[k];
  }
  if (a.yazi !== undefined && !(a.yazi >= 0 && a.yazi < YAZI_OLCEK.length)) delete a.yazi;
  if (a.tema !== undefined && !["auto", "light", "dark"].includes(a.tema)) delete a.tema;
  return a;
}

/** Kayıtlı durumu okur; bozuk kayıtta boş duruma düşer. */
export function oku(): Durum {
  try {
    const ham = JSON.parse(localStorage.getItem(ANAHTAR) ?? "null");
    if (!ham || typeof ham !== "object") return BOS_DURUM;
    if (ham.surum === 2) {
      const bilinen = new Set(PROFILLER.map((p) => p.id));
      const profiller = Array.isArray(ham.profiller)
        ? ham.profiller.filter((x: unknown) => typeof x === "string" && bilinen.has(x))
        : [];
      return { profiller, ozel: temizle(ham.ozel) };
    }
    // Eski kayıt (düz ayar nesnesi): varsayılandan farklı olanlar elle yapılmış sayılır
    const eski = temizle(ham);
    const ozel: Partial<Ayarlar> = {};
    for (const k of Object.keys(eski) as (keyof Ayarlar)[]) {
      if (eski[k] !== VARSAYILAN[k]) (ozel as any)[k] = eski[k];
    }
    return { profiller: [], ozel };
  } catch {
    return BOS_DURUM;
  }
}

/** Durumu ve etkin ayarları saklar (ön yükleme betiği yalnızca `etkin`i okur). */
export function kaydet(d: Durum) {
  try {
    if (durumVarMi(d)) {
      localStorage.setItem(ANAHTAR, JSON.stringify({ surum: 2, profiller: d.profiller, ozel: d.ozel, etkin: etkin(d) }));
    } else {
      localStorage.removeItem(ANAHTAR);
    }
  } catch {
    // Gizli sekme vb.: ayar bu oturumda yine uygulanır
  }
}

export function uygula(a: Ayarlar) {
  const h = document.documentElement;
  for (const [k, sinif] of Object.entries(SINIFLAR)) h.classList.toggle(sinif!, Boolean(a[k as keyof Ayarlar]));

  const olcek = YAZI_OLCEK[a.yazi] ?? 1;
  h.classList.toggle("a11y-yazi", olcek !== 1);
  if (olcek !== 1) h.style.setProperty("--a11y-olcek", String(olcek));
  else h.style.removeProperty("--a11y-olcek");

  const onceki = h.dataset.theme;
  if (a.tema === "auto") delete h.dataset.theme;
  else h.dataset.theme = a.tema;
  if (onceki !== h.dataset.theme) window.dispatchEvent(new Event(TEMA_OLAYI));

  window.dispatchEvent(new Event(AYAR_OLAYI));
}

// --- Ortak durum -------------------------------------------------------------
//
// Panel ve üst menüdeki tema düğmesi AYNI durumu okur ve yazar: ikisi de
// guncelDurum / durumDinle ile bağlanır (useSyncExternalStore). Bellekte
// tutulur ki kayıt yapılamasa da (gizli sekme) ikisi birbirinden kopmasın.

let guncel: Durum | null = null;

/** Etkin durum; ilk çağrıda kayıttan okunur. Yalnızca tarayıcıda çağırın. */
export function guncelDurum(): Durum {
  return (guncel ??= oku());
}

/** Durumu değiştirir, sayfaya uygular ve saklar. */
export function durumDegistir(yeni: Durum) {
  guncel = yeni;
  uygula(etkin(yeni));
  kaydet(yeni);
}

/** Kaydı yeniden okuyup uygular (başka sekmede değiştirildiğinde). */
export function durumYenile() {
  guncel = oku();
  uygula(etkin(guncel));
}

/** Durum değişince çağrılır; dinlemeyi bırakan işlevi döndürür. */
export function durumDinle(cb: () => void): () => void {
  window.addEventListener(AYAR_OLAYI, cb);
  return () => window.removeEventListener(AYAR_OLAYI, cb);
}

/**
 * Üst menüdeki açık/koyu düğmesi: paneldeki "Tema" ayarını değiştirir.
 * Cihazın teması zaten istenen temaysa "Otomatik"e döner; yoksa düğmeye iki kez
 * basan kullanıcıda "1 ayar açık" kalır, site cihazın temasını izlemeyi bırakırdı.
 */
export function temaSec(hedef: Theme) {
  const d = guncelDurum();
  const cihaz: Theme = window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
  const profilVeriyor = profilAyarlari(d.profiller).tema === hedef;
  durumDegistir(ayarDegistir(d, "tema", !profilVeriyor && cihaz === hedef ? "auto" : hedef));
}

/** Hareket azaltılmalı mı: işletim sistemi ayarı ya da sitedeki "Animasyonları durdur". */
export function hareketAzalt(): boolean {
  if (typeof window === "undefined") return false;
  return (
    window.matchMedia("(prefers-reduced-motion: reduce)").matches ||
    document.documentElement.classList.contains("a11y-hareket")
  );
}

/**
 * Sayfa çizilmeden önce <head> içinde çalışan betik: kayıtlı ayarları hemen
 * uygular, böylece sayfa önce normal açılıp sonra değişmez (titreme olmaz).
 * uygula() ile aynı işi yapar; sınıf adları SINIFLAR'dan gelir. Kayıttaki
 * hazır `etkin` ayarları okur (eski kayıtta nesnenin kendisi ayardır).
 */
export const ON_YUKLEME = `(function(){try{
var d=JSON.parse(localStorage.getItem(${JSON.stringify(ANAHTAR)})||"null");if(!d)return;
var a=d.surum===2?d.etkin:d;if(!a)return;
var h=document.documentElement,s=${JSON.stringify(SINIFLAR)},o=${JSON.stringify(YAZI_OLCEK)}[a.yazi];
for(var k in s)if(a[k]===true)h.classList.add(s[k]);
if(o&&o!==1){h.classList.add("a11y-yazi");h.style.setProperty("--a11y-olcek",String(o));}
if(a.tema==="dark"||a.tema==="light")h.setAttribute("data-theme",a.tema);
}catch(e){}})();`;
