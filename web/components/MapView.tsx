"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import maplibregl from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import {
  CATEGORIES,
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
  NO_DATA,
  STATUS,
  TRAFFIC_RAMP,
  type StatusKey,
  type Theme,
} from "@/lib/palette";
import provinces from "@/data/provinces.json";
import { locative } from "@/lib/tr";
import { firstSymbolLayer, FLOW_TILES, HARITA_DILI, STYLE_URL, TOMTOM_KEY } from "@/lib/harita";
import type { Yogunluk } from "@/lib/yogunluk";
import { IconRoad, IconThermo, IconWind, WindArrow } from "@/components/Icons";

type Layer = "air" | "traffic" | "meteo";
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
        `<div class="sa-tip-row"><span>${POLLUTANT_LABELS[k]}</span><b>${Number(rec[k]).toFixed(1)}</b></div>`
    )
    .join("");
}

function historyLink(plate: number): string {
  return `<a class="sa-tip-link" href="/il/${plate}">Son günlerin grafiği</a>`;
}

function airTooltip(name: string, rec: any, plate: number): string {
  const dom = rec && rec.source === "station" ? dominantPollutant(rec) : null;
  if (!dom) {
    return `<div class="sa-tip"><div class="sa-tip-name">${esc(name)}</div>
      <div class="sa-tip-empty">Bu ilde şu an güncel resmî ölçüm yok.</div>${historyLink(plate)}</div>`;
  }
  return `<div class="sa-tip">
    <div class="sa-tip-name">${esc(name)}</div>
    ${statusBadge(dom.category.status, dom.category.label)}
    <div class="sa-tip-value">${Math.round(dom.value)}<span>µg/m³ ${POLLUTANT_LABELS[dom.pollutant]}</span></div>
    <div class="sa-tip-rows">${pollutantRows(rec)}</div>
    <div class="sa-tip-source">${rec.station_count} istasyonun medyanı</div>
    <div class="sa-tip-note">${dom.category.advice}</div>
    ${historyLink(plate)}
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
      <div class="sa-tip-empty">Bu il merkezinde trafik ölçümü alınamadı.</div>${historyLink(plate)}</div>`;
  }
  return `<div class="sa-tip">
    <div class="sa-tip-name">${esc(name)}</div>
    ${statusBadge(lvl.status, lvl.label)}
    <div class="sa-tip-value">%${Math.round(t.idx * 100)}<span>tıkanıklık</span></div>
    <div class="sa-tip-rows">
      <div class="sa-tip-row"><span>Anlık hız</span><b>${t.cur} km/s</b></div>
      <div class="sa-tip-row"><span>Serbest akış hızı</span><b>${t.free} km/s</b></div>
    </div>
    ${t.low_conf ? `<div class="sa-tip-note">Düşük güvenilirlikli ölçüm, analize dahil edilmez.</div>` : ""}
    ${historyLink(plate)}
  </div>`;
}

/** Meteorolojik yön (rüzgârın geldiği yön) → "kuzeydoğudan" gibi. */
function windFrom(deg: number): string {
  const names = ["kuzeyden", "kuzeydoğudan", "doğudan", "güneydoğudan", "güneyden", "güneybatıdan", "batıdan", "kuzeybatıdan"];
  return names[Math.round((((deg % 360) + 360) % 360) / 45) % 8];
}

function fmt(n: number, digits = 1): string {
  return n.toLocaleString("tr-TR", { maximumFractionDigits: digits });
}

function meteoTooltip(name: string, w: any, plate: number): string {
  if (!w || w.boundary_layer_height == null) {
    return `<div class="sa-tip"><div class="sa-tip-name">${esc(name)}</div>
      <div class="sa-tip-empty">Bu il için meteoroloji verisi yok.</div>${historyLink(plate)}</div>`;
  }
  const rows = [
    w.wind_speed_10m != null && w.wind_direction_10m != null
      ? `<div class="sa-tip-row"><span>Rüzgâr</span><b>${fmt(w.wind_speed_10m)} km/s, ${windFrom(w.wind_direction_10m)}</b></div>`
      : "",
    w.temperature_2m != null ? `<div class="sa-tip-row"><span>Sıcaklık</span><b>${fmt(w.temperature_2m)} °C</b></div>` : "",
    w.relative_humidity_2m != null ? `<div class="sa-tip-row"><span>Nem</span><b>%${Math.round(w.relative_humidity_2m)}</b></div>` : "",
  ].join("");
  return `<div class="sa-tip">
    <div class="sa-tip-name">${esc(name)}</div>
    <div class="sa-tip-sub">Karışım yüksekliği</div>
    <div class="sa-tip-value">${fmt(w.boundary_layer_height, 0)}<span>metre</span></div>
    <div class="sa-tip-rows">${rows}</div>
    <div class="sa-tip-note">Düşük karışım yüksekliğinde kirleticiler yere yakın birikir. Model verisi (Open-Meteo).</div>
    ${historyLink(plate)}
  </div>`;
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

/** Haritadaki meteoroloji noktasının opaklığı: düşük karışım yüksekliği = koyu. */
function meteoOpacity(blh: number, min: number, max: number): number {
  const t = max > min ? (blh - min) / (max - min) : 0;
  return 1 - t * 0.72;
}

// --- Bileşen -----------------------------------------------------------------

export default function MapView({ snapshot }: { snapshot: any }) {
  const container = useRef<HTMLDivElement>(null);
  const map = useRef<maplibregl.Map | null>(null);
  const hoverPopup = useRef<maplibregl.Popup | null>(null);
  const clickPopup = useRef<maplibregl.Popup | null>(null);
  const hovered = useRef<{ source: string; id: number } | null>(null);
  const tooltips = useRef<Map<number, string>>(new Map());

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

  // Varsayılan katman: projenin odağı hava. Güncel hava ölçümü yoksa havanın
  // hareketiyle (meteoroloji) aç; o da yoksa trafikle (boş haritayla karşılamasın).
  const [layer, setLayer] = useState<Layer>(
    airRanked.length > 0 ? "air" : meteoRanked.length > 0 ? "meteo" : "traffic"
  );
  const [theme, setTheme] = useState<Theme>("light");
  const [ready, setReady] = useState(false);
  const [showAll, setShowAll] = useState(false);

  const stations = (snapshot?.air_stations ?? []).filter((s: any) => s.lat != null && s.lon != null);
  const ranked = layer === "air" ? airRanked : layer === "traffic" ? trafficRanked : meteoRanked;
  const barColor = (level: number) =>
    layer === "air" ? AIR_RAMP[theme][level] : layer === "traffic" ? TRAFFIC_RAMP[theme][level] : METEO_DOT[theme];

  const updatedMinutes = snapshot?.ts ? (Date.now() - new Date(snapshot.ts).getTime()) / 60000 : null;
  const isFresh = updatedMinutes != null && updatedMinutes < 45;

  // Sistem temasını izle
  useEffect(() => {
    setTheme(currentTheme());
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const onChange = () => setTheme(currentTheme());
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);

  // --- Harita kurulumu ------------------------------------------------------
  useEffect(() => {
    if (!container.current) return;
    const m = new maplibregl.Map({
      container: container.current,
      style: STYLE_URL[theme],
      center: [35.4, 39.0],
      zoom: 5.4,
      minZoom: 4,
      maxZoom: 16,
      attributionControl: { compact: true },
      locale: HARITA_DILI,
    });
    map.current = m;
    m.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-right");
    m.on("load", () => setReady(true));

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
      setReady(false);
      hoverPopup.current?.remove();
      clickPopup.current?.remove();
      m.remove();
      map.current = null;
    };
  }, [theme]);

  // --- TomTom trafik katmanı ------------------------------------------------
  useEffect(() => {
    const m = map.current;
    if (!m || !ready || !TOMTOM_KEY) return;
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
    m.setLayoutProperty("tomtom-flow", "visibility", layer === "traffic" ? "visible" : "none");
  }, [ready, layer, theme]);

  // --- İl noktaları ve istasyonlar ------------------------------------------
  useEffect(() => {
    const m = map.current;
    if (!m || !ready || !snapshot) return;
    tooltips.current.clear();

    const blhs = meteoRanked.map((r) => r.value);
    const blhMin = Math.min(...blhs);
    const blhMax = Math.max(...blhs);

    const provinceFeatures = PROVINCES.map((p) => {
      let color = "rgba(0,0,0,0)";
      let hasData = false;
      let op = 1;
      let tooltip: string;
      if (layer === "meteo") {
        const w = weatherByPlate.get(p.plate);
        if (w?.boundary_layer_height != null) {
          color = METEO_DOT[theme];
          hasData = true;
          op = meteoOpacity(w.boundary_layer_height, blhMin, blhMax);
        }
        tooltip = meteoTooltip(p.name, w, p.plate);
      } else if (layer === "air") {
        const rec = airByPlate.get(p.plate);
        const dom = rec && rec.source === "station" ? dominantPollutant(rec) : null;
        if (dom) {
          color = AIR_RAMP[theme][dom.category.level];
          hasData = true;
        }
        tooltip = airTooltip(p.name, rec, p.plate);
      } else {
        const t = trafficByPlate.get(p.plate);
        const lvl = trafficLevel(t?.idx);
        if (lvl) {
          color = TRAFFIC_RAMP[theme][lvl.level];
          hasData = true;
        }
        tooltip = trafficTooltip(p.name, t, p.plate);
      }
      tooltips.current.set(p.plate, tooltip);
      return {
        type: "Feature" as const,
        id: p.plate,
        geometry: { type: "Point" as const, coordinates: [p.lon, p.lat] },
        properties: { name: p.name, color, hasData, op, tooltip },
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
            4, ["case", hover, 7, 5],
            6, ["case", hover, 11, 7.5],
            9, ["case", hover, 17, 12],
            12, ["case", hover, 24, 18],
          ] as any,
          "circle-color": ["get", "color"] as any,
          "circle-opacity": ["coalesce", ["get", "op"], 1] as any,
          "circle-stroke-color": ["case", ["get", "hasData"], MARKER_RING[theme], NO_DATA[theme].stroke] as any,
          "circle-stroke-width": ["case", ["get", "hasData"], 2, 1.5] as any,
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

      const clearHover = () => {
        if (hovered.current) {
          m.setFeatureState({ source: hovered.current.source, id: hovered.current.id }, { hover: false });
        }
        hovered.current = null;
      };

      for (const [layerId, sourceId] of [
        ["province-circles", "provinces"],
        ["station-circles", "stations"],
      ] as const) {
        m.on("mousemove", layerId, (e) => {
          const f = e.features?.[0];
          if (!f || !f.properties?.tooltip) return;
          m.getCanvas().style.cursor = "pointer";
          if (hovered.current?.id !== f.id || hovered.current?.source !== sourceId) {
            clearHover();
            hovered.current = { source: sourceId, id: f.id as number };
            m.setFeatureState({ source: sourceId, id: f.id as number }, { hover: true });
          }
          hoverPopup.current!.setLngLat((f.geometry as any).coordinates).setHTML(f.properties.tooltip).addTo(m);
        });
        m.on("mouseleave", layerId, () => {
          m.getCanvas().style.cursor = "";
          clearHover();
          hoverPopup.current?.remove();
        });
        m.on("click", layerId, (e) => {
          const f = e.features?.[0];
          if (!f || !f.properties?.tooltip) return;
          hoverPopup.current?.remove();
          clickPopup.current?.remove();
          clickPopup.current = new maplibregl.Popup({ offset: 14, className: "sa-popup", maxWidth: "270px" })
            .setLngLat((f.geometry as any).coordinates)
            .setHTML(f.properties.tooltip)
            .addTo(m);
        });
      }
    } else {
      (m.getSource("provinces") as maplibregl.GeoJSONSource).setData(provinceData as any);
      (m.getSource("stations") as maplibregl.GeoJSONSource).setData(stationData as any);
    }

    const showStations = layer === "air" && stationFeatures.length > 0;
    m.setLayerZoomRange("province-circles", 0, showStations ? STATION_ZOOM : 24);
    m.setLayoutProperty("station-circles", "visibility", showStations ? "visible" : "none");
  }, [ready, snapshot, layer, theme]);

  // Listeden bir il seçilince haritayı oraya götür ve bilgi kutusunu aç.
  // Trafik katmanında ardından ilin ŞU AN en yoğun yerine yakınlaşılır.
  const secim = useRef(0);
  const focusProvince = (plate: number) => {
    const m = map.current;
    const p = PROVINCES.find((q) => q.plate === plate);
    if (!m || !p) return;
    const bu = ++secim.current;
    if (layer === "traffic") {
      fetch(`/api/yogun?plate=${plate}`)
        .then((r) => (r.ok ? (r.json() as Promise<Yogunluk>) : null))
        .then((d) => {
          const y = d?.yerler[0];
          // Bu arada başka il seçildiyse ya da harita yenilendiyse dokunma
          if (!y || bu !== secim.current || m !== map.current) return;
          m.flyTo({ center: [y.lon, y.lat], zoom: 13, duration: 1600 });
          clickPopup.current?.remove();
          clickPopup.current = new maplibregl.Popup({ offset: 14, className: "sa-popup", maxWidth: "270px" })
            .setLngLat([y.lon, y.lat])
            .setHTML(
              `<div class="sa-tip"><div class="sa-tip-sub">${esc(p.name)} ilinde şu an en yoğun yer</div>
                <div class="sa-tip-name">${esc(y.yol ?? (y.semt ? `${y.semt} civarı` : "Adı bilinmeyen yol"))}</div>
                <div class="sa-tip-value">%${Math.round(y.yavaslama * 100)}<span>boş yola göre yavaş</span></div>
                ${historyLink(plate)}</div>`
            )
            .addTo(m);
        })
        .catch(() => {});
    }
    m.flyTo({ center: [p.lon, p.lat], zoom: Math.max(m.getZoom(), 7), duration: 900 });
    clickPopup.current?.remove();
    clickPopup.current = new maplibregl.Popup({ offset: 14, className: "sa-popup", maxWidth: "270px" })
      .setLngLat([p.lon, p.lat])
      .setHTML(tooltips.current.get(plate) ?? "")
      .addTo(m);
  };

  const visible = showAll ? ranked : ranked.slice(0, LIST_PREVIEW);

  return (
    <main className="atlas">
      <aside className="panel" aria-label="İl sıralaması">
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
              onClick={() => { setLayer(id); setShowAll(false); }}
            >
              <Icon size={15} />
              <span>{label}</span>
            </button>
          ))}
        </div>

        <div className="panel-head">
          {layer === "air" ? (
            airRanked.length > 0 ? (
              <h1>
                {airRanked.length} ilde güncel resmî ölçüm var. En yüksek değer {locative(airRanked[0].name)}.
              </h1>
            ) : (
              <h1>Şu an hiçbir ilden güncel resmî hava kalitesi ölçümü gelmiyor.</h1>
            )
          ) : layer === "meteo" ? (
            meteoRanked.length > 0 ? (
              <h1>
                Karışım yüksekliği en düşük {locative(meteoRanked[0].name)}: {meteoRanked[0].display} metre.
                Kirleticiler orada yere yakın birikebilir.
              </h1>
            ) : (
              <h1>Meteoroloji verisi henüz toplanmadı.</h1>
            )
          ) : trafficRanked.length > 0 ? (
            <h1>
              Trafik şu an en yoğun {locative(trafficRanked[0].name)}: il merkezinde akış serbest hızın %
              {Math.round(trafficRanked[0].value * 100)} altında.
            </h1>
          ) : (
            <h1>Trafik verisi henüz toplanmadı.</h1>
          )}
          <p className="updated">
            <span className={isFresh ? "dot live" : "dot"} aria-hidden="true" />
            {snapshot?.ts ? `Son güncelleme ${trTime(snapshot.ts)}` : "Güncelleme zamanı bilinmiyor"}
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
        ) : layer === "air" ? (
          <div className="panel-empty">
            <p>
              Türkiye'nin resmî istasyon ölçümleri şu an hiçbir açık kaynakta güncel olarak
              yayınlanmıyor. Bakanlık'tan canlı veri izni istendi. Geçmiş yılların doğrulanmış
              ölçümleri analizde kullanılıyor.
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
          {layer === "air"
            ? "Her il için o ildeki resmî istasyonların medyanı. Kategori, ulusal Hava Kalitesi İndeksi'ne göre en kötü kirleticiden belirlenir."
            : layer === "traffic"
              ? "Her il merkezinde bir ana arter üzerindeki anlık hızın serbest akış hızına oranı. İlin tamamını temsil etmez."
              : "Karışım yüksekliği, kirleticilerin dikey olarak dağılabildiği hava katmanıdır. Oklar rüzgârın estiği yönü, sayılar km/s hızını gösterir. Model verisidir (Open-Meteo), analizde kontrol değişkeni olarak kullanılır. Sayfa zeminindeki akış da bu rüzgârdan çizilir."}{" "}
          <Link href="/hakkinda">Yöntem</Link>
        </p>
      </aside>

      <section className="map-area" aria-label="Harita">
        <div ref={container} className="map" />
        <Legend layer={layer} theme={theme} hasStations={stations.length > 0} />
        {layer === "traffic" && !TOMTOM_KEY && (
          <div className="map-notice">
            Yol çizgileri için <code>NEXT_PUBLIC_TOMTOM_KEY</code> tanımlanmalı.
          </div>
        )}
      </section>
    </main>
  );
}

function Legend({ layer, theme, hasStations }: { layer: Layer; theme: Theme; hasStations: boolean }) {
  if (layer === "meteo") {
    return (
      <div className="legend" aria-label="Lejant">
        <div className="legend-title">Karışım yüksekliği</div>
        <div
          className="legend-gradient"
          style={{ background: `linear-gradient(to right, ${METEO_DOT[theme]}, color-mix(in srgb, ${METEO_DOT[theme]} 28%, transparent))` }}
        />
        <div className="legend-ends">
          <span>Düşük: kirleticiler birikir</span>
          <span>Yüksek: dağılır</span>
        </div>
      </div>
    );
  }
  const steps =
    layer === "air"
      ? CATEGORIES.map((c, i) => ({ color: AIR_RAMP[theme][i], label: c.label, sub: "" }))
      : TRAFFIC_LEVELS.map((t, i) => ({ color: TRAFFIC_RAMP[theme][i], label: t.label, sub: TRAFFIC_RANGES[i] }));

  return (
    <div className="legend" aria-label="Lejant">
      <div className="legend-title">
        {layer === "air" ? "Hava Kalitesi İndeksi" : "Tıkanıklık, il merkezi"}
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
      <div className="legend-keys">
        <span>
          <span className="legend-ring" />
          Veri yok
        </span>
        {layer === "air" && hasStations && <span>Yakınlaştırınca istasyonlar görünür</span>}
        {layer === "traffic" && <span>Yol çizgileri yalnızca gecikmeli yolları gösterir</span>}
      </div>
    </div>
  );
}
