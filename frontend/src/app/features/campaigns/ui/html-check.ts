import { supportedField } from './email-preview';

/** Gmail cuts off (and hides the rest behind "View entire message") any email whose HTML is larger than this. */
export const GMAIL_CLIP_BYTES = 102 * 1024;

export interface HtmlReport {
  bytes: number;
  clipped: boolean;
  /** Scripts, forms, frames and plug-ins: removed when the email is saved. */
  removable: number;
  images: number;
  /** Images embedded in the HTML itself (data:): many mail apps do not show them and they make the email large. */
  embeddedImages: number;
  /** Images with a relative address (images/logo.png): they cannot load in a recipient's inbox. */
  relativeImages: number;
  links: number;
  hasUnsubscribeTag: boolean;
  /** {{fields}} the CRM does not know, and tags from other tools such as *|FNAME|*. */
  unknownFields: string[];
  foreignTags: string[];
  usedFields: string[];
  visible: boolean;
  responsive: boolean;
}

const FOREIGN: RegExp[] = [/\*\|[A-Z0-9_:]+\|\*/g, /%%[A-Za-z0-9_]+%%/g, /\{\{\s*[a-z0-9]+_[a-z0-9_]+\s*\}\}/g, /\[\[[A-Za-z0-9_]+\]\]/g];

/** Looks at pasted HTML and reports what is worth knowing before it is saved or sent. Parsing does not run scripts. */
export function checkHtml(html: string): HtmlReport {
  const source = html ?? '';
  const doc = new DOMParser().parseFromString(source, 'text/html');
  const imgs = Array.from(doc.querySelectorAll('img'));
  const srcOf = (i: Element) => (i.getAttribute('src') ?? '').trim();

  const used = new Set<string>();
  const unknown = new Set<string>();
  for (const m of source.matchAll(/\{\{\s*([A-Za-z]+)\s*\}\}/g)) {
    used.add(m[0].replace(/\s+/g, ''));
    if (!supportedField(m[1])) unknown.add(m[0].replace(/\s+/g, ''));
  }
  const foreign = new Set<string>();
  for (const re of FOREIGN) for (const m of source.matchAll(re)) foreign.add(m[0].replace(/\s+/g, ''));

  return {
    bytes: new Blob([source]).size,
    clipped: new Blob([source]).size > GMAIL_CLIP_BYTES,
    removable: doc.querySelectorAll('script, iframe, frame, object, embed, applet, form').length,
    images: imgs.length,
    embeddedImages: imgs.filter(i => srcOf(i).toLowerCase().startsWith('data:')).length,
    relativeImages: imgs.filter(i => {
      const s = srcOf(i).toLowerCase();
      return !!s && !/^(https?:|\/\/|data:|cid:|\{\{)/.test(s);
    }).length,
    links: Array.from(doc.querySelectorAll('a[href]')).filter(a => /^https?:/i.test(a.getAttribute('href') ?? '')).length,
    hasUnsubscribeTag: /\{\{\s*unsubscribe(url)?\s*\}\}/i.test(source),
    unknownFields: [...unknown],
    foreignTags: [...foreign],
    usedFields: [...used],
    visible: (doc.body?.textContent ?? '').trim().length > 0 || imgs.length > 0,
    responsive: /@media[^{]*\(\s*(max|min)-width/i.test(source)
  };
}

export function formatSize(bytes: number): string {
  return bytes < 1024 ? `${bytes} B` : bytes < 1024 * 1024 ? `${(bytes / 1024).toFixed(bytes < 10240 ? 1 : 0)} KB` : `${(bytes / 1048576).toFixed(1)} MB`;
}
