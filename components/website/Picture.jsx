/** A photo of the website, in the size that fits. */
export function Picture({ image, sizes = '100vw', eager, className, decorative }) {
  if (!image) return null;
  return (
    <img
      src={(image.sizes.find((s) => s.w >= 960) ?? image.sizes.at(-1)).url}
      srcSet={image.sizes.map((s) => `${s.url} ${s.w}w`).join(', ')}
      sizes={sizes}
      width={image.width}
      height={image.height}
      alt={decorative ? '' : image.alt}
      loading={eager ? 'eager' : 'lazy'}
      fetchPriority={eager ? 'high' : undefined}
      decoding="async"
      className={className}
    />
  );
}
