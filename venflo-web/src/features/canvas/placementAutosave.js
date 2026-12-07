// Latest values per placement, one inactivity window, and ordered network writes.
// Acknowledgements never replay coordinates into Redux: the local edit is newer.
export function createPlacementAutosave({write,beforeWrite=async()=>{},delay=1000,onChange=()=>{}}){
  const pending=new Map(),saved=new Map(),inflight=new Map(),cancelled=new Set();
  let timer=null,running=null,error=null,lastEdit=0,drain=false;
  const publish=()=>onChange({pending:pending.size>0||inflight.size>0,error});
  const cancelTimer=()=>{if(timer!==null)clearTimeout(timer);timer=null;};
  const seed=(id,row)=>{if(!saved.has(id))saved.set(id,{...row});};
  const schedule=()=>{cancelTimer();if(pending.size)timer=setTimeout(()=>{timer=null;flush(false).catch(()=>{});},Math.max(0,delay-(Date.now()-lastEdit)));};
  const sameVal=(a,b)=>Object.is(a,b)||(Boolean(a&&b)&&typeof a==='object'&&typeof b==='object'&&JSON.stringify(a)===JSON.stringify(b));
  const enqueue=(id,updates,row={})=>{
    cancelled.delete(id);seed(id,row);const next={...pending.get(id),...updates},baseline={...saved.get(id),...inflight.get(id)};
    for(const key of Object.keys(next))if(sameVal(next[key],baseline[key]))delete next[key];
    if(Object.keys(next).length)pending.set(id,next);else pending.delete(id);
    error=null;lastEdit=Date.now();schedule();publish();
  };
  const flush=(force=true)=>{
    if(force)drain=true;cancelTimer();if(running)return running;if(!pending.size){drain=false;return Promise.resolve();}
    running=(async()=>{
      await beforeWrite();
      while(pending.size){
        if(!drain&&Date.now()-lastEdit<delay)break;
        const batch=[...pending];pending.clear();batch.forEach(([id,patch])=>inflight.set(id,patch));publish();
        const failures=[];
        // Bound concurrency when moving a room containing many assets.
        let index=0;
        await Promise.all(Array.from({length:Math.min(4,batch.length)},async()=>{
          while(index<batch.length){const[id,patch]=batch[index++];
            try{await write(id,patch);saved.set(id,{...saved.get(id),...patch});}
            catch(e){if(!cancelled.has(id)){pending.set(id,{...patch,...pending.get(id)});failures.push(e);}}
            finally{inflight.delete(id);}
          }
        }));
        if(failures.length)throw failures[0];
      }
      error=null;
    })().catch(e=>{error=e?.message||String(e);throw e;}).finally(()=>{running=null;drain=false;if(pending.size&&!error)schedule();publish();});
    publish();return running;
  };
  return {enqueue,flush,seed,cancel(id){cancelled.add(id);pending.delete(id);if(!pending.size)cancelTimer();publish();},
    clear(){inflight.forEach((_,id)=>cancelled.add(id));pending.clear();cancelTimer();publish();},wait:()=>running||Promise.resolve(),
    get pending(){return pending.size>0||inflight.size>0;}};
}
