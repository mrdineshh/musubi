import { HttpErrorResponse } from '@angular/common/http';

export interface NormalizedError {
  message: string;
  code: string;
  status: number;
  fieldErrors: Record<string, string>;
  isNetworkError: boolean;
  raw?: unknown;
}

/**
 * Normalizes any backend or client error into a safe, human-readable, user-facing error structure.
 * Strips raw database details, SQL statements, and server stack traces.
 */
export function normalizeApiError(error: unknown, fallbackMessage = 'An unexpected error occurred. Please try again.'): NormalizedError {
  if (!error) {
    return {
      message: fallbackMessage,
      code: 'UNKNOWN_ERROR',
      status: 0,
      fieldErrors: {},
      isNetworkError: false,
      raw: error
    };
  }

  // 1. If it is already a string
  if (typeof error === 'string') {
    return {
      message: sanitizeErrorMessage(error, fallbackMessage),
      code: 'CLIENT_ERROR',
      status: 0,
      fieldErrors: {},
      isNetworkError: false,
      raw: error
    };
  }

  // 2. If it is an Angular HttpErrorResponse
  if (error instanceof HttpErrorResponse || isHttpErrorLike(error)) {
    const httpErr = error as HttpErrorResponse;
    const status = httpErr.status ?? 0;
    const errorBody = httpErr.error;

    // Check for network connectivity failure (status 0)
    if (status === 0) {
      return {
        message: 'Unable to connect to the server. Please check your internet connection and try again.',
        code: 'NETWORK_ERROR',
        status: 0,
        fieldErrors: {},
        isNetworkError: true,
        raw: error
      };
    }

    const fieldErrors: Record<string, string> = {};
    let extractedMessage = '';
    let extractedCode = '';

    // Standard Econz CRM ErrorResponse format: { error: { code: '...', message: '...', details: [...] } }
    if (errorBody && typeof errorBody === 'object') {
      const errObj = (errorBody as any).error ?? errorBody;

      if (typeof errObj === 'object') {
        if (typeof errObj.code === 'string') {
          extractedCode = errObj.code;
        }
        if (typeof errObj.message === 'string') {
          extractedMessage = errObj.message;
        }
        // Extract field validation details
        if (Array.isArray(errObj.details)) {
          for (const item of errObj.details) {
            if (item && typeof item === 'object' && item.field && item.message) {
              fieldErrors[item.field] = item.message;
            }
          }
        }
      } else if (typeof errObj === 'string') {
        extractedMessage = errObj;
      }
    }

    // Direct string message on body (e.g. text/plain response)
    if (!extractedMessage && typeof errorBody === 'string' && errorBody.length > 0 && !errorBody.startsWith('<!DOCTYPE')) {
      extractedMessage = errorBody;
    }

    // Map common HTTP statuses to polished, safe messages if no specific message was returned
    if (!extractedMessage) {
      switch (status) {
        case 400:
          extractedMessage = Object.keys(fieldErrors).length > 0
            ? 'Please correct the invalid fields and try again.'
            : 'The request was invalid. Please check your inputs and try again.';
          extractedCode = extractedCode || 'BAD_REQUEST';
          break;
        case 401:
          extractedMessage = 'Your session has expired or you are not signed in. Please log in again.';
          extractedCode = extractedCode || 'UNAUTHORIZED';
          break;
        case 403:
          extractedMessage = 'You do not have permission to perform this action.';
          extractedCode = extractedCode || 'FORBIDDEN';
          break;
        case 404:
          extractedMessage = 'The requested record could not be found or has already been removed.';
          extractedCode = extractedCode || 'NOT_FOUND';
          break;
        case 409:
          extractedMessage = 'This record cannot be modified due to a conflict with existing data.';
          extractedCode = extractedCode || 'CONFLICT';
          break;
        case 422:
          extractedMessage = 'Validation failed. Please verify the entered data.';
          extractedCode = extractedCode || 'UNPROCESSABLE_ENTITY';
          break;
        case 500:
          extractedMessage = 'Something went wrong while processing your request. Please try again. If the issue persists, contact your administrator.';
          extractedCode = extractedCode || 'INTERNAL_SERVER_ERROR';
          break;
        case 502:
        case 503:
        case 504:
          extractedMessage = 'The server is temporarily unavailable. Please try again in a few moments.';
          extractedCode = extractedCode || 'SERVICE_UNAVAILABLE';
          break;
        default:
          extractedMessage = fallbackMessage;
          extractedCode = extractedCode || `HTTP_${status}`;
      }
    }

    return {
      message: sanitizeErrorMessage(extractedMessage, fallbackMessage),
      code: extractedCode || `HTTP_${status}`,
      status,
      fieldErrors,
      isNetworkError: false,
      raw: error
    };
  }

  // 3. If it is a generic Error instance
  if (error instanceof Error) {
    return {
      message: sanitizeErrorMessage(error.message, fallbackMessage),
      code: error.name || 'ERROR',
      status: 0,
      fieldErrors: {},
      isNetworkError: false,
      raw: error
    };
  }

  // 4. Object with message property
  if (typeof error === 'object' && error !== null && 'message' in error && typeof (error as any).message === 'string') {
    return {
      message: sanitizeErrorMessage((error as any).message, fallbackMessage),
      code: (error as any).code || 'OBJECT_ERROR',
      status: (error as any).status || 0,
      fieldErrors: {},
      isNetworkError: false,
      raw: error
    };
  }

  return {
    message: fallbackMessage,
    code: 'UNKNOWN_ERROR',
    status: 0,
    fieldErrors: {},
    isNetworkError: false,
    raw: error
  };
}

/**
 * Sanitizes messages to prevent leaking backend database traces or Java internal exceptions.
 */
function sanitizeErrorMessage(msg: string, fallback: string): string {
  if (!msg || typeof msg !== 'string') return fallback;

  const trimmed = msg.trim();
  if (trimmed.length === 0) return fallback;

  // Mask sensitive database or stack trace keywords
  const sensitivePatterns = [
    /org\.hibernate\./i,
    /java\.lang\./i,
    /PSQLException/i,
    /SQLException/i,
    /could not execute statement/i,
    /syntax error at or near/i,
    /constraint violation/i,
    /NullPointerException/i,
    /Cannot deserialize instance/i,
    /JSON parse error/i,
    /nested exception is/i,
    /Internal Server Error/i,
    /com\.econz\.crm\./i
  ];

  for (const pattern of sensitivePatterns) {
    if (pattern.test(trimmed)) {
      if (/constraint violation|duplicate key/i.test(trimmed)) {
        return 'A record with these unique details already exists. Please review your input.';
      }
      return 'A system or database error occurred while processing your request. Please try again.';
    }
  }

  // Remove trailing internal exception details if any
  const colonIndex = trimmed.indexOf('; nested exception is');
  if (colonIndex > 0) {
    return trimmed.substring(0, colonIndex);
  }

  return trimmed;
}

function isHttpErrorLike(obj: any): boolean {
  return obj && typeof obj === 'object' && ('status' in obj || 'error' in obj) && 'name' in obj && obj.name === 'HttpErrorResponse';
}
