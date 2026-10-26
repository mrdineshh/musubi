import { HttpErrorResponse } from '@angular/common/http';
import { ToastService } from '../../core/services/toast.service';

/**
 * Opens the exported spreadsheet in a new tab. The tab is opened after a Google popup and a server round trip, so
 * browsers often block it; in that case the link is copied to the clipboard and shown in the toast instead of
 * reporting a success the user cannot see.
 */
export function openExportedSheet(url: string, toast: ToastService, successMessage: string): void {
  const tab = window.open(url, '_blank');
  if (tab) {
    toast.success(successMessage);
    return;
  }
  try {
    void navigator.clipboard?.writeText(url);
  } catch {}
  toast.show(`${successMessage} Your browser blocked the new tab, so the link was copied: ${url}`, 'warning', 15000);
}

/** The message to show when an export request fails, using the server's reason where it gave one. */
export function exportErrorMessage(err: unknown): string {
  const http = err as HttpErrorResponse;
  if (http?.status === 403) {
    return 'You do not have permission to export.';
  }
  const serverMessage: unknown = http?.error?.error?.message ?? http?.error?.message;
  return typeof serverMessage === 'string' && serverMessage.trim()
    ? serverMessage
    : 'Export failed. Please try again.';
}

/** The message to show when getting the Google token fails (popup closed, blocked or a different account chosen). */
export function googleAuthErrorMessage(err: unknown): string {
  const code = (err as { code?: string })?.code ?? '';
  if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
    return 'Export cancelled: the Google window was closed.';
  }
  if (code === 'auth/popup-blocked') {
    return 'Your browser blocked the Google sign-in window. Allow popups for this site and try again.';
  }
  if (code === 'auth/user-mismatch') {
    return 'Please choose the same Google account you are signed in to the CRM with.';
  }
  return (err as Error)?.message || 'Failed to get Google authorization for the export.';
}
