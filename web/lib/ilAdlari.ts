import type { Map as HaritaNesnesi } from "maplibre-gl";

/**
 * Haritadaki 81 il adı.
 *
 * Metin katmanı (text-field / glyphs) KULLANILMAZ (CLAUDE.md, karar 6: dış yazı
 * tipi sunucusu haritayı bozmuştu). Her ad, sitenin kendi yazı tipiyle tarayıcıda
 * küçük bir görsele çizilir ve simge olarak eklenir.
 *
 * Adlar üst üste binmez: her ad için noktanın çevresindeki sekiz yönden boş olanı
 * seçilir. Yine de sığmayan ad (telefonda Türkiye'nin tamamına bakarken)
 * gizlenir, yakınlaştırınca görünür; önce büyükşehirlerin adı yazılır.
 */

type Il = { plate: number; name: string; lat: number; lon: number };

const KATMAN = "il-adlari";
/** Yazının çevresindeki açık hat; adlar her boya renginin üstünde okunsun. */
const HAT = 2;
/**
 * Türkiye'nin tamamı ekrana göre 3,5 (telefon) – 5,1 (masaüstü) yakınlıkta görünür.
 * Telefonda (< 4,4) 81 ad zaten sığmaz: yönler, hepsinin sığdığı ilk yakınlığa göre
 * seçilir; kullanıcı biraz yakınlaştırınca eksik ad kalmaz.
 */
const yerlesimZoom = (tamZoom: number) => (tamZoom < 4.4 ? 4.9 : tamZoom);
/**
 * Küçük dizüstünde 81 ad ancak 11 pikselle sığar. Boy, icon-size ile değil görselin
 * kendisiyle ayarlanır: MapLibre ara yakınlıklarda küçülmeyi çakışma hesabına katmaz.
 */
const punto0 = (zoom: number) => (zoom < 4.85 ? 11 : 12);

/** [x, y] çiftleri arasında doğrusal geçiş (MapLibre "interpolate" ile aynı). */
function ara(noktalar: [number, number][], x: number): number {
  const i = noktalar.findIndex(([a]) => a >= x);
  if (i === 0) return noktalar[0][1];
  if (i < 0) return noktalar[noktalar.length - 1][1];
  const [[x0, y0], [x1, y1]] = [noktalar[i - 1], noktalar[i]];
  return y0 + ((x - x0) / (x1 - x0)) * (y1 - y0);
}

/** 30 büyükşehir: yer darsa önce bunların adı yazılır. */
const BUYUKSEHIR = new Set([
  1, 6, 7, 9, 10, 16, 20, 21, 25, 26, 27, 31, 33, 34, 35, 38, 41, 42, 44, 45, 46, 47, 48, 52, 54, 55, 59, 61, 63, 65,
]);

/** Adın noktaya göre yeri: adın hangi kenarı/köşesi noktaya bakar (MapLibre icon-anchor). */
const YONLER = ["top", "bottom", "left", "right", "top-left", "top-right", "bottom-left", "bottom-right"] as const;
type Yon = (typeof YONLER)[number];

/** Noktanın merkezinden adın kenarına uzaklık: yakınlaştıkça nokta büyür (MapView, province-circles). */
const BOSLUK: [zoom: number, px: number][] = [[3, 6], [4, 7], [6, 9.5], [9, 14], [12, 20]];

function kayma(yon: Yon, b: number): [number, number] {
  switch (yon) {
    case "top": return [0, b];
    case "bottom": return [0, -b];
    case "left": return [b, 0];
    case "right": return [-b, 0];
    case "top-left":
    case "top-right": return [0, b - 2];
    default: return [0, 2 - b];
  }
}

// --- Görsel ------------------------------------------------------------------

type Gorsel = { en: number; boy: number; data: ImageData };

/** Sitenin geçerli yazı tipi ve boyu (erişilebilirlik panelinden değişebilir). */
export function adYaziAyari(): { aile: string; olcek: number } {
  const kok = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
  return { aile: getComputedStyle(document.body).fontFamily, olcek: Math.min(1.4, Math.max(1, kok / 16)) };
}

function ciz(ad: string, yazi: string, oran: number): Gorsel | null {
  const c = document.createElement("canvas");
  const g = c.getContext("2d", { willReadFrequently: true });
  if (!g) return null;
  g.font = yazi;
  // Kutu adın gerçek yüksekliği kadar: boş pay bırakılırsa harita komşu adları gereksiz gizler
  const olcu = g.measureText(ad);
  const ust = Math.ceil(olcu.actualBoundingBoxAscent);
  const en = Math.ceil(olcu.width) + HAT * 2;
  const boy = ust + Math.ceil(olcu.actualBoundingBoxDescent) + HAT * 2;
  c.width = en * oran;
  c.height = boy * oran;
  g.scale(oran, oran);
  g.font = yazi; // boyut değişince tuval ayarları sıfırlanır
  g.textBaseline = "alphabetic";
  g.lineJoin = "round";
  // Arayüzün yazı ve yüzey renkleri (açık/koyu tema); ilk değer, tarayıcı oklch tanımazsa
  const css = getComputedStyle(document.documentElement);
  g.strokeStyle = "#ffffff";
  g.strokeStyle = css.getPropertyValue("--surface").trim();
  g.fillStyle = "#0f1d2b";
  g.fillStyle = css.getPropertyValue("--ink").trim();
  g.lineWidth = HAT * 2;
  g.strokeText(ad, HAT, HAT + ust);
  g.fillText(ad, HAT, HAT + ust);
  return { en, boy, data: g.getImageData(0, 0, c.width, c.height) };
}

// --- Yerleşim ------------------------------------------------------------------

type Kutu = [number, number, number, number];
const kesisir = (a: Kutu, b: Kutu) => a[0] < b[2] && a[2] > b[0] && a[1] < b[3] && a[3] > b[1];

/** Her ad için, `zoom` yakınlığında komşu adlara ve noktalara en az değen yön. */
function yonleriSec(iller: Il[], boyut: Map<number, Gorsel>, zoom: number): Map<number, Yon> {
  const dunya = 512 * 2 ** zoom;
  const bosluk = ara(BOSLUK, Math.floor(zoom)); // MapLibre icon-offset'i tam sayı yakınlıkta hesaplar
  const n = iller.map((p) => {
    const r = (p.lat * Math.PI) / 180;
    return {
      x: ((p.lon + 180) / 360) * dunya,
      y: ((1 - Math.log(Math.tan(Math.PI / 4 + r / 2)) / Math.PI) / 2) * dunya,
    };
  });
  const kutular = iller.map((p, i) => {
    // +1: MapLibre'nin çakışma kutusu yuvarlamayla biraz daha büyük
    const en = boyut.get(p.plate)!.en + 1;
    const boy = boyut.get(p.plate)!.boy + 1;
    return YONLER.map((yon): Kutu => {
      const [dx, dy] = kayma(yon, bosluk);
      const sol = n[i].x + dx - (yon.includes("left") ? 0 : yon.includes("right") ? en : en / 2);
      const ust = n[i].y + dy - (yon.includes("top") ? 0 : yon.includes("bottom") ? boy : boy / 2);
      return [sol, ust, sol + en, ust + boy];
    });
  });
  // Tek başına ceza: örtülen komşu noktalar; eşitlikte önce alt, sonra üst, sağ, sol
  const r = bosluk - 2;
  const tek = kutular.map((ks, i) =>
    ks.map((k, yon) => yon * 0.01 + 2 * n.filter((o, j) => j !== i && kesisir(k, [o.x - r, o.y - r, o.x + r, o.y + r])).length)
  );
  // Çakışabilen ad çiftleri bir kez hesaplanır: [komşu il, komşunun yönü]
  const cakisan = kutular.map((ks, i) =>
    ks.map((k) => kutular.flatMap((o, j) => (j === i ? [] : o.flatMap((q, y) => (kesisir(k, q) ? [[j, y]] : [])))))
  );

  // Her tur her adı en rahat yönüne al; değişen kalmayınca dur. Takılıp kalmasın diye
  // en iyi sonucun birkaç adı oynatılıp yeniden denenir. Sayılar rastgele değil,
  // hep aynı sırayla üretilir: adların yeri her açılışta aynı olsun.
  // Çakışan ad gizlenir, bu yüzden cezası noktaya değmekten büyük.
  let tohum = 1;
  const sayi = (ust: number) => (tohum = (tohum * 48271) % 2147483647) % ust;
  let enIyi: number[] = iller.map(() => 0);
  let enAz = Infinity;
  for (let deneme = 0; deneme < 300; deneme++) {
    const secim = [...enIyi];
    if (deneme > 0) for (let k = 0; k < 8; k++) secim[sayi(secim.length)] = sayi(YONLER.length);
    const ceza = (i: number, y: number) =>
      tek[i][y] + cakisan[i][y].reduce((t, [j, yj]) => t + (secim[j] === yj ? 10 : 0), 0);
    for (let tur = 0, degisti = true; degisti && tur < 40; tur++) {
      degisti = false;
      for (let i = 0; i < iller.length; i++) {
        let yeni = secim[i];
        for (let y = 0; y < YONLER.length; y++) if (ceza(i, y) < ceza(i, yeni) - 1e-9) yeni = y;
        if (yeni !== secim[i]) {
          secim[i] = yeni;
          degisti = true;
        }
      }
    }
    const toplam = secim.reduce((t, y, i) => t + ceza(i, y), 0);
    if (toplam < enAz) {
      enAz = toplam;
      enIyi = secim;
    }
  }
  return new Map(iller.map((p, i) => [p.plate, YONLER[enIyi[i]]]));
}
// --- Taban haritadaki aynı adlar -----------------------------------------------

/** Taban harita aynı şehri/ili bir daha yazmasın ("Istanbul", "ANKARA"). */
function tabandakiAdlariGizle(m: HaritaNesnesi, iller: Il[]) {
  const adlar = [...iller.map((p) => p.name), "Hakkâri"];
  for (const l of m.getStyle().layers) {
    if (l.type !== "symbol" || l["source-layer"] !== "place" || !/city|town|state/.test(l.id)) continue;
    const ayniAd = ["in", ["coalesce", ["get", "name"], ""], ["literal", adlar]];
    const eski = m.getFilter(l.id) as unknown;
    if (JSON.stringify(eski ?? "").includes('"Hakkâri"')) continue; // zaten eklendi
    m.setFilter(l.id, (eski ? ["all", eski, ["!", ayniAd]] : ["!", ayniAd]) as any);
  }
}

// --- Katman --------------------------------------------------------------------

/**
 * Adları haritaya ekler; varsa yenisiyle değiştirir. Yazı tipi beklendiği için
 * eşzamansızdır: `gecerli` false dönerse (harita değişti, karar 20) dokunmaz.
 * `tamZoom`: Türkiye'nin tamamının bu ekrana sığdığı yakınlık; yerleşim ona göre yapılır.
 */
export async function ilAdlariniYaz(
  m: HaritaNesnesi,
  iller: Il[],
  tamZoom: number,
  gecerli: () => boolean
): Promise<void> {
  const { aile, olcek } = adYaziAyari();
  const punto = Math.round(punto0(yerlesimZoom(tamZoom)) * olcek);
  const yazi = `600 ${punto}px ${aile}`;
  try {
    await document.fonts.load(yazi, "Iğdır Şanlıurfa İzmir");
  } catch {
    // Yazı tipi gelmezse sistem yazı tipiyle çizilir
  }
  if (!gecerli()) return;

  const oran = Math.max(2, Math.ceil(window.devicePixelRatio || 1));
  const gorseller = new Map<number, Gorsel>();
  for (const p of iller) {
    const g = ciz(p.name, yazi, oran);
    if (!g) return;
    gorseller.set(p.plate, g);
  }
  const yonler = yonleriSec(iller, gorseller, yerlesimZoom(tamZoom));

  if (m.getLayer(KATMAN)) m.removeLayer(KATMAN);
  if (m.getSource(KATMAN)) m.removeSource(KATMAN);
  for (const p of iller) {
    const id = `il-adi-${p.plate}`;
    if (m.hasImage(id)) m.removeImage(id);
    const { data } = gorseller.get(p.plate)!;
    m.addImage(id, { width: data.width, height: data.height, data: data.data }, { pixelRatio: oran });
  }
  m.addSource(KATMAN, {
    type: "geojson",
    data: {
      type: "FeatureCollection",
      features: iller.map((p) => ({
        type: "Feature",
        geometry: { type: "Point", coordinates: [p.lon, p.lat] },
        properties: { gorsel: `il-adi-${p.plate}`, yon: yonler.get(p.plate), sira: BUYUKSEHIR.has(p.plate) ? 0 : 1 },
      })),
    },
  });

  const kaymalar = BOSLUK.flatMap(([z, b]) => [
    z,
    ["match", ["get", "yon"], ...YONLER.flatMap((y) => [y, ["literal", kayma(y, b)]]), ["literal", [0, 0]]],
  ]);
  // En üstte: adlar noktaların altında kesilmesin. Tıklamayı etkilemez
  // (MapView yalnızca nokta ve il alanı katmanlarını sorgular).
  m.addLayer({
    id: KATMAN,
    type: "symbol",
    source: KATMAN,
    layout: {
      "icon-image": ["get", "gorsel"],
      "icon-anchor": ["get", "yon"] as any,
      "icon-offset": ["interpolate", ["linear"], ["zoom"], ...kaymalar] as any,
      "icon-padding": 0,
      "symbol-sort-key": ["get", "sira"],
    },
  });
  tabandakiAdlariGizle(m, iller);
}
