// Cache for Layout Editor state across page navigation and browser refresh
// (e.g., navigating to Violation Check, Heat Map, Simulation, Reports, or refreshing).

const loadedProjects = new Set();
const venueStructures = new Map(); // id -> { draft, compiled, signature }
const editorViewports = new Map(); // id -> { zoom, x, y }
const editorTabs = new Map();      // id -> { rightTab, inspectorOpen, assetMode }
const aiConversations = new Map(); // id -> { messages, assetMode, focus, previous, session }

const AI_CONV_STORAGE_PREFIX = 'venflo_ai_conv_';

function readStoredConversation(key) {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    const raw = window.localStorage.getItem(`${AI_CONV_STORAGE_PREFIX}${key}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch {
    return null;
  }
}

function writeStoredConversation(key, value) {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(`${AI_CONV_STORAGE_PREFIX}${key}`, JSON.stringify(value));
  } catch {
    // Ignore quota or storage errors
  }
}

function removeStoredConversation(key) {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.removeItem(`${AI_CONV_STORAGE_PREFIX}${key}`);
  } catch {
    // Ignore storage errors
  }
}

function clearAllStoredConversations() {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    const keysToRemove = [];
    for (let i = 0; i < window.localStorage.length; i += 1) {
      const k = window.localStorage.key(i);
      if (k && k.startsWith(AI_CONV_STORAGE_PREFIX)) {
        keysToRemove.push(k);
      }
    }
    keysToRemove.forEach((k) => window.localStorage.removeItem(k));
  } catch {
    // Ignore storage errors
  }
}

export function isProjectLoaded(projectId) {
  return loadedProjects.has(String(projectId));
}

export function markProjectLoaded(projectId) {
  if (projectId != null) {
    loadedProjects.add(String(projectId));
  }
}

export function clearProjectCache(projectId) {
  if (projectId != null) {
    const key = String(projectId);
    loadedProjects.delete(key);
    venueStructures.delete(key);
    editorViewports.delete(key);
    editorTabs.delete(key);
    aiConversations.delete(key);
    removeStoredConversation(key);
  }
}

export function clearAllEditorCaches() {
  loadedProjects.clear();
  venueStructures.clear();
  editorViewports.clear();
  editorTabs.clear();
  aiConversations.clear();
  clearAllStoredConversations();
}

export function getCachedVenueStructure(projectId, signature) {
  if (projectId == null) return null;
  const cached = venueStructures.get(String(projectId));
  if (!cached) return null;
  if (signature != null && cached.signature != null && cached.signature !== signature) {
    return null;
  }
  return cached;
}

export function setCachedVenueStructure(projectId, structure, signature) {
  if (projectId == null || !structure) return;
  venueStructures.set(String(projectId), {
    draft: structure.draft,
    compiled: structure.compiled,
    signature: signature ?? structure.signature ?? null,
  });
}

export function getCachedViewport(projectId) {
  if (projectId == null) return null;
  return editorViewports.get(String(projectId)) || null;
}

export function setCachedViewport(projectId, viewport) {
  if (projectId == null || !viewport) return;
  editorViewports.set(String(projectId), {
    zoom: viewport.zoom,
    x: viewport.x,
    y: viewport.y,
  });
}

export function getCachedEditorTab(projectId) {
  if (projectId == null) return null;
  return editorTabs.get(String(projectId)) || null;
}

export function setCachedEditorTab(projectId, tabData) {
  if (projectId == null || !tabData) return;
  editorTabs.set(String(projectId), {
    rightTab: tabData.rightTab || 'asset',
    inspectorOpen: Boolean(tabData.inspectorOpen),
    assetMode: tabData.assetMode || 'browse',
  });
}

export function getCachedAiConversation(projectId) {
  if (projectId == null) return null;
  const key = String(projectId);
  if (aiConversations.has(key)) {
    return aiConversations.get(key);
  }
  const stored = readStoredConversation(key);
  if (stored) {
    aiConversations.set(key, stored);
    return stored;
  }
  return null;
}

export function setCachedAiConversation(projectId, convData) {
  if (projectId == null || !convData) return;
  const key = String(projectId);
  const existing = aiConversations.get(key) || readStoredConversation(key) || {};
  const next = {
    ...existing,
    ...convData,
    messages: Array.isArray(convData.messages) ? convData.messages : existing.messages || [],
  };
  aiConversations.set(key, next);
  writeStoredConversation(key, next);
}
