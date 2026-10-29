import { useEffect, useState } from 'react';
import { blueprintApi } from '../../api/endpoints';
import { CaptureImg } from './captureUi';

export default function BlueprintCapture({ projectId, initialDraft, onDraft, onReview }) {
  const [draft,setDraft]=useState(initialDraft || {revision:0});
  const [busy,setBusy]=useState('');
  const [error,setError]=useState('');
  const [preview,setPreview]=useState(null);
  const [elapsed,setElapsed]=useState(0);
  const isBusy=Boolean(busy);
  useEffect(()=>()=>{if(preview)URL.revokeObjectURL(preview);},[preview]);
  useEffect(()=>{
    if(!isBusy)return undefined;
    const started=Date.now();setElapsed(0);
    const timer=setInterval(()=>setElapsed(Math.floor((Date.now()-started)/1000)),1000);
    return ()=>clearInterval(timer);
  },[isBusy]);
  async function generate(current) {
    setBusy('Gemini is analyzing your blueprint…');
    const next=await blueprintApi.generate(projectId,current.revision);
    setDraft(next);onDraft(next);onReview();
  }
  async function upload(event) {
    const file=event.target.files?.[0];if(!file)return;
    setPreview(URL.createObjectURL(file));
    setDraft({revision:draft.revision});
    setBusy('Uploading blueprint…');setError('');
    try {
      const next=await blueprintApi.upload(projectId,file,draft.revision,'flat');
      setDraft(next);onDraft(next);
      await generate(next);
    } catch(e){setError(e.message || 'Could not analyze this blueprint. Please try again.');}
    finally{setBusy('');event.target.value='';}
  }
  async function retry() {
    setError('');
    try{await generate(draft);}catch(e){setError(e.message || 'Could not analyze this blueprint. Please try again.');}
    finally{setBusy('');}
  }
  return <section aria-label="Blueprint capture" aria-busy={isBusy} className="text-venflo-text">
    <h2 className="text-xl font-bold text-venflo-blue">Upload a blueprint</h2>
    <p className="mt-2 text-sm leading-relaxed text-venflo-text-soft">Gemini will turn your blueprint or floor-plan image into an editable draft and take you to review.</p>
    <label className={`mt-5 max-w-2xl flex min-h-40 flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-venflo-border bg-white p-6 text-center ${busy?'hidden':'cursor-pointer hover:border-venflo-blue'}`}>
      <span className="text-sm font-semibold text-venflo-blue">{draft.image_url?'Choose another blueprint image':'Choose blueprint image'}</span>
      <span className="text-xs text-venflo-text-soft">JPEG, PNG or WebP · up to 12 MB</span>
      <input aria-label="Upload blueprint image" type="file" accept="image/jpeg,image/png,image/webp" disabled={!!busy} onChange={upload} className="sr-only"/>
    </label>
    {(preview||draft.image_url)&&<div className="relative isolate mt-5 h-[clamp(320px,50vh,520px)] overflow-hidden rounded-xl border border-venflo-border bg-white">
      {preview?<img src={preview} alt="Uploaded blueprint" className="h-full w-full object-contain"/>
        :<CaptureImg url={draft.image_url} className="h-full w-full object-contain"/>}
      {isBusy&&<div className="absolute inset-0 z-20 flex items-center justify-center bg-white/70 px-6 backdrop-blur-[6px]">
        <div role="status" aria-live="polite" className="w-full max-w-sm text-center">
          <div aria-hidden="true" className="mx-auto mb-5 h-10 w-10 rounded-full border-[3px] border-venflo-blue/15 border-t-venflo-blue motion-safe:animate-spin"/>
          <p className="text-lg font-bold text-venflo-blue">Preparing your floor plan</p>
          <p className="mt-2 text-sm font-semibold text-venflo-text">{busy}</p>
          <p className="mt-2 text-xs leading-relaxed text-venflo-text-soft">Your floor plan will open in Review when it’s ready.</p>
          <div role="progressbar" aria-label="Blueprint analysis progress" aria-valuetext={busy}
            className="mt-5 h-1.5 w-full overflow-hidden rounded-full bg-venflo-blue/10">
            <div className="simulation-progress-track h-full w-1/3 rounded-full bg-venflo-blue"/>
          </div>
          <p className="mt-3 text-[11px] text-venflo-text-soft" aria-live="off">{elapsed}s elapsed</p>
        </div>
      </div>}
    </div>}
    {error&&<div role="alert" className="mt-4 text-sm text-venflo-red"><p>{error}</p>
      {draft.image_url&&<button onClick={retry} disabled={!!busy} className="mt-3 rounded-lg border border-venflo-border bg-white px-4 py-2 text-sm font-semibold text-venflo-blue">Retry analysis</button>}</div>}
    {draft.geometry&&!busy&&<button onClick={onReview} className="mt-4 rounded-lg bg-venflo-blue px-4 py-2.5 text-sm font-semibold text-white">Review generated floor plan</button>}
  </section>;
}
