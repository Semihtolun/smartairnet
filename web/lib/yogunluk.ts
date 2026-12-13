import { VectorTile } from "@mapbox/vector-tile";
import Protobuf from "pbf";
import { unstable_cache } from "next/cache";
import sinirlar from "@/data/il-sinirlari.json";

/**
 * Bir ilde trafiğin ŞU AN en yoğun olduğu yerler.
 *
 * Veri: TomTom vektör akış karoları. İldeki ana yolların her parçası için
 * `traffic_level` verir (1 = serbest akış, 0 = durmuş). Karolar günlük
 * 50.000'lik KARO kotasından düşer; toplayıcının kullandığı 2.500'lük
 * ölçüm kotasına dokunmaz.
 *
 * Yöntem: il sınırı içindeki yavaşlamış yol parçaları ~700 m'lik hücrelere
 * dağıtılır; her hücre komşularıyla birlikte "yol uzunluğu × yavaşlama"
 * toplamıyla puanlanır. Böylece tek bir kısa tıkanık parça değil, gerçekten
 * kalabalık bir bölge öne çıkar.
 *
 * Bu, il noktalarındaki ölçümden AYRI bir göstergedir: haritada yer
 * göstermek içindir, Firestore'a yazılmaz ve analize girmez.
 *
 * İl sınırları: Natural Earth 1:10m (kamu malı), sadeleştirilmiş.
 */

export type YogunYer = {
  lat: number;
  lon: number;
  /** Yol ve semt adı; bulunamazsa null. */
  yol: string | null;
  semt: string | null;
  /** Yoğun yolların ortalama yavaşlaması, 0–1. */
  yavaslama: number;
};

export type Yogunluk = {
  plate: number;
  ts: string;
  /** İl sınırı: GeoJSON MultiPolygon koordinatları. */
  sinir: number[][][][];
  /** [batı, güney, doğu, kuzey] */
  kutu: [number, number, number, number];
  yerler: YogunYer[];
};

const KEY = process.env.NEXT_PUBLIC_TOMTOM_KEY ?? "";
const Z = 10;
const AZAMI_KARO = 60;
/** Serbest akıştan en az bu kadar yavaşsa "yoğun" sayılır (lib/aqi: "Orta" ve üstü). */
const ESIK = 0.35;
const HUCRE_KM = 0.7;
/** Bir yerin gösterilmesi için yoğun yolların en az uzunluğu ve yerler arası en az uzaklık. */
const EN_AZ_KM = 0.6;
const ARALIK_KM = 3;

type Ring = number[][];
type LngLat = { lon: number; lat: number };

const rad = (d: number) => (d * Math.PI) / 180;
const tileX = (lon: number, z: number) => ((lon + 180) / 360) * 2 ** z;
const tileY = (lat: number, z: number) =>
  ((1 - Math.log(Math.tan(rad(lat)) + 1 / Math.cos(rad(lat))) / Math.PI) / 2) * 2 ** z;
const lonOf = (x: number, z: number) => (x / 2 ** z) * 360 - 180;
const latOf = (y: number, z: number) => (Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / 2 ** z))) * 180) / Math.PI;

function km(a: LngLat, b: LngLat): number {
  const dx = (a.lon - b.lon) * 111.32 * Math.cos(rad((a.lat + b.lat) / 2));
  const dy = (a.lat - b.lat) * 110.57;
  return Math.hypot(dx, dy);
}

function inside(lon: number, lat: number, rings: Ring[]): boolean {
  for (const r of rings) {
    let hit = false;
    for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
      const [x1, y1] = r[i];
      const [x2, y2] = r[j];
      if (y1 > lat !== y2 > lat && lon < ((x2 - x1) * (lat - y1)) / (y2 - y1) + x1) hit = !hit;
    }
    if (hit) return true;
  }
  return false;
}

/** İli kaplayan karolar (sınırın hiç değmediği köşe karoları atlanır). */
function tilesFor(rings: Ring[], kutu: Yogunluk["kutu"]): [number, number][] {
  const out: [number, number][] = [];
  const [w, s, e, n] = kutu;
  for (let x = Math.floor(tileX(w, Z)); x <= Math.floor(tileX(e, Z)); x++) {
    for (let y = Math.floor(tileY(n, Z)); y <= Math.floor(tileY(s, Z)); y++) {
      let hit = rings.some((r) => r.some(([lo, la]) => Math.floor(tileX(lo, Z)) === x && Math.floor(tileY(la, Z)) === y));
      for (let i = 0; i < 25 && !hit; i++) {
        hit = inside(lonOf(x + ((i % 5) + 0.5) / 5, Z), latOf(y + (Math.floor(i / 5) + 0.5) / 5, Z), rings);
      }
      if (hit) out.push([x, y]);
    }
  }
  return out.slice(0, AZAMI_KARO);
}

async function tile(url: string): Promise<VectorTile | null> {
  const r = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(10_000) });
  if (!r.ok) throw new Error(`karo ${r.status}`);
  const buf = new Uint8Array(await r.arrayBuffer());
  return buf.length ? new VectorTile(new Protobuf(buf)) : null;
}

async function pool<T, R>(items: T[], n: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let i = 0;
  await Promise.all(
    Array.from({ length: Math.min(n, items.length) }, async () => {
      while (i < items.length) {
        const k = i++;
        out[k] = await fn(items[k]);
      }
    })
  );
  return out;
}

/** Yoğun yerin yol ve semt adı: taban haritanın (OpenFreeMap) karolarından. */
async function adBul(p: LngLat, base: string): Promise<{ yol: string | null; semt: string | null }> {
  const at = async (z: number) => {
    const x = Math.floor(tileX(p.lon, z));
    const y = Math.floor(tileY(p.lat, z));
    const vt = await tile(base.replace("{z}", String(z)).replace("{x}", String(x)).replace("{y}", String(y)));
    return { vt, x, y, z };
  };
  let yol: string | null = null;
  let semt: string | null = null;
  try {
    const { vt, x, y, z } = await at(14);
    const L = vt?.layers["transportation_name"];
    let best = 0.35;
    for (let i = 0; L && i < L.length; i++) {
      const f = L.feature(i);
      const name = (f.properties["name:tr"] ?? f.properties["name"]) as string | undefined;
      if (!name) continue;
      const sinif = String(f.properties["class"] ?? "");
      const ceza = /motorway|trunk|primary|secondary|tertiary/.test(sinif) ? 0 : 0.12;
      for (const line of f.loadGeometry()) {
        for (const q of line) {
          const d = km(p, { lon: lonOf(x + q.x / f.extent, z), lat: latOf(y + q.y / f.extent, z) }) + ceza;
          if (d < best) {
            best = d;
            yol = name;
          }
        }
      }
    }
  } catch {
    /* ad bulunamazsa yer yine gösterilir */
  }
  try {
    const { vt, x, y, z } = await at(12);
    const L = vt?.layers["place"];
    let best = 5;
    for (let i = 0; L && i < L.length; i++) {
      const f = L.feature(i);
      if (!/^(suburb|quarter|neighbourhood|town|village|city)$/.test(String(f.properties["class"]))) continue;
      const name = (f.properties["name:tr"] ?? f.properties["name"]) as string | undefined;
      const q = f.loadGeometry()[0]?.[0];
      if (!name || !q) continue;
      const d = km(p, { lon: lonOf(x + q.x / f.extent, z), lat: latOf(y + q.y / f.extent, z) });
      if (d < best) {
        best = d;
        semt = name;
      }
    }
  } catch {
    /* yok */
  }
  return { yol, semt };
}

type Hucre = { w: number; len: number; lc: number; top: LngLat & { w: number } };

async function hesapla(plate: number): Promise<Yogunluk> {
  const rings = (sinirlar as unknown as Record<string, Ring[]>)[String(plate)];
  const pts = rings.flat();
  const lons = pts.map((p) => p[0]);
  const lats = pts.map((p) => p[1]);
  const kutu: Yogunluk["kutu"] = [Math.min(...lons), Math.min(...lats), Math.max(...lons), Math.max(...lats)];

  const cells = new Map<string, Hucre>();
  const kx = 111.32 * Math.cos(rad((kutu[1] + kutu[3]) / 2));
  const cellOf = (p: LngLat): [number, number] => [
    Math.floor((p.lon * kx) / HUCRE_KM),
    Math.floor((p.lat * 110.57) / HUCRE_KM),
  ];

  const tiles = tilesFor(rings, kutu);
  let eksik = 0;
  await pool(tiles, 8, async ([tx, ty]) => {
    let vt: VectorTile | null = null;
    try {
      vt = await tile(`https://api.tomtom.com/traffic/map/4/tile/flow/relative/${Z}/${tx}/${ty}.pbf?key=${KEY}`);
    } catch {
      eksik++;
      return;
    }
    const L = vt?.layers["Traffic flow"];
    for (let i = 0; L && i < L.length; i++) {
      const f = L.feature(i);
      const c = 1 - Math.min(1, Math.max(0, Number(f.properties["traffic_level"])));
      if (f.properties["road_closure"] || !(c >= ESIK)) continue;
      for (const line of f.loadGeometry()) {
        for (let k = 1; k < line.length; k++) {
          const mx = (line[k - 1].x + line[k].x) / 2;
          const my = (line[k - 1].y + line[k].y) / 2;
          // Karo kenarındaki tampon alan komşu karoda da var: bir kez say
          if (mx < 0 || my < 0 || mx >= f.extent || my >= f.extent) continue;
          const mid = { lon: lonOf(tx + mx / f.extent, Z), lat: latOf(ty + my / f.extent, Z) };
          if (!inside(mid.lon, mid.lat, rings)) continue;
          const a = { lon: lonOf(tx + line[k - 1].x / f.extent, Z), lat: latOf(ty + line[k - 1].y / f.extent, Z) };
          const b = { lon: lonOf(tx + line[k].x / f.extent, Z), lat: latOf(ty + line[k].y / f.extent, Z) };
          const len = km(a, b);
          const w = len * c;
          const key = cellOf(mid).join(",");
          const h = cells.get(key) ?? { w: 0, len: 0, lc: 0, top: { ...mid, w: 0 } };
          h.w += w;
          h.len += len;
          h.lc += len * c;
          if (w > h.top.w) h.top = { ...mid, w };
          cells.set(key, h);
        }
      }
    }
  });
  // Karoların çoğu gelmediyse "yoğunluk yok" demek yanlış olur
  if (tiles.length === 0 || eksik > tiles.length / 3) throw new Error(`TomTom karoları alınamadı (${eksik}/${tiles.length})`);

  // Her hücre, komşularıyla birlikte
  const puan = [...cells.keys()].map((key) => {
    const [cx, cy] = key.split(",").map(Number);
    const s = { w: 0, len: 0, lc: 0, top: { lon: 0, lat: 0, w: 0 } };
    for (let dx = -1; dx <= 1; dx++) {
      for (let dy = -1; dy <= 1; dy++) {
        const h = cells.get(`${cx + dx},${cy + dy}`);
        if (!h) continue;
        s.w += h.w;
        s.len += h.len;
        s.lc += h.lc;
        if (h.top.w > s.top.w) s.top = h.top;
      }
    }
    return s;
  });
  puan.sort((a, b) => b.w - a.w);

  const secilen: typeof puan = [];
  for (const p of puan) {
    if (secilen.length === 3) break;
    if (p.len < EN_AZ_KM) continue;
    if (secilen.some((q) => km(p.top, q.top) < ARALIK_KM)) continue;
    secilen.push(p);
  }

  let base: string | null = null;
  try {
    const tj = await fetch("https://tiles.openfreemap.org/planet", { cache: "no-store", signal: AbortSignal.timeout(8_000) });
    base = (await tj.json()).tiles?.[0] ?? null;
  } catch {
    /* adsız gösterilir */
  }

  const yerler = await Promise.all(
    secilen.map(async (p): Promise<YogunYer> => ({
      lat: Math.round(p.top.lat * 1e5) / 1e5,
      lon: Math.round(p.top.lon * 1e5) / 1e5,
      ...(base ? await adBul(p.top, base) : { yol: null, semt: null }),
      yavaslama: Math.round((p.lc / p.len) * 100) / 100,
    }))
  );

  return { plate, ts: new Date().toISOString(), sinir: rings.map((r) => [r]), kutu, yerler };
}

/** 10 dakika önbellekli: karo kotası ziyaretçi sayısıyla değil, il ve zamanla sınırlı kalır. */
export const getYogunluk = (plate: number) =>
  unstable_cache(() => hesapla(plate), ["yogunluk", String(plate)], { revalidate: 600 })();

export const yogunlukVar = () => KEY !== "";
