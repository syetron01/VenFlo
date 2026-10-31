import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useDispatch } from 'react-redux';
import { blueprintApi, captureApi } from '../../api/endpoints';
import { fetchProjects } from '../../store/projectSlice';
import { clearProjectCache, setCachedEditorTab } from '../canvas/editorCache';
import { CaptureImg } from './captureUi';
import BlueprintSourceCompare from './BlueprintSourceCompare';
import BlueprintDraftEditor from './BlueprintDraftEditor';
import BlueprintSourceLabels from './BlueprintSourceLabels';

export default function BlueprintReview({ projectId }) {
  const navigate=useNavigate();
  const dispatch=useDispatch();
  const [draft,setDraft]=useState(null);
  const [loading,setLoading]=useState(true);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [confirmed,setConfirmed]=useState(false);
  const [editing,setEditing]=useState(false);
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
    if(!confirmed||draft?.quality?.status==='blocked')return;
    setBusy(true);setError('');
    try {
      await blueprintApi.apply(projectId,draft.revision,true,true);
      clearProjectCache(projectId);
      setCachedEditorTab(projectId,{rightTab:'venue',inspectorOpen:true,assetMode:'browse'});
      await dispatch(fetchProjects()).unwrap();
      navigate(`/planner/projects/${projectId}/editor`,{state:{tab:'venue',inspectorOpen:true,fromBlueprint:true}});
    } catch(e){setError(e.message || 'Could not approve this floor plan. Please try again.');setBusy(false);}
  }
  const geometry=draft?.geometry;
  const arch=geometry?.boundary?.architecture;
  const fp=geometry?.floorplan;
  const wallsList=arch?.walls ?? fp?.walls ?? [];
  const wallsCount=(arch || fp) ? wallsList.length : (geometry?.partitions ? (geometry.partitions.length + (geometry.boundary?.points?.length || 4)) : 0);
  const fixedWallsCount=wallsList.filter(w=>w.kind!=='movable').length;
  const movableWallsCount=wallsList.filter(w=>w.kind==='movable').length;
  const openingsList=arch?.openings?.filter(o=>!String(o.id).endsWith('-retracted')) ?? fp?.openings ?? [];
  const doorsCount=arch || fp ? openingsList.filter(o=>o.kind==='door').length : (geometry?.doors?.length || 0);
  const windowsCount=arch || fp ? openingsList.filter(o=>o.kind==='window').length : (geometry?.windows?.length || 0);
  const passagesCount=arch || fp ? openingsList.filter(o=>o.kind==='passage').length : 0;
  const spacesList=arch?.spaces ?? fp?.spaces ?? [];
  const featuresList=arch?.features ?? fp?.features ?? (geometry?.columns || []);
  const quality=draft?.quality;
  const blocked=quality?.status==='blocked';
  return <section className="space-y-5 text-venflo-text">
    <div className="flex flex-wrap items-start justify-between gap-4">
      <div><Link to={`/planner/projects/${projectId}/upload`} className="text-sm text-venflo-blue hover:underline">Back to Capture</Link>
        <h1 className="mt-2 text-xl font-bold">Review your floor plan</h1>
        <p className="mt-1 text-sm text-venflo-text-soft">Compare the draft with your source drawing. Correct missing rooms, walls and openings before using it for checks.</p></div>
      <button disabled={loading||busy||!geometry||blocked||!confirmed||editing} onClick={approve}
        className="rounded-lg bg-venflo-blue px-5 py-2.5 text-sm font-bold text-white hover:bg-venflo-blue-light disabled:opacity-50">
        {busy?'Opening Layout Editor…':'Continue to Layout Editor'}</button>
    </div>
    {loading&&<p role="status" className="text-sm">Loading your floor plan…</p>}
    {error&&<p role="alert" className="rounded-lg border border-venflo-red/25 bg-venflo-red-tint p-3 text-sm text-venflo-red">{error}</p>}
    {geometry&&<>
      <div className={`rounded-xl border px-4 py-3 ${blocked?'border-venflo-red/30 bg-venflo-red-tint':quality?.status==='ready'?'border-venflo-green/25 bg-venflo-green-tint':'border-[#E9DAB5] bg-venflo-accent-light'}`}>
        <h2 className="text-sm font-bold">{blocked?'Correct this draft before continuing':quality?.status==='ready'?'Source checks found no major mismatch':'Review the source before continuing'}</h2>
        <p className="mt-1 text-xs leading-relaxed">{quality?.source_room_count!=null?`${quality.source_room_count} source room label(s) checked against ${quality.generated_room_count} draft room(s).`:'This draft has no independent source-label check. Compare it carefully with the uploaded image.'}</p>
        {!!quality?.blockers?.length&&<ul className="mt-2 list-disc space-y-1 pl-5 text-xs leading-relaxed">{quality.blockers.map((item,index)=><li key={`${item.code}-${index}`}>{item.message}</li>)}</ul>}
        {!!quality?.warnings?.length&&<ul className="mt-2 list-disc space-y-1 pl-5 text-xs leading-relaxed">{quality.warnings.map((item,index)=><li key={`${item.code}-${index}`}>{item.message}</li>)}</ul>}
        {blocked&&<p className="mt-2 text-xs font-semibold">Correct the draft below, correct any falsely detected source labels, or upload a clearer image. Approval stays unavailable while mismatches remain.</p>}
      </div>
      <BlueprintSourceCompare draft={draft}/>
      <BlueprintSourceLabels key={draft.revision} projectId={projectId} draft={draft}
        onSaved={next=>{setDraft(next);setConfirmed(false);}}/>
      <div className="flex flex-wrap items-center gap-3">
        {fp&&<button type="button" onClick={()=>setEditing(current=>!current)}
          className="rounded-lg border border-venflo-blue px-4 py-2 text-sm font-semibold text-venflo-blue hover:bg-venflo-navy-tint focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-venflo-blue">
          {editing?'Close draft editor':'Correct draft'}</button>}
        <p className="text-xs text-venflo-text-soft">Changes here remain a draft until you approve the corrected plan.</p>
      </div>
      {editing&&fp&&<BlueprintDraftEditor projectId={projectId} sourceDraft={draft}
        onSaved={next=>{setDraft(next);setConfirmed(false);setEditing(false);}}
        onCancel={()=>setEditing(false)}/>}
      <p className="text-sm">{geometry.width} × {geometry.height} m · {geometry.boundary?.architecture?`${geometry.boundary.architecture.spaces.length} named spaces · ${geometry.boundary.architecture.openings.length} openings · ${geometry.boundary.architecture.features.length} fixed features`:`${geometry.doors.length} doors · ${geometry.columns.length} columns · ${geometry.partitions.length} partitions`}
        {draft.usable_area_m2!=null&&<> · {draft.usable_area_m2} m² available floor</>}</p>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-5" aria-label="Identified blueprint elements">
        <div className="rounded-lg border border-venflo-border bg-white p-3">
          <div className="text-[11px] font-semibold uppercase text-venflo-text-soft">Walls</div>
          <div className="mt-1 text-lg font-bold text-venflo-blue">{wallsCount}</div>
          <div className="text-xs text-venflo-text-soft">{wallsList.length ? `${fixedWallsCount} fixed · ${movableWallsCount} movable` : 'Perimeter & partitions'}</div>
        </div>
        <div className="rounded-lg border border-venflo-border bg-white p-3">
          <div className="text-[11px] font-semibold uppercase text-venflo-text-soft">Doors</div>
          <div className="mt-1 text-lg font-bold text-venflo-blue">{doorsCount}</div>
          <div className="text-xs text-venflo-text-soft">Entrances, exits &amp; interior</div>
        </div>
        <div className="rounded-lg border border-venflo-border bg-white p-3">
          <div className="text-[11px] font-semibold uppercase text-venflo-text-soft">Windows &amp; passages</div>
          <div className="mt-1 text-lg font-bold text-venflo-blue">{windowsCount + passagesCount}</div>
          <div className="text-xs text-venflo-text-soft">{windowsCount} windows · {passagesCount} passages</div>
        </div>
        <div className="rounded-lg border border-venflo-border bg-white p-3">
          <div className="text-[11px] font-semibold uppercase text-venflo-text-soft">Rooms / spaces</div>
          <div className="mt-1 text-lg font-bold text-venflo-blue">{spacesList.length || 1}</div>
          <div className="truncate text-xs text-venflo-text-soft">{spacesList.map(s=>s.name).join(', ') || 'Main Hall'}</div>
        </div>
        <div className="rounded-lg border border-venflo-border bg-white p-3">
          <div className="text-[11px] font-semibold uppercase text-venflo-text-soft">Other features</div>
          <div className="mt-1 text-lg font-bold text-venflo-blue">{featuresList.length}</div>
          <div className="truncate text-xs text-venflo-text-soft">{featuresList.length ? featuresList.map(f=>f.name||f.kind||'Column').join(', ') : 'Columns, stages, ramps'}</div>
        </div>
      </div>
      <p className="text-sm text-venflo-text-soft">{draft.scale_basis==='estimated'
        ? 'Dimensions are estimated by Gemini. Check them against the venue and adjust them in the Layout Editor.'
        : draft.scale_basis==='drawing_dimensions'?'Dimensions were read from the drawing. Check the generated outline and openings before continuing.'
          :'Review the generated outline, dimensions and openings before continuing.'}</p>
      {!!draft.issues?.length&&<ul className="list-disc space-y-1 pl-5 text-sm text-venflo-text-soft">{draft.issues.map((note,index)=><li key={index}>{note}</li>)}</ul>}
      <label className="flex items-start gap-3 rounded-xl border border-venflo-border bg-white p-4 text-sm leading-relaxed">
        <input type="checkbox" checked={confirmed} onChange={event=>setConfirmed(event.target.checked)} disabled={blocked||editing}
          className="mt-1 accent-venflo-blue focus-visible:outline focus-visible:outline-2 focus-visible:outline-venflo-blue"/>
        <span>I compared the draft with the source image and checked the walls, rooms, dimensions and opening roles. I understand this is a draft, not a verified venue plan.</span>
      </label>
      <details className="border-t border-venflo-border pt-4"><summary className="cursor-pointer text-sm font-semibold text-venflo-blue">View original blueprint</summary>
        <div className="mt-3 max-w-3xl"><CaptureImg url={draft.original_url||draft.image_url} className="max-h-[480px] w-full object-contain"/></div></details>
    </>}
  </section>;
}
