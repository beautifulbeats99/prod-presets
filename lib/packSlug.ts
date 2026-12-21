export function slugifyPackTitle(title: string): string {
  const cleaned = title
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return cleaned || "pack";
}

export function getPackSlug(pack: { slug?: string | null; title: string }): string {
  if (pack.slug && pack.slug.trim()) {
    return slugifyPackTitle(pack.slug);
  }
  return slugifyPackTitle(pack.title);
}

export function getPackPath(pack: { slug?: string | null; title: string }): string {
  return `/packs/${getPackSlug(pack)}`;
}

export function ensureUniquePackSlugs<T extends { slug?: string | null; title: string }>(
  packs: T[]
): Array<T & { slug: string }> {
  const used = new Set<string>();

  return packs.map((pack) => {
    const base = getPackSlug(pack);
    let candidate = base;
    let suffix = 2;

    while (used.has(candidate)) {
      candidate = `${base}-${suffix}`;
      suffix += 1;
    }

    used.add(candidate);
    return {
      ...pack,
      slug: candidate,
    };
  });
}
