"use client";

import { useEffect } from "react";

// Last line of defence: if anything on the wall throws while rendering, show a
// calm recovery screen instead of a blank document. The wall itself already
// isolates bad media (per-file try/catch on the server, clamped geometry,
// video error handling); this catches the unexpected.
export default function WallError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <main className="error-wall" role="alert">
      <p className="empty-kicker">Signal lost</p>
      <h1 className="empty-title">The wall hit a snag.</h1>
      <p className="empty-copy">
        One of the files in <code>public/media</code> could not be rendered.
        Remove or re-encode it, then try again.
      </p>
      <button type="button" className="error-retry" onClick={() => reset()}>
        Reload the wall
      </button>
    </main>
  );
}
