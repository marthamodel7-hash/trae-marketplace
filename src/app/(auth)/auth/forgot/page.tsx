import { ForgotForm } from '../../_components/auth-forms';

export const metadata = { title: 'Reset password — TRAЕ' };

export default function ForgotPage() {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl">Forgot your password?</h1>
        <p className="mt-1.5 text-sm text-muted">Enter your account email and we&apos;ll issue a reset link.</p>
      </div>
      <ForgotForm />
    </div>
  );
}
