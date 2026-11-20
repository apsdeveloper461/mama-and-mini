import type { Meta, StoryObj } from '@storybook/react-vite';
import { Heart, MessageCircle, ShoppingBag } from 'lucide-react';
import { Button, IconButton } from '../index';

const meta: Meta<typeof Button> = {
  title: 'Actions/Button',
  component: Button,
  args: { children: 'Add to cart' },
  argTypes: {
    variant: {
      control: 'select',
      options: ['primary', 'secondary', 'ghost', 'danger', 'whatsapp', 'link'],
    },
    size: { control: 'select', options: ['sm', 'md', 'lg'] },
  },
};
export default meta;

type Story = StoryObj<typeof Button>;

export const Primary: Story = {};

export const AllStates: Story = {
  render: () => (
    <div className="flex flex-col gap-6">
      {(['primary', 'secondary', 'ghost', 'danger', 'whatsapp', 'link'] as const).map((variant) => (
        <div key={variant} className="flex flex-wrap items-center gap-3">
          <span className="w-24 text-meta text-ink-muted">{variant}</span>
          <Button variant={variant}>Default</Button>
          <Button variant={variant} disabled>
            Disabled
          </Button>
          <Button variant={variant} loading loadingLabel="Saving">
            Loading
          </Button>
        </div>
      ))}
    </div>
  ),
};

export const Sizes: Story = {
  render: () => (
    <div className="flex flex-wrap items-center gap-3">
      <Button size="sm">Small 36px</Button>
      <Button size="md">Medium 44px</Button>
      <Button size="lg" leadingIcon={<ShoppingBag />}>
        Large 52px
      </Button>
    </div>
  ),
};

export const FullWidthMobileCta: Story = {
  parameters: { viewport: { defaultViewport: 'mobile390' } },
  render: () => (
    <div className="flex flex-col gap-3">
      <Button size="lg" fullWidth leadingIcon={<ShoppingBag />}>
        Add to cart
      </Button>
      <Button size="lg" variant="secondary" fullWidth>
        Order now
      </Button>
      <Button size="lg" variant="whatsapp" fullWidth leadingIcon={<MessageCircle />}>
        Ask on WhatsApp
      </Button>
    </div>
  ),
};

export const IconButtons: Story = {
  render: () => (
    <div className="flex gap-3">
      <IconButton label="Add to wishlist">
        <Heart />
      </IconButton>
      <IconButton label="Add to wishlist" variant="secondary">
        <Heart />
      </IconButton>
      <IconButton label="Add to wishlist" disabled>
        <Heart />
      </IconButton>
    </div>
  ),
};
