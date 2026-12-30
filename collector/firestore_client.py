"""Firestore bağlantısı ve snapshot yazıcı.

ÖNEMLİ — yazma kotası tasarımı:

Naif şema (istasyon başına bir doküman) Spark planının günlük 20.000 yazma
sınırını aşar:
    365 istasyon × 24 saat  =  8.760 yazma/gün
    81 il trafik × 96       =  7.776 yazma/gün
    -------------------------------------------
                              16.536 yazma/gün   (sınırın %83'ü, ölçeklenmez)

Bu modülün şeması tur başına 2 yazma yapar:
    snapshots/{ts}     geçmiş kaydı
    snapshots/latest   haritanın okuduğu tekil doküman
    -------------------------------------------
    96 tur × 2         =    192 yazma/gün   (sınırın %1'i)

Okuma tarafında da aynı kazanç: harita açıldığında 365 ayrı sorgu değil,
tek doküman okunur.

Firestore doküman sınırı 1 MiB'dır. 365 istasyon + 81 il kaydı yaklaşık
120–150 KB tutar, rahat sığar. Grid rasteri eklerseniz boyutu ölçün.
"""

import base64
import json
import logging
import os

import firebase_admin
from firebase_admin import credentials, firestore

from config import (
    COLLECTION_SNAPSHOTS,
    COLLECTION_STATS,
    DOC_LATEST,
    FIREBASE_SERVICE_ACCOUNT_B64,
)

log = logging.getLogger(__name__)
_db = None


def get_db():
    global _db
    if _db is not None:
        return _db

    if FIREBASE_SERVICE_ACCOUNT_B64:
        info = json.loads(base64.b64decode(FIREBASE_SERVICE_ACCOUNT_B64))
        cred = credentials.Certificate(info)
    elif os.environ.get("GOOGLE_APPLICATION_CREDENTIALS"):
        cred = credentials.ApplicationDefault()
    else:
        raise RuntimeError(
            "Firebase kimlik bilgisi yok. FIREBASE_SERVICE_ACCOUNT ortam "
            "değişkenine service account JSON'unun base64'ünü koyun:\n"
            "  base64 -w0 serviceAccount.json"
        )

    if not firebase_admin._apps:
        firebase_admin.initialize_app(cred)
    _db = firestore.client()
    return _db


# Kaynak grubu → snapshot'taki alanları. `updated` içinde her grubun en son
# ne zaman tazelendiği tutulur; site eskimiş bir grubu buradan anlayabilir.
_GROUPS = {
    "traffic": ["traffic"],
    "air": ["air_stations", "air_model", "air_province"],
    "weather": ["weather"],
}


def merge_latest(prev: dict, ts_iso: str, payload: dict) -> dict:
    """`latest` dokümanını bu turun verisiyle GÜNCELLER, silmez.

    Her tur her kaynağı çekmez (bkz. config.should_run): çoğu turda yalnızca
    tetikleme 15 dakikada bir gelir ama trafik, hava ve meteoroloji saatte
    bir toplanır; bir grup bir turda gelmeyebilir. `latest` her turda baştan yazılsaydı harita
    çoğu zaman 4 ilin trafiğini gösterir, hava/meteoroloji verisi de
    saatin dörtte üçünde kaybolurdu.

    - trafik il il (plaka) birleştirilir: yeni gelen il eskisini ezer,
      bu turda çekilmeyen il önceki değerinde kalır;
    - diğer alanlar bu turda geldiyse tümden değişir, gelmediyse korunur.
    """
    merged = dict(prev)
    merged["ts"] = ts_iso
    updated = dict(prev.get("updated") or {})

    for group, fields in _GROUPS.items():
        if not any(f in payload for f in fields):
            continue
        updated[group] = ts_iso
        for f in fields:
            if f not in payload:
                continue
            if f == "traffic":
                by_plate = {r.get("plate"): r for r in prev.get("traffic") or []}
                by_plate.update({r.get("plate"): r for r in payload["traffic"]})
                merged["traffic"] = sorted(by_plate.values(), key=lambda r: r.get("plate") or 0)
            else:
                merged[f] = payload[f]

    # Alt gruplar (traffic_focus / traffic_all) toplayıcının bildirdiği adla
    for name in payload.get("collected") or []:
        updated[name] = ts_iso

    merged["updated"] = updated
    # Kaynak listesi: dokümanda verisi bulunan kaynakların birleşimi
    merged["sources"] = sorted(set(prev.get("sources") or []) | set(payload.get("sources") or []))
    return merged


def write_snapshot(ts_iso: str, payload: dict) -> None:
    """Turun ham verisini geçmişe yazar, `latest` dokümanını günceller.

    1 okuma + 2 yazma: geçmiş kaydı yalnızca bu turda toplananı içerir
    (analiz ham veriyi okur); `latest` ise sitenin her kaynağın en son
    değerini birlikte göstermesi için birleştirilir.
    """
    db = get_db()
    payload = dict(payload)
    collected = payload.pop("collected", None)
    # Yalnızca `latest`e yazılacak alanlar (WAQI: arşivlenmez, analize girmez)
    latest_only = payload.pop("latest_only", None) or {}
    doc = {"ts": ts_iso, **payload}
    latest_ref = db.collection(COLLECTION_SNAPSHOTS).document(DOC_LATEST)
    prev = latest_ref.get()
    latest = merge_latest(prev.to_dict() if prev.exists else {}, ts_iso,
                          {**payload, **latest_only, "collected": collected or []})

    size_kb = len(json.dumps(latest, default=str).encode()) / 1024
    log.info("latest boyutu: %.1f KB (Firestore sınırı 1024 KB)", size_kb)
    if size_kb > 900:
        log.warning("Snapshot 900 KB'ı aştı — grid çözünürlüğünü düşürün.")

    batch = db.batch()
    batch.set(db.collection(COLLECTION_SNAPSHOTS).document(ts_iso), doc)
    batch.set(latest_ref, latest)
    batch.commit()
    log.info("Snapshot yazıldı: %s (trafik %s il)", ts_iso, len(latest.get("traffic") or []))


def read_updated() -> dict:
    """`latest` dokümanındaki grup → son toplama zamanı eşlemesi (1 okuma)."""
    snap = get_db().collection(COLLECTION_SNAPSHOTS).document(DOC_LATEST).get()
    return (snap.to_dict() or {}).get("updated") or {} if snap.exists else {}


def read_snapshots(start_iso: str, end_iso: str) -> list[dict]:
    """Analiz katmanı için tarih aralığındaki ham snapshot'ları okur."""
    db = get_db()
    q = (
        db.collection(COLLECTION_SNAPSHOTS)
        .where("ts", ">=", start_iso)
        .where("ts", "<=", end_iso)
        .order_by("ts")
    )
    return [d.to_dict() for d in q.stream() if d.id != DOC_LATEST]


def write_daily_stats(date_str: str, stats: dict) -> None:
    db = get_db()
    db.collection(COLLECTION_STATS).document(date_str).set(stats)
    log.info("Günlük istatistik yazıldı: %s", date_str)


def delete_snapshots_before(cutoff_iso: str) -> int:
    """Özete indirgenmiş ham snapshot'ları siler (saklama politikası)."""
    db = get_db()
    q = db.collection(COLLECTION_SNAPSHOTS).where("ts", "<", cutoff_iso).limit(400)
    deleted = 0
    while True:
        docs = [d for d in q.stream() if d.id != DOC_LATEST]
        if not docs:
            break
        batch = db.batch()
        for d in docs:
            batch.delete(d.reference)
        batch.commit()
        deleted += len(docs)
        if len(docs) < 400:
            break
    log.info("%s eski snapshot silindi", deleted)
    return deleted
