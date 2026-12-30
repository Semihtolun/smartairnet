import "server-only";
import { readFile } from "node:fs/promises";
import nodeModule from "node:module";
import { join } from "node:path";
import nodeUrl from "node:url";
import { ImageResponse } from "next/og";
import provinces from "@/data/provinces.json";
import { dominantPollutant, trafficLevel } from "@/lib/aqi";
import { fmt, ruzgarAdi, windFrom } from "@/lib/bicim";
import type { Snapshot } from "@/lib/firebase";
import { gunlukOrtalama, olcumSuresi } from "@/lib/havaKaynagi";
import { ilYolu } from "@/lib/ilSiniri";
import { KARISIM, karisimLevel, KOYULUK } from "@/lib/karisim";
import { AIR_RAMP, METEO_DOT, STATUS, TRAFFIC_RAMP, type StatusKey } from "@/lib/palette";
import { getSnapshot } from "@/lib/snapshot";

/**
 * İlin anlık durumunu gösteren paylaşım görseli (PNG).
 *
 *   dikey  1080×1350  Instagram; il kartındaki "Görsel olarak paylaş"
 *   yatay  1200×630   bağlantı önizlemesi; /il/[plate] Open Graph görseli
 *
 * - Yalnızca verideki değerler yazılır. Resmî hava ölçümü yoksa hava bölümü
 *   HİÇ çizilmez (CLAUDE.md, karar 1). Model verisi olan değerler alttaki
 *   kaynak satırında "model" diye belirtilir.
 * - Zemindeki çizgiler süs değil: ilin o anki rüzgâr yönü ve hızıdır.
 * - Görsel her zaman açık temadadır; renkler globals.css'in açık teması.
 *   Satori oklch ve color-mix bilmez, bu yüzden hex.
 * - Yazı tipi assets/fonts içindeki Funnel ttf'leridir (woff2 desteklenmez).
 *   Dosyada µ ₂ ₃ ● ▲ ■ YOKTUR: eksik harfte Satori çalışma anında Google'dan
 *   yazı tipi indirmeye kalkar. Birim "mikrogram" yazılır, şekiller çizilir.
 */

export const BOYUTLAR = { dikey: { width: 1080, height: 1350 }, yatay: { width: 1200, height: 630 } } as const;
export type Boyut = keyof typeof BOYUTLAR;

const RENK = {
  zemin: "#faf9f5",
  yuzey: "#fffefb",
  yazi: "#0e1f2c",
  yazi2: "#2e3f4f",
  soluk: "#465461",
  cizgi: "#d7dde1",
  vurgu: "#006c9c",
  vurguUstu: "#fcfcf9",
  gok: "#acdae4",
  gok2: "#7ebcd0",
};

// Yazı tipinde alt simge yok; adlar açık yazılır
const KIRLETICI: Record<string, string> = {
  pm10: "PM10",
  nitrogen_dioxide: "azot dioksit",
  sulphur_dioxide: "kükürt dioksit",
  ozone: "ozon",
  carbon_monoxide: "karbonmonoksit",
};

/**
 * Next 15.0'ın og paketi kendi dosyalarını path.join ile bulur; Windows'ta bu
 * ".\file:\C:\…" üretir ve "Invalid URL" ile çöker. Yalnızca Windows'ta, yalnızca
 * bu bozuk biçimi düzeltir. Vercel (Linux) etkilenmez. Next yükseltilip og
 * Windows'ta kendiliğinden çalışınca silinebilir.
 */
if (process.platform === "win32" && !(globalThis as any).__ogYolDuzeltildi) {
  (globalThis as any).__ogYolDuzeltildi = true;
  const asil = nodeUrl.fileURLToPath;
  (nodeUrl as any).fileURLToPath = (u: string | URL, ...gerisi: []) =>
    asil(typeof u === "string" ? u.replace(/^(\.\\)?file:\\+(.*)$/, (_, __, yol) => `file:///${yol.replace(/\\/g, "/")}`) : u, ...gerisi);
  nodeModule.syncBuiltinESMExports();
}

let yaziTipleri: Promise<{ name: string; weight: 400 | 600; data: Buffer }[]> | null = null;
function fontlar() {
  const oku = (dosya: string) => readFile(join(process.cwd(), "assets", "fonts", dosya));
  return (yaziTipleri ??= Promise.all([
    oku("FunnelDisplay-400.ttf").then((data) => ({ name: "Display", weight: 400 as const, data })),
    oku("FunnelSans-400.ttf").then((data) => ({ name: "Sans", weight: 400 as const, data })),
    oku("FunnelSans-600.ttf").then((data) => ({ name: "Sans", weight: 600 as const, data })),
  ]).catch((e) => {
    yaziTipleri = null;
    throw e;
  }));
}

// --- Veri -----------------------------------------------------------------------

type Satir = {
  ad: string;
  deger: string;
  birim?: string;
  durum: string;
  renk?: string;
  /** Renk kutusunun koyuluğu (karışım yüksekliği, lib/karisim.ts). */
  opaklik?: number;
  status?: StatusKey;
  /** Rüzgârın estiği yön (derece): ok çizilir. */
  ok?: number;
};

type Ozet = { satirlar: Satir[]; noktaRengi: string; ruzgar: { hiz: number; yon: number } | null; zaman: string; kaynaklar: string[] };

function zamanYaz(zamanlar: [ad: string, iso: string][]): string {
  const bicim = (iso: string, o: Intl.DateTimeFormatOptions) =>
    new Date(iso).toLocaleString("tr-TR", { timeZone: "Europe/Istanbul", ...o });
  const gun = (iso: string) => bicim(iso, { day: "numeric", month: "long", year: "numeric" });
  const saat = (iso: string) => bicim(iso, { hour: "2-digit", minute: "2-digit" });
  const gunler = new Set(zamanlar.map(([, iso]) => gun(iso)));
  return gunler.size === 1
    ? `${[...gunler][0]}, ${zamanlar.map(([ad, iso]) => `${ad} ${saat(iso)}`).join(", ")}`
    : zamanlar.map(([ad, iso]) => `${ad} ${gun(iso)} ${saat(iso)}`).join(", ");
}

/** İlin verisi yoksa null. Adlar ve sınırlar il kartıyla aynı (lib/aqi.ts, lib/karisim.ts). */
function ozetle(plate: number, snapshot: Snapshot): Ozet | null {
  const s = snapshot as any;
  const bul = (liste: any[] | undefined) => (liste ?? []).find((r) => r.plate === plate);
  const t = bul(s.traffic);
  const w = bul(s.weather);
  const hava = bul(s.air_province);

  const tLvl = trafficLevel(t?.idx);
  const blh: number | null = w?.boundary_layer_height ?? null;
  const hiz: number | null = w?.wind_speed_10m ?? null;
  const yon: number | null = w?.wind_direction_10m ?? null;
  const dom = hava?.source === "station" ? dominantPollutant(hava) : null;

  const satirlar: Satir[] = [];
  const zamanlar: [string, string][] = [];
  const kaynaklar: string[] = [];

  if (t?.closed || tLvl) {
    satirlar.push(
      t.closed
        ? { ad: "Trafik", deger: "Kapalı", durum: "Ölçülen yol trafiğe kapalı" }
        : {
            ad: "Trafik",
            deger: `%${Math.round(t.idx * 100)}`,
            birim: "tıkanıklık",
            durum: `${tLvl!.label}${t.low_conf ? ", ölçüm güveni düşük" : ""}`,
            renk: TRAFFIC_RAMP.light[tLvl!.level],
            status: tLvl!.status,
          }
    );
    zamanlar.push(["trafik", s.updated?.traffic ?? s.ts]);
    kaynaklar.push("Trafik: il merkezi, TomTom.");
  }
  if (blh !== null) {
    const k = karisimLevel(blh);
    satirlar.push({
      ad: "Karışım yüksekliği",
      deger: fmt(blh, 0),
      birim: "m",
      durum: `Hava ${KARISIM[k].durum}`,
      renk: METEO_DOT.light,
      opaklik: KOYULUK[k] / 100,
    });
  }
  if (hiz !== null) {
    satirlar.push({
      ad: "Rüzgâr",
      deger: fmt(hiz),
      birim: "km/s",
      durum: `${ruzgarAdi(hiz)}${yon !== null ? `, ${windFrom(yon)}` : ""}`,
      ok: yon !== null ? (yon + 180) % 360 : undefined,
    });
  }
  if (blh !== null || hiz !== null) {
    zamanlar.push(["meteoroloji", s.updated?.weather ?? s.ts]);
    const ne = blh === null ? "Rüzgâr" : hiz === null ? "Karışım yüksekliği" : "Karışım yüksekliği ve rüzgâr";
    kaynaklar.push(`${ne}: il merkezi, Open-Meteo modeli.`);
  }
  if (dom) {
    satirlar.push({
      ad: gunlukOrtalama(hava) ? `Hava kalitesi, ${olcumSuresi(hava, dom.pollutant)}` : "Hava kalitesi",
      deger: fmt(dom.value, 0),
      birim: "mikrogram/m³",
      durum: `${dom.category.label}, ${KIRLETICI[dom.pollutant] ?? dom.pollutant}`,
      renk: AIR_RAMP.light[dom.category.level],
      status: dom.category.status,
    });
    zamanlar.push(["hava", hava.measured_at ?? s.updated?.air ?? s.ts]);
    // Zorunlu atıf (karar 32): ağ ve WAQI
    // Tek satıra sığmalı: yatay görselde fazladan satır üstteki tarihe biniyor
    kaynaklar.push(
      gunlukOrtalama(hava)
        ? "Hava: Ulusal Hava Kalitesi İzleme Ağı, WAQI (waqi.info), il medyanı."
        : "Hava kalitesi: ildeki resmî istasyonların medyanı."
    );
  }
  if (!satirlar.length) return null;

  return {
    satirlar,
    noktaRengi: tLvl && !t.closed ? TRAFFIC_RAMP.light[tLvl.level] : RENK.vurgu,
    ruzgar: hiz !== null && yon !== null ? { hiz, yon } : null,
    zaman: zamanYaz(zamanlar),
    kaynaklar: [...kaynaklar, "İl sınırı: Natural Earth."],
  };
}

// --- Çizim ----------------------------------------------------------------------

function Logo({ boy }: { boy: number }) {
  // components/Icons.tsx BrandMark ile aynı çizim; Satori CSS değişkeni bilmez
  return (
    <svg width={boy} height={boy} viewBox="0 0 32 32">
      <circle cx="16" cy="16" r="15" fill={RENK.vurgu} />
      <path d="M7 13.5h11.5a3.5 3.5 0 1 0-3.5-3.5" fill="none" stroke={RENK.vurguUstu} strokeWidth="2.2" strokeLinecap="round" />
      <path d="M7 19h15a3.5 3.5 0 1 1-3.5 3.5" fill="none" stroke={RENK.vurguUstu} strokeWidth="2.2" strokeLinecap="round" />
      <circle cx="24.5" cy="13.5" r="2" fill={RENK.vurguUstu} />
    </svg>
  );
}

/** lib/palette.ts STATUS şekilleri: kategori yalnızca renkle anlatılmaz (WCAG 1.4.1). */
function Sekil({ status, boy }: { status: StatusKey; boy: number }) {
  const { color, icon } = STATUS[status];
  return (
    <svg width={boy} height={boy} viewBox="0 0 20 20">
      {icon === "●" ? (
        <circle cx="10" cy="10" r="7" fill={color} />
      ) : icon === "▲" ? (
        <path d="M10 3 18 17H2Z" fill={color} />
      ) : (
        <path d="M3 3h14v14H3Z" fill={color} />
      )}
    </svg>
  );
}

/**
 * Rüzgâr akışı: yön veriden, çizgilerin boyu ve sayısı hızdan gelir. Uzun ve
 * kıvrımlı çizilir; kısa düz çizgiler yağmura benziyordu. Yerleri plakaya göre
 * sabittir (aynı veri → aynı görsel).
 */
function Ruzgar({ plate, en, boy, hiz, yon }: { plate: number; en: number; boy: number; hiz: number; yon: number }) {
  let tohum = plate * 7919;
  const rasgele = () => (tohum = (tohum * 48271) % 2147483647) / 2147483647;
  const aci = ((yon + 180) * Math.PI) / 180;
  // a: rüzgârın estiği yön, b: ona dik; başlangıç noktası görselin ortası
  const [ax, ay, bx, by] = [Math.sin(aci), -Math.cos(aci), Math.cos(aci), Math.sin(aci)];
  const yaricap = Math.hypot(en, boy) / 2;
  const guc = Math.min(hiz, 50) / 50;
  const adet = Math.round(16 + guc * 22);
  const yollar = Array.from({ length: adet }, (_, i) => {
    const b = ((i + rasgele() * 0.7) / adet) * 2 * yaricap - yaricap;
    const uzunluk = (0.45 + guc * 0.6) * yaricap * (0.7 + rasgele() * 0.8);
    const bas = rasgele() * 2 * yaricap - yaricap - uzunluk / 2;
    const adim = 24;
    return Array.from({ length: Math.ceil(uzunluk / adim) }, (_, j) => {
      const a = bas + j * adim;
      const sapma = b + 26 * Math.sin(a / 95 + b / 210) + 12 * Math.sin(a / 41 + b / 90);
      return `${j ? "L" : "M"}${(en / 2 + a * ax + sapma * bx).toFixed(1)} ${(boy / 2 + a * ay + sapma * by).toFixed(1)}`;
    }).join("");
  }).join("");
  return (
    <svg width={en} height={boy} viewBox={`0 0 ${en} ${boy}`} style={{ position: "absolute", top: 0, left: 0 }}>
      <path d={yollar} fill="none" stroke="#ffffff" strokeOpacity="0.42" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/** components/Icons.tsx WindArrow ile aynı ok. Satori transform'u bozuyor; köşeler burada döndürülür. */
function Ok({ yon, boy }: { yon: number; boy: number }) {
  const r = (yon * Math.PI) / 180;
  const d = [[0, -9], [6, 7], [0, 3.5], [-6, 7]]
    .map(([x, y]) => `${(12 + x * Math.cos(r) - y * Math.sin(r)).toFixed(2)} ${(12 + x * Math.sin(r) + y * Math.cos(r)).toFixed(2)}`)
    .join("L");
  return (
    <svg width={boy} height={boy} viewBox="0 0 24 24">
      <path d={`M${d}Z`} fill={RENK.vurgu} />
    </svg>
  );
}
function Tablo({ satirlar, o }: { satirlar: Satir[]; o: number }) {
  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        width: "100%",
        padding: `${6 * o}px ${38 * o}px`,
        borderRadius: 34 * o,
        background: RENK.yuzey,
        boxShadow: "0 18px 50px rgba(14, 60, 85, 0.18)",
      }}
    >
      {satirlar.map((s, i) => (
        <div
          key={s.ad}
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            height: 114 * o,
            borderTop: i ? `2px solid ${RENK.cizgi}` : "none",
          }}
        >
          <div style={{ display: "flex", flexDirection: "column" }}>
            <div style={{ fontSize: 31 * o, fontWeight: 600, color: RENK.yazi }}>{s.ad}</div>
            <div style={{ display: "flex", alignItems: "center", gap: 10 * o, marginTop: 4 * o, fontSize: 29 * o, color: RENK.yazi2 }}>
              {s.renk && (
                <div style={{ display: "flex", width: 24 * o, height: 24 * o, borderRadius: 6 * o, border: `1px solid ${s.opaklik ? METEO_DOT.light : "rgba(14,31,44,0.2)"}`, overflow: "hidden" }}>
                  <div style={{ width: "100%", height: "100%", background: s.renk, opacity: s.opaklik ?? 1 }} />
                </div>
              )}
              {s.status && <Sekil status={s.status} boy={22 * o} />}
              {s.ok !== undefined && <Ok yon={s.ok} boy={28 * o} />}
              <div>{s.durum}</div>
            </div>
          </div>
          {/* Satori iki yazı tipini taban çizgisinde hizalayamıyor: birim elle kaldırılır */}
          <div style={{ display: "flex", alignItems: "flex-end", gap: 10 * o }}>
            <div style={{ fontFamily: "Display", fontSize: 68 * o, lineHeight: 1, letterSpacing: -2 * o, color: RENK.yazi }}>{s.deger}</div>
            {s.birim && <div style={{ marginBottom: 9 * o, fontSize: 29 * o, lineHeight: 1, color: RENK.soluk }}>{s.birim}</div>}
          </div>
        </div>
      ))}
    </div>
  );
}

function Cizim({ plate, il, en, boy, renk }: { plate: number; il: { lon: number; lat: number }; en: number; boy: number; renk: string }) {
  const y = ilYolu(plate, il, { en, boy }, 10);
  if (!y) return null;
  return (
    <svg width={y.en} height={y.boy} viewBox={`0 0 ${y.en} ${y.boy}`}>
      <path d={y.d} fill={RENK.yuzey} fillOpacity="0.82" stroke={RENK.vurgu} strokeWidth="4" strokeLinejoin="round" />
      <circle cx={y.x} cy={y.y} r="13" fill={renk} stroke={RENK.yazi} strokeWidth="3" />
    </svg>
  );
}

type Il = { plate: number; name: string; lat: number; lon: number };

function Ust({ o }: { o: number }) {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 16 * o }}>
      <Logo boy={56 * o} />
      <div style={{ fontFamily: "Display", fontSize: 40 * o, letterSpacing: -1.2 * o }}>SmartAirNet</div>
    </div>
  );
}

function Plaka({ plate, o }: { plate: number; o: number }) {
  return (
    <div style={{ display: "flex", padding: `${6 * o}px ${20 * o}px`, borderRadius: 18 * o, background: RENK.yuzey, fontSize: 38 * o, fontWeight: 600 }}>
      {String(plate).padStart(2, "0")}
    </div>
  );
}

/** Her kaynak bütün olarak alt satıra geçer; "Open-Meteo" tireden bölünmez. */
function Kaynaklar({ liste, punto }: { liste: string[]; punto: number }) {
  return (
    <div style={{ display: "flex", flexWrap: "wrap", columnGap: punto * 0.35, marginTop: 6, fontSize: punto, lineHeight: 1.35 }}>
      {liste.map((k) => (
        <div key={k} style={{ whiteSpace: "nowrap" }}>{k}</div>
      ))}
    </div>
  );
}

/** Uzun ad ("Afyonkarahisar") tek satıra sığsın. */
const adPuntosu = (ad: string, en: number, enCok: number) => Math.min(enCok, Math.floor(en / (ad.length * 0.58)));

function Dikey({ il, v }: { il: Il; v: Ozet }) {
  const { width, height } = BOYUTLAR.dikey;
  const punto = adPuntosu(il.name, 952, 168);
  return (
    <div style={{ display: "flex", flexDirection: "column", width, height, padding: "56px 64px 48px", fontFamily: "Sans", color: RENK.yazi, background: `linear-gradient(170deg, ${RENK.zemin} 0%, ${RENK.gok} 34%, ${RENK.gok2} 100%)` }}>
      {v.ruzgar && <Ruzgar plate={il.plate} en={width} boy={height} {...v.ruzgar} />}
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
        <Ust o={1} />
        <Plaka plate={il.plate} o={1} />
      </div>
      <div style={{ marginTop: 20, fontFamily: "Display", fontSize: punto, lineHeight: 1.15, letterSpacing: -punto * 0.035 }}>{il.name}</div>
      <div style={{ display: "flex", flex: 1, alignItems: "center", justifyContent: "center" }}>
        <Cizim plate={il.plate} il={il} en={900} boy={v.satirlar.length > 3 ? 330 : 430} renk={v.noktaRengi} />
      </div>
      <Tablo satirlar={v.satirlar} o={1} />
      <div style={{ marginTop: 26, fontSize: 29, fontWeight: 600 }}>{v.zaman}</div>
      <Kaynaklar liste={v.kaynaklar} punto={23} />
    </div>
  );
}

function Yatay({ il, v }: { il: Il; v: Ozet }) {
  const { width, height } = BOYUTLAR.yatay;
  const punto = adPuntosu(il.name, 400, 96);
  return (
    <div style={{ display: "flex", width, height, padding: "44px 48px", gap: 36, fontFamily: "Sans", color: RENK.yazi, background: `linear-gradient(125deg, ${RENK.zemin} 0%, ${RENK.gok} 40%, ${RENK.gok2} 100%)` }}>
      {v.ruzgar && <Ruzgar plate={il.plate} en={width} boy={height} {...v.ruzgar} />}
      <div style={{ display: "flex", flexDirection: "column", width: 400 }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <Ust o={0.82} />
          <Plaka plate={il.plate} o={0.78} />
        </div>
        <div style={{ marginTop: 18, fontFamily: "Display", fontSize: punto, lineHeight: 1.15, letterSpacing: -punto * 0.035 }}>{il.name}</div>
        <div style={{ display: "flex", flex: 1, alignItems: "center", justifyContent: "center" }}>
          <Cizim plate={il.plate} il={il} en={400} boy={330} renk={v.noktaRengi} />
        </div>
      </div>
      <div style={{ display: "flex", flexDirection: "column", flex: 1, justifyContent: "center" }}>
        <Tablo satirlar={v.satirlar} o={v.satirlar.length > 3 ? 0.78 : 0.82} />
        <div style={{ marginTop: 18, fontSize: 22, fontWeight: 600 }}>{v.zaman}</div>
        <Kaynaklar liste={v.kaynaklar} punto={17} />
      </div>
    </div>
  );
}

// --- Üretim ve önbellek -----------------------------------------------------------

async function uret(il: Il, boyut: Boyut): Promise<ArrayBuffer | null> {
  const { snapshot } = await getSnapshot();
  const v = snapshot && ozetle(il.plate, snapshot);
  if (!v) return null;
  const gorsel = new ImageResponse(boyut === "dikey" ? <Dikey il={il} v={v} /> : <Yatay il={il} v={v} />, {
    ...BOYUTLAR[boyut],
    fonts: await fontlar(),
  });
  return gorsel.arrayBuffer();
}

export const ONBELLEK_SN = 600;
const bellek = new Map<string, { son: number; gorsel: Promise<ArrayBuffer | null> }>();

/** İlin adı; plaka 1–81 arasında tam sayı değilse null. */
export function ilBul(plaka: string): Il | null {
  if (!/^\d{1,2}$/.test(plaka)) return null;
  return (provinces as Il[]).find((p) => p.plate === Number(plaka)) ?? null;
}

/**
 * Görsel 10 dakika saklanır; süre dolunca eskisi verilmez, yenisi üretilir
 * (ISR süresi dolan görseli bir kez daha verirdi: günler öncesinin verisi
 * paylaşılabilirdi). Veri okunamazsa null döner ve saklanmaz.
 */
export function ilGorseli(il: Il, boyut: Boyut): Promise<ArrayBuffer | null> {
  const anahtar = `${il.plate}-${boyut}`;
  const kayit = bellek.get(anahtar);
  if (kayit && kayit.son > Date.now()) return kayit.gorsel;
  const gorsel = uret(il, boyut);
  bellek.set(anahtar, { son: Date.now() + ONBELLEK_SN * 1000, gorsel });
  const sil = () => bellek.delete(anahtar);
  gorsel.then((g) => g === null && sil(), sil);
  return gorsel;
}
