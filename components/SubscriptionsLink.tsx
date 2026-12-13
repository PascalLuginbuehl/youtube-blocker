import { buttonVariants } from '@/components/ui/button';

export const SUBSCRIPTIONS_URL = 'https://www.youtube.com/feed/subscriptions';

/** Shown on the Home page, whose recommendation feed is hidden. */
export function SubscriptionsLink() {
  return (
    <div className="fixed top-1/2 left-1/2 z-[2147483647] -translate-x-1/2 -translate-y-1/2">
      <a href={SUBSCRIPTIONS_URL} className={buttonVariants({ size: 'lg', className: 'shadow-lg' })}>
        Go to Subscriptions
      </a>
    </div>
  );
}
