import { useState } from 'react';
import { Download } from 'lucide-react';
import { load } from '#pages';
import { download, tell } from '../copy';
import { site } from '../data';
import { forWindows } from '../lists/lists';
import { scriptKit, scripts, type ScriptFile } from '../lists/scripts';
import { zip } from '../lists/zip';
import { openPanel, PARAMS, useParamValues } from '../state';

/** Claude's viewer shows a page in a frame. It saves a .zip and refuses a .ps1. */
export const saveScript = (name: string, text: string) => {
  if (window.self === window.top) download(name, forWindows(text), 'text/plain');
  else download(name.replace(/ps1$/, 'zip'), zip({ [name]: forWindows(text) }), 'application/zip');
  tell(text);
};

const NEEDS = ['AD_ADMIN', 'AD_BREAKGLASS', 'RESPONDER_IP'];
/** Every script file of the playbook in one .zip, with the reader's values in it. */
export function ScriptKit() {
  const values = useParamValues();
  const [done, setDone] = useState<ScriptFile[]>();
  const save = async () => {
    const files = scripts(await Promise.all(site.pages.map((p) => load(p.id))), values);
    download('hunt-agents-scripts.zip', scriptKit(files), 'application/zip');
    setDone(files);
  };
  const missing = NEEDS.filter((k) => !values[k]);
  return (
    <div className="not-prose my-6 rounded-2xl border bg-fd-card p-4 sm:p-5">
      <button type="button" onClick={save} className="inline-flex h-11 cursor-pointer items-center gap-2 rounded-xl bg-signal px-4 font-semibold text-on-signal transition-transform active:scale-98"><Download aria-hidden className="size-4.5" />Download all scripts (.zip)</button>
      <p className="mt-3 text-[0.9375rem] leading-relaxed text-fd-muted-foreground">
        {missing.length ? <>Not filled in yet: {missing.map((k) => PARAMS.find((p) => p.k === k)!.label.toLowerCase()).join(', ')}. <button type="button" onClick={() => openPanel('params', missing[0])} className="cursor-pointer font-medium text-signal-ink underline underline-offset-4">Fill them in</button> first, and they are in the files.</> : 'Your parameters are filled in, so the scripts are ready for a practice run.'}
      </p>
      <p role="status" className="text-[0.9375rem] leading-relaxed">{done && <span className="mt-2 block">Saved {done.length} scripts, and a README that says what each one is for.</span>}</p>
    </div>
  );
}
