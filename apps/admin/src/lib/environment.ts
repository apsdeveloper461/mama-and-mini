/** Which deployment this is, shown as a badge so nobody edits production thinking it's staging. */
export function environmentLabel(): { label: string; tone: 'warning' | 'info' } | null {
  const env =
    process.env.NEXT_PUBLIC_VERCEL_ENV ??
    (process.env.NODE_ENV === 'production' ? 'production' : 'development');
  if (env === 'production') return null;
  if (env === 'preview') return { label: 'Staging', tone: 'warning' };
  return { label: 'Local', tone: 'info' };
}
