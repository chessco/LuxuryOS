import React, { useEffect, useRef, useState } from 'react';

interface ResellerQRScannerModalProps {
  isOpen: boolean;
  onClose: () => void;
  onDetected: (code: string) => void;
}

export function parseResellerQrCode(raw: string): string {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return '';
  const withoutPrefix = trimmed.replace(/^(qr:|code:|order:|folio:)/i, '').trim();
  if (/^https?:\/\//i.test(withoutPrefix)) {
    try {
      const url = new URL(withoutPrefix);
      const segments = url.pathname.split('/').filter(Boolean);
      if (segments.length > 0) {
        return segments[segments.length - 1].trim().toUpperCase();
      }
    } catch {
      // fall through to raw cleanup
    }
  }
  return withoutPrefix.toUpperCase();
}

export const ResellerQRScannerModal: React.FC<ResellerQRScannerModalProps> = ({
  isOpen,
  onClose,
  onDetected,
}) => {
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);
  const cameraRequestRef = useRef(0);
  const handledRef = useRef(false);

  const [cameraError, setCameraError] = useState<string | null>(null);
  const [isScanning, setIsScanning] = useState(false);
  const [manualCode, setManualCode] = useState('');

  const playBeep = () => {
    try {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(880, ctx.currentTime);
      gain.gain.setValueAtTime(0.08, ctx.currentTime);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.12);
    } catch {
      // ignore audio errors
    }
  };

  const stopCamera = () => {
    cameraRequestRef.current += 1;
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    setIsScanning(false);
  };

  const handleCode = (rawCode: string) => {
    if (handledRef.current) return;
    const clean = parseResellerQrCode(rawCode);
    if (!clean) return;
    handledRef.current = true;
    playBeep();
    stopCamera();
    onDetected(clean);
    onClose();
  };

  const startScanLoop = () => {
    let detector: any = null;
    if ('BarcodeDetector' in window) {
      try {
        detector = new (window as any).BarcodeDetector({
          formats: ['qr_code', 'code_128', 'code_39', 'ean_13'],
        });
      } catch {
        detector = null;
      }
    }

    const scan = async () => {
      const video = videoRef.current;
      if (!video || video.readyState !== video.HAVE_ENOUGH_DATA) {
        rafRef.current = requestAnimationFrame(scan);
        return;
      }

      try {
        if (detector) {
          const barcodes = await detector.detect(video);
          if (barcodes && barcodes.length > 0 && barcodes[0]?.rawValue) {
            handleCode(barcodes[0].rawValue);
            return;
          }
        } else if ((window as any).jsQR) {
          const canvas = canvasRef.current;
          if (canvas) {
            canvas.width = video.videoWidth;
            canvas.height = video.videoHeight;
            const ctx = canvas.getContext('2d');
            if (ctx) {
              ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
              const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
              const code = (window as any).jsQR(imgData.data, imgData.width, imgData.height);
              if (code?.data) {
                handleCode(code.data);
                return;
              }
            }
          }
        }
      } catch {
        // continue loop
      }

      rafRef.current = requestAnimationFrame(scan);
    };

    rafRef.current = requestAnimationFrame(scan);
  };

  const startCamera = async () => {
    stopCamera();
    const reqId = cameraRequestRef.current;
    setCameraError(null);
    setIsScanning(true);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: 'environment' },
          width: { ideal: 1280 },
          height: { ideal: 720 },
        },
      });
      if (reqId !== cameraRequestRef.current) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        videoRef.current.setAttribute('playsinline', 'true');
        await videoRef.current.play();
        startScanLoop();
      }
    } catch {
      setCameraError('No se pudo acceder a la cámara. Verifica permisos o ingresa el folio manualmente.');
      setIsScanning(false);
    }
  };

  useEffect(() => {
    if (!('BarcodeDetector' in window) && !(window as any).jsQR) {
      const script = document.createElement('script');
      script.src = 'https://cdn.jsdelivr.net/npm/jsqr@1.4.0/dist/jsQR.min.js';
      script.async = true;
      document.head.appendChild(script);
    }
  }, []);

  useEffect(() => {
    if (!isOpen) {
      stopCamera();
      return;
    }
    handledRef.current = false;
    setManualCode('');
    setCameraError(null);
    void startCamera();
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      stopCamera();
    };
  }, [isOpen]);

  if (!isOpen) return null;

  return (
    <div className="cared-modal-backdrop" onClick={onClose} role="presentation">
      <div
        className="cared-modal"
        style={{ width: 'min(480px, 95vw)', display: 'flex', flexDirection: 'column', gap: 12 }}
        role="dialog"
        aria-modal="true"
        aria-labelledby="reseller-qr-title"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="cared-modal-head">
          <div>
            <h3 id="reseller-qr-title">Escanear QR de orden</h3>
            <small className="cared-sub">Al leer el código se cargará automáticamente en Mostrador</small>
          </div>
          <button type="button" onClick={onClose} aria-label="Cerrar lector QR">✕</button>
        </div>

        <div
          style={{
            position: 'relative',
            borderRadius: 12,
            overflow: 'hidden',
            background: '#0f172a',
            aspectRatio: '4 / 3',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <video
            ref={videoRef}
            muted
            playsInline
            style={{ width: '100%', height: '100%', objectFit: 'cover' }}
          />
          <canvas ref={canvasRef} style={{ display: 'none' }} />
          {!isScanning && !cameraError && (
            <span style={{ position: 'absolute', color: '#fff', fontSize: '.85rem' }}>
              Iniciando cámara…
            </span>
          )}
          {isScanning && (
            <div
              aria-hidden="true"
              style={{
                position: 'absolute',
                width: '62%',
                height: '62%',
                border: '2px solid #feb505',
                borderRadius: 12,
                boxShadow: '0 0 0 9999px rgba(0,0,0,0.35)',
                pointerEvents: 'none',
              }}
            />
          )}
        </div>

        {cameraError && (
          <div className="cared-feedback err" role="alert">
            {cameraError}{' '}
            <button
              type="button"
              className="cared-link-btn"
              onClick={() => void startCamera()}
              style={{ marginLeft: 8 }}
            >
              Reintentar cámara
            </button>
          </div>
        )}

        <form
          onSubmit={(e) => {
            e.preventDefault();
            handleCode(manualCode);
          }}
          style={{ display: 'flex', gap: 8 }}
        >
          <input
            type="text"
            value={manualCode}
            onChange={(e) => setManualCode(e.target.value)}
            placeholder="O escribe el folio (ej. REV1-004)"
            className="cared-input"
            style={{ flex: 1 }}
          />
          <button type="submit" className="cared-btn-action-sm" disabled={!manualCode.trim()}>
            Cargar en Mostrador
          </button>
        </form>
      </div>
    </div>
  );
};
