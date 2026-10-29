export default function EditorLoadingScreen({projectName,phase,error,onRetry}) {
  return <div className="absolute inset-0 z-50 flex items-center justify-center bg-white/85 px-6 backdrop-blur-[6px]">
    <div role={error?'alert':'status'} aria-live="polite" className="w-full max-w-sm text-center">
      {error?<svg className="mx-auto mb-5 text-venflo-red" width="40" height="40" viewBox="0 0 40 40" fill="none" aria-hidden="true"><circle cx="20" cy="20" r="16" stroke="currentColor" strokeWidth="2"/><path d="M20 11v12m0 6h.01" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round"/></svg>
        :<div className="mx-auto mb-5 h-10 w-10 rounded-full border-[3px] border-venflo-blue/15 border-t-venflo-blue motion-safe:animate-spin" aria-hidden="true"/>}
      <p className="text-lg font-bold text-venflo-blue">{error?'Couldn’t open the layout':'Opening your layout'}</p>
      {projectName&&<p className="mt-2 truncate text-sm font-semibold text-venflo-text" title={projectName}>{projectName}</p>}
      <p className={`mt-2 text-xs leading-relaxed ${error?'text-venflo-red':'text-venflo-text-soft'}`}>{error||phase}</p>
      {error?<button type="button" onClick={onRetry} className="mt-5 rounded-lg border border-venflo-border bg-white px-4 py-2 text-xs font-semibold text-venflo-text hover:bg-venflo-navy-tint focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-venflo-blue">Retry loading</button>
        :<div role="progressbar" aria-label="Layout loading progress" aria-valuetext={phase} className="mt-5 h-1.5 w-full overflow-hidden rounded-full bg-venflo-blue/10"><div className="simulation-progress-track h-full w-1/3 rounded-full bg-venflo-blue"/></div>}
    </div>
  </div>;
}
