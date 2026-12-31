import type { CSSProperties, ReactNode } from "react";
import { dominantPollutant, POLLUTANT_LABELS, trafficLevel } from "@/lib/aqi";
import { fmt, ruzgarAdi, windFrom } from "@/lib/bicim";
import type { Snapshot } from "@/lib/firebase";
import { karisimDurumu, karisimLevel, karisimRenk, KARISIM } from "@/lib/karisim";
import { AIR_RAMP, STATUS, TRAFFIC_RAMP, type StatusKey } from "@/lib/palette";
import { IconRoad, IconThermo, IconWind, WindArrow } from "@/components/Icons";
import Terim from "@/components/Terim";
import HavaKaynagi from "@/components/HavaKaynagi";
import { eskiOlcum, gunlukOrtalama, olcumSuresi } from "@/lib/havaKaynagi";
import VeriZamani from "@/components/VeriZamani";

/**
 * İl sayfasının üstündeki anlık özet (sunucuda üretilir).
 *
 * Etiketler, sınırlar ve renkler il kartıyla (IlKarti) aynı yerden gelir:
 * lib/aqi.ts, lib/karisim.ts, lib/palette.ts, lib/bicim.ts. Yalnızca
 * verideki değerleri söyler: sağlık tavsiyesi ve neden-sonuç yorumu YOKTUR.
 * Hava yalnızca resmî ölçümdür (CLAUDE.md, karar 1).
 */

/** Rampadaki renk; tema CSS'te seçilir (sunucu temayı bilmez). */
const rampa = (r: Record<"light" | "dark", string[]>, level: number) =>
  ({ "--sw-light": r.light[level], "--sw-dark": r.dark[level] }) as CSSProperties;

function Kutu({
  ad,
  Icon,
  deger,
  birim,
  renk,
  status,
  alt,
}: {
  ad: ReactNode;
  Icon: typeof IconRoad;
  /** null = veri yok; o zaman `alt` nedenini söyler. */
  deger: string | null;
  birim?: ReactNode;
  renk?: CSSProperties;
  status?: StatusKey;
  alt: ReactNode;
}) {
  return (
    <div className={deger === null ? "iu-kutu bos" : "iu-kutu"}>
      <dt>
        <Icon size={15} />
        <span>{ad}</span>
      </dt>
      <dd>
        {deger !== null && (
          <span className="iu-deger">
            {deger}
            {birim && <small>{birim}</small>}
          </span>
        )}
        <span className="iu-durum">
          {/* Kategori yalnızca renkle anlatılmaz: renk + şekil + yazı (WCAG 1.4.1) */}
          {renk && <span className="iu-renk" style={renk} aria-hidden="true" />}
          {status && (
            <i style={{ color: STATUS[status].color }} aria-hidden="true">
              {STATUS[status].icon}
            </i>
          )}
          {alt}
        </span>
      </dd>
    </div>
  );
}

export default function IlOzeti({ plate, name, snapshot }: { plate: number; name: string; snapshot: Snapshot }) {
  const s = snapshot as any;
  const bul = (liste: any[] | undefined) => (liste ?? []).find((r) => r.plate === plate);
  const t = bul(s.traffic);
  const w = bul(s.weather);
  const rec = bul(s.air_province);

  const tLvl = trafficLevel(t?.idx);
  const kapali = !!t?.closed;
  const dom = rec?.source === "station" ? dominantPollutant(rec) : null;
  const eski = eskiOlcum(rec);
  const blh: number | null = w?.boundary_layer_height ?? null;
  const ruzgar: number | null = w?.wind_speed_10m ?? null;
  const yon: number | null = w?.wind_direction_10m ?? null;
  const sicaklik: number | null = w?.temperature_2m ?? null;
  const yuzde = tLvl ? `%${Math.round(t.idx * 100)}` : null;

  // Tek cümle: yalnızca eldeki değerler, il kartındaki adlarla
  const parcalar = [
    kapali
      ? "ölçülen yol trafiğe kapalı"
      : tLvl && `trafik ${tLvl.label.toLocaleLowerCase("tr")} (${yuzde} tıkanıklık)`,
    blh !== null && `karışım yüksekliği ${fmt(blh, 0)} m (${KARISIM[karisimLevel(blh)].durum})`,
    ruzgar !== null && `rüzgâr ${fmt(ruzgar)} km/s`,
    sicaklik !== null && `sıcaklık ${fmt(sicaklik)} °C`,
  ].filter(Boolean) as string[];
  const hava = dom
    ? `resmî ölçüme göre hava kalitesi "${dom.category.label}"`
    : "güncel resmî hava kalitesi ölçümü yok";
  const cumle = parcalar.length
    ? `${name} il merkezinde son veriye göre ${parcalar.join(", ")}; ${hava}.`
    : `${name} için güncel trafik ve meteoroloji verisi yok; ${hava}.`;

  return (
    <>
      <p className="iu-cumle">{cumle}</p>
      <VeriZamani
        zamanlar={[
          ["Trafik", t ? (s.updated?.traffic ?? s.ts) : null],
          // İstasyon değerleri kaynağa 3–4 saat gecikmeyle gelir; bazen daha geç; toplayıcı 12 saatten eskisini almaz
          ["Hava", dom ? (rec.measured_at ?? s.updated?.air ?? s.ts) : null, gunlukOrtalama(rec) ? 14 * 60 : undefined],
          ["Meteoroloji", w ? (s.updated?.weather ?? s.ts) : null],
        ]}
      />

      <dl className="iu-kutular">
        <Kutu
          ad="Trafik"
          Icon={IconRoad}
          deger={kapali ? null : yuzde}
          birim={<Terim k="tikaniklik">tıkanıklık</Terim>}
          renk={tLvl && !kapali ? rampa(TRAFFIC_RAMP, tLvl.level) : undefined}
          status={tLvl && !kapali ? tLvl.status : undefined}
          alt={kapali ? "Yol trafiğe kapalı" : tLvl ? `${tLvl.label}${t.low_conf ? ", ölçüm güveni düşük" : ""}` : "Veri yok"}
        />
        <Kutu
          ad="Hava"
          Icon={IconWind}
          deger={dom ? String(Math.round(dom.value)) : eski ? String(Math.round(eski.pm10)) : null}
          birim={dom ? `µg/m³ ${POLLUTANT_LABELS[dom.pollutant]}` : eski && "µg/m³ PM10"}
          renk={dom ? rampa(AIR_RAMP, dom.category.level) : undefined}
          status={dom?.category.status}
          alt={dom ? `${dom.category.label}${gunlukOrtalama(rec) ? `, ${olcumSuresi(rec, dom.pollutant)}` : ""}` : eski ? `Güncel değil, ${eski.zaman}` : "Ölçüm yok"}
        />
        <Kutu
          ad="Karışım yüksekliği"
          Icon={IconThermo}
          deger={blh !== null ? fmt(blh, 0) : null}
          birim={<Terim k="karisim">m</Terim>}
          renk={blh !== null ? karisimRenk(karisimLevel(blh)) : undefined}
          alt={blh !== null ? karisimDurumu(karisimLevel(blh)) : "Veri yok"}
        />
        <Kutu
          ad="Rüzgâr"
          Icon={IconWind}
          deger={ruzgar !== null ? fmt(ruzgar) : null}
          birim="km/s"
          alt={
            ruzgar === null ? (
              "Veri yok"
            ) : (
              <>
                {yon !== null && <WindArrow to={(yon + 180) % 360} size={13} />}
                {ruzgarAdi(ruzgar)}
                {yon !== null && `, ${windFrom(yon)}`}
              </>
            )
          }
        />
        <Kutu
          ad="Sıcaklık"
          Icon={IconThermo}
          deger={sicaklik !== null ? fmt(sicaklik) : null}
          birim="°C"
          alt={sicaklik === null ? "Veri yok" : w.relative_humidity_2m != null ? `Nem %${Math.round(w.relative_humidity_2m)}` : ""}
        />
      </dl>
      <p className="iu-not">
        Trafik, il merkezindeki tek bir ana caddede ölçülür. Karışım yüksekliği, rüzgâr ve sıcaklık model verisidir
        (Open-Meteo), ölçüm değildir.
        {dom && (
          <>
            {" "}Hava, ildeki {rec.station_count} resmî istasyonun{" "}
            medyanıdır{gunlukOrtalama(rec) && " (PM10 son 24 saatin ortalaması, NO₂ saatlik)"}. Kaynak: <HavaKaynagi />.
          </>
        )}
      </p>
    </>
  );
}
