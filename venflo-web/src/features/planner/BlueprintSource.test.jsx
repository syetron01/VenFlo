import { beforeEach, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { Provider } from 'react-redux';
import { configureStore } from '@reduxjs/toolkit';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import UploadVenue from './UploadVenue';
import { captureApi } from '../../api/endpoints';

vi.mock('../../api/endpoints',()=>({captureApi:{get:vi.fn(),listReferences:vi.fn(),chooseSource:vi.fn()},blueprintApi:{}}));
vi.mock('./BlueprintCapture',()=>({default:()=> <div>Blueprint workspace</div>}));
function mount(captured=[],initialEntry='/planner/projects/7/upload'){
  captureApi.get.mockResolvedValue({input_kind:'photos',stage:'photos',captured_corners:captured,photos:{},missing_corners:[],traced_walls:{}});
  const store=configureStore({reducer:{auth:()=>({currentUser:{User_Type:'planner',User_Tier:'premium'}}),projects:()=>({projects:[],placements:{}})}});
  return render(<Provider store={store}><MemoryRouter initialEntries={[initialEntry]}><Routes><Route path="/planner/projects/:id/upload" element={<UploadVenue/>}/></Routes></MemoryRouter></Provider>);
}
beforeEach(()=>{vi.clearAllMocks();captureApi.listReferences.mockResolvedValue([]);captureApi.chooseSource.mockResolvedValue({input_kind:'blueprint',blueprint:{revision:1},captured_corners:[]});});
it('branches into blueprint capture within the existing project capture route',async()=>{
  mount();fireEvent.click(await screen.findByRole('button',{name:'Blueprint photo / image'}));
  expect(await screen.findByText('Blueprint workspace')).toBeVisible();
  expect(captureApi.chooseSource).toHaveBeenCalledWith('7','blueprint',false);
});
it('automatically selects blueprint source when navigated with ?source=blueprint on a fresh draft',async()=>{
  mount([],'/planner/projects/7/upload?source=blueprint');
  expect(await screen.findByText('Blueprint workspace')).toBeVisible();
  expect(captureApi.chooseSource).toHaveBeenCalledWith('7','blueprint',false);
});
it('requires an explicit discard action when changing an existing capture source',async()=>{
  mount(['Front-Left']);fireEvent.click(await screen.findByRole('button',{name:'Blueprint photo / image'}));
  expect(captureApi.chooseSource).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button',{name:'Discard draft and switch'}));
  await waitFor(()=>expect(captureApi.chooseSource).toHaveBeenCalledWith('7','blueprint',true));
});
it('surfaces a failed source switch without abandoning the photo workflow',async()=>{
  captureApi.chooseSource.mockRejectedValue(new Error('Unable to save source'));
  mount();fireEvent.click(await screen.findByRole('button',{name:'Blueprint photo / image'}));
  expect(await screen.findByText('Unable to save source')).toBeVisible();
  expect(screen.getByRole('button',{name:'Venue photos'})).toHaveAttribute('aria-pressed','true');
});
