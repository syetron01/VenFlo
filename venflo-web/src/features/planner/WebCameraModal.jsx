import { useCallback, useEffect, useRef, useState } from 'react';

function canvasToJpegFile(canvas, filename) {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          reject(new Error('Could not encode captured photo.'));
          return;
        }
        resolve(new File([blob], filename, { type: 'image/jpeg' }));
      },
      'image/jpeg',
      0.9
    );
  });
}

async function rotateImageFile(file, degrees = 90) {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Could not rotate image.'));
      el.src = url;
    });
    const rad = (degrees * Math.PI) / 180;
    const swap = Math.abs(degrees) % 180 === 90;
    const canvas = document.createElement('canvas');
    canvas.width = swap ? img.naturalHeight : img.naturalWidth;
    canvas.height = swap ? img.naturalWidth : img.naturalHeight;
    const ctx = canvas.getContext('2d');
    ctx.translate(canvas.width / 2, canvas.height / 2);
    ctx.rotate(rad);
    ctx.drawImage(img, -img.naturalWidth / 2, -img.naturalHeight / 2);
    return await canvasToJpegFile(canvas, file.name || 'capture.jpg');
  } finally {
    URL.revokeObjectURL(url);
  }
}

export default function WebCameraModal({
  open,
  mode = 'wall',
  title = 'Snap a photo',
  subtitle = 'Keep the full wall, floor line, and ceiling line in frame.',
  onCapture,
  onClose,
}) {
  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const fallbackInputRef = useRef(null);

  const [facingMode, setFacingMode] = useState('environment');
  const [showGrid, setShowGrid] = useState(true);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState('');
  const [snapshot, setSnapshot] = useState(null); // { file, url }
  const [rotating, setRotating] = useState(false);

  const stopStream = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  }, []);

  const startCamera = useCallback(async () => {
    stopStream();
    setReady(false);
    setError('');
    if (!navigator?.mediaDevices?.getUserMedia) {
      setError('Live camera access is not supported in this browser. Use the device camera button below.');
      return;
    }
    try {
      let stream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: facingMode }, width: { ideal: 1920 }, height: { ideal: 1080 } },
          audio: false,
        });
      } catch {
        stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
      }
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play().catch(() => {});
      }
      setReady(true);
    } catch (err) {
      const msg =
        err?.name === 'NotAllowedError'
          ? 'Camera permission was denied. Allow camera access in your browser settings or use the device camera fallback.'
          : err?.name === 'NotFoundError'
            ? 'No camera was detected on this device.'
            : err?.message || 'Could not start the camera.';
      setError(msg);
    }
  }, [facingMode, stopStream]);

  useEffect(() => {
    if (!open) {
      stopStream();
      setSnapshot((prev) => {
        if (prev?.url) URL.revokeObjectURL(prev.url);
        return null;
      });
      setError('');
      return undefined;
    }
    if (!snapshot) {
      startCamera();
    }
    return () => stopStream();
  }, [open, snapshot, startCamera, stopStream]);

  useEffect(() => {
    if (!open) return undefined;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const snapFrame = async () => {
    const video = videoRef.current;
    if (!video || !video.videoWidth || !video.videoHeight) return;
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext('2d');
    if (facingMode === 'user') {
      ctx.translate(canvas.width, 0);
      ctx.scale(-1, 1);
    }
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    try {
      const file = await canvasToJpegFile(canvas, `${mode}-snap-${Date.now()}.jpg`);
      stopStream();
      setSnapshot({ file, url: URL.createObjectURL(file) });
    } catch (err) {
      setError(err.message || 'Could not capture photo.');
    }
  };

  const handleRetake = () => {
    if (snapshot?.url) URL.revokeObjectURL(snapshot.url);
    setSnapshot(null);
  };

  const handleRotate = async () => {
    if (!snapshot || rotating) return;
    setRotating(true);
    try {
      const rotated = await rotateImageFile(snapshot.file, 90);
      URL.revokeObjectURL(snapshot.url);
      setSnapshot({ file: rotated, url: URL.createObjectURL(rotated) });
    } catch {
      /* keep original */
    } finally {
      setRotating(false);
    }
  };

  const handleUsePhoto = () => {
    if (!snapshot) return;
    const file = snapshot.file;
    URL.revokeObjectURL(snapshot.url);
    setSnapshot(null);
    onCapture(file);
  };

  const handleFallbackFile = (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (file) {
      stopStream();
      onCapture(file);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={title}
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#040918]/85 p-3 backdrop-blur-sm sm:p-6"
    >
      <div className="flex w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-white/15 bg-[#081024] text-white shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between gap-3 border-b border-white/10 px-4 py-3 sm:px-5">
          <div>
            <h3 className="text-base font-bold text-white">{title}</h3>
            <p className="text-xs text-white/70">{subtitle}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close camera"
            className="flex size-9 items-center justify-center rounded-full bg-white/10 text-white hover:bg-white/20"
          >
            ✕
          </button>
        </div>

        {/* Stage */}
        <div className="relative aspect-[4/3] w-full max-h-[64vh] bg-black overflow-hidden">
          {snapshot ? (
            <img src={snapshot.url} alt="Captured preview" className="size-full object-contain" />
          ) : error ? (
            <div className="flex size-full flex-col items-center justify-center gap-3 px-6 text-center">
              <p className="max-w-md text-sm text-red-200">{error}</p>
              <div className="flex flex-wrap items-center justify-center gap-2.5">
                <button
                  type="button"
                  onClick={startCamera}
                  className="rounded-lg bg-white/15 px-4 py-2 text-xs font-semibold text-white hover:bg-white/25"
                >
                  Try again
                </button>
                <button
                  type="button"
                  onClick={() => fallbackInputRef.current?.click()}
                  className="rounded-lg bg-white px-4 py-2 text-xs font-semibold text-venflo-blue hover:bg-white/90"
                >
                  Open device camera / file
                </button>
              </div>
            </div>
          ) : (
            <>
              <video
                ref={videoRef}
                playsInline
                muted
                className={`size-full object-cover ${facingMode === 'user' ? '-scale-x-100' : ''}`}
              />

              {/* Framing overlay */}
              <div className="pointer-events-none absolute inset-0">
                {showGrid && (
                  <>
                    <div className="absolute inset-y-0 left-1/3 w-px bg-white/15" />
                    <div className="absolute inset-y-0 left-2/3 w-px bg-white/15" />
                    <div className="absolute inset-x-0 top-1/3 h-px bg-white/15" />
                    <div className="absolute inset-x-0 top-2/3 h-px bg-white/15" />
                  </>
                )}

                {mode === 'blueprint' ? (
                  <div className="absolute inset-[10%] rounded-xl border-2 border-dashed border-sky-300/75" />
                ) : (
                  <>
                    <div className="absolute inset-x-6 top-[14%] border-t border-dashed border-white/35 text-center">
                      <span className="bg-black/40 px-1.5 text-[10px] uppercase tracking-wider text-white/75">
                        Ceiling line
                      </span>
                    </div>
                    <div className="absolute inset-x-6 bottom-[14%] border-t border-dashed border-white/35 text-center">
                      <span className="bg-black/40 px-1.5 text-[10px] uppercase tracking-wider text-white/75">
                        Floor line
                      </span>
                    </div>
                  </>
                )}

                <div className="absolute left-4 top-4 size-6 rounded-tl border-l-2 border-t-2 border-white/85" />
                <div className="absolute right-4 top-4 size-6 rounded-tr border-r-2 border-t-2 border-white/85" />
                <div className="absolute bottom-4 left-4 size-6 rounded-bl border-b-2 border-l-2 border-white/85" />
                <div className="absolute bottom-4 right-4 size-6 rounded-br border-b-2 border-r-2 border-white/85" />
              </div>

              {!ready && (
                <div className="absolute inset-0 flex items-center justify-center bg-black/60 text-xs text-white/80">
                  Starting camera…
                </div>
              )}
            </>
          )}
        </div>

        {/* Hidden native mobile-browser camera fallback */}
        <input
          ref={fallbackInputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          capture="environment"
          className="hidden"
          onChange={handleFallbackFile}
        />

        {/* Controls */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/10 px-4 py-3.5 sm:px-5">
          {snapshot ? (
            <>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleRetake}
                  className="rounded-lg border border-white/20 bg-white/10 px-4 py-2 text-sm font-semibold text-white hover:bg-white/20"
                >
                  Retake
                </button>
                <button
                  type="button"
                  onClick={handleRotate}
                  disabled={rotating}
                  className="rounded-lg border border-white/20 bg-white/10 px-3.5 py-2 text-sm font-semibold text-white hover:bg-white/20 disabled:opacity-50"
                >
                  {rotating ? 'Rotating…' : 'Rotate 90°'}
                </button>
              </div>
              <button
                type="button"
                onClick={handleUsePhoto}
                className="rounded-lg bg-white px-5 py-2 text-sm font-bold text-venflo-blue hover:bg-white/90"
              >
                Use photo
              </button>
            </>
          ) : (
            <>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowGrid((g) => !g)}
                  className={`rounded-lg border px-3 py-2 text-xs font-semibold ${
                    showGrid
                      ? 'border-sky-400/60 bg-sky-400/20 text-sky-100'
                      : 'border-white/20 bg-white/10 text-white/80'
                  }`}
                >
                  Grid {showGrid ? 'On' : 'Off'}
                </button>
                <button
                  type="button"
                  onClick={() => setFacingMode((m) => (m === 'environment' ? 'user' : 'environment'))}
                  className="rounded-lg border border-white/20 bg-white/10 px-3 py-2 text-xs font-semibold text-white hover:bg-white/20"
                >
                  Switch camera
                </button>
              </div>

              <button
                type="button"
                onClick={snapFrame}
                disabled={!ready || Boolean(error)}
                aria-label="Capture photo"
                className="flex items-center gap-2 rounded-full bg-white px-6 py-2.5 text-sm font-bold text-venflo-blue shadow-lg hover:bg-white/90 disabled:opacity-40"
              >
                <span className="size-3 rounded-full bg-venflo-blue" aria-hidden="true" />
                Snap photo
              </button>

              <button
                type="button"
                onClick={() => fallbackInputRef.current?.click()}
                className="text-xs text-white/70 underline hover:text-white"
              >
                Use device camera
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
