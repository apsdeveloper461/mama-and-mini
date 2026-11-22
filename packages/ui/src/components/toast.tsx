import type { ComponentProps, ReactNode } from 'react';
import { Toaster as SonnerToaster, toast } from 'sonner';

export type ToasterProps = ComponentProps<typeof SonnerToaster>;

/** Mount once per app. Success/info toasts auto-dismiss after 5s; errors stay until dismissed. */
export function Toaster(props: ToasterProps) {
  return (
    <SonnerToaster
      position="bottom-center"
      duration={5000}
      closeButton
      toastOptions={{
        unstyled: true,
        classNames: {
          toast:
            'flex w-full items-start gap-3 rounded-lg border border-line bg-surface p-4 text-small text-ink shadow-e3 sm:w-96',
          title: 'font-semibold',
          description: 'text-ink-muted',
          actionButton:
            'ml-auto rounded-full bg-ink px-3 py-1 text-meta font-semibold text-inverse',
          closeButton: 'text-ink-muted',
          error: 'border-danger',
          success: 'border-success',
        },
      }}
      {...props}
    />
  );
}

/** Thin wrapper so apps import toast from one place; errors persist until dismissed. */
export const notify = {
  success: (message: ReactNode, options?: Parameters<typeof toast.success>[1]) =>
    toast.success(message, options),
  info: (message: ReactNode, options?: Parameters<typeof toast.info>[1]) =>
    toast.info(message, options),
  error: (message: ReactNode, options?: Parameters<typeof toast.error>[1]) =>
    toast.error(message, { duration: Number.POSITIVE_INFINITY, ...options }),
  dismiss: toast.dismiss,
};
