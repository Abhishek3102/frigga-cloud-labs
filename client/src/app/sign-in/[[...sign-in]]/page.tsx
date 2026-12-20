import { SignIn } from '@clerk/nextjs';

export default function SignInPage() {
  return (
    <main className="app-shell-bg flex min-h-screen items-center justify-center px-4 py-16">
      <SignIn routing="path" path="/sign-in" signUpUrl="/sign-up" forceRedirectUrl="/dashboard" />
    </main>
  );
}
