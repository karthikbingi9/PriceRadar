import type { RetailerId } from './types';

export interface ParsedProductUrl {
  valid: boolean;
  sanitizedUrl?: string;
  retailerId?: RetailerId;
  hostname?: string;
  asin?: string;
  flipkartId?: string;
  error?: string;
}

const APPROVED_RETAILER_HOSTS: Record<string, RetailerId> = {
  'amazon.in': 'amazon_in',
  'www.amazon.in': 'amazon_in',
  'amzn.in': 'amazon_in',
  'flipkart.com': 'flipkart',
  'www.flipkart.com': 'flipkart',
  'dl.flipkart.com': 'flipkart',
  'croma.com': 'croma',
  'www.croma.com': 'croma',
  'reliancedigital.in': 'reliance_digital',
  'www.reliancedigital.in': 'reliance_digital',
};

const PRIVATE_OR_METADATA_HOST_PATTERNS = [
  /^localhost$/i,
  /^127\./,
  /^10\./,
  /^192\.168\./,
  /^172\.(1[6-9]|2\d|3[0-1])\./,
  /^169\.254\./,
  /^0\.0\.0\.0$/,
  /^::1$/,
  /^fc00:/i,
  /^fe80:/i,
  /\.internal$/i,
  /\.local$/i,
];

export function isPrivateOrUnsafeHost(hostname: string): boolean {
  const clean = hostname.replace(/^\[|\]$/g, '').toLowerCase();
  if (!clean) return true;
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(clean)) return true; // Block all raw IPv4 literals
  return PRIVATE_OR_METADATA_HOST_PATTERNS.some((pattern) => pattern.test(clean));
}

export function validateAndParseProductUrl(rawInput: string): ParsedProductUrl {
  const trimmed = rawInput.trim();
  if (!trimmed) {
    return { valid: false, error: 'Please enter a product URL.' };
  }
  if (trimmed.length > 2048) {
    return { valid: false, error: 'URL exceeds maximum length.' };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { valid: false, error: 'Invalid URL format. Include https://amazon.in/... or https://flipkart.com/...' };
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return { valid: false, error: 'Only HTTP/HTTPS product URLs are permitted.' };
  }

  if (parsed.username || parsed.password) {
    return { valid: false, error: 'URLs containing embedded credentials are not allowed.' };
  }

  const host = parsed.hostname.toLowerCase();
  if (isPrivateOrUnsafeHost(host)) {
    return { valid: false, error: 'Blocked unsafe or private network address.' };
  }

  const retailerId = APPROVED_RETAILER_HOSTS[host];
  if (!retailerId) {
    return {
      valid: false,
      error: 'Unsupported domain. Currently approved retailers: amazon.in, flipkart.com, croma.com, reliancedigital.in.',
    };
  }

  let asin: string | undefined;
  let flipkartId: string | undefined;

  if (retailerId === 'amazon_in') {
    const asinMatch = parsed.pathname.match(/\/(?:dp|gp\/product|gp\/aw\/d)\/([A-Z0-9]{10})/i);
    if (asinMatch) {
      asin = asinMatch[1].toUpperCase();
    }
  } else if (retailerId === 'flipkart') {
    const pid = parsed.searchParams.get('pid');
    const itmMatch = parsed.pathname.match(/\/p\/(itm[a-zA-Z0-9]+)/i);
    flipkartId = (pid ?? itmMatch?.[1]) || undefined;
  }

  parsed.protocol = 'https:';
  return {
    valid: true,
    sanitizedUrl: parsed.toString(),
    retailerId,
    hostname: host,
    asin,
    flipkartId,
  };
}
