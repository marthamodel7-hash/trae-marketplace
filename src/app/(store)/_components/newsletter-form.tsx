'use client';

import { useState } from 'react';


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
        <input
          type="email"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="Email Address"
          aria-label="Newsletter email"
          aria-describedby={message ? 'newsletter-status' : undefined}
          className="h-auto min-w-0 flex-1 rounded-none border border-signal/30 bg-signal/[0.06] px-4 py-2.5 text-base text-white placeholder:text-white/65 focus:border-signal focus:outline-none transition-colors"
          disabled={state === 'sending'}
        />
        <button
          type="submit"
          disabled={state === 'sending'}
          className="shrink-0 bg-signal px-6 py-2 text-xs font-bold uppercase tracking-widest text-white transition-colors hover:bg-brand-bright disabled:opacity-40"
        >
          {state === 'sending' ? 'Joining…' : 'Join'}
        </button>
      </form>
      {message && (
        <p
          id="newsletter-status"
          role="status"
          aria-live="polite"
          className={state === 'error' ? 'mt-2 text-xs font-bold uppercase tracking-wider text-danger' : 'mt-2 text-xs text-white/65'}
        >
          {message}
        </p>
      )}
    </div>
  );
}
