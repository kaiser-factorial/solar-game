import { createClient } from '@supabase/supabase-js';
import { SUPABASE_URL, SUPABASE_KEY } from './config';
import { state } from '../systems/save';
import { activeSelection, readAccount, selectedAccount, selectGuest } from '../systems/profiles';

export const supabase =
  SUPABASE_URL && SUPABASE_KEY ? createClient(SUPABASE_URL, SUPABASE_KEY) : null;

export const configured = () => supabase !== null;

function slugify(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 20) || 'scout';
}
// test.example.com is RFC-reserved (never deliverable) and — unlike bare
// example.com — passes this project's email validation. Fine here because
// "Confirm email" is disabled for this project, so nothing is ever sent.
const emailFor = (name: string) => `scout-${slugify(name)}@test.example.com`;
const passFor = (pin: string) => `pin:${pin}:scouts`;

// No write path to the legacy two-table schema. A v2 upload needs a single
// revision-checked transaction and explicit selection of an account-owned save.
let authOperation = 0;
const readFailure = 'Could not open your online save. Try again or choose a local scout.';

async function loadAccount(
  operation: number, generation: number, selection: string | null, id: string, name: string
): Promise<boolean> {
  if (!supabase) return false;
  // A sign-out or guest switch in a second tab invalidates this pending read.
  const current = () => operation === authOperation && generation === state.generation &&
    selection === activeSelection();
  const verified = async () => {
    const result = await supabase!.auth.getUser();
    return current() && !result.error && result.data.user?.id === id;
  };
  if (!current() || !(await verified())) return false;

  // Never replace a local v2 copy with a potentially older remote v1 snapshot.
  if (readAccount(id)) {
    if (!current()) return false;
    state.loadAccount(id, name, null, null);
    return true;
  }
  const [profile, save] = await Promise.all([
    supabase.from('scouts_profiles').select('id, player_name, character').eq('id', id).maybeSingle(),
    supabase.from('scouts_saves').select('id, data').eq('id', id).maybeSingle(),
  ]);
  if (!current() || profile.error || save.error || !(await verified()) || !current()) return false;
  if (profile.data === null && save.data === null) {
    // A verified empty account starts fresh. Never attach the previous guest.
    state.loadAccount(id, name, null, null);
    return true;
  }
  if (profile.data?.id !== id || save.data?.id !== id || !save.data.data) return false;
  state.loadAccount(id, profile.data.player_name, save.data.data, profile.data.character);
  return true;
}

export async function signInWithNamePin(name: string, pin: string): Promise<{ ok: boolean; error?: string }> {
  if (!supabase) return { ok: false, error: 'Choose a local scout to play on this device.' };
  const operation = ++authOperation;
  const generation = state.generation;
  try {
    // A failed read after a successful SDK sign-in cannot authorize restoration.
    // Only loadAccount records the verified account after opening its own slot.
    if (selectedAccount()) selectGuest(null);
    const selection = activeSelection();
    // Login failures must never trigger registration.
    const result = await supabase.auth.signInWithPassword({ email: emailFor(name), password: passFor(pin) });
    if (result.error || !result.data.user) return { ok: false, error: 'Check your name and PIN, then try again.' };
    if (await loadAccount(operation, generation, selection, result.data.user.id, name)) return { ok: true };
  } catch {
    // Invalid, unsupported and unavailable saves remain isolated.
  }
  return { ok: false, error: readFailure };
}

export async function restoreSession(): Promise<void> {
  if (!supabase) return;
  const operation = ++authOperation;
  const generation = state.generation;
  try {
    const selected = selectedAccount();
    if (!selected) return;
    const result = await supabase.auth.getSession();
    if (!result.error && !result.data.session) return;
    const id = result.data.session?.user?.id;
    if (id === selected && !result.error && await loadAccount(operation, generation, 'account:' + selected, id, 'Scout')) return;
  } catch {
    // Boot still offers the local profile list when offline.
  }
  if (operation === authOperation && generation === state.generation) state.warning = readFailure;
}

export async function signOutUser(): Promise<void> {
  ++authOperation;
  state.resetForSignOut();
  if (!supabase) return;
  try {
    const { error } = await supabase.auth.signOut({ scope: 'local' });
    if (!error) return;
  } catch {
    // Local teardown is already complete. No cached account is opened without re-verifying.
  }
  if (!state.profileId) state.warning = 'Could not confirm account sign-out. Reconnect and try again.';
}
