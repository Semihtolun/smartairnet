"use client";

import { useEffect, useRef, useState } from "react";
import maplibregl from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import { firstSymbolLayer, FLOW_TILES, HARITA_DILI, STYLE_URL, TOMTOM_KEY } from "@/lib/harita";
import { currentTheme, onThemeChange, type Theme } from "@/lib/palette";
import { hareketAzalt } from "@/lib/erisilebilirlik";
import type { YogunYer, Yogunluk } from "@/lib/yogunluk";

/**
 * Seçilen ilde trafiğin şu an en yoğun olduğu yer, harita üzerinde.
 *
 * Açılışta en yoğun yere yakınlaşır; listeden öbür yoğun yerlere ya da
 * ilin tamamına geçilir. Hesap sunucudadır (lib/yogunluk.ts).
 */

/** Listede ve işarette görünen ad. */
export function yerAdi(y: Pick<YogunYer, "yol" | "semt">): string {
  return y.yol ?? (y.semt ? `${y.semt} civarı` : "Adı bilinmeyen yol");
}

const yuzde = (v: number) => `%${Math.round(v * 100)}`;

export default function YogunHarita({ plate, name }: { plate: number; name: string }) {
  const container = useRef<HTMLDivElement>(null);
  const map = useRef<maplibregl.Map | null>(null);
  const markers = useRef<maplibregl.Marker[]>([]);
  const [theme, setTheme] = useState<Theme | null>(null);
  // Yüklenmesi biten harita nesnesi (boolean değil): tema değişince harita
  // yeniden kurulur; yeni harita yüklenmeden katman eklenmesin (MapView ile aynı)
  const [hazir, setHazir] = useState<maplibregl.Map | null>(null);
  const [data, setData] = useState<Yogunluk | null>(null);
  const [error, setError] = useState<string | null>(null);
  /** Seçili yoğun yerin sırası; null = ilin tamamı. */
  const [secili, setSecili] = useState<number | null>(0);

  useEffect(() => {
    let iptal = false;
    setData(null);
    setError(null);
    setSecili(0);
    fetch(`/api/yogun?plate=${plate}`)
      .then((r) => r.json().then((j) => ({ ok: r.ok, j })))
      .then(({ ok, j }) => {
        if (iptal) return;
        if (ok) setData(j);
        else setError(j.error ?? "Anlık trafik verisi alınamadı.");
      })
      .catch(() => !iptal && setError("Anlık trafik verisine ulaşılamadı."));
    return () => {
      iptal = true;
    };
  }, [plate]);

  useEffect(() => {
    setTheme(currentTheme());
    return onThemeChange(() => setTheme(currentTheme()));
  }, []);

  useEffect(() => {
    if (!container.current || !theme) return;
    const m = new maplibregl.Map({
      container: container.current,
      style: STYLE_URL[theme],
      center: [35.4, 39],
      zoom: 5,
      minZoom: 4,
      maxZoom: 16,
      attributionControl: { compact: true },
      // Sayfa içinde: tekerlek haritayı değil sayfayı kaydırsın
      cooperativeGestures: true,
      locale: HARITA_DILI,
    });
    map.current = m;
    m.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-right");
    m.on("load", () => setHazir(m));
    // Koyu stilde eksik simge ("circle-11"): boş görselle karşıla (MapView ile aynı)
    m.on("styleimagemissing", (e) => {
      if (!m.hasImage(e.id)) m.addImage(e.id, { width: 1, height: 1, data: new Uint8Array(4) });
    });
    return () => {
      setHazir(null);
      markers.current = [];
      // Yüklenirken kaldırılan stilin iptal hatasını yut (MapView ile aynı)
      m.style?.on("error", () => {});
      m.remove();
      map.current = null;
    };
  }, [theme]);

  // İl sınırı, yol çizgileri ve işaretler
  useEffect(() => {
    const m = map.current;
    if (!m || hazir !== m || !theme) return;
    markers.current.forEach((k) => k.remove());
    markers.current = [];

    const sinir = {
      type: "Feature" as const,
      properties: {},
      geometry: { type: "MultiPolygon" as const, coordinates: data?.sinir ?? [] },
    };
    const renk = theme === "dark" ? "#7fc6d2" : "#24708f";
    const src = m.getSource("il-sinir") as maplibregl.GeoJSONSource | undefined;
    if (src) src.setData(sinir);
    else {
      const ust = firstSymbolLayer(m);
      m.addSource("il-sinir", { type: "geojson", data: sinir });
      m.addLayer({ id: "il-alan", type: "fill", source: "il-sinir", paint: { "fill-color": renk, "fill-opacity": 0.06 } }, ust);
      m.addLayer({ id: "il-cizgi", type: "line", source: "il-sinir", paint: { "line-color": renk, "line-width": 1.5, "line-opacity": 0.7 } }, ust);
      if (TOMTOM_KEY) {
        m.addSource("tomtom-flow", { type: "raster", tiles: [FLOW_TILES], tileSize: 256, attribution: "Trafik © TomTom" });
        m.addLayer({ id: "tomtom-flow", type: "raster", source: "tomtom-flow", paint: { "raster-opacity": 0.9 } }, ust);
      }
    }

    data?.yerler.forEach((y, i) => {
      const el = document.createElement("button");
      el.type = "button";
      el.className = "yogun-isaret";
      el.textContent = String(i + 1);
      el.setAttribute("aria-label", `${i + 1}. yoğun yer: ${yerAdi(y)}`);
      el.addEventListener("click", () => setSecili(i));
      markers.current.push(new maplibregl.Marker({ element: el }).setLngLat([y.lon, y.lat]).addTo(m));
    });
  }, [hazir, theme, data]);

  // Görünüm: seçili yere ya da ilin tamamına
  useEffect(() => {
    const m = map.current;
    if (!m || hazir !== m || !data) return;
    const sakin = hareketAzalt();
    markers.current.forEach((k, i) => k.getElement().classList.toggle("secili", i === secili));
    const y = secili === null ? undefined : data.yerler[secili];
    if (y) m.flyTo({ center: [y.lon, y.lat], zoom: 13, duration: sakin ? 0 : 1200 });
    else m.fitBounds(data.kutu, { padding: 28, duration: sakin ? 0 : 900 });
  }, [hazir, data, secili]);

  const saat = data
    ? new Date(data.ts).toLocaleTimeString("tr-TR", { timeZone: "Europe/Istanbul", hour: "2-digit", minute: "2-digit" })
    : null;
  const ilk = data?.yerler[0];

  return (
    <section className="chart-card yogun" aria-labelledby="yogun-baslik">
      <header>
        <h2 id="yogun-baslik">Trafik şu an en çok nerede yoğun?</h2>
        <p aria-live="polite">
          {error
            ? error
            : !data
              ? `${name} yolları taranıyor…`
              : ilk
                ? `${saat} itibarıyla ${name} ilinde en yoğun yer: ${yerAdi(ilk)}. Akış, yolun boş hâlinden ${yuzde(ilk.yavaslama)} yavaş.`
                : `${saat} itibarıyla ${name} ilinde belirgin bir yoğunluk yok.`}
        </p>
      </header>
      <div className="yogun-govde">
        <div ref={container} className="yogun-harita" role="region" aria-label={`${name} trafik haritası`} />
        {data && data.yerler.length > 0 && (
          <div className="yogun-liste">
            <ol>
              {data.yerler.map((y, i) => (
                <li key={`${y.lat},${y.lon}`}>
                  <button type="button" aria-pressed={secili === i} onClick={() => setSecili(i)}>
                    <span className="yogun-sira" aria-hidden="true">{i + 1}</span>
                    <span>
                      <strong>{yerAdi(y)}</strong>
                      <small>
                        {y.yol && y.semt ? `${y.semt}, ` : ""}serbest akış hızından {yuzde(y.yavaslama)} yavaş
                      </small>
                    </span>
                  </button>
                </li>
              ))}
            </ol>
            <button type="button" className="link-button" onClick={() => setSecili(null)}>
              İlin tamamını göster
            </button>
          </div>
        )}
      </div>
      <p className="yogun-not">
        İldeki ana yolların TomTom'dan alınan anlık akışı taranır; sıralama hem yavaşlamaya hem de
        yavaşlayan yolun uzunluğuna bakar. Aşağıdaki grafik ise yalnızca il merkezindeki ölçüm
        noktasını gösterir; analizde o kullanılır.
      </p>
    </section>
  );
}
