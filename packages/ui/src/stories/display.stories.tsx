import type { Meta, StoryObj } from '@storybook/react-vite';
import { Heart, ShoppingBag } from 'lucide-react';
import {
  Accordion,
  AccordionItem,
  Alert,
  Badge,
  Breadcrumb,
  Button,
  EmptyState,
  ErrorState,
  Pagination,
  Price,
  Rating,
  Skeleton,
  Spinner,
  StatusPill,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  notify,
} from '../index';

const meta: Meta = { title: 'Display/Commerce & feedback' };
export default meta;

export const Prices: StoryObj = {
  render: () => (
    <div className="flex flex-col gap-4">
      <Price amountMinor={129_900} />
      <Price amountMinor={120_000} compareAtMinor={150_000} />
      <Price amountMinor={120_000} compareAtMinor={150_000} size="lg" showSaving />
      <Rating value={4.6} count={128} />
      <Rating value={3.5} count={1} size="md" />
    </div>
  ),
};

export const BadgesAndStatus: StoryObj = {
  render: () => (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap gap-2">
        <Badge tone="sale">Sale −20%</Badge>
        <Badge tone="bestseller">Bestseller</Badge>
        <Badge tone="new">New</Badge>
        <Badge tone="mama">Mama&apos;s favourite</Badge>
        <Badge tone="mini">Toddler</Badge>
        <Badge tone="muted">Out of stock</Badge>
      </div>
      <div className="flex flex-wrap gap-2">
        <StatusPill tone="warning">Pending confirmation</StatusPill>
        <StatusPill tone="info">Confirmed</StatusPill>
        <StatusPill tone="mama">Packed</StatusPill>
        <StatusPill tone="success">Shipped</StatusPill>
        <StatusPill tone="success">Delivered</StatusPill>
        <StatusPill tone="danger">Delivery failed</StatusPill>
        <StatusPill tone="neutral">Cancelled</StatusPill>
      </div>
    </div>
  ),
};

export const Alerts: StoryObj = {
  render: () => (
    <div className="grid max-w-md gap-3">
      <Alert tone="error">That email and password don&apos;t match.</Alert>
      <Alert tone="success" title="Email confirmed">
        Thanks! Order updates will reach you here.
      </Alert>
      <Alert tone="info">If an account exists for that email, we&apos;ve sent a reset link.</Alert>
    </div>
  ),
};

export const LoadingStates: StoryObj = {
  render: () => (
    <div className="grid max-w-sm grid-cols-2 gap-4">
      {[0, 1].map((key) => (
        <div key={key} className="space-y-2">
          <Skeleton className="aspect-square w-full rounded-lg" />
          <Skeleton className="h-4 w-4/5" />
          <Skeleton className="h-4 w-1/2" />
        </div>
      ))}
      <Spinner label="Loading products" className="text-action" />
    </div>
  ),
};

export const EmptyAndError: StoryObj = {
  render: () => (
    <div className="grid gap-8 lg:grid-cols-2">
      <EmptyState
        illustration={<ShoppingBag className="size-12" />}
        title="Your cart is waiting for something lovely"
        description="Have a look at what other mamas are loving this week."
        action={<Button>See bestsellers</Button>}
      />
      <ErrorState onRetry={() => undefined} reference="01JD8Z2K" />
    </div>
  ),
};

export const Toasts: StoryObj = {
  render: () => (
    <div className="flex flex-wrap gap-3">
      <Button onClick={() => notify.success('Added to cart')} leadingIcon={<ShoppingBag />}>
        Success toast
      </Button>
      <Button
        variant="secondary"
        onClick={() => notify.info('Saved to your wishlist')}
        leadingIcon={<Heart />}
      >
        Info toast
      </Button>
      <Button
        variant="danger"
        onClick={() => notify.error("We couldn't update your cart. Please try again.")}
      >
        Error toast
      </Button>
    </div>
  ),
};

export const Navigation: StoryObj = {
  render: () => (
    <div className="flex max-w-2xl flex-col gap-8">
      <Breadcrumb
        items={[
          { label: 'Home', href: '#' },
          { label: 'Mini World', href: '#' },
          { label: 'Toys & Games' },
        ]}
      />
      <Pagination page={6} totalPages={20} getHref={(page) => `?page=${page}`} />
      <Tabs defaultValue="details">
        <TabsList>
          <TabsTrigger value="details">Details</TabsTrigger>
          <TabsTrigger value="delivery">Delivery &amp; returns</TabsTrigger>
          <TabsTrigger value="reviews">Reviews (12)</TabsTrigger>
        </TabsList>
        <TabsContent value="details" className="py-4 text-body">
          Suitable for 1–3 years. BPA-free silicone.
        </TabsContent>
        <TabsContent value="delivery" className="py-4 text-body">
          Delivery in 2–4 days. Open and check before paying.
        </TabsContent>
        <TabsContent value="reviews" className="py-4 text-body">
          Reviews appear here.
        </TabsContent>
      </Tabs>
      <Accordion type="multiple" defaultValue={['description']}>
        <AccordionItem value="description" title="Description">
          A soft, squeezable toy that&apos;s gentle on teething gums.
        </AccordionItem>
        <AccordionItem value="delivery" title="Delivery & returns">
          Free delivery over Rs 3,000. 7-day easy returns.
        </AccordionItem>
      </Accordion>
    </div>
  ),
};
