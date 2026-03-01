"use client";

import { RefObject, useEffect, useRef, useState } from "react";
import { useRipple } from "@/hooks/useRipple";

type WaterMirrorProps = {
  stream: MediaStream;
};

const DEFAULT_HEADLINE_WORDS = [
  "Before",
  "the",
  "mirror,",
  "your",
  "face",
  "belonged",
  "to",
  "everyone",
  "who",
  "had",
  "ever",
  "seen",
  "it.",
  "Everyone",
  "except",
  "you.",
  "Explore",
];
const BRONZE_HEADLINE_WORDS = [
  "For",
  "millennia,",
  "only",
  "the",
  "powerful",
  "could",
  "see",
  "themselves.",
  "What",
  "did",
  "they",
  "do",
  "with",
  "that",
  "advantage?",
  "Explore",
];
const GLASS_HEADLINE_WORDS = [
  "Your",
  "self-concept",
  "is",
  "not",
  "your",
  "own",
  "invention.",
  "It's",
  "a",
  "reflection",
  "of",
  "what",
  "you",
  "imagine",
  "others",
  "see.",
  "Explore",
];
const BEAUTY_HEADLINE_WORDS = [
  "You",
  "have",
  "never",
  "seen",
  "your",
  "own",
  "face.",
  "Only",
  "its",
  "reflection...",
  "reversed,",
  "filtered,",
  "and",
  "optimized.",
  "Explore",
];

const MAIN_FADE_DURATION_MS = 875;
const MAIN_STAGGER_MS = 150;
const BLOCK_REVEAL_DELAY_MS = 80;
const BLOCK_FADE_DURATION_MS = 700;
const SIDEBAR_OPEN_DURATION_MS = 400;
const SIDEBAR_REVEAL_START_BUFFER_MS = 40;

function ScrollFadeInBlock({
  children,
  rootRef,
  sequenceIndex,
  isSidebarOpen,
  canReveal,
}: {
  children:
    | React.ReactNode
    | ((state: { isVisible: boolean; isRevealed: boolean }) => React.ReactNode);
  rootRef: RefObject<HTMLDivElement | null>;
  sequenceIndex: number;
  isSidebarOpen: boolean;
  canReveal: boolean;
}) {
  const blockRef = useRef<HTMLDivElement>(null);
  const hasTriggeredRef = useRef(false);
  const [isVisible, setIsVisible] = useState(false);
  const [isRevealed, setIsRevealed] = useState(false);
  const revealTimerRef = useRef<number | null>(null);
  const revealCompleteTimerRef = useRef<number | null>(null);

  useEffect(() => {
    if (!isSidebarOpen || !canReveal) {
      hasTriggeredRef.current = false;
      setIsVisible(false);
      setIsRevealed(false);
      if (revealTimerRef.current) {
        window.clearTimeout(revealTimerRef.current);
      }
      if (revealCompleteTimerRef.current) {
        window.clearTimeout(revealCompleteTimerRef.current);
      }
      return;
    }

    const element = blockRef.current;
    if (!element) return;

    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (!entry?.isIntersecting || hasTriggeredRef.current) return;
        hasTriggeredRef.current = true;
        revealTimerRef.current = window.setTimeout(() => {
          setIsVisible(true);
          revealCompleteTimerRef.current = window.setTimeout(() => {
            setIsRevealed(true);
          }, BLOCK_FADE_DURATION_MS);
        }, BLOCK_REVEAL_DELAY_MS + sequenceIndex * 40);
        observer.unobserve(entry.target);
      },
      {
        root: rootRef.current,
        threshold: 0.2,
      },
    );

    observer.observe(element);
    return () => {
      observer.disconnect();
      if (revealTimerRef.current) {
        window.clearTimeout(revealTimerRef.current);
      }
      if (revealCompleteTimerRef.current) {
        window.clearTimeout(revealCompleteTimerRef.current);
      }
    };
  }, [rootRef, sequenceIndex, isSidebarOpen, canReveal]);

  return (
    <div
      ref={blockRef}
      style={{
        opacity: isVisible ? 1 : 0,
        transform: isVisible ? "translateY(0px)" : "translateY(10px)",
        transition: `opacity ${BLOCK_FADE_DURATION_MS}ms cubic-bezier(0.22, 1, 0.36, 1), transform ${BLOCK_FADE_DURATION_MS}ms cubic-bezier(0.22, 1, 0.36, 1)`,
      }}
    >
      {typeof children === "function" ? children({ isVisible, isRevealed }) : children}
    </div>
  );
}

export default function WaterMirror({ stream }: WaterMirrorProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const sidebarScrollRef = useRef<HTMLDivElement>(null);
  const [revealVideo, setRevealVideo] = useState(false);
  const [visibleWordCount, setVisibleWordCount] = useState(0);
  const [headlineVariant, setHeadlineVariant] = useState<
    "default" | "bronze" | "glass" | "beauty"
  >(
    "default",
  );
  const [headlineOpacity, setHeadlineOpacity] = useState(1);
  const [isHoveringWord, setIsHoveringWord] = useState(false);
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [isSidebarReadyForReveal, setIsSidebarReadyForReveal] = useState(false);
  const [selectedContentBlock, setSelectedContentBlock] = useState(0);
  const [isHoveringSidebar, setIsHoveringSidebar] = useState(false);
  const [cursorVisible, setCursorVisible] = useState(false);
  const [cursorPosition, setCursorPosition] = useState({ x: 0, y: 0 });
  const shaderMode =
    selectedContentBlock === 0
      ? "ripple"
      : selectedContentBlock === 1
        ? "bronze"
        : selectedContentBlock === 2
          ? "glass"
          : selectedContentBlock === 3
            ? "beauty"
            : "none";
  const headlineWords =
    headlineVariant === "bronze"
      ? BRONZE_HEADLINE_WORDS
      : headlineVariant === "glass"
        ? GLASS_HEADLINE_WORDS
        : headlineVariant === "beauty"
          ? BEAUTY_HEADLINE_WORDS
      : DEFAULT_HEADLINE_WORDS;

  useRipple(canvasRef, videoRef, shaderMode);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    video.srcObject = stream;
    void video.play().catch(() => {
      // Autoplay may fail until user gesture; component keeps stream attached.
    });

    let revealTimer: number | null = null;

    const startReveal = () => {
      if (revealTimer !== null) return;
      revealTimer = window.setTimeout(() => {
        setRevealVideo(true);
      }, 80);
    };

    if (video.readyState >= 2) {
      startReveal();
    } else {
      video.addEventListener("loadeddata", startReveal, { once: true });
      video.addEventListener("canplay", startReveal, { once: true });
    }

    return () => {
      if (revealTimer !== null) {
        window.clearTimeout(revealTimer);
      }
      video.removeEventListener("loadeddata", startReveal);
      video.removeEventListener("canplay", startReveal);
    };
  }, []);

  useEffect(() => {
    if (!revealVideo) return;

    setVisibleWordCount(0);
    const intervalId = window.setInterval(() => {
      setVisibleWordCount((current) => {
        if (current >= headlineWords.length) {
          window.clearInterval(intervalId);
          return current;
        }
        return current + 1;
      });
    }, MAIN_STAGGER_MS);

    return () => window.clearInterval(intervalId);
  }, [revealVideo, headlineWords]);

  useEffect(() => {
    const targetVariant =
      shaderMode === "bronze"
        ? "bronze"
        : shaderMode === "glass"
          ? "glass"
          : shaderMode === "beauty"
            ? "beauty"
          : "default";
    if (targetVariant === headlineVariant) return;

    if (!revealVideo) {
      setHeadlineVariant(targetVariant);
      return;
    }

    setHeadlineOpacity(0);
    const timeoutId = window.setTimeout(() => {
      setVisibleWordCount(0);
      setHeadlineVariant(targetVariant);
      setHeadlineOpacity(1);
    }, 360);

    return () => window.clearTimeout(timeoutId);
  }, [shaderMode, headlineVariant, revealVideo]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const video = videoRef.current;
    if (!canvas || !video) return;

    const resize = () => {
      const viewportWidth = window.innerWidth;
      const viewportHeight = window.innerHeight;
      const viewportAspect = viewportWidth / viewportHeight;
      const videoAspect =
        video.videoWidth > 0 && video.videoHeight > 0
          ? video.videoWidth / video.videoHeight
          : 16 / 9;

      const shouldFillWidth = viewportAspect > videoAspect;
      const renderWidth = shouldFillWidth
        ? viewportWidth
        : viewportHeight * videoAspect;
      const renderHeight = shouldFillWidth
        ? viewportWidth / videoAspect
        : viewportHeight;

      const offsetLeft = (viewportWidth - renderWidth) / 2;
      const offsetTop = (viewportHeight - renderHeight) / 2;
      const dpr = window.devicePixelRatio || 1;
      canvas.width = Math.floor(renderWidth * dpr);
      canvas.height = Math.floor(renderHeight * dpr);
      canvas.style.width = `${renderWidth}px`;
      canvas.style.height = `${renderHeight}px`;
      canvas.style.left = `${offsetLeft}px`;
      canvas.style.top = `${offsetTop}px`;

      video.style.width = `${renderWidth}px`;
      video.style.height = `${renderHeight}px`;
      video.style.left = `${offsetLeft}px`;
      video.style.top = `${offsetTop}px`;

    };

    resize();
    window.addEventListener("resize", resize);
    video.addEventListener("loadedmetadata", resize);
    return () => {
      window.removeEventListener("resize", resize);
      video.removeEventListener("loadedmetadata", resize);
    };
  }, []);

  useEffect(() => {
    let timerId: number | null = null;
    if (isSidebarOpen) {
      setIsSidebarReadyForReveal(false);
      timerId = window.setTimeout(() => {
        setIsSidebarReadyForReveal(true);
      }, SIDEBAR_OPEN_DURATION_MS + SIDEBAR_REVEAL_START_BUFFER_MS);
    } else {
      setIsSidebarReadyForReveal(false);
    }

    return () => {
      if (timerId !== null) {
        window.clearTimeout(timerId);
      }
    };
  }, [isSidebarOpen]);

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
    };
  }, []);

  return (
    <main className="water-state relative h-screen min-h-dvh w-screen overflow-hidden bg-black">
      <video
        ref={videoRef}
        autoPlay
        muted
        playsInline
        className="pointer-events-none absolute scale-x-[-1] opacity-0"
      />

      <canvas
        ref={canvasRef}
        className="absolute scale-x-[-1]"
      />

      <div
        className={`pointer-events-none absolute inset-0 z-20 bg-black ${revealVideo ? "opacity-0" : "opacity-100"}`}
        style={{ transition: "opacity 2200ms ease-out" }}
      />

      <div
        className="pointer-events-none absolute z-30"
        style={{
          left: "max(16px, env(safe-area-inset-left))",
          right: "max(16px, env(safe-area-inset-right))",
          bottom: "max(24px, env(safe-area-inset-bottom))",
        }}
      >
        <h2
          className="flex flex-wrap gap-1 text-[18px] leading-[26px] text-white sm:text-[24px] sm:leading-[32px]"
          style={{
            opacity: headlineOpacity,
            transition: "opacity 360ms cubic-bezier(0.22, 1, 0.36, 1)",
          }}
        >
          {headlineWords.map((word, index) => (
            word === "Explore" ? (
              <span
                key={`${word}-${index}`}
                className="group pointer-events-auto inline-flex touch-manipulation items-center gap-1 bg-white/14 px-3 py-[1px] backdrop-blur-sm hover:bg-white"
                onMouseEnter={() => setIsHoveringWord(true)}
                onMouseLeave={() => setIsHoveringWord(false)}
                onClick={() => setIsSidebarOpen(true)}
                style={{
                  opacity: index < visibleWordCount ? 1 : 0,
                  transition: `opacity ${MAIN_FADE_DURATION_MS}ms cubic-bezier(0.22, 1, 0.36, 1), background-color 150ms ease-out`,
                }}
              >
                <span
                  className="text-[12px] uppercase leading-[32px] text-white transition-colors duration-150 group-hover:scale-x-[-1] group-hover:text-black"
                  style={{
                    fontFamily: '"Lexend Tera", sans-serif',
                  }}
                >
                  Explore
                </span>
                <span className="relative -top-px text-[24px] leading-[32px] text-white transition-colors duration-150 group-hover:text-black">
                  &rsaquo;
                </span>
              </span>
            ) : (
              <span
                key={`${word}-${index}`}
                className="pointer-events-auto bg-white/14 px-2 py-[2px] backdrop-blur-sm hover:scale-x-[-1]"
                onMouseEnter={() => setIsHoveringWord(true)}
                onMouseLeave={() => setIsHoveringWord(false)}
                style={{
                  opacity:
                    index < visibleWordCount
                      ? headlineVariant === "default" && index >= 13
                        ? 1
                        : 0.8
                      : 0,
                  transition: `opacity ${MAIN_FADE_DURATION_MS}ms cubic-bezier(0.22, 1, 0.36, 1)`,
                }}
              >
                {word}
              </span>
            )
          ))}
        </h2>
      </div>

      <aside
        className={`fixed right-0 top-0 h-screen min-h-dvh w-[95vw] max-w-[640px] bg-[#1e1e1e]/90 backdrop-blur-sm transition-transform duration-400 ease-out ${
          isSidebarOpen ? "translate-x-0" : "translate-x-full"
        }`}
        style={{ zIndex: 80 }}
        aria-hidden={!isSidebarOpen}
        onMouseEnter={() => setIsHoveringSidebar(true)}
        onMouseLeave={() => setIsHoveringSidebar(false)}
      >
        <button
          type="button"
          onClick={() => setIsSidebarOpen(false)}
          className="absolute z-30 inline-flex h-11 touch-manipulation items-center text-white"
          style={{
            right: "max(16px, env(safe-area-inset-right))",
            top: "max(16px, env(safe-area-inset-top))",
          }}
          aria-label="Close sidebar"
        >
          <span
            className="inline-flex h-8 items-center text-[12px] uppercase leading-8 hover:scale-x-[-1]"
            style={{ fontFamily: '"Lexend Tera", sans-serif' }}
          >
            Close
          </span>
        </button>

        <div
          ref={sidebarScrollRef}
          className="h-full overflow-y-auto px-5 pb-12 pt-24 text-white sm:px-8"
          style={{
            paddingTop: "max(96px, calc(env(safe-area-inset-top) + 72px))",
            paddingBottom: "max(48px, calc(env(safe-area-inset-bottom) + 24px))",
          }}
        >
          <ScrollFadeInBlock
            rootRef={sidebarScrollRef}
            sequenceIndex={0}
            isSidebarOpen={isSidebarOpen}
            canReveal={isSidebarReadyForReveal}
          >
            <section className="pb-16">
              <h3 className="text-[24px] leading-[32px] text-white/90">
                What you see when you look in the mirror isn&apos;t you. It&apos;s a technology, and like all technologies, it has
                a history that changed the people who used it.
              </h3>
            </section>
          </ScrollFadeInBlock>

          <div className="space-y-8 text-[18px] leading-[28px]">
            <ScrollFadeInBlock
              rootRef={sidebarScrollRef}
              sequenceIndex={1}
              isSidebarOpen={isSidebarOpen}
              canReveal={isSidebarReadyForReveal}
            >
              <section
                className={`sidebar-content-block relative cursor-pointer touch-manipulation rounded-lg p-5 pr-12 transition-colors sm:p-6 sm:pr-14 ${
                  selectedContentBlock === 0
                    ? "border-2 border-white"
                    : "border border-white/25 hover:border-white"
                }`}
                onClick={() => {
                  setSelectedContentBlock(0);
                  setIsSidebarOpen(false);
                }}
              >
                <label className="absolute right-5 top-5 block h-5 w-5 sm:right-6 sm:top-6">
                  <input
                    type="radio"
                    name="shader-selection"
                    value={0}
                    checked={selectedContentBlock === 0}
                    onChange={() => {
                      setSelectedContentBlock(0);
                      setIsSidebarOpen(false);
                    }}
                    className="peer h-5 w-5 appearance-none rounded-full border border-white bg-transparent checked:border-white checked:bg-white"
                    aria-label="Select A World Without Mirrors shader"
                  />
                  <span className="pointer-events-none absolute left-1/2 top-1/2 h-4 w-4 -translate-x-1/2 -translate-y-1/2 bg-[url('/check.svg')] bg-contain bg-center bg-no-repeat opacity-0 transition-opacity duration-150 peer-checked:opacity-100" />
                </label>
                <p className="mb-1 text-[12px] uppercase tracking-[0.14em] text-white/70" style={{ fontFamily: '"Lexend Tera", sans-serif' }}>
                  Pre-4000 BCE
                </p>
                <h3 className="mb-4 text-[21px] leading-[28px] sm:text-[24px] sm:leading-[32px]">A World Without Mirrors</h3>
                <p className="text-white/88">
                  For most of human history, the only mirrors were still water and polished stone — reflections that
                  wavered with the slightest disturbance and vanished entirely in darkness — and so people moved
                  through the world without ever truly knowing their own face, understanding their appearance only
                  through the words of others, which meant that identity was never a private possession but a living
                  negotiation between you and everyone who had ever looked at you.
                </p>
              </section>
            </ScrollFadeInBlock>

            <ScrollFadeInBlock
              rootRef={sidebarScrollRef}
              sequenceIndex={2}
              isSidebarOpen={isSidebarOpen}
              canReveal={isSidebarReadyForReveal}
            >
              <section
                className={`sidebar-content-block relative cursor-pointer touch-manipulation rounded-lg p-5 pr-12 transition-colors sm:p-6 sm:pr-14 ${
                  selectedContentBlock === 1
                    ? "border-2 border-white"
                    : "border border-white/25 hover:border-white"
                }`}
                onClick={() => {
                  setSelectedContentBlock(1);
                  setIsSidebarOpen(false);
                }}
              >
                <label className="absolute right-5 top-5 block h-5 w-5 sm:right-6 sm:top-6">
                  <input
                    type="radio"
                    name="shader-selection"
                    value={1}
                    checked={selectedContentBlock === 1}
                    onChange={() => {
                      setSelectedContentBlock(1);
                      setIsSidebarOpen(false);
                    }}
                    className="peer h-5 w-5 appearance-none rounded-full border border-white bg-transparent checked:border-white checked:bg-white"
                    aria-label="Select Bronze Age Polished Metal shader"
                  />
                  <span className="pointer-events-none absolute left-1/2 top-1/2 h-4 w-4 -translate-x-1/2 -translate-y-1/2 bg-[url('/check.svg')] bg-contain bg-center bg-no-repeat opacity-0 transition-opacity duration-150 peer-checked:opacity-100" />
                </label>
                <p className="mb-1 text-[12px] uppercase tracking-[0.14em] text-white/70" style={{ fontFamily: '"Lexend Tera", sans-serif' }}>
                  ~4000–500 BCE
                </p>
                <h3 className="mb-4 text-[21px] leading-[28px] sm:text-[24px] sm:leading-[32px]">Bronze Age Polished Metal</h3>
                <p className="text-white/88">
                  When the first polished copper and bronze discs appeared, they were so expensive and so rare that
                  only priests, rulers, and the powerful could afford them — making self-knowledge a form of
                  political authority — and in cultures where ordinary people never saw their own faces clearly, those
                  who could were understood to possess something almost divine, as though the ability to know oneself
                  was not a human right but a mark of dominion.
                </p>
              </section>
            </ScrollFadeInBlock>

            <ScrollFadeInBlock
              rootRef={sidebarScrollRef}
              sequenceIndex={3}
              isSidebarOpen={isSidebarOpen}
              canReveal={isSidebarReadyForReveal}
            >
              <section
                className={`sidebar-content-block relative cursor-pointer touch-manipulation rounded-lg p-5 pr-12 transition-colors sm:p-6 sm:pr-14 ${
                  selectedContentBlock === 2
                    ? "border-2 border-white"
                    : "border border-white/25 hover:border-white"
                }`}
                onClick={() => {
                  setSelectedContentBlock(2);
                  setIsSidebarOpen(false);
                }}
              >
                <label className="absolute right-5 top-5 block h-5 w-5 sm:right-6 sm:top-6">
                  <input
                    type="radio"
                    name="shader-selection"
                    value={2}
                    checked={selectedContentBlock === 2}
                    onChange={() => {
                      setSelectedContentBlock(2);
                      setIsSidebarOpen(false);
                    }}
                    className="peer h-5 w-5 appearance-none rounded-full border border-white bg-transparent checked:border-white checked:bg-white"
                    aria-label="Select Glass and Mass Production shader"
                  />
                  <span className="pointer-events-none absolute left-1/2 top-1/2 h-4 w-4 -translate-x-1/2 -translate-y-1/2 bg-[url('/check.svg')] bg-contain bg-center bg-no-repeat opacity-0 transition-opacity duration-150 peer-checked:opacity-100" />
                </label>
                <p className="mb-1 text-[12px] uppercase tracking-[0.14em] text-white/70" style={{ fontFamily: '"Lexend Tera", sans-serif' }}>
                  ~1st century CE – 1950s
                </p>
                <h3 className="mb-4 text-[21px] leading-[28px] sm:text-[24px] sm:leading-[32px]">Glass &amp; Mass Production</h3>
                <p className="text-white/88">
                  From Roman lead-backed glass to Venetian silvered mirrors to the mass-produced bathroom vanity,
                  each leap in mirror technology transferred self-reflection from the palace to the parlor to the
                  everyday — until by the twentieth century, encountering your own face had become so routine and so
                  authoritative that sociologist Charles Cooley could argue, without much controversy, that humans
                  construct their entire sense of self around what they imagine others see when they look at them.
                </p>
              </section>
            </ScrollFadeInBlock>

            <ScrollFadeInBlock
              rootRef={sidebarScrollRef}
              sequenceIndex={4}
              isSidebarOpen={isSidebarOpen}
              canReveal={isSidebarReadyForReveal}
            >
              <section
                className={`sidebar-content-block relative cursor-pointer touch-manipulation rounded-lg p-5 pr-12 transition-colors sm:p-6 sm:pr-14 ${
                  selectedContentBlock === 3
                    ? "border-2 border-white"
                    : "border border-white/25 hover:border-white"
                }`}
                onClick={() => {
                  setSelectedContentBlock(3);
                  setIsSidebarOpen(false);
                }}
              >
                <label className="absolute right-5 top-5 block h-5 w-5 sm:right-6 sm:top-6">
                  <input
                    type="radio"
                    name="shader-selection"
                    value={3}
                    checked={selectedContentBlock === 3}
                    onChange={() => {
                      setSelectedContentBlock(3);
                      setIsSidebarOpen(false);
                    }}
                    className="peer h-5 w-5 appearance-none rounded-full border border-white bg-transparent checked:border-white checked:bg-white"
                    aria-label="Select The Selfie Era shader"
                  />
                  <span className="pointer-events-none absolute left-1/2 top-1/2 h-4 w-4 -translate-x-1/2 -translate-y-1/2 bg-[url('/check.svg')] bg-contain bg-center bg-no-repeat opacity-0 transition-opacity duration-150 peer-checked:opacity-100" />
                </label>
                <p className="mb-1 text-[12px] uppercase tracking-[0.14em] text-white/70" style={{ fontFamily: '"Lexend Tera", sans-serif' }}>
                  ~2010–Present
                </p>
                <h3 className="mb-4 text-[21px] leading-[28px] sm:text-[24px] sm:leading-[32px]">The Selfie Era</h3>
                <p className="text-white/88">
                  The front-facing camera turned the mirror into a broadcast medium — a reflection you could capture,
                  curate, and send to thousands of people at once — and in doing so exposed a strange truth that had
                  always been hidden: studies show most people prefer their mirror image to photographs of themselves,
                  because mirrors reverse the face, and over a lifetime we have quietly fallen in love with a version
                  of ourselves that exists for no one else in the world.
                </p>
              </section>
            </ScrollFadeInBlock>
          </div>
        </div>
      </aside>

      <div
        className="pointer-events-none fixed z-40 flex items-center justify-center rounded-full"
        style={{
          left: `${cursorPosition.x}px`,
          top: `${cursorPosition.y}px`,
          width: isHoveringWord || isHoveringSidebar ? "8px" : "64px",
          height: isHoveringWord || isHoveringSidebar ? "8px" : "64px",
          background:
            isHoveringWord || isHoveringSidebar
              ? "#ffffff"
              : "rgba(255, 255, 255, 0.14)",
          backdropFilter:
            isHoveringWord || isHoveringSidebar ? "none" : "blur(8px)",
          WebkitBackdropFilter:
            isHoveringWord || isHoveringSidebar ? "none" : "blur(8px)",
          transform: "translate(-50%, -50%)",
          opacity: cursorVisible ? 1 : 0,
          transition:
            "width 180ms ease-out, height 180ms ease-out, background-color 180ms ease-out, opacity 140ms ease-out",
          zIndex: 120,
        }}
      >
        <span
          style={{
            opacity: isHoveringWord || isHoveringSidebar ? 0 : 1,
            color: "#ffffff",
            fontFamily: '"Lexend Tera", sans-serif',
            fontSize: "8px",
            lineHeight: "8px",
            letterSpacing: "0.12em",
            textTransform: "uppercase",
            transition: "opacity 120ms ease-out",
            userSelect: "none",
          }}
        >
          touch
        </span>
      </div>

    </main>
  );
}

