import { createAsyncThunk, createSlice, type PayloadAction } from '@reduxjs/toolkit';
import { kbApi } from '../api/endpoints';
import type { FireCodeArticleOut, GuidelineItemOut, GuidelineStageOut, OccupancyFactorOut } from '../api/types';

interface KbState {
  articles: FireCodeArticleOut[];
  guidelines: GuidelineStageOut[];
  factors: OccupancyFactorOut[];
  articlesStatus: 'idle' | 'loading' | 'succeeded' | 'failed';
  guidelinesStatus: 'idle' | 'loading' | 'succeeded' | 'failed';
  error: string | null;
}

const initialState: KbState = {
  articles: [],
  guidelines: [],
  factors: [],
  articlesStatus: 'idle',
  guidelinesStatus: 'idle',
  error: null,
};

export const fetchArticles = createAsyncThunk(
  'kb/fetchArticles',
  async (params: { search?: string; chapter?: string } | undefined, { rejectWithValue }) => {
    try {
      return await kbApi.listArticles(params || {});
    } catch (err) {
      return rejectWithValue((err as Error).message);
    }
  }
);

export const toggleArticlePin = createAsyncThunk(
  'kb/toggleArticlePin',
  async (articleId: number, { rejectWithValue }) => {
    try {
      return await kbApi.togglePin(articleId);
    } catch (err) {
      return rejectWithValue((err as Error).message);
    }
  }
);

export const fetchGuidelines = createAsyncThunk(
  'kb/fetchGuidelines',
  async (projId: number | null | undefined, { rejectWithValue }) => {
    try {
      return await kbApi.listGuidelines(projId);
    } catch (err) {
      return rejectWithValue((err as Error).message);
    }
  }
);

export const fetchOccupancyFactors = createAsyncThunk('kb/fetchOccupancyFactors', async (_: void, { rejectWithValue }) => {
  try {
    return await kbApi.listOccupancyFactors();
  } catch (err) {
    return rejectWithValue((err as Error).message);
  }
});

export const toggleGuidelineItem = createAsyncThunk(
  'kb/toggleGuidelineItem',
  async (params: { stageId: number; itemId: number; projId?: number | null }, { rejectWithValue }) => {
    try {
      const item = await kbApi.toggleGuidelineItem(params.stageId, params.itemId, params.projId);
      return { stageId: params.stageId, item };
    } catch (err) {
      return rejectWithValue((err as Error).message);
    }
  }
);

function rollupStatus(items: GuidelineItemOut[]): string {
  if (items.length === 0) return 'todo';
  const done = items.filter((i) => i.CmpI_Done).length;
  if (done === items.length) return 'complete';
  return done > 0 ? 'progress' : 'todo';
}

const kbSlice = createSlice({
  name: 'kb',
  initialState,
  reducers: {},
  extraReducers: (builder) => {
    builder
      .addCase(fetchArticles.pending, (state) => {
        state.articlesStatus = 'loading';
        state.error = null;
      })
      .addCase(fetchArticles.fulfilled, (state, action: PayloadAction<FireCodeArticleOut[]>) => {
        state.articlesStatus = 'succeeded';
        state.articles = action.payload;
      })
      .addCase(fetchArticles.rejected, (state, action) => {
        state.articlesStatus = 'failed';
        state.error = (action.payload as string) || 'Failed to load fire code references';
      })
      .addCase(toggleArticlePin.fulfilled, (state, action: PayloadAction<FireCodeArticleOut>) => {
        const index = state.articles.findIndex((a) => a.FrcA_ID === action.payload.FrcA_ID);
        if (index !== -1) state.articles[index] = action.payload;
      })
      .addCase(fetchGuidelines.pending, (state) => {
        state.guidelinesStatus = 'loading';
      })
      .addCase(fetchGuidelines.fulfilled, (state, action: PayloadAction<GuidelineStageOut[]>) => {
        state.guidelinesStatus = 'succeeded';
        state.guidelines = action.payload;
      })
      .addCase(fetchGuidelines.rejected, (state, action) => {
        state.guidelinesStatus = 'failed';
        state.error = (action.payload as string) || 'Failed to load guidelines';
      })
      .addCase(fetchOccupancyFactors.fulfilled, (state, action: PayloadAction<OccupancyFactorOut[]>) => {
        state.factors = action.payload;
      })
      .addCase(toggleGuidelineItem.fulfilled, (state, action) => {
        const stage = state.guidelines.find((s) => s.CmpG_ID === action.payload.stageId);
        if (!stage) return;
        const index = stage.items.findIndex((i) => i.CmpI_ID === action.payload.item.CmpI_ID);
        if (index !== -1) stage.items[index] = action.payload.item;
        stage.CmpG_Status = rollupStatus(stage.items);
      });
  },
});

export default kbSlice.reducer;
