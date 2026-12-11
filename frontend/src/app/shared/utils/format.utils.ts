import { AbstractControl, ValidationErrors } from '@angular/forms';

/**
 * Small formatting and validation helpers shared across components.
 */

export function httpUrlValidator(control: AbstractControl): ValidationErrors | null {
  const raw = (control.value ?? '').toString().trim();
  if (!raw) return null;
  if (/\s/.test(raw)) return { invalidUrl: true };
  try {
    const parsed = new URL(raw);
    const isHttp = parsed.protocol === 'http:' || parsed.protocol === 'https:';
    const validHost = Boolean(parsed.hostname) && (parsed.hostname.includes('.') || parsed.hostname === 'localhost');
    return isHttp && validHost ? null : { invalidUrl: true };
  } catch {
    return { invalidUrl: true };
  }
}

export function optionalJsonValidator(control: AbstractControl): ValidationErrors | null {
  const raw = (control.value ?? '').toString().trim();
  if (!raw) return null;
  try {
    JSON.parse(raw);
    return null;
  } catch {
    return { invalidJson: true };
  }
}

export function formatServicePricingLabel(service: {
  pricingTier?: string;
  billingUnit?: string;
  pricePerUnitUsd?: number;
}): string {
  const tier = (service.pricingTier || 'Free / Community').trim();
  if (service.pricePerUnitUsd != null && service.pricePerUnitUsd > 0) {
    const unitMap: Record<string, string> = {
      PER_REQUEST: 'req',
      PER_1K_REQUESTS: '1K req',
      PER_1K_TOKENS: '1K tokens',
      MONTHLY: 'mo',
    };
    const unit = unitMap[service.billingUnit || 'PER_REQUEST'] || 'req';
    return `${tier} · $${service.pricePerUnitUsd}/${unit}`;
  }
  return tier;
}

export function maskApiKeyDisplay(keyPrefix: string): string {
  if (!keyPrefix) {
    return '';
  }
  // Shows the prefix followed by a fixed run of asterisks - intentionally
  // shorter than MaskKeyPipe's masked suffix since this is used in tighter
  // table cells where the pipe's version wraps awkwardly.
  return `${keyPrefix}****`;
}

export function formatRelativeDate(isoDate: string | null | undefined): string {
  if (!isoDate) {
    return 'Never';
  }
  const date = new Date(isoDate);
  const now = new Date();
  const diffMs = now.getTime() - date.getTime();
  const diffMinutes = Math.floor(diffMs / 60000);

  if (diffMinutes < 1) return 'Just now';
  if (diffMinutes < 60) return `${diffMinutes}m ago`;
  const diffHours = Math.floor(diffMinutes / 60);
  if (diffHours < 24) return `${diffHours}h ago`;
  const diffDays = Math.floor(diffHours / 24);
  if (diffDays < 30) return `${diffDays}d ago`;
  return date.toLocaleDateString();
}
