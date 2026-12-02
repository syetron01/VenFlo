import { useCallback, useEffect, useRef, useState } from 'react';
import { useSelector, useDispatch } from 'react-redux';
import {
  createAssetAsync, updateAssetAsync, deleteAssetAsync,
  fetchAssets, fetchVenueTypes,
  createVenueTypeAsync, updateVenueTypeAsync, deleteVenueTypeAsync, duplicateVenueTypeAsync,
} from '../../store/assetSlice';
import AssetThumbnail from '../../components/AssetThumbnail';
import TablePagination, { pageSlice } from '../../components/TablePagination';
import { ARTWORK_CATALOG, normalizeArtworkUpload } from '../../utils/assetArtwork';
import { formatDate } from '../../utils/datetime';
import { useDateTimePrefs } from '../../utils/useDateTimePrefs';
import AdminVenueTemplateCanvasEditor from './AdminVenueTemplateCanvasEditor';
import AssetBehaviorEditor from './AssetBehaviorEditor';
import { IconSearch, IconChevronDown } from '../../components/icons/Icons';
import { readBehavior } from '../../utils/assetBehavior';
import { canvasApi } from '../../api/endpoints';
import Alert from '../../components/Alert';
import { toast } from '../../utils/toast';

const CATEGORY_CHIP = {
  'Furniture & Seating': 'bg-venflo-navy-tint text-venflo-blue',
  'Furniture': 'bg-venflo-navy-tint text-venflo-blue',
  'Structures': 'bg-venflo-blue-tint text-venflo-blue',
  'Structure': 'bg-venflo-blue-tint text-venflo-blue',
  'Signage & Safety': 'bg-venflo-accent-light text-venflo-accent',
  'Signage': 'bg-venflo-accent-light text-venflo-accent',
};

function structureSummary(vt) {
  const structure = vt.VenuT_StructuralData || {};
  const doors = (structure.doors || []).length;
  const windows = (structure.windows || []).length;
  const columns = (structure.columns || []).length;
  const partitions = (structure.partitions || []).length;
  if (!doors && !windows && !columns && !partitions) return 'Default openings';
  return `${doors} door(s) · ${windows} window(s) · ${columns} column(s)${partitions ? ` · ${partitions} partition(s)` : ''}`;
}

export default function DisplayManagement() {
  const dispatch = useDispatch();
  const { assets, venueTypes, venueTypeStatus, assetMutationStatus } = useSelector((state) => state.assets);
  const dtPrefs = useDateTimePrefs();

  // AdminLayout hydrates admin-only stores, but assets and venue types belong
  // to the shared canvas store. Load them here so this route also works when
  // opened directly or refreshed without first visiting a planner screen.
  useEffect(() => {
    dispatch(fetchAssets());
    dispatch(fetchVenueTypes());
  }, [dispatch]);

  const [activeTab, setActiveTab] = useState('assets');
  const [assetPage, setAssetPage] = useState(1);
  const [venuePage, setVenuePage] = useState(1);

  /* Asset modal state */
  const [assetModal, setAssetModal] = useState(null); // { mode: 'create'|'edit', asset? }
  const [assetForm, setAssetForm] = useState({ Asset_Name: '', Asset_Category: 'Furniture & Seating', Asset_Dimensions: { width: 1, height: 1 }, Asset_Color: '#888888', Asset_IsPro: false });
  const [assetSearch, setAssetSearch] = useState('');
  const [deleteAssetTarget, setDeleteAssetTarget] = useState(null);
  const [assetError, setAssetError] = useState('');
  const [uploadingArtwork, setUploadingArtwork] = useState(false);
  const [artworkFileName, setArtworkFileName] = useState('');
  const artworkInputRef = useRef(null);
  const assetDialogRef = useRef(null);
  const assetNameRef = useRef(null);
  const assetScrollRef = useRef(null);
  // Edge fades are only shown when the body actually has more content to reveal
  // in that direction, so the dialog never dims its own first or last row.
  const [assetScrollEdges, setAssetScrollEdges] = useState({ top: false, bottom: false });
  const [behaviorChanged, setBehaviorChanged] = useState(false);
  const assetSaving = assetMutationStatus === 'saving';
  const assetOriginal = assetModal?.mode === 'edit' ? assetModal.asset : null;
  const assetFormValid = assetForm.Asset_Name.trim().length > 0
    && assetForm.Asset_Dimensions.width > 0 && assetForm.Asset_Dimensions.height > 0;
  const assetDirty = !assetModal ? false : assetModal.mode === 'create'
    ? Boolean(assetForm.Asset_Name.trim() || assetForm.Asset_ArtworkImage || assetForm.Asset_ArtworkKey
      || assetForm.Asset_Dimensions.width !== 1 || assetForm.Asset_Dimensions.height !== 1 || assetForm.Asset_IsPro)
    : Boolean(assetOriginal && (
      assetForm.Asset_Name !== assetOriginal.Asset_Name
      || assetForm.Asset_Category !== assetOriginal.Asset_Category
      || assetForm.Asset_Dimensions.width !== assetOriginal.Asset_Dimensions?.width
      || assetForm.Asset_Dimensions.height !== assetOriginal.Asset_Dimensions?.height
      || assetForm.Asset_Color !== (assetOriginal.Asset_Color || '#888888')
      || Boolean(assetForm.Asset_IsPro) !== Boolean(assetOriginal.Asset_IsPro)
      || (assetForm.Asset_ArtworkKey || '') !== (assetOriginal.Asset_ArtworkKey || '')
      || (assetForm.Asset_ArtworkImage || '') !== (assetOriginal.Asset_ArtworkImage || '')
      || (assetForm.Asset_BehaviorRules || '') !== (assetOriginal.Asset_BehaviorRules || '')
    ));
  const assetBehavior = readBehavior(assetForm.Asset_BehaviorRules);
  const behaviorSummary = assetBehavior.type === 'seating' ? `Seating · ${assetBehavior.seats ?? 1} seats`
    : assetBehavior.type === 'queue' ? `Queue · ${assetBehavior.zone === 'food' ? 'food service' : 'registration'}`
      : assetBehavior.type === 'dwell' ? `Browsing · ${assetBehavior.dwell_s ?? 120}s`
        : assetBehavior.type === 'attract' ? 'Stage / gathering'
          : assetBehavior.type === 'barrier' ? 'Obstacle only'
            : 'Automatic from name';
  const closeAssetModal = useCallback(() => {
    if (assetSaving || uploadingArtwork) return;
    if (assetDirty && !window.confirm('Discard unsaved changes to this asset?')) return;
    setAssetModal(null);
  }, [assetSaving, uploadingArtwork, assetDirty]);
  const syncAssetScrollEdges = useCallback(() => {
    const el = assetScrollRef.current;
    if (!el) return;
    const top = el.scrollTop > 0;
    const bottom = Math.ceil(el.scrollTop + el.clientHeight) < el.scrollHeight;
    setAssetScrollEdges((prev) => (prev.top === top && prev.bottom === bottom ? prev : { top, bottom }));
  }, []);
  const trapAssetFocus = (event) => {
    if (event.key !== 'Tab' || !assetDialogRef.current) return;
    const items = [...assetDialogRef.current.querySelectorAll('button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex="0"]')];
    if (!items.length) return;
    const first = items[0], last = items.at(-1);
    if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
    else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
  };
  useEffect(() => {
    if (!assetModal) return undefined;
    const el = assetScrollRef.current;
    if (!el) return undefined;
    syncAssetScrollEdges();
    const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(syncAssetScrollEdges) : null;
    if (observer) {
      observer.observe(el);
      if (el.firstElementChild) observer.observe(el.firstElementChild);
    }
    window.addEventListener('resize', syncAssetScrollEdges);
    return () => {
      if (observer) observer.disconnect();
      window.removeEventListener('resize', syncAssetScrollEdges);
    };
  }, [assetModal, syncAssetScrollEdges]);
  useEffect(() => {
    if (!assetModal) return undefined;
    const timer = window.setTimeout(() => assetNameRef.current?.focus(), 0);
    const onKey = (event) => { if (event.key === 'Escape') { event.preventDefault(); closeAssetModal(); } };
    window.addEventListener('keydown', onKey);
    return () => { window.clearTimeout(timer); window.removeEventListener('keydown', onKey); };
  }, [assetModal, closeAssetModal]);

  /* Venue type state */
  const [vtModal, setVtModal] = useState(null); // { mode: 'create'|'edit', vt? }
  const [vtSearch, setVtSearch] = useState('');
  useEffect(() => { setAssetPage(1); }, [assetSearch]);
  useEffect(() => { setVenuePage(1); }, [vtSearch]);
  const [deleteVtTarget, setDeleteVtTarget] = useState(null);
  const [vtActionError, setVtActionError] = useState('');
  const [vtNotice, setVtNotice] = useState('');

  const filteredAssets = assets.filter((a) => !assetSearch || a.Asset_Name.toLowerCase().includes(assetSearch.toLowerCase()));
  const filteredVenueTypes = venueTypes.filter((v) => !vtSearch || v.VenuT_Name.toLowerCase().includes(vtSearch.toLowerCase()));
  const pagedAssets = pageSlice(filteredAssets, assetPage);
  const pagedVenueTypes = pageSlice(filteredVenueTypes, venuePage);

  /* ---------- Asset handlers ---------- */
  const openCreateAsset = () => {
    setAssetError('');
    setArtworkFileName('');
    setBehaviorChanged(false);
    setAssetForm({ Asset_Name: '', Asset_Category: 'Furniture & Seating', Asset_Dimensions: { width: 1, height: 1 }, Asset_Color: '#888888', Asset_IsPro: false, Asset_ArtworkKey: null, Asset_ArtworkImage: null, Asset_BehaviorRules: '{"type":"barrier"}' });
    setAssetModal({ mode: 'create' });
  };

  const openEditAsset = (asset) => {
    setAssetError('');
    setArtworkFileName('');
    setBehaviorChanged(false);
    setAssetForm({ Asset_Name: asset.Asset_Name, Asset_Category: asset.Asset_Category, Asset_Dimensions: { ...asset.Asset_Dimensions }, Asset_Color: asset.Asset_Color || '#888888', Asset_IsPro: asset.Asset_IsPro, Asset_ArtworkKey: asset.Asset_ArtworkKey || null, Asset_ArtworkImage: asset.Asset_ArtworkImage || null, Asset_BehaviorRules: asset.Asset_BehaviorRules || null });
    setAssetModal({ mode: 'edit', asset });
  };

  const saveAsset = async () => {
    if (assetSaving || uploadingArtwork) return;
    if (!assetForm.Asset_Name.trim() || assetForm.Asset_Dimensions.width <= 0 || assetForm.Asset_Dimensions.height <= 0) {
      setAssetError('Enter a name and positive width and depth.');
      return;
    }
    const rules = readBehavior(assetForm.Asset_BehaviorRules);
    if (behaviorChanged) {
      const ranges = { seats: [1, 40], seat_radius: [0.2, 2], service_s: [1, 120], dwell_s: [10, 1800] };
      for (const [key, [min, max]] of Object.entries(ranges)) {
        if (rules[key] != null && (typeof rules[key] !== 'number' || !Number.isFinite(rules[key]) || rules[key] < min || rules[key] > max || (key === 'seats' && !Number.isInteger(rules[key])))) {
          setAssetError(key === 'seats' ? 'Seats per asset must be a whole number from 1 to 40.' : `Enter a value from ${min} to ${max} for ${key === 'seat_radius' ? 'seat offset' : key === 'service_s' ? 'service time' : 'visit time'}.`);
          return;
        }
      }
    }
    setAssetError('');
    const payload = {
      Asset_Name: assetForm.Asset_Name.trim(), Asset_Category: assetForm.Asset_Category,
      Asset_Width: assetForm.Asset_Dimensions.width, Asset_Length: assetForm.Asset_Dimensions.height,
      Asset_Color: assetForm.Asset_Color, Asset_IsPro: assetForm.Asset_IsPro,
      Asset_ArtworkKey: assetForm.Asset_ArtworkKey || null, Asset_ArtworkImage: assetForm.Asset_ArtworkImage || null,
      ...(behaviorChanged || assetModal.mode === 'create' ? { Asset_BehaviorRules: assetForm.Asset_BehaviorRules || null } : {}),
    };
    try {
      await dispatch(assetModal.mode === 'create' ? createAssetAsync(payload)
        : updateAssetAsync({ id: assetModal.asset.Asset_ID, payload })).unwrap();
      setAssetModal(null);
    } catch (err) { setAssetError(typeof err === 'string' ? err : err.message || 'Could not save the asset.'); }
  };

  const uploadArtwork = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setUploadingArtwork(true);
    setAssetError('');
    try {
      const image = await normalizeArtworkUpload(file);
      const prepared = await canvasApi.prepareArtwork({ Asset_ArtworkImage: image });
      setAssetForm(form => ({ ...form, Asset_ArtworkImage: prepared.Asset_ArtworkImage, Asset_ArtworkKey: null }));
      setArtworkFileName(file.name);
    } catch (err) { setAssetError(err.message); }
    finally { setUploadingArtwork(false); }
  };

  const confirmDeleteAsset = async () => {
    setAssetError('');
    try {
      await dispatch(deleteAssetAsync(deleteAssetTarget.Asset_ID)).unwrap();
      setDeleteAssetTarget(null);
    } catch (err) { setAssetError(typeof err === 'string' ? err : err.message || 'Could not delete the asset.'); }
  };

  /* ---------- Venue type handlers (awaited; state comes from the server) ---------- */
  const openCreateVenueType = () => {
    setVtActionError('');
    setVtModal({ mode: 'create' });
  };

  const openEditVenueType = (vt) => {
    setVtActionError('');
    setVtModal({ mode: 'edit', vt });
  };

  const saveVenueType = async (payload) => {
    if (vtModal.mode === 'create') {
      await dispatch(createVenueTypeAsync(payload)).unwrap();
    } else {
      await dispatch(updateVenueTypeAsync({ id: vtModal.vt.VenuT_ID, payload })).unwrap();
    }
    setVtModal(null);
  };

  const duplicateVenueType = async (vt) => {
    setVtActionError('');
    setVtNotice('');
    try {
      const clone = await dispatch(duplicateVenueTypeAsync(vt.VenuT_ID)).unwrap();
      setVtNotice(`Duplicated as “${clone.VenuT_Name}” — it is immediately selectable by planners.`);
    } catch (err) {
      setVtActionError(typeof err === 'string' ? err : 'Could not duplicate the venue type. Try again.');
    }
  };

  const confirmDeleteVenueType = async () => {
    setVtActionError('');
    try {
      await dispatch(deleteVenueTypeAsync(deleteVtTarget.VenuT_ID)).unwrap();
      setDeleteVtTarget(null);
    } catch (err) {
      setDeleteVtTarget(null);
      setVtActionError(typeof err === 'string' ? err : 'Could not delete the venue type. Try again.');
    }
  };

  return (
    <div className="space-y-5">
      {/* Page head */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-[22px] font-bold text-venflo-gray-900" style={{ fontFamily: "'Space Grotesk', sans-serif" }}>Display Management</h1>
          <p className="text-[13px] text-venflo-text-soft mt-0.5">Manage the furniture, structures, and venue templates available across every project.</p>
        </div>
        <div className="flex gap-2.5">
          <button onClick={openCreateAsset}
            className="px-4 py-2 border border-venflo-border rounded-lg text-[12px] font-semibold text-venflo-text hover:bg-[#F7F8FC] transition-colors">
            + Create New Asset
          </button>
          <button onClick={openCreateVenueType}
            className="px-5 py-2 bg-venflo-blue text-white rounded-lg text-[12px] font-bold hover:bg-venflo-blue-light transition-colors">
            + Create New Venue Type
          </button>
        </div>
      </div>

      {/* Connected folder tabs */}
      <div>
        <div role="tablist" aria-label="Display management sections" className="flex items-end gap-1 overflow-x-auto overflow-y-hidden border-b border-venflo-border">
          <button
            type="button"
            role="tab"
            id="dm-assets-tab"
            aria-controls="dm-assets-panel"
            aria-selected={activeTab === 'assets'}
            onClick={() => setActiveTab('assets')}
            className={`relative -mb-px whitespace-nowrap rounded-t-lg border border-b px-4 py-2.5 text-[12.5px] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-venflo-blue ${
              activeTab === 'assets'
                ? 'z-10 border-venflo-blue border-b-venflo-blue bg-venflo-blue text-white'
                : 'border-venflo-border bg-[#F3F5FA] text-venflo-text-soft hover:bg-white'
            }`}
          >
            Assets Management
            <span className={`ml-1.5 text-[11px] font-normal tabular-nums ${activeTab === 'assets' ? 'text-white/80' : 'text-venflo-text-soft'}`}>{assets.length}</span>
          </button>
          <button
            type="button"
            role="tab"
            id="dm-venues-tab"
            aria-controls="dm-venues-panel"
            aria-selected={activeTab === 'venues'}
            onClick={() => setActiveTab('venues')}
            className={`relative -mb-px whitespace-nowrap rounded-t-lg border border-b px-4 py-2.5 text-[12.5px] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-venflo-blue ${
              activeTab === 'venues'
                ? 'z-10 border-venflo-blue border-b-venflo-blue bg-venflo-blue text-white'
                : 'border-venflo-border bg-[#F3F5FA] text-venflo-text-soft hover:bg-white'
            }`}
          >
            Venue Management
            <span className={`ml-1.5 text-[11px] font-normal tabular-nums ${activeTab === 'venues' ? 'text-white/80' : 'text-venflo-text-soft'}`}>{venueTypes.length}</span>
          </button>
        </div>

        {/* ============ Assets Management ============ */}
        <div
          id="dm-assets-panel"
          role="tabpanel"
          aria-labelledby="dm-assets-tab"
          className={`overflow-hidden rounded-b-xl border-x border-b border-venflo-border bg-white ${activeTab === 'assets' ? '' : 'hidden'}`}
        >
        <div className="flex flex-wrap items-start justify-between gap-3 px-5 pt-5 pb-4">
          <div className="min-w-0">
            <h2 className="text-[15px] font-bold text-venflo-gray-900">Assets Management</h2>
            <p className="text-[11.5px] text-venflo-text-soft">Furniture, structures, and signage available to place on any floor plan.</p>
          </div>
          <div className="relative w-72 max-w-full flex-shrink-0">
            <IconSearch size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-venflo-text-soft" />
            <input type="text" value={assetSearch} onChange={(e) => setAssetSearch(e.target.value)}
              placeholder="Search assets..." className="w-full py-2.5 pl-9 pr-3.5 border border-venflo-border rounded-lg text-[13px] outline-none focus:ring-2 focus:ring-venflo-blue" />
          </div>
        </div>
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-[11px] font-bold text-venflo-text-soft uppercase tracking-wider bg-venflo-blue-tint/70 border-b border-venflo-border">
              <th className="px-5 py-2.5">Asset</th>
              <th className="px-5 py-2.5">Category</th>
              <th className="px-5 py-2.5">Dimensions</th>
              <th className="px-5 py-2.5">Type</th>
              <th className="px-5 py-2.5">Actions</th>
            </tr>
          </thead>
          <tbody>
            {pagedAssets.map((a) => (
              <tr key={a.Asset_ID} className="border-b border-venflo-border last:border-b-0 hover:bg-[#FBFBFD]">
                <td className="px-5 py-3">
                  <div className="flex items-center gap-2.5">
                    <AssetThumbnail asset={a} className="w-10 h-10" />
                    <span className="text-[13px] font-semibold text-venflo-gray-900">{a.Asset_Name}</span>
                  </div>
                </td>
                <td className="px-5 py-3">
                  <span className={`text-[11px] font-bold px-2.5 py-1 rounded-full ${CATEGORY_CHIP[a.Asset_Category] || 'bg-venflo-navy-tint text-venflo-blue'}`}>
                    {a.Asset_Category?.replace(' & Seating', '')}
                  </span>
                </td>
                <td className="px-5 py-3 text-[12.5px] text-venflo-text-soft">{a.Asset_Dimensions.width}m × {a.Asset_Dimensions.height}m</td>
                <td className="px-5 py-3">
                  {a.Asset_IsPro
                    ? <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-venflo-accent-light text-venflo-accent">PRO</span>
                    : <span className="text-[11px] text-venflo-text-soft">Standard</span>}
                </td>
                <td className="px-5 py-3">
                  <div className="flex items-center gap-1">
                    <button onClick={() => openEditAsset(a)} aria-label="Edit" title="Edit asset"
                      className="rounded-md p-1.5 text-venflo-blue transition-colors hover:bg-venflo-navy-tint">
                      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M4 20h4l10.5-10.5a2.1 2.1 0 0 0-3-3L5 17v3zM13.5 7.5l3 3" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"/></svg>
                    </button>
                    <button onClick={() => setDeleteAssetTarget(a)} aria-label="Delete" title="Delete asset"
                      className="rounded-md p-1.5 text-venflo-red transition-colors hover:bg-venflo-red-tint">
                      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"/></svg>
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <TablePagination page={assetPage} total={filteredAssets.length} onPageChange={setAssetPage} />
      </div>

      {/* ============ Venue Type Management ============ */}
      <div
        id="dm-venues-panel"
        role="tabpanel"
        aria-labelledby="dm-venues-tab"
        className={`overflow-hidden rounded-b-xl border-x border-b border-venflo-border bg-white ${activeTab === 'venues' ? '' : 'hidden'}`}
      >
        <div className="flex flex-wrap items-start justify-between gap-3 px-5 pt-5 pb-4">
          <div className="min-w-0">
            <h2 className="text-[15px] font-bold text-venflo-gray-900">Venue Type Management</h2>
            <p className="text-[11.5px] text-venflo-text-soft">Reusable structural templates planners choose from when starting a new project.</p>
          </div>
          <div className="relative w-72 max-w-full flex-shrink-0">
            <IconSearch size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-venflo-text-soft" />
            <input type="text" value={vtSearch} onChange={(e) => setVtSearch(e.target.value)}
              placeholder="Search venue types..." className="w-full py-2.5 pl-9 pr-3.5 border border-venflo-border rounded-lg text-[13px] outline-none focus:ring-2 focus:ring-venflo-blue" />
          </div>
        </div>

        {vtActionError && (
          <Alert variant="error" onDismiss={() => setVtActionError('')} autoDismiss={6000} className="mx-5 mb-3">
            {vtActionError}
          </Alert>
        )}
        {vtNotice && (
          <Alert variant="success" onDismiss={() => setVtNotice('')} autoDismiss={4500} className="mx-5 mb-3">
            {vtNotice}
          </Alert>
        )}

        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-[11px] font-bold text-venflo-text-soft uppercase tracking-wider bg-venflo-blue-tint/70 border-b border-venflo-border">
              <th className="px-5 py-2.5">Venue Type</th>
              <th className="px-5 py-2.5">Shape</th>
              <th className="px-5 py-2.5">Dimensions</th>
              <th className="px-5 py-2.5">Max Capacity</th>
              <th className="px-5 py-2.5">Structure</th>
              <th className="px-5 py-2.5">Last Modified</th>
              <th className="px-5 py-2.5">Actions</th>
            </tr>
          </thead>
          <tbody>
            {pagedVenueTypes.map((vt) => (
              <tr key={vt.VenuT_ID} className="border-b border-venflo-border last:border-b-0 hover:bg-[#FBFBFD]">
                <td className="px-5 py-3 text-[13px] font-semibold text-venflo-gray-900">{vt.VenuT_Name}</td>
                <td className="px-5 py-3">
                  <span className={`text-[11px] font-bold px-2.5 py-1 rounded-full ${
                    vt.VenuT_Shape === 'irregular' ? 'bg-venflo-blue-tint text-venflo-blue' : 'bg-venflo-navy-tint text-venflo-blue'
                  }`}>
                    {vt.VenuT_Shape === 'irregular' ? 'Irregular' : 'Rectangular'}
                  </span>
                </td>
                <td className="px-5 py-3 text-[12.5px] text-venflo-text-soft">
                  {vt.VenuT_Dimensions?.width || '—'} m × {vt.VenuT_Dimensions?.height || '—'} m
                </td>
                <td className="px-5 py-3 text-[12.5px] text-venflo-text-soft">
                  {vt.VenuT_MaxCapacity != null ? `${vt.VenuT_MaxCapacity} people` : '—'}
                </td>
                <td className="px-5 py-3 text-[12px] text-venflo-text-soft">{structureSummary(vt)}</td>
                <td className="px-5 py-3 text-[12.5px] text-venflo-text-soft">
                  {vt.VenuT_LastModified ? formatDate(vt.VenuT_LastModified, dtPrefs) : '—'}
                </td>
                <td className="px-5 py-3">
                  <div className="flex items-center gap-1">
                    <button onClick={() => duplicateVenueType(vt)} disabled={venueTypeStatus === 'saving'} aria-label="Duplicate" title="Duplicate venue type"
                      className="rounded-md p-1.5 text-venflo-text-soft transition-colors hover:bg-venflo-navy-tint hover:text-venflo-blue disabled:opacity-50">
                      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" aria-hidden="true"><rect x="8" y="8" width="11" height="12" rx="1.5" stroke="currentColor" strokeWidth="1.6"/><path d="M5 16V5a1 1 0 0 1 1-1h9" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round"/></svg>
                    </button>
                    <button onClick={() => openEditVenueType(vt)} aria-label="Edit" title="Edit venue type"
                      className="rounded-md p-1.5 text-venflo-blue transition-colors hover:bg-venflo-navy-tint">
                      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M4 20h4l10.5-10.5a2.1 2.1 0 0 0-3-3L5 17v3zM13.5 7.5l3 3" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"/></svg>
                    </button>
                    <button onClick={() => setDeleteVtTarget(vt)} aria-label="Delete" title="Delete venue type"
                      className="rounded-md p-1.5 text-venflo-red transition-colors hover:bg-venflo-red-tint">
                      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"/></svg>
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <TablePagination page={venuePage} total={filteredVenueTypes.length} onPageChange={setVenuePage} />
        </div>
      </div>

      {/* ============ Asset Create/Edit modal ============ */}
      {assetModal && (
        <div className="vf-backdrop-in fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6" style={{ background: 'rgba(14,23,64,0.55)' }} onClick={closeAssetModal}>
          <div
            ref={assetDialogRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby="asset-modal-title"
            onKeyDown={trapAssetFocus}
            onClick={(e) => e.stopPropagation()}
            className="vf-modal-in flex max-h-[85vh] w-full max-w-3xl flex-col overflow-hidden rounded-xl bg-white shadow-xl"
          >
            <div className="flex flex-shrink-0 items-center justify-between gap-4 border-b border-venflo-border px-6 py-5 sm:px-8">
              <h3 id="asset-modal-title" className="text-[17px] font-bold text-venflo-gray-900">{assetModal.mode === 'create' ? 'Create asset' : 'Edit asset'}</h3>
              <button type="button" disabled={assetSaving || uploadingArtwork} onClick={closeAssetModal} aria-label="Close asset dialog"
                className="rounded-lg p-2 text-venflo-text-soft transition-colors hover:bg-venflo-navy-tint hover:text-venflo-gray-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-venflo-blue">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"/></svg>
              </button>
            </div>

            <div ref={assetScrollRef} onScroll={syncAssetScrollEdges} className="asset-modal-scroll min-h-0 flex-auto overflow-y-auto overflow-x-hidden px-6 sm:px-8">
              {assetScrollEdges.top && <div className="asset-modal-fade-top" aria-hidden="true" />}
              <fieldset disabled={assetSaving} className="pb-8 pt-6">
                  {assetError && <p role="alert" className="mb-6 rounded-lg border border-venflo-red/20 bg-venflo-red-tint px-4 py-3 text-[12px] font-semibold text-venflo-red">{assetError}</p>}
                  <div className="grid grid-cols-1 gap-x-10 gap-y-8 md:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
                    <div className="divide-y divide-venflo-border">
                      <section className="vf-section-in pb-8">
                        <h4 className="mb-5 text-[13px] font-bold text-venflo-gray-900">Basic info</h4>
                        <div className="space-y-5">
                          <div>
                            <label htmlFor="asset-name" className="mb-2 block text-[12px] font-semibold text-venflo-gray-700">Asset name</label>
                            <input ref={assetNameRef} id="asset-name" aria-label="Asset Name" type="text" maxLength={150} placeholder="e.g. Cocktail Table" value={assetForm.Asset_Name}
                              onChange={(e) => setAssetForm({ ...assetForm, Asset_Name: e.target.value })}
                              aria-invalid={!assetForm.Asset_Name.trim()}
                              className="h-11 w-full rounded-lg border border-venflo-border bg-white px-3.5 text-[13px] text-venflo-gray-900 outline-none transition-[border-color,box-shadow] duration-150 focus:border-venflo-blue focus:ring-2 focus:ring-venflo-blue/20" />
                            {!assetForm.Asset_Name.trim() && <p className="mt-1.5 text-[12px] text-venflo-red">Enter an asset name.</p>}
                          </div>
                          <div>
                            <label htmlFor="asset-category" className="mb-2 block text-[12px] font-semibold text-venflo-gray-700">Category</label>
                            <div className="relative">
                              <select id="asset-category" value={assetForm.Asset_Category} onChange={(e) => setAssetForm({ ...assetForm, Asset_Category: e.target.value })}
                                className="h-11 w-full appearance-none rounded-lg border border-venflo-border bg-white pl-3.5 pr-10 text-[13px] text-venflo-gray-900 outline-none transition-[border-color,box-shadow] duration-150 focus:border-venflo-blue focus:ring-2 focus:ring-venflo-blue/20">
                                <option>Furniture & Seating</option>
                                <option>Structures</option>
                                <option>Signage & Safety</option>
                              </select>
                              <IconChevronDown size={10} className="pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 text-venflo-text-soft" />
                            </div>
                          </div>
                          <div className="grid grid-cols-2 gap-4">
                            <div>
                              <label htmlFor="asset-width" className="mb-2 block text-[12px] font-semibold text-venflo-gray-700">Width</label>
                              <div className="relative">
                                <input id="asset-width" aria-label="Width (m)" type="number" step="0.1" min="0.1" value={assetForm.Asset_Dimensions.width}
                                  onChange={(e) => setAssetForm({ ...assetForm, Asset_Dimensions: { ...assetForm.Asset_Dimensions, width: parseFloat(e.target.value) || 0 } })}
                                  aria-invalid={!(assetForm.Asset_Dimensions.width > 0)}
                                  className="h-11 w-full rounded-lg border border-venflo-border bg-white px-3.5 pr-9 text-[13px] text-venflo-gray-900 outline-none transition-[border-color,box-shadow] duration-150 focus:border-venflo-blue focus:ring-2 focus:ring-venflo-blue/20" />
                                <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[11px] text-venflo-text-soft">m</span>
                              </div>
                              {!(assetForm.Asset_Dimensions.width > 0) && <p className="mt-1.5 text-[12px] text-venflo-red">Width must be greater than 0.</p>}
                            </div>
                            <div>
                              <label htmlFor="asset-depth" className="mb-2 block text-[12px] font-semibold text-venflo-gray-700">Depth</label>
                              <div className="relative">
                                <input id="asset-depth" aria-label="Depth (m)" type="number" step="0.1" min="0.1" value={assetForm.Asset_Dimensions.height}
                                  onChange={(e) => setAssetForm({ ...assetForm, Asset_Dimensions: { ...assetForm.Asset_Dimensions, height: parseFloat(e.target.value) || 0 } })}
                                  aria-invalid={!(assetForm.Asset_Dimensions.height > 0)}
                                  className="h-11 w-full rounded-lg border border-venflo-border bg-white px-3.5 pr-9 text-[13px] text-venflo-gray-900 outline-none transition-[border-color,box-shadow] duration-150 focus:border-venflo-blue focus:ring-2 focus:ring-venflo-blue/20" />
                                <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[11px] text-venflo-text-soft">m</span>
                              </div>
                              {!(assetForm.Asset_Dimensions.height > 0) && <p className="mt-1.5 text-[12px] text-venflo-red">Depth must be greater than 0.</p>}
                            </div>
                          </div>
                          <div className="flex items-center justify-between gap-4 rounded-xl bg-venflo-blue-tint/60 px-4 py-3.5">
                            <div className="min-w-0">
                              <p className="flex flex-wrap items-center gap-2 text-[12.5px] font-semibold text-venflo-gray-900">
                                Pro asset
                                <span title="Only Premium planners can place Pro assets." className="rounded-full bg-venflo-accent-light px-2 py-0.5 text-[10px] font-bold text-venflo-accent">PRO</span>
                              </p>
                              <p className="mt-1 text-[12px] text-venflo-text-soft">Restrict this asset to Premium plans.</p>
                            </div>
                            <input type="checkbox" checked={assetForm.Asset_IsPro} aria-label="Pro Asset (premium only)"
                              onChange={(e) => setAssetForm({ ...assetForm, Asset_IsPro: e.target.checked })}
                              className="h-4 w-4 shrink-0 accent-venflo-blue" />
                          </div>
                        </div>
                      </section>

                      <section className="vf-section-in py-8" style={{ animationDelay: '40ms' }}>
                        <h4 className="mb-5 text-[13px] font-bold text-venflo-gray-900">Appearance</h4>
                        <div className="flex flex-wrap items-center gap-3">
                          <input type="color" aria-label="Asset color" value={assetForm.Asset_Color}
                            onChange={(e) => setAssetForm({ ...assetForm, Asset_Color: e.target.value })}
                            className="h-11 w-14 shrink-0 cursor-pointer rounded-lg border border-venflo-border bg-white p-1" />
                          <input type="text" aria-label="Hex color" value={assetForm.Asset_Color}
                            onChange={(e) => setAssetForm({ ...assetForm, Asset_Color: e.target.value })}
                            className="h-11 w-32 shrink-0 rounded-lg border border-venflo-border bg-white px-3.5 font-mono text-[12px] uppercase text-venflo-gray-900 outline-none transition-[border-color,box-shadow] duration-150 focus:border-venflo-blue focus:ring-2 focus:ring-venflo-blue/20" />
                          <span className="text-[12px] text-venflo-text-soft">Choose or enter a color.</span>
                        </div>
                        <div className="mt-5 flex flex-wrap items-center gap-3">
                          {['#888888', '#3366D7', '#1E8E5A', '#D33B3B', '#E0A82E', '#1A2B6D'].map((color) => (
                            <button key={color} type="button" aria-label={`Use color ${color}`} title={color}
                              onClick={() => setAssetForm({ ...assetForm, Asset_Color: color })}
                              className={`h-8 w-8 shrink-0 rounded-full border-2 border-white shadow-sm transition-shadow duration-150 focus-visible:outline-none ${assetForm.Asset_Color.toLowerCase() === color.toLowerCase() ? 'ring-2 ring-venflo-blue ring-offset-2 ring-offset-white' : 'hover:ring-2 hover:ring-venflo-border hover:ring-offset-2 hover:ring-offset-white'}`}
                              style={{ backgroundColor: color }} />
                          ))}
                        </div>
                      </section>

                      <details open className="vf-section-in py-8" style={{ animationDelay: '80ms' }}>
                        <summary className="cursor-pointer text-[13px] font-bold text-venflo-gray-900">Artwork</summary>
                        <div className="mt-5 space-y-5">
                          <div>
                            <label htmlFor="asset-artwork" className="mb-2 block text-[12px] font-semibold text-venflo-gray-700">Artwork preset</label>
                            <div className="relative">
                              <select id="asset-artwork" aria-label="Artwork" value={assetForm.Asset_ArtworkKey || ''} disabled={uploadingArtwork || assetSaving}
                                onChange={e => { setArtworkFileName(''); setAssetForm({ ...assetForm, Asset_ArtworkKey: e.target.value || null, Asset_ArtworkImage: null }); }}
                                className="h-11 w-full appearance-none rounded-lg border border-venflo-border bg-white pl-3.5 pr-10 text-[13px] text-venflo-gray-900 outline-none transition-[border-color,box-shadow] duration-150 focus:border-venflo-blue focus:ring-2 focus:ring-venflo-blue/20">
                                <option value="">{assetForm.Asset_ArtworkImage ? 'Custom artwork' : 'Automatic'}</option>
                                {ARTWORK_CATALOG.map(item => <option key={item.key} value={item.key}>{item.label}</option>)}
                              </select>
                              <IconChevronDown size={10} className="pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 text-venflo-text-soft" />
                            </div>
                          </div>
                          <div
                            aria-busy={uploadingArtwork}
                            onClick={() => artworkInputRef.current?.click()}
                            onDragOver={(event) => event.preventDefault()}
                            onDrop={(event) => {
                              event.preventDefault();
                              if (event.dataTransfer.files?.length) uploadArtwork({ target: { files: event.dataTransfer.files, value: '' } });
                            }}
                            className="cursor-pointer rounded-xl border border-dashed border-venflo-border bg-venflo-gray-50 px-5 py-5 transition-colors hover:border-venflo-blue/50 focus-within:border-venflo-blue"
                          >
                            <div className="flex items-center gap-3">
                              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-venflo-blue-tint text-venflo-blue" aria-hidden="true">
                                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
                                  <path d="M12 16V4m-4 4 4-4 4 4M4 15v4a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-4" />
                                </svg>
                              </span>
                              <p className="min-w-0 flex-1 text-[12.5px] font-semibold text-venflo-gray-900">Upload custom artwork</p>
                              <button type="button" onClick={(event) => { event.stopPropagation(); artworkInputRef.current?.click(); }} disabled={uploadingArtwork || assetSaving}
                                className="shrink-0 rounded-lg border border-venflo-blue bg-white px-3.5 py-2 text-[12px] font-semibold text-venflo-blue transition-colors hover:bg-venflo-blue-tint focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-venflo-blue disabled:cursor-wait disabled:opacity-50">
                                {uploadingArtwork ? 'Preparing…' : assetForm.Asset_ArtworkImage ? 'Replace file' : 'Choose file'}
                              </button>
                              <input ref={artworkInputRef} id="asset-artwork-upload" aria-label="Upload custom artwork" type="file" accept=".svg,image/svg+xml,image/png,image/jpeg,image/webp" className="hidden"
                                onChange={uploadArtwork} disabled={uploadingArtwork || assetSaving} />
                              {assetForm.Asset_ArtworkImage && <button type="button" disabled={uploadingArtwork || assetSaving} className="shrink-0 text-[12px] font-semibold text-venflo-red"
                                onClick={(event) => { event.stopPropagation(); setArtworkFileName(''); setAssetForm({ ...assetForm, Asset_ArtworkImage: null }); }}>Remove</button>}
                            </div>
                            <p id="asset-artwork-file-status" role="status" className="mt-2 truncate text-[12px] text-venflo-text-soft">
                              {uploadingArtwork ? 'Preparing your file…' : artworkFileName || (assetForm.Asset_ArtworkImage
                                ? assetForm.Asset_ArtworkImage.startsWith('data:image/svg+xml;') ? 'Saved SVG artwork' : 'Saved custom artwork'
                                : 'No file selected')}
                            </p>
                            <p id="asset-artwork-upload-help" className="mt-1 text-[12px] text-venflo-text-soft">SVG up to 1 MB; PNG, JPEG, or WebP up to 8 MB.</p>
                          </div>
                        </div>
                      </details>

                      <details className="group vf-section-in pt-8" style={{ animationDelay: '120ms' }}>
                        <summary className="flex cursor-pointer list-none items-center justify-between gap-4 text-[13px] font-bold text-venflo-gray-900">
                          <span>Simulation behavior</span>
                          <span className="flex min-w-0 items-center gap-2 text-[12px] font-normal text-venflo-text-soft">
                            <span className="truncate">{behaviorSummary}</span>
                            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" className="shrink-0 transition-transform duration-150 group-open:rotate-180" aria-hidden="true">
                              <path d="M6 9l6 6 6-6" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
                            </svg>
                          </span>
                        </summary>
                        <div className="mt-5">
                          <AssetBehaviorEditor value={assetForm.Asset_BehaviorRules} onChange={value => {
                            setBehaviorChanged(true);
                            setAssetForm(form => ({ ...form, Asset_BehaviorRules: value }));
                          }} />
                        </div>
                      </details>
                    </div>

                    <aside className="asset-preview-sticky order-first self-start space-y-4 md:order-none">
                      <div className="rounded-xl border border-venflo-border bg-white p-5">
                        <h4 className="text-[13px] font-bold text-venflo-gray-900">Live preview</h4>
                        <div className="mt-4 flex min-h-40 items-center justify-center rounded-lg bg-venflo-bg p-5">
                          <AssetThumbnail asset={assetForm} style={{
                            width: Math.max(1, 110 * assetForm.Asset_Dimensions.width / Math.max(assetForm.Asset_Dimensions.width, assetForm.Asset_Dimensions.height, 0.01)),
                            height: Math.max(1, 110 * assetForm.Asset_Dimensions.height / Math.max(assetForm.Asset_Dimensions.width, assetForm.Asset_Dimensions.height, 0.01)),
                            border: '1px dashed #A4B2C2',
                          }} />
                        </div>
                        <div className="mt-4 flex items-center justify-center gap-2 text-[12px] text-venflo-text-soft">
                          <span className="h-4 w-4 rounded border border-venflo-border" style={{ backgroundColor: assetForm.Asset_Color }} aria-hidden="true" />
                          {assetForm.Asset_Color}
                        </div>
                        <p className="mt-1 text-center text-[12px] text-venflo-text-soft">{assetForm.Asset_Dimensions.width} m × {assetForm.Asset_Dimensions.height} m footprint</p>
                      </div>

                      {assetModal.mode === 'edit' && (
                        <div className="flex items-start gap-2 rounded-xl border border-venflo-blue/20 bg-venflo-blue-tint p-4 text-[12px] leading-relaxed text-venflo-blue">
                          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" className="mt-0.5 flex-shrink-0" aria-hidden="true"><circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="1.7"/><path d="M12 11v5M12 8h.01" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round"/></svg>
                          <span>Changes affect future simulations in every project where this asset is placed. Saved simulation runs retain their original inputs.</span>
                        </div>
                      )}
                    </aside>
                  </div>
                </fieldset>
              {assetScrollEdges.bottom && <div className="asset-modal-fade-bottom" aria-hidden="true" />}
            </div>

            <div className="flex flex-shrink-0 items-center justify-end gap-3 border-t border-venflo-border bg-white px-6 py-4 sm:px-8">
              <button type="button" disabled={assetSaving || uploadingArtwork} onClick={closeAssetModal}
                className="h-10 rounded-lg border border-venflo-border px-4 text-[12.5px] font-semibold text-venflo-text transition-colors hover:bg-venflo-gray-50 active:bg-venflo-gray-100 disabled:opacity-50">Cancel</button>
              <button type="button" onClick={saveAsset} disabled={assetSaving || uploadingArtwork || !assetFormValid || !assetDirty}
                className="h-10 rounded-lg bg-venflo-blue px-5 text-[12.5px] font-bold text-white transition-colors hover:bg-venflo-blue-light active:bg-venflo-blue-dark disabled:cursor-not-allowed disabled:opacity-50">
                {assetSaving ? 'Saving…' : assetModal.mode === 'create' ? 'Create Asset' : 'Save Changes'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ============ Delete Asset modal ============ */}
      {deleteAssetTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center" style={{ background: 'rgba(14,23,64,0.55)' }} onClick={() => setDeleteAssetTarget(null)}>
          <div className="bg-white rounded-xl w-[440px]" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between p-5 border-b border-venflo-border">
              <h3 className="text-[15px] font-bold text-venflo-red">Delete Asset</h3>
              <button onClick={() => setDeleteAssetTarget(null)} className="text-venflo-text-soft">✕</button>
            </div>
            <div className="p-5">
              <div className="bg-venflo-red-tint border border-[#F3C9C9] rounded-lg p-4 text-[12.5px] text-venflo-red leading-relaxed">
                Deleting <strong>{deleteAssetTarget.Asset_Name}</strong> will remove it from the library. Assets used in a project cannot be deleted. This cannot be undone.
              </div>
            </div>
            {assetError && <p role="alert" className="px-5 text-sm text-venflo-red">{assetError}</p>}
            <div className="p-5 border-t border-venflo-border flex justify-end gap-3">
              <button onClick={() => setDeleteAssetTarget(null)} className="px-4 py-2 border border-venflo-border rounded-lg text-[12px] font-semibold text-venflo-text hover:bg-[#F7F8FC]">Cancel</button>
              <button onClick={confirmDeleteAsset} disabled={assetSaving} className="px-5 py-2 bg-venflo-red text-white rounded-lg text-[12px] font-bold hover:bg-red-700 disabled:opacity-50">{assetSaving ? 'Deleting…' : 'Delete Asset'}</button>
            </div>
          </div>
        </div>
      )}

      {/* ============ Venue Type editor ============ */}
      {vtModal && (
        <AdminVenueTemplateCanvasEditor
          venueType={vtModal.mode === 'edit' ? vtModal.vt : null}
          onCancel={() => setVtModal(null)}
          onSubmit={saveVenueType}
        />
      )}

      {/* ============ Delete Venue Type modal ============ */}
      {deleteVtTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center" style={{ background: 'rgba(14,23,64,0.55)' }} onClick={() => setDeleteVtTarget(null)}>
          <div className="bg-white rounded-xl w-[440px]" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between p-5 border-b border-venflo-border">
              <h3 className="text-[15px] font-bold text-venflo-red">Delete Venue Type</h3>
              <button onClick={() => setDeleteVtTarget(null)} className="text-venflo-text-soft">✕</button>
            </div>
            <div className="p-5">
              <div className="bg-venflo-red-tint border border-[#F3C9C9] rounded-lg p-4 text-[12.5px] text-venflo-red leading-relaxed">
                Deleting <strong>{deleteVtTarget.VenuT_Name}</strong> removes it as a starting template.
                Projects that already hold their own room geometry keep it; projects that relied on this
                template fall back to the default room until a room is defined. This cannot be undone.
              </div>
            </div>
            <div className="p-5 border-t border-venflo-border flex justify-end gap-3">
              <button onClick={() => setDeleteVtTarget(null)} className="px-4 py-2 border border-venflo-border rounded-lg text-[12px] font-semibold text-venflo-text hover:bg-[#F7F8FC]">Cancel</button>
              <button onClick={confirmDeleteVenueType} disabled={venueTypeStatus === 'saving'}
                className="px-5 py-2 bg-venflo-red text-white rounded-lg text-[12px] font-bold hover:bg-red-700 disabled:opacity-50">Delete Venue Type</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
