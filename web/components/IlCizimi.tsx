import "server-only";
import { ilYolu } from "@/lib/ilSiniri";

/** İlin sınır çizimi (il sayfası). Sunucuda üretilir; sayfaya yalnızca bu ilin yolu (1–2 KB) yazılır. */
export default function IlCizimi({ plate, name, lon, lat }: { plate: number; name: string; lon: number; lat: number }) {
  const y = ilYolu(plate, { lon, lat }, { en: 200, boy: 200 }, 6);
  if (!y) return null;
  return (
    <svg
      className="iu-cizim"
      viewBox={`0 0 ${y.en} ${y.boy}`}
      role="img"
      aria-label={`${name} ilinin sınırları; nokta, trafiğin ölçüldüğü yer`}
    >
      <path d={y.d} />
      <circle cx={y.x} cy={y.y} r="5" />
    </svg>
  );
}