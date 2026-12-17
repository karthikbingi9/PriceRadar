const inrFormatter = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  maximumFractionDigits: 0,
});

export function formatINR(paise: number | null | undefined): string {
  if (paise === null || paise === undefined || !Number.isFinite(paise)) {
    return 'Unavailable';
  }
  const rupees = Math.round(paise / 100);
  return inrFormatter.format(rupees);
}

export function formatCompactINR(paise: number): string {
  const rupees = paise / 100;
  if (rupees >= 100000) {
    return `₹${(rupees / 100000).toFixed(2)}L`;
  }
  if (rupees >= 1000) {
    return `₹${(rupees / 1000).toFixed(1)}K`;
  }
  return `₹${Math.round(rupees)}`;
}

export function calculateDiscountPct(currentInPaise: number | null, mrpInPaise: number): number {
  if (currentInPaise === null || mrpInPaise <= 0 || currentInPaise >= mrpInPaise) {
    return 0;
  }
  return Math.round(((mrpInPaise - currentInPaise) / mrpInPaise) * 10000) / 100;
}

export function formatRelativeDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return 'Unknown';
  return date.toLocaleString('en-IN', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}
