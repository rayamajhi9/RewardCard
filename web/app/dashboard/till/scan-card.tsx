"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { ScanLine } from "lucide-react";
import { Dialog } from "@/components/ui/dialog";

// BarcodeDetector is in Chrome on Android, macOS and ChromeOS, and in Safari 17+.
// Elsewhere the button is hidden: a USB/Bluetooth scanner or typing the code still works.
type Detector = { detect: (v: HTMLVideoElement) => Promise<{ rawValue: string }[]> };
type DetectorCtor = new (o: { formats: string[] }) => Detector;
const detectorCtor = () =>
  typeof window === "undefined" ? null : ((window as unknown as { BarcodeDetector?: DetectorCtor }).BarcodeDetector ?? null);

const noop = () => () => {};

export function ScanCardButton({ onCode }: { onCode: (code: string) => void }) {
  const supported = useSyncExternalStore(
    noop,
    () => !!detectorCtor() && !!navigator.mediaDevices?.getUserMedia,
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
    if (!Ctor) return;
    const detector = new Ctor({ formats: ["qr_code"] });
    (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" }, audio: false });
        if (stopped || !video.current) return;
        video.current.srcObject = stream;
        await video.current.play();
        const tick = async () => {
          if (stopped || !video.current) return;
          try {
            const [hit] = await detector.detect(video.current);
            if (hit?.rawValue) return done.current(hit.rawValue.trim().slice(0, 64));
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
