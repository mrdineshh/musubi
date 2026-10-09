import { Injectable, signal } from '@angular/core';
import { normalizeApiError } from '../utils/error-normalizer';

export type ToastType = 'success' | 'error' | 'info' | 'warning';

export interface Toast {
  id: number;
  type: ToastType;
  title?: string;
  message: string;
  durationMs: number;
  createdAt: number;
}

@Injectable({ providedIn: 'root' })
export class ToastService {
  private counter = 0;
  private readonly maxToasts = 5;
  private recentMessages = new Map<string, number>();

  readonly toasts = signal<Toast[]>([]);

  /**
   * Main notification trigger.
   */
  show(message: string, type: ToastType = 'info', durationMs?: number, title?: string): void {
    if (!message) return;

    const trimmedMsg = message.trim();
    if (!trimmedMsg) return;

    // Deduplication check: prevent identical notification within 3000ms
    const dedupKey = `${type}:${trimmedMsg}`;
    const now = Date.now();
    const lastSeen = this.recentMessages.get(dedupKey);
    if (lastSeen && now - lastSeen < 3000) {
      return;
    }
    this.recentMessages.set(dedupKey, now);

    // Clean up old deduplication cache entries
    if (this.recentMessages.size > 50) {
      for (const [k, timestamp] of this.recentMessages.entries()) {
        if (now - timestamp > 10000) {
          this.recentMessages.delete(k);
        }
      }
    }

    const defaultDuration = type === 'error' || type === 'warning' ? 6000 : 4000;
    const duration = durationMs ?? defaultDuration;
    const id = ++this.counter;

    const newToast: Toast = {
      id,
      type,
      title,
      message: trimmedMsg,
      durationMs: duration,
      createdAt: now
    };

    this.toasts.update(current => {
      const updated = [...current, newToast];
      if (updated.length > this.maxToasts) {
        return updated.slice(updated.length - this.maxToasts);
      }
      return updated;
    });

    if (duration > 0) {
      setTimeout(() => this.dismiss(id), duration);
    }
  }

  success(message: string, title?: string): void {
    this.show(message, 'success', 4000, title);
  }

  /**
   * Accepts either a string, Error, or HttpErrorResponse object.
   * Normalizes backend errors into safe, user-friendly messages automatically.
   */
  error(messageOrError: unknown, fallbackMessage?: string, title?: string): void {
    const normalized = normalizeApiError(messageOrError, fallbackMessage || 'An unexpected error occurred. Please try again.');
    this.show(normalized.message, 'error', 6000, title);
  }

  warning(message: string, title?: string): void {
    this.show(message, 'warning', 6000, title);
  }

  info(message: string, title?: string): void {
    this.show(message, 'info', 4000, title);
  }

  dismiss(id: number): void {
    this.toasts.update(t => t.filter(toast => toast.id !== id));
  }

  clear(): void {
    this.toasts.set([]);
  }
}
