"use client";

import { useEffect, useRef, useState } from "react";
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
  NO_DATA,
  STATUS,
  TRAFFIC_RAMP,
  type StatusKey,
  type Theme,
} from "@/lib/palette";
import provinces from "@/data/provinces.json";

type Layer = "air" | "traffic";

/**
 * MİMARİ NOTU
 *
 * Trafik iki katmandan oluşur:
 *  1. GÖRSEL: TomTom Flow Tiles, tarayıcıdan doğrudan (günde 50.000 ücretsiz).
 *  2. SAYISAL: 81 il merkezindeki örneklem noktaları (Firestore).
 *
 * Hava kalitesi iki ölçekte gösterilir:
 *  - Uzaktan (zoom < STATION_ZOOM): il noktaları. İlde istasyon varsa
 *    istasyonların medyanı (dolu nokta), yoksa model tahmini (soluk nokta).
 *  - Yakından (zoom ≥ STATION_ZOOM): tek tek izleme istasyonları.
 *
 * Ölçüm ile model tahmini görsel olarak AYRI tutulur; bilimsel olarak
 * aynı şey değildirler.
 */

const TOMTOM_KEY = process.env.NEXT_PUBLIC_TOMTOM_KEY ?? "";

// relative-delay: yalnızca gecikmeli yolları çizer. thickness yalnızca
// absolute | relative | relative-delay | reduced-sensitivity ile çalışır.
const FLOW_TILES = `https://api.tomtom.com/traffic/map/4/tile/flow/relative-delay/{z}/{x}/{y}.png?key=${TOMTOM_KEY}&thickness=12`;

/** Bu zoom'dan itibaren il noktaları yerine istasyonlar gösterilir. */
const STATION_ZOOM = 7.5;

/**
 * Taban harita: OpenFreeMap vektör haritası (ücretsiz, anahtarsız).
 * Vektör olduğu için yazılar ve yollar her zoom'da keskindir.
 * Karanlık stil yüklenemezse açık stile dönülür (bkz. harita kurulumu).
 */
const STYLE_URL: Record<Theme, string> = {
  light: "https://tiles.openfreemap.org/styles/positron",
  dark: "https://tiles.openfreemap.org/styles/dark",
};

/** Stildeki ilk yazı katmanı — trafik çizgileri bunun altına konur. */
function firstSymbolLayer(m: maplibregl.Map): string | undefined {
  return m.getStyle().layers?.find((l) => l.type === "symbol")?.id;
}

// --- Bilgi kutusu içeriği ----------------------------------------------------

function esc(s: unknown): string {
  return String(s ?? "").replace(/[&<>"]/g, (c) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]!)
  );
}

function statusBadge(status: StatusKey, label: string): string {
  const s = STATUS[status];
  return `<span class="sa-status"><i style="color:${s.color}">${s.icon}</i>${label}</span>`;
}

function trTime(iso?: string | null): string {
  if (!iso) return "";
  return new Date(iso).toLocaleString("tr-TR", {
    timeZone: "Europe/Istanbul",
    hour: "2-digit",
    minute: "2-digit",
    day: "numeric",
    month: "short",
  });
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
  return `<a class="sa-tip-link" href="/il/${plate}">Son günlerin grafiği →</a>`;
}

function airTooltip(name: string, rec: any, plate: number): string {
  const dom = rec ? dominantPollutant(rec) : null;
  if (!dom) {
    return `<div class="sa-tip"><div class="sa-tip-name">${esc(name)}</div>
      <div class="sa-tip-empty">Hava kalitesi verisi yok</div>${historyLink(plate)}</div>`;
  }
  const source =
    rec.source === "station"
      ? `${rec.station_count} istasyonun medyanı`
      : "Model tahmini — bu ilde güncel istasyon ölçümü yok";
  return `<div class="sa-tip">
    <div class="sa-tip-name">${esc(name)}</div>
    ${statusBadge(dom.category.status, dom.category.label)}
    <div class="sa-tip-value">${Math.round(dom.value)}<span>µg/m³ · ${POLLUTANT_LABELS[dom.pollutant]}</span></div>
    <div class="sa-tip-rows">${pollutantRows(rec)}</div>
    <div class="sa-tip-source">${source}</div>
    <div class="sa-tip-note">${dom.category.advice}</div>
    ${historyLink(plate)}
  </div>`;
}

function stationTooltip(s: any): string {
  const dom = dominantPollutant(s);
  if (!dom) return "";
  return `<div class="sa-tip">
    <div class="sa-tip-name">${esc(s.station_name)}</div>
    <div class="sa-tip-sub">${esc(s.province)} · ${
      s.sensor_type === "low_cost"
        ? "düşük maliyetli sensör (il değerine katılmaz)"
        : "resmî izleme istasyonu"
    }</div>
    ${statusBadge(dom.category.status, dom.category.label)}
    <div class="sa-tip-value">${Math.round(dom.value)}<span>µg/m³ · ${POLLUTANT_LABELS[dom.pollutant]}</span></div>
    <div class="sa-tip-rows">${pollutantRows(s)}</div>
    <div class="sa-tip-source">Ölçüm: ${trTime(s.measured_at)}${s.provider ? ` · ${esc(s.provider)}` : ""}</div>
  </div>`;
}

function trafficTooltip(name: string, t: any, plate: number): string {
  const lvl = trafficLevel(t?.idx);
  if (!t || !lvl) {
    return `<div class="sa-tip"><div class="sa-tip-name">${esc(name)}</div>
      <div class="sa-tip-empty">Trafik verisi yok</div>${historyLink(plate)}</div>`;
  }
  return `<div class="sa-tip">
    <div class="sa-tip-name">${esc(name)}</div>
    ${statusBadge(lvl.status, lvl.label)}
    <div class="sa-tip-value">%${Math.round(t.idx * 100)}<span>tıkanıklık</span></div>
    <div class="sa-tip-rows">
      <div class="sa-tip-row"><span>Anlık hız</span><b>${t.cur} km/s</b></div>
      <div class="sa-tip-row"><span>Serbest akış</span><b>${t.free} km/s</b></div>
    </div>
    ${t.low_conf ? `<div class="sa-tip-note">Düşük güvenilirlikli ölçüm — analize dahil edilmez.</div>` : ""}
    ${historyLink(plate)}
  </div>`;
}

// --- Bileşen -----------------------------------------------------------------

export default function MapView({ snapshot }: { snapshot: any }) {
  const container = useRef<HTMLDivElement>(null);
  const map = useRef<maplibregl.Map | null>(null);
  const hoverPopup = useRef<maplibregl.Popup | null>(null);
  const hovered = useRef<{ source: string; id: number } | null>(null);

  const [layer, setLayer] = useState<Layer>("air");
  const [theme, setTheme] = useState<Theme>("light");
  const [ready, setReady] = useState(false);

  const stationCount = (snapshot?.air_stations ?? []).filter((s: any) => s.lat != null).length;
  const hasModelRows = (snapshot?.air_province ?? []).some((r: any) => r.source === "model");

  // Sistem temasını izle
  useEffect(() => {
    setTheme(currentTheme());
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const onChange = () => setTheme(currentTheme());
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);

  // --- Harita kurulumu (tema değişince yeniden kurulur) ---------------------
  useEffect(() => {
    if (!container.current) return;

    const m = new maplibregl.Map({
      container: container.current,
      style: STYLE_URL[theme],
      center: [35.2, 39.0],
      zoom: 5.3,
      minZoom: 4,
      maxZoom: 16,
      attributionControl: { compact: true },
    });
    map.current = m;

    m.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-right");
    m.on("load", () => setReady(true));

    // Karanlık stil yüklenemezse açık stile dön (harita boş kalmasın).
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
      m.remove();
      map.current = null;
    };
  }, [theme]);

  // --- TomTom trafik tile katmanı ------------------------------------------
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

  // --- İl noktaları ve istasyonlar -----------------------------------------
  useEffect(() => {
    const m = map.current;
    if (!m || !ready || !snapshot) return;

    // İl düzeyi hava verisi: yeni şemada air_province (istasyon medyanı +
    // model yedeği), eski snapshot'larda yalnızca air_model vardır.
    const airRows: any[] =
      snapshot.air_province ??
      (snapshot.air_model ?? []).map((r: any) => ({ ...r, source: "model", station_count: 0 }));
    const airByPlate = new Map<number, any>(airRows.map((r) => [r.plate, r]));
    const trafficByPlate = new Map<number, any>((snapshot.traffic ?? []).map((r: any) => [r.plate, r]));

    // --- il noktaları
    const provinceFeatures = (provinces as any[]).map((p) => {
      let color = "rgba(0,0,0,0)";
      let hasData = false;
      let measured = true;
      let tooltip = "";

      if (layer === "air") {
        const rec = airByPlate.get(p.plate);
        const dom = rec ? dominantPollutant(rec) : null;
        if (dom) {
          color = AIR_RAMP[theme][dom.category.level];
          hasData = true;
          measured = rec.source === "station";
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

      return {
        type: "Feature" as const,
        id: p.plate,
        geometry: { type: "Point" as const, coordinates: [p.lon, p.lat] },
        properties: { name: p.name, color, hasData, measured, tooltip },
      };
    });

    // --- istasyonlar
    const stationFeatures = (snapshot.air_stations ?? [])
      .filter((s: any) => s.lat != null && s.lon != null)
      .map((s: any, i: number) => {
        const dom = dominantPollutant(s);
        return {
          type: "Feature" as const,
          id: i + 1,
          geometry: { type: "Point" as const, coordinates: [s.lon, s.lat] },
          properties: {
            color: dom ? AIR_RAMP[theme][dom.category.level] : "rgba(0,0,0,0)",
            hasData: !!dom,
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
          // Model tahmini olan iller soluk: ölçümle karışmasın
          "circle-opacity": ["case", ["get", "measured"], 1, 0.45] as any,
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
          "circle-stroke-color": MARKER_RING[theme],
          "circle-stroke-width": 1.5,
        },
      });

      // --- üzerine gelince bilgi kutusu (iki katman için ortak)
      const clearHover = () => {
        if (hovered.current) {
          m.setFeatureState(
            { source: hovered.current.source, id: hovered.current.id },
            { hover: false }
          );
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
          hoverPopup.current!
            .setLngLat((f.geometry as any).coordinates)
            .setHTML(f.properties.tooltip)
            .addTo(m);
        });
        m.on("mouseleave", layerId, () => {
          m.getCanvas().style.cursor = "";
          clearHover();
          hoverPopup.current?.remove();
        });
        // Dokunmatik ekranlar
        m.on("click", layerId, (e) => {
          const f = e.features?.[0];
          if (!f || !f.properties?.tooltip) return;
          new maplibregl.Popup({ offset: 14, className: "sa-popup", maxWidth: "270px" })
            .setLngLat((f.geometry as any).coordinates)
            .setHTML(f.properties.tooltip)
            .addTo(m);
        });
      }
    } else {
      (m.getSource("provinces") as maplibregl.GeoJSONSource).setData(provinceData as any);
      (m.getSource("stations") as maplibregl.GeoJSONSource).setData(stationData as any);
    }

    // Hava katmanında yakınlaşınca il noktaları gizlenip istasyonlar görünür.
    // İstasyon verisi yoksa il noktaları her zoom'da kalır.
    const showStations = layer === "air" && stationFeatures.length > 0;
    m.setLayerZoomRange("province-circles", 0, showStations ? STATION_ZOOM : 24);
    m.setLayoutProperty("station-circles", "visibility", showStations ? "visible" : "none");
  }, [ready, snapshot, layer, theme]);

  return (
    <div className="map-card">
      <div className="map-toolbar">
        <div className="segmented" role="tablist" aria-label="Harita katmanı">
          <button
            role="tab"
            aria-selected={layer === "air"}
            className={layer === "air" ? "active" : ""}
            onClick={() => setLayer("air")}
          >
            Hava kalitesi
          </button>
          <button
            role="tab"
            aria-selected={layer === "traffic"}
            className={layer === "traffic" ? "active" : ""}
            onClick={() => setLayer("traffic")}
          >
            Trafik yoğunluğu
          </button>
        </div>
        {layer === "air" && stationCount > 0 && (
          <span className="hint">{stationCount} istasyonu görmek için yakınlaştırın</span>
        )}
        {layer === "traffic" && TOMTOM_KEY && (
          <span className="hint">Yol çizgileri için bir şehre yakınlaştırın</span>
        )}
      </div>

      {!TOMTOM_KEY && layer === "traffic" && (
        <div className="notice">
          Trafik katmanı için <code>NEXT_PUBLIC_TOMTOM_KEY</code> tanımlanmalı.
        </div>
      )}

      <div className="map-frame">
        <div ref={container} className="map" />
        <Legend layer={layer} theme={theme} showModelKey={hasModelRows} />
      </div>
    </div>
  );
}

function Legend({
  layer,
  theme,
  showModelKey,
}: {
  layer: Layer;
  theme: Theme;
  showModelKey: boolean;
}) {
  const steps =
    layer === "air"
      ? CATEGORIES.map((c, i) => ({ color: AIR_RAMP[theme][i], label: c.label, sub: "" }))
      : TRAFFIC_LEVELS.map((t, i) => ({
          color: TRAFFIC_RAMP[theme][i],
          label: t.label,
          sub: TRAFFIC_RANGES[i],
        }));

  return (
    <div className="legend" aria-label="Lejant">
      <div className="legend-title">
        {layer === "air" ? "Hava kalitesi indeksi" : "Tıkanıklık (il merkezi)"}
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
        {layer === "air" && showModelKey && (
          <span className="legend-nodata">
            <span className="legend-dot legend-dot-model" style={{ background: AIR_RAMP[theme][0] }} />
            Soluk: istasyon yok, model tahmini
          </span>
        )}
        <span className="legend-nodata">
          <span className="legend-ring" />
          Veri yok
        </span>
      </div>
    </div>
  );
}
