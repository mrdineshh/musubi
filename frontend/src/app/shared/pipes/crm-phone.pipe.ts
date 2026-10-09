import { Pipe, PipeTransform } from '@angular/core';
import { formatPhoneDisplay } from '../utils/phone.utils';

@Pipe({
  name: 'crmPhone',
  standalone: true,
})
export class CrmPhonePipe implements PipeTransform {
  transform(value?: string | null): string {
    return formatPhoneDisplay(value);
  }
}
