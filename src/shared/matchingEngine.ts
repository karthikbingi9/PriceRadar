import type { ProductVariant } from './types';

export interface ExtractedAttributes {
  storage?: string;
  ram?: string;
  packQuantity?: string;
  size?: string;
  tokens: string[];
}

export interface CrossPlatformCandidate {
  title: string;
  brand?: string;
  modelNumber?: string;
  gtin?: string;
  ean?: string;
  upc?: string;
  storage?: string;
  ram?: string;
  size?: string;
  packQuantity?: string;
  color?: string;
  specs?: Record<string, string>;
}

export interface CrossPlatformMatchScore {
  score: number; // 0-100
  status: 'auto_matched' | 'needs_review' | 'rejected';
  reasons: string[];
  conflictReason?: string;
}

const STOP_WORDS = new Set([
  'the',
  'and',
  'with',
  'for',
  'new',
  'edition',
  'india',
  'version',
  'official',
  'warranty',
  'series',
]);

export function extractNormalizedAttributes(text: string): ExtractedAttributes {
  const lower = text.toLowerCase();

  // Distinguish RAM vs Storage where explicitly tagged, or capture GB/TB capacities
  const ramMatch = lower.match(/\b(\d{1,3})\s*gb\s*ram\b/);
  const storageMatches = Array.from(lower.matchAll(/\b(\d{2,4})\s*(gb|tb)\b/g)).map(
    (m) => `${m[1]}${m[2].toUpperCase()}`
  );
  const filteredStorage = ramMatch
    ? storageMatches.filter((s) => s !== `${ramMatch[1]}GB`)
    : storageMatches;

  const packMatch = lower.match(/\b(?:pack of|set of)\s*(\d+)\b|\b(\d+)\s*(?:pack|pcs|capsules|tablets)\b/);
  const packQty = packMatch ? `PACK-${packMatch[1] ?? packMatch[2]}` : undefined;

  const sizeMatch = lower.match(/\b(uk\s*\d{1,2}(?:\.\d)?|\d{2}\s*(?:inch|cm|l|ml|kg|g|w))\b/);
  const size = sizeMatch ? sizeMatch[1].replace(/\s+/g, '').toUpperCase() : undefined;

  const tokens = lower
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((t) => t.length >= 2 && !STOP_WORDS.has(t));

  return {
    storage: filteredStorage[0],
    ram: ramMatch ? `${ramMatch[1]}GB` : undefined,
    packQuantity: packQty,
    size,
    tokens: Array.from(new Set(tokens)),
  };
}

function jaccardSimilarity(a: string[], b: string[]): number {
  if (a.length === 0 || b.length === 0) return 0;
  const setA = new Set(a);
  const setB = new Set(b);
  let intersection = 0;
  for (const item of setA) {
    if (setB.has(item)) intersection += 1;
  }
  const union = new Set([...setA, ...setB]).size;
  return union === 0 ? 0 : intersection / union;
}

function normalizeId(val?: string): string {
  return (val ?? '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
}

/**
 * Computes cross-platform identity match confidence between two marketplace candidates
 * (e.g. an Amazon India item and a Flipkart item) without ever merging conflicting variants.
 */
export function scoreCrossPlatformMatch(
  a: CrossPlatformCandidate,
  b: CrossPlatformCandidate
): CrossPlatformMatchScore {
  const attrA = extractNormalizedAttributes(a.title);
  const attrB = extractNormalizedAttributes(b.title);

  const storageA = normalizeId(a.storage ?? attrA.storage);
  const storageB = normalizeId(b.storage ?? attrB.storage);
  if (storageA && storageB && storageA !== storageB) {
    return {
      score: 12,
      status: 'rejected',
      reasons: [],
      conflictReason: `Storage capacity conflict (${storageA} vs ${storageB})`,
    };
  }

  const ramA = normalizeId(a.ram ?? attrA.ram);
  const ramB = normalizeId(b.ram ?? attrB.ram);
  if (ramA && ramB && ramA !== ramB) {
    return {
      score: 15,
      status: 'rejected',
      reasons: [],
      conflictReason: `RAM capacity conflict (${ramA} vs ${ramB})`,
    };
  }

  const packA = normalizeId(a.packQuantity ?? attrA.packQuantity);
  const packB = normalizeId(b.packQuantity ?? attrB.packQuantity);
  if (packA && packB && packA !== packB) {
    return {
      score: 10,
      status: 'rejected',
      reasons: [],
      conflictReason: `Pack quantity conflict (${packA} vs ${packB})`,
    };
  }

  const sizeA = normalizeId(a.size ?? attrA.size);
  const sizeB = normalizeId(b.size ?? attrB.size);
  if (sizeA && sizeB && sizeA !== sizeB) {
    return {
      score: 15,
      status: 'rejected',
      reasons: [],
      conflictReason: `Size conflict (${sizeA} vs ${sizeB})`,
    };
  }

  const colorA = (a.color ?? '').trim().toLowerCase();
  const colorB = (b.color ?? '').trim().toLowerCase();
  if (colorA && colorB && colorA !== colorB) {
    return {
      score: 18,
      status: 'rejected',
      reasons: [],
      conflictReason: `Colorway mismatch (${a.color} vs ${b.color})`,
    };
  }

  const brandA = (a.brand ?? '').trim().toLowerCase();
  const brandB = (b.brand ?? '').trim().toLowerCase();
  if (brandA && brandB && brandA !== brandB) {
    return {
      score: 5,
      status: 'rejected',
      reasons: [],
      conflictReason: `Brand mismatch (${a.brand} vs ${b.brand})`,
    };
  }

  const reasons: string[] = [];
  let score = 0;

  // 1. Global Trade Item Numbers (GTIN / EAN / UPC)
  const codesA = [a.gtin, a.ean, a.upc].map(normalizeId).filter(Boolean);
  const codesB = [b.gtin, b.ean, b.upc].map(normalizeId).filter(Boolean);
  const exactCodeMatch = codesA.some((c) => codesB.includes(c));
  if (exactCodeMatch) {
    score = 96;
    reasons.push('Exact GTIN/EAN/UPC identifier match');
  }

  // 2. Exact Model Number + Brand match
  const modelA = normalizeId(a.modelNumber);
  const modelB = normalizeId(b.modelNumber);
  if (modelA && modelB) {
    if (modelA === modelB) {
      score = Math.max(score, 90);
      reasons.push(`Exact model number (${a.modelNumber})`);
    } else if (!exactCodeMatch) {
      return {
        score: 20,
        status: 'rejected',
        reasons: [],
        conflictReason: `Model number mismatch (${a.modelNumber} vs ${b.modelNumber})`,
      };
    }
  }

  // 3. Semantic title & spec token similarity
  const titleSimilarity = jaccardSimilarity(attrA.tokens, attrB.tokens);
  if (titleSimilarity >= 0.72) {
    score = Math.max(score, Math.round(62 + titleSimilarity * 24));
    reasons.push(`High normalized title similarity (${Math.round(titleSimilarity * 100)}%)`);
  } else if (titleSimilarity >= 0.48) {
    score = Math.max(score, Math.round(45 + titleSimilarity * 30));
    reasons.push(`Moderate title similarity (${Math.round(titleSimilarity * 100)}%)`);
  }

  if (a.specs && b.specs) {
    const keysA = Object.keys(a.specs);
    let sharedMatched = 0;
    for (const k of keysA) {
      if (b.specs[k] && a.specs[k].toLowerCase() === b.specs[k].toLowerCase()) {
        sharedMatched += 1;
      }
    }
    if (sharedMatched >= 2) {
      score = Math.min(99, score + 8);
      reasons.push(`${sharedMatched} matching hardware specifications`);
    }
  }

  if (score >= 85) {
    return { score, status: 'auto_matched', reasons };
  }
  if (score >= 60) {
    return { score, status: 'needs_review', reasons };
  }
  return {
    score,
    status: 'rejected',
    reasons,
    conflictReason: 'Insufficient shared identifier or semantic confidence (<60%)',
  };
}

export function variantToMatchCandidate(title: string, brand: string, v: ProductVariant): CrossPlatformCandidate {
  return {
    title: `${title} ${v.storage ?? ''} ${v.ram ?? ''} ${v.size ?? ''} ${v.packQuantity ?? ''}`.trim(),
    brand,
    modelNumber: v.modelNumber,
    gtin: v.gtin,
    ean: v.ean,
    upc: v.upc,
    storage: v.storage,
    ram: v.ram,
    size: v.size,
    packQuantity: v.packQuantity,
    color: v.color,
    specs: v.specs,
  };
}
