"use client";

import { useEffect, useRef, useState } from "react";

type LandingScreenProps = {
  onPermissionGranted: (stream: MediaStream) => void;
};

export default function LandingScreen({
  onPermissionGranted,
}: LandingScreenProps) {
  const [error, setError] = useState<string | null>(null);
  const [isRequesting, setIsRequesting] = useState(false);
  const [isFadingOut, setIsFadingOut] = useState(false);
  const [isHoveringContinue, setIsHoveringContinue] = useState(false);
  const [cursorVisible, setCursorVisible] = useState(false);
  const [cursorPosition, setCursorPosition] = useState({ x: 0, y: 0 });
  const fadeTimeoutRef = useRef<number | null>(null);

  useEffect(() => {
    const handleMouseMove = (event: MouseEvent) => {
      setCursorVisible(true);
      setCursorPosition({ x: event.clientX, y: event.clientY });
    };

    const handleWindowMouseOut = (event: MouseEvent) => {
      if (event.relatedTarget === null) {
        setCursorVisible(false);
      }
    };

    window.addEventListener("mousemove", handleMouseMove);
    window.addEventListener("mouseout", handleWindowMouseOut);
    return () => {
      window.removeEventListener("mousemove", handleMouseMove);
      window.removeEventListener("mouseout", handleWindowMouseOut);
      if (fadeTimeoutRef.current) {
        window.clearTimeout(fadeTimeoutRef.current);
      }
    };
  }, []);

  const handleContinue = async () => {
    if (isRequesting) {
      return;
    }

    setIsRequesting(true);
    setError(null);

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: "user",
          width: { ideal: 1280 },
          height: { ideal: 720 },
        },
      });

      setIsFadingOut(true);
      fadeTimeoutRef.current = window.setTimeout(() => {
        onPermissionGranted(stream);
      }, 500);
    } catch {
      setError("Camera access is required for this experience.");
      setIsRequesting(false);
    }
  };

  return (
    <main className="landing-state relative flex min-h-screen min-h-dvh items-center justify-center bg-[#0a0a0a] px-6 text-center text-[#f3eee8]">
      <div
        className={`w-full max-w-xl transition-opacity duration-500 ${isFadingOut ? "pointer-events-none opacity-0" : "opacity-100"}`}
      >
        <p className="mx-auto max-w-[320px] text-[18px] leading-[28px] text-white">
          As You Aren&apos;t uses your camera, but your camera never leaves your device.
        </p>

        <button
          type="button"
          onClick={handleContinue}
          onMouseEnter={() => setIsHoveringContinue(true)}
          onMouseLeave={() => setIsHoveringContinue(false)}
          disabled={isRequesting}
          className="group mt-10 touch-manipulation border border-white px-8 py-3 text-[13px] leading-[24px] uppercase tracking-[0.2em] text-white transition-colors hover:bg-white hover:text-black disabled:cursor-not-allowed disabled:opacity-60"
        >
          <span className="inline-block group-hover:scale-x-[-1]">
            {isRequesting ? "Loading..." : "Continue"}
          </span>
        </button>

        {error ? (
          <p className="mt-4 text-xs text-[#d9b7b7]">{error}</p>
        ) : null}
      </div>

      <div
        className="pointer-events-none fixed z-40 rounded-full"
        style={{
          left: `${cursorPosition.x}px`,
          top: `${cursorPosition.y}px`,
          width: "8px",
          height: "8px",
          background: isHoveringContinue ? "#000000" : "#ffffff",
          transform: "translate(-50%, -50%)",
          opacity: cursorVisible ? 1 : 0,
          transition: "opacity 100ms ease-out",
        }}
      />
    </main>
  );
}
