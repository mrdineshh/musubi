import { Component, forwardRef, Input, signal, computed } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule, ControlValueAccessor, NG_VALUE_ACCESSOR } from '@angular/forms';
import { COMMON_COUNTRIES, CountryCallingCode, parsePhoneNumber } from '../../utils/phone.utils';

@Component({
  selector: 'crm-phone-input',
  standalone: true,
  imports: [CommonModule, FormsModule],
  providers: [
    {
      provide: NG_VALUE_ACCESSOR,
      useExisting: forwardRef(() => PhoneInputComponent),
      multi: true
    }
  ],
  template: `
    <div class="phone-input-group" [class.is-disabled]="disabled()" [class.has-error]="isInvalid()">
      <!-- Country Code Selector -->
      <div class="country-select-wrapper">
        <select
          class="country-select"
          [ngModel]="selectedDialCode()"
          (ngModelChange)="onCountryChange($event)"
          [disabled]="disabled()"
          [attr.aria-label]="'Country calling code for ' + (placeholder || 'phone number')">
          <option *ngFor="let c of countries" [value]="c.dialCode">
            {{ c.flag }} {{ c.dialCode }} ({{ c.name }})
          </option>
        </select>
        <div class="country-display-pill" aria-hidden="true">
          <span class="flag-icon">{{ currentCountry().flag }}</span>
          <span class="dial-code">{{ selectedDialCode() }}</span>
          <svg class="dropdown-chevron" width="9" height="9" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5">
            <polyline points="6 9 12 15 18 9"></polyline>
          </svg>
        </div>
      </div>

      <!-- National Phone Number Input -->
      <input
        type="tel"
        class="national-phone-input"
        [id]="id"
        [value]="nationalNumber()"
        (input)="onNationalInput($event)"
        (paste)="onPaste($event)"
        (blur)="onBlur()"
        [placeholder]="placeholder || (selectedDialCode() === '+91' ? '90227 28543' : '555 123 4567')"
        [disabled]="disabled()"
        autocomplete="tel-national"
      />
    </div>
  `,
  styles: [`
    .phone-input-group {
      display: flex;
      align-items: center;
      width: 100%;
      height: 28px;
      background: #ffffff;
      border: 1px solid var(--border-dark, #d4d8dc);
      border-radius: 8px;
      transition: border-color var(--transition, 0.15s ease), box-shadow var(--transition, 0.15s ease), background-color var(--transition, 0.15s ease);
      position: relative;
      overflow: hidden;
      box-sizing: border-box;
    }

    .phone-input-group:hover:not(.is-disabled) {
      border-color: #9ba6b3;
    }

    .phone-input-group:focus-within {
      border-color: var(--primary, #104b7f);
      box-shadow: 0 0 0 2px rgba(16, 75, 127, 0.14);
      background: #ffffff;
    }

    .phone-input-group.has-error {
      border-color: var(--danger, #b91c1c) !important;
      box-shadow: 0 0 0 2px rgba(185, 28, 28, 0.12) !important;
    }

    .phone-input-group.is-disabled {
      background: var(--bg-surface-subtle, #f8fafc);
      border-color: #e2e5e8;
      cursor: not-allowed;
      opacity: 0.85;
    }

    .country-select-wrapper {
      position: relative;
      flex-shrink: 0;
      height: 100%;
      border-right: 1px solid #d4d8dc;
      display: flex;
      align-items: center;
      background: #f8f9fa;
      border-top-left-radius: 7px;
      border-bottom-left-radius: 7px;
      transition: background-color var(--transition, 0.15s ease);
    }

    .country-select-wrapper:hover {
      background: #e4f0fa;
    }

    .country-select {
      position: absolute;
      inset: 0;
      width: 100%;
      height: 100%;
      opacity: 0;
      cursor: pointer;
      z-index: 2;
    }

    .country-display-pill {
      display: flex;
      align-items: center;
      gap: 3.5px;
      padding: 0 6px 0 7px;
      font-size: 10px;
      font-weight: 550;
      color: var(--text-primary, #0a2342);
      pointer-events: none;
      white-space: nowrap;
    }

    .flag-icon {
      font-size: 11px;
      line-height: 1;
    }

    .dial-code {
      font-size: 10px;
      color: var(--text-secondary, #334155);
      font-weight: 500;
    }

    .dropdown-chevron {
      color: var(--text-muted, #64748b);
      margin-left: 2px;
      transition: transform 0.15s ease;
    }

    .national-phone-input {
      flex: 1;
      height: 100%;
      border: none;
      background: transparent;
      padding: 0 9px;
      font-size: 10.5px;
      font-weight: 450;
      color: var(--text-primary, #0a2342);
      outline: none;
      font-family: inherit;
      min-width: 0;
    }

    .national-phone-input::placeholder {
      color: var(--text-muted, #64748b);
      font-size: 10px;
      font-weight: 400;
    }
  `]
})
export class PhoneInputComponent implements ControlValueAccessor {
  @Input() id = '';
  @Input() placeholder = '';

  countries = COMMON_COUNTRIES;

  selectedDialCode = signal<string>('+91');
  nationalNumber = signal<string>('');
  disabled = signal<boolean>(false);
  isInvalid = signal<boolean>(false);

  currentCountry = computed(() => {
    return this.countries.find(c => c.dialCode === this.selectedDialCode()) || this.countries[0];
  });

  private onChange: (val: string) => void = () => {};
  private onTouched: () => void = () => {};

  writeValue(val: unknown): void {
    if (val && typeof val === 'string' && val.trim()) {
      const parsed = parsePhoneNumber(val);
      this.selectedDialCode.set(parsed.dialCode);
      this.nationalNumber.set(parsed.nationalNumber);
    } else {
      this.nationalNumber.set('');
    }
  }

  registerOnChange(fn: (val: string) => void): void {
    this.onChange = fn;
  }

  registerOnTouched(fn: () => void): void {
    this.onTouched = fn;
  }

  setDisabledState(isDisabled: boolean): void {
    this.disabled.set(isDisabled);
  }

  onCountryChange(dialCode: string): void {
    this.selectedDialCode.set(dialCode);
    this.emitValue();
  }

  onNationalInput(event: Event): void {
    const input = event.target as HTMLInputElement;
    const rawVal = input.value;

    // Check if user pasted a full number with country code into the input
    if (rawVal.startsWith('+') || rawVal.startsWith('00')) {
      const parsed = parsePhoneNumber(rawVal, this.selectedDialCode());
      this.selectedDialCode.set(parsed.dialCode);
      this.nationalNumber.set(parsed.nationalNumber);
      input.value = parsed.nationalNumber;
    } else {
      const digitsOnly = rawVal.replace(/[^\d\s-]/g, '').replace(/[\s-]/g, '');
      this.nationalNumber.set(digitsOnly);
    }

    this.emitValue();
  }

  onPaste(event: ClipboardEvent): void {
    const text = event.clipboardData?.getData('text') || '';
    if (text.startsWith('+') || text.startsWith('00')) {
      event.preventDefault();
      const parsed = parsePhoneNumber(text, this.selectedDialCode());
      this.selectedDialCode.set(parsed.dialCode);
      this.nationalNumber.set(parsed.nationalNumber);
      this.emitValue();
    }
  }

  onBlur(): void {
    this.onTouched();
    const nat = this.nationalNumber().trim();
    if (nat && (nat.length < 7 || nat.length > 15)) {
      this.isInvalid.set(true);
    } else {
      this.isInvalid.set(false);
    }
  }

  private emitValue(): void {
    const nat = this.nationalNumber().trim();
    if (!nat) {
      this.onChange('');
      this.isInvalid.set(false);
      return;
    }
    const e164 = `${this.selectedDialCode()}${nat}`;
    this.onChange(e164);
  }
}
