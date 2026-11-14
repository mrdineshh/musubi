import { EmailContentType } from '../models/campaign.model';

/** The person the preview is written to. Merge fields in the preview use this recipient. */
export const SAMPLE_RECIPIENT = { firstName: 'Asha', lastName: 'Rao', fullName: 'Asha Rao', companyName: 'Acme Corp' };

/** Merge fields the send fills in, as shown to the user. */
export const MERGE_FIELDS: { label: string; tag: string }[] = [
  { label: 'First name', tag: '{{firstName}}' },
  { label: 'Last name', tag: '{{lastName}}' },
  { label: 'Full name', tag: '{{fullName}}' },
  { label: 'Company', tag: '{{companyName}}' },
  { label: 'Sender name', tag: '{{senderName}}' },
  { label: 'Sender signature', tag: '{{senderSignature}}' },
  { label: 'Unsubscribe link', tag: '{{unsubscribeUrl}}' }
];

const SUPPORTED = new Set(['firstname', 'lastname', 'fullname', 'companyname', 'sendername', 'sendersignature', 'unsubscribeurl', 'unsubscribe']);

/** The preview cannot show the sender's real signature (it is theirs, filled in at send time): a labelled stand-in. */
const SIGNATURE_PREVIEW = '<div style="margin-top:14px;padding:8px 10px;border:1px dashed #c7d2de;border-radius:6px;color:#5b7088;'
  + 'font:12px Arial,sans-serif">Sender email signature (filled in at send time)</div>';

const UNSUBSCRIBE_TAG = /\{\{\s*unsubscribe(url)?\s*\}\}/i;

/** Same wording the send adds when the design has no unsubscribe link of its own. */
const FOOTER = '<p style="margin-top:24px;font-size:12px;color:#6b7280;text-align:center;font-family:Arial,sans-serif">'
  + 'If you no longer want to receive these emails, <a href="#">unsubscribe</a>.</p>';

/** Basic look of an email written in the editor (the same reset the send wraps it in). */
const EDITOR_CSS = 'body{margin:0;padding:18px;font-family:Arial,Helvetica,sans-serif;font-size:14px;color:#000;line-height:1.4}'
  + 'p{margin:0 0 8px}img{border:0;max-width:100%}table{border-collapse:collapse}';

const FENCE_LINE = /(^|>)[ \t]*```[a-zA-Z]*[ \t]*(?=\r?\n|$)/gm;

/**
 * HTML copied from a chat assistant usually comes inside a markdown code fence (```html ... ```). The fence is not part
 * of the email, and left in place it breaks the design in mail apps, so it is removed.
 */
export function stripCodeFence(html: string): string {
  return html.replace(FENCE_LINE, '$1');
}

export function hasUnsubscribeTag(html: string): boolean {
  return UNSUBSCRIBE_TAG.test(html);
}

export function supportedField(name: string): boolean {
  return SUPPORTED.has(name.toLowerCase());
}

/** Fills {{merge fields}} with the sample recipient. Unknown fields become empty, as in the real send. */
export function fillMergeFields(text: string, senderName: string): string {
  const values: Record<string, string> = {
    firstname: SAMPLE_RECIPIENT.firstName,
    lastname: SAMPLE_RECIPIENT.lastName,
    fullname: SAMPLE_RECIPIENT.fullName,
    companyname: SAMPLE_RECIPIENT.companyName,
    sendername: senderName,
    sendersignature: SIGNATURE_PREVIEW,
    unsubscribeurl: '#',
    unsubscribe: '#'
  };
  return text.replace(/\{\{\s*([A-Za-z]+)\s*\}\}/g, (_m, key: string) => values[key.toLowerCase()] ?? '');
}

/**
 * The page shown in the preview frame: the email as a recipient would see it, with merge fields filled in and the
 * unsubscribe footer the send adds. The frame is sandboxed (no scripts); a policy header repeats that inside the page.
 */
export function buildPreviewDoc(content: string, type: EmailContentType, senderName: string): string {
  const filled = fillMergeFields(type === 'HTML' ? stripCodeFence(content ?? '') : content ?? '', senderName);
  const footer = hasUnsubscribeTag(content ?? '') ? '' : FOOTER;
  const doc = type === 'HTML'
    ? withFooter(ensureDocument(filled), footer)
    : `<!DOCTYPE html><html><head><meta charset="utf-8"><style>${EDITOR_CSS}</style></head><body>${filled}${footer}</body></html>`;
  return harden(doc);
}

function ensureDocument(html: string): string {
  if (/<html[\s>]/i.test(html) || /<body[\s>]/i.test(html)) return html;
  return `<!DOCTYPE html><html><head><meta charset="utf-8"></head><body>${html}</body></html>`;
}

function withFooter(doc: string, footer: string): string {
  if (!footer) return doc;
  const at = doc.search(/<\/body\s*>(?![\s\S]*<\/body\s*>)/i);
  return at < 0 ? doc + footer : doc.slice(0, at) + footer + doc.slice(at);
}

function harden(doc: string): string {
  const guard = '<meta http-equiv="Content-Security-Policy" content="script-src \'none\'; object-src \'none\'; frame-src \'none\'; base-uri \'none\'; form-action \'none\'">'
    + '<base target="_blank">';
  const head = /<head[^>]*>/i.exec(doc);
  if (head) return doc.slice(0, head.index + head[0].length) + guard + doc.slice(head.index + head[0].length);
  const html = /<html[^>]*>/i.exec(doc);
  if (html) return doc.slice(0, html.index + html[0].length) + `<head>${guard}</head>` + doc.slice(html.index + html[0].length);
  return `<head>${guard}</head>` + doc;
}
