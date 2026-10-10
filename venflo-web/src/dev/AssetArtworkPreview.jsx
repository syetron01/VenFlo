/** Development-only entry; excluded from the production application's bundle. */
import { useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Stage, Layer, Group } from 'react-konva';
import AssetSprite from '../features/canvas/AssetSprite';
import AssetThumbnail from '../components/AssetThumbnail';
import { ARTWORK_CATALOG, preloadArtwork } from '../utils/assetArtwork';
import { configureStore } from '@reduxjs/toolkit';
import { Provider } from 'react-redux';
import assetReducer from '../store/assetSlice';
import DisplayManagement from '../features/admin/DisplayManagement';
import { canvasApi } from '../api/endpoints';
import '../index.css';

// Preview rows are fixtures, so never send their IDs to the real database.
for (const name of ['createAsset', 'updateAsset', 'deleteAsset', 'createVenueType', 'updateVenueType', 'deleteVenueType', 'duplicateVenueType']) {
  canvasApi[name] = async () => { throw new Error('Preview only. Open Display Management in the app to save changes.'); };
}

const dimensions = [[1.5,1.5],[2.4,0.9],[0.45,0.45],[2,0.8],[0.8,0.8],[4,3],[8,4],[3,3],[2,0.6],[3,0.8],[0.3,0.2],[0.4,0.3],[0.3,0.1]];
const assets = ARTWORK_CATALOG.map((item, i) => ({ Asset_ID: i + 1, Asset_Name: item.name,
  Asset_ArtworkKey: item.key, Asset_ArtworkImage: null, Asset_Color: '#637185',
  Asset_Width: dimensions[i][0], Asset_Length: dimensions[i][1],
  Asset_Dimensions: { width: dimensions[i][0], height: dimensions[i][1] },
  Asset_Category: i < 5 ? 'Furniture & Seating' : i < 10 ? 'Structures' : 'Signage & Safety', Asset_IsPro: [3,4,6].includes(i),
}));
const store = configureStore({ reducer: { assets: assetReducer, auth: (state = { currentUser: null }) => state },
  preloadedState: { assets: { ...assetReducer(undefined, {}), assets, venueTypes: [] } },
});

export default function Preview() {
  const [selected, setSelected] = useState(0), [angle, setAngle] = useState(0);
  const [exported, setExported] = useState(''), [tab, setTab] = useState('catalog');
  const stage = useRef(null);
  const asset = assets[selected], ratio = 175 / Math.max(asset.Asset_Width, asset.Asset_Length);
  const width = ratio * asset.Asset_Width, height = ratio * asset.Asset_Length;
  const exportImage = async () => {
    await preloadArtwork([asset]);
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    stage.current.draw();
    setExported(stage.current.toDataURL({ pixelRatio: 2 }));
  };
  return <main className="max-w-[1160px] mx-auto p-6 text-venflo-text">
    <p className="text-xs uppercase tracking-widest text-venflo-text-soft">VenFlo / asset library</p>
    <h1 className="text-3xl font-bold mt-2 mb-2">A furnished floor plan.</h1>
    <p className="text-sm text-venflo-text-soft mb-5">13 overhead assets. Furniture from Kenney’s CC0 catalog, with matching event fixtures.</p>
    <nav className="flex gap-3 mb-6">
      <button className="px-4 py-2 border rounded-lg" onClick={() => setTab('catalog')}>Catalog preview</button>
      <button className="px-4 py-2 border rounded-lg" onClick={() => setTab('admin')}>Admin preview</button>
    </nav>
    {tab === 'admin' ? <Provider store={store}><DisplayManagement /></Provider> : <>
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
        {assets.map((item, i) => <button key={item.Asset_ID} onClick={() => { setSelected(i); setExported(''); }}
          className={`text-left bg-white border rounded-xl p-4 ${i === selected ? 'border-venflo-blue' : 'border-venflo-border'}`}>
          <AssetThumbnail asset={item} className="w-full mb-3" style={{ height: 80 }} />
          <p className="text-xs font-semibold">{item.Asset_Name}</p>
          <p className="text-[11px] text-venflo-text-soft mt-1">{item.Asset_Width} × {item.Asset_Length} m</p>
        </button>)}
      </div>
      <div className="mt-6 bg-white border border-venflo-border rounded-xl p-5">
        <h2 className="font-semibold">{asset.Asset_Name}</h2>
        <p className="text-xs text-venflo-text-soft mt-1">Drag the asset. The dashed outline shows its measured footprint.</p>
        <div className="mt-3 flex flex-wrap items-center gap-4">
          <label className="text-sm">Rotation <select aria-label="Rotation" className="border rounded p-1 ml-2" value={angle} onChange={e => setAngle(Number(e.target.value))}>
            {[0,30,45,90,180,270].map(a => <option key={a} value={a}>{a}°</option>)}
          </select></label>
          <button className="bg-venflo-blue text-white px-4 py-2 rounded-lg text-xs" onClick={exportImage}>Test PNG export</button>
        </div>
        <div className="overflow-auto mt-3" style={{ background: '#F4F7FA' }}>
          <Stage ref={stage} width={480} height={285}><Layer>
            <Group x={220} y={130} offsetX={width/2} offsetY={height/2} rotation={angle} draggable>
              <AssetSprite asset={asset} width={width} height={height} selected label={asset.Asset_Name} />
            </Group>
          </Layer></Stage>
        </div>
        {exported && <div className="mt-4"><p role="status" className="text-sm">PNG export ready</p><img src={exported} alt="Exported asset preview" className="max-w-full w-60" /></div>}
      </div>
    </>}
  </main>;
}
createRoot(document.getElementById('root')).render(<Preview />);
