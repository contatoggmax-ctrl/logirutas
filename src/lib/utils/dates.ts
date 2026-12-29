import { COUNTRIES } from '@/lib/constants/countries';
import { CountryCode, ShippingModel } from '@/lib/types';

export function formatDateTimeEs(iso: string, countryCode: CountryCode): string {
  try {
    const date = new Date(iso);
    const tz = COUNTRIES[countryCode]?.timezone || 'America/Mexico_City';
    const dPart = new Intl.DateTimeFormat('es-419', {
      timeZone: tz,
      day: '2-digit',
      month: 'short',
      year: 'numeric'
    }).format(date);
    const tPart = new Intl.DateTimeFormat('es-419', {
      timeZone: tz,
      hour: '2-digit',
      minute: '2-digit',
      hour12: false
    }).format(date);
    return `${dPart} • ${tPart} hs`;
  } catch {
    return iso;
  }
}

export function formatShortDateEs(iso: string, countryCode: CountryCode): string {
  try {
    const date = new Date(iso);
    const tz = COUNTRIES[countryCode]?.timezone || 'America/Mexico_City';
    return new Intl.DateTimeFormat('es-419', {
      timeZone: tz,
      weekday: 'short',
      day: '2-digit',
      month: 'short'
    }).format(date);
  } catch {
    return iso;
  }
}

export function formatFullDayEs(iso: string, countryCode: CountryCode): string {
  try {
    const date = new Date(iso);
    const tz = COUNTRIES[countryCode]?.timezone || 'America/Mexico_City';
    return new Intl.DateTimeFormat('es-419', {
      timeZone: tz,
      weekday: 'long',
      day: '2-digit',
      month: 'long'
    }).format(date);
  } catch {
    return iso;
  }
}

export function formatDateTimePt(iso: string, countryCode?: CountryCode): string {
  try {
    const date = new Date(iso);
    const opts: Intl.DateTimeFormatOptions = {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false
    };
    if (countryCode && COUNTRIES[countryCode]) {
      opts.timeZone = COUNTRIES[countryCode].timezone;
    }
    return new Intl.DateTimeFormat('pt-BR', opts).format(date);
  } catch {
    return iso;
  }
}

export function toCountryDatetimeLocalValue(iso: string, countryCode: CountryCode): string {
  try {
    const date = new Date(iso);
    const tz = COUNTRIES[countryCode]?.timezone || 'America/Mexico_City';
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: tz,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false
    }).formatToParts(date);

    const get = (type: string) => parts.find((p) => p.type === type)?.value || '00';
    const hour = get('hour') === '24' ? '00' : get('hour');
    return `${get('year')}-${get('month')}-${get('day')}T${hour}:${get('minute')}`;
  } catch {
    return new Date().toISOString().slice(0, 16);
  }
}

export function fromCountryDatetimeLocalValue(localValue: string, countryCode: CountryCode): string {
  try {
    if (!localValue) return new Date().toISOString();
    const tz = COUNTRIES[countryCode]?.timezone || 'America/Mexico_City';
    const [datePart, timePart = '12:00'] = localValue.split('T');
    const [y, m, d] = datePart.split('-').map(Number);
    const [hh, mm] = timePart.split(':').map(Number);

    const approxUtcMs = Date.UTC(y, m - 1, d, hh, mm, 0);
    const approxDate = new Date(approxUtcMs);

    const tzParts = new Intl.DateTimeFormat('en-CA', {
      timeZone: tz,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false
    }).formatToParts(approxDate);

    const get = (type: string) => Number(tzParts.find((p) => p.type === type)?.value || 0);
    const tzHour = get('hour') === 24 ? 0 : get('hour');
    const asIfUtcMs = Date.UTC(get('year'), get('month') - 1, get('day'), tzHour, get('minute'), 0);
    const diffMs = approxUtcMs - asIfUtcMs;

    return new Date(approxUtcMs + diffMs).toISOString();
  } catch {
    return new Date(localValue).toISOString();
  }
}

export function addBusinessDays(start: Date, days: number): Date {
  const result = new Date(start.getTime());
  let remaining = Math.max(0, days);
  while (remaining > 0) {
    result.setUTCDate(result.getUTCDate() + 1);
    const dow = result.getUTCDay();
    if (dow !== 0 && dow !== 6) {
      remaining--;
    }
  }
  return result;
}

export interface DeliveryCalculationOptions {
  partnerHandoffEnabled?: boolean;
  absentRetryEnabled?: boolean;
}

/**
 * Sums the base ShippingModel deadline starting from `baseIso` (order timestamp)
 * PLUS:
 *  - `+24 hours` when `partnerHandoffEnabled` is true (transfer to partner carrier)
 *  - `+5 business days` when `absentRetryEnabled` is true (3 delivery attempts window)
 */
export function calculateEstimatedDelivery(
  baseIso: string,
  model: Pick<ShippingModel, 'unit' | 'minValue' | 'maxValue'>,
  options: DeliveryCalculationOptions = {}
): { estimatedMin: string; estimatedMax: string } {
  const start = new Date(baseIso);
  let minDate: Date;
  let maxDate: Date;

  if (model.unit === 'hours') {
    minDate = new Date(start.getTime() + model.minValue * 3600_000);
    maxDate = new Date(start.getTime() + model.maxValue * 3600_000);
  } else if (model.unit === 'business_days') {
    minDate = addBusinessDays(start, model.minValue);
    maxDate = addBusinessDays(start, model.maxValue);
  } else {
    minDate = new Date(start.getTime() + model.minValue * 86_400_000);
    maxDate = new Date(start.getTime() + model.maxValue * 86_400_000);
  }

  // +24 hours if transferred/routed via Partner Regional Carrier
  if (options.partnerHandoffEnabled) {
    minDate = new Date(minDate.getTime() + 24 * 3600_000);
    maxDate = new Date(maxDate.getTime() + 24 * 3600_000);
  }

  // +5 business days when Absent Recipient / 3-Attempt Retry cycle is active
  if (options.absentRetryEnabled) {
    maxDate = addBusinessDays(maxDate, 5);
    // Min date also advances by at least 1 business day (since first attempt returns to local agency)
    minDate = addBusinessDays(minDate, 1);
  }

  return {
    estimatedMin: minDate.toISOString(),
    estimatedMax: maxDate.toISOString()
  };
}

/**
 * Parses Appmax / Shopify / pasted Brazilian-Argentine timestamps into UTC ISO strings.
 * Examples handled:
 *  - "2026-12-23T18:54:00.000000Z" (ISO with microseconds)
 *  - "2026-12-23 18:54:00" or "2026-12-23 18:54:00.000000" (Appmax BRT UTC-3)
 *  - "23/12/2026 18:54" / "23/12/2026, às 18:54" / "23/12/2026 18h54" (BRT UTC-3)
 */
export function parseExternalOrderDateToIso(raw: unknown): string | null {
  if (!raw) return null;
  const s = String(raw).trim();
  if (!s) return null;

  // DD/MM/YYYY [às] HH[:h]mm[:ss]
  const brMatch = s.match(
    /^(\d{2})\/(\d{2})\/(\d{4})(?:[,\s]+(?:às\s+)?(\d{2})[:h](\d{2})(?::(\d{2}))?)?/i
  );
  if (brMatch) {
    const [, dd, mm, yyyy, hh = '12', min = '00', sec = '00'] = brMatch;
    const d = new Date(`${yyyy}-${mm}-${dd}T${hh}:${min}:${sec}-03:00`);
    if (!Number.isNaN(d.getTime())) return d.toISOString();
  }

  // YYYY-MM-DD[T ]HH:mm[:ss][.ffffff] WITHOUT timezone -> Appmax BRT (-03:00)
  const sqlMatch = s.match(
    /^(\d{4}-\d{2}-\d{2})[T\s](\d{2}:\d{2}(?::\d{2})?)(?:\.\d+)?$/
  );
  if (sqlMatch) {
    const timeStr = sqlMatch[2].length === 5 ? `${sqlMatch[2]}:00` : sqlMatch[2];
    const d = new Date(`${sqlMatch[1]}T${timeStr}-03:00`);
    if (!Number.isNaN(d.getTime())) return d.toISOString();
  }

  // Normalize 6-digit microseconds before Z or offset (e.g. "2026-12-23T21:54:00.000000Z")
  const normalizedIso = s.replace(/\.(\d{3})\d+(Z|[+-]\d{2}:?\d{2})$/i, '.$1$2');
  const parsed = new Date(normalizedIso);
  if (!Number.isNaN(parsed.getTime())) {
    return parsed.toISOString();
  }
  return null;
}

/**
 * Extracts per-order Appmax purchase date hints from text copied directly from the Appmax screen
 * (e.g. "138016042 \n Manuel Oscar Ribeiro \n mrosc13@gmail.com \n 29/12/2026 13:48"
 *  or "Pedido #137514411 ... 23/12/2026, às 18:54").
 */
export function extractOrderDateHintsFromText(raw: string): Record<string, string> {
  const hints: Record<string, string> = {};
  if (!raw || !raw.trim()) return hints;

  const idRegex = /(?:^|[\s,;|#"'])(\d{5,15})(?=$|[\s,;|"'])/g;
  const matches: Array<{ id: string; start: number; end: number }> = [];
  let m: RegExpExecArray | null;
  while ((m = idRegex.exec(raw)) !== null) {
    matches.push({
      id: m[1],
      start: m.index,
      end: m.index + m[0].length
    });
  }

  for (let i = 0; i < matches.length; i++) {
    const cur = matches[i];
    const nextStart = i + 1 < matches.length ? matches[i + 1].start : raw.length;
    const windowText = raw.slice(cur.end, Math.min(nextStart, cur.end + 450));

    const brDateMatch = windowText.match(
      /(\d{2}\/\d{2}\/\d{4}(?:[,\s]+(?:às\s+)?\d{2}[:h]\d{2}(?::\d{2})?)?)/i
    );
    if (brDateMatch?.[1]) {
      const iso = parseExternalOrderDateToIso(brDateMatch[1]);
      if (iso) {
        hints[cur.id] = iso;
        continue;
      }
    }

    const isoDateMatch = windowText.match(
      /(\d{4}-\d{2}-\d{2}[T\s]\d{2}:\d{2}(?::\d{2})?(?:Z|[+-]\d{2}:?\d{2})?)/
    );
    if (isoDateMatch?.[1]) {
      const iso = parseExternalOrderDateToIso(isoDateMatch[1]);
      if (iso) {
        hints[cur.id] = iso;
      }
    }
  }

  return hints;
}

/**
 * Converts a YYYY-MM-DD date picker string into start-of-day or end-of-day UTC ISO in UTC-3 (BRT/ART).
 */
export function dateBoundaryToUtcIso(ymd?: string | null, endOfDay = false): string | null {
  if (!ymd) return null;
  const clean = ymd.trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(clean)) return null;
  const suffix = endOfDay ? 'T23:59:59.999-03:00' : 'T00:00:00.000-03:00';
  const d = new Date(`${clean}${suffix}`);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}
