import { toggleFavorite } from '@/app/actions/favorites';
import { IconHeart } from '@/components/common/icons';
import { cn } from '@/lib/utils';

/**
 * 3.2 (#86): heart button on product cards and the product page. Works without
 * JavaScript; a guest is sent to log in and the product is saved on the way back.
 */
export function FavoriteButton({ productId, slug, name, favorited, back, withLabel, className }: { productId: string; slug: string; name: string; favorited: boolean; back: string; withLabel?: boolean; className?: string }) {
  return (
    <form action={toggleFavorite} className={className}>
      <input type="hidden" name="product" value={productId} />
      <input type="hidden" name="slug" value={slug} />
      <input type="hidden" name="back" value={back} />
      <input type="hidden" name="on" value={favorited ? '0' : '1'} />
      <button
        type="submit"
        aria-pressed={favorited}
        aria-label={favorited ? `取消收藏 ${name}` : `收藏 ${name}`}
        className={cn(
          'inline-flex items-center gap-1.5 rounded-full font-bold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary',
          withLabel ? 'min-h-11 border border-border bg-card px-4 text-[15px]' : 'size-10 justify-center bg-card/90 shadow-sm',
          favorited ? 'text-primary' : 'text-muted hover:text-primary',
        )}
      >
        <IconHeart size={withLabel ? 20 : 22} filled={favorited} />
        {withLabel ? <span>{favorited ? '已收藏' : '收藏'}</span> : null}
      </button>
    </form>
  );
}
