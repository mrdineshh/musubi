import { Pipe, PipeTransform } from '@angular/core';
import { formatCrmDate, formatCrmDateTime } from '../utils/date.utils';

@Pipe({
  name: 'crmDate',
  standalone: true,
})
export class CrmDatePipe implements PipeTransform {
  transform(
    value: string | Date | number | null | undefined,
    format: 'date' | 'datetime' | 'datetime-seconds' = 'date',
    fallback = '—'
  ): string {
    if (!value) return fallback;
    if (format === 'datetime') {
      return formatCrmDateTime(value, fallback, false);
    }
    if (format === 'datetime-seconds') {
      return formatCrmDateTime(value, fallback, true);
    }
    return formatCrmDate(value, fallback);
  }
}
