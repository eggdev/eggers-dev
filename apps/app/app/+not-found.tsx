import { Screen } from '@repo/design-system/ui/screen';
import { Text } from '@repo/design-system/ui/text';

/**
 * An address that matches no route. One answers it with status 404, and the
 * root layout writes `noindex, nofollow` into its document, so a search
 * engine drops it. Without this file, a production server answers a plain
 * text 404 with no document. The bar of the app links to the public page.
 */
export default function NotFound() {
  return (
    <Screen>
      <Text variant="heading">This page does not exist</Text>
      <Text tone="muted">Check the address, or open the public page from the bar above.</Text>
    </Screen>
  );
}
