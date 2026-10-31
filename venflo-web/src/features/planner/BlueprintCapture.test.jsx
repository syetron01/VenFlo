import { beforeEach, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import BlueprintCapture from './BlueprintCapture';
import { blueprintApi } from '../../api/endpoints';

vi.mock('../../api/endpoints',()=>({blueprintApi:{upload:vi.fn(),prepare:vi.fn(),generate:vi.fn()}}));
vi.mock('./captureUi',()=>({CaptureImg:()=> <img alt="Uploaded blueprint"/>}));
function mount(draft={revision:1}){const onDraft=vi.fn(),onReview=vi.fn();render(<BlueprintCapture projectId="7" initialDraft={draft} onDraft={onDraft} onReview={onReview}/>);return{onDraft,onReview};}
function upload(){fireEvent.change(screen.getByLabelText('Upload blueprint image'),{target:{files:[new File(['image'],'plan.png',{type:'image/png'})]}});}
beforeEach(()=>{
  vi.clearAllMocks();
  URL.createObjectURL=vi.fn(()=>'blob:blueprint-preview');
  URL.revokeObjectURL=vi.fn();
});
it('uploads, automatically analyzes, then continues directly to review',async()=>{
  blueprintApi.upload.mockResolvedValue({revision:2,image_url:'/private.png'});
  blueprintApi.generate.mockResolvedValue({revision:3,image_url:'/private.png',geometry:{width:16}});
  const {onReview}=mount();upload();
  await waitFor(()=>expect(onReview).toHaveBeenCalledOnce());
  expect(blueprintApi.upload).toHaveBeenCalledWith('7',expect.any(File),1,'flat');
  expect(blueprintApi.generate).toHaveBeenCalledWith('7',2);
  expect(screen.queryByText('Confirm scale')).not.toBeInTheDocument();
});
it('requires photographed sheets to be straightened before analysis',async()=>{
  blueprintApi.upload.mockResolvedValue({revision:2,image_url:'/private.png',source_kind:'photo',width:1000,height:800});
  blueprintApi.prepare.mockResolvedValue({revision:3,image_url:'/prepared.png',source_kind:'photo',rectified:true,width:900,height:700});
  blueprintApi.generate.mockResolvedValue({revision:4,geometry:{width:16}});
  const {onReview}=mount();
  fireEvent.click(screen.getByRole('radio',{name:'Photo of a sheet'}));upload();
  expect(await screen.findByText('Straighten the photographed sheet')).toBeVisible();
  expect(blueprintApi.upload).toHaveBeenCalledWith('7',expect.any(File),1,'photo');
  expect(blueprintApi.generate).not.toHaveBeenCalled();
  for(const [name,x,y] of [['top-left',20,20],['top-right',980,20],['bottom-right',980,780],['bottom-left',20,780]]){
    fireEvent.change(screen.getByRole('spinbutton',{name:`${name} X`}),{target:{value:String(x)}});
    fireEvent.change(screen.getByRole('spinbutton',{name:`${name} Y`}),{target:{value:String(y)}});
  }
  fireEvent.change(screen.getByRole('spinbutton',{name:'Sheet width'}),{target:{value:'210'}});
  fireEvent.change(screen.getByRole('spinbutton',{name:'Sheet height'}),{target:{value:'297'}});
  fireEvent.click(screen.getByRole('button',{name:'Straighten and analyze'}));
  await waitFor(()=>expect(onReview).toHaveBeenCalledOnce());
  expect(blueprintApi.prepare).toHaveBeenCalledWith('7',{revision:2,
    corners:[[20,20],[980,20],[980,780],[20,780]],aspect:210/297});
  expect(blueprintApi.generate).toHaveBeenCalledWith('7',3);
},15000);
it('shows progress and does not navigate before Gemini finishes',async()=>{
  blueprintApi.upload.mockResolvedValue({revision:2,image_url:'/private.png'});
  let finish;blueprintApi.generate.mockReturnValue(new Promise(resolve=>{finish=resolve;}));
  const {onReview}=mount();upload();
  expect(await screen.findByRole('status')).toHaveTextContent(/Uploading|Gemini/);
  await waitFor(()=>expect(blueprintApi.generate).toHaveBeenCalled());
  expect(screen.getByRole('img',{name:'Uploaded blueprint'})).toHaveAttribute('src','blob:blueprint-preview');
  expect(screen.getByRole('progressbar',{name:'Blueprint analysis progress'})).not.toHaveAttribute('aria-valuenow');
  expect(screen.getByLabelText('Blueprint capture')).toHaveAttribute('aria-busy','true');
  expect(onReview).not.toHaveBeenCalled();finish({revision:3,geometry:{width:16}});
  await waitFor(()=>expect(onReview).toHaveBeenCalledOnce());
});
it('retries analysis using the uploaded image without uploading again',async()=>{
  blueprintApi.upload.mockResolvedValue({revision:2,image_url:'/private.png'});
  blueprintApi.generate.mockRejectedValueOnce(new Error('Gemini unavailable')).mockResolvedValueOnce({revision:3,geometry:{width:16}});
  const {onReview}=mount();upload();expect(await screen.findByRole('alert')).toHaveTextContent('Gemini unavailable');
  expect(screen.getByRole('img',{name:'Uploaded blueprint'})).toBeVisible();
  expect(screen.queryByRole('progressbar')).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button',{name:'Retry analysis'}));
  await waitFor(()=>expect(onReview).toHaveBeenCalledOnce());expect(blueprintApi.upload).toHaveBeenCalledOnce();
});
it('can resume an existing generated draft at review',()=>{
  const {onReview}=mount({revision:3,geometry:{width:16}});
  fireEvent.click(screen.getByRole('button',{name:'Review generated floor plan'}));
  expect(onReview).toHaveBeenCalledOnce();expect(blueprintApi.generate).not.toHaveBeenCalled();
});
it('releases the local image preview when leaving capture',async()=>{
  blueprintApi.upload.mockResolvedValue({revision:2,image_url:'/private.png'});
  blueprintApi.generate.mockRejectedValue(new Error('Retry later'));
  const view=render(<BlueprintCapture projectId="7" initialDraft={{revision:1}} onDraft={vi.fn()} onReview={vi.fn()}/>);
  upload();await screen.findByRole('alert');view.unmount();
  expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:blueprint-preview');
});
it('does not retry or review an old blueprint after a replacement upload fails',async()=>{
  blueprintApi.upload.mockRejectedValue(new Error('Image is too large'));
  mount({revision:5,image_url:'/old.png',geometry:{width:16}});upload();
  expect(await screen.findByRole('alert')).toHaveTextContent('Image is too large');
  expect(screen.queryByRole('button',{name:'Retry analysis'})).not.toBeInTheDocument();
  expect(screen.queryByRole('button',{name:'Review generated floor plan'})).not.toBeInTheDocument();
  expect(blueprintApi.generate).not.toHaveBeenCalled();
});
