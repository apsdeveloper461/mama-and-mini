import { LoginForm } from './login-form';

export const metadata = { title: 'Sign in' };

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

const NOTICES: Record<string, string> = {
  signedOut: "You've signed out.",
  expired: 'Your session ended. Please sign in again.',
  invited: 'Your password is set. Sign in to continue.',
};

export default async function LoginPage({ searchParams }: Props) {
  const params = await searchParams;
  const next = typeof params.next === 'string' ? params.next : '/';
  const notice = Object.keys(NOTICES).find((key) => params[key] === '1');
  return <LoginForm next={next} notice={notice ? NOTICES[notice] : undefined} />;
}
