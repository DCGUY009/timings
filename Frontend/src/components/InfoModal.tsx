import type { ReactNode } from 'react';
import { Dialog } from './ui/Dialog';

export type InfoPage = 'privacy' | 'terms' | 'contact';

export const CONTACT_EMAIL = 'outsideprotocolsupport@gmail.com';

export const INFO_PAGES: { id: InfoPage; title: string; body: ReactNode }[] = [
  {
    id: 'privacy',
    title: 'Privacy',
    // Keep this in step with src/analytics.ts and the Supabase setup.
    body: (
      <>
        <h3>What we store</h3>
        <p>Your email address and name, the routines, checklists and voice recordings you create, and your session history. They are kept in our database so you can use them on any device, and other users cannot see them.</p>
        <h3>The watch app</h3>
        <p>The Timings app for Wear OS keeps your routines, recordings and unsent sessions on the watch, and exchanges them with your account when you sign in. It does not use PostHog or any other analytics. Signing out removes your routines and recordings from the watch.</p>
        <h3>How we improve Timings</h3>
        <p>We use a service called PostHog to see how the app is used: the pages you open, what you tap, errors, and replays of visits. What you type into forms is hidden in replays. When you are logged in, this is linked to your name and email.</p>
        <p>We do not sell your information.</p>
        <h3>Deleting your data</h3>
        <p>You can delete your routines, recordings and history in Settings. You can also <a href="/delete-account" className="text-accent underline underline-offset-4">delete your account</a>, which removes your login too. To have usage records in PostHog removed, email {CONTACT_EMAIL}.</p>
      </>
    ),
  },
  {
    id: 'terms',
    title: 'Terms',
    body: (
      <>
        <p>By using Timings you agree to these terms.</p>
        <ul>
          <li>Keep your login details private. You are responsible for what happens in your account.</li>
          <li>Timings is a personal timer for yoga, workouts, meditation and focused work. It does not give medical advice.</li>
          <li>Timings is provided as it is, without warranties of any kind.</li>
          <li>We may update these terms. If you keep using Timings after a change, you accept the new terms.</li>
        </ul>
      </>
    ),
  },
  {
    id: 'contact',
    title: 'Contact',
    body: (
      <>
        <p>Questions, problems or ideas? We would love to hear from you.</p>
        <p>
          <a href={`mailto:${CONTACT_EMAIL}`} className="text-accent underline underline-offset-4 break-all">{CONTACT_EMAIL}</a>
        </p>
      </>
    ),
  },
];

export default function InfoModal({ page, onClose }: { page: InfoPage | null; onClose: () => void }) {
  const info = INFO_PAGES.find((p) => p.id === page);
  return (
    <Dialog open={!!info} onClose={onClose} title={info?.title ?? ''}>
      <div className="space-y-3 leading-relaxed [&_h3]:text-ink [&_h3]:font-semibold [&_h3]:pt-2 [&_ul]:list-disc [&_ul]:pl-5 [&_ul]:space-y-2">{info?.body}</div>
    </Dialog>
  );
}
