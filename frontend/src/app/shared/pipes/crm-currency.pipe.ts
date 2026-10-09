import { Pipe, PipeTransform } from '@angular/core';
import { formatCrmCurrency, formatCrmCurrencyCompact } from '../utils/currency.utils';

@Pipe({
  name: 'crmCurrency',
  standalone: true,
})
export class CrmCurrencyPipe implements PipeTransform {
  transform(
    value: number | string | null | undefined,
    currency = 'INR',
    mode: 'standard' | 'compact' = 'standard',
    showDecimals?: boolean
  ): string {
    if (value === null || value === undefined || value === '') return '—';
    if (mode === 'compact') {
      return formatCrmCurrencyCompact(value, currency);
    }
    return formatCrmCurrency(value, currency, { showDecimals });
  }
}
