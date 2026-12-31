'use client';

import { useEffect, useRef, useState } from 'react';

const WIDTH = { desktop: 1440, mobile: 390 };

/** A real page at its real width, made smaller when it does not fit. */
export default function Frame({ src, device, title, frame }) {
  const box = useRef(null);
  const [space, setSpace] = useState(null);
  useEffect(() => {
    // Hidden behind another tab it has no size. It keeps the last one, so the page inside is not loaded again.
    const observer = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      if (width) setSpace({ width, height });
    });
    observer.observe(box.current);
    return () => observer.disconnect();
  }, []);
  const width = WIDTH[device];
  const scale = space ? Math.min(1, space.width / width) : 1;
  return (
    <div ref={box} className="st-frame">
      {space && (
        <iframe
          ref={frame}
          title={title}
          src={src}
          style={{
            width,
            height: space.height / scale,
            transform: `scale(${scale})`,
            left: Math.max(0, (space.width - width * scale) / 2),
          }}
        />
      )}
    </div>
  );
}
