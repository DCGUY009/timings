import { useState, type FormEvent } from 'react';
import { ChevronRight } from 'lucide-react';
import type { CueType, User } from '../types';
import { chimeSynthesizer } from '../utils/AudioSynthesizer';
import { COUNTDOWN_OPTIONS, CUE_OPTIONS, getCountdown, getDefaultCue, setCountdown, setDefaultCue, setSpokenCounts, spokenCountsEnabled } from '../utils/preferences';
import { getTheme, setTheme, THEME_OPTIONS } from '../utils/theme';
import Avatar, { AVATAR_COLORS } from './Avatar';
import InfoModal, { INFO_PAGES, type InfoPage } from './InfoModal';
import PhoneAppSettings from './pwa/PhoneAppSettings';
import { Button, Group, inputClass, Page, Section, Segmented, SwitchRow, TextField } from './ui/controls';
import { ConfirmDialog, Dialog } from './ui/Dialog';

interface Props {
  user: User | null;
  sessionCount: number;
  onUpdateProfile: (patch: { name?: string; avatarId?: string }) => Promise<void>;
  onClearHistory: () => void;
  onDeleteEverything: () => void;
  /** Rejects when it fails, after telling the person why */
  onDeleteAccount: () => Promise<void>;
  onLogout: () => void;
}

const playCue = (cue: CueType) => {
  if (cue === 'double-chime') chimeSynthesizer.playDoubleChime();
  else if (cue === 'single-chime') chimeSynthesizer.playSingleChime();
};

export default function SettingsScreen({ user, sessionCount, onUpdateProfile, onClearHistory, onDeleteEverything, onDeleteAccount, onLogout }: Props) {
  const [name, setName] = useState(user?.name ?? '');
  const [savingName, setSavingName] = useState(false);
  const [volume, setVolume] = useState(() => Math.round(chimeSynthesizer.getVolume() * 100));
  const [cue, setCue] = useState(getDefaultCue);
  const [spoken, setSpoken] = useState(spokenCountsEnabled);
  const [countdown, setCountdownState] = useState(() => String(getCountdown()));
  const [theme, setThemeState] = useState(getTheme);
  const [info, setInfo] = useState<InfoPage | null>(null);
  const [confirming, setConfirming] = useState<'history' | 'everything' | null>(null);

  const [deletingAccount, setDeletingAccount] = useState(false);
  const [deleteText, setDeleteText] = useState('');
  const [deleteBusy, setDeleteBusy] = useState(false);
  const closeDelete = () => {
    if (deleteBusy) return;
    setDeletingAccount(false);
    setDeleteText('');
  };
  const deleteAccount = async (e: FormEvent) => {
    e.preventDefault();
    setDeleteBusy(true);
    await onDeleteAccount().catch(() => setDeleteBusy(false));
  };

  const nameChanged = name.trim() !== '' && name.trim() !== user?.name;
  const saveName = async (e: FormEvent) => {
    e.preventDefault();
    if (!nameChanged) return;
    setSavingName(true);
    await onUpdateProfile({ name: name.trim() }).catch(() => undefined);
    setSavingName(false);
  };

  return (
    <Page title="Settings">
      <Section title="Account">
        <Group>
          <div className="flex items-center gap-4 p-5">
            <Avatar user={user} className="w-14 h-14 text-2xl" />
            <div className="min-w-0">
              <p className="text-lg font-semibold truncate">{user?.name}</p>
              <p className="text-ink-2 truncate">{user?.email}</p>
            </div>
          </div>
          <form onSubmit={saveName} className="p-5">
            <label htmlFor="profile-name" className="block text-sm font-medium mb-1.5">Name</label>
            <div className="flex gap-2">
              <input id="profile-name" value={name} maxLength={80} autoComplete="name" onChange={(e) => setName(e.target.value)} className={inputClass} />
              <Button type="submit" className="min-h-12!" disabled={!nameChanged} busy={savingName}>Save</Button>
            </div>
          </form>
          <fieldset className="px-5 py-4 flex items-center justify-between gap-4">
            <legend className="sr-only">Profile color</legend>
            <span aria-hidden>Profile color</span>
            <span className="flex gap-1">
              {AVATAR_COLORS.map((a) => {
                const selected = (user?.avatarId ?? 'zen') === a.id;
                return (
                  <button key={a.id} type="button" aria-label={a.name} aria-pressed={selected} onClick={() => !selected && void onUpdateProfile({ avatarId: a.id }).catch(() => undefined)} className="w-11 h-11 grid place-items-center rounded-full">
                    <span className={`w-7 h-7 rounded-full ${selected ? 'outline-2 outline-offset-3 outline-ink' : ''}`} style={{ backgroundColor: a.color }} />
                  </button>
                );
              })}
            </span>
          </fieldset>
          <div className="p-5">
            <Button onClick={onLogout} className="w-full sm:w-auto">Log out</Button>
          </div>
        </Group>
      </Section>

      <Section title="Sound">
        <Group>
          <div className="p-5">
            <div className="flex justify-between mb-3">
              <label htmlFor="volume">Volume</label>
              <span className="text-ink-2 tabular-nums">{volume}%</span>
            </div>
            <input
              id="volume" type="range" min={0} max={100} value={volume}
              onChange={(e) => { setVolume(Number(e.target.value)); chimeSynthesizer.setVolume(Number(e.target.value) / 100); }}
              onPointerUp={() => playCue('single-chime')}
              onKeyUp={() => playCue('single-chime')}
              className="w-full h-6 accent-accent"
            />
            <p className="mt-1.5 text-sm text-ink-3">For chimes, ticking and spoken counts.</p>
          </div>
          <div className="p-5">
            <Segmented
              label="Sound for new steps" value={cue} options={CUE_OPTIONS}
              onChange={(next) => { setCue(next); setDefaultCue(next); playCue(next); }}
            />
            <p className="mt-1.5 text-sm text-ink-3">Plays when a step ends. You can change it for each step.</p>
          </div>
          <div className="px-5 py-1.5">
            <SwitchRow
              label="Count reps out loud" hint="Off leaves a short beep for each rep." checked={spoken}
              onChange={(on) => { setSpoken(on); setSpokenCounts(on); }}
            />
          </div>
        </Group>
      </Section>

      <Section title="Timer">
        <Group>
          <div className="p-5">
            <Segmented
              label="Get-ready countdown" value={countdown} options={COUNTDOWN_OPTIONS}
              onChange={(next) => { setCountdownState(next); setCountdown(Number(next)); }}
            />
            <p className="mt-1.5 text-sm text-ink-3">Time to get into position before the first step.</p>
          </div>
        </Group>
      </Section>

      <Section title="Appearance">
        <Group>
          <div className="p-5">
            <Segmented label="Theme" value={theme} options={THEME_OPTIONS} onChange={(next) => { setThemeState(next); setTheme(next); }} />
          </div>
        </Group>
      </Section>

      <PhoneAppSettings />

      <Section title="Your data">
        <Group>
          <div className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <p>Clear session history</p>
              <p className="text-sm text-ink-3 mt-0.5">Resets your streak and progress. Routines stay.</p>
            </div>
            <Button disabled={!sessionCount} onClick={() => setConfirming('history')}>Clear history</Button>
          </div>
          <div className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <p>Delete all your data</p>
              <p className="text-sm text-ink-3 mt-0.5">Routines, recordings and history. Your account stays open.</p>
            </div>
            <Button className="text-danger!" onClick={() => setConfirming('everything')}>Delete all data</Button>
          </div>
          <div className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <p>Delete your account</p>
              <p className="text-sm text-ink-3 mt-0.5">Your login and everything stored with it.</p>
            </div>
            <Button className="text-danger!" onClick={() => setDeletingAccount(true)}>Delete account</Button>
          </div>
        </Group>
      </Section>

      <Section title="About">
        <Group>
          {INFO_PAGES.map((page) => (
            <button key={page.id} type="button" onClick={() => setInfo(page.id)} className="w-full min-h-14 flex items-center justify-between px-5 text-left hover:text-accent transition-colors">
              {page.title}
              <ChevronRight aria-hidden className="w-5 h-5 text-ink-3" />
            </button>
          ))}
        </Group>
      </Section>

      <Dialog open={deletingAccount} title="Delete your account?" onClose={closeDelete}>
        <p className="leading-relaxed">This deletes your login, routines, voice recordings, checklists and history. It can't be undone.</p>
        <form onSubmit={deleteAccount} className="mt-5 space-y-5">
          <TextField label="Type DELETE to confirm" value={deleteText} autoComplete="off" autoCapitalize="characters" onChange={(e) => setDeleteText(e.target.value)} />
          <Button type="submit" variant="danger" size="lg" className="w-full" busy={deleteBusy} disabled={deleteText.trim().toUpperCase() !== 'DELETE'}>
            Delete my account
          </Button>
        </form>
      </Dialog>
      <InfoModal page={info} onClose={() => setInfo(null)} />
      <ConfirmDialog open={confirming === 'history'} title="Clear your history?" confirm="Clear history" danger onClose={() => setConfirming(null)} onConfirm={onClearHistory}>
        {sessionCount === 1 ? 'Your 1 session' : `All ${sessionCount} sessions`} and your streak will be gone for good.
      </ConfirmDialog>
      <ConfirmDialog open={confirming === 'everything'} title="Delete all your data?" confirm="Delete everything" danger onClose={() => setConfirming(null)} onConfirm={onDeleteEverything}>
        This deletes every routine you made, your voice recordings, checklists and history. It can't be undone.
      </ConfirmDialog>
    </Page>
  );
}
