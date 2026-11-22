import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';
import {
  Button,
  Checkbox,
  ConfirmDialog,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogTitle,
  DialogTrigger,
  Sheet,
  SheetContent,
  SheetTrigger,
} from '../index';

const meta: Meta = { title: 'Overlays/Dialogs & sheets' };
export default meta;

export const PriceChangedDialog: StoryObj = {
  render: () => (
    <Dialog>
      <DialogTrigger asChild>
        <Button>Open dialog</Button>
      </DialogTrigger>
      <DialogContent>
        <DialogTitle>Some prices have changed</DialogTitle>
        <DialogDescription>
          Silicone teether: Rs 1,200 → Rs 1,100. Please review your order before placing it.
        </DialogDescription>
        <DialogFooter>
          <Button>Review and continue</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  ),
};

export const DestructiveConfirm: StoryObj = {
  render: function Render() {
    const [open, setOpen] = useState(false);
    return (
      <>
        <Button variant="danger" onClick={() => setOpen(true)}>
          Cancel order
        </Button>
        <ConfirmDialog
          open={open}
          onOpenChange={setOpen}
          tone="danger"
          title="Cancel order MM-10234?"
          description="Stock is returned and the customer is emailed. This can't be undone."
          confirmLabel="Cancel order MM-10234"
          onConfirm={() => setOpen(false)}
        />
      </>
    );
  },
};

export const FilterSheetMobile: StoryObj = {
  parameters: { viewport: { defaultViewport: 'mobile390' } },
  render: () => (
    <Sheet>
      <SheetTrigger asChild>
        <Button variant="secondary">Filter (2)</Button>
      </SheetTrigger>
      <SheetContent
        side="bottom"
        title="Filter"
        description="128 products"
        footer={
          <div className="flex gap-3">
            <Button variant="secondary" className="flex-1">
              Clear
            </Button>
            <Button className="flex-[2]">Show 128 products</Button>
          </div>
        }
      >
        <fieldset className="space-y-3">
          <legend className="mb-2 font-semibold">Shop by age</legend>
          <Checkbox label="Newborn (0–12 months)" />
          <Checkbox label="Toddler (1–3 years)" defaultChecked />
          <Checkbox label="Little Kids (4–7 years)" />
          <Checkbox label="Big Kids (8–12 years)" />
        </fieldset>
      </SheetContent>
    </Sheet>
  ),
};

export const MiniCartDrawer: StoryObj = {
  render: () => (
    <Sheet>
      <SheetTrigger asChild>
        <Button>Open mini-cart</Button>
      </SheetTrigger>
      <SheetContent
        side="right"
        title="Added to cart"
        footer={
          <Button fullWidth size="lg">
            Checkout · Rs 3,450
          </Button>
        }
      >
        <p className="text-body">Cart lines appear here.</p>
      </SheetContent>
    </Sheet>
  ),
};
