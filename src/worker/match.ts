import type { Release } from "../shared/types";
import type { Upload } from "./youtube";

export type Match = { by: "link" | "title"; upload: Upload };

const SIMILAR_ENOUGH = 0.6;

/**
 * Decides which upload belongs to a release.
 * The page link in the description is proof. A similar title is only a hint, so a person confirms it.
 */
export function findMatch(
  release: Pick<Release, "slug" | "title" | "createdAt">,
  uploads: Upload[],
  ignoredIds: ReadonlySet<string> = new Set(),
): Match | null {
  const free = uploads.filter((upload) => !ignoredIds.has(upload.id));

  const linked = free.find((upload) => mentionsPage(upload.description ?? "", release.slug));
  if (linked) return { by: "link", upload: linked };

  const since = Date.parse(release.createdAt);
  const similar = free
    .filter((upload) => Date.parse(upload.publishedAt) >= since)
    .map((upload) => ({ upload, score: titleSimilarity(upload.title, release.title) }))
    .filter(({ score }) => score >= SIMILAR_ENOUGH)
    .sort((a, b) => b.score - a.score)[0];
  return similar ? { by: "title", upload: similar.upload } : null;
}

export function mentionsPage(text: string, slug: string): boolean {
  const start = text.toLowerCase().indexOf(`/r/${slug}`);
  if (start === -1) return false;
  const next = text[start + slug.length + 3] ?? "";
  return !/[a-z0-9-]/i.test(next);
}

/** Share of words two titles have in common, from 0 to 1. Works for any script. */
export function titleSimilarity(a: string, b: string): number {
  const left = words(a);
  const right = words(b);
  if (left.size === 0 || right.size === 0) return 0;
  let shared = 0;
  for (const word of left) if (right.has(word)) shared += 1;
  return (2 * shared) / (left.size + right.size);
}

function words(text: string): Set<string> {
  return new Set(text.toLowerCase().match(/[\p{L}\p{M}\p{N}]+/gu) ?? []);
}
