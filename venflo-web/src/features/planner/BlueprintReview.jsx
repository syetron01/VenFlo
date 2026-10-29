import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useDispatch } from 'react-redux';
import { blueprintApi, captureApi } from '../../api/endpoints';
import { fetchProjects } from '../../store/projectSlice';
import LayoutPreview from '../canvas/LayoutPreview';
import { CaptureImg } from './captureUi';

export default function BlueprintReview({ projectId }) {
  const navigate=useNavigate();
  const dispatch=useDispatch();
  const [draft,setDraft]=useState(null);
  const [loading,setLoading]=useState(true);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  useEffect(()=>{
    let cancelled=false;
    captureApi.get(projectId).then(capture=>{
      if(cancelled)return;
      if(capture.input_kind!=='blueprint'||!capture.blueprint?.geometry)throw new Error('Upload and analyze a blueprint before reviewing it.');
      setDraft(capture.blueprint);
    }).catch(e=>!cancelled&&setError(e.message)).finally(()=>!cancelled&&setLoading(false));
    return ()=>{cancelled=true;};
  },[projectId]);
  async function approve() {
    setBusy(true);setError('');
    try {
      await blueprintApi.apply(projectId,draft.revision,true);
      await dispatch(fetchProjects()).unwrap();
      navigate(`/planner/projects/${projectId}/editor`);
    } catch(e){setError(e.message || 'Could not approve this floor plan. Please try again.');setBusy(false);}
  }
  const geometry=draft?.geometry;
  return <section className="space-y-5 text-venflo-text">
    <div className="flex flex-wrap items-start justify-between gap-4">
      <div><Link to={`/planner/projects/${projectId}/upload`} className="text-sm text-venflo-blue hover:underline">Back to Capture</Link>
        <h1 className="mt-2 text-xl font-bold">Review your floor plan</h1>
        <p className="mt-1 text-sm text-venflo-text-soft">Check Gemini’s draft, then approve it to continue editing.</p></div>
      <button disabled={loading||busy||!geometry} onClick={approve}
        className="rounded-lg bg-venflo-blue px-5 py-2.5 text-sm font-bold text-white hover:bg-venflo-blue-light disabled:opacity-50">
        {busy?'Opening Layout Editor…':'Continue to Layout Editor'}</button>
    </div>
    {loading&&<p role="status" className="text-sm">Loading your floor plan…</p>}
    {error&&<p role="alert" className="rounded-lg border border-venflo-red/25 bg-venflo-red-tint p-3 text-sm text-venflo-red">{error}</p>}
    {geometry&&<>
      <div className="overflow-hidden rounded-xl border border-venflo-border bg-white">
        <LayoutPreview venue={geometry} maxHeight={500}/>
      </div>
      <p className="text-sm">{geometry.width} × {geometry.height} m · {geometry.boundary?.architecture?`${geometry.boundary.architecture.spaces.length} named spaces · ${geometry.boundary.architecture.openings.length} openings · ${geometry.boundary.architecture.features.length} fixed features`:`${geometry.doors.length} doors · ${geometry.columns.length} columns · ${geometry.partitions.length} partitions`}
        {draft.usable_area_m2!=null&&<> · {draft.usable_area_m2} m² available floor</>}</p>
      <p className="text-sm text-venflo-text-soft">{draft.scale_basis==='estimated'
        ? 'Dimensions are estimated by Gemini. Check them against the venue and adjust them in the Layout Editor.'
        : draft.scale_basis==='drawing_dimensions'?'Dimensions were read from the drawing. Check the generated outline and openings before continuing.'
          :'Review the generated outline, dimensions and openings before continuing.'}</p>
      {!!draft.issues?.length&&<ul className="list-disc space-y-1 pl-5 text-sm text-venflo-text-soft">{draft.issues.map((note,index)=><li key={index}>{note}</li>)}</ul>}
      <details className="border-t border-venflo-border pt-4"><summary className="cursor-pointer text-sm font-semibold text-venflo-blue">View original blueprint</summary>
        <div className="mt-3 max-w-3xl"><CaptureImg url={draft.original_url||draft.image_url} className="max-h-[480px] w-full object-contain"/></div></details>
    </>}
  </section>;
}
