/** Bulunma eki: "İstanbul'da", "İzmir'de", "Kars'ta", "Muş'ta" (ünlü uyumu + sert ünsüz). */
export function locative(name: string): string {
  const lower = name.toLocaleLowerCase("tr");
  const vowels = [...lower].filter((c) => "aıoueiöü".includes(c));
  const last = vowels[vowels.length - 1] ?? "a";
  const v = "aıou".includes(last) ? "a" : "e";
  const c = "fsthşçkp".includes(lower[lower.length - 1]) ? "t" : "d";
  return `${name}'${c}${v}`;
}

/** "İstanbul'daydı", "İzmir'deydi" */
export function locativePast(name: string): string {
  const l = locative(name);
  return l + (l.endsWith("a") ? "ydı" : "ydi");
}
