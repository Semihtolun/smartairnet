"use client";

import { useEffect, useMemo, useState } from "react";
import dynamic from "next/dynamic";
import {
  CartesianGrid,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

// Harita kütüphanesi yalnızca tarayıcıda çalışır ve büyüktür: sonradan yüklenir
const YogunHarita = dynamic(() => import("@/components/YogunHarita"), {
  ssr: false,
  loading: () => <div className="notice">Harita yükleniyor…</div>,
});

type Point = {
  ts: string;
  congestion: number | null;
  pm10: number | null;
};

type Province = { plate: number; name: string };

const RANGES = [
  { hours: 24, label: "24 saat" },
  { hours: 72, label: "3 gün" },
  { hours: 168, label: "7 gün" },
];

/**
 * Tasarım notu: trafik ve kirlilik İKİ AYRI grafikte, alt alta ve aynı zaman
 * ekseniyle gösterilir. Çift eksenli tek grafik (iki farklı ölçek üst üste)
 * okuyucuyu yanıltır: eksen ölçekleri değiştirilerek iki eğri istenildiği
 * kadar "örtüşüyor" gösterilebilir. Alt alta düzen, tepe saatlerin
 * karşılaştırılmasını yanıltmadan sağlar.
 */
export default function HistoryCharts({
  provinces,
  initialPlate,
}: {
  provinces: Province[];
  initialPlate: number;
}) {
  const [plate, setPlate] = useState(initialPlate);
  const [hours, setHours] = useState(72);
  const [data, setData] = useState<Point[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setData(null);
    setError(null);
    fetch(`/api/history?plate=${plate}`)
      .then((r) => r.json().then((j) => ({ ok: r.ok, j })))
      .then(({ ok, j }) => {
        if (cancelled) return;
        if (!ok) setError(j.error ?? "Veri alınamadı.");
        else setData(j.series ?? []);
      })
      .catch(() => !cancelled && setError("Veri kaynağına ulaşılamadı."));
    // Adres çubuğunu güncelle ki sayfa paylaşılabilsin
    window.history.replaceState(null, "", `/il/${plate}`);
    return () => {
      cancelled = true;
    };
  }, [plate]);

  const rows = useMemo(
    () =>
      (data ?? [])
        .map((p) => ({
          ...p,
          t: new Date(p.ts).getTime(),
          congestionPct: p.congestion != null ? Math.round(p.congestion * 100) : null,
        }))
        .filter((p) => p.t >= Date.now() - hours * 3600_000),
    [data, hours]
  );

  const hasTraffic = rows.some((r) => r.congestionPct != null);
  const hasAir = rows.some((r) => r.pm10 != null);
  const name = provinces.find((p) => p.plate === plate)?.name ?? "";

  // Günlük görünümlerde her gün eksende bir kez: gece yarısı (İstanbul, UTC+3)
  const gunler = useMemo(() => {
    if (hours <= 24 || rows.length === 0) return undefined;
    const GUN = 24 * 3600_000;
    const FARK = 3 * 3600_000;
    const out: number[] = [];
    for (let t = Math.ceil((rows[0].t + FARK) / GUN) * GUN - FARK; t <= rows[rows.length - 1].t; t += GUN) out.push(t);
    return out;
  }, [rows, hours]);

  const fmtTick = (t: number) =>
    new Date(t).toLocaleString("tr-TR", {
      timeZone: "Europe/Istanbul",
      ...(hours <= 24 ? { hour: "2-digit", minute: "2-digit" } : { day: "numeric", month: "short" }),
    });
  const fmtFull = (t: number) =>
    new Date(t).toLocaleString("tr-TR", {
      timeZone: "Europe/Istanbul",
      day: "numeric",
      month: "short",
      hour: "2-digit",
      minute: "2-digit",
    });

  return (
    <div className="history">
      <div className="history-controls">
        <label className="select">
          <span>İl</span>
          <select value={plate} onChange={(e) => setPlate(Number(e.target.value))}>
            {provinces.map((p) => (
              <option key={p.plate} value={p.plate}>
                {p.name}
              </option>
            ))}
          </select>
        </label>
      </div>

      <YogunHarita plate={plate} name={name} />

      <div className="history-range">
        <h2>Son günlerin grafiği</h2>
        <div className="segmented" role="tablist" aria-label="Zaman aralığı">
          {RANGES.map((r) => (
            <button
              key={r.hours}
              role="tab"
              aria-selected={hours === r.hours}
              className={hours === r.hours ? "active" : ""}
              onClick={() => setHours(r.hours)}
            >
              {r.label}
            </button>
          ))}
        </div>
      </div>

      {error && <div className="notice">{error}</div>}
      {!error && data === null && <div className="notice">Yükleniyor…</div>}

      {data && (
        <>
          <section className="chart-card">
            <header>
              <h2>Saat saat trafik tıkanıklığı</h2>
              <p>{name} il merkezi örneklem noktası · TomTom · % (0 = akıcı)</p>
            </header>
            {hasTraffic ? (
              <ResponsiveContainer width="100%" height={240}>
                <LineChart data={rows} margin={{ top: 8, right: 16, bottom: 0, left: -8 }}>
                  <CartesianGrid stroke="var(--hairline)" vertical={false} />
                  <XAxis
                    dataKey="t"
                    type="number"
                    domain={["dataMin", "dataMax"]}
                    scale="time"
                    tickFormatter={fmtTick}
                    ticks={gunler}
                    stroke="var(--ink-muted)"
                    fontSize={12}
                    minTickGap={40}
                  />
                  <YAxis domain={[0, 100]} unit="%" stroke="var(--ink-muted)" fontSize={12} width={48} />
                  <Tooltip
                    labelFormatter={(t) => fmtFull(Number(t))}
                    formatter={(v) => [`%${v}`, "Tıkanıklık"]}
                    contentStyle={{
                      background: "var(--surface-raised)",
                      border: "1px solid var(--border)",
                      borderRadius: 8,
                      color: "var(--ink)",
                    }}
                  />
                  <Line
                    type="monotone"
                    dataKey="congestionPct"
                    stroke="var(--series-traffic)"
                    strokeWidth={2}
                    dot={false}
                    connectNulls={false}
                    isAnimationActive={false}
                  />
                </LineChart>
              </ResponsiveContainer>
            ) : (
              <div className="chart-empty">Bu aralıkta trafik ölçümü yok.</div>
            )}
          </section>

          <section className="chart-card">
            <header>
              <h2>PM10</h2>
              <p>{name} · resmî istasyonların medyanı · µg/m³ · kesikli çizgi: ulusal "İyi" sınırı (50)</p>
            </header>
            {hasAir ? (
              <ResponsiveContainer width="100%" height={240}>
                <LineChart data={rows} margin={{ top: 8, right: 16, bottom: 0, left: -8 }}>
                  <CartesianGrid stroke="var(--hairline)" vertical={false} />
                  <XAxis
                    dataKey="t"
                    type="number"
                    domain={["dataMin", "dataMax"]}
                    scale="time"
                    tickFormatter={fmtTick}
                    ticks={gunler}
                    stroke="var(--ink-muted)"
                    fontSize={12}
                    minTickGap={40}
                  />
                  <YAxis stroke="var(--ink-muted)" fontSize={12} width={48} />
                  <ReferenceLine y={50} stroke="var(--ink-muted)" strokeDasharray="4 4" />
                  <Tooltip
                    labelFormatter={(t) => fmtFull(Number(t))}
                    formatter={(v) => [`${Number(v).toFixed(1)} µg/m³`, "PM10"]}
                    contentStyle={{
                      background: "var(--surface-raised)",
                      border: "1px solid var(--border)",
                      borderRadius: 8,
                      color: "var(--ink)",
                    }}
                  />
                  <Line
                    type="monotone"
                    dataKey="pm10"
                    stroke="var(--series-air)"
                    strokeWidth={2}
                    dot={false}
                    connectNulls={false}
                    isAnimationActive={false}
                  />
                </LineChart>
              </ResponsiveContainer>
            ) : (
              <div className="chart-empty">
                Bu aralıkta resmî istasyon ölçümü yok. Model tahmini bilerek gösterilmiyor.
              </div>
            )}
          </section>

          <p className="caveat">
            İki grafik aynı zaman eksenini paylaşır; tepe saatlerini alt alta karşılaştırabilirsiniz.
            Aynı anda yükselmeleri tek başına nedensellik göstermez: kirlilik rüzgâr ve sıcaklıktan
            da güçlü etkilenir. Bu ilişki analiz bölümünde meteoroloji kontrol edilerek incelenir.
          </p>
        </>
      )}
    </div>
  );
}
