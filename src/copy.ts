/** Copying has to work from a file on disk and inside app previews, where the modern clipboard can be missing or refused. */
function legacyCopy(text: string) {
  const host = document.activeElement?.closest('[role=dialog]') ?? document.body;
  const t = document.createElement('textarea');
  t.value = text;
  t.readOnly = true;
  t.style.cssText = 'position:fixed;top:0;left:0;width:1px;height:1px;opacity:0;font-size:16px';
  host.append(t);
  const was = document.activeElement as HTMLElement | null;
  t.focus({ preventScroll: true });
  t.setSelectionRange(0, text.length);
  const ok = document.execCommand('copy');
  t.remove();
  was?.focus?.({ preventScroll: true });
  if (!ok) throw new Error('Copy was refused');
}
/** Tells ui/copied.tsx what was copied, so that it can say which values are still missing in it */
export const tell = (text: string) => void dispatchEvent(new CustomEvent('huntagents:copied', { detail: text }));
export async function copyText(text: string) {
  try {
    if (!navigator.clipboard?.writeText) throw new Error('No clipboard');
    await navigator.clipboard.writeText(text);
  } catch {
    legacyCopy(text);
    tell(text);
  }
}
/** Give the copy buttons of the component library the same fallback. */
export function patchClipboard() {
  const c = navigator.clipboard, write = c?.writeText?.bind(c);
  const writeText = async (text: string) => {
    try {
      if (!write) throw new Error('No clipboard');
      await write(text);
    } catch {
      legacyCopy(text);
    }
    tell(text);
  };
  try {
    if (c) Object.defineProperty(c, 'writeText', { value: writeText, configurable: true });
    else Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
  } catch {}
}
export function download(name: string, text: string | Uint8Array<ArrayBuffer>, type: string) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type }));
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
