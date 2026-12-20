import { currentUser } from '@clerk/nextjs/server';
import { redirect } from 'next/navigation';
import OnboardingForm from '@/components/OnboardingForm';

export default async function OnboardingPage() {
  const user = await currentUser();
  if (!user) redirect('/sign-in');
  if (user.publicMetadata.role === 'admin' || user.publicMetadata.profile_complete === true) redirect('/dashboard');

  return (
    <main className="app-shell-bg flex min-h-screen items-center justify-center px-4 py-12 text-white">
      <OnboardingForm initialName={user.fullName || ''} />
    </main>
  );
}
