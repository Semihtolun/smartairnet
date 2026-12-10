import AirField, { type Wind } from "@/components/AirField";
import type { WeatherRecord } from "@/lib/firebase";
import { LAT0, LAT1, LON0, LON1 } from "@/lib/geo";
import { KARISIM, karisimLevel, karisimRenk } from "@/lib/karisim";
import { TURKIYE_PATH } from "@/lib/turkiye";
import provinces from "@/data/provinces.json";

/**
 * Tanıtım sayfasının görseli: şu an Türkiye'nin havası.
 *
 * 81 il merkezi gerçek konumunda bir nokta; koyuluğu havanın ne kadar
 * sıkışık olduğu (karışım yüksekliği). Arkada, aynı izdüşümde, anlık
 * rüzgâr akar. İkisi de Firestore'daki son kayıttan.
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

export default function TurkiyeNow({
  weather,
  winds,
  haze,
  caption,
}: {
  weather: WeatherRecord[];
  winds: Wind[];
  haze: number;
  caption: string;
}) {
  const byPlate = new Map(weather.map((w) => [w.plate, w]));

  return (
    <figure className="turkiye">
      <div className="turkiye-stage">
        <AirField winds={winds} haze={haze} />
        <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={caption}>
          <path className="turkiye-kara" d={TURKIYE_PATH} />
          {(provinces as Province[]).map((p) => {
            const blh = byPlate.get(p.plate)?.boundary_layer_height;
            if (blh == null) return null;
            return (
              <circle
                key={p.plate}
                className="il-dot"
                cx={x(p.lon)}
                cy={y(p.lat)}
                r={6.5}
                style={karisimRenk(karisimLevel(blh))}
              >
                <title>{`${p.name}: hava ${Math.round(blh).toLocaleString("tr-TR")} metreye kadar karışabiliyor`}</title>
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
        <div className="turkiye-lejant">
          <span>Havanın karıştığı yükseklik:</span>
          <ul>
            {KARISIM.map((k, i) => (
              <li key={k.label}>
                <span className="swatch" style={karisimRenk(i)} aria-hidden="true" />
                {k.label}
              </li>
            ))}
          </ul>
        </div>
      </figcaption>
    </figure>
  );
}
