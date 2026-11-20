import { resolveColor } from '@mm/design-tokens';
import type { Preview } from '@storybook/react-vite';
import { Toaster } from '../src';
import './preview.css';

const preview: Preview = {
  parameters: {
    layout: 'padded',
    backgrounds: {
      options: {
        canvas: { name: 'Cream (canvas)', value: resolveColor('canvas') },
        surface: { name: 'White (surface)', value: resolveColor('surface') },
        mama: { name: 'Blush (Mama)', value: resolveColor('mama') },
        mini: { name: 'Mint tint (Mini)', value: resolveColor('mini') },
      },
    },
    viewport: {
      options: {
        mobile360: { name: 'Mobile 360', styles: { width: '360px', height: '780px' } },
        mobile390: { name: 'Mobile 390', styles: { width: '390px', height: '844px' } },
        tablet768: { name: 'Tablet 768', styles: { width: '768px', height: '1024px' } },
        laptop1280: { name: 'Laptop 1280', styles: { width: '1280px', height: '800px' } },
        wide1440: { name: 'Wide 1440', styles: { width: '1440px', height: '900px' } },
      },
    },
    a11y: { test: 'error' },
    controls: { expanded: true },
  },
  initialGlobals: {
    backgrounds: { value: 'canvas' },
  },
  decorators: [
    (Story) => (
      <>
        <Story />
        <Toaster />
      </>
    ),
  ],
};

export default preview;
