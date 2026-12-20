import "server-only";
import sinirlar from "@/data/il-sinirlari.json";
import type { Halka } from "@/lib/geo";

/**
 * İlin sınırını SVG yoluna çevirir: il sayfasındaki çizim (IlCizimi) ve
 * paylaşım görseli (lib/ilGorseli.tsx) kullanır. Yalnızca sunucuda çalışır:
 * sınır dosyası (~90 KB) tarayıcıya gitmez. "server-only", dosya yanlışlıkla
 * istemciye alınırsa derlemeyi durdurur.
 */
export function ilYolu(
  plate: number,
  nokta: { lon: number; lat: number },
  kutu: { en: number; boy: number },
  pay: number
): { d: string; en: number; boy: number; x: number; y: number } | null {
  const halkalar = (sinirlar as unknown as Record<string, Halka[]>)[plate];
  if (!halkalar) return null;

  // Boylam, ilin enleminde kısaltılır: il gerçek oranında görünsün
  const k = Math.cos((nokta.lat * Math.PI) / 180);
  const xs = halkalar.flatMap((h) => h.map(([x]) => x * k));
  const ys = halkalar.flatMap((h) => h.map(([, y]) => -y));
  const x0 = Math.min(...xs);
  const y0 = Math.min(...ys);
  const en = Math.max(...xs) - x0;
  const boy = Math.max(...ys) - y0;
  const olcek = Math.min((kutu.en - pay * 2) / en, (kutu.boy - pay * 2) / boy);
  const px = (x: number) => +((x * k - x0) * olcek + pay).toFixed(1);
  const py = (y: number) => +((-y - y0) * olcek + pay).toFixed(1);

  return {
    d: halkalar.map((h) => `M${h.map(([x, y]) => `${px(x)} ${py(y)}`).join("L")}Z`).join(""),
    en: +(en * olcek + pay * 2).toFixed(1),
    boy: +(boy * olcek + pay * 2).toFixed(1),
    x: px(nokta.lon),
    y: py(nokta.lat),
  };
}
