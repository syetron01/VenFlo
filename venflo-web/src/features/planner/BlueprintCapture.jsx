import { useEffect, useState } from 'react';
import { blueprintApi } from '../../api/endpoints';
import { CaptureImg } from './captureUi';

export default function BlueprintCapture({ projectId, initialDraft, onDraft, onReview }) {
  const [draft,setDraft]=useState(initialDraft || {revision:0});
  const [busy,setBusy]=useState('');
  const [error,setError]=useState('');
  const [preview,setPreview]=useState(null);
  const [elapsed,setElapsed]=useState(0);
  const [uploadKind,setUploadKind]=useState(initialDraft?.source_kind||'flat');
  const [corners,setCorners]=useState([null,null,null,null]);
  const [sheetWidth,setSheetWidth]=useState('');
  const [sheetHeight,setSheetHeight]=useState('');
  const isBusy=Boolean(busy);
  const isPhoto=draft.source_kind==='photo';
  const cornerNames=['top-left','top-right','bottom-right','bottom-left'];
  const cornersComplete=corners.every(point=>point?.length===2&&point.every(Number.isFinite));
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
    setCorners([null,null,null,null]);
    setBusy('Uploading blueprint…');setError('');
    try {
      const next=await blueprintApi.upload(projectId,file,draft.revision,uploadKind);
      setDraft(next);onDraft(next);
      if(uploadKind==='flat')await generate(next);
    } catch(e){setError(e.message || 'Could not analyze this blueprint. Please try again.');}
    finally{setBusy('');event.target.value='';}
  }
  async function retry() {
    setError('');
    try{await generate(draft);}catch(e){setError(e.message || 'Could not analyze this blueprint. Please try again.');}
    finally{setBusy('');}
  }
  function markCorner(event) {
    const image=event.currentTarget.parentElement.querySelector('img');
    if(!image||!draft.width||!draft.height)return;
    const rect=image.getBoundingClientRect();
    const scale=Math.min(rect.width/draft.width,rect.height/draft.height);
    const left=rect.left+(rect.width-draft.width*scale)/2;
    const top=rect.top+(rect.height-draft.height*scale)/2;
    const x=Math.max(0,Math.min(draft.width,(event.clientX-left)/scale));
    const y=Math.max(0,Math.min(draft.height,(event.clientY-top)/scale));
    setCorners(current=>{const next=current.every(point=>point?.every(Number.isFinite))?[null,null,null,null]:[...current];next[next.findIndex(point=>!point||point.some(value=>value==null))]=[Math.round(x),Math.round(y)];return next;});
  }
  function editCorner(index,axis,value) {
    setCorners(current=>current.map((point,i)=>i===index?{
      0:[value===''?null:Number(value),point?.[1]??null],1:[point?.[0]??null,value===''?null:Number(value)]
    }[axis]:point));
  }
  async function straightenAndAnalyze() {
    const width=Number(sheetWidth),height=Number(sheetHeight);
    if(!cornersComplete||!Number.isFinite(width)||!Number.isFinite(height)||width<=0||height<=0){
      setError('Mark all four sheet corners and enter its width and height before analyzing.');return;
    }
    setBusy('Straightening photographed sheet…');setError('');
    try {
      const prepared=await blueprintApi.prepare(projectId,{revision:draft.revision,corners,aspect:width/height});
      setDraft(prepared);onDraft(prepared);setPreview(null);
      await generate(prepared);
    }catch(e){setError(e.message||'Could not straighten this photo. Check the corners and sheet ratio.');}
    finally{setBusy('');}
  }
  return <section aria-label="Blueprint capture" aria-busy={isBusy} className="text-venflo-text">
    <h2 className="text-xl font-bold text-venflo-blue">Upload a blueprint</h2>
    <p className="mt-2 text-sm leading-relaxed text-venflo-text-soft">Gemini will identify the walls, doors, windows, rooms and other structural features in your blueprint photo and make them editable in the Layout Editor.</p>
    <div className="mt-3 flex flex-wrap gap-2 text-xs text-venflo-text-soft" aria-label="Detected blueprint elements">
      <span className="rounded-full border border-venflo-border bg-white px-3 py-1 font-medium text-venflo-text">Walls &amp; partitions</span>
      <span className="rounded-full border border-venflo-border bg-white px-3 py-1 font-medium text-venflo-text">Doors &amp; exits</span>
      <span className="rounded-full border border-venflo-border bg-white px-3 py-1 font-medium text-venflo-text">Windows &amp; passages</span>
      <span className="rounded-full border border-venflo-border bg-white px-3 py-1 font-medium text-venflo-text">Rooms, columns, stages &amp; ramps</span>
    </div>
    <fieldset className="mt-5 flex flex-wrap gap-4 text-sm" disabled={isBusy}>
      <legend className="mb-2 text-xs font-bold uppercase tracking-[0.05em] text-venflo-text-soft">Source type for the next upload</legend>
      <label className="flex items-center gap-2"><input type="radio" name="blueprint-source-kind" value="flat" checked={uploadKind==='flat'} onChange={()=>setUploadKind('flat')} className="accent-venflo-blue"/> Digital image or scan</label>
      <label className="flex items-center gap-2"><input type="radio" name="blueprint-source-kind" value="photo" checked={uploadKind==='photo'} onChange={()=>setUploadKind('photo')} className="accent-venflo-blue"/> Photo of a sheet</label>
    </fieldset>
    <label className={`mt-5 max-w-2xl flex min-h-40 flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-venflo-border bg-white p-6 text-center ${busy?'hidden':'cursor-pointer hover:border-venflo-blue'}`}>
      <span className="text-sm font-semibold text-venflo-blue">{draft.image_url?'Choose another blueprint image':'Choose blueprint image'}</span>
      <span className="text-xs text-venflo-text-soft">JPEG, PNG or WebP · up to 12 MB</span>
      <input aria-label="Upload blueprint image" type="file" accept="image/jpeg,image/png,image/webp" disabled={!!busy} onChange={upload} className="sr-only"/>
    </label>
    {(preview||draft.image_url)&&<div className="relative isolate mt-5 h-[clamp(320px,50vh,520px)] overflow-hidden rounded-xl border border-venflo-border bg-white">
      {isPhoto&&!draft.rectified&&!isBusy?<div className="relative h-full w-full">
        {preview?<img src={preview} alt="Uploaded blueprint" className="h-full w-full object-contain"/>
          :<CaptureImg url={draft.image_url} alt="Uploaded blueprint" className="h-full w-full object-contain"/>}
        <button type="button" aria-label={`Mark ${cornerNames[corners.findIndex(point=>!point||point.some(value=>value==null))]||'top-left'} sheet corner`}
          onClick={markCorner} className="absolute inset-0 w-full cursor-crosshair focus-visible:outline focus-visible:outline-2 focus-visible:outline-venflo-blue"/>
        <svg className="pointer-events-none absolute inset-0 h-full w-full" viewBox={`0 0 ${draft.width} ${draft.height}`} preserveAspectRatio="xMidYMid meet" aria-hidden="true">
          {corners.map((point,index)=>point?.every(Number.isFinite)?<g key={index}><circle cx={point[0]} cy={point[1]} r={Math.max(draft.width,draft.height)*.012} fill="#0C9DAB" stroke="white" strokeWidth="3"/><text x={point[0]+12} y={point[1]-12} fill="#0B5D68" fontWeight="bold" fontSize="22">{index+1}</text></g>:null)}
        </svg>
      </div>:preview?<img src={preview} alt="Uploaded blueprint" className="h-full w-full object-contain"/>
        :<CaptureImg url={draft.image_url} alt="Uploaded blueprint" className="h-full w-full object-contain"/>}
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
    {isPhoto&&!draft.rectified&&!isBusy&&draft.image_url&&<div className="mt-4 rounded-xl border border-venflo-border bg-white p-4">
      <h3 className="text-sm font-bold">Straighten the photographed sheet</h3>
      <p className="mt-1 text-xs text-venflo-text-soft">Mark the paper corners clockwise, starting at the top left. Enter the paper width and height in the same unit; these set the sheet shape, not the venue scale.</p>
      <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
        {cornerNames.map((name,index)=><div key={name} className="rounded-lg border border-venflo-border p-2 text-xs">
          <div className="mb-1 font-semibold capitalize">{index+1}. {name.replace('-',' ')}</div>
          <div className="flex gap-2"><label>X <input aria-label={`${name} X`} type="number" min="0" max={draft.width} value={corners[index]?.[0]??''} onChange={event=>editCorner(index,0,event.target.value)} className="ml-1 w-16 rounded border border-venflo-border p-1"/></label>
            <label>Y <input aria-label={`${name} Y`} type="number" min="0" max={draft.height} value={corners[index]?.[1]??''} onChange={event=>editCorner(index,1,event.target.value)} className="ml-1 w-16 rounded border border-venflo-border p-1"/></label></div>
        </div>)}
      </div>
      <div className="mt-3 flex flex-wrap items-end gap-3 text-xs">
        <label>Sheet width <input type="number" min="1" step="any" value={sheetWidth} onChange={event=>setSheetWidth(event.target.value)} className="ml-1 w-24 rounded border border-venflo-border p-2"/></label>
        <label>Sheet height <input type="number" min="1" step="any" value={sheetHeight} onChange={event=>setSheetHeight(event.target.value)} className="ml-1 w-24 rounded border border-venflo-border p-2"/></label>
        <button type="button" onClick={straightenAndAnalyze} disabled={!cornersComplete||!sheetWidth||!sheetHeight}
          className="rounded-lg bg-venflo-blue px-4 py-2 text-xs font-bold text-white disabled:opacity-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-venflo-blue">Straighten and analyze</button>
      </div>
    </div>}
    {error&&<div role="alert" className="mt-4 text-sm text-venflo-red"><p>{error}</p>
      {draft.image_url&&(!isPhoto||draft.rectified)&&<button onClick={retry} disabled={!!busy} className="mt-3 rounded-lg border border-venflo-border bg-white px-4 py-2 text-sm font-semibold text-venflo-blue">Retry analysis</button>}</div>}
    {draft.geometry&&!busy&&<button onClick={onReview} className="mt-4 rounded-lg bg-venflo-blue px-4 py-2.5 text-sm font-semibold text-white">Review generated floor plan</button>}
  </section>;
}
