import { useCallback, useEffect, useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import { useSelector } from 'react-redux';
import QRCode from 'qrcode';
import { shareApi } from '../../api/endpoints';
import { isOfflineError, OFFLINE_MESSAGE } from '../../api/client';
import { renderEntrancePoster } from './poster';
import Alert from '../../components/Alert';
import { toast } from '../../utils/toast';
import { TourButton } from '../../components/GuidedTour';
import { SHARE_TOUR_STEPS } from '../planner/screenTours';

/**
 * Share Layout — planner side.
 *
 * Produces the poster a venue tapes up at its entrance. Scanning the QR opens
 * the public Share Layout viewer (features/share/ResponderBrief.jsx):
 * floor plan, exits, occupant load and compliance status, with no account
 * required.
 *
 * One active link per project by design — generating a new code revokes the
 * previous one, which is the behaviour you want when a printed QR leaves the
 * building. Because that also kills every copy already on a wall, both
 * regenerate and revoke ask first.
 *
 * Renders as the standalone /planner/projects/:id/share page, and with
 * `embedded` inside the Layout Editor's Share Layout modal.
 */
const digitsOnly = (value) => String(value ?? '').replace(/\D/g, '').slice(0, 10);
const isValidPasscode = (value) => /^\d{4,10}$/.test(value);

export default function ShareBrief({ embedded = false }) {
  const { id } = useParams();
  const { projects } = useSelector((state) => state.projects);
  const project = projects.find((p) => String(p.Proj_ID) === String(id));

  const [link, setLink] = useState(null);
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [posterUrl, setPosterUrl] = useState('');
  const [passcode, setPasscode] = useState('');
  const [usePasscode, setUsePasscode] = useState(false);
  const [confirming, setConfirming] = useState(null);   // 'regenerate' | 'revoke' | null
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [summary, setSummary] = useState(null);
  const [revealedPasscode, setRevealedPasscode] = useState(null);

  const shareUrl = link ? `${window.location.origin}${link.share_path}` : '';
  const venueName = project?.Proj_VenueName || project?.Proj_Name || 'This venue';

  const showToast = (msg, variant = 'success') => {
    toast.show(msg, { variant, duration: 5000 });
  };

  const renderQr = useCallback(async (url) => {
    if (!url) {
      setQrDataUrl('');
      return '';
    }
    try {
      // High error correction: a code taped to a wall gets scuffed, and a
      // poster nobody can scan is worse than no poster.
      const dataUrl = await QRCode.toDataURL(url, {
        errorCorrectionLevel: 'H',
        margin: 2,
        width: 640,
        color: { dark: '#0F1218', light: '#FFFFFF' },
      });
      setQrDataUrl(dataUrl);
      return dataUrl;
    } catch {
      setQrDataUrl('');
      return '';
    }
  }, []);

  /* The summary is the real shared layout, fetched exactly as a viewer would
     get it — so "what will they see?" is answered with data, not a promise. A
     passcoded link cannot be read back without the code the planner may no
     longer have, so that case honestly says so instead of guessing. */
  const loadSummary = useCallback(async (activeLink) => {
    if (!activeLink || activeLink.has_passcode) {
      setSummary(null);
      return;
    }
    try {
      setSummary(await shareApi.brief(activeLink.Shrlk_Token, null));
    } catch {
      setSummary(null);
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
        if (active) {
          await Promise.all([
            renderQr(`${window.location.origin}${active.share_path}`),
            loadSummary(active),
          ]);
        }
      } catch (err) {
        if (!cancelled) setError(isOfflineError(err) ? OFFLINE_MESSAGE : (err.message || 'Could not load sharing status.'));
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [id, renderQr, loadSummary]);

  /* Compose the printable poster whenever the code changes. */
  useEffect(() => {
    let cancelled = false;
    if (!qrDataUrl || !link) {
      setPosterUrl('');
      return undefined;
    }
    (async () => {
      try {
        const url = await renderEntrancePoster({
          qrDataUrl,
          venueName,
          shareUrl,
          hasPasscode: link.has_passcode,
        });
        if (!cancelled) setPosterUrl(url);
      } catch {
        if (!cancelled) setPosterUrl('');
      }
    })();
    return () => { cancelled = true; };
  }, [qrDataUrl, link, venueName, shareUrl]);

  const generate = async () => {
    const replacing = Boolean(link);
    setBusy(true);
    setError('');
    try {
      const created = await shareApi.create(id, usePasscode && passcode ? passcode : null);
      setLink(created);
      setRevealedPasscode(usePasscode && passcode ? passcode : null);
      setConfirming(null);
      await renderQr(`${window.location.origin}${created.share_path}`);
      await loadSummary(created);
      showToast(replacing
        ? 'New code generated. Reprint the poster — the previous code no longer works.'
        : 'Share Layout published. Print the poster and post it at the entrance.');
    } catch (err) {
      setError(isOfflineError(err) ? OFFLINE_MESSAGE : (err.message || 'Could not generate the link.'));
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
      setPosterUrl('');
      setSummary(null);
      setRevealedPasscode(null);
      setConfirming(null);
      setUsePasscode(false);
      setPasscode('');
      showToast('Link revoked. Any printed code is now dead — take the poster down.');
    } catch (err) {
      setError(isOfflineError(err) ? OFFLINE_MESSAGE : (err.message || 'Could not revoke the link.'));
    } finally {
      setBusy(false);
    }
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl);
      showToast('Link copied to the clipboard.');
    } catch {
      showToast('Could not copy. Select the link and copy it manually.', 'warning');
    }
  };

  /* Rotating the passcode must not cost the planner their QR codes, so this
     updates the hash on the existing token instead of re-minting the link. */
  const changePasscode = async () => {
    if (!link) return;
    setBusy(true);
    setError('');
    try {
      const updated = await shareApi.updatePasscode(
        id, link.Shrlk_ID, usePasscode && passcode ? passcode : null);
      setLink(updated);
      setRevealedPasscode(usePasscode && passcode ? passcode : null);
      setConfirming(null);
      setPasscode('');
      showToast(usePasscode
        ? 'Passcode changed. The QR code is unchanged — the old passcode no longer works.'
        : 'Passcode removed. The link is now open to anyone with the URL — the QR code still works.');
    } catch (err) {
      setError(isOfflineError(err) ? OFFLINE_MESSAGE : (err.message || 'Could not update the passcode.'));
    } finally {
      setBusy(false);
    }
  };

  const copyPasscode = async () => {
    try {
      await navigator.clipboard.writeText(revealedPasscode);
      showToast('Passcode copied. It will not be shown again after you leave this page.');
    } catch {
      showToast('Could not copy. Write the passcode down before leaving.', 'warning');
    }
  };

  // Warn only when the project is actually loaded — landing here straight
  // from a URL leaves the store empty, and "never checked" would be a lie.
  const neverChecked = Boolean(project) && !project.Proj_LastCheckedAt;

  return (
    <div className={embedded ? 'space-y-5' : 'space-y-5 pb-10'}>
      {error && (
        <Alert variant="error" onDismiss={() => setError('')} autoDismiss={6000}>
          {error}
        </Alert>
      )}

      <header>
        <div className="flex flex-wrap items-center gap-3">
          {!embedded && (
            <h1 className="text-[22px] font-bold text-venflo-gray-900" style={{ fontFamily: "'Space Grotesk', sans-serif" }}>
              Share Layout
            </h1>
          )}
          {!loading && (
            <span className={`shrink-0 rounded-full px-3 py-1 text-[11px] font-bold tracking-wide ${
              link
                ? 'bg-venflo-green-tint text-venflo-green'
                : 'border border-venflo-gray-300 bg-venflo-gray-50 text-venflo-text-soft'
            }`}>
              {link ? 'LIVE' : 'NOT PUBLISHED'}
            </span>
          )}
          {!embedded && <TourButton steps={SHARE_TOUR_STEPS} />}
        </div>
        <p className="mt-2 max-w-[820px] text-[13px] leading-relaxed text-venflo-text-soft">
          Share the floor plan of {venueName} by link or QR code. Reviewers — clients, venue
          operators, BFP inspectors — open it without an account to see the plan, exits,
          occupant load and compliance status.
        </p>
      </header>

      {/* The shared layout only reports what the engine has actually computed. If no
          check has run, viewers get a page full of dashes — so say it here
          rather than letting a reviewer find out after sending it on. */}
      {!loading && neverChecked && (
        <div className="rounded-xl border border-venflo-accent/40 bg-venflo-accent-light p-4">
          <p className="text-[13px] font-bold text-venflo-gray-900">
            This venue has never passed a compliance check
          </p>
          <p className="mt-1 text-[12.5px] leading-relaxed text-venflo-gray-700">
            The shared layout reports only what the engine has computed. Until you{' '}
            <Link to={`/planner/projects/${id}/compliance`} className="font-semibold text-venflo-blue hover:underline">
              run a violation check
            </Link>
            , viewers will see no compliance result and no verification date.
          </p>
        </div>
      )}

      {loading ? (
        <div className="rounded-xl border border-venflo-border bg-white p-6">
          <div className="h-4 w-40 animate-pulse rounded bg-venflo-gray-100" />
          <div className="mt-3 h-3 w-72 animate-pulse rounded bg-venflo-gray-100" />
          <div className="mt-6 h-9 w-48 animate-pulse rounded bg-venflo-gray-100" />
        </div>
      ) : !link ? (
        <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-[1fr_340px]">
          <div className="space-y-5">
            <section className="rounded-[18px] border border-venflo-border bg-white px-6 py-5" data-tour="share-publish">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-[15px] font-bold text-venflo-gray-900">Publish the share layout</h2>
                <span className="rounded-md bg-venflo-gray-50 px-2.5 py-1 text-[11px] font-semibold text-venflo-text-soft">
                  Read-only · No account needed
                </span>
              </div>
              <p className="mt-1.5 max-w-xl text-[13px] leading-relaxed text-venflo-text-soft">
                Publishing creates one public link and the printable entrance poster that carries it.
                Nobody can reach this venue&apos;s shared layout until you publish.
              </p>

              <div className="mt-4 rounded-xl border border-venflo-border bg-[#F8FAFC] px-4 py-3.5">
                <PasscodeChoice
                  enabled={usePasscode}
                  onToggle={setUsePasscode}
                  value={passcode}
                  onChange={(next) => setPasscode(digitsOnly(next))}
                />
              </div>

              <div className="mt-5 flex flex-wrap items-center gap-3">
                <button
                  onClick={generate}
                  data-tour="share-publish-btn"
                  disabled={busy || (usePasscode && !isValidPasscode(passcode))}
                  className="rounded-lg bg-venflo-blue px-6 py-2.5 text-[13px] font-bold text-white transition-colors hover:bg-venflo-blue-light disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {busy ? 'Publishing…' : 'Publish layout link'}
                </button>
                {usePasscode && !isValidPasscode(passcode) && (
                  <p className="text-[11.5px] text-venflo-text-soft">
                    Enter 4–10 digits (numbers only), or turn the passcode off.
                  </p>
                )}
              </div>
            </section>

            <section className="rounded-[18px] border border-venflo-border bg-white px-6 py-5">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h2 className="text-[15px] font-bold text-venflo-gray-900">What viewers see</h2>
                <span className="text-[11.5px] text-venflo-text-soft">
                  Live data from {venueName}
                </span>
              </div>

              <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="rounded-xl border border-venflo-border bg-[#FAFBFD] p-3.5">
                  <div className="flex items-center gap-2 text-[12.5px] font-bold text-venflo-gray-900">
                    <span className="flex h-6 w-6 items-center justify-center rounded-md bg-venflo-navy-tint text-[11px] font-bold text-venflo-blue">1</span>
                    Interactive floor plan
                  </div>
                  <p className="mt-1.5 text-[12px] leading-relaxed text-venflo-text-soft">
                    Pan-and-zoom venue drawing with lettered exit doors (A, B, C…) for quick on-site walkthroughs.
                  </p>
                </div>
                <div className="rounded-xl border border-venflo-border bg-[#FAFBFD] p-3.5">
                  <div className="flex items-center gap-2 text-[12.5px] font-bold text-venflo-gray-900">
                    <span className="flex h-6 w-6 items-center justify-center rounded-md bg-venflo-navy-tint text-[11px] font-bold text-venflo-blue">2</span>
                    Occupancy &amp; exit capacity
                  </div>
                  <p className="mt-1.5 text-[12px] leading-relaxed text-venflo-text-soft">
                    Expected headcount ({project?.Proj_Occupancy ?? '—'}) compared against the RA 9514 allowable maximum.
                  </p>
                </div>
                <div className="rounded-xl border border-venflo-border bg-[#FAFBFD] p-3.5">
                  <div className="flex items-center gap-2 text-[12.5px] font-bold text-venflo-gray-900">
                    <span className="flex h-6 w-6 items-center justify-center rounded-md bg-venflo-navy-tint text-[11px] font-bold text-venflo-blue">3</span>
                    RA 9514 compliance status
                  </div>
                  <p className="mt-1.5 text-[12px] leading-relaxed text-venflo-text-soft">
                    {project?.Proj_SafetyScore != null
                      ? `Current safety score: ${Math.round(project.Proj_SafetyScore)}%. Updates automatically when re-checked.`
                      : 'Shows the latest safety score and verification timestamp once a check runs.'}
                  </p>
                </div>
                <div className="rounded-xl border border-venflo-border bg-[#FAFBFD] p-3.5">
                  <div className="flex items-center gap-2 text-[12.5px] font-bold text-venflo-gray-900">
                    <span className="flex h-6 w-6 items-center justify-center rounded-md bg-venflo-navy-tint text-[11px] font-bold text-venflo-blue">4</span>
                    Always up to date
                  </div>
                  <p className="mt-1.5 text-[12px] leading-relaxed text-venflo-text-soft">
                    Edit your layout or rotate the passcode anytime without reprinting your entrance QR poster.
                  </p>
                </div>
              </div>
            </section>
          </div>

          <aside className="rounded-[18px] border border-venflo-border bg-white p-5">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-[14px] font-bold text-venflo-gray-900">Entrance poster preview</h2>
              <span className="rounded-full bg-venflo-gray-100 px-2 py-0.5 text-[10px] font-semibold text-venflo-text-soft">
                Draft
              </span>
            </div>
            <p className="mt-1 text-[12px] text-venflo-text-soft">
              Generated automatically with a scannable QR code once you publish.
            </p>

            <div className="mt-4 rounded-xl border border-dashed border-venflo-gray-300 bg-[#F8FAFC] p-5 text-center">
              <div className="text-[10px] font-bold uppercase tracking-[0.14em] text-venflo-blue">
                VenFlo · RA 9514
              </div>
              <div className="mt-1 truncate text-[13.5px] font-bold text-venflo-gray-900">
                {venueName}
              </div>
              <div className="mx-auto mt-4 flex h-32 w-32 flex-col items-center justify-center rounded-xl border border-venflo-border bg-white text-venflo-text-soft shadow-xs">
                <svg width="34" height="34" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                  <rect x="3" y="3" width="7" height="7" rx="1.2" stroke="currentColor" strokeWidth="1.6" />
                  <rect x="14" y="3" width="7" height="7" rx="1.2" stroke="currentColor" strokeWidth="1.6" />
                  <rect x="3" y="14" width="7" height="7" rx="1.2" stroke="currentColor" strokeWidth="1.6" />
                  <path d="M14 14h3v3h-3zM18 18h3v3h-3zM14 20h2M20 14v2" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
                </svg>
                <span className="mt-2 text-[10.5px] font-semibold">QR activates on publish</span>
              </div>
              <div className="mt-3 text-[11px] text-venflo-text-soft">
                {usePasscode ? 'Passcode gate enabled' : 'Open access via link or QR'}
              </div>
            </div>
          </aside>
        </div>
      ) : (
        <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-[1fr_340px]">
          <div className="space-y-5">
            <section className="rounded-[18px] border border-venflo-border bg-white px-6 py-5" data-tour="share-link">
              <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                <h2 className="text-[15px] font-bold text-venflo-gray-900">Public link</h2>
                <p className="text-[11.5px] text-venflo-text-soft">
                  Published {ago(link.Shrlk_CreatedAt) || 'recently'}
                  {link.has_passcode ? ' · passcode required' : ' · open to anyone with the link'}
                </p>
              </div>

              <div className="mt-3 flex gap-2">
                <input
                  readOnly
                  value={shareUrl}
                  aria-label="Public Share Layout link"
                  onFocus={(e) => e.target.select()}
                  className="h-[46px] min-w-0 flex-1 truncate rounded-lg border border-venflo-border bg-venflo-gray-50 px-3 font-mono text-[12px] text-venflo-gray-700 outline-none focus:ring-2 focus:ring-venflo-blue"
                />
                <button
                  onClick={copy}
                  data-tour="share-copy"
                  className="h-[46px] shrink-0 rounded-lg bg-venflo-blue px-5 text-[12.5px] font-bold text-white transition-colors hover:bg-venflo-blue-light focus:outline-none focus-visible:ring-2 focus-visible:ring-venflo-blue focus-visible:ring-offset-2"
                >
                  Copy
                </button>
              </div>

              {revealedPasscode && (
                <div className="mt-3 rounded-lg border border-venflo-accent/40 bg-venflo-accent-light p-3">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-venflo-text-soft">
                    Your passcode — shown once
                  </p>
                  <div className="mt-2 flex gap-2">
                    <code className="min-w-0 flex-1 rounded-lg border border-venflo-border bg-white px-3 py-2 font-mono text-[14px] tracking-widest text-venflo-gray-900">
                      {revealedPasscode}
                    </code>
                    <button
                      onClick={copyPasscode}
                      aria-label="Copy passcode"
                      className="shrink-0 rounded-lg border border-venflo-border bg-white px-3.5 py-2 text-[12px] font-semibold text-venflo-text hover:bg-venflo-gray-50"
                    >
                      Copy
                    </button>
                  </div>
                  <p className="mt-2 text-[11px] leading-relaxed text-venflo-text-soft">
                    It cannot be read back after you leave this page. Use “Change passcode” below
                    if you lose it.
                  </p>
                </div>
              )}

              <a
                href={shareUrl}
                target="_blank"
                rel="noopener noreferrer"
                data-tour="share-preview"
                className="mt-3 inline-block text-[12.5px] font-semibold text-venflo-blue hover:underline"
              >
                Open what viewers see ↗
              </a>
            </section>

            {/* What is live right now, read back from the public endpoint. */}
            <section className="rounded-[18px] border border-venflo-border bg-white px-6 py-5">
              <h2 className="text-[15px] font-bold text-venflo-gray-900">Live right now</h2>
              {link.has_passcode ? (
                <p className="mt-2 text-[12.5px] leading-relaxed text-venflo-text-soft">
                  This link is passcode-protected, so its contents cannot be read back here. Open
                  the preview above and enter the passcode to check it.
                </p>
              ) : summary ? (
                <>
                  <dl className="mt-4 grid grid-cols-2 gap-[14px] sm:grid-cols-4">
                    <Figure
                      label="Occupants"
                      value={summary.occupancy.expected ?? '—'}
                      sub={summary.occupancy.code_maximum ? `max ${summary.occupancy.code_maximum}` : 'no maximum'}
                      alarm={summary.occupancy.over_capacity}
                    />
                    <Figure
                      label="Exits"
                      value={summary.exits.length}
                      sub={countUndersized(summary.exits)
                        ? `${countUndersized(summary.exits)} undersized`
                        : 'all compliant'}
                      alarm={countUndersized(summary.exits) > 0 || summary.exits.length === 0}
                    />
                    <Figure
                      label="Compliance"
                      value={summary.compliance.safety_score != null
                        ? `${Math.round(summary.compliance.safety_score)}%`
                        : '—'}
                      sub={summary.compliance.last_checked_at ? 'RA 9514 checks' : 'not yet checked'}
                      alarm={!summary.compliance.last_checked_at}
                    />
                    <Figure
                      label="Open criticals"
                      value={summary.compliance.unresolved_critical ?? 0}
                      sub={`${summary.compliance.unresolved_total ?? 0} unresolved total`}
                      alarm={(summary.compliance.unresolved_critical ?? 0) > 0}
                    />
                  </dl>
                  <p className="mt-4 text-[12.5px] leading-relaxed text-venflo-text-soft">
                    Compliance last verified {ago(summary.compliance.last_checked_at) || 'never'}.
                    The figures refresh whenever the compliance check re-runs — the link and every
                    printed code stay the same.
                  </p>
                </>
              ) : (
                <p className="mt-2 text-[12.5px] text-venflo-text-soft">
                  Could not read the published layout back. Open the preview to check it.
                </p>
              )}
            </section>

            {/* Both actions break every printed copy, so neither is one click. */}
            <section className="rounded-[18px] border border-venflo-border bg-white px-6 py-5" data-tour="share-code">
              <h2 className="text-[15px] font-bold text-venflo-gray-900">Manage the code</h2>

              {confirming === null && (
                <>
                  <div className="mt-4 flex flex-wrap gap-2">
                    <button
                      onClick={() => setConfirming('regenerate')}
                      disabled={busy}
                      data-tour="share-regenerate"
                      className="h-10 rounded-lg border border-venflo-border px-4 text-[12px] font-semibold text-venflo-text hover:bg-venflo-gray-50 disabled:opacity-50"
                    >
                      Generate a new code
                    </button>
                    <button
                      onClick={() => {
                        setUsePasscode(Boolean(link.has_passcode));
                        setPasscode('');
                        setConfirming('passcode');
                      }}
                      disabled={busy}
                      data-tour="share-passcode"
                      className="h-10 rounded-lg border border-venflo-border px-4 text-[12px] font-semibold text-venflo-text hover:bg-venflo-gray-50 disabled:opacity-50"
                    >
                      Change passcode
                    </button>
                    <button
                      onClick={() => setConfirming('revoke')}
                      disabled={busy}
                      data-tour="share-revoke"
                      className="h-10 rounded-lg border border-venflo-red/30 px-4 text-[12px] font-semibold text-venflo-red hover:bg-venflo-red-tint disabled:opacity-50"
                    >
                      Revoke
                    </button>
                  </div>
                  <p className="mt-3 text-[12.5px] leading-relaxed text-venflo-text-soft">
                    Change the passcode without touching the QR code. Generate a new code if the
                    poster has left the building. Revoke to take the layout offline entirely.
                  </p>
                </>
              )}

              {confirming === 'regenerate' && (
                <Confirm
                  title="Generate a new code?"
                  body="The current code stops working the moment the new one exists. Every poster already printed or posted has to be replaced."
                  action="Generate and replace"
                  busy={busy}
                  disabled={usePasscode && !isValidPasscode(passcode)}
                  onConfirm={generate}
                  onCancel={() => setConfirming(null)}
                >
                  <PasscodeChoice
                    enabled={usePasscode}
                    onToggle={setUsePasscode}
                    value={passcode}
                    onChange={(next) => setPasscode(digitsOnly(next))}
                    compact
                    note={link.has_passcode
                      ? 'The current link has a passcode. Leave this off and the new one will be open to anyone.'
                      : null}
                  />
                </Confirm>
              )}

              {confirming === 'passcode' && (
                <Confirm
                  title={usePasscode ? 'Change the passcode?' : 'Remove the passcode?'}
                  body={usePasscode
                    ? 'The current passcode stops working immediately. The link and every printed QR code stay valid.'
                    : 'The shared layout becomes readable by anyone with the link or a printed QR code. The link itself stays valid.'}
                  action={usePasscode ? 'Update passcode' : 'Remove passcode'}
                  busy={busy}
                  disabled={usePasscode && !isValidPasscode(passcode)}
                  onConfirm={changePasscode}
                  onCancel={() => {
                    setConfirming(null);
                    setUsePasscode(false);
                    setPasscode('');
                  }}
                >
                  <PasscodeChoice
                    enabled={usePasscode}
                    onToggle={setUsePasscode}
                    value={passcode}
                    onChange={(next) => setPasscode(digitsOnly(next))}
                    compact
                    note={usePasscode && !link.has_passcode
                      ? 'Reprint the poster afterwards so its passcode notice matches.'
                      : link.has_passcode
                        ? 'Enter a new numeric code (4–10 digits), or turn this off to make the link open.'
                        : null}
                  />
                </Confirm>
              )}

              {confirming === 'revoke' && (
                <Confirm
                  title="Revoke this link?"
                  body="The shared layout goes offline immediately and every printed QR code becomes dead. Anyone scanning the poster at the entrance will get an error."
                  action="Revoke the link"
                  destructive
                  busy={busy}
                  onConfirm={revoke}
                  onCancel={() => setConfirming(null)}
                />
              )}
            </section>
          </div>

          {/* The poster is the product of this screen, so it keeps its own
              column: it is what actually ends up on the wall. */}
          <section className="rounded-[18px] border border-venflo-border bg-white px-6 py-5">
            <h2 className="text-[12.5px] font-bold text-venflo-text-soft">
              Entrance poster
            </h2>
            {posterUrl ? (
              <div className="mt-3 rounded-xl border border-venflo-border p-2">
                <img
                  src={posterUrl}
                  alt={`Printable entrance poster for ${venueName}, showing the Share Layout QR code`}
                  className="block w-full rounded-lg"
                />
              </div>
            ) : (
              <div className="mt-3 aspect-[1240/1754] w-full animate-pulse rounded-xl border border-venflo-border bg-venflo-gray-100" />
            )}

            <a
              href={posterUrl || '#'}
              download={`venflo-share-layout-poster-${id}.png`}
              aria-disabled={!posterUrl}
              data-tour="share-poster"
              className={`mt-4 block h-11 rounded-lg px-4 py-3 text-center text-[13px] font-bold text-white transition-colors ${
                posterUrl ? 'bg-venflo-blue hover:bg-venflo-blue-light' : 'pointer-events-none bg-venflo-gray-300'
              }`}
            >
              Download poster (A4 PNG)
            </a>
            {qrDataUrl && (
              <a
                href={qrDataUrl}
                download={`venflo-share-layout-qr-${id}.png`}
                data-tour="share-qr"
                className="mt-3 block text-center text-[12.5px] font-semibold text-venflo-blue hover:underline"
              >
                Download the QR code on its own
              </a>
            )}
          </section>
        </div>
      )}

    </div>
  );
}

/* ------------------------------------------------------------------ atoms */

function PasscodeChoice({ enabled, onToggle, value, onChange, compact, note }) {
  return (
    <div className={compact ? 'mt-3' : 'mt-5'}>
      <label className="flex items-start gap-2.5">
        <input
          type="checkbox"
          checked={enabled}
          onChange={(e) => onToggle(e.target.checked)}
          className="mt-0.5 accent-venflo-blue"
        />
        <span>
          <span className="block text-[13px] font-semibold text-venflo-gray-900">
            Require a passcode
          </span>
          <span className="block text-[11.5px] leading-relaxed text-venflo-text-soft">
            Adds a second barrier. Keep it short — a reviewer has to type it from the poster, and
            venue staff have to be able to recite it.
          </span>
        </span>
      </label>

      {note && <p className="mt-2 pl-6 text-[11.5px] text-venflo-text-soft">{note}</p>}

      {enabled && (
        <input
          type="text"
          inputMode="numeric"
          pattern="[0-9]*"
          maxLength={10}
          value={value}
          onChange={(e) => onChange(digitsOnly(e.target.value))}
          placeholder="4–10 digits"
          aria-label="Passcode"
          className="mt-3 ml-6 w-48 rounded-lg border border-venflo-border px-3 py-2.5 font-mono text-[13px] tracking-widest outline-none focus:ring-2 focus:ring-venflo-blue"
        />
      )}
    </div>
  );
}

function Confirm({ title, body, action, destructive, busy, disabled, onConfirm, onCancel, children }) {
  return (
    <div className={`mt-3 rounded-lg border p-4 ${
      destructive ? 'border-venflo-red/30 bg-venflo-red-tint' : 'border-venflo-accent/40 bg-venflo-accent-light'
    }`}>
      <p className="text-[13px] font-bold text-venflo-gray-900">{title}</p>
      <p className="mt-1 text-[12.5px] leading-relaxed text-venflo-gray-700">{body}</p>
      {children}
      <div className="mt-4 flex flex-wrap gap-2">
        <button
          onClick={onConfirm}
          disabled={busy || disabled}
          className={`rounded-lg px-4 py-2 text-[12px] font-bold text-white disabled:opacity-50 ${
            destructive ? 'bg-venflo-red hover:opacity-90' : 'bg-venflo-blue hover:bg-venflo-blue-light'
          }`}
        >
          {busy ? 'Working…' : action}
        </button>
        <button
          onClick={onCancel}
          disabled={busy}
          className="rounded-lg border border-venflo-border bg-white px-4 py-2 text-[12px] font-semibold text-venflo-text hover:bg-venflo-gray-50 disabled:opacity-50"
        >
          Keep it as it is
        </button>
      </div>
    </div>
  );
}

function Figure({ label, value, sub, alarm }) {
  return (
    <div className="rounded-[14px] border border-venflo-border px-4 py-3.5">
      <dt className="text-[11.5px] font-semibold text-venflo-text-soft">{label}</dt>
      <dd className={`mt-1.5 text-[28px] font-bold leading-none tabular-nums ${alarm ? 'text-venflo-red' : 'text-venflo-gray-900'}`}>
        {value}
      </dd>
      {sub && <dd className="mt-1.5 text-[11.5px] text-venflo-text-soft">{sub}</dd>}
    </div>
  );
}

/* ---------------------------------------------------------------- helpers */

const countUndersized = (exits) => exits.filter((e) => !e.meets_min_width).length;

function ago(iso) {
  if (!iso) return null;
  const then = new Date(iso).getTime();
  if (Number.isNaN(then)) return null;
  const s = Math.max(0, (Date.now() - then) / 1000);
  if (s < 90) return 'just now';
  if (s < 3600) return `${Math.round(s / 60)} minutes ago`;
  if (s < 86400) return `${Math.round(s / 3600)} hours ago`;
  const days = Math.round(s / 86400);
  if (days < 31) return `${days} day${days === 1 ? '' : 's'} ago`;
  const months = Math.round(days / 30);
  return `${months} month${months === 1 ? '' : 's'} ago`;
}
