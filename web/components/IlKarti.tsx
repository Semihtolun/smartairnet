"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { categorize, dominantPollutant, POLLUTANT_LABELS, trafficLevel } from "@/lib/aqi";
import { AIR_RAMP, METEO_DOT, STATUS, TRAFFIC_RAMP, type StatusKey, type Theme } from "@/lib/palette";
import { KARISIM, karisimCumlesi, karisimDurumu, karisimLevel, KOYULUK } from "@/lib/karisim";
import { fmt, ruzgarAdi, windFrom } from "@/lib/bicim";
import Terim from "@/components/Terim";
import HavaKaynagi from "@/components/HavaKaynagi";
import { eskiOlcum, gunlukOrtalama, olcumSuresi } from "@/lib/havaKaynagi";
import { TOMTOM_KEY } from "@/lib/harita";
import type { Yogunluk, YogunYer } from "@/lib/yogunluk";
import { sonIlKaydet } from "@/lib/ilim";
import { useAltPanel } from "@/lib/altPanel";
import IlimDugmesi from "@/components/IlimDugmesi";
import GorselPaylas from "@/components/GorselPaylas";
import PaylasDugmesi from "@/components/PaylasDugmesi";
import { IconRoad, IconThermo, IconWind, WindArrow } from "@/components/Icons";

/**
 * Haritada bir il seçilince açılan ayrıntı kartı.
 *
 * Masaüstünde haritanın sol üstünde sabit durur (harita açılır kutusu gibi
 * ekrandan taşmaz); telefonda alttan açılan, sürüklenen bir panel olur: önce
 * özet, sonra tamamı (lib/altPanel.ts). Üç veri bir
 * arada gösterilir, seçili katman en üstte: trafik, hava kalitesi (yalnızca
 * resmî ölçüm, karar 1) ve meteoroloji.
 */

export type Katman = "air" | "traffic" | "meteo";

export type Sira = { pos: number; total: number } | null;

type Props = {
  plate: number;
  name: string;
  layer: Katman;
  theme: Theme;
  air: any;
  traffic: any;
  weather: any;
  /** Bu ildeki düşük maliyetli sensörler ve diğer istasyonlar. */
  stations: any[];
  rank: Record<Katman, Sira>;
  /** İl listesi: "İlim" değişince önceki ilin adını duyurmak için. */
  iller?: { plate: number; name: string }[];
  updated?: Record<string, string>;
  /** Harita geçmiş bir saati gösteriyorsa: o saatin adı ve bu ilin o saatteki değeri. Kart hep canlıdır. */
  gecmis?: { saat: string; deger: string };
  onLayer: (l: Katman) => void;
  onClose: () => void;
  onZoom: () => void;
  onPlace: (y: YogunYer) => void;
};

// --- Biçimlendirme ------------------------------------------------------------

function saat(iso?: string | null): string {
  if (!iso) return "";
  return new Date(iso).toLocaleTimeString("tr-TR", { timeZone: "Europe/Istanbul", hour: "2-digit", minute: "2-digit" });
}

/** "22:45, 12 dk önce" */
function zaman(iso?: string | null): string {
  if (!iso) return "zamanı bilinmiyor";
  const dk = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  const once =
    dk < 1 ? "az önce" : dk < 60 ? `${dk} dk önce` : dk < 48 * 60 ? `${Math.round(dk / 60)} saat önce` : `${Math.round(dk / 1440)} gün önce`;
  const gun =
    dk >= 20 * 60
      ? new Date(iso).toLocaleDateString("tr-TR", { timeZone: "Europe/Istanbul", day: "numeric", month: "short" }) + " "
      : "";
  return `${gun}${saat(iso)}, ${once}`;
}

/** 1 km'yi geçme süresi: "2 dk 30 sn" */
function kmSuresi(kmh: number): string {
  const sn = Math.round(3600 / kmh);
  const d = Math.floor(sn / 60);
  const s = sn % 60;
  return d > 0 ? `${d} dk${s ? ` ${s} sn` : ""}` : `${s} sn`;
}

// TomTom yol sınıfı (Functional Road Class)
const FRC: Record<string, string> = {
  FRC0: "Otoyol",
  FRC1: "Ana arter",
  FRC2: "Ana yol",
  FRC3: "Tali yol",
  FRC4: "Bağlantı yolu",
  FRC5: "Önemli yerel yol",
  FRC6: "Yerel yol",
  FRC7: "Diğer yol",
};

/** "Rüzgâr hafif, …": Beaufort adları (ruzgarAdi) cümle içinde. */
function ruzgarCumlesi(kmh: number): string {
  const ad = ruzgarAdi(kmh);
  const nasil = ad === "Fırtına" ? "fırtına şiddetinde" : ad.toLocaleLowerCase("tr");
  return kmh < 20
    ? `Rüzgâr ${nasil}, kirliliği taşıyıp dağıtmaya pek yardım etmez.`
    : `Rüzgâr ${nasil}, kirliliği taşıyıp dağıtmaya yardım eder.`;
}


// --- Küçük parçalar -------------------------------------------------------------

/**
 * Renk kutusu + şekil + yazı: kategori yalnızca renkle anlatılmaz (WCAG 1.4.1).
 * Şekiller haritadaki bilgi kutularıyla aynı (lib/palette.ts, STATUS).
 */
function Durum({ status, color, label }: { status: StatusKey; color: string; label: string }) {
  return (
    <span className="ik-durum">
      <span className="ik-durum-renk" style={{ background: color }} aria-hidden="true" />
      <i style={{ color: STATUS[status].color }} aria-hidden="true">
        {STATUS[status].icon}
      </i>
      {label}
    </span>
  );
}

function SiraYazi({ sira, ne }: { sira: Sira; ne: string }) {
  if (!sira) return null;
  return (
    <span className="ik-sira">
      {sira.total} il içinde {ne} {sira.pos}.
    </span>
  );
}

function Satir({ ad, children }: { ad: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="ik-satir">
      <dt>{ad}</dt>
      <dd>{children}</dd>
    </div>
  );
}

// --- Bölümler -------------------------------------------------------------------

function TrafikBolumu({
  t,
  plate,
  name,
  theme,
  sira,
  zamani,
  onPlace,
  onListeden,
}: {
  t: any;
  plate: number;
  name: string;
  theme: Theme;
  sira: Sira;
  zamani?: string;
  onPlace: (y: YogunYer) => void;
  /** Listeden yer seçildi: telefonda kart küçülür, harita görünür. */
  onListeden: () => void;
}) {
  const [yerler, setYerler] = useState<YogunYer[] | null>(null);
  const [durum, setDurum] = useState<"bos" | "yukleniyor" | "hata">("bos");
  const [hata, setHata] = useState("");

  // Başka il seçilince eski ilin sonuçları kalmasın
  useEffect(() => {
    setYerler(null);
    setDurum("bos");
  }, [plate]);

  const yogunBul = async () => {
    setDurum("yukleniyor");
    try {
      const r = await fetch(`/api/yogun?plate=${plate}`);
      const d = (await r.json()) as Yogunluk & { error?: string };
      if (!r.ok) throw new Error(d.error || "Anlık trafik verisi alınamadı.");
      setYerler(d.yerler.slice(0, 3));
      setDurum("bos");
      if (d.yerler[0]) onPlace(d.yerler[0]);
    } catch (e) {
      setHata((e as Error).message);
      setDurum("hata");
    }
  };

  const lvl = trafficLevel(t?.idx);
  if (!t || !lvl) {
    return <p className="ik-bos">Bu il merkezinde şu an trafik ölçümü alınamadı.</p>;
  }
  const oran = t.free > 0 ? Math.min(1, t.cur / t.free) : 0;
  const canli = t.conf == null || t.conf > 0.6;
  // Trafik günde 7 saatte ölçülür (karar 31): haritadaki sınırla aynı, 90 dakikadan eskisi "şu an" değildir
  const eski = !zamani || Date.now() - Date.parse(zamani) > 90 * 60_000;

  return (
    <>
      <div className="ik-ust-satir">
        <Durum status={lvl.status} color={TRAFFIC_RAMP[theme][lvl.level]} label={lvl.label} />
        {/* Akıcı illerde (hepsi %0'a yakın) sıra anlamsız; yalnızca yoğunlukta göster */}
        {!t.low_conf && t.idx >= 0.05 && <SiraYazi sira={sira} ne="en yoğun" />}
      </div>

      {t.closed ? (
        <p className="ik-uyari">{eski ? "Son ölçümde yol trafiğe kapalıydı." : "Ölçülen yol şu an trafiğe kapalı."}</p>
      ) : (
        <>
          <p className="ik-buyuk">
            %{Math.round(t.idx * 100)}
            <Terim k="tikaniklik">tıkanıklık</Terim>
          </p>
          <p className="ik-aciklama">
            {t.idx < 0.05
              ? `Trafik akıcı${eski ? "ydı" : ""}: araçlar serbest akış hızında ${eski ? "ilerliyordu" : "ilerliyor"}.`
              : `Araçlar serbest akış hızının %${Math.round(t.idx * 100)} altında ${eski ? "ilerliyordu" : "ilerliyor"}.`}
          </p>

          {/* Hız karşılaştırması: çubuğun tamamı serbest akış hızı */}
          <div className="ik-hiz" aria-hidden="true">
            <span style={{ width: `${Math.max(3, Math.round(oran * 100))}%`, background: TRAFFIC_RAMP[theme][lvl.level] }} />
          </div>
          <div className="ik-hiz-etiket">
            <span>
              {eski ? "Son ölçüm" : "Şu an"} <b>{t.cur} km/s</b>
            </span>
            <span>
              <Terim k="serbestAkis" /> <b>{t.free} km/s</b>
            </span>
          </div>
        </>
      )}

      <dl className="ik-satirlar">
        {!t.closed && t.cur > 0 && t.free > 0 && (
          <Satir ad="1 km'yi geçme süresi">
            {kmSuresi(t.cur)}
            {t.cur < t.free && <small> (serbest akışta {kmSuresi(t.free)})</small>}
          </Satir>
        )}
        {t.frc && FRC[t.frc] && <Satir ad="Ölçülen yolun türü">{FRC[t.frc]}</Satir>}
        {t.conf != null && <Satir ad={<Terim k="olcumGuveni" />}>%{Math.round(t.conf * 100)}</Satir>}
        <Satir ad="Ölçüm zamanı">{zaman(zamani)}</Satir>
      </dl>

      {!canli && (
        <p className="ik-not">
          Bu saatte yolda yeterli canlı araç verisi yok; değer TomTom'un bu yol için geçmiş ortalamasına dayanıyor.
        </p>
      )}
      {t.low_conf && <p className="ik-not">Ölçüm güveni düşük: sıralamaya ve analize katılmaz.</p>}
      <p className="ik-not">{name} merkezindeki tek bir ana cadde ölçülür; ilin tamamını temsil etmez.</p>

      {TOMTOM_KEY && (
        <div className="ik-yogun">
          {yerler === null ? (
            <button className="ik-ikincil" onClick={yogunBul} disabled={durum === "yukleniyor"} aria-busy={durum === "yukleniyor"}>
              {durum === "yukleniyor" ? "Aranıyor…" : "İlde şu an en yoğun yerleri bul"}
            </button>
          ) : yerler.length === 0 ? (
            <p className="ik-bos">İlde şu an belirgin bir tıkanıklık yok.</p>
          ) : (
            <>
              <h4>İlde şu an en yoğun yerler</h4>
              <ol>
                {yerler.map((y, i) => (
                  <li key={`${y.lat},${y.lon}`}>
                    <button onClick={() => { onPlace(y); onListeden(); }}>
                      <span className="ik-yogun-no">{i + 1}</span>
                      <span className="ik-yogun-ad">
                        {y.yol ?? (y.semt ? `${y.semt} civarı` : "Adı bilinmeyen yol")}
                        {y.yol && y.semt && <small>{y.semt}</small>}
                      </span>
                      <span className="ik-yogun-deger">%{Math.round(y.yavaslama * 100)} yavaş</span>
                    </button>
                  </li>
                ))}
              </ol>
            </>
          )}
          {durum === "hata" && <p className="ik-not" role="alert">{hata}</p>}
        </div>
      )}
    </>
  );
}

const KIRLETICILER = ["pm10", "pm2_5", "nitrogen_dioxide", "ozone", "sulphur_dioxide", "carbon_monoxide"] as const;

function HavaBolumu({
  rec,
  stations,
  theme,
  sira,
  zamani,
}: {
  rec: any;
  stations: any[];
  theme: Theme;
  sira: Sira;
  zamani?: string;
}) {
  const dom = rec && rec.source === "station" ? dominantPollutant(rec) : null;
  const eski = eskiOlcum(rec);
  const dusukMaliyetli = stations.filter((s) => s.sensor_type === "low_cost");

  return (
    <>
      {dom ? (
        <>
          <div className="ik-ust-satir">
            <Durum status={dom.category.status} color={AIR_RAMP[theme][dom.category.level]} label={dom.category.label} />
            <SiraYazi sira={sira} ne="en kirli" />
          </div>
          <p className="ik-buyuk">
            {Math.round(dom.value)}
            <span>
              µg/m³ {POLLUTANT_LABELS[dom.pollutant]}
              {gunlukOrtalama(rec)
                ? dom.pollutant === "pm10"
                  ? ", son 24 saatin ortalaması"
                  : ", saatlik değer"
                : " (kategoriyi belirleyen)"}
            </span>
          </p>
          <p className="ik-oneri">{dom.category.advice}</p>

          <table className="ik-tablo">
            <caption className="sr-only">Kirletici ölçümleri</caption>
            <thead>
              <tr>
                <th scope="col">Kirletici</th>
                <th scope="col">µg/m³</th>
                <th scope="col">Kategori</th>
              </tr>
            </thead>
            <tbody>
              {KIRLETICILER.filter((k) => rec[k] != null).map((k) => {
                const c = categorize(k, rec[k]);
                return (
                  <tr key={k}>
                    <th scope="row">
                      {k === "pm10" ? <Terim k="pm10" /> : k === "pm2_5" ? <Terim k="pm25" /> : POLLUTANT_LABELS[k]}
                      {olcumSuresi(rec, k) && <span className="ik-soluk"> {olcumSuresi(rec, k)}</span>}
                    </th>
                    <td>{fmt(Number(rec[k]), k === "carbon_monoxide" ? 0 : 1)}</td>
                    <td>
                      {c ? (
                        <Durum status={c.status} color={AIR_RAMP[theme][c.level]} label={c.label} />
                      ) : (
                        <span className="ik-soluk">Ulusal indekste yok</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <dl className="ik-satirlar">
            <Satir ad="Değer">
              {rec.station_count} resmî istasyonun <Terim k="medyan">medyanı</Terim>
            </Satir>
            <Satir ad="Ölçüm zamanı">{zaman(rec.measured_at ?? zamani)}</Satir>
          </dl>
          {gunlukOrtalama(rec) && (
            <p className="ik-not">
              Kaynak: <HavaKaynagi />.{" "}
              {rec.pm10 == null
                ? "İlden güncel PM10 gelmiyor; kategori yalnızca NO₂'ye göredir."
                : rec.nitrogen_dioxide == null
                  ? "İlden güncel NO₂ gelmiyor; kategori yalnızca PM10'a göredir."
                  : "Kategori, PM10 ile NO₂'den kötü olanına göredir."}
            </p>
          )}
        </>
      ) : eski ? (
        <>
          <p className="ik-uyari">Güncel değil. Son ölçüm: {eski.zaman}</p>
          <p className="ik-buyuk">
            {Math.round(eski.pm10)}
            <span>µg/m³ PM10, o andan önceki 24 saatin ortalaması</span>
          </p>
          <p className="ik-not">
            İldeki istasyondan yeni değer gelmiyor; bu yüzden haritada soluk gösterilir ve sıralamaya girmez. Kaynak:{" "}
            <HavaKaynagi />.
          </p>
        </>
      ) : (
        <>
          <p className="ik-bos">Bu ilde şu an güncel resmî hava kalitesi ölçümü yok.</p>
          <p className="ik-not">
            İldeki resmî istasyonlardan son saatlerde değer gelmedi ya da ilde istasyon yok. Model tahmini bilerek
            gösterilmiyor.
          </p>
        </>
      )}

      {dusukMaliyetli.length > 0 && (
        <div className="ik-sensorler">
          <h4>İldeki düşük maliyetli sensörler</h4>
          <ul>
            {dusukMaliyetli.slice(0, 4).map((s) => (
              <li key={s.station_id ?? s.station_name}>
                <span className="ik-sensor-ad">{s.station_name}</span>
                <span className="ik-sensor-deger">
                  {s.pm10 != null && <>PM10 {fmt(s.pm10)}</>}
                  {s.pm10 != null && s.pm2_5 != null && " · "}
                  {s.pm2_5 != null && <>PM2.5 {fmt(s.pm2_5)}</>}
                  {s.pm10 == null && s.pm2_5 == null && "Değer yok"}
                  <small> µg/m³, {saat(s.measured_at)}</small>
                </span>
              </li>
            ))}
          </ul>
          <p className="ik-not">
            Bu sensörler resmî istasyon kadar hassas değildir; yalnızca fikir verir, il değerine ve analize katılmaz.
          </p>
        </div>
      )}
    </>
  );
}

function MeteoBolumu({ w, theme, sira, zamani }: { w: any; theme: Theme; sira: Sira; zamani?: string }) {
  if (!w || w.boundary_layer_height == null) {
    return <p className="ik-bos">Bu il için meteoroloji verisi yok.</p>;
  }
  const blh = w.boundary_layer_height as number;
  const seviye = karisimLevel(blh);
  const ruzgar = w.wind_speed_10m as number | null;
  const yon = w.wind_direction_10m as number | null;

  const yagis = w.precipitation > 0.2;

  return (
    <>
      {/* Önce sade cümle, sonra sayı. Sınırlar lib/karisim.ts (KARISIM); kirlilik ölçümü değildir */}
      <p className="ik-sade">{karisimCumlesi(seviye)}</p>
      <div className="ik-ust-satir">
        <span className="ik-durum">
          <Terim k="karisim" />
        </span>
        <SiraYazi sira={sira} ne="en alçak" />
      </div>
      <p className="ik-buyuk">
        {fmt(blh, 0)}
        <span>metre</span>
      </p>
      <div
        className="ik-kademe"
        role="img"
        aria-label={`Kademe: ${karisimDurumu(seviye)}, ${KARISIM[seviye].label}`}
      >
        {KARISIM.map((k, i) => (
          <span key={k.label} className={i === seviye ? "secili" : ""}>
            <i style={{ background: `color-mix(in oklab, ${METEO_DOT[theme]} ${KOYULUK[i]}%, var(--surface))` }} />
            {karisimDurumu(i)}
            <small>{k.label}</small>
          </span>
        ))}
      </div>

      <dl className="ik-satirlar">
        {ruzgar != null && (
          <Satir ad="Rüzgâr">
            {yon != null && (
              <span className="ik-ok">
                <WindArrow to={(yon + 180) % 360} size={13} />
              </span>
            )}
            {fmt(ruzgar)} km/s{yon != null && `, ${windFrom(yon)}`} <small>({ruzgarAdi(ruzgar).toLocaleLowerCase("tr")})</small>
          </Satir>
        )}
        {w.temperature_2m != null && <Satir ad="Sıcaklık">{fmt(w.temperature_2m)} °C</Satir>}
        {w.relative_humidity_2m != null && <Satir ad="Nem">%{Math.round(w.relative_humidity_2m)}</Satir>}
        {w.precipitation != null && (
          <Satir ad="Yağış (son 1 saat)">{w.precipitation > 0 ? `${fmt(w.precipitation)} mm` : "Yok"}</Satir>
        )}
        {w.pressure_msl != null && <Satir ad="Basınç (deniz seviyesi)">{fmt(w.pressure_msl, 0)} hPa</Satir>}
        <Satir ad="Güncelleme">{zaman(zamani)}</Satir>
      </dl>

      {(ruzgar != null || yagis) && (
        <p className="ik-etki">
          <b>Rüzgâr ve yağış:</b> {ruzgar != null && ruzgarCumlesi(ruzgar)}
          {yagis && " Yağış havadaki tozu yıkayabilir."}
        </p>
      )}
      <p className="ik-not">
        Model verisi (Open-Meteo), kirlilik ölçümü değildir; analizde kontrol değişkeni olarak kullanılır.
      </p>
    </>
  );
}

// --- Kart -----------------------------------------------------------------------

export default function IlKarti(p: Props) {
  const baslik = useRef<HTMLHeadingElement>(null);
  const baslikId = `ik-baslik-${p.plate}`;
  const panel = useAltPanel(p.plate, p.onClose);

  // Yeni il açılınca odak başlığa gelsin: ekran okuyucu ve klavye kartı bulur.
  // Son bakılan il olarak da saklanır ("İl grafikleri" menüsü, lib/ilim.ts).
  useEffect(() => {
    baslik.current?.focus({ preventScroll: true });
    sonIlKaydet(p.plate);
  }, [p.plate]);

  const t = p.traffic;
  const tLvl = trafficLevel(t?.idx);
  const dom = p.air && p.air.source === "station" ? dominantPollutant(p.air) : null;
  const eski = eskiOlcum(p.air);
  const blh = p.weather?.boundary_layer_height as number | undefined;

  const ozet: { id: Katman; ad: string; Icon: typeof IconRoad; deger: string; alt: string }[] = [
    {
      id: "traffic",
      ad: "Trafik",
      Icon: IconRoad,
      deger: tLvl ? `%${Math.round(t.idx * 100)}` : "—",
      alt: tLvl ? tLvl.label : "Veri yok",
    },
    {
      id: "air",
      ad: "Hava",
      Icon: IconWind,
      deger: dom ? String(Math.round(dom.value)) : eski ? String(Math.round(eski.pm10)) : "—",
      alt: dom ? dom.category.label : eski ? "Güncel değil" : "Ölçüm yok",
    },
    {
      id: "meteo",
      ad: "Karışım yüksekliği",
      Icon: IconThermo,
      deger: blh != null ? `${fmt(blh, 0)} m` : "—",
      // KARISIM kademesi: haritadaki cümleyle aynı ad
      alt: blh != null ? karisimDurumu(karisimLevel(blh)) : "Veri yok",
    },
  ];

  const bolumler: Record<Katman, { baslik: string; Icon: typeof IconRoad; icerik: React.ReactNode }> = {
    traffic: {
      baslik: "Trafik",
      Icon: IconRoad,
      icerik: (
        <TrafikBolumu
          t={t}
          plate={p.plate}
          name={p.name}
          theme={p.theme}
          sira={p.rank.traffic}
          zamani={p.updated?.traffic}
          onPlace={p.onPlace}
          onListeden={panel.kucult}
        />
      ),
    },
    air: {
      baslik: "Hava kalitesi",
      Icon: IconWind,
      icerik: <HavaBolumu rec={p.air} stations={p.stations} theme={p.theme} sira={p.rank.air} zamani={p.updated?.air} />,
    },
    meteo: {
      baslik: "Meteoroloji",
      Icon: IconThermo,
      icerik: <MeteoBolumu w={p.weather} theme={p.theme} sira={p.rank.meteo} zamani={p.updated?.weather} />,
    },
  };
  // Seçili katman en üstte
  const sira: Katman[] = [p.layer, ...(["traffic", "air", "meteo"] as Katman[]).filter((k) => k !== p.layer)];

  return (
    <section
      className="il-karti"
      data-durum={panel.tam ? "tam" : "ozet"}
      aria-labelledby={baslikId}
      {...panel.kart}
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          e.stopPropagation();
          panel.kapat();
        }
      }}
    >
      {/* Yalnızca telefonda görünür (globals.css): sürükleme tutamağı ve aynı işin düğmesi */}
      <button type="button" className="ik-tutamak" aria-expanded={panel.tam} aria-controls="ik-govde" {...panel.tutamak}>
        <span className="ik-tutamak-cizgi" aria-hidden="true" />
        <span>Ayrıntılar</span>
        <svg width="14" height="14" viewBox="0 0 24 24" aria-hidden="true">
          <path d="m6 15 6-6 6 6" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>
      <header className="ik-baslik">
        <span className="ik-plaka" aria-label={`Plaka ${p.plate}`}>
          {String(p.plate).padStart(2, "0")}
        </span>
        <div>
          <h2 id={baslikId} ref={baslik} tabIndex={-1}>
            {p.name}
          </h2>
          <p>Son durum</p>
          <div className="ik-eylemler">
            <IlimDugmesi plate={p.plate} name={p.name} iller={p.iller} className="ik-ilim" />
            <PaylasDugmesi plate={p.plate} name={p.name} layer={p.layer} />
            <GorselPaylas plate={p.plate} name={p.name} />
          </div>
        </div>
        <button className="ik-kapat" onClick={panel.kapat} aria-label="Bilgi kartını kapat">
          <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
            <path d="M6 6l12 12M18 6 6 18" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
          </svg>
        </button>
        {p.gecmis && (
          <p className="ik-gecmis">
            Harita geçmişi gösteriyor. <b>{p.gecmis.saat}</b>: {p.gecmis.deger}. Aşağıdaki değerler son ölçümlere ait.
          </p>
        )}
      </header>

      <div className="ik-govde" id="ik-govde">
        <div className="ik-ozet" role="group" aria-label="Özet; seçince haritadaki katman değişir">
          {ozet.map((o) => (
            <button
              key={o.id}
              aria-pressed={p.layer === o.id}
              onClick={() => p.onLayer(o.id)}
              aria-label={`${o.ad}: ${o.deger === "—" ? o.alt : `${o.deger}, ${o.alt}`}. Haritada göster`}
            >
              <span className="ik-ozet-ad">
                <o.Icon size={13} />
                {o.ad}
              </span>
              <span className="ik-ozet-deger">{o.deger}</span>
              <span className="ik-ozet-alt">{o.alt}</span>
            </button>
          ))}
        </div>

        {sira.map((k) => {
          const b = bolumler[k];
          return (
            <section key={k} className={k === p.layer ? "ik-bolum etkin" : "ik-bolum"} aria-label={b.baslik}>
              <h3>
                <b.Icon size={15} />
                {b.baslik}
              </h3>
              {b.icerik}
            </section>
          );
        })}
      </div>

      <footer className="ik-alt">
        <Link href={`/il/${p.plate}`} className="ik-birincil">
          Son günlerin grafiği
        </Link>
        <button className="ik-ikincil" onClick={() => { p.onZoom(); panel.kucult(); }}>
          Haritada yakınlaştır
        </button>
      </footer>
    </section>
  );
}
