import { useEffect, useMemo, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { fetchAssets, fetchVenueTypes } from '../../store/assetSlice';
import { fetchPlacementsAsync, fetchProjects } from '../../store/projectSlice';
import { preloadArtwork } from '../../utils/assetArtwork';
import { isProjectLoaded, markProjectLoaded, clearProjectCache } from './editorCache';

const EMPTY=[];
export default function useEditorLoading(projectId,project,placements) {
  const dispatch=useDispatch();
  const catalog=useSelector(state=>state.assets),projects=useSelector(state=>state.projects);
  const projectKey=project?.Proj_ID;
  const isCached = isProjectLoaded(projectId) && Boolean(project);

  const [request,setRequest]=useState(()=>({
    id: isCached ? projectId : null,
    status: isCached ? 'succeeded' : 'loading',
    error: null,
  }));
  const [attempt,setAttempt]=useState(0);
  const [artwork,setArtwork]=useState(()=>({
    id: isCached ? projectId : null,
    assets: null,
    ready: isCached,
  }));

  const [prevId, setPrevId] = useState(projectId);
  if (prevId !== projectId) {
    setPrevId(projectId);
    const nextCached = isProjectLoaded(projectId) && Boolean(project);
    setRequest({
      id: nextCached ? projectId : null,
      status: nextCached ? 'succeeded' : 'loading',
      error: null,
    });
    setArtwork({
      id: nextCached ? projectId : null,
      assets: null,
      ready: nextCached,
    });
  }

  const assetsReady=catalog.assetLoadStatus?catalog.assetLoadStatus==='succeeded':catalog.assets.length>0||catalog.status==='succeeded';
  const needsVenue=Boolean(project?.Proj_VenueTypeID);
  const venueReady=!needsVenue||(catalog.venueLoadStatus?catalog.venueLoadStatus==='succeeded':catalog.venueTypes.some(v=>String(v.VenuT_ID)===String(project.Proj_VenueTypeID)));
  const placementsReady=request.id===projectId&&request.status==='succeeded';
  const placedIds=[...new Set(placements.map(p=>String(p.AsstP_AssetID??p.Asset_ID)))].sort().join(',');
  const availableIds=useMemo(()=>new Set(catalog.assets.map(a=>String(a.Asset_ID))),[catalog.assets]);
  const placedAssets=useMemo(()=>{
    if(!assetsReady||!placementsReady)return EMPTY;
    const ids=new Set(placedIds.split(','));
    return catalog.assets.filter(asset=>ids.has(String(asset.Asset_ID)));
  },[catalog.assets,placedIds,assetsReady,placementsReady]);
  const missingAssets=assetsReady&&placementsReady&&placements.some(p=>!availableIds.has(String(p.AsstP_AssetID??p.Asset_ID)));

  useEffect(()=>{
    if(catalog.assetLoadStatus==='idle'||!catalog.assetLoadStatus&&!assetsReady)dispatch(fetchAssets());
    if(needsVenue&&(catalog.venueLoadStatus==='idle'||!catalog.venueLoadStatus&&!venueReady))dispatch(fetchVenueTypes());
  },[dispatch,catalog.assetLoadStatus,catalog.venueLoadStatus,assetsReady,needsVenue,venueReady]);
  useEffect(()=>{
    if(!projectKey)return;
    let current=true;
    const cached = attempt === 0 && isProjectLoaded(projectId);
    if(!cached){
      setRequest({id:projectId,status:'loading',error:null});
    }
    dispatch(fetchPlacementsAsync(Number(projectId))).unwrap().then(()=>{
      if(current){
        markProjectLoaded(projectId);
        setRequest({id:projectId,status:'succeeded',error:null});
      }
    }).catch(error=>{
      if(current&&!cached){
        setRequest({id:projectId,status:'failed',error:String(error||'Could not load placed assets.')});
      }
    });
    return()=>{current=false;};
  },[dispatch,projectId,projectKey,attempt]);
  useEffect(()=>{
    if(!assetsReady||!placementsReady||missingAssets)return;
    let current=true;
    const finish=()=>{
      if(current){
        markProjectLoaded(projectId);
        setArtwork({id:projectId,assets:placedAssets,ready:true});
      }
    };
    // Broken images use AssetSprite's footprint fallback. A stalled image
    // must not prevent opening the project indefinitely.
    const timer=setTimeout(finish,15000);
    const settled=()=>{clearTimeout(timer);finish();};
    preloadArtwork(placedAssets).then(settled,settled);
    return()=>{current=false;clearTimeout(timer);};
  },[projectId,placedAssets,assetsReady,placementsReady,missingAssets]);

  const projectPending=!project&&(projects.status==='idle'||projects.status==='loading');
  const error=!project?(projects.status==='failed'?projects.error||'Could not load the project.':null)
    :catalog.assetLoadStatus==='failed'?catalog.assetLoadError||'Could not load the asset library.'
    :needsVenue&&catalog.venueLoadStatus==='failed'?catalog.venueLoadError||'Could not load the venue.'
    :request.id===projectId&&request.status==='failed'?request.error
    :missingAssets?'Some placed assets could not be found in the asset library. Reload to try again.':null;
  // Once opened, normal placement edits and new drops do not cover the canvas
  // again; their artwork continues loading through the shared image cache.
  const artworkReady=artwork.id===projectId&&artwork.ready;
  const pending=projectPending||Boolean(project&&(!assetsReady||!venueReady||!placementsReady||!artworkReady));
  const phase=projectPending?'Loading project details…':!assetsReady?'Loading the asset library…':!venueReady?'Loading the venue…':!placementsReady?'Loading placed assets…':'Preparing asset artwork…';
  const retry=()=>{
    clearProjectCache(projectId);
    setArtwork({id:null,assets:null,ready:false});
    if(!project)dispatch(fetchProjects());
    if(catalog.assetLoadStatus==='failed'||missingAssets)dispatch(fetchAssets());
    if(needsVenue&&catalog.venueLoadStatus==='failed')dispatch(fetchVenueTypes());
    setRequest({id:projectId,status:'loading',error:null});setAttempt(n=>n+1);
  };
  return {pending:pending&&!error,error,blocked:pending||Boolean(error),phase,retry};
}
