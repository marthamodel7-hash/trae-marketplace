'use client';

import { useState } from 'react';
import { Button, Input } from '@/components/ui/primitives';

/** Newsletter signup — records the address for the team; honestly labeled. */
export function NewsletterForm() {
  const [email, setEmail] = useState('');
  const [state, setState] = useState<'idle' | 'sending' | 'done' | 'error'>('idle');
  const [message, setMessage] = useState('');

  const submit = async () => {
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setMessage('Enter a valid email address.');
      setState('error');
      return;
    }
    setState('sending');
    try {
      const res = await fetch('/api/catalog/newsletter', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ email: email.trim() }),
      });
      const data = (await res.json()) as { recorded?: boolean; emailDeliveryConfigured?: boolean; error?: string };
      if (!res.ok) throw new Error(data.error ?? 'Could not record your signup.');
      setMessage('Registered. Email delivery isn’t configured on this platform yet, so you won’t receive messages until the team sets it up.');
      setState('done');
      setEmail('');
    } catch (e) {
      setMessage(e instanceof Error ? e.message : 'Something went wrong.');
      setState('error');
    }
  };

  return (
    <div>
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        <Input
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="you@example.com"
          aria-label="Email for newsletter"
          className="!py-2 text-[13px]"
          disabled={state === 'sending'}
        />
        <Button type="submit" size="sm" variant="secondary" loading={state === 'sending'} className="shrink-0">
          Join
        </Button>
      </form>
      {message && <p className={state === 'error' ? 'mt-2 text-xs text-danger' : 'mt-2 text-xs text-muted'}>{message}</p>}
      <p className="mt-2 text-[11px] text-faint">Signups are recorded for the marketplace team — no email is sent yet.</p>
    </div>
  );
}
