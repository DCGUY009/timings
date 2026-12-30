import { useEffect, useMemo, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { AlertTriangle, CheckCircle2, Info, RefreshCw, X } from 'lucide-react';
import { ActiveScreen, PracticeStep, Routine } from './types';
import { useRoutineStore } from './store/useRoutineStore';
import { navigate, useDocumentTitle, useRoute } from './router';
import { customRoutines, findRoutine, preconfiguredRoutines } from './data/templates';
import { routineProps, track } from './analytics';

// Import View Components
import LandingPage from './components/LandingPage';
import AuthScreen from './components/AuthScreen';
import VoiceConfigureModal from './components/VoiceConfigureModal';
import Sidebar from './components/Sidebar';
import Dashboard from './components/Dashboard';
import RoutinesDashboard from './components/RoutinesDashboard';
import RoutineEditor from './components/RoutineEditor';
import HistoryDashboard from './components/HistoryDashboard';
import SettingsScreen from './components/SettingsScreen';
import TimerScreen from './components/TimerScreen';
import ProfileScreen from './components/ProfileScreen';
import PasswordResetModal from './components/PasswordResetModal';
import PwaBanners from './components/pwa/PwaBanners';

function FullScreenMessage({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex bg-[#0d1527] items-center justify-center min-h-screen text-sans select-none px-6">
      <div className="flex flex-col items-center text-center max-w-md">{children}</div>
    </div>
  );
}

function Spinner({ label }: { label: string }) {
  return (
    <FullScreenMessage>
      <div className="w-12 h-12 rounded-full border-4 border-primary-container border-t-transparent animate-spin mb-4"></div>
      <p className="text-body-md text-on-surface-variant font-mono">{label}</p>
    </FullScreenMessage>
  );
}

function Notices() {
  const notices = useRoutineStore((s) => s.notices);
  const dismiss = useRoutineStore((s) => s.dismissNotice);
  const showEmailConfirmedAlert = useRoutineStore((s) => s.showEmailConfirmedAlert);

  useEffect(() => {
    if (!showEmailConfirmedAlert) return;
    const timer = setTimeout(() => useRoutineStore.setState({ showEmailConfirmedAlert: false }), 6000);
    return () => clearTimeout(timer);
  }, [showEmailConfirmedAlert]);

  const items = [
    ...(showEmailConfirmedAlert
      ? [{ id: -1, kind: 'success' as const, message: 'Email confirmed! Your account has been successfully verified.' }]
      : []),
    ...notices,
  ];

  return (
    <div className="fixed top-6 left-1/2 -translate-x-1/2 z-[200] w-full max-w-md px-4 space-y-3 pointer-events-none">
      <AnimatePresence>
        {items.map((n) => {
          const Icon = n.kind === 'error' ? AlertTriangle : n.kind === 'success' ? CheckCircle2 : Info;
          const tone =
            n.kind === 'error'
              ? 'border-red-500/30 text-red-300'
              : n.kind === 'success'
                ? 'border-emerald-500/30 text-emerald-300'
                : 'border-primary-container/30 text-primary-container';
          return (
            <motion.div
              key={n.id}
              initial={{ opacity: 0, y: -30 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -15 }}
              className={`pointer-events-auto bg-surface-container-high border ${tone} rounded-2xl p-4 shadow-2xl backdrop-blur-md flex items-start justify-between gap-3`}
              role={n.kind === 'error' ? 'alert' : 'status'}
            >
              <div className="flex items-start gap-3">
                <Icon className="w-5 h-5 shrink-0 mt-0.5" />
                <p className="text-sm font-sans text-on-surface">{n.message}</p>
              </div>
              <button
                onClick={() =>
                  n.id === -1 ? useRoutineStore.setState({ showEmailConfirmedAlert: false }) : dismiss(n.id)
                }
                className="text-on-surface-variant hover:text-white p-1 rounded-lg hover:bg-white/5 transition-colors cursor-pointer"
                aria-label="Dismiss"
              >
                <X className="w-4 h-4" />
              </button>
            </motion.div>
          );
        })}
      </AnimatePresence>
    </div>
  );
}

export default function App() {
  const route = useRoute();
  const currentScreen = route.screen;
  useDocumentTitle(currentScreen);

  const status = useRoutineStore((s) => s.status);
  const loadError = useRoutineStore((s) => s.loadError);
  const user = useRoutineStore((s) => s.user);
  const routines = useRoutineStore((s) => s.routines);
  const history = useRoutineStore((s) => s.history);
  const streakDays = useRoutineStore((s) => s.streakDays);
  const activeRoutine = useRoutineStore((s) => s.activeRoutine);
  const templateChecks = useRoutineStore((s) => s.templateChecks);
  const store = useRoutineStore.getState();

  const [voiceModalRoutine, setVoiceModalRoutine] = useState<Routine | null>(null);
  const [voiceModalSteps, setVoiceModalSteps] = useState<PracticeStep[]>([]);
  const [preparingCopy, setPreparingCopy] = useState(false);

  useEffect(() => {
    useRoutineStore.getState().initialize();
  }, []);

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

  const onNavigate = (screen: ActiveScreen) => navigate(screen);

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

  const handleCustomize = async (routine: Routine) => {
    track('routine_customize_started', routineProps(routine));
    setPreparingCopy(true);
    try {
      const draft = await store.createCustomCopy(routine);
      store.setActiveRoutine(draft);
      navigate('edit-routine');
    } catch (e) {
      store.notify('error', `Could not copy routine: ${(e as Error).message}`);
    } finally {
      setPreparingCopy(false);
    }
  };

  const saveEditedRoutine = async (savedRoutine: Routine) => {
    await store.saveRoutine(savedRoutine); // throws on failure, editor stays open
    store.setActiveRoutine(null);
    navigate('routines');
  };

  const handleVoiceConfigured = async (recordings: Record<string, string>) => {
    if (!voiceModalRoutine) return;
    if (Object.keys(recordings).length) {
      try {
        await store.saveStepRecordings(voiceModalRoutine, recordings);
        store.notify('success', 'Voice recordings saved.');
      } catch {
        return; // keep the modal open; the store already showed the error
      }
    }
    setVoiceModalRoutine(null);
  };

  const logout = async () => {
    await store.logout();
    navigate('landing');
  };

  const timerFinished = async (completed: boolean, sessionLengthInMinutes: number) => {
    const routine = timerRoutine;
    navigate('dashboard', undefined, { replace: true });
    if (completed && routine) await store.completeSession(routine, sessionLengthInMinutes);
  };

  // ---------------------------------------------------------------------------

  if (status === 'error') {
    return (
      <>
        <Notices />
        <FullScreenMessage>
          <AlertTriangle className="w-12 h-12 text-red-400 mb-4" />
          <h1 className="text-xl font-bold text-on-surface mb-2 font-sans">We couldn't load your workspace</h1>
          <p className="text-sm text-on-surface-variant mb-6 font-sans">{loadError}</p>
          <div className="flex gap-3">
            <button
              onClick={() => store.reload()}
              className="inline-flex items-center gap-2 bg-primary-container text-on-primary-container font-bold text-sm px-5 py-3 rounded-xl hover:bg-white transition-all cursor-pointer"
            >
              <RefreshCw className="w-4 h-4" /> Try again
            </button>
            {user && (
              <button
                onClick={logout}
                className="px-5 py-3 rounded-xl border border-outline-variant/45 text-sm font-semibold text-on-surface hover:border-outline cursor-pointer"
              >
                Sign out
              </button>
            )}
          </div>
        </FullScreenMessage>
      </>
    );
  }

  if (status === 'booting' || status === 'loading' || (status === 'ready' && isPublicScreen)) {
    return (
      <>
        <Notices />
        <Spinner label={status === 'booting' ? 'Starting up...' : 'Synchronizing workspace...'} />
      </>
    );
  }

  if (currentScreen === 'landing') {
    return (
      <>
        <Notices />
        <LandingPage onStart={() => navigate('auth')} onNavigate={onNavigate} />
        <PwaBanners offerInstall aboveTabBar={false} />
      </>
    );
  }

  if (currentScreen === 'auth') {
    return (
      <>
        <Notices />
        <AuthScreen onLoginSuccess={() => undefined} onBackToLanding={() => navigate('landing')} />
      </>
    );
  }

  if (currentScreen === 'timer') {
    if (!timerRoutine) return <Spinner label="Loading routine..." />;
    return (
      <>
        <Notices />
        <TimerScreen key={timerRoutine.id} routine={timerRoutine} onClose={timerFinished} />
      </>
    );
  }

  const renderMainContent = () => {
    switch (currentScreen) {
      case 'dashboard':
        return (
          <Dashboard
            user={user}
            customRoutines={custom}
            preconfiguredRoutines={preconfigured}
            onToggleRoutineCheck={(routine, itemId) => store.toggleRoutineCheck(routine, itemId)}
            onStartRoutine={startRoutine}
            onNavigate={onNavigate}
            streakDays={streakDays}
          />
        );
      case 'routines':
        return (
          <RoutinesDashboard
            customRoutines={custom}
            preconfiguredRoutines={preconfigured}
            onStartRoutine={startRoutine}
            onEditRoutine={handleEditRoutine}
            onDeleteRoutine={(id) => store.deleteRoutine(id)}
            onCreateRoutine={handleCreateRoutine}
            onEditVoice={(routine) => {
              setVoiceModalSteps(routine.steps.filter((s) => s.stepFormat === 'audio-loop'));
              setVoiceModalRoutine(routine);
            }}
            onCustomize={handleCustomize}
          />
        );
      case 'edit-routine':
        return (
          <RoutineEditor
            key={editorRoutine?.id ?? 'new'}
            routine={editorRoutine ?? null}
            onSave={saveEditedRoutine}
            onCancel={() => {
              store.setActiveRoutine(null);
              navigate('routines');
            }}
          />
        );
      case 'history':
        return <HistoryDashboard history={history} onClearHistory={() => store.clearHistory()} />;
      case 'settings':
        return <SettingsScreen user={user} />;
      case 'profile':
        return (
          <ProfileScreen
            user={user}
            history={history}
            routines={routines}
            streakDays={streakDays}
            onUpdateUser={(updated) => store.updateProfile({ name: updated.name }).catch(() => undefined)}
            onUpdateAvatar={(avatarId) => store.updateProfile({ avatarId }).catch(() => undefined)}
            onResetApp={async () => {
              await store.resetWorkspace().catch(() => undefined);
            }}
          />
        );
      default:
        return null;
    }
  };

  return (
    <div className="flex bg-background text-on-surface min-h-screen text-sans select-none relative pb-[calc(4rem+env(safe-area-inset-bottom))] md:pb-0">
      <Notices />
      <PwaBanners offerInstall={currentScreen !== 'edit-routine' && currentScreen !== 'settings'} aboveTabBar />
      <PasswordResetModal />

      {/* Left sidebar nav container */}
      <Sidebar currentScreen={currentScreen} onNavigate={onNavigate} user={user} onLogout={logout} />

      {/* Primary body screen section */}
      <main className="flex-1 flex flex-col min-h-screen overflow-x-hidden relative">{renderMainContent()}</main>

      {preparingCopy && (
        <div className="fixed inset-0 z-[150] bg-[#060e20]/70 backdrop-blur-sm flex items-center justify-center">
          <div className="flex flex-col items-center">
            <div className="w-10 h-10 rounded-full border-4 border-primary-container border-t-transparent animate-spin mb-3"></div>
            <p className="text-sm text-on-surface-variant font-mono">Preparing your copy...</p>
          </div>
        </div>
      )}

      {/* Voice Configuration Modal */}
      {voiceModalRoutine && (
        <VoiceConfigureModal
          isOpen={!!voiceModalRoutine}
          onClose={() => setVoiceModalRoutine(null)}
          routine={voiceModalRoutine}
          unconfiguredSteps={voiceModalSteps}
          onConfigured={handleVoiceConfigured}
        />
      )}
    </div>
  );
}
