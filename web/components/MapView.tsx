"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import maplibregl from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import {
  CATEGORIES,
  categorize,
  dominantPollutant,
  POLLUTANT_LABELS,
  TRAFFIC_LEVELS,
  TRAFFIC_RANGES,
  trafficLevel,
} from "@/lib/aqi";
import {
  AIR_RAMP,
  currentTheme,
  MARKER_RING,
  METEO_DOT,
  onThemeChange,
  NO_DATA,
  STATUS,
  TRAFFIC_RAMP,
  type StatusKey,
  type Theme,
} from "@/lib/palette";
import provinces from "@/data/provinces.json";
import { locative, locativePast } from "@/lib/tr";
import { firstSymbolLayer, FLOW_TILES, HARITA_DILI, STYLE_URL, TOMTOM_KEY } from "@/lib/harita";
import { sinirlariYukle, type Sinirlar } from "@/lib/sinirlar";
import type { YogunYer } from "@/lib/yogunluk";
import { AYAR_OLAYI, hareketAzalt } from "@/lib/erisilebilirlik";
import { ilAdlariniYaz } from "@/lib/ilAdlari";
import { mobilMi } from "@/lib/altPanel";
import { IconRoad, IconThermo, IconWind, WindArrow } from "@/components/Icons";
import IlKarti, { type Katman, type Sira } from "@/components/IlKarti";
import { fmt, windFrom } from "@/lib/bicim";
import IlArama from "@/components/IlArama";
import KonumBul from "@/components/KonumBul";
import ZamanCubugu from "@/components/ZamanCubugu";
import { IlimKisayolu } from "@/components/IlimDugmesi";
import { haritaSorgusu, ilOku, katmanOku } from "@/lib/haritaAdresi";
import { karisimCumlesi, KARISIM, karisimKoyulugu, karisimLevel, OLCEK_UCLARI } from "@/lib/karisim";
import { saatAdi, saatCumlede, saatYaz, useSon24, type Son24Saat } from "@/lib/son24";
import Terim from "@/components/Terim";
import HavaKaynagi from "@/components/HavaKaynagi";
import { eskiOlcum, gunlukOrtalama, olcumSuresi } from "@/lib/havaKaynagi";

type Layer = Katman;
type Province = { plate: number; name: string; lat: number; lon: number };

/**
 * MİMARİ NOTU
 *
 * Trafik iki katmandan oluşur:
 *  1. GÖRSEL: TomTom Flow Tiles, tarayıcıdan doğrudan (günde 50.000 ücretsiz).
 *  2. SAYISAL: 81 il merkezindeki örneklem noktaları (Firestore).
 *
 * Hava kalitesi yalnızca ÖLÇÜM verisiyle gösterilir (CLAUDE.md, karar 1):
 *  - Uzaktan (zoom < STATION_ZOOM): il noktaları = resmî istasyonların medyanı.
 *  - Yakından (zoom ≥ STATION_ZOOM): tek tek istasyonlar.
 *
 * Meteoroloji (Open-Meteo, model): karışım yüksekliği ve rüzgâr. Analizde
 * kontrol değişkenidir; haritada tek renkle, koyuluk = karışım yüksekliğinin
 * düşüklüğü olarak gösterilir (HKİ rampasıyla karışmaz).
 *
 * Taban harita: OpenFreeMap vektör (anahtarsız). Metin katmanı (glyphs)
 * EKLEMEYİN; dış font sunucusu haritayı bozmuştu (karar 6).
 */

const STATION_ZOOM = 7.5;
const LIST_PREVIEW = 10;

const PROVINCES = provinces as Province[];

// --- Biçimlendirme ------------------------------------------------------------

function esc(s: unknown): string {
  return String(s ?? "").replace(/[&<>"]/g, (c) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]!)
  );
}

function trTime(iso?: string | null, withDate = true): string {
  if (!iso) return "";
  return new Date(iso).toLocaleString("tr-TR", {
    timeZone: "Europe/Istanbul",
    hour: "2-digit",
    minute: "2-digit",
    ...(withDate ? { day: "numeric", month: "short" } : {}),
  });
}

function statusBadge(status: StatusKey, label: string): string {
  const s = STATUS[status];
  return `<span class="sa-status"><i style="color:${s.color}">${s.icon}</i>${label}</span>`;
}

function pollutantRows(rec: any): string {
  return (["pm10", "pm2_5", "nitrogen_dioxide", "ozone", "sulphur_dioxide"] as const)
    .filter((k) => rec[k] != null)
    .map(
      (k) =>
        `<div class="sa-tip-row"><span>${POLLUTANT_LABELS[k]}${olcumSuresi(rec, k) && ` (${olcumSuresi(rec, k)})`}</span><b>${Number(rec[k]).toFixed(1)}</b></div>`
    )
    .join("");
}

/** Üzerine gelince açılan kısa kutu; ayrıntılar tıklanınca il kartında. */
const IPUCU = `<div class="sa-tip-hint">Ayrıntılar için tıklayın</div>`;


function airTooltip(name: string, rec: any, plate: number): string {
  const dom = rec && rec.source === "station" ? dominantPollutant(rec) : null;
  const eski = eskiOlcum(rec);
  if (!dom && eski) {
    return `<div class="sa-tip"><div class="sa-tip-name">${esc(name)}</div>
      <div class="sa-tip-value">${Math.round(eski.pm10)}<span>µg/m³ PM10 (24 saatlik)</span></div>
      <div class="sa-tip-empty">Güncel değil. Son ölçüm: ${eski.zaman}</div>${IPUCU}</div>`;
  }
  if (!dom) {
    return `<div class="sa-tip"><div class="sa-tip-name">${esc(name)}</div>
      <div class="sa-tip-empty">Bu ilde şu an güncel resmî ölçüm yok.</div>${IPUCU}</div>`;
  }
  return `<div class="sa-tip">
    <div class="sa-tip-name">${esc(name)}</div>
    ${statusBadge(dom.category.status, dom.category.label)}
    <div class="sa-tip-value">${Math.round(dom.value)}<span>µg/m³ ${POLLUTANT_LABELS[dom.pollutant]}</span></div>
    <div class="sa-tip-rows">${pollutantRows(rec)}</div>
    <div class="sa-tip-source">${rec.station_count} resmî istasyonun medyanı</div>
    <div class="sa-tip-note">${dom.category.advice}</div>
    ${IPUCU}
  </div>`;
}

function stationTooltip(s: any): string {
  const dom = dominantPollutant(s);
  if (!dom) return "";
  const kind =
    s.sensor_type === "low_cost"
      ? "Düşük maliyetli sensör, il değerine katılmaz"
      : "Resmî izleme istasyonu";
  return `<div class="sa-tip">
    <div class="sa-tip-name">${esc(s.station_name)}</div>
    <div class="sa-tip-sub">${esc(s.province)}. ${kind}</div>
    ${statusBadge(dom.category.status, dom.category.label)}
    <div class="sa-tip-value">${Math.round(dom.value)}<span>µg/m³ ${POLLUTANT_LABELS[dom.pollutant]}</span></div>
    <div class="sa-tip-rows">${pollutantRows(s)}</div>
    <div class="sa-tip-source">Ölçüm: ${trTime(s.measured_at)}${s.provider ? `, ${esc(s.provider)}` : ""}</div>
  </div>`;
}

function trafficTooltip(name: string, t: any, plate: number): string {
  const lvl = trafficLevel(t?.idx);
  if (!t || !lvl) {
    return `<div class="sa-tip"><div class="sa-tip-name">${esc(name)}</div>
      <div class="sa-tip-empty">Bu il merkezinde trafik ölçümü alınamadı.</div>${IPUCU}</div>`;
  }
  return `<div class="sa-tip">
    <div class="sa-tip-name">${esc(name)}</div>
    ${statusBadge(lvl.status, lvl.label)}
    <div class="sa-tip-value">%${Math.round(t.idx * 100)}<span>tıkanıklık</span></div>
    <div class="sa-tip-rows">
      <div class="sa-tip-row"><span>Ölçülen hız</span><b>${t.cur} km/s</b></div>
      <div class="sa-tip-row"><span>Serbest akış hızı</span><b>${t.free} km/s</b></div>
    </div>
    ${t.low_conf ? `<div class="sa-tip-note">Ölçüm güveni düşük: sıralamaya ve analize katılmaz.</div>` : ""}
    ${IPUCU}
  </div>`;
}

function meteoTooltip(name: string, w: any, plate: number): string {
  if (!w || w.boundary_layer_height == null) {
    return `<div class="sa-tip"><div class="sa-tip-name">${esc(name)}</div>
      <div class="sa-tip-empty">Bu il için meteoroloji verisi yok.</div>${IPUCU}</div>`;
  }
  const rows = [
    w.wind_speed_10m != null && w.wind_direction_10m != null
      ? `<div class="sa-tip-row"><span>Rüzgâr</span><b>${fmt(w.wind_speed_10m)} km/s, ${windFrom(w.wind_direction_10m)}</b></div>`
      : "",
    w.temperature_2m != null ? `<div class="sa-tip-row"><span>Sıcaklık</span><b>${fmt(w.temperature_2m)} °C</b></div>` : "",
    w.relative_humidity_2m != null ? `<div class="sa-tip-row"><span>Nem</span><b>%${Math.round(w.relative_humidity_2m)}</b></div>` : "",
  ].join("");
  // Önce sade cümle (KARISIM kademesi), sonra sayı; il kartıyla aynı dil
  return `<div class="sa-tip">
    <div class="sa-tip-name">${esc(name)}</div>
    <div class="sa-tip-lead">${karisimCumlesi(karisimLevel(w.boundary_layer_height))}</div>
    <div class="sa-tip-value">${fmt(w.boundary_layer_height, 0)}<span>metre karışım yüksekliği</span></div>
    <div class="sa-tip-rows">${rows}</div>
    <div class="sa-tip-note">Model verisi (Open-Meteo), kirlilik ölçümü değildir.</div>
    ${IPUCU}
  </div>`;
}

// --- Geçmiş saat ("Son 24 saat" çubuğu) --------------------------------------

/** Güncel olmayan son ölçümün (karar 32) solukluğu. */
const ESKI_OPAKLIK = 0.4;

/** Hava katmanında çubuk için en az bu kadar ilde güncel resmî ölçüm gerekir (karar 1). */
const GECMIS_HAVA_EN_AZ_IL = 10;

type IlVerisi = { air: Map<number, any>; traffic: Map<number, any>; weather: Map<number, any> };

/** Geçmiş saati canlı verinin biçimine çevirir; kaydı olmayan il haritaya hiç girmez. */
function saatVerisi(s: Son24Saat): IlVerisi {
  const v: IlVerisi = { air: new Map(), traffic: new Map(), weather: new Map() };
  for (const { plate } of PROVINCES) {
    const i = plate - 1;
    const idx = s.trafik?.v[i];
    const pm10 = s.pm10?.v[i];
    const blh = s.karisim?.v[i];
    if (idx != null) v.traffic.set(plate, { plate, idx });
    if (pm10 != null) v.air.set(plate, { plate, pm10, source: "station" });
    if (blh != null) {
      v.weather.set(plate, {
        plate,
        boundary_layer_height: blh,
        wind_speed_10m: s.ruzgar?.[i] ?? null,
        wind_direction_10m: s.yon?.[i] ?? null,
      });
    }
  }
  return v;
}

/** İlin geçmiş saatteki değeri, kısa: "%45 tıkanıklık". Kayıt yoksa null. */
function gecmisDegeri(layer: Katman, veri: IlVerisi, plate: number): string | null {
  if (layer === "traffic") {
    const t = veri.traffic.get(plate);
    return t ? `%${Math.round(t.idx * 100)} tıkanıklık (${trafficLevel(t.idx)!.label.toLocaleLowerCase("tr")})` : null;
  }
  if (layer === "meteo") {
    const w = veri.weather.get(plate);
    return w ? `karışım yüksekliği ${fmt(w.boundary_layer_height, 0)} m` : null;
  }
  const a = veri.air.get(plate);
  return a ? `PM10 ${fmt(a.pm10, 0)} µg/m³` : null;
}

function gecmisTooltip(name: string, saat: string, deger: string | null): string {
  return `<div class="sa-tip"><div class="sa-tip-name">${esc(name)}</div>
    <div class="sa-tip-sub">${esc(saat)} (geçmiş)</div>
    ${deger ? `<div class="sa-tip-lead">${esc(deger)}</div>` : `<div class="sa-tip-empty">Bu saatte bu ilden kayıt yok.</div>`}</div>`;
}

// --- Sıralama listesi verisi -------------------------------------------------

type Ranked = {
  plate: number;
  name: string;
  value: number;
  display: string;
  unit: string;
  level: number;
  share: number; // çubuk uzunluğu, 0–1
  /** Meteoroloji: rüzgârın estiği yöne açı (derece) ve hız metni. */
  wind?: { to: number; text: string };
};

function rankAir(airByPlate: Map<number, any>): Ranked[] {
  const rows: Omit<Ranked, "share">[] = [];
  for (const p of PROVINCES) {
    const rec = airByPlate.get(p.plate);
    if (!rec || rec.source !== "station") continue;
    const dom = dominantPollutant(rec);
    if (!dom) continue;
    rows.push({
      plate: p.plate,
      name: p.name,
      value: dom.value,
      display: String(Math.round(dom.value)),
      unit: POLLUTANT_LABELS[dom.pollutant],
      level: dom.category.level,
    });
  }
  rows.sort((a, b) => b.level - a.level || b.value - a.value);
  const max = Math.max(1, ...rows.map((r) => r.value));
  return rows.map((r) => ({ ...r, share: r.value / max }));
}

function rankTraffic(trafficByPlate: Map<number, any>): Ranked[] {
  const rows: Ranked[] = [];
  for (const p of PROVINCES) {
    const t = trafficByPlate.get(p.plate);
    if (!t || t.idx == null || t.low_conf) continue;
    const lvl = trafficLevel(t.idx)!;
    rows.push({
      plate: p.plate,
      name: p.name,
      value: t.idx,
      display: `%${Math.round(t.idx * 100)}`,
      unit: "",
      level: lvl.level,
      share: Math.max(0.02, t.idx),
    });
  }
  return rows.sort((a, b) => b.value - a.value);
}

/** En düşük karışım yüksekliği önce: kirleticilerin en kolay biriktiği iller. */
function rankMeteo(weatherByPlate: Map<number, any>): Ranked[] {
  const rows: Omit<Ranked, "share">[] = [];
  for (const p of PROVINCES) {
    const w = weatherByPlate.get(p.plate);
    if (!w || w.boundary_layer_height == null) continue;
    rows.push({
      plate: p.plate,
      name: p.name,
      value: w.boundary_layer_height,
      display: fmt(w.boundary_layer_height, 0),
      unit: "m",
      level: 0,
      wind:
        w.wind_speed_10m != null && w.wind_direction_10m != null
          ? { to: (w.wind_direction_10m + 180) % 360, text: fmt(w.wind_speed_10m) }
          : undefined,
    });
  }
  rows.sort((a, b) => a.value - b.value);
  const max = Math.max(1, ...rows.map((r) => r.value));
  return rows.map((r) => ({ ...r, share: Math.max(0.03, r.value / max) }));
}

// --- Türkiye'nin tamamı ve il alanları --------------------------------------

/** Açılışta ve "Tüm Türkiye" düğmesinde sığdırılan kutu: [batı, güney], [doğu, kuzey]. */
const TURKIYE: [[number, number], [number, number]] = [[25.6, 35.8], [44.9, 42.2]];

/** Küçük kenar boşluğu; altta lejantın örttüğü yer de katılır (güney kıyısı altında kalmasın). */
function turkiyeBoslugu(kutu: HTMLElement) {
  const k = kutu.getBoundingClientRect();
  if (mobilMi()) {
    // Telefonda lejant haritanın altındadır; üstte düğmeler, altta yakınlaştırma durur
    const dugmeler = kutu.parentElement?.querySelector(".harita-ust")?.getBoundingClientRect();
    const ust = dugmeler ? dugmeler.bottom - k.top + 6 : 16;
    return { top: Math.round(Math.min(ust, k.height * 0.35)), left: 8, right: 8, bottom: 54 };
  }
  const lejant = kutu.parentElement?.querySelector(".legend")?.getBoundingClientRect();
  const alt = lejant ? k.bottom - lejant.top + 8 : 16;
  // Basık pencerede lejant haritayı küçültmesin
  return { top: 16, left: 16, right: 16, bottom: Math.round(Math.min(Math.max(16, alt), k.height * 0.35)) };
}

/** İl boyasının saydamlığı; meteorolojide noktanın "op" değeriyle çarpılır. */
const BOYA_OPAKLIK = 0.5;
/**
 * Sınırlar sadeleştirilmiş: yakından bakınca gerçek sınırdan sapar. Boya ve
 * il çizgileri bu yakınlıklar arasında yavaşça kaybolur.
 */
const BOYA_TAM = 7;
const BOYA_SON = 9;

/** Yakınlaştıkça `deger`den 0'a inen saydamlık (MapLibre ifadesi). */
const solan = (deger: unknown): any => ["interpolate", ["linear"], ["zoom"], BOYA_TAM, deger, BOYA_SON, 0];

type IlRengi = { color: string; hasData: boolean; op: number };

/** Vurgu (hover/selected) hem il noktasına hem il alanına uygulanır. */
function ilDurumu(m: maplibregl.Map, plate: number, durum: Record<string, boolean>) {
  for (const source of ["provinces", "il-alanlari"]) {
    if (m.getSource(source)) m.setFeatureState({ source, id: plate }, durum);
  }
}

// --- İl kartının haritada kapladığı yer ------------------------------------

/**
 * Kartın örttüğü kenar boşluğu (piksel). Masaüstünde kart haritanın sol
 * üstünde, telefonda ekranın altından açılır (globals.css, .il-karti).
 */
function kartBoslugu(m: maplibregl.Map) {
  const c = m.getContainer();
  if (mobilMi()) {
    // Sayfa en üstteyken özet yüksekliğindeki kartın haritaya bindiği kadarı;
    // çoğu telefonda hiç binmez. Kart henüz açılmadıysa yaklaşık yükseklik.
    const ozet = parseFloat(document.documentElement.style.getPropertyValue("--ik-ozet")) || 260;
    const ortulen = c.getBoundingClientRect().bottom + window.scrollY - (window.innerHeight - ozet);
    const b = turkiyeBoslugu(c);
    return { ...b, bottom: Math.round(Math.max(b.bottom, Math.min(ortulen + 12, c.clientHeight * 0.5))) };
  }
  return { top: 30, right: 60, bottom: 30, left: Math.min(430, Math.round(c.clientWidth * 0.5)) };
}

/**
 * Hedefi kartın dışında kalan alanın ortasına getiren kaydırma. `padding`
 * yerine `offset`: MapLibre'de padding kalıcıdır, kart kapanınca da kalır.
 */
function kartKaydirma(m: maplibregl.Map): [number, number] {
  const b = kartBoslugu(m);
  return [Math.round((b.left - b.right) / 2), Math.round((b.top - b.bottom) / 2)];
}

/** Nokta kartın altında kalıyorsa (ya da `zorla`) haritayı kaydırır. */
function gorunurYap(m: maplibregl.Map, lngLat: [number, number], zorla: boolean, zoom?: number) {
  const b = kartBoslugu(m);
  const c = m.getContainer();
  const nokta = m.project(lngLat);
  const ortuluyor = nokta.x < b.left || nokta.y > c.clientHeight - b.bottom;
  if (!zorla && !ortuluyor) return;
  m.flyTo({ center: lngLat, zoom: zoom ?? m.getZoom(), offset: kartKaydirma(m), duration: hareketAzalt() ? 0 : 900 });
}

// --- Bileşen -----------------------------------------------------------------

export default function MapView({ snapshot }: { snapshot: any }) {
  const container = useRef<HTMLDivElement>(null);
  const map = useRef<maplibregl.Map | null>(null);
  const hoverPopup = useRef<maplibregl.Popup | null>(null);
  const clickPopup = useRef<maplibregl.Popup | null>(null);
  // Farenin üzerindeki il (plaka) ve istasyon (özellik kimliği)
  const hovered = useRef<{ il: number | null; istasyon: number | null }>({ il: null, istasyon: null });
  // İl sınırları sonradan gelir; harita onları beklemez
  const [sinirlar, setSinirlar] = useState<Sinirlar | null>(null);
  // Bilgi kartı açık olan il (plaka); null = kapalı
  const [secili, setSecili] = useState<number | null>(null);
  const seciliOnceki = useRef<number | null>(null);

  const airRows: any[] = snapshot?.air_province ?? [];
  const airByPlate = useMemo(() => new Map<number, any>(airRows.map((r) => [r.plate, r])), [snapshot]);
  const trafficByPlate = useMemo(
    () => new Map<number, any>((snapshot?.traffic ?? []).map((r: any) => [r.plate, r])),
    [snapshot]
  );
  const weatherByPlate = useMemo(
    () => new Map<number, any>((snapshot?.weather ?? []).map((r: any) => [r.plate, r])),
    [snapshot]
  );
  const airRanked = useMemo(() => rankAir(airByPlate), [airByPlate]);
  const trafficRanked = useMemo(() => rankTraffic(trafficByPlate), [trafficByPlate]);
  const meteoRanked = useMemo(() => rankMeteo(weatherByPlate), [weatherByPlate]);

  /** Seçili ilin üç sıralamadaki yeri (il kartı için). */
  const siraOf = (list: Ranked[], plate: number): Sira => {
    const i = list.findIndex((r) => r.plate === plate);
    return i === -1 ? null : { pos: i + 1, total: list.length };
  };

  // Varsayılan katman: projenin odağı hava. Güncel hava ölçümü yoksa havanın
  // hareketiyle (meteoroloji) aç; o da yoksa trafikle (boş haritayla karşılamasın).
  const [layer, setLayer] = useState<Layer>(
    airRanked.length > 0 ? "air" : meteoRanked.length > 0 ? "meteo" : "traffic"
  );
  const [theme, setTheme] = useState<Theme>("light");
  /** Tema tarayıcıdan okunmadan harita kurulmaz; yoksa koyu temada bir an açık harita görünür. */
  const [temaOkundu, setTemaOkundu] = useState(false);
  /**
   * Yüklenmesi biten harita nesnesi. Boolean değil: tema değişince harita
   * yeniden kurulur ve aynı turda çalışan efektler eski "hazır" değerini
   * görür. Yeni harita yüklenmeden ona katman eklenirse MapLibre "Style is
   * not done loading" hatası verir (Katarakt profili, koyu tema). Efektler
   * bu yüzden `hazir === map.current` olup olmadığına bakar.
   */
  const [hazir, setHazir] = useState<maplibregl.Map | null>(null);
  // Tema değişince harita baştan kurulur; kullanıcının baktığı yer korunur
  const gorunum = useRef<{ center: [number, number]; zoom: number } | null>(null);
  const [showAll, setShowAll] = useState(false);
  // Yalnızca telefonda: lejant kapalı gelir, düğmeyle açılır. Masaüstünde hep görünür (CSS).
  const [lejantAcik, setLejantAcik] = useState(false);

  const stations = (snapshot?.air_stations ?? []).filter((s: any) => s.lat != null && s.lon != null);

  // --- "Son 24 saat": geçmiş saat seçiliyse harita, liste ve başlık ondan beslenir
  const zaman = useSon24();
  // WAQI değerlerinin geçmişi saklanmaz (karar 32): çubuk boş kalırdı
  const gecmisiOlanHava = Array.from(airByPlate.values()).filter(
    (r: any) => r.source === "station" && !gunlukOrtalama(r)
  ).length;
  const cubukVar = layer !== "air" || gecmisiOlanHava >= GECMIS_HAVA_EN_AZ_IL;
  const gecmisSaat = cubukVar && zaman.acik && zaman.secim !== null ? zaman.saatler[zaman.secim] : null;
  const gecmisAd = gecmisSaat ? saatAdi(gecmisSaat.ts) : null;
  const gecmisAlan = gecmisSaat?.[layer === "air" ? "pm10" : layer === "traffic" ? "trafik" : "karisim"];
  const gecmisKaynak = layer === "meteo" ? "model verisi" : "ölçümü"; // Open-Meteo ölçüm değildir
  const canli = useMemo<IlVerisi>(
    () => ({ air: airByPlate, traffic: trafficByPlate, weather: weatherByPlate }),
    [airByPlate, trafficByPlate, weatherByPlate]
  );
  /** Haritada ve listede gösterilen veri: canlı ya da seçili geçmiş saat. */
  const gorunen = useMemo(() => (gecmisSaat ? saatVerisi(gecmisSaat) : canli), [gecmisSaat, canli]);

  const ranked = useMemo(
    () =>
      layer === "air" ? rankAir(gorunen.air) : layer === "traffic" ? rankTraffic(gorunen.traffic) : rankMeteo(gorunen.weather),
    [layer, gorunen]
  );
  const barColor = (level: number) =>
    layer === "air" ? AIR_RAMP[theme][level] : layer === "traffic" ? TRAFFIC_RAMP[theme][level] : METEO_DOT[theme];

  /** İllerin seçili katmandaki rengi: noktalar ve il alanları aynısını kullanır. */
  const ilRenkleri = useMemo(() => {
    const renkler = new Map<number, IlRengi>();
    for (const p of PROVINCES) {
      let r: IlRengi = { color: "rgba(0,0,0,0)", hasData: false, op: 1 };
      if (layer === "meteo") {
        const blh = gorunen.weather.get(p.plate)?.boundary_layer_height;
        if (blh != null) r = { color: METEO_DOT[theme], hasData: true, op: karisimKoyulugu(blh) };
      } else if (layer === "air") {
        const rec = gorunen.air.get(p.plate);
        const dom = rec && rec.source === "station" ? dominantPollutant(rec) : null;
        const eski = eskiOlcum(rec);
        if (dom) r = { color: AIR_RAMP[theme][dom.category.level], hasData: true, op: 1 };
        else if (eski) r = { color: AIR_RAMP[theme][categorize("pm10", eski.pm10)!.level], hasData: true, op: ESKI_OPAKLIK };
      } else {
        const lvl = trafficLevel(gorunen.traffic.get(p.plate)?.idx);
        if (lvl) r = { color: TRAFFIC_RAMP[theme][lvl.level], hasData: true, op: 1 };
      }
      renkler.set(p.plate, r);
    }
    return renkler;
  }, [layer, theme, gorunen]);

  // Seçili katmanın kendi toplanma zamanı (snapshots/latest.updated, karar 12);
  // yoksa turun zamanı. Veri saatte bir toplanır: 90 dakikaya kadar "güncel".
  const TAZE_DAKIKA = 90;
  const katmanZamani: string | undefined =
    snapshot?.updated?.[layer === "air" ? "air" : layer === "traffic" ? "traffic" : "weather"] ?? snapshot?.ts;
  const updatedMinutes = katmanZamani ? (Date.now() - new Date(katmanZamani).getTime()) / 60000 : null;
  // İstasyon değerleri kaynağa birkaç saat gecikmeyle gelir: hava katmanında
  // toplama zamanı değil, en son ölçümün zamanı yazılır.
  const sonHavaOlcumu = ((snapshot as any)?.air_province ?? []).reduce(
    (son: string | null, r: any) => (r.measured_at && (!son || r.measured_at > son) ? r.measured_at : son),
    null
  ) as string | null;
  const isFresh = updatedMinutes != null && updatedMinutes < TAZE_DAKIKA;

  // --- Paylaşılabilir adres: /harita?il=34&katman=trafik -------------------
  // Adres yalnızca tarayıcıda okunur: sunucu sayfası searchParams'a bakarsa
  // /harita dinamikleşir, 5 dakikalık önbellek (revalidate) bozulur.
  // İlk çizim varsayılanla yapılır (hydration), adres useEffect içinde uygulanır.
  const [adresOkundu, setAdresOkundu] = useState(false);
  /** Adresle gelen il: harita yüklenince oraya gidilir (karar 20). */
  const acilisIli = useRef<number | null>(null);

  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    const k = katmanOku(q.get("katman"));
    const il = ilOku(q.get("il"), PROVINCES);
    if (k) setLayer(k);
    if (il != null) {
      acilisIli.current = il;
      setSecili(il); // kart hemen açılır; harita hareketi yüklenince
    }
    setAdresOkundu(true);
  }, []);

  // Seçim değişince adresi güncelle (geçmişe yeni kayıt eklemeden).
  // Geçersiz il/katman burada temizlenir; kart kapanınca il çıkar.
  useEffect(() => {
    if (!adresOkundu) return;
    const sorgu = haritaSorgusu(window.location.search, layer, secili);
    if (sorgu !== window.location.search) {
      window.history.replaceState(null, "", `${window.location.pathname}${sorgu}${window.location.hash}`);
    }
  }, [adresOkundu, layer, secili]);

  // Temayı izle: sistem teması ve sitedeki seçim (üst menü, erişilebilirlik paneli)
  useEffect(() => {
    setTheme(currentTheme());
    setTemaOkundu(true);
    return onThemeChange(() => setTheme(currentTheme()));
  }, []);

  // İl sınırlarını arka planda getir. Gelmezse harita noktalarla çalışır.
  useEffect(() => {
    let iptal = false;
    sinirlariYukle()
      .then((s) => !iptal && setSinirlar(s))
      .catch(() => {});
    return () => {
      iptal = true;
    };
  }, []);

  // --- Harita kurulumu ------------------------------------------------------
  useEffect(() => {
    if (!container.current || !temaOkundu) return;
    const m = new maplibregl.Map({
      container: container.current,
      style: STYLE_URL[theme],
      // İlk açılış: Türkiye'nin tamamı. Tema değişince: kullanıcının baktığı yer.
      ...(gorunum.current ?? { bounds: TURKIYE, fitBoundsOptions: { padding: turkiyeBoslugu(container.current) } }),
      minZoom: 3, // telefonda Türkiye'nin tamamı ~3,6'da sığar
      maxZoom: 16,
      attributionControl: { compact: true },
      locale: HARITA_DILI,
    });
    map.current = m;
    // Sağ üstte: il kartı sol üstte açılır, lejant sol altta
    m.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-right");
    let kaynakSayaci: ReturnType<typeof setTimeout> | undefined;
    m.on("load", () => {
      setHazir(m);
      // Telefonda harita kaynağı yazısı 5 saniye sonra "i" düğmesine küçülür
      // (OSM atıf kuralları izin verir); MapLibre de harita kaydırılınca aynısını yapar
      if (mobilMi()) {
        kaynakSayaci = setTimeout(
          () => m.getContainer().querySelector(".maplibregl-ctrl-attrib")?.classList.remove("maplibregl-compact-show"),
          5000
        );
      }
    });
    // Koyu taban harita stili olmayan bir simgeye ("circle-11") başvuruyor;
    // boş bir görselle karşıla ki konsol uyarıyla dolmasın
    m.on("styleimagemissing", (e) => {
      if (!m.hasImage(e.id)) m.addImage(e.id, { width: 1, height: 1, data: new Uint8Array(4) });
    });

    let fellBack = false;
    m.on("error", () => {
      if (theme === "dark" && !fellBack && !m.isStyleLoaded()) {
        fellBack = true;
        m.setStyle(STYLE_URL.light);
      }
    });

    hoverPopup.current = new maplibregl.Popup({
      closeButton: false,
      closeOnClick: false,
      offset: 14,
      className: "sa-popup",
      maxWidth: "270px",
    });

    return () => {
      clearTimeout(kaynakSayaci);
      setHazir(null);
      gorunum.current = { center: m.getCenter().toArray() as [number, number], zoom: m.getZoom() };
      hovered.current = { il: null, istasyon: null };
      seciliOnceki.current = null;
      hoverPopup.current?.remove();
      clickPopup.current?.remove();
      // Stil hâlâ yükleniyorsa (tema hızlı değiştirildi) MapLibre yüklemeyi
      // iptal eder ve dinleyicisi kalmayan stil "AbortError"ı konsola hata
      // olarak yazar. İptal beklenen bir durum: sessizce yut.
      m.style?.on("error", () => {});
      m.remove();
      map.current = null;
    };
  }, [theme, temaOkundu]);

  // --- TomTom trafik katmanı ------------------------------------------------
  useEffect(() => {
    const m = map.current;
    if (!m || hazir !== m || !TOMTOM_KEY) return;
    if (!m.getSource("tomtom-flow")) {
      m.addSource("tomtom-flow", {
        type: "raster",
        tiles: [FLOW_TILES],
        tileSize: 256,
        attribution: "Trafik © TomTom",
      });
      m.addLayer(
        {
          id: "tomtom-flow",
          type: "raster",
          source: "tomtom-flow",
          paint: { "raster-opacity": theme === "dark" ? 0.9 : 0.85 },
        },
        firstSymbolLayer(m)
      );
    }
    // Yol çizgileri yalnızca şu ana aittir: geçmiş saat gösterilirken gizlenir
    m.setLayoutProperty("tomtom-flow", "visibility", layer === "traffic" && !gecmisSaat ? "visible" : "none");
  }, [hazir, layer, theme, gecmisSaat]);

  // --- İl noktaları ve istasyonlar ------------------------------------------
  useEffect(() => {
    const m = map.current;
    if (!m || hazir !== m || !snapshot) return;

    const provinceFeatures = PROVINCES.map((p) => {
      const tooltip = gecmisAd
        ? gecmisTooltip(p.name, gecmisAd, gecmisDegeri(layer, gorunen, p.plate))
        : layer === "meteo"
          ? meteoTooltip(p.name, weatherByPlate.get(p.plate), p.plate)
          : layer === "air"
            ? airTooltip(p.name, airByPlate.get(p.plate), p.plate)
            : trafficTooltip(p.name, trafficByPlate.get(p.plate), p.plate);
      return {
        type: "Feature" as const,
        id: p.plate,
        geometry: { type: "Point" as const, coordinates: [p.lon, p.lat] },
        properties: { name: p.name, ...ilRenkleri.get(p.plate)!, tooltip },
      };
    });

    const stationFeatures = stations.map((s: any, i: number) => {
      const dom = dominantPollutant(s);
      return {
        type: "Feature" as const,
        id: i + 1,
        geometry: { type: "Point" as const, coordinates: [s.lon, s.lat] },
        properties: {
          color: dom ? AIR_RAMP[theme][dom.category.level] : "rgba(0,0,0,0)",
          lowCost: s.sensor_type === "low_cost",
          tooltip: stationTooltip(s),
        },
      };
    });

    const provinceData = { type: "FeatureCollection" as const, features: provinceFeatures };
    const stationData = { type: "FeatureCollection" as const, features: stationFeatures };
    const hover = ["boolean", ["feature-state", "hover"], false];
    const selected = ["boolean", ["feature-state", "selected"], false];
    const vurgu = ["any", hover, selected];

    if (!m.getSource("provinces")) {
      m.addSource("provinces", { type: "geojson", data: provinceData as any });
      m.addSource("stations", { type: "geojson", data: stationData as any });

      m.addLayer({
        id: "province-circles",
        type: "circle",
        source: "provinces",
        paint: {
          "circle-radius": [
            "interpolate", ["linear"], ["zoom"],
            3, ["case", vurgu, 5, 3.5],
            4, ["case", vurgu, 7, 5],
            6, ["case", vurgu, 11, 7.5],
            9, ["case", vurgu, 17, 12],
            12, ["case", vurgu, 24, 18],
          ] as any,
          "circle-color": ["get", "color"] as any,
          "circle-opacity": ["coalesce", ["get", "op"], 1] as any,
          // Kartı açık il: kalın, koyu halka (renkten bağımsız işaret)
          "circle-stroke-color": [
            "case", selected, theme === "dark" ? "#ffffff" : "#0f1d2b",
            ["get", "hasData"], MARKER_RING[theme], NO_DATA[theme].stroke,
          ] as any,
          "circle-stroke-width": ["case", selected, 3.5, ["get", "hasData"], 2, 1.5] as any,
        },
      });

      m.addLayer({
        id: "station-circles",
        type: "circle",
        source: "stations",
        minzoom: STATION_ZOOM,
        paint: {
          "circle-radius": [
            "interpolate", ["linear"], ["zoom"],
            STATION_ZOOM, ["case", hover, 8, 5.5],
            11, ["case", hover, 12, 8],
            14, ["case", hover, 16, 11],
          ] as any,
          "circle-color": ["get", "color"] as any,
          // Düşük maliyetli sensörler: kesik görünüm yerine daha ince halka
          "circle-stroke-color": MARKER_RING[theme],
          "circle-stroke-width": ["case", ["get", "lowCost"], 0.75, 1.75] as any,
        },
      });

      /**
       * İmlecin altındakiler. Katman başına ayrı dinleyici yerine tek sorgu:
       * istasyon, il noktası ve il alanı üst üste durur; ayrı dinleyiciler
       * istasyona tıklanınca altındaki ili de açardı.
       */
      const altindakiler = (nokta: maplibregl.PointLike) => {
        const layers = ["station-circles", "province-circles", "il-boya"].filter((id) => m.getLayer(id));
        const bulunan = m.queryRenderedFeatures(nokta, { layers });
        const ilk = (id: string) => bulunan.find((f) => f.layer.id === id);
        const istasyon = ilk("station-circles");
        return {
          istasyon: istasyon?.properties?.tooltip ? istasyon : undefined, // ölçümü olmayan istasyon
          nokta: ilk("province-circles"),
          alan: ilk("il-boya"),
        };
      };

      const uzerinde = (il: number | null, istasyon: number | null) => {
        const h = hovered.current;
        if (h.il !== il) {
          if (h.il != null) ilDurumu(m, h.il, { hover: false });
          if (il != null) ilDurumu(m, il, { hover: true });
        }
        if (h.istasyon !== istasyon) {
          if (h.istasyon != null) m.setFeatureState({ source: "stations", id: h.istasyon }, { hover: false });
          if (istasyon != null) m.setFeatureState({ source: "stations", id: istasyon }, { hover: true });
        }
        hovered.current = { il, istasyon };
      };

      m.on("mousemove", (e) => {
        // Dokunmatik ekranda dokunuş da "mousemove" üretir; vurgu takılı kalmasın
        if (window.matchMedia("(hover: none)").matches) return;
        const { istasyon, nokta, alan } = altindakiler(e.point);
        uzerinde(((nokta ?? alan)?.id as number) ?? null, (istasyon?.id as number) ?? null);
        m.getCanvas().style.cursor = istasyon || nokta || alan ? "pointer" : "";
        // Bilgi kutusu yalnızca noktalarda; il alanında yalnızca sınır belirginleşir
        const f = istasyon ?? nokta;
        if (f) hoverPopup.current!.setLngLat((f.geometry as any).coordinates).setHTML(f.properties!.tooltip).addTo(m);
        else hoverPopup.current?.remove();
      });
      m.on("mouseout", () => {
        uzerinde(null, null);
        m.getCanvas().style.cursor = "";
        hoverPopup.current?.remove();
      });
      m.on("click", (e) => {
        const { istasyon, nokta, alan } = altindakiler(e.point);
        if (!istasyon && !nokta && !alan) return;
        hoverPopup.current?.remove();
        clickPopup.current?.remove();
        if (istasyon) {
          clickPopup.current = new maplibregl.Popup({ offset: 14, className: "sa-popup", maxWidth: "270px" })
            .setLngLat((istasyon.geometry as any).coordinates)
            .setHTML(istasyon.properties!.tooltip)
            .addTo(m);
          return;
        }
        // İl: ayrıntılı bilgi kartı. Kart tıklanan yeri örtecekse harita kayar;
        // il merkezine değil tıklanan yere bakılır, yakındayken görünüm sıçramasın.
        setSecili((nokta ?? alan)!.id as number);
        gorunurYap(m, nokta ? (nokta.geometry as any).coordinates : e.lngLat.toArray(), false);
      });
    } else {
      (m.getSource("provinces") as maplibregl.GeoJSONSource).setData(provinceData as any);
      (m.getSource("stations") as maplibregl.GeoJSONSource).setData(stationData as any);
    }

    hoverPopup.current?.remove(); // açık ipucu önceki saatin değeriyle kalmasın
    const showStations = layer === "air" && !gecmisSaat && stationFeatures.length > 0;
    m.setLayerZoomRange("province-circles", 0, showStations ? STATION_ZOOM : 24);
    m.setLayoutProperty("station-circles", "visibility", showStations ? "visible" : "none");
  }, [hazir, snapshot, layer, theme, gecmisSaat]);

  // --- İl alanları: verinin rengiyle yarı saydam boya ------------------------
  // Sınır dosyası sonradan gelir; harita hazır değilse (karar 20) beklenir.
  useEffect(() => {
    const m = map.current;
    if (!m || hazir !== m || !sinirlar || !m.getLayer("province-circles")) return;

    const data = {
      type: "FeatureCollection" as const,
      features: PROVINCES.filter((p) => sinirlar[p.plate]).map((p) => ({
        type: "Feature" as const,
        id: p.plate,
        // Her halka ayrı bir parça (ada, ayrık kara); dosyada iç boşluk yok
        geometry: { type: "MultiPolygon" as const, coordinates: sinirlar[p.plate].map((halka) => [halka]) },
        properties: ilRenkleri.get(p.plate)!,
      })),
    };

    const kaynak = m.getSource("il-alanlari") as maplibregl.GeoJSONSource | undefined;
    if (kaynak) {
      kaynak.setData(data as any);
      return;
    }

    // tolerance 0: iller ayrı ayrı sadeleştirilip aralarında boşluk oluşmasın
    m.addSource("il-alanlari", { type: "geojson", data: data as any, tolerance: 0 });
    // Sıra: taban harita < boya ve ince çizgiler < TomTom yolları < yazılar < noktalar
    const altina = ["tomtom-flow", firstSymbolLayer(m), "province-circles"].find((id) => id && m.getLayer(id));
    const hover = ["boolean", ["feature-state", "hover"], false];
    const selected = ["boolean", ["feature-state", "selected"], false];

    m.addLayer(
      {
        id: "il-boya",
        type: "fill",
        source: "il-alanlari",
        paint: {
          "fill-color": ["get", "color"] as any,
          "fill-opacity": solan(["case", ["get", "hasData"], ["*", BOYA_OPAKLIK, ["get", "op"]], 0]),
        },
      },
      altina
    );
    m.addLayer(
      {
        id: "il-cizgi",
        type: "line",
        source: "il-alanlari",
        paint: { "line-color": MARKER_RING[theme], "line-width": 1, "line-opacity": solan(0.7) },
      },
      altina
    );
    // Vurgu ayrı katmanda: komşu illerin ince çizgisi üstüne binmesin. Koyu
    // stilde taban haritanın yolları ve siyah il sınırları ilk yazı katmanından
    // sonra gelir; vurgu onların da üstünde, yer adlarının altında olmalı.
    const katmanlar = m.getStyle().layers;
    let yer = katmanlar.findIndex((l) => l.id === "province-circles");
    while (yer > 0 && katmanlar[yer - 1].type === "symbol") yer--;
    m.addLayer(
      {
        id: "il-vurgu",
        type: "line",
        source: "il-alanlari",
        layout: { "line-join": "round" },
        paint: {
          "line-color": theme === "dark" ? "#ffffff" : "#0f1d2b",
          "line-width": ["case", selected, 3, hover, 1.75, 0] as any,
          "line-opacity": solan(["case", ["any", selected, hover], 1, 0]),
        },
      },
      katmanlar[yer].id
    );
  }, [hazir, sinirlar, ilRenkleri, theme]);

  // --- İl adları --------------------------------------------------------------
  // Erişilebilirlik panelinden yazı boyutu/tipi değişince yeniden çizilir.
  const [yaziSurumu, setYaziSurumu] = useState(0);
  useEffect(() => {
    const degisti = () => setYaziSurumu((v) => v + 1);
    window.addEventListener(AYAR_OLAYI, degisti);
    return () => window.removeEventListener(AYAR_OLAYI, degisti);
  }, []);
  // Çubuk açılıp kapanınca masaüstünde harita alçalır/yükselir; Türkiye'nin
  // tamamına bakılıyorsa yeni yüksekliğe yeniden sığdırılır.
  const cubukAcik = cubukVar && zaman.acik;
  const tamBakis = useRef(false);
  const tamBakisiNotEt = () => {
    const m = map.current;
    const tam = m?.cameraForBounds(TURKIYE, { padding: turkiyeBoslugu(m.getContainer()) })?.zoom;
    tamBakis.current = !!m && tam != null && Math.abs(m.getZoom() - tam) < 0.2;
  };
  useEffect(() => {
    const m = map.current;
    if (!m || hazir !== m) return;
    m.resize();
    if (tamBakis.current && !mobilMi()) {
      m.fitBounds(TURKIYE, { padding: secili != null ? kartBoslugu(m) : turkiyeBoslugu(m.getContainer()), duration: 0 });
    }
    tamBakis.current = false;
  }, [cubukAcik]);

  useEffect(() => {
    const m = map.current;
    if (!m || hazir !== m) return;
    let iptal = false;
    // Yazı tipi beklenirken harita yeniden kurulmuş olabilir (karar 20)
    const tam = m.cameraForBounds(TURKIYE, { padding: turkiyeBoslugu(m.getContainer()) })?.zoom ?? m.getZoom();
    ilAdlariniYaz(m, PROVINCES, tam, () => !iptal && map.current === m).catch(() => {});
    return () => {
      iptal = true;
    };
  }, [hazir, yaziSurumu, cubukAcik]);

  // Kartı açık ili haritada kalın halka ve sınırla işaretle
  useEffect(() => {
    const m = map.current;
    if (!m || hazir !== m || !m.getSource("provinces")) return;
    const once = seciliOnceki.current;
    if (once != null && once !== secili) ilDurumu(m, once, { selected: false });
    if (secili != null) ilDurumu(m, secili, { selected: true });
    seciliOnceki.current = secili;
  }, [secili, hazir, sinirlar, snapshot, layer, theme]);

  // Adresle açılan ile git: yalnızca bu harita nesnesi yüklendikten sonra
  // (karar 20; tema değişince harita baştan kurulur, eski "hazır" sayılmaz)
  useEffect(() => {
    const m = map.current;
    const plate = acilisIli.current;
    if (!m || hazir !== m || plate == null) return;
    acilisIli.current = null;
    // Harita yüklenene kadar kullanıcı kartı kapattı ya da başka il seçti
    if (secili !== plate) return;
    const p = PROVINCES.find((q) => q.plate === plate);
    if (p) gorunurYap(m, [p.lon, p.lat], true, Math.max(m.getZoom(), 7));
  }, [hazir, secili]);

  // Listeden bir il seçilince haritayı oraya götür ve bilgi kartını aç
  const focusProvince = (plate: number) => {
    const m = map.current;
    const p = PROVINCES.find((q) => q.plate === plate);
    if (!m || !p) return;
    clickPopup.current?.remove();
    setSecili(plate);
    gorunurYap(m, [p.lon, p.lat], true, Math.max(m.getZoom(), 7));
  };

  /** Telefonda harita sayfanın üstünde kalır; haritada bir şey gösterilecekse oraya dön. */
  const haritayaKaydir = () => {
    if (mobilMi()) window.scrollTo({ top: 0, behavior: hareketAzalt() ? "auto" : "smooth" });
  };

  // Arama ve "Konumumu bul": ile git, kartı aç
  const ileGit = (plate: number) => {
    focusProvince(plate);
    haritayaKaydir();
  };

  // "Tüm Türkiye" düğmesi; kart açıksa ülke kartın dışında kalan yere sığar
  const tumTurkiye = () => {
    const m = map.current;
    if (!m) return;
    m.fitBounds(TURKIYE, {
      padding: secili != null ? kartBoslugu(m) : turkiyeBoslugu(m.getContainer()),
      duration: hareketAzalt() ? 0 : 900,
    });
  };

  const kartiKapat = () => {
    setSecili(null);
    clickPopup.current?.remove();
    map.current?.getCanvas().focus();
  };

  // Karttaki "en yoğun yer": oraya yakınlaş, küçük bir kutuyla işaretle
  const yereGit = (y: YogunYer) => {
    const m = map.current;
    const p = PROVINCES.find((q) => q.plate === secili);
    if (!m || !p) return;
    haritayaKaydir();
    m.flyTo({ center: [y.lon, y.lat], zoom: 13, offset: kartKaydirma(m), duration: hareketAzalt() ? 0 : 1600 });
    clickPopup.current?.remove();
    clickPopup.current = new maplibregl.Popup({ offset: 14, className: "sa-popup", maxWidth: "270px" })
      .setLngLat([y.lon, y.lat])
      .setHTML(
        `<div class="sa-tip"><div class="sa-tip-sub">${esc(p.name)} ilinde şu an yoğun</div>
          <div class="sa-tip-name">${esc(y.yol ?? (y.semt ? `${y.semt} civarı` : "Adı bilinmeyen yol"))}</div>
          <div class="sa-tip-value">%${Math.round(y.yavaslama * 100)}<span>serbest akış hızından yavaş</span></div>
          <div class="sa-tip-note">TomTom anlık akış haritasından; analize girmez.</div></div>`
      )
      .addTo(m);
  };

  const yakinlastir = () => {
    const m = map.current;
    const p = PROVINCES.find((q) => q.plate === secili);
    if (!m || !p) return;
    haritayaKaydir();
    m.flyTo({ center: [p.lon, p.lat], zoom: 11, offset: kartKaydirma(m), duration: hareketAzalt() ? 0 : 1200 });
  };

  const seciliIl = secili != null ? PROVINCES.find((q) => q.plate === secili) : undefined;

  const katmanSec = (l: Layer) => {
    setLayer(l);
    setShowAll(false);
    zaman.sec(zaman.secim); // oynuyorsa durur, seçili saat kalır
    if (l === "air" && gecmisiOlanHava < GECMIS_HAVA_EN_AZ_IL) zaman.kapat();
  };

  const visible = showAll ? ranked : ranked.slice(0, LIST_PREVIEW);

  return (
    <main className="atlas">
      {/* Telefonda haritanın üstünde; masaüstünde gizli, yerine paneldeki görünür (globals.css) */}
      <div className="katman-ust">
        <KatmanSecici layer={layer} onSelect={katmanSec} />
      </div>
      <aside className="panel" aria-label="İl sıralaması">
        <KatmanSecici layer={layer} onSelect={katmanSec} />

        {/* Her katmanda görünür (hava listesi boşken de) */}
        <div className="arama-satiri">
          <IlArama iller={PROVINCES} onSelect={ileGit} />
          <KonumBul iller={PROVINCES} onFound={ileGit} />
          {/* Kayıtlı il varsa: basınca kartı açar (sayfa açılınca kendiliğinden açılmaz) */}
          <IlimKisayolu iller={PROVINCES} onSelect={ileGit} />
        </div>

        <div className="panel-head">
          {gecmisAd ? (
            <>
              <p className="gecmis-etiket">
                <b>Geçmiş</b> {gecmisAd}
              </p>
              <h1>
                {ranked.length === 0 ? (
                  `${gecmisAd} için kayıt yok.`
                ) : layer === "traffic" && ranked[0].value < 0.05 ? (
                  // Gece: hepsi %0'a yakınken "en yoğun il" demek anlamsız (il kartıyla aynı sınır)
                  `Trafik ${saatCumlede(gecmisSaat!.ts)} kaydı olan ${ranked.length} il merkezinin hepsinde akıcıydı.`
                ) : layer === "traffic" ? (
                  <>
                    Trafik {saatCumlede(gecmisSaat!.ts)} en yoğun {locativePast(ranked[0].name)}: il merkezinde araçlar{" "}
                    <Terim k="serbestAkis">serbest akış hızının</Terim> %{Math.round(ranked[0].value * 100)} altında ilerliyordu.
                  </>
                ) : layer === "meteo" ? (
                  <>
                    <Terim k="karisim" /> {saatCumlede(gecmisSaat!.ts)} en düşük {locativePast(ranked[0].name)}:{" "}
                    {ranked[0].display} metre.
                  </>
                ) : (
                  `PM10 ${saatCumlede(gecmisSaat!.ts)} en yüksek ${locativePast(ranked[0].name)}: ${ranked[0].display} µg/m³.`
                )}
              </h1>
            </>
          ) : layer === "air" ? (
            airRanked.length > 0 ? (
              <h1>
                {airRanked.length} ilde güncel resmî ölçüm var. En yüksek değer {locative(airRanked[0].name)}.
              </h1>
            ) : (
              <h1>Şu an hiçbir ilden güncel resmî hava kalitesi ölçümü gelmiyor.</h1>
            )
          ) : layer === "meteo" ? (
            meteoRanked.length > 0 ? (
              // Önce sade cümle, sonra sayı (KARISIM kademesi; kirlilik ölçümü değildir)
              <h1>
                {locative(meteoRanked[0].name)} hava şu an {KARISIM[karisimLevel(meteoRanked[0].value)].durum},{" "}
                {KARISIM[karisimLevel(meteoRanked[0].value)].sonuc}. <Terim k="karisim" /> en düşük burada:{" "}
                {meteoRanked[0].display} metre.
              </h1>
            ) : (
              <h1>Meteoroloji verisi henüz toplanmadı.</h1>
            )
          ) : trafficRanked.length > 0 && !isFresh ? (
            // Trafik günde 7 saatte ölçülür (karar 31): eski değere "şu an" denmez
            <h1>
              Trafik son ölçümde ({trTime(katmanZamani)}) en yoğun {locativePast(trafficRanked[0].name)}: il merkezinde
              araçlar <Terim k="serbestAkis">serbest akış hızının</Terim> %{Math.round(trafficRanked[0].value * 100)}{" "}
              altında ilerliyordu.
            </h1>
          ) : trafficRanked.length > 0 ? (
            <h1>
              Trafik şu an en yoğun {locative(trafficRanked[0].name)}: il merkezinde araçlar{" "}
              <Terim k="serbestAkis">serbest akış hızının</Terim> %{Math.round(trafficRanked[0].value * 100)} altında
              ilerliyor.
            </h1>
          ) : (
            <h1>Trafik verisi henüz toplanmadı.</h1>
          )}
          <p className="updated">
            <span className={isFresh && !gecmisAd ? "dot live" : "dot"} aria-hidden="true" />
            {gecmisAd ? (
              <span>
                {gecmisAlan ? `${saatYaz(gecmisAlan.zaman)} ${gecmisKaynak}, canlı değil.` : "Canlı değil."}{" "}
                <button type="button" className="canliya-don" onClick={zaman.simdi}>
                  Şimdiye dön
                </button>
              </span>
            ) : layer === "air" && sonHavaOlcumu
              ? `Son ölçüm ${trTime(sonHavaOlcumu)}${isFresh ? "" : `, veri ${TAZE_DAKIKA} dakikadır yenilenmedi`}`
              : katmanZamani
              ? `Son güncelleme ${trTime(katmanZamani)}${isFresh ? "" : `, veri ${TAZE_DAKIKA} dakikadan eski`}`
              : "Güncelleme zamanı bilinmiyor"}
          </p>
        </div>

        {ranked.length > 0 ? (
          <>
            <ol className={layer === "meteo" ? "ranking ranking-meteo" : "ranking"}>
              {visible.map((r, i) => (
                <li key={r.plate}>
                  <button
                    onClick={() => focusProvince(r.plate)}
                    aria-label={`${r.name}, ${r.display} ${r.unit}${r.wind ? `, rüzgâr ${r.wind.text} km/s` : ""}`}
                  >
                    <span className="rank-pos">{i + 1}</span>
                    <span className="rank-name">{r.name}</span>
                    <span className="rank-bar" aria-hidden="true">
                      <span style={{ width: `${Math.round(r.share * 100)}%`, background: barColor(r.level) }} />
                    </span>
                    {layer === "meteo" && (
                      <span className="rank-wind">
                        {r.wind && (
                          <>
                            <WindArrow to={r.wind.to} size={12} />
                            {r.wind.text}
                          </>
                        )}
                      </span>
                    )}
                    <span className="rank-value">
                      {r.display}
                      {r.unit && <small>{r.unit}</small>}
                    </span>
                  </button>
                </li>
              ))}
            </ol>
            {ranked.length > LIST_PREVIEW && (
              <button className="link-button" onClick={() => setShowAll((v) => !v)}>
                {showAll ? "İlk 10 ili göster" : `Tüm illeri göster (${ranked.length})`}
              </button>
            )}
          </>
        ) : gecmisAd ? (
          <div className="panel-empty">
            <p>O saatte veri toplanmamış ya da güvenilir değer alınamamış. Başka bir saat seçebilirsiniz.</p>
          </div>
        ) : layer === "air" ? (
          <div className="panel-empty">
            <p>
              Resmî istasyonların güncel ölçümleri şu an alınamıyor. Bir sonraki turda yeniden denenecek.
            </p>
            <div className="panel-actions">
              <button className="button" onClick={() => setLayer("traffic")}>Trafik haritasını aç</button>
              <Link href="/hakkinda" className="link-button">Veri kaynakları hakkında</Link>
            </div>
          </div>
        ) : (
          <div className="panel-empty">
            <p>
              {layer === "meteo"
                ? "Veri toplayıcı bir sonraki turda meteoroloji verisini ekleyecek."
                : "Veri toplayıcı bir sonraki turda trafik ölçümlerini ekleyecek."}
            </p>
          </div>
        )}

        <p className="panel-foot">
          {layer === "air" ? (
            <>
              Her il için o ildeki resmî istasyonların <Terim k="medyan">medyanı</Terim>. PM10 son 24 saatin
              ortalaması, NO₂ saatlik değerdir. Kategori, ulusal Hava Kalitesi İndeksi'ne göre ikisinden kötü olanıdır.
              Kaynak: <HavaKaynagi />.
            </>
          ) : layer === "traffic" ? (
            <>
              <Terim k="tikaniklik" />: her il merkezinde bir ana caddede araçların serbest akış hızına göre ne kadar
              yavaş gittiği. İlin tamamını temsil etmez.
            </>
          ) : (
            <>
              <Terim k="karisim" />: havanın yerden yukarı karışabildiği katmanın kalınlığı. Alçakken hava sıkışık
              olur, kirlilik yere yakın birikebilir. Oklar rüzgârın estiği yönü, sayılar km/s hızını gösterir. Model
              verisidir (Open-Meteo), kirlilik ölçümü değildir; analizde kontrol değişkeni olarak kullanılır. Sayfa
              zeminindeki akış {gecmisAd ? "şu anki rüzgârdan" : "da bu rüzgârdan"} çizilir.
            </>
          )}{" "}
          <Link href="/hakkinda">Yöntem</Link>
        </p>
      </aside>

      <section
        className={`map-area${cubukAcik ? " zaman-acik" : ""}${gecmisAd ? " gecmiste" : ""}`}
        aria-label={gecmisAd ? `Harita, geçmiş: ${gecmisAd}` : "Harita"}
      >
        <div ref={container} className="map" />
        <div className="harita-ust">
          <button
            type="button"
            className="lejant-dugme"
            aria-expanded={lejantAcik}
            aria-controls="lejant"
            onClick={() => setLejantAcik((v) => !v)}
          >
            Renkler ne demek?
            <svg width="14" height="14" viewBox="0 0 24 24" aria-hidden="true">
              <path d="m6 9 6 6 6-6" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>
          {cubukVar && !zaman.acik && (
            <button
              type="button"
              className="zaman-dugme"
              onClick={() => {
                tamBakisiNotEt();
                zaman.ac();
              }}
            >
              <svg width="15" height="15" viewBox="0 0 24 24" aria-hidden="true">
                <circle cx="12" cy="12" r="8.5" fill="none" stroke="currentColor" strokeWidth="2" />
                <path d="M12 7.500V12l3 2" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
              Son 24 saat
            </button>
          )}
          {/* Dar telefonda yalnızca simge görünür (globals.css) */}
          <button type="button" className="turkiye-dugme" onClick={tumTurkiye} aria-label="Tüm Türkiye" title="Türkiye'nin tamamını göster">
            <span>Tüm Türkiye</span>
            <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
              <path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>
        </div>
        {gecmisAd && (
          <p className="gecmis-rozet" aria-hidden="true">
            <b>Geçmiş</b> {gecmisAd}
          </p>
        )}
        <Legend layer={layer} theme={theme} hasStations={stations.length > 0} acik={lejantAcik} gecmis={gecmisAd !== null} />
        {cubukAcik && (
          <ZamanCubugu z={{ ...zaman, kapat: () => { tamBakisiNotEt(); zaman.kapat(); } }} kayitli={gecmisSaat ? ranked.length : null} toplandi={gecmisAlan && `${saatYaz(gecmisAlan.zaman)} ${gecmisKaynak}`} />
        )}
        {seciliIl && (
          <IlKarti
            plate={seciliIl.plate}
            name={seciliIl.name}
            layer={layer}
            theme={theme}
            air={airByPlate.get(seciliIl.plate)}
            traffic={trafficByPlate.get(seciliIl.plate)}
            weather={weatherByPlate.get(seciliIl.plate)}
            stations={stations.filter((s: any) => s.plate === seciliIl.plate)}
            rank={{
              air: siraOf(airRanked, seciliIl.plate),
              traffic: siraOf(trafficRanked, seciliIl.plate),
              meteo: siraOf(meteoRanked, seciliIl.plate),
            }}
            updated={snapshot?.updated}
            gecmis={
              gecmisAd
                ? { saat: gecmisAd, deger: gecmisDegeri(layer, gorunen, seciliIl.plate) ?? "bu ilden kayıt yok" }
                : undefined
            }
            iller={PROVINCES}
            onLayer={katmanSec}
            onClose={kartiKapat}
            onZoom={yakinlastir}
            onPlace={yereGit}
          />
        )}
        {layer === "traffic" && !TOMTOM_KEY && !seciliIl && !gecmisAd && (
          <div className="map-notice">
            Yol çizgileri için <code>NEXT_PUBLIC_TOMTOM_KEY</code> tanımlanmalı.
          </div>
        )}
      </section>
    </main>
  );
}

function KatmanSecici({ layer, onSelect }: { layer: Layer; onSelect: (l: Layer) => void }) {
  return (
    <div className="segmented" role="tablist" aria-label="Harita katmanı">
      {([
        ["air", "Hava", IconWind],
        ["traffic", "Trafik", IconRoad],
        ["meteo", "Meteoroloji", IconThermo],
      ] as const).map(([id, label, Icon]) => (
        <button
          key={id}
          role="tab"
          aria-selected={layer === id}
          className={layer === id ? "active" : ""}
          onClick={() => onSelect(id)}
        >
          <Icon size={15} />
          <span>{label}</span>
        </button>
      ))}
    </div>
  );
}

/** İlin tamamı boyanır ama değer tek bir yerindir; yanlış anlaşılmasın. */
const RENK_NOTU = "Renk, il merkezindeki değeri gösterir";

function Legend({
  layer,
  theme,
  hasStations,
  acik,
  gecmis,
}: {
  layer: Layer;
  theme: Theme;
  hasStations: boolean;
  /** Telefonda açık mı; masaüstünde lejant hep görünür. */
  acik: boolean;
  /** Geçmiş saat gösteriliyor: canlı yol çizgileri yok. */
  gecmis: boolean;
}) {
  const sinif = acik ? "legend acik" : "legend";
  if (layer === "meteo") {
    return (
      <div id="lejant" className={sinif} aria-label="Lejant">
        <div className="legend-title">
          <Terim k="karisim" />
        </div>
        <div
          className="legend-gradient"
          style={{ background: `linear-gradient(to right, ${METEO_DOT[theme]}, color-mix(in srgb, ${METEO_DOT[theme]} 28%, transparent))` }}
        />
        <div className="legend-ends">
          <span>Alçak: hava sıkışık ({fmt(OLCEK_UCLARI[0], 0)} m ve altı)</span>
          <span>Yüksek: hava yükseğe karışıyor ({fmt(OLCEK_UCLARI[1], 0)} m)</span>
        </div>
        <p className="legend-not">{RENK_NOTU}</p>
      </div>
    );
  }
  const steps =
    layer === "air"
      ? CATEGORIES.map((c, i) => ({ color: AIR_RAMP[theme][i], label: c.label, sub: "" }))
      : TRAFFIC_LEVELS.map((t, i) => ({ color: TRAFFIC_RAMP[theme][i], label: t.label, sub: TRAFFIC_RANGES[i] }));

  return (
    <div id="lejant" className={sinif} aria-label="Lejant">
      <div className="legend-title">
        {layer === "air" ? (
          "Hava Kalitesi İndeksi"
        ) : (
          <>
            <Terim k="tikaniklik" />, il merkezi
          </>
        )}
      </div>
      <div className="legend-scale">
        {steps.map((s) => (
          <div key={s.label} className="legend-step">
            <span className="legend-swatch" style={{ background: s.color }} />
            <span className="legend-label">{s.label}</span>
            {s.sub && <span className="legend-sub">{s.sub}</span>}
          </div>
        ))}
      </div>
      <p className="legend-not">{layer === "air" ? "Renk, istasyonların medyanını gösterir (PM10 24 saatlik, NO₂ saatlik)" : RENK_NOTU}</p>
      <div className="legend-keys">
        <span>
          <span className="legend-ring" />
          Veri yok
        </span>
        {layer === "air" && !gecmis && (
          <span>
            <span className="legend-soluk" />
            Soluk: güncel değil, son ölçüm
          </span>
        )}
        {layer === "air" && hasStations && !gecmis && <span>Yakınlaştırınca istasyonlar görünür</span>}
        {layer === "traffic" && !gecmis && <span>Yol rengi: yeşil akıcı, sarı/turuncu yavaş, kırmızı tıkalı (TomTom)</span>}
      </div>
    </div>
  );
}
