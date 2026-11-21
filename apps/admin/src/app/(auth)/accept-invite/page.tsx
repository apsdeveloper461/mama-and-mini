import { InviteForm } from './invite-form';

export const metadata = { title: 'Set your password' };

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export default async function AcceptInvitePage({ searchParams }: Props) {
  const token = (await searchParams).token;
  return <InviteForm token={typeof token === 'string' ? token : ''} />;
}
