import type { ProductRecord, ProductVariant } from './types';
import { validateAndParseProductUrl } from './urlSecurity';

export interface VariantMatchResult {
  compatible: boolean;
  reason: string;
}

/**
 * Ensures we never compare different product variants (e.g. 128GB vs 256GB or different colors)
 * as though they are identical listings.
 */
export function areVariantsCompatible(a: ProductVariant, b: ProductVariant): VariantMatchResult {
  if (a.modelNumber.trim().toUpperCase() !== b.modelNumber.trim().toUpperCase()) {
    return {
      compatible: false,
      reason: `Model mismatch (${a.modelNumber} vs ${b.modelNumber})`,
    };
  }
  const storageA = (a.storage ?? '').trim().toUpperCase();
  const storageB = (b.storage ?? '').trim().toUpperCase();
  if (storageA !== storageB) {
    return {
      compatible: false,
      reason: `Storage configuration mismatch (${storageA || 'N/A'} vs ${storageB || 'N/A'})`,
    };
  }
  const ramA = (a.ram ?? '').trim().toUpperCase();
  const ramB = (b.ram ?? '').trim().toUpperCase();
  if (ramA !== ramB) {
    return {
      compatible: false,
      reason: `Memory configuration mismatch (${ramA || 'N/A'} vs ${ramB || 'N/A'})`,
    };
  }
  if (a.color.trim().toLowerCase() !== b.color.trim().toLowerCase()) {
    return {
      compatible: false,
      reason: `Colorway mismatch (${a.color} vs ${b.color})`,
    };
  }
  return { compatible: true, reason: 'Exact model, memory/storage, and colorway match verified.' };
}

function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter(Boolean);
}

function levenshtein(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;
  const dp = Array.from({ length: m + 1 }, () => new Array<number>(n + 1).fill(0));
  for (let i = 0; i <= m; i++) dp[i][0] = i;
  for (let j = 0; j <= n; j++) dp[0][j] = j;
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + cost);
    }
  }
  return dp[m][n];
}

export interface SearchMatch {
  product: ProductRecord;
  matchedVariantIndex: number;
  score: number;
}

export function searchCatalogProducts(products: ProductRecord[], rawQuery: string): SearchMatch[] {
  const q = rawQuery.trim();
  if (!q) {
    return products.map((product) => ({ product, matchedVariantIndex: 0, score: 1 }));
  }

  // Check if query is a retailer URL or ASIN first
  if (q.startsWith('http://') || q.startsWith('https://')) {
    const parsed = validateAndParseProductUrl(q);
    if (parsed.valid) {
      for (const product of products) {
        const idx = product.variants.findIndex(
          (v) =>
            (parsed.asin && v.asin?.toUpperCase() === parsed.asin) ||
            (parsed.flipkartId && v.fsn?.toUpperCase() === parsed.flipkartId.toUpperCase()) ||
            v.listings.some((l) => l.productUrl.toLowerCase().includes(parsed.hostname ?? '') && (
              (parsed.asin && l.productUrl.toUpperCase().includes(parsed.asin)) ||
              (parsed.flipkartId && l.productUrl.toUpperCase().includes(parsed.flipkartId.toUpperCase()))
            ))
        );
        if (idx >= 0) {
          return [{ product, matchedVariantIndex: idx, score: 100 }];
        }
      }
    }
  }

  const upperQ = q.toUpperCase();
  const qTokens = tokenize(q);

  const results: SearchMatch[] = [];

  for (const product of products) {
    let bestScore = 0;
    let bestVariantIdx = 0;

    product.variants.forEach((variant, idx) => {
      let score = 0;
      if (variant.asin?.toUpperCase() === upperQ || variant.fsn?.toUpperCase() === upperQ) {
        score += 120;
      }
      if (variant.modelNumber.toUpperCase() === upperQ) {
        score += 100;
      }
      const haystack = [
        product.name,
        product.brand,
        product.categoryLabel,
        product.shortDescription,
        variant.modelNumber,
        variant.storage ?? '',
        variant.ram ?? '',
        variant.color,
        ...product.tags,
      ]
        .join(' ')
        .toLowerCase();

      if (haystack.includes(q.toLowerCase())) {
        score += 65;
      }

      const hayTokens = tokenize(haystack);
      for (const qt of qTokens) {
        if (hayTokens.some((ht) => ht === qt)) {
          score += 22;
        } else if (hayTokens.some((ht) => ht.startsWith(qt))) {
          score += 14;
        } else if (qt.length >= 4 && hayTokens.some((ht) => levenshtein(qt, ht) <= 1)) {
          score += 10;
        }
      }

      if (score > bestScore) {
        bestScore = score;
        bestVariantIdx = idx;
      }
    });

    if (bestScore > 0) {
      results.push({ product, matchedVariantIndex: bestVariantIdx, score: bestScore });
    }
  }

  return results.sort((a, b) => b.score - a.score);
}
