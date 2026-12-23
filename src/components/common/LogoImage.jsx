/**
 * The logo as the header and the first-run splash show it: at most 96 CSS
 * pixels, so a 3x screen needs 288 image pixels. The files are made by
 * scripts/generate-logo-images.mjs.
 *
 * index.html preloads the same srcset with the same sizes. The two must stay
 * identical, or the browser picks a different file here and fetches the logo
 * twice.
 */
export const LOGO_WEBP_SRCSET =
  "/images/Vet-Rate-org-logo-96.webp 96w, /images/Vet-Rate-org-logo-192.webp 192w, /images/Vet-Rate-org-logo-288.webp 288w";
export const LOGO_SIZES = "96px";
export const LOGO_FALLBACK_SRC = "/images/Vet-Rate-org-logo-192.png";

export default function LogoImage({ alt, className, size }) {
  return (
    <picture>
      <source type="image/webp" srcSet={LOGO_WEBP_SRCSET} sizes={LOGO_SIZES} />
      {/* Lowercase "fetchpriority" is intentional: react-dom 18.3.1 (pinned
          in package.json) doesn't recognize the camelCase "fetchPriority"
          DOM prop and logs a console warning for it. Don't "fix" this back
          to camelCase without also bumping react-dom. */}
      <img
        src={LOGO_FALLBACK_SRC}
        alt={alt}
        className={className}
        width={size}
        height={size}
        fetchpriority="high"
        decoding="async"
      />
    </picture>
  );
}
