import { Pipe, PipeTransform } from '@angular/core';
import { formatIndianNumber } from '../utils/currency.utils';

@Pipe({
  name: 'crmNumber',
  standalone: true,
})
export class CrmNumberPipe implements PipeTransform {
  transform(value: number | string | null | undefined, maxDecimals = 0): string {
    if (value === null || value === undefined || value === '') return '0';
    return formatIndianNumber(value, maxDecimals);
  }
}
