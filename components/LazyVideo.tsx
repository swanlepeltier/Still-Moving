"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useReducedMotion } from "motion/react";

type LazyVideoProps = {
  src: string;
  poster: string | null;
  /** Pause everything while the full-screen view is open. */
  paused: boolean;
  /** Pause while the wall is mid-resize; the current frame stays on screen. */
  suspended?: boolean;
  /** Called once when the browser cannot decode the file. */
  onError?: () => void;
  className?: string;
};

/* --------------------------------------------------------------------------
 * Shared observers
 *
 * A wall can hold dozens of videos, and each one needs the same two checks:
 * "near the viewport yet?" and "actually on screen?". Creating two
 * IntersectionObservers per tile meant 2N observers and 2N callbacks for what
 * is one geometric question. These module-level observers watch every tile at
 * once and dispatch to the registered callback; they are torn down when the
 * last tile unregisters, so nothing leaks between navigations.
 * ------------------------------------------------------------------------ */

type LoadCallback = () => void;
type ViewCallback = (inView: boolean) => void;

const loadCallbacks = new Map<Element, LoadCallback>();
let loadObserver: IntersectionObserver | null = null;

function watchLoad(element: Element, callback: LoadCallback) {
  if (!loadObserver) {
    loadObserver = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          const notify = loadCallbacks.get(entry.target);
          if (!notify) continue;
          loadCallbacks.delete(entry.target);
          loadObserver?.unobserve(entry.target);
          notify();
        }
        // Every watched tile has loaded its src: release the observer instead
        // of leaving it alive with zero targets until a tile unmounts.
        if (loadCallbacks.size === 0 && loadObserver) {
          loadObserver.disconnect();
          loadObserver = null;
        }
      },
      { rootMargin: "500px 0px" },
    );
  }
  const observer = loadObserver;
  loadCallbacks.set(element, callback);
  observer.observe(element);

  return () => {
    loadCallbacks.delete(element);
    observer.unobserve(element);
    if (loadCallbacks.size === 0 && loadObserver === observer) {
      observer.disconnect();
      loadObserver = null;
    }
  };
}

const viewCallbacks = new Map<Element, ViewCallback>();
let viewObserver: IntersectionObserver | null = null;

function watchView(element: Element, callback: ViewCallback) {
  if (!viewObserver) {
    viewObserver = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          const notify = viewCallbacks.get(entry.target);
          if (!notify) continue;
          notify(entry.isIntersecting && entry.intersectionRatio > 0.12);
        }
      },
      { threshold: [0, 0.12, 0.5] },
    );
  }
  const observer = viewObserver;
  viewCallbacks.set(element, callback);
  observer.observe(element);

  return () => {
    viewCallbacks.delete(element);
    observer.unobserve(element);
    if (viewCallbacks.size === 0 && viewObserver === observer) {
      observer.disconnect();
      viewObserver = null;
    }
  };
}

/**
 * Poster-first, viewport-aware video.
 *
 * - Nothing is downloaded until the tile is within half a screen.
 * - Playback is limited to videos actually on screen; everything else pauses.
 * - Posters cover the gap while a file is fetched.
 * - A resize drag pauses playback: every tile is being rescaled at once, and
 *   asking the decoder to keep up with eight of them is what makes the whole
 *   window feel stuck. Pausing freezes the last decoded frame in place, so the
 *   tiles still glide, and it resumes ~200ms after the drag stops.
 * - With reduced motion enabled, the tile stays a still image; the full-screen
 *   view offers a play control instead.
 * - A file the browser cannot decode (corrupt, exotic codec) stops loading and
 *   keeps its poster instead of retrying behind the scenes or throwing.
 */
export default function LazyVideo({
  src,
  poster,
  paused,
  suspended = false,
  onError,
  className,
}: LazyVideoProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const [shouldLoad, setShouldLoad] = useState(false);
  const [inView, setInView] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [failed, setFailed] = useState(false);
  const reducedMotion = useReducedMotion();

  const handleError = useCallback(() => {
    setFailed(true);
    // A failure can land mid-playback (truncated download, decoder error):
    // drop the playing state so the poster comes back instead of a dark tile.
    setPlaying(false);
    onError?.();
  }, [onError]);

  useEffect(() => {
    if (failed) return;
    const host = hostRef.current;
    if (!host) return;
    return watchLoad(host, () => setShouldLoad(true));
  }, [failed]);

  useEffect(() => {
    if (!shouldLoad || failed) return;
    const host = hostRef.current;
    if (!host) return;
    return watchView(host, (visible) =>
      setInView((current) => (current === visible ? current : visible)),
    );
  }, [shouldLoad, failed]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    const shouldPlay =
      shouldLoad && inView && !paused && !suspended && !reducedMotion && !failed;
    if (!shouldPlay) {
      video.pause();
      return;
    }

    const resume = () => {
      if (!document.hidden) void video.play().catch(() => {});
    };

    resume();
    document.addEventListener("visibilitychange", resume);
    return () => document.removeEventListener("visibilitychange", resume);
  }, [shouldLoad, inView, paused, suspended, reducedMotion, failed]);

  return (
    <div ref={hostRef} className={`lazy-video ${className ?? ""}`}>
      {poster ? (
        // Plain <img>: posters are already small, local, static files.
        <img
          className={`lazy-poster${playing && !failed ? " is-hidden" : ""}`}
          src={poster}
          alt=""
          loading="lazy"
          decoding="async"
          draggable={false}
        />
      ) : (
        <span className="lazy-poster lazy-poster--empty" aria-hidden="true" />
      )}

      <video
        ref={videoRef}
        className={`lazy-media${playing ? " is-playing" : ""}`}
        src={shouldLoad && !failed ? src : undefined}
        preload={inView ? "auto" : "metadata"}
        muted
        loop
        playsInline
        disablePictureInPicture
        tabIndex={-1}
        aria-hidden="true"
        onPlaying={() => setPlaying(true)}
        onError={shouldLoad ? handleError : undefined}
      />
    </div>
  );
}
