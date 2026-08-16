import { useCallback, useEffect, useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import { useSelector } from 'react-redux';
import QRCode from 'qrcode';
import { shareApi } from '../../api/endpoints';

/**
 * Response Brief sharing — planner side.
 *
 * Generates the QR code a venue posts at its entrance. Scanning it opens the
 * public Emergency Response Brief (features/share/ResponderBrief.jsx): floor
 * plan, exits, occupant load, modelled evacuation time and open violations,
 * with no account required.
 *
 * One active link per project by design — generating a new code revokes the
 * previous one, which is the behaviour you want when a printed QR leaves the
 * building.
 */
export default function ShareBrief() {
  const { id } = useParams();
  const { projects } = useSelector((state) => state.projects);
  const project = projects.find((p) => String(p.Proj_ID) === String(id));

  const [link, setLink] = useState(null);
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [passcode, setPasscode] = useState('');
  const [usePasscode, setUsePasscode] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [toast, setToast] = useState('');
  const [loading, setLoading] = useState(true);

  const shareUrl = link ? `${window.location.origin}${link.share_path}` : '';

  const showToast = (msg) => {
    setToast(msg);
    setTimeout(() => setToast(''), 2600);
  };

  const renderQr = useCallback(async (url) => {
    if (!url) return setQrDataUrl('');
    try {
      // High error correction: a code taped to a wall gets scuffed, and a
      // brief nobody can scan is worse than no brief.
      const dataUrl = await QRCode.toDataURL(url, {
        errorCorrectionLevel: 'H',
        margin: 2,
        width: 640,
        color: { dark: '#0F1218', light: '#FFFFFF' },
      });
      setQrDataUrl(dataUrl);
    } catch {
      setQrDataUrl('');
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const links = await shareApi.list(id);
        if (cancelled) return;
        const active = links[0] || null;
        setLink(active);
        if (active) await renderQr(`${window.location.origin}${active.share_path}`);
      } catch (err) {
        if (!cancelled) setError(err.message || 'Could not load sharing status.');
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [id, renderQr]);

  const generate = async () => {
    setBusy(true);
    setError('');
    try {
      const created = await shareApi.create(id, usePasscode ? passcode : null);
      setLink(created);
      await renderQr(`${window.location.origin}${created.share_path}`);
      showToast(link ? 'New code generated — the previous one no longer works.' : 'Response brief published.');
    } catch (err) {
      setError(err.message || 'Could not generate the link.');
    } finally {
      setBusy(false);
    }
  };

  const revoke = async () => {
    if (!link) return;
    setBusy(true);
    setError('');
    try {
      await shareApi.revoke(id, link.Shrlk_ID);
      setLink(null);
      setQrDataUrl('');
      showToast('Link revoked. Any printed code is now dead.');
    } catch (err) {
      setError(err.message || 'Could not revoke the link.');
    } finally {
      setBusy(false);
    }
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl);
      showToast('Link copied.');
    } catch {
      showToast('Could not copy — select the link and copy manually.');
    }
  };

  return (
    <div className="max-w-3xl mx-auto space-y-5">
      {toast && (
        <div className="rounded-lg border border-green-200 bg-green-50 p-3 text-sm font-medium text-green-800">
          {toast}
        </div>
      )}
      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm font-medium text-red-800">
          {error}
        </div>
      )}

      <div>
        <h1 className="text-[22px] font-bold text-venflo-gray-900" style={{ fontFamily: "'Space Grotesk', sans-serif" }}>
          Emergency Response Brief
        </h1>
        <p className="mt-0.5 text-[13px] text-venflo-text-soft">
          Publish a QR code for {project?.Proj_Name || 'this venue'}. Fire marshals and responding
          units scan it on site to get the floor plan, exits, occupant load and modelled evacuation
          time — no account needed.
        </p>
      </div>

      {loading ? (
        <p className="py-10 text-center text-sm text-venflo-text-soft">Loading…</p>
      ) : !link ? (
        <div className="rounded-xl border border-venflo-border bg-white p-6">
          <h2 className="text-[15px] font-bold text-venflo-gray-900">Not published</h2>
          <p className="mt-1 text-[13px] text-venflo-text-soft">
            Nobody can view this venue's brief yet. Publishing creates a single-use link and QR code
            you can print and post at the entrance.
          </p>

          <label className="mt-5 flex items-start gap-2.5">
            <input type="checkbox" checked={usePasscode} className="mt-0.5"
                   onChange={(e) => setUsePasscode(e.target.checked)} />
            <span>
              <span className="block text-[13px] font-semibold text-venflo-gray-900">
                Require a passcode
              </span>
              <span className="block text-[11.5px] text-venflo-text-soft">
                Adds a second barrier. Keep it short — a responder has to type it under pressure.
              </span>
            </span>
          </label>

          {usePasscode && (
            <input
              type="text" inputMode="numeric" maxLength={10} value={passcode}
              onChange={(e) => setPasscode(e.target.value)}
              placeholder="4–10 characters"
              className="mt-3 w-48 rounded-lg border border-venflo-border px-3 py-2.5 text-[13px] outline-none focus:ring-2 focus:ring-venflo-blue"
            />
          )}

          <button onClick={generate}
                  disabled={busy || (usePasscode && passcode.length < 4)}
                  className="mt-5 block rounded-lg bg-venflo-blue px-6 py-2.5 text-[13px] font-bold text-white transition-colors hover:bg-venflo-blue-light disabled:opacity-50">
            {busy ? 'Publishing…' : 'Publish response brief'}
          </button>
        </div>
      ) : (
        <div className="rounded-xl border border-venflo-border bg-white p-6">
          <div className="flex items-start justify-between gap-4">
            <div>
              <h2 className="text-[15px] font-bold text-venflo-gray-900">Published</h2>
              <p className="mt-0.5 text-[12.5px] text-venflo-text-soft">
                {link.has_passcode
                  ? 'Protected by a passcode.'
                  : 'Anyone with the link or QR code can view the brief.'}
              </p>
            </div>
            <span className="shrink-0 rounded-full bg-venflo-green-tint px-2.5 py-1 text-[11px] font-bold text-venflo-green">
              LIVE
            </span>
          </div>

          <div className="mt-5 flex flex-col gap-5 sm:flex-row sm:items-start">
            {qrDataUrl && (
              <div className="shrink-0 text-center">
                <img src={qrDataUrl} alt="QR code linking to the emergency response brief"
                     className="h-44 w-44 rounded-lg border border-venflo-border" />
                <a href={qrDataUrl} download={`venflo-response-brief-${id}.png`}
                   className="mt-2 inline-block text-[12px] font-semibold text-venflo-blue hover:underline">
                  Download PNG to print
                </a>
              </div>
            )}

            <div className="min-w-0 flex-1">
              <label className="block text-[11px] font-bold uppercase tracking-wider text-venflo-text-soft">
                Public link
              </label>
              <div className="mt-1.5 flex gap-2">
                <input readOnly value={shareUrl}
                       onFocus={(e) => e.target.select()}
                       className="min-w-0 flex-1 rounded-lg border border-venflo-border bg-venflo-gray-50 px-3 py-2 text-[12px] text-venflo-gray-700 outline-none" />
                <button onClick={copy}
                        className="shrink-0 rounded-lg border border-venflo-border px-3 py-2 text-[12px] font-semibold text-venflo-text hover:bg-venflo-gray-50">
                  Copy
                </button>
              </div>

              <a href={shareUrl} target="_blank" rel="noopener noreferrer"
                 className="mt-3 inline-block text-[12.5px] font-semibold text-venflo-blue hover:underline">
                Preview what responders see →
              </a>

              <div className="mt-5 flex flex-wrap gap-2">
                <button onClick={generate} disabled={busy}
                        className="rounded-lg border border-venflo-border px-4 py-2 text-[12px] font-semibold text-venflo-text hover:bg-venflo-gray-50 disabled:opacity-50">
                  Regenerate code
                </button>
                <button onClick={revoke} disabled={busy}
                        className="rounded-lg border border-[#F3C9C9] px-4 py-2 text-[12px] font-semibold text-venflo-red hover:bg-venflo-red-tint disabled:opacity-50">
                  Revoke
                </button>
              </div>
              <p className="mt-2 text-[11px] text-venflo-text-soft">
                Regenerating invalidates the previous code — reprint anything already posted.
              </p>
            </div>
          </div>
        </div>
      )}

      <div className="rounded-xl border border-venflo-border bg-white p-5">
        <h3 className="text-[13px] font-bold text-venflo-gray-900">What the brief contains</h3>
        <ul className="mt-2 space-y-1 text-[12.5px] text-venflo-text-soft">
          <li>• Floor plan with every egress door marked and measured</li>
          <li>• Expected occupancy against the RA 9514 maximum for the floor area</li>
          <li>• Modelled full-egress time (RSET) and the predicted congestion point</li>
          <li>• Any unresolved critical violations, pinned at their coordinates</li>
        </ul>
        <p className="mt-3 text-[11.5px] text-venflo-text-soft">
          Figures come from the latest{' '}
          <Link to={`/planner/projects/${id}/compliance`} className="font-semibold text-venflo-blue hover:underline">
            compliance check
          </Link>{' '}
          and{' '}
          <Link to={`/planner/projects/${id}/simulation`} className="font-semibold text-venflo-blue hover:underline">
            simulation run
          </Link>
          . Re-run either one to refresh what responders see — the link itself stays the same.
        </p>
      </div>
    </div>
  );
}
