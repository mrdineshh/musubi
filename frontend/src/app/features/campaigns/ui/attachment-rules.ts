/**
 * What a campaign email may carry. The same limits as the server, so a file that would be refused is turned away
 * when it is chosen, with the reason, instead of after the email is saved.
 */
export const ATTACH_MAX_FILES = 10;
export const ATTACH_MAX_FILE_BYTES = 10 * 1024 * 1024;
export const ATTACH_MAX_TOTAL_BYTES = 15 * 1024 * 1024;

/** The kinds of file Gmail refuses on sight (it also looks inside archives, which cannot be checked here). */
const BLOCKED = new Set([
  'ade', 'adp', 'apk', 'appx', 'appxbundle', 'bat', 'cab', 'chm', 'cmd', 'com', 'cpl', 'dll', 'dmg', 'ex', 'ex_', 'exe',
  'hta', 'ins', 'isp', 'iso', 'jar', 'js', 'jse', 'lib', 'lnk', 'mde', 'msc', 'msi', 'msix', 'msixbundle', 'msp', 'mst',
  'nsh', 'pif', 'ps1', 'scr', 'sct', 'shb', 'sys', 'vb', 'vbe', 'vbs', 'vxd', 'wsc', 'wsf', 'wsh'
]);

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function extensionOf(name: string): string {
  const dot = name.lastIndexOf('.');
  return dot < 0 ? '' : name.slice(dot + 1).toLowerCase();
}

export interface AttachCheck {
  accepted: File[];
  /** One sentence per file that was turned away, saying why. */
  problems: string[];
}

/** Which of the chosen files can be added to an email that already carries `haveCount` files of `haveBytes` bytes. */
export function checkNewFiles(haveCount: number, haveBytes: number, chosen: File[]): AttachCheck {
  const accepted: File[] = [];
  const problems: string[] = [];
  let count = haveCount;
  let bytes = haveBytes;
  for (const f of chosen) {
    const ext = extensionOf(f.name);
    if (BLOCKED.has(ext)) {
      problems.push(`"${f.name}": Gmail does not accept .${ext} files, so recipients would never get the email. Share it as a link instead.`);
    } else if (f.size === 0) {
      problems.push(`"${f.name}" is empty.`);
    } else if (f.size > ATTACH_MAX_FILE_BYTES) {
      problems.push(`"${f.name}" is ${formatBytes(f.size)}. Each file can be at most ${formatBytes(ATTACH_MAX_FILE_BYTES)}.`);
    } else if (count >= ATTACH_MAX_FILES) {
      problems.push(`"${f.name}" was not added: an email can carry at most ${ATTACH_MAX_FILES} files.`);
    } else if (bytes + f.size > ATTACH_MAX_TOTAL_BYTES) {
      problems.push(`"${f.name}" was not added: the files of an email can total at most ${formatBytes(ATTACH_MAX_TOTAL_BYTES)}.`);
    } else {
      accepted.push(f);
      count++;
      bytes += f.size;
    }
  }
  return { accepted, problems };
}

/** A file's content as base64, without the data: URL prefix. */
export function readBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result ?? '');
      resolve(result.includes(',') ? result.slice(result.indexOf(',') + 1) : result);
    };
    reader.onerror = () => reject(new Error(`"${file.name}" could not be read.`));
    reader.readAsDataURL(file);
  });
}
