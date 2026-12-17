import { catalogStore } from './catalogStore.ts';
import { formatINR } from '../../shared/formatters.ts';
import { analyzeVariantPricing } from '../../shared/priceAnalysis.ts';

export interface SmartRecommendation {
  productId: string;
  slug: string;
  name: string;
  brand: string;
  categoryLabel: string;
  variantId: string;
  color: string;
  storage?: string;
  imageUrl?: string;
  svgKind: string;
  currentPriceInPaise: number;
  dealScore: number;
  recommendation: string;
  rationale: string;
}

export async function getSmartRecommendations(options: {
  budgetInPaise?: number;
  category?: string;
  excludeProductId?: string;
  naturalQuery?: string;
}): Promise<{
  engine: 'statistical' | 'ollama_local';
  summary: string;
  items: SmartRecommendation[];
}> {
  const candidates: SmartRecommendation[] = [];

  for (const product of catalogStore.getAllProducts()) {
    if (options.excludeProductId && product.id === options.excludeProductId) continue;
    if (options.category && options.category !== 'all' && product.category !== options.category) {
      continue;
    }

    const variant = product.variants[0];
    if (!variant) continue;
    const analysis = analyzeVariantPricing(variant, '90d');
    if (analysis.currentLowestInPaise === null) continue;
    if (options.budgetInPaise && analysis.currentLowestInPaise > options.budgetInPaise) continue;

    candidates.push({
      productId: product.id,
      slug: product.slug,
      name: product.name,
      brand: product.brand,
      categoryLabel: product.categoryLabel,
      variantId: variant.variantId,
      color: variant.color,
      storage: variant.storage,
      imageUrl: variant.imageUrl,
      svgKind: variant.svgKind,
      currentPriceInPaise: analysis.currentLowestInPaise,
      dealScore: analysis.dealScore,
      recommendation: analysis.recommendation,
      rationale: `${analysis.bestRetailerName} offers ${formatINR(analysis.currentLowestInPaise)} (${analysis.discountVsAvgPct >= 0 ? `${analysis.discountVsAvgPct}% below` : `${Math.abs(analysis.discountVsAvgPct)}% above`} 90-day avg).`,
    });
  }

  candidates.sort((a, b) => b.dealScore - a.dealScore);
  const topItems = candidates.slice(0, 4);

  const ollamaBase = process.env.OLLAMA_BASE_URL?.trim();
  if (ollamaBase && topItems.length > 0) {
    try {
      const prompt = `Summarize why these verified Indian deals rank highly in 2 concise sentences without inventing prices: ${topItems
        .map((i) => `${i.name} at ${formatINR(i.currentPriceInPaise)} (Deal Score ${i.dealScore}/100)`)
        .join('; ')}.`;
      const res = await fetch(`${ollamaBase.replace(/\/$/, '')}/api/generate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ model: 'llama3.2', prompt, stream: false }),
        signal: AbortSignal.timeout(3000),
      });
      if (res.ok) {
        const data = (await res.json()) as { response?: string };
        if (data.response?.trim()) {
          return {
            engine: 'ollama_local',
            summary: data.response.trim(),
            items: topItems,
          };
        }
      }
    } catch {
      // Fall back cleanly to statistical explanation
    }
  }

  const summary =
    topItems.length > 0
      ? `Ranked by statistical Deal Score using historical range position, 90-day average discount, and retailer spread${options.budgetInPaise ? ` under ${formatINR(options.budgetInPaise)}` : ''}.`
      : 'No tracked products match the requested budget ceiling right now.';

  return {
    engine: 'statistical',
    summary,
    items: topItems,
  };
}
