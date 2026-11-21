import { cn } from '@repo/design-system/ui/cn';
import { Image } from 'react-native';

/** An image from a web address, on a device. It fills its box and crops to it. */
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
    <Image
      source={{ uri: src }}
      alt={alt}
      accessibilityIgnoresInvertColors
      resizeMode="cover"
      onError={onError}
      className={cn('size-full', className)}
    />
  );
}
