"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { ScanLine } from "lucide-react";
import { Dialog } from "@/components/ui/dialog";

// Uses the browser's own BarcodeDetector where it reads QR codes (Chrome on Android,
// macOS and ChromeOS); elsewhere (Safari on iPhone, Chrome, Edge and Firefox on Windows)
// a QR reader in JavaScript (jsQR), loaded only when the camera opens. Hidden without a camera API
// (e.g. a page not served over https): a USB scanner or typing the code still works.
type Detector = { detect: (v: HTMLVideoElement) => Promise<{ rawValue: string }[]> };
type DetectorCtor = (new (o: { formats: string[] }) => Detector) & { getSupportedFormats?: () => Promise<string[]> };
const detectorCtor = () =>
  typeof window === "undefined" ? null : ((window as unknown as { BarcodeDetector?: DetectorCtor }).BarcodeDetector ?? null);

const noop = () => () => {};

export function ScanCardButton({ onCode }: { onCode: (code: string) => void }) {
  const supported = useSyncExternalStore(
    noop,
    () => !!navigator.mediaDevices?.getUserMedia,
    () => false,
  );
  const [open, setOpen] = useState(false);
  if (!supported) return null;
  return (
    <>
      <button type="button" className="btn-quiet self-start text-sm" onClick={() => setOpen(true)}>
        <ScanLine aria-hidden size={16} /> Scan card with camera
      </button>
      <Dialog open={open} onClose={() => setOpen(false)} title="Scan the customer's card" labelledBy="scan-title">
        {open && (
          <Scanner
            onCode={(c) => {
              setOpen(false);
              onCode(c);
            }}
          />
        )}
        <button type="button" className="btn-quiet self-end" onClick={() => setOpen(false)}>
          Cancel
        </button>
      </Dialog>
    </>
  );
}

function Scanner({ onCode }: { onCode: (code: string) => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const done = useRef(onCode);
  useEffect(() => {
    done.current = onCode;
  }, [onCode]);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let stream: MediaStream | null = null;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const Ctor = detectorCtor();
    let native: Detector | null = null;
    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    let jsQR: typeof import("jsqr").default | null = null;
    // one frame: the browser's detector, or jsQR on a downscaled copy of the frame
    const read = async (v: HTMLVideoElement): Promise<string | null> => {
      if (native) return (await native.detect(v))[0]?.rawValue ?? null;
      if (!jsQR || !ctx || !v.videoWidth) return null;
      const scale = Math.min(1, 640 / v.videoWidth);
      canvas.width = Math.round(v.videoWidth * scale);
      canvas.height = Math.round(v.videoHeight * scale);
      ctx.drawImage(v, 0, 0, canvas.width, canvas.height);
      const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
      return jsQR(img.data, img.width, img.height, { inversionAttempts: "dontInvert" })?.data ?? null;
    };
    (async () => {
      try {
        // some browsers have the API but can't read QR codes with it
        const formats = Ctor ? await Ctor.getSupportedFormats?.().catch(() => []) : [];
        if (Ctor && formats?.includes("qr_code")) native = new Ctor({ formats: ["qr_code"] });
        else jsQR = (await import("jsqr")).default;
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" }, audio: false });
        if (stopped || !video.current) return;
        video.current.srcObject = stream;
        await video.current.play();
        const tick = async () => {
          if (stopped || !video.current) return;
          try {
            const hit = await read(video.current);
            if (hit) return done.current(hit.trim().slice(0, 64));
          } catch {
            // a frame that can't be read yet; try the next one
          }
          timer = setTimeout(tick, 250);
        };
        void tick();
      } catch {
        setError("The camera didn't start. Allow camera access, or type the code instead.");
      }
    })();
    return () => {
      stopped = true;
      clearTimeout(timer);
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, []);
  return error ? (
    <p className="text-sm text-danger">{error}</p>
  ) : (
    <video ref={video} muted playsInline className="aspect-square w-full rounded-[var(--radius-control)] bg-ink object-cover" />
  );
}
