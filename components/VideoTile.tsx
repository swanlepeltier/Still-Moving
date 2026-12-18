"use client";

import { memo, useCallback, useState, type CSSProperties } from "react";
import type { Media } from "@/lib/videos";
import LazyVideo from "./LazyVideo";
import { ExpandIcon } from "./icons";

type TileStyle = CSSProperties & { "--tile-delay"?: string };

type VideoTileProps = {
  media: Media;
  index: number;
  hidden: boolean;
  paused: boolean;
  /** The wall is being resized; freeze playback so decoding cannot compete with layout. */
  suspended: boolean;
  onOpen: (id: string, element: HTMLButtonElement) => void;
  registerRef: (id: string, element: HTMLButtonElement | null) => void;
};

function VideoTile({
  media,
  index,
  hidden,
  paused,
  suspended,
  onOpen,
  registerRef,
}: VideoTileProps) {
  const buttonRef = useCallback(
    (element: HTMLButtonElement | null) => registerRef(media.id, element),
    [registerRef, media.id],
  );

  const handleClick = useCallback(
    (event: React.MouseEvent<HTMLButtonElement>) => {
      onOpen(media.id, event.currentTarget);
    },
    [media.id, onOpen],
  );

  const [failed, setFailed] = useState(false);
  const handleError = useCallback(() => setFailed(true), []);

  // Entrance is a plain CSS animation (see .tile / @keyframes tile-enter in
  // globals.css): no Motion component or JS-driven animation per tile, so a
  // large wall mounts without a burst of script work.
  //
  // It must only play once. React reorders keyed tiles by moving their DOM
  // nodes during a shuffle, and moving a connected node restarts any CSS
  // animation on it and its descendants. Clearing the animation as soon as it
  // finishes keeps a shuffle from replaying the fade-in over the glide.
  const [entered, setEntered] = useState(false);
  const handleAnimationEnd = useCallback(
    (event: React.AnimationEvent<HTMLElement>) => {
      if (event.target === event.currentTarget) setEntered(true);
    },
    [],
  );
  const delay = Math.min(index * 0.04, 0.4);
  const style: TileStyle = { "--tile-delay": `${delay}s` };
  if (entered) style.animation = "none";

  return (
    <article
      className="tile"
      style={style}
      onAnimationEnd={handleAnimationEnd}
      data-kind={media.kind}
      data-fit={media.fit}
      data-error={failed || undefined}
      data-hidden={hidden || undefined}
      aria-hidden={hidden || undefined}
    >
      <div className="tile-media">
        {media.kind === "image" ? (
          // The still is its own poster: no generated frame, no video element.
          <img
            className="tile-image"
            src={media.src}
            alt=""
            loading="lazy"
            decoding="async"
            draggable={false}
          />
        ) : (
          <LazyVideo
            src={media.src}
            poster={media.poster}
            paused={paused}
            suspended={suspended}
            onError={handleError}
            className="tile-video"
          />
        )}
        <span className="tile-veil" aria-hidden="true" />
      </div>

      <div className="tile-top" aria-hidden="true">
        <span className="tile-index">
          {failed ? "!" : String(index + 1).padStart(2, "0")}
        </span>
        <span className="tile-expand">
          <ExpandIcon />
        </span>
      </div>

      <div className="tile-caption">
        {media.collection ? (
          <span className="tile-collection">{media.collection}</span>
        ) : null}
        <h2 className="tile-title">{media.title}</h2>
        <span className="tile-meta">
          {media.kind === "video"
            ? failed
              ? "Unsupported format"
              : "Muted loop"
            : "Still"}
        </span>
      </div>

      <button
        ref={buttonRef}
        type="button"
        className="tile-hit"
        onClick={handleClick}
        aria-label={
          failed
            ? `${media.title}, unsupported format. Open full screen`
            : `Open ${media.title} full screen`
        }
      />
    </article>
  );
}

// Tile props are primitives plus the stable media object and memoized
// callbacks, so the wall's own state changes (resize, adjust, lightbox) only
// re-render the tiles whose props actually changed.
export default memo(VideoTile);
