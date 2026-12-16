"use client";

import { useEffect, useEffectEvent, useRef } from "react";

export function Camera({ onCode, onError }: { onCode: (code: string) => void; onError: () => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const detected = useEffectEvent(onCode);
  const failed = useEffectEvent(onError);
  useEffect(() => {
    let stopped = false;
    let stop: (() => void) | undefined;
    async function read() {
      const { BrowserQRCodeReader } = await import("@zxing/browser");
      if (stopped || !video.current) return;
      const controls = await new BrowserQRCodeReader().decodeFromVideoDevice(undefined, video.current, (result, _, camera) => {
        if (!result || stopped) return;
        stopped = true;
        camera.stop();
        detected(result.getText());
      });
      stop = () => controls.stop();
      if (stopped) stop();
    }
    void read().catch(() => { if (!stopped) failed(); });
    return () => { stopped = true; stop?.(); };
  }, []);
  return <video className="max-h-[42svh] w-full rounded-xl bg-black object-cover" ref={video} muted playsInline />;
}
