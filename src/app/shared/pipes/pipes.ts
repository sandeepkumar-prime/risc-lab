import { Pipe, PipeTransform } from '@angular/core';
import { COUNTRIES } from '../../core/mock/reference-data';
import { ALERT_STATUS_LABEL, CASE_STATUS_LABEL, ROLE_LABEL, SAR_STATUS_LABEL, SCENARIO_LABEL } from '../../core/utils/workflow';

@Pipe({ name: 'relativeTime' })
export class RelativeTimePipe implements PipeTransform {
  transform(value: string | number | Date | null | undefined): string {
    if (!value) return '—';
    const diff = Date.now() - new Date(value).getTime();
    const future = diff < 0;
    const abs = Math.abs(diff);
    const units: [number, string][] = [
      [365 * 86_400_000, 'y'],
      [30 * 86_400_000, 'mo'],
      [86_400_000, 'd'],
      [3_600_000, 'h'],
      [60_000, 'm'],
    ];
    for (const [ms, label] of units) {
      if (abs >= ms) {
        const n = Math.floor(abs / ms);
        return future ? `in ${n}${label}` : `${n}${label} ago`;
      }
    }
    return 'just now';
  }
}

@Pipe({ name: 'money' })
export class MoneyPipe implements PipeTransform {
  transform(value: number | null | undefined, currency = 'USD', compact = false): string {
    if (value === null || value === undefined || isNaN(value)) return '—';
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency,
      notation: compact ? 'compact' : 'standard',
      maximumFractionDigits: compact ? 1 : 0,
    }).format(value);
  }
}

@Pipe({ name: 'statusLabel' })
export class StatusLabelPipe implements PipeTransform {
  transform(value: string | null | undefined, kind: 'alert' | 'case' | 'sar' | 'role' | 'scenario' | 'plain' = 'plain'): string {
    if (!value) return '—';
    const maps: Record<string, Record<string, string>> = { alert: ALERT_STATUS_LABEL, case: CASE_STATUS_LABEL, sar: SAR_STATUS_LABEL, role: ROLE_LABEL, scenario: SCENARIO_LABEL };
    const label = maps[kind]?.[value];
    if (label) return label;
    if (/^(sar|kyc|pep|edd|ach|ubo)$/i.test(value)) return value.toUpperCase();
    const text = value.replace(/_/g, ' ');
    return text.charAt(0).toUpperCase() + text.slice(1);
  }
}

@Pipe({ name: 'initials' })
export class InitialsPipe implements PipeTransform {
  transform(value: string | null | undefined): string {
    if (!value) return '?';
    const parts = value.split(/\s+/).filter(Boolean);
    return ((parts[0]?.[0] ?? '') + (parts.length > 1 ? parts[parts.length - 1][0] : '')).toUpperCase();
  }
}

@Pipe({ name: 'countryName' })
export class CountryNamePipe implements PipeTransform {
  transform(code: string | null | undefined): string {
    if (!code) return '—';
    return COUNTRIES.find(c => c.code === code)?.name ?? code;
  }
}

@Pipe({ name: 'fileSize' })
export class FileSizePipe implements PipeTransform {
  transform(bytes: number | null | undefined): string {
    if (!bytes) return '0 B';
    const units = ['B', 'KB', 'MB', 'GB'];
    const i = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)));
    return `${(bytes / Math.pow(1024, i)).toFixed(i ? 1 : 0)} ${units[i]}`;
  }
}

@Pipe({ name: 'flag' })
export class FlagPipe implements PipeTransform {
  transform(code: string | null | undefined): string {
    if (!code || code.length !== 2) return '';
    return String.fromCodePoint(...code.toUpperCase().split('').map(c => 0x1f1e6 + c.charCodeAt(0) - 65));
  }
}

/** Returns true when the ISO date is in the past. Pure, so it is safe in templates. */
@Pipe({ name: 'isPast' })
export class IsPastPipe implements PipeTransform {
  transform(value: string | null | undefined): boolean {
    return !!value && Date.parse(value) < Date.now();
  }
}

export const SHARED_PIPES = [RelativeTimePipe, MoneyPipe, StatusLabelPipe, InitialsPipe, CountryNamePipe, FileSizePipe, FlagPipe, IsPastPipe];
