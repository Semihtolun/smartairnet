import { NextResponse } from "next/server";
import { db, type Snapshot } from "@/lib/firebase";

/**
 * Haritanın okuduğu tek uç nokta.
 *
 * Firestore'dan TEK doküman okunur (snapshots/latest). 365 istasyon için
 * 365 sorgu yapılmaz — snapshot şeması tam olarak bunu önlemek için var.
 *
 * ISR: 300 saniye cache. Toplayıcı 15 dakikada bir yazdığı için 5 dakikalık
 * cache veri tazeliğini bozmaz ama Firestore okuma kotasını ~60 kat düşürür.
 */
export const revalidate = 300;

export async function GET() {
  try {
    const doc = await db().collection("snapshots").doc("latest").get();

    if (!doc.exists) {
      return NextResponse.json(
        { error: "Henüz veri yok. Toplayıcı workflow'unu en az bir kez çalıştırın." },
        { status: 404 }
      );
    }

    const snap = doc.data() as Snapshot;

    return NextResponse.json(snap, {
      headers: {
        "Cache-Control": "public, s-maxage=300, stale-while-revalidate=600",
      },
    });
  } catch (err) {
    console.error("Snapshot okunamadı:", err);
    return NextResponse.json({ error: "Veri kaynağına ulaşılamadı." }, { status: 500 });
  }
}
