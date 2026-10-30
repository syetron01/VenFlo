import{afterEach,expect,it,vi}from'vitest';
import{createPlacementAutosave}from'./placementAutosave';
afterEach(()=>vi.useRealTimers());
it('merges move, size and label edits into one idle save and skips unchanged/reverted edits',async()=>{
  vi.useFakeTimers();const write=vi.fn().mockResolvedValue({}),queue=createPlacementAutosave({write});
  queue.enqueue(1,{x:0},{x:0});await vi.advanceTimersByTimeAsync(1200);expect(write).not.toHaveBeenCalled();
  queue.enqueue(1,{x:1},{x:0});queue.enqueue(1,{w:2});queue.enqueue(1,{x:3,label:'Hall'});
  await vi.advanceTimersByTimeAsync(999);expect(write).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(1);expect(write).toHaveBeenCalledExactlyOnceWith(1,{x:3,w:2,label:'Hall'});
  queue.enqueue(1,{x:4});queue.enqueue(1,{x:3});await vi.advanceTimersByTimeAsync(1200);expect(write).toHaveBeenCalledOnce();
});
it('serializes in-flight writes and preserves newer values including a return to the original coordinate',async()=>{
  const replies=[],write=vi.fn(()=>new Promise(resolve=>replies.push(resolve))),queue=createPlacementAutosave({write});
  queue.enqueue(1,{x:1},{x:0});const flush=queue.flush();await vi.waitFor(()=>expect(write).toHaveBeenCalledOnce());
  queue.enqueue(1,{x:0});replies.shift()();await vi.waitFor(()=>expect(write).toHaveBeenCalledTimes(2));
  expect(write.mock.calls[1]).toEqual([1,{x:0}]);replies.shift()();await flush;expect(queue.pending).toBe(false);
});
it('retains failed changes for explicit retry and flush waits for venue persistence first',async()=>{
  const order=[],write=vi.fn().mockRejectedValueOnce(new Error('Offline')).mockResolvedValue({});
  const queue=createPlacementAutosave({write,beforeWrite:async()=>order.push('venue')});queue.enqueue(1,{x:2},{x:0});
  await expect(queue.flush()).rejects.toThrow('Offline');expect(queue.pending).toBe(true);
  await queue.flush();expect(order).toEqual(['venue','venue']);expect(write).toHaveBeenCalledTimes(2);expect(queue.pending).toBe(false);
});
it('keeps the inactivity window for edits made while an automatic save is still in flight',async()=>{
  vi.useFakeTimers();let reply;
  const write=vi.fn().mockImplementationOnce(()=>new Promise(resolve=>{reply=resolve;})).mockResolvedValue({}),queue=createPlacementAutosave({write});
  queue.enqueue(1,{x:1},{x:0});await vi.advanceTimersByTimeAsync(1000);expect(write).toHaveBeenCalledOnce();
  queue.enqueue(1,{x:2});await vi.advanceTimersByTimeAsync(200);reply();await vi.advanceTimersByTimeAsync(0);
  expect(write).toHaveBeenCalledOnce();await vi.advanceTimersByTimeAsync(800);
  expect(write).toHaveBeenCalledTimes(2);expect(write.mock.calls[1]).toEqual([1,{x:2}]);
});
it('cancels pending writes before deletion and bounds grouped saves to four requests at a time',async()=>{
  const replies=[],write=vi.fn(()=>new Promise(resolve=>replies.push(resolve))),queue=createPlacementAutosave({write});
  for(let id=1;id<=8;id++)queue.enqueue(id,{x:1},{x:0});queue.cancel(8);
  const flush=queue.flush();await vi.waitFor(()=>expect(write).toHaveBeenCalledTimes(4));
  replies.splice(0).forEach(resolve=>resolve());await vi.waitFor(()=>expect(write).toHaveBeenCalledTimes(7));
  replies.splice(0).forEach(resolve=>resolve());await flush;expect(write.mock.calls.some(([id])=>id===8)).toBe(false);
});
