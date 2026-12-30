"""Ortak HTTP yardımcısı: yeniden deneme, zaman aşımı, kibar User-Agent."""

import logging
import re
import time

import requests

from config import HTTP_RETRIES, HTTP_TIMEOUT, USER_AGENT

log = logging.getLogger(__name__)

def _hide_keys(text) -> str:
    """Hata metnindeki adreste geçen anahtarı gizler (key=..., token=...)."""
    return re.sub(r"((?:key|token)=)[^&\s'\")]+", r"\1***", str(text))


class AuthError(Exception):
    """API anahtarı reddedildi (401/403)."""


_session = requests.Session()
_session.headers.update({"User-Agent": USER_AGENT, "Accept": "application/json"})


def get_json(url: str, params: dict | None = None) -> dict | None:
    """URL'den JSON çeker. Başarısızlıkta None döner, istisna fırlatmaz.

    Tek bir kaynağın çökmesi tüm toplama turunu düşürmemeli — bu yüzden
    hatalar yukarı taşınmaz, loglanır ve o kaynak o tur boş geçilir.
    """
    for attempt in range(1, HTTP_RETRIES + 1):
        try:
            r = _session.get(url, params=params, timeout=HTTP_TIMEOUT)
            if r.status_code in (401, 403):
                # Anahtar geçersiz: yeniden denemek anlamsız, hemen çık.
                raise AuthError(f"{r.status_code} yetkisiz: {url}")
            if r.status_code == 429:
                wait = 2 ** attempt
                log.warning("429 kota aşımı, %ss bekleniyor: %s", wait, url)
                time.sleep(wait)
                continue
            r.raise_for_status()
            return r.json()
        except AuthError:
            raise
        except Exception as exc:  # noqa: BLE001 - kasıtlı geniş yakalama
            log.warning("İstek başarısız (%s/%s) %s: %s", attempt, HTTP_RETRIES, url, _hide_keys(exc))
            if attempt < HTTP_RETRIES:
                time.sleep(2 ** attempt)
    log.error("Kaynak alınamadı, bu tur atlanıyor: %s", url)
    return None
