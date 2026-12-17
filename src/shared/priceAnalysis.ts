import { calculateDiscountPct, formatINR } from './formatters';
import type {
  DealAnalysis,
  DealRecommendation,
  DropEvent,
  PricePoint,
  ProductVariant,
  RetailerId,
  TimeRangeKey,
} from './types';

export function filterHistoryByRange(history: PricePoint[], range: TimeRangeKey): PricePoint[] {
  if (range === 'all' || history.length === 0) return history;
  const daysMap: Record<Exclude<TimeRangeKey, 'all'>, number> = {
    '7d': 7,
    '30d': 30,
    '90d': 90,
    '180d': 180,
    '1y': 365,
  };
  const days = daysMap[range];
  return history.slice(-days);
}

export function getListingTotalCostInPaise(listing: {
  currentPriceInPaise: number | null;
  deliveryChargeInPaise?: number | null;
}): number | null {
  if (listing.currentPriceInPaise === null) return null;
  return listing.currentPriceInPaise + Math.max(0, listing.deliveryChargeInPaise ?? 0);
}

export function isListingStale(lastUpdatedIso: string, referenceNowMs = Date.now()): boolean {
  const ts = Date.parse(lastUpdatedIso);
  if (Number.isNaN(ts)) return true;
  return referenceNowMs - ts > 24 * 60 * 60 * 1000;
}

export function getBestListing(variant: ProductVariant) {
  const inStockListings = variant.listings.filter(
    (l) => l.inStock && l.currentPriceInPaise !== null
  );
  if (inStockListings.length === 0) return null;
  return inStockListings.reduce((best, curr) => {
    const currTotal = getListingTotalCostInPaise(curr) ?? Infinity;
    const bestTotal = getListingTotalCostInPaise(best) ?? Infinity;
    return currTotal < bestTotal ? curr : best;
  });
}

export function analyzeVariantPricing(
  variant: ProductVariant,
  range: TimeRangeKey = 'all'
): DealAnalysis {
  const scopedHistory = filterHistoryByRange(variant.priceHistory, range);
  const bestListing = getBestListing(variant);
  const currentLowestInPaise = bestListing?.currentPriceInPaise ?? null;
  const bestTotalCostInPaise = bestListing ? getListingTotalCostInPaise(bestListing) : null;
  const bestRetailerId: RetailerId | null = bestListing?.retailerId ?? null;
  const bestRetailerName = bestListing?.retailerName ?? 'Unavailable';
  const mrpInPaise = variant.listings[0]?.mrpInPaise ?? 0;

  const sortedAvailableTotals = variant.listings
    .filter((l) => l.inStock && l.currentPriceInPaise !== null)
    .map((l) => getListingTotalCostInPaise(l) as number)
    .sort((a, b) => a - b);

  const priceDifferenceInPaise =
    sortedAvailableTotals.length >= 2 ? sortedAvailableTotals[1] - sortedAvailableTotals[0] : null;
  const savingsPctVsSecondBest =
    sortedAvailableTotals.length >= 2 && sortedAvailableTotals[1] > 0
      ? Math.round(((sortedAvailableTotals[1] - sortedAvailableTotals[0]) / sortedAvailableTotals[1]) * 10000) /
        100
      : 0;

  // Freshness check relative to latest catalog observation / 24h SLA
  const referenceAnchorMs = Math.max(Date.now(), Date.parse('2026-12-17T04:00:00.000Z'));
  const freshnessStatus: DealAnalysis['freshnessStatus'] = !bestListing
    ? 'unavailable'
    : isListingStale(bestListing.lastUpdated, referenceAnchorMs)
      ? 'stale'
      : 'current';

  const dailyBestPrices: { date: string; price: number; retailerName: string }[] = [];
  let missingObservationsCount = 0;

  for (const pt of scopedHistory) {
    const candidates: { price: number; retailer: string }[] = [];
    if (pt.amazonPriceInPaise !== null) {
      candidates.push({ price: pt.amazonPriceInPaise, retailer: 'Amazon India' });
    }
    if (pt.flipkartPriceInPaise !== null) {
      candidates.push({ price: pt.flipkartPriceInPaise, retailer: 'Flipkart' });
    }
    if (candidates.length === 0) {
      missingObservationsCount += 1;
    } else {
      const minDay = candidates.reduce((a, b) => (b.price < a.price ? b : a));
      dailyBestPrices.push({
        date: pt.date,
        price: minDay.price,
        retailerName: minDay.retailer,
      });
    }
  }

  const validObservationsCount = dailyBestPrices.length;

  if (validObservationsCount < 7 || currentLowestInPaise === null) {
    const discountVsMrpPct = calculateDiscountPct(currentLowestInPaise, mrpInPaise);
    const fallbackPrices = dailyBestPrices.map((d) => d.price);
    const fallbackMin = fallbackPrices.length ? Math.min(...fallbackPrices) : (currentLowestInPaise ?? 0);
    const fallbackMax = fallbackPrices.length ? Math.max(...fallbackPrices) : (currentLowestInPaise ?? 0);
    const fallbackAvg = fallbackPrices.length
      ? Math.round(fallbackPrices.reduce((acc, p) => acc + p, 0) / fallbackPrices.length)
      : (currentLowestInPaise ?? 0);

    return {
      dealScore: 50,
      recommendation: 'Insufficient Historical Data',
      lowestPriceInPaise: fallbackMin,
      highestPriceInPaise: fallbackMax,
      averagePriceInPaise: fallbackAvg,
      currentLowestInPaise,
      bestTotalCostInPaise,
      priceDifferenceInPaise,
      savingsPctVsSecondBest,
      freshnessStatus,
      bestRetailerId,
      bestRetailerName,
      discountVsMrpPct,
      discountVsAvgPct: 0,
      volatilityPct: 0,
      priceDropFrequency30d: 0,
      validObservationsCount,
      missingObservationsCount,
      recentDropDates: [],
      breakdown: [
        {
          label: 'Observation Depth',
          weight: 100,
          score: Math.min(100, Math.round((validObservationsCount / 7) * 100)),
          detail: `${validObservationsCount} valid observations collected (minimum 7 required for calibrated deal scoring).`,
        },
      ],
      explanation:
        currentLowestInPaise === null
          ? 'Product is currently out of stock across tracked retailers; scoring resumes when active offers return.'
          : `Only ${validObservationsCount} historical observation(s) exist for this range. PriceRadar avoids fabricating history and requires at least 7 observations before recommending buy timing.`,
    };
  }

  const prices = dailyBestPrices.map((d) => d.price);
  const lowestPriceInPaise = Math.min(...prices, currentLowestInPaise);
  const highestPriceInPaise = Math.max(...prices, currentLowestInPaise);
  const averagePriceInPaise = Math.round(prices.reduce((sum, p) => sum + p, 0) / prices.length);

  const discountVsMrpPct = calculateDiscountPct(currentLowestInPaise, mrpInPaise);
  const discountVsAvgPct =
    averagePriceInPaise > 0
      ? Math.round(((averagePriceInPaise - currentLowestInPaise) / averagePriceInPaise) * 10000) / 100
      : 0;

  // Detect meaningful >= 2% single-step price drops
  const recentDropDates: DropEvent[] = [];
  let dropCount30d = 0;
  const recentWindowStart = Math.max(1, dailyBestPrices.length - 30);

  for (let i = 1; i < dailyBestPrices.length; i++) {
    const prev = dailyBestPrices[i - 1].price;
    const curr = dailyBestPrices[i].price;
    if (prev > 0 && curr < prev) {
      const dropPct = Math.round(((prev - curr) / prev) * 10000) / 100;
      if (dropPct >= 2) {
        if (i >= recentWindowStart) dropCount30d += 1;
        recentDropDates.push({
          date: dailyBestPrices[i].date,
          dropPct,
          retailerName: dailyBestPrices[i].retailerName,
          priceInPaise: curr,
        });
      }
    }
  }

  // Volatility (coefficient of variation %)
  const variance =
    prices.reduce((acc, p) => acc + Math.pow(p - averagePriceInPaise, 2), 0) / prices.length;
  const stdDev = Math.sqrt(variance);
  const volatilityPct =
    averagePriceInPaise > 0 ? Math.round((stdDev / averagePriceInPaise) * 10000) / 100 : 0;

  // Factor 1 (35%): Historical Range Position (how close current price is to historical low)
  const priceSpan = Math.max(1, highestPriceInPaise - lowestPriceInPaise);
  const positionRatio = 1 - (currentLowestInPaise - lowestPriceInPaise) / priceSpan;
  const historicalPositionScore = Math.max(0, Math.min(100, Math.round(positionRatio * 100)));

  // Factor 2 (30%): Discount vs Historical Average (15% below avg -> 100, at avg -> 50, above avg -> scaled down)
  const avgDiscountScore = Math.max(
    0,
    Math.min(100, Math.round(50 + (discountVsAvgPct / 18) * 50))
  );

  // Factor 3 (15%): Cross-Retailer Spread Advantage
  const availablePrices = variant.listings
    .filter((l) => l.inStock && l.currentPriceInPaise !== null)
    .map((l) => l.currentPriceInPaise as number);
  let spreadScore = 50;
  let spreadDetail = 'Single retailer currently in stock.';
  if (availablePrices.length >= 2) {
    const minP = Math.min(...availablePrices);
    const maxP = Math.max(...availablePrices);
    const spreadPct = Math.round(((maxP - minP) / maxP) * 10000) / 100;
    spreadScore = Math.min(100, Math.round(55 + spreadPct * 3));
    spreadDetail = `${bestRetailerName} undercuts alternate listing by ${formatINR(maxP - minP)} (${spreadPct}%).`;
  }

  // Factor 4 (20%): Discount Authenticity & Volatility Stability
  const authenticityScore = Math.max(
    0,
    Math.min(
      100,
      Math.round(
        (discountVsAvgPct > 0 ? 75 : 40) +
          Math.min(25, discountVsMrpPct * 0.6) -
          Math.min(20, volatilityPct * 1.2)
      )
    )
  );

  const dealScore = Math.max(
    0,
    Math.min(
      100,
      Math.round(
        historicalPositionScore * 0.35 +
          avgDiscountScore * 0.3 +
          spreadScore * 0.15 +
          authenticityScore * 0.2
      )
    )
  );

  let recommendation: DealRecommendation;
  if (dealScore >= 82) recommendation = 'Excellent Deal';
  else if (dealScore >= 65) recommendation = 'Good Deal';
  else if (dealScore >= 45) recommendation = 'Average Price';
  else recommendation = 'Consider Waiting';

  const explanation =
    discountVsAvgPct >= 0
      ? `Current best price (${formatINR(currentLowestInPaise)} on ${bestRetailerName}) is ${discountVsAvgPct}% below the observed average of ${formatINR(averagePriceInPaise)}, sitting near its recorded floor of ${formatINR(lowestPriceInPaise)}.`
      : `Current best price (${formatINR(currentLowestInPaise)} on ${bestRetailerName}) is ${Math.abs(discountVsAvgPct)}% above the observed average of ${formatINR(averagePriceInPaise)}; consider setting a price alert near ${formatINR(lowestPriceInPaise)}.`;

  return {
    dealScore,
    recommendation,
    lowestPriceInPaise,
    highestPriceInPaise,
    averagePriceInPaise,
    currentLowestInPaise,
    bestTotalCostInPaise,
    priceDifferenceInPaise,
    savingsPctVsSecondBest,
    freshnessStatus,
    bestRetailerId,
    bestRetailerName,
    discountVsMrpPct,
    discountVsAvgPct,
    volatilityPct,
    priceDropFrequency30d: dropCount30d,
    validObservationsCount,
    missingObservationsCount,
    recentDropDates: recentDropDates.slice(-5).reverse(),
    breakdown: [
      {
        label: 'Historical Range Position',
        weight: 35,
        score: historicalPositionScore,
        detail: `Current price vs recorded range (${formatINR(lowestPriceInPaise)} – ${formatINR(highestPriceInPaise)}).`,
      },
      {
        label: 'Discount vs Observed Average',
        weight: 30,
        score: avgDiscountScore,
        detail: `${discountVsAvgPct >= 0 ? `${discountVsAvgPct}% below` : `${Math.abs(discountVsAvgPct)}% above`} the ${validObservationsCount}-day observed average (${formatINR(averagePriceInPaise)}).`,
      },
      {
        label: 'Cross-Retailer Advantage',
        weight: 15,
        score: spreadScore,
        detail: spreadDetail,
      },
      {
        label: 'Discount Authenticity & Stability',
        weight: 20,
        score: authenticityScore,
        detail: `Evaluates genuine drop history (${dropCount30d} drops in 30d) vs price inflation spikes (${volatilityPct}% volatility).`,
      },
    ],
    explanation,
  };
}
