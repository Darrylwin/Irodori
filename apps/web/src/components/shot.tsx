import Image from 'next/image';
import type { Dictionary } from '@/i18n/dictionaries';
import { screenshots, type ScreenshotName } from '@/lib/screenshots';

type Props = { name: ScreenshotName; text: Dictionary['screens'] };

/** A real capture of the application, or its empty place. */
export function Shot({ name, text }: Props) {
  const image = screenshots[name];
  return image ? (
    <Image
      src={image}
      alt={text.names[name]}
      sizes="(min-width: 768px) 320px, 80vw"
      className="mx-auto h-auto w-full max-w-xs rounded-sheet border border-border"
    />
  ) : (
    <div className="mx-auto grid aspect-[9/19] w-full max-w-xs place-items-center rounded-sheet border-2 border-dashed border-field-border p-4 text-center text-muted">
      {text.pending}
    </div>
  );
}
