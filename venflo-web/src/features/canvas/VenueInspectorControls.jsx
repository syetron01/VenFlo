const inputClass='mt-1 w-full rounded-md border border-venflo-border bg-white px-2 py-1.5 text-xs text-venflo-text outline-none focus:ring-2 focus:ring-venflo-blue';
export function Field({label,value,onChange,type='number',step=.1,min,disabled=false,children}) {
  return <label className="block text-[11px] font-semibold text-venflo-text-soft">{label}{children?<select className={inputClass} disabled={disabled} value={value??''} onChange={e=>onChange(e.target.value)}>{children}</select>:<input className={inputClass} disabled={disabled} type={type} value={value??''} step={step} min={min} onChange={e=>onChange(type==='number'?Number(e.target.value):e.target.value)}/>}</label>;
}
export const Toggle=({label,value,onChange})=><label className="flex items-center gap-2 text-xs text-venflo-text"><input type="checkbox" checked={Boolean(value)} onChange={e=>onChange(e.target.checked)}/>{label}</label>;
export const Button=({children,...props})=><button type="button" {...props} className={`rounded-md border border-venflo-border px-2.5 py-1.5 text-xs font-semibold hover:bg-venflo-navy-tint disabled:opacity-40 ${props.className||''}`}>{children}</button>;

export function RoomIcon({shape}){
  const paths={square:'M4 4H28V25H4Z',l:'M4 4H14V16H28V26H4Z',u:'M4 4H11V19H21V4H28V26H4Z',t:'M3 4H29V12H20V26H12V12H3Z'};
  return <svg width="30" height="28" viewBox="0 0 32 30" fill="none" aria-hidden="true"><path d={paths[shape]} fill="currentColor" fillOpacity=".07" stroke="currentColor" strokeWidth="2.5" strokeLinejoin="miter"/></svg>;
}
