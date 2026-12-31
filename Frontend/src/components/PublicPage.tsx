import { CONTACT_EMAIL, INFO_PAGES } from './InfoModal';

/** Pages with their own address, which the Play Store links to. No sign-in needed. */
export default function PublicPage({ page }: { page: 'privacy' | 'delete-account' }) {
  return (
    <main className="enter max-w-xl mx-auto px-6 py-10 space-y-3 leading-relaxed [&_h2]:font-semibold [&_h3]:font-semibold [&_h3]:pt-2 [&_ol]:list-decimal [&_ol]:pl-5 [&_ol]:space-y-2">
      {page === 'privacy' ? (
        <>
          <h1 className="text-[28px] font-semibold tracking-tight">Timings privacy</h1>
          {INFO_PAGES.find((p) => p.id === 'privacy')!.body}
        </>
      ) : (
        <>
          <h1 className="text-[28px] font-semibold tracking-tight">Delete your Timings account</h1>
          <p>This works for accounts used on the website and on the watch app.</p>
          <ol>
            <li>
              Sign in at <a href="/" className="text-accent underline underline-offset-4">timings.online</a>.
            </li>
            <li>Open Settings and choose Delete account.</li>
            <li>Confirm. The deletion happens straight away.</li>
          </ol>
          <p>
            It removes your login, name, email address, routines, checklists, voice recordings and session history. To
            have usage records in PostHog removed too, or if you cannot sign in, email{' '}
            <a href={`mailto:${CONTACT_EMAIL}`} className="text-accent underline underline-offset-4 break-all">{CONTACT_EMAIL}</a>.
          </p>
        </>
      )}
      <p className="pt-4">
        <a href="/" className="text-accent underline underline-offset-4">Back to Timings</a>
      </p>
    </main>
  );
}
