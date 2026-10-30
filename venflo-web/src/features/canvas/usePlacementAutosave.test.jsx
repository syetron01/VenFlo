import{act,renderHook,waitFor}from'@testing-library/react';
import{beforeEach,expect,it,vi}from'vitest';
import{canvasApi}from'../../api/endpoints';
import usePlacementAutosave from'./usePlacementAutosave';
vi.mock('../../api/endpoints',()=>({canvasApi:{updatePlacement:vi.fn()}}));
beforeEach(()=>{vi.clearAllMocks();canvasApi.updatePlacement.mockResolvedValue({});});
it('flushes the last unsaved edit on unmount using its project and placement IDs',async()=>{
  const before=vi.fn().mockResolvedValue(true),view=renderHook(()=>usePlacementAutosave(14,before));
  act(()=>view.result.current.queue.enqueue(11,{AsstP_X:2},{AsstP_X:1}));view.unmount();
  await waitFor(()=>expect(canvasApi.updatePlacement).toHaveBeenCalledExactlyOnceWith(14,11,{AsstP_X:2}));expect(before).toHaveBeenCalledOnce();
});
it('does not apply an old project save error to the newly opened project',async()=>{
  let reject;
  canvasApi.updatePlacement.mockImplementationOnce(()=>new Promise((resolve,fail)=>{reject=fail;}));
  const view=renderHook(({id})=>usePlacementAutosave(id,async()=>{}),{initialProps:{id:14}});
  act(()=>view.result.current.queue.enqueue(11,{AsstP_X:2},{AsstP_X:1}));
  view.rerender({id:15});await waitFor(()=>expect(canvasApi.updatePlacement).toHaveBeenCalledOnce());
  await act(async()=>reject(new Error('Old project offline')));
  expect(view.result.current.error).toBeNull();expect(view.result.current.pending).toBe(false);
});
