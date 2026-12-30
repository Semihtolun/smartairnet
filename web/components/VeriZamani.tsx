"use client";

import { useEffect, useState } from "react";

/** Harita sayfasıyla aynı sınır: veri saatte bir toplanır. */
const TAZE_DAKIKA = 90;

const yaz = (iso: string) =>
  new Date(iso).toLocaleString("tr-TR", {
    timeZone: "Europe/Istanbul",
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });

/**
 * Verinin toplanma zamanları. Eskiyip eskimediğine tarayıcıda bakılır:
 * sayfa önbellekten gelebilir, sunucuda hesaplanan "güncel" yanlış kalırdı.
 */
export default function VeriZamani({
  zamanlar,
}: {
  /** `taze`: bu veri kaç dakikaya kadar güncel sayılır (kaynağı gecikmeli olanlar için). */
  zamanlar: [ad: string, iso: string | null, taze?: number][];
}) {
  const [simdi, setSimdi] = useState<number | null>(null);
  useEffect(() => {
    setSimdi(Date.now());
    const t = setInterval(() => setSimdi(Date.now()), 60_000);
    return () => clearInterval(t);
  }, []);

  const var_ = zamanlar.filter((z): z is [string, string, number?] => z[1] != null);
  if (!var_.length) return <p className="updated">Güncelleme zamanı bilinmiyor</p>;
  const eski = simdi === null ? [] : var_.filter(([, iso, taze]) => simdi - Date.parse(iso) > (taze ?? TAZE_DAKIKA) * 60_000);
  return (
    <p className="updated">
      <span className={simdi !== null && !eski.length ? "dot live" : "dot"} aria-hidden="true" />
      <span>
        Güncelleme: {var_.map(([ad, iso]) => `${ad.toLocaleLowerCase("tr")} ${yaz(iso)}`).join(" · ")}
        {eski.length > 0 && ` (${eski.map(([ad]) => ad.toLocaleLowerCase("tr")).join(", ")} verisi ${TAZE_DAKIKA} dakikadan eski)`}
      </span>
    </p>
  );
}
