export const COMMON_TIMEZONES: { label: string; value: string }[] = [
  { label: 'Device Local Timezone', value: 'local' },
  { label: 'UTC (GMT +00:00)', value: 'UTC' },
  { label: 'India (Asia/Kolkata, IST)', value: 'Asia/Kolkata' },
  { label: 'New York (America/New_York)', value: 'America/New_York' },
  { label: 'Chicago (America/Chicago)', value: 'America/Chicago' },
  { label: 'Los Angeles (America/Los_Angeles)', value: 'America/Los_Angeles' },
  { label: 'London (Europe/London)', value: 'Europe/London' },
  { label: 'Paris / Berlin (Europe/Paris)', value: 'Europe/Paris' },
  { label: 'Dubai (Asia/Dubai)', value: 'Asia/Dubai' },
  { label: 'Singapore (Asia/Singapore)', value: 'Asia/Singapore' },
  { label: 'Tokyo (Asia/Tokyo)', value: 'Asia/Tokyo' },
  { label: 'Sydney (Australia/Sydney)', value: 'Australia/Sydney' },
];

export function getResolvedTimezone(tz: string): string {
  if (!tz || tz === 'local') {
    try {
      return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
    } catch {
      return 'UTC';
    }
  }
  return tz;
}

export function getTimezoneOffsetLabel(date: Date, timezone: string): string {
  try {
    const resolved = getResolvedTimezone(timezone);
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: resolved,
      timeZoneName: 'longOffset',
    }).formatToParts(date);
    const tzPart = parts.find((p) => p.type === 'timeZoneName')?.value;
    if (tzPart) {
      // Format "GMT+05:30" -> "GMT +05:30" to match conventional GPS Camera stamp
      return tzPart.replace(/^GMT([+-])/, 'GMT $1');
    }
  } catch {
    // fallback below
  }
  const offsetMin = -date.getTimezoneOffset();
  const sign = offsetMin >= 0 ? '+' : '-';
  const abs = Math.abs(offsetMin);
  const hh = String(Math.floor(abs / 60)).padStart(2, '0');
  const mm = String(abs % 60).padStart(2, '0');
  return `GMT ${sign}${hh}:${mm}`;
}

export function formatStampDateTime(
  isoString: string,
  format24h: boolean,
  timezone: string
): {
  dateLine: string;
  timeLine: string;
  tzLabel: string;
  fullLine: string;
  weekday: string;
} {
  const date = new Date(isoString);
  const safeDate = Number.isNaN(date.getTime()) ? new Date() : date;
  const resolvedTz = getResolvedTimezone(timezone);

  try {
    const weekday = new Intl.DateTimeFormat('en-GB', {
      timeZone: resolvedTz,
      weekday: 'long',
    }).format(safeDate);

    const dateLine = new Intl.DateTimeFormat('en-GB', {
      timeZone: resolvedTz,
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    }).format(safeDate);

    const timeLine = new Intl.DateTimeFormat('en-US', {
      timeZone: resolvedTz,
      hour: '2-digit',
      minute: '2-digit',
      hour12: !format24h,
    }).format(safeDate);

    const tzLabel = getTimezoneOffsetLabel(safeDate, resolvedTz);
    return {
      weekday,
      dateLine,
      timeLine,
      tzLabel,
      fullLine: `${weekday}, ${dateLine} ${timeLine} ${tzLabel}`,
    };
  } catch {
    const d = safeDate;
    const dateLine = `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(
      2,
      '0'
    )}/${d.getFullYear()}`;
    const timeLine = d.toTimeString().slice(0, 5);
    return {
      weekday: '',
      dateLine,
      timeLine,
      tzLabel: 'GMT +00:00',
      fullLine: `${dateLine} ${timeLine} GMT +00:00`,
    };
  }
}

export function toLocalDateInputValue(isoString: string): string {
  const d = new Date(isoString);
  if (Number.isNaN(d.getTime())) return '';
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

export function toLocalTimeInputValue(isoString: string): string {
  const d = new Date(isoString);
  if (Number.isNaN(d.getTime())) return '';
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${hh}:${mm}`;
}

export function combineLocalDateAndTime(dateStr: string, timeStr: string): string {
  if (!dateStr) return new Date().toISOString();
  const [y, m, d] = dateStr.split('-').map(Number);
  const [hh, mm] = (timeStr || '12:00').split(':').map(Number);
  const combined = new Date(y, (m || 1) - 1, d || 1, hh || 0, mm || 0, 0);
  return Number.isNaN(combined.getTime()) ? new Date().toISOString() : combined.toISOString();
}

export function formatExifDateTime(isoString: string): string {
  const d = new Date(isoString);
  const safe = Number.isNaN(d.getTime()) ? new Date() : d;
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${safe.getFullYear()}:${pad(safe.getMonth() + 1)}:${pad(safe.getDate())} ${pad(
    safe.getHours()
  )}:${pad(safe.getMinutes())}:${pad(safe.getSeconds())}`;
}
