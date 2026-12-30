import { cert, getApps, initializeApp, type App } from "firebase-admin/app";
import { initializeFirestore, type Firestore } from "firebase-admin/firestore";

/**
 * Firestore'a SUNUCU TARAFINDAN erişilir — istemciden değil.
 *
 * Nedeni: Firestore güvenlik kurallarınız public read'e açıksa herkes
 * koleksiyonun tamamını çekebilir ve okuma kotanızı tüketebilir. Sunucu
 * tarafında okuyup ISR ile cache'lemek hem kotayı korur hem service
 * account anahtarını tarayıcıya sızdırmaz.
 */

let app: App | undefined;

function getApp(): App {
  if (app) return app;
  const existing = getApps();
  if (existing.length) {
    app = existing[0];
    return app;
  }

  const b64 = process.env.FIREBASE_SERVICE_ACCOUNT;
  if (!b64) {
    throw new Error(
      "FIREBASE_SERVICE_ACCOUNT ortam değişkeni yok. " +
        "serviceAccount.json'u base64'leyip Vercel'de env olarak tanımlayın."
    );
  }

  const parsed = JSON.parse(Buffer.from(b64, "base64").toString("utf8"));
  app = initializeApp({ credential: cert(parsed) });
  return app;
}

/**
 * preferRest: varsayılan gRPC bağlantısı bazı ağlarda çok yavaş. 7 günlük
 * geçmiş gRPC ile 40 saniyede bile gelmiyordu, REST ile 4 saniyede geliyor
 * (Aralık 2026). Canlı dinleme (onSnapshot) kullanmadığımız için kayıp yok.
 */
export function db(): Firestore {
  return initializeFirestore(getApp(), { preferRest: true });
}

export type TrafficRecord = {
  plate: number;
  name: string;
  cur: number | null;
  free: number | null;
  conf: number | null;
  frc: string | null;
  closed: boolean;
  idx: number | null;
  low_conf: boolean;
};

export type AirRecord = {
  plate: number;
  name: string;
  pm10?: number | null;
  pm2_5?: number | null;
  nitrogen_dioxide?: number | null;
  sulphur_dioxide?: number | null;
  ozone?: number | null;
  carbon_monoxide?: number | null;
  /** "24h": PM10 son 24 saatin ortalaması, NO₂ saatlik (WAQI, karar 32). */
  avg?: string;
  /** İldeki en son istasyon ölçümünün zamanı (ISO, UTC). */
  measured_at?: string;
};

export type WeatherRecord = {
  plate: number;
  name: string;
  temperature_2m?: number | null;
  wind_speed_10m?: number | null;
  /** Meteorolojik yön: rüzgârın GELDİĞİ yön, derece. */
  wind_direction_10m?: number | null;
  /** Karışım yüksekliği (m): kirleticilerin dikey olarak dağılabildiği tabaka. */
  boundary_layer_height?: number | null;
};

export type Snapshot = {
  ts: string;
  sources: string[];
  traffic?: TrafficRecord[];
  air_model?: AirRecord[];
  air_stations?: Record<string, unknown>[];
  weather?: WeatherRecord[];
  /** Veri grubu → son toplanma zamanı (collector: merge_latest). */
  updated?: Record<string, string>;
};
