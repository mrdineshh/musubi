import { Injectable, signal } from '@angular/core';

export interface ConfirmDialogOptions {
  title?: string;
  message: string;
  confirmText?: string;
  cancelText?: string;
  confirmTheme?: 'danger' | 'primary' | 'warning';
  icon?: 'trash' | 'warning' | 'info' | 'help';
}

interface DialogState {
  isOpen: boolean;
  options: ConfirmDialogOptions;
  loading: boolean;
  resolve?: (value: boolean) => void;
}

@Injectable({ providedIn: 'root' })
export class ConfirmDialogService {
  readonly state = signal<DialogState>({
    isOpen: false,
    options: { message: '' },
    loading: false
  });

  /**
   * Opens a standardized confirmation modal dialog.
   * Returns a promise that resolves to true (confirmed) or false (cancelled).
   */
  confirm(options: ConfirmDialogOptions | string): Promise<boolean> {
    const opts: ConfirmDialogOptions = typeof options === 'string'
      ? { message: options }
      : { ...options };

    return new Promise<boolean>((resolve) => {
      this.state.set({
        isOpen: true,
        options: {
          title: opts.title || (opts.confirmTheme === 'danger' ? 'Confirm Action' : 'Confirmation'),
          message: opts.message,
          confirmText: opts.confirmText || (opts.confirmTheme === 'danger' ? 'Delete' : 'Confirm'),
          cancelText: opts.cancelText || 'Cancel',
          confirmTheme: opts.confirmTheme || 'primary',
          icon: opts.icon || (opts.confirmTheme === 'danger' ? 'trash' : 'warning')
        },
        loading: false,
        resolve
      });
    });
  }

  setLoading(loading: boolean): void {
    this.state.update(s => ({ ...s, loading }));
  }

  handleConfirm(): void {
    const s = this.state();
    if (s.loading) return;
    s.resolve?.(true);
    this.state.set({ isOpen: false, options: { message: '' }, loading: false });
  }

  handleCancel(): void {
    const s = this.state();
    if (s.loading) return;
    s.resolve?.(false);
    this.state.set({ isOpen: false, options: { message: '' }, loading: false });
  }
}
