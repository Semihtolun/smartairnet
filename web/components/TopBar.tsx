"use client";

import Link from "next/link";
import { BrandMark } from "@/components/Icons";
import TemaDugmesi from "@/components/TemaDugmesi";
import { useSayfalar } from "@/lib/sayfalar";

export default function TopBar() {
  const sayfalar = useSayfalar();
  return (
    <header className="topbar">
      <Link href="/" className="brand" aria-label="SmartAirNet ana sayfa">
        <BrandMark size={26} />
        <span>SmartAirNet</span>
      </Link>
      <nav aria-label="Ana menü">
        {sayfalar.map((s) => (
          <Link
            key={s.label}
            href={s.href}
            className={s.aktif ? "active" : ""}
            aria-current={s.aktif ? "page" : undefined}
          >
            {s.kisa ? (
              <>
                <span className="ad-uzun">{s.label}</span>
                <span className="ad-kisa">{s.kisa}</span>
              </>
            ) : (
              s.label
            )}
          </Link>
        ))}
      </nav>
      <TemaDugmesi />
    </header>
  );
}