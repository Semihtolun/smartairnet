import type { CSSProperties } from "react";
import AirField, { type Wind } from "@/components/AirField";
import { TRAFFIC_LEVELS, trafficLevel } from "@/lib/aqi";
import type { TrafficRecord } from "@/lib/firebase";
import { LAT0, LAT1, LON0, LON1 } from "@/lib/geo";
import { TRAFFIC_RAMP } from "@/lib/palette";
import { TURKIYE_PATH } from "@/lib/turkiye";
import provinces from "@/data/provinces.json";

/**
 * Tanıtım sayfasının görseli: şu anki Türkiye.
 *
 * 81 il merkezi gerçek konumunda bir nokta; rengi ve büyüklüğü o anki
 * trafik tıkanıklığı. Arkada, aynı izdüşümde, anlık rüzgâr akar. Hepsi
 * Firestore'daki son kayıttan çizilir; ölçümü olmayan il boş halkadır.
 *
 * Harita kütüphanesi yüklenmez (SVG + tuval): ilk açılış hafif kalsın.
 */

const W = 1000;
const H = Math.round(W / 2.26);

type Province = { plate: number; name: string; lat: number; lon: number };

/** Yön bulmak için adı yazılan iller: noktanın yanına [dx, dy, hiza]. */
const LABELS: Record<number, [number, number, "start" | "middle" | "end"]> = {
  34: [0, -16, "middle"],
  35: [-13, 5, "end"],
  6: [0, -16, "middle"],
  61: [0, -14, "middle"],
  1: [0, 24, "middle"],
  65: [0, 24, "middle"],
};

const x = (lon: number) => ((lon - LON0) / (LON1 - LON0)) * W;
const y = (lat: number) => ((LAT1 - lat) / (LAT1 - LAT0)) * H;

/** İki tema değeri de lib/palette.ts'den; hangisinin geçerli olduğunu CSS seçer. */
function ramp(level: number): CSSProperties {
  return { "--sw-light": TRAFFIC_RAMP.light[level], "--sw-dark": TRAFFIC_RAMP.dark[level] } as CSSProperties;
}

export default function TurkiyeNow({
  traffic,
  winds,
  haze,
  caption,
}: {
  traffic: TrafficRecord[];
  winds: Wind[];
  haze: number;
  caption: string;
}) {
  const byPlate = new Map(traffic.map((t) => [t.plate, t]));
  // Yoğun iller üstte çizilsin
  const dots = (provinces as Province[])
    .map((p) => ({ p, idx: byPlate.get(p.plate)?.idx ?? null }))
    .sort((a, b) => (a.idx ?? -1) - (b.idx ?? -1));

  return (
    <figure className="turkiye">
      <div className="turkiye-stage">
        <AirField winds={winds} haze={haze} />
        <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={caption}>
          <path className="turkiye-kara" d={TURKIYE_PATH} />
          {dots.map(({ p, idx }) => {
            const lvl = trafficLevel(idx);
            return lvl ? (
              <circle
                key={p.plate}
                className="il-dot"
                cx={x(p.lon)}
                cy={y(p.lat)}
                r={5.5 + Math.max(0, idx!) * 7}
                style={ramp(lvl.level)}
              >
                <title>{`${p.name}: %${Math.round(idx! * 100)} tıkanıklık`}</title>
              </circle>
            ) : (
              <circle key={p.plate} className="il-dot il-dot-bos" cx={x(p.lon)} cy={y(p.lat)} r={5}>
                <title>{`${p.name}: veri yok`}</title>
              </circle>
            );
          })}
          {(provinces as Province[])
            .filter((p) => LABELS[p.plate])
            .map((p) => {
              const [dx, dy, anchor] = LABELS[p.plate];
              return (
                <text key={p.plate} className="il-ad" x={x(p.lon) + dx} y={y(p.lat) + dy} textAnchor={anchor}>
                  {p.name}
                </text>
              );
            })}
        </svg>
      </div>
      <figcaption>
        <p>{caption}</p>
        <ul className="turkiye-lejant" aria-label="Trafik renkleri">
          {TRAFFIC_LEVELS.map((l) => (
            <li key={l.label}>
              <span className="swatch" style={ramp(l.level)} aria-hidden="true" />
              {l.label}
            </li>
          ))}
        </ul>
      </figcaption>
    </figure>
  );
}
