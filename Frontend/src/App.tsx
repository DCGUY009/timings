import { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, Info, X } from 'lucide-react';
import type { ActiveScreen, Routine } from './types';
import { useRoutineStore } from './store/useRoutineStore';
import { navigate, parsePath, useDocumentTitle, useRoute } from './router';
import { customRoutines, findRoutine, preconfiguredRoutines } from './data/templates';
import { routineProps, track } from './analytics';

import type { AuthMode } from './components/AuthScreen';
import HomeScreen from './components/HomeScreen';
import LandingPage from './components/LandingPage';
import PasswordResetModal from './components/PasswordResetModal';
import Sidebar from './components/Sidebar';
import StatusBanner from './components/pwa/StatusBanner';
import { Button, IconButton, Spinner } from './components/ui/controls';
import { ConfirmDialog } from './components/ui/Dialog';

// Loaded when first needed, so the landing page stays small.
const screens = {
  auth: () => import('./components/AuthScreen'),
  progress: () => import('./components/ProgressScreen'),
  editor: () => import('./components/RoutineEditor'),
  routines: () => import('./components/RoutinesScreen'),
  settings: () => import('./components/SettingsScreen'),
  timer: () => import('./components/TimerScreen'),
  voice: () => import('./components/VoiceConfigureModal'),
};
const AuthScreen = lazy(screens.auth);
const ProgressScreen = lazy(screens.progress);
const RoutineEditor = lazy(screens.editor);
const RoutinesScreen = lazy(screens.routines);
const SettingsScreen = lazy(screens.settings);
const TimerScreen = lazy(screens.timer);
const VoiceConfigureModal = lazy(screens.voice);

function Loading({ label }: { label: string }) {
  return (
    <div role="status" className="min-h-dvh flex items-center justify-center gap-3 text-ink-2">
      <Spinner className="w-5 h-5" /> {label}
    </div>
  );
}

function Notices() {
  const notices = useRoutineStore((s) => s.notices);
  const dismiss = useRoutineStore((s) => s.dismissNotice);
  const emailConfirmed = useRoutineStore((s) => s.showEmailConfirmedAlert);
  const notify = useRoutineStore((s) => s.notify);

  useEffect(() => {
    if (!emailConfirmed) return;
    useRoutineStore.setState({ showEmailConfirmedAlert: false });
    notify('success', 'Your email is confirmed. Welcome to Timings.');
  }, [emailConfirmed]);

  return (
    <div className="fixed top-[max(1rem,env(safe-area-inset-top))] inset-x-0 z-[200] mx-auto w-full max-w-md px-4 space-y-2 pointer-events-none">
      {notices.map((n) => {
        const Icon = n.kind === 'error' ? AlertTriangle : n.kind === 'success' ? CheckCircle2 : Info;
        const tone = n.kind === 'error' ? 'text-danger' : n.kind === 'success' ? 'text-good' : 'text-ink-2';
        return (
          <div key={n.id} role={n.kind === 'error' ? 'alert' : 'status'} className="enter pointer-events-auto flex items-start gap-3 bg-raised border border-line-strong rounded-2xl pl-4 pr-1.5 py-1.5 shadow-xl shadow-black/40">
            <Icon aria-hidden className={`w-5 h-5 shrink-0 mt-3 ${tone}`} />
            <p className="flex-1 min-w-0 py-2.5 text-[15px] leading-normal break-words">{n.message}</p>
            <IconButton label="Dismiss" onClick={() => dismiss(n.id)}><X className="w-4.5 h-4.5" /></IconButton>
          </div>
        );
      })}
    </div>
  );
}

const SUGGESTED_CATEGORIES = ['Focus', 'Morning', 'Workout', 'Flexibility'];

export default function App() {
  const route = useRoute();
  const currentScreen = route.screen;
  useDocumentTitle(currentScreen);

  const status = useRoutineStore((s) => s.status);
  const loadError = useRoutineStore((s) => s.loadError);
  const user = useRoutineStore((s) => s.user);
  const routines = useRoutineStore((s) => s.routines);
  const history = useRoutineStore((s) => s.history);
  const totals = useRoutineStore((s) => s.totals);
  const hasOlderSessions = useRoutineStore((s) => s.hasOlderSessions);
  const loadingOlder = useRoutineStore((s) => s.loadingOlder);
  const streakDays = useRoutineStore((s) => s.streakDays);
  const activeRoutine = useRoutineStore((s) => s.activeRoutine);
  const templateChecks = useRoutineStore((s) => s.templateChecks);
  const store = useRoutineStore.getState();

  const [voiceRoutine, setVoiceRoutine] = useState<Routine | null>(null);
  const [preparingCopy, setPreparingCopy] = useState(false);
  const [authMode, setAuthMode] = useState<AuthMode>('login');
  const [editorDirty, setEditorDirty] = useState(false);
  /** Where the person was heading when unsaved edits stopped them */
  const [pendingLeave, setPendingLeave] = useState<ActiveScreen | null>(null);

  useEffect(() => {
    useRoutineStore.getState().initialize();
  }, []);

  // Once the app is usable, fetch the other screens so moving between them is instant.
  useEffect(() => {
    if (status !== 'ready') return;
    const id = setTimeout(() => Object.values(screens).forEach((load) => void load().catch(() => undefined)), 1500);
    return () => clearTimeout(id);
  }, [status]);

  // A tapped reminder opens its routine, unless that would interrupt a routine or lose edits.
  useEffect(() => {
    if (!('serviceWorker' in navigator)) return;
    const onMessage = (e: MessageEvent) => {
      if (e.data?.type !== 'open-url' || currentScreen === 'timer' || currentScreen === 'edit-routine') return;
      const target = parsePath(String(e.data.url));
      if (target.screen === 'timer') navigate('timer', target.routineId);
    };
    navigator.serviceWorker.addEventListener('message', onMessage);
    return () => navigator.serviceWorker.removeEventListener('message', onMessage);
  }, [currentScreen]);

  const isPublicScreen = currentScreen === 'landing' || currentScreen === 'auth';

  // Route guards
  useEffect(() => {
    if (status === 'signed-out' && !isPublicScreen) navigate('landing', undefined, { replace: true });
    if (status === 'ready' && isPublicScreen) navigate('dashboard', undefined, { replace: true });
  }, [status, isPublicScreen]);

  const custom = useMemo(() => customRoutines(routines), [routines]);
  const preconfigured = useMemo(() => preconfiguredRoutines(routines, templateChecks), [routines, templateChecks]);

  // The timer follows live data (e.g. a recording saved during setup is used immediately).
  const timerRoutine = useMemo(
    () => (currentScreen === 'timer' && route.routineId ? findRoutine(routines, route.routineId, templateChecks) : undefined),
    [currentScreen, route.routineId, routines, templateChecks],
  );

  // The editor gets a snapshot, so background refreshes never wipe unsaved edits.
  const editorRoutine = useMemo(() => {
    if (currentScreen !== 'edit-routine' || status !== 'ready') return undefined;
    if (!route.routineId) return activeRoutine;
    return customRoutines(useRoutineStore.getState().routines).find((r) => r.id === route.routineId) ?? undefined;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentScreen, route.routineId, activeRoutine, status]);

  // Unknown routine in the URL (deleted, mistyped): go back to the list.
  useEffect(() => {
    if (status !== 'ready') return;
    const missing =
      (currentScreen === 'timer' && !timerRoutine) ||
      (currentScreen === 'edit-routine' && route.routineId && !editorRoutine);
    if (missing) {
      store.notify('info', 'That routine could not be found.');
      navigate('routines', undefined, { replace: true });
    }
  }, [status, currentScreen, timerRoutine, editorRoutine, route.routineId]);

  const categories = useMemo(() => [...new Set([...SUGGESTED_CATEGORIES, ...custom.map((r) => r.category).filter(Boolean)])], [custom]);

  const leaveEditor = (screen: ActiveScreen) => {
    store.setActiveRoutine(null);
    navigate(screen, undefined, { replace: true });
  };
  const onNavigate = (screen: ActiveScreen) => {
    if (currentScreen !== 'edit-routine') return navigate(screen);
    if (editorDirty) setPendingLeave(screen);
    else leaveEditor(screen);
  };

  const startRoutine = (routine: Routine) => {
    track('routine_opened', { ...routineProps(routine), source_screen: currentScreen });
    navigate('timer', routine.id);
  };

  const handleEditRoutine = (routine: Routine) => {
    track('routine_edit_started', { ...routineProps(routine), source_screen: currentScreen });
    navigate('edit-routine', routine.id);
  };

  const handleCreateRoutine = () => {
    track('routine_create_started', { source_screen: currentScreen });
    store.setActiveRoutine(null);
    navigate('edit-routine');
  };

  const handleDuplicate = async (routine: Routine) => {
    track(routine.isPreconfigured ? 'routine_customize_started' : 'routine_duplicated', routineProps(routine));
    setPreparingCopy(true);
    try {
      const draft = await store.createCustomCopy(routine);
      store.setActiveRoutine(draft);
      navigate('edit-routine');
    } catch (e) {
      store.notify('error', `Could not copy this routine: ${(e as Error).message}`);
    } finally {
      setPreparingCopy(false);
    }
  };

  const saveEditedRoutine = async (savedRoutine: Routine) => {
    await store.saveRoutine(savedRoutine); // throws on failure, editor stays open
    leaveEditor('routines');
    store.notify('success', 'Routine saved.');
  };

  const saveVoice = async (recordings: Record<string, string>, durations: Record<string, number>) => {
    if (!voiceRoutine) return;
    if (Object.keys(recordings).length) {
      try {
        await store.saveStepRecordings(voiceRoutine, recordings, durations);
        store.notify('success', 'Recording saved.');
      } catch {
        return; // keep the dialog open; the store already showed the error
      }
    }
    setVoiceRoutine(null);
  };

  const logout = async () => {
    await store.logout();
    navigate('landing');
  };

  const deleteAccount = async () => {
    await store.deleteAccount(); // throws on failure, the dialog stays open
    navigate('landing', undefined, { replace: true });
  };

  const openAuth = (mode: AuthMode) => {
    setAuthMode(mode);
    navigate('auth');
  };

  // ---------------------------------------------------------------------------

  if (status === 'error') {
    return (
      <>
        <Notices />
        <div className="min-h-dvh flex items-center justify-center px-6">
          <div className="max-w-sm">
            <h1 className="text-2xl font-semibold mb-2">Timings couldn't load</h1>
            <p className="text-ink-2 leading-relaxed mb-6">{loadError}</p>
            <div className="flex gap-2.5">
              <Button variant="primary" onClick={() => store.reload()}>Try again</Button>
              {user && <Button onClick={logout}>Log out</Button>}
            </div>
          </div>
        </div>
      </>
    );
  }

  if (status === 'booting' || status === 'loading' || (status === 'ready' && isPublicScreen)) {
    return (
      <>
        <Notices />
        <Loading label={status === 'booting' ? 'Opening Timings' : 'Loading your routines'} />
      </>
    );
  }

  if (currentScreen === 'landing' || status === 'signed-out') {
    return (
      <>
        <Notices />
        <StatusBanner />
        {currentScreen === 'auth' ? (
          <Suspense fallback={<Loading label="Opening" />}>
            <AuthScreen key={authMode} initialMode={authMode} onBack={() => navigate('landing')} />
          </Suspense>
        ) : (
          <LandingPage onAuth={openAuth} />
        )}
      </>
    );
  }

  if (currentScreen === 'timer') {
    if (!timerRoutine) return <Loading label="Opening routine" />;
    return (
      <>
        <Notices />
        <Suspense fallback={<Loading label="Opening routine" />}>
          <TimerScreen
            key={timerRoutine.id}
            routine={timerRoutine}
            onFinished={(minutes, rate) => void store.completeSession(timerRoutine, minutes, rate)}
            onClose={() => navigate('dashboard', undefined, { replace: true })}
          />
        </Suspense>
      </>
    );
  }

  const renderScreen = () => {
    switch (currentScreen) {
      case 'dashboard':
        return (
          <HomeScreen
            user={user}
            customRoutines={custom}
            preconfiguredRoutines={preconfigured}
            history={history}
            streakDays={streakDays}
            onStartRoutine={startRoutine}
            onCreateRoutine={handleCreateRoutine}
            onNavigate={onNavigate}
          />
        );
      case 'routines':
        return (
          <RoutinesScreen
            customRoutines={custom}
            preconfiguredRoutines={preconfigured}
            history={history}
            onStartRoutine={startRoutine}
            onEditRoutine={handleEditRoutine}
            onDeleteRoutine={(id) => void store.deleteRoutine(id)}
            onCreateRoutine={handleCreateRoutine}
            onEditVoice={setVoiceRoutine}
            onDuplicate={handleDuplicate}
          />
        );
      case 'edit-routine':
        return (
          <RoutineEditor
            key={editorRoutine?.id ?? 'new'}
            routine={editorRoutine ?? null}
            categories={categories}
            onSave={saveEditedRoutine}
            onCancel={() => onNavigate('routines')}
            onDirtyChange={setEditorDirty}
          />
        );
      case 'history':
        return (
          <ProgressScreen
            history={history}
            totals={totals}
            hasOlder={hasOlderSessions}
            loadingOlder={loadingOlder}
            onLoadOlder={() => void store.loadOlderSessions()}
            streakDays={streakDays}
            ownRoutines={custom.length}
            onBrowse={() => navigate('routines')}
          />
        );
      case 'settings':
        return (
          <SettingsScreen
            user={user}
            sessionCount={totals?.sessions ?? history.length}
            onUpdateProfile={store.updateProfile}
            onClearHistory={() => void store.clearHistory()}
            onDeleteEverything={() => void store.resetWorkspace().catch(() => undefined)}
            onDeleteAccount={deleteAccount}
            onLogout={logout}
          />
        );
      default:
        return null;
    }
  };

  const editing = currentScreen === 'edit-routine';
  return (
    <div className="flex min-h-dvh">
      <Notices />
      <PasswordResetModal />
      <Sidebar currentScreen={currentScreen} onNavigate={onNavigate} user={user} hideTabBar={editing} />
      <main className={`flex-1 min-w-0 md:pb-0 ${editing ? '' : 'pb-[calc(4.5rem+env(safe-area-inset-bottom))]'}`}>
        <StatusBanner />
        <Suspense fallback={<Loading label="Loading" />}>{renderScreen()}</Suspense>
      </main>

      {preparingCopy && (
        <div className="fixed inset-0 z-[150] bg-bg/90">
          <Loading label="Copying routine" />
        </div>
      )}
      {voiceRoutine && (
        <Suspense fallback={null}>
          <VoiceConfigureModal
            open
            steps={voiceRoutine.steps.filter((s) => s.stepFormat === 'audio-loop')}
            onClose={() => setVoiceRoutine(null)}
            onSave={saveVoice}
          />
        </Suspense>
      )}
      <ConfirmDialog
        open={!!pendingLeave}
        title="Leave without saving?"
        confirm="Discard changes"
        cancel="Keep editing"
        danger
        onClose={() => setPendingLeave(null)}
        onConfirm={() => pendingLeave && leaveEditor(pendingLeave)}
      >
        Your changes to this routine will be lost.
      </ConfirmDialog>
    </div>
  );
}
