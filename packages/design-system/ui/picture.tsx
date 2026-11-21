import { cn } from '@repo/design-system/ui/cn';

/**
 * An image from a web address, such as one that the person hosts elsewhere.
 * It fills its box and crops to it, so the box sets the size and nothing
 * moves when it loads. Give the box a fixed aspect ratio. On the web it is a
 * plain `<img>` that loads lazily, so no image code joins a first screen. An
 * empty `alt` marks an image that only decorates. `onError` hears a failed
 * load.
 */
export function Picture({
  src,
  alt,
  className,
  onError,
}: {
  readonly src: string;
  readonly alt: string;
  readonly className?: string;
  readonly onError?: () => void;
}) {
  return (
    <img
      src={src}
      alt={alt}
      loading="lazy"
      decoding="async"
      referrerPolicy="no-referrer"
      onError={onError}
      className={cn('block size-full object-cover', className)}
    />
  );
}
