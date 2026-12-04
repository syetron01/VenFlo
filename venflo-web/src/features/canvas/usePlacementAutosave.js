import{useEffect,useMemo,useRef,useState}from'react';
import{canvasApi}from'../../api/endpoints';
import{subscribeNetworkStatus}from'../../api/client';
import{createPlacementAutosave}from'./placementAutosave';

export default function usePlacementAutosave(projectId,beforeWrite){
  const before=useRef(beforeWrite);before.current=beforeWrite;
  const activeProject=useRef(projectId);activeProject.current=projectId;
  const mounted=useRef(false),[status,setStatus]=useState({pending:false,error:null});
  const queue=useMemo(()=>createPlacementAutosave({
    write:(id,updates)=>canvasApi.updatePlacement(projectId,id,updates),beforeWrite:()=>before.current?.(),
    onChange:next=>{if(mounted.current&&activeProject.current===projectId)setStatus(old=>old.pending===next.pending&&old.error===next.error?old:next);},
  }),[projectId]);
  useEffect(()=>{mounted.current=true;setStatus({pending:queue.pending,error:null});return()=>{mounted.current=false;queue.flush().catch(()=>{});};},[queue]);
  useEffect(()=>subscribeNetworkStatus((offline)=>{if(!offline&&queue.pending){queue.flush().catch(()=>{});}}),[queue]);
  return {queue,...status};
}
