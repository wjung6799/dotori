'use client';

import { useEffect } from 'react';
import Script from 'next/script';

// The school's Instagram profile, embedded on the home page. This block was on
// the home page until the July 2026 move to the CMS, which dropped it by
// accident; it is restored here as it was.
//
// Client component so the embed works after in-app navigation too: embed.js
// only converts the blockquotes present when it first runs, so coming back to
// the home page asks it to look again. Until (or if never) it runs, the
// blockquote is a plain link to the profile.
const PROFILE = 'https://www.instagram.com/dotori.school_yesol/?utm_source=ig_embed&utm_campaign=loading';

function processEmbeds() {
  window.instgrm?.Embeds?.process();
}

export default function InstagramFeed() {
  useEffect(() => {
    processEmbeds();
  }, []);

  return (
    <section className="container" style={{ maxWidth: 900, margin: '48px auto', textAlign: 'center' }}>
      <h2 style={{ color: '#6b5b47', marginBottom: '1rem', textAlign: 'center' }}>
        Follow Us on Instagram
      </h2>
      {/* Centred: embed.js swaps the blockquote for an iframe with no auto
          margins, which would otherwise sit at the left under a centred heading. */}
      <div style={{ display: 'flex', justifyContent: 'center' }}>
      <blockquote
        className="instagram-media"
        data-instgrm-permalink={PROFILE}
        data-instgrm-version="14"
        style={{
          background: '#FFF',
          border: 0,
          borderRadius: 3,
          boxShadow: '0 0 1px 0 rgba(0,0,0,0.5),0 1px 10px 0 rgba(0,0,0,0.15)',
          margin: '1px auto',
          maxWidth: 540,
          minWidth: 326,
          padding: 0,
          width: 'calc(100% - 2px)',
        }}
      >
        <div style={{ padding: 16 }}>
          <a
            href={PROFILE}
            style={{ background: '#FFFFFF', lineHeight: 0, padding: 0, textAlign: 'center', textDecoration: 'none', width: '100%' }}
            target="_blank"
            rel="noreferrer"
          >
            View this profile on Instagram
          </a>
        </div>
        <p style={{ color: '#c9c8cd', fontFamily: 'Arial,sans-serif', fontSize: 14, lineHeight: '17px', marginBottom: 0, marginTop: 8, overflow: 'hidden', padding: '8px 0 7px', textAlign: 'center', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
          <a
            href={PROFILE}
            style={{ color: '#c9c8cd', fontFamily: 'Arial,sans-serif', fontSize: 14, fontWeight: 'normal', lineHeight: '17px' }}
            target="_blank"
            rel="noreferrer"
          >
            Yesol Jung | Dotori School
          </a>{' '}
          (@
          <a
            href={PROFILE}
            style={{ color: '#c9c8cd', fontFamily: 'Arial,sans-serif', fontSize: 14, fontWeight: 'normal', lineHeight: '17px' }}
            target="_blank"
            rel="noreferrer"
          >
            dotori.school_yesol
          </a>
          ) • Instagram photos and videos
        </p>
      </blockquote>
      </div>
      <Script src="https://www.instagram.com/embed.js" strategy="lazyOnload" onLoad={processEmbeds} />
    </section>
  );
}
