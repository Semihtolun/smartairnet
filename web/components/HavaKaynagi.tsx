import { ULUSAL_AG, WAQI } from "@/lib/havaKaynagi";

/** Zorunlu atıf: istasyon ağı ve veriyi yayınlayan WAQI, bağlantılarıyla. */
export default function HavaKaynagi() {
  return (
    <>
      <a href={ULUSAL_AG.adres} target="_blank" rel="noopener noreferrer">{ULUSAL_AG.ad}</a>,{" "}
      <a href={WAQI.adres} target="_blank" rel="noopener noreferrer">{WAQI.ad}</a> aracılığıyla
    </>
  );
}
