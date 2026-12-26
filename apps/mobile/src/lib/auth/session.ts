// Signed-in state and token handling (sdd/api-design.md §5.1).
//
// The refresh token (30 days, rotated on every use) and the installation ID
// live in the keychain / keystore, readable after the first unlock so that
// evidence can still be sent while the phone is locked. The access token
// (15 min) stays in memory only.

import type { Schema } from '@pruvision/contracts';
import Constants from 'expo-constants';
import { randomUUID } from 'expo-crypto';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

import { ApiError } from '@/lib/api/problem';
import { call, publicApi } from '@/lib/api/public';
import { cancelWakeUps } from '@/lib/evidence/background';

export type Role = 'STUDENT' | 'INSTRUCTOR';
export type Me = Schema<'MeResponse'>;
type TokenPair = Schema<'TokenPairResponse'>;

/** One institutional membership the person can use in the app. */
export type Membership = {
  institutionId: string;
  institutionName: string;
  roles: Role[];
};

export type SessionState = {
  phase: 'loading' | 'signedOut' | 'selecting' | 'signedIn';
  email: string | null;
  /** Kept so that evidence capture can start without a connection (SCN-03). */
  userId: string | null;
  memberships: Membership[];
  /** Membership of the current tokens. */
  institutionId: string | null;
  /** Role chosen inside that membership; `null` until chosen (M03). */
  mode: Role | null;
  onboarded: boolean;
  notice: string | null;
};

const STORE: SecureStore.SecureStoreOptions = {
  keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY,
};
const KEY_REFRESH = 'pv.refresh';
const KEY_PREFS = 'pv.prefs';
const KEY_INSTALLATION = 'pv.installation';
const KEY_ONBOARDED = 'pv.onboarded';

type Prefs = Pick<SessionState, 'email' | 'userId' | 'memberships' | 'institutionId' | 'mode'>;

const APP_ROLES: readonly string[] = ['STUDENT', 'INSTRUCTOR'];

function appRoles(roles: readonly string[]): Role[] {
  return roles.filter((r): r is Role => APP_ROLES.includes(r));
}

// The API's answers that end a session for good. Anything else a refresh can
// fail with (no network, 408, 429 from the rate limit, 5xx) passes.
const SESSION_ENDED = ['INVALID_REFRESH_TOKEN', 'REFRESH_TOKEN_REUSED', 'REFRESH_TOKEN_EXPIRED', 'DEVICE_BINDING_REVOKED'];
/** After a refresh the API refused for now: no new attempt with every request. */
const REFRESH_PAUSE_MS = 10_000;

function endsSession(e: unknown): e is ApiError {
  return e instanceof ApiError && (e.problem.status === 401 || e.problem.status === 403 || SESSION_ENDED.includes(e.code));
}

class Session {
  private state: SessionState = {
    phase: 'loading',
    email: null,
    userId: null,
    memberships: [],
    institutionId: null,
    mode: null,
    onboarded: false,
    notice: null,
  };
  private listeners = new Set<() => void>();
  private refreshToken: string | null = null;
  private access: { token: string; expiresAt: number } | null = null;
  private refreshing: Promise<string | null> | null = null;
  // Kept in memory only while choosing a membership: a binding conflict at
  // select-context needs the password again (rebindDevice re-authenticates).
  private pending: { selectionToken: string; password: string } | null = null;
  private installation: string | null = null;
  private restoring: Promise<void> | null = null;
  private refreshPausedUntil = 0;
  // Someone signed in agreed to move the phone link here, which needs the
  // password again: their next sign-in carries the answer.
  private rebindFor: string | null = null;

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  getState = () => this.state;

  private set(patch: Partial<SessionState>) {
    this.state = { ...this.state, ...patch };
    this.listeners.forEach((l) => l());
  }

  /** Restores once; the headless attendance task may run before any screen did. */
  async ensureRestored() {
    if (this.state.phase !== 'loading') return;
    // The layout and the headless task may both ask: one read only, or a late
    // second read could put back a refresh token that was rotated meanwhile.
    this.restoring ??= this.restore();
    await this.restoring;
  }

  private async restore() {
    let refresh: string | null = null;
    let saved: Prefs | null = null;
    let onboarded: string | null = null;
    try {
      const [r, prefs, o] = await Promise.all([
        SecureStore.getItemAsync(KEY_REFRESH, STORE),
        SecureStore.getItemAsync(KEY_PREFS, STORE),
        SecureStore.getItemAsync(KEY_ONBOARDED, STORE),
      ]);
      refresh = r;
      onboarded = o;
      try {
        saved = prefs ? (JSON.parse(prefs) as Prefs) : null;
      } catch {
        saved = null;
      }
    } catch {
      // An unreadable keychain must not leave the app on a blank screen: sign in again.
      refresh = null;
    }
    // Signed in or out while reading: that is newer than what was stored.
    if (this.state.phase !== 'loading') return;
    this.refreshToken = refresh;
    this.set({
      phase: refresh ? 'signedIn' : 'signedOut',
      email: saved?.email ?? null,
      userId: refresh ? (saved?.userId ?? null) : null,
      memberships: refresh ? (saved?.memberships ?? []) : [],
      institutionId: refresh ? (saved?.institutionId ?? null) : null,
      mode: refresh ? (saved?.mode ?? null) : null,
      onboarded: onboarded === '1',
    });
  }

  /** A UUID generated once per installation, sent at sign-in for the phone binding (NFR-S2). */
  async installationId(): Promise<string> {
    if (this.installation) return this.installation;
    let id = await SecureStore.getItemAsync(KEY_INSTALLATION, STORE);
    if (!id) {
      id = randomUUID();
      await SecureStore.setItemAsync(KEY_INSTALLATION, id, STORE);
    }
    this.installation = id;
    return id;
  }

  /**
   * M01. Throws ApiError; `DEVICE_BINDING_CONFLICT` means the account is bound
   * to another phone, and the caller asks before retrying with `rebind`.
   */
  async signIn(email: string, password: string, rebind = false): Promise<void> {
    if (this.rebindFor === email.toLowerCase()) rebind = true;
    this.rebindFor = null;
    const result = await call(
      publicApi.POST('/api/v1/auth/login', {
        body: {
          email,
          password,
          installationId: await this.installationId(),
          platform: Platform.OS === 'ios' ? 'IOS' : 'ANDROID',
          deviceModel: Constants.deviceName ?? undefined,
          rebindDevice: rebind || undefined,
        },
      }),
    );
    if (result.status === 'AUTHENTICATED' && result.tokens) {
      await this.adopt(result.tokens);
      const me = await this.meOrSignOut();
      const roles = appRoles(me.roles);
      const memberships = me.institution
        ? [{ institutionId: me.institution.id, institutionName: me.institution.name, roles }]
        : [];
      await this.save({
        email,
        userId: me.userId,
        memberships,
        institutionId: me.institution?.id ?? null,
        mode: roles.length === 1 ? roles[0] : null,
      });
      return;
    }
    const memberships = (result.contexts ?? [])
      .filter((c) => c.scope === 'INSTITUTION' && c.institutionId)
      .map((c) => ({
        institutionId: c.institutionId!,
        institutionName: c.institutionName ?? '',
        roles: appRoles(c.roles),
      }));
    this.pending = { selectionToken: result.selectionToken!, password };
    this.set({ phase: 'selecting', email, userId: null, memberships, institutionId: null, mode: null, notice: null });
  }

  /** M03: use a membership in a role. Throws ApiError (also `DEVICE_BINDING_CONFLICT`). */
  async choose(institutionId: string, role: Role, rebind = false): Promise<void> {
    const { phase, email, memberships } = this.state;
    if (phase === 'selecting' && this.pending) {
      if (rebind) {
        await this.signIn(email!, this.pending.password, true);
        if (this.state.phase === 'signedIn') return this.setMode(role);
      }
      const tokens = await call(
        publicApi.POST('/api/v1/auth/select-context', {
          body: { selectionToken: this.pending!.selectionToken, scope: 'INSTITUTION', institutionId },
        }),
      );
      this.pending = null;
      await this.adopt(tokens);
      const me = await this.meOrSignOut();
      await this.save({ email, userId: me.userId, memberships, institutionId, mode: role });
      return;
    }
    if (phase !== 'signedIn') return;
    if (rebind) {
      // switch-context cannot move the phone link; only a sign-in with the
      // password can, and the password is not kept after sign-in.
      this.rebindFor = email?.toLowerCase() ?? null;
      await this.signOut('Sign in again to use this phone for attendance.');
      return;
    }
    if (institutionId !== this.state.institutionId && this.refreshToken) {
      // Through the refresh lock: switch-context revokes the token family, so
      // a refresh running at the same time would count as token reuse.
      const switching = this.switchTo(institutionId);
      // A refused switch (e.g. the phone link) is the caller's to handle; for
      // requests waiting on the lock the tokens are simply the ones before.
      const settled = () => this.access?.token ?? null;
      this.refreshing = switching.then(settled, settled).finally(() => {
        if (this.refreshing === guard) this.refreshing = null;
      });
      const guard = this.refreshing;
      await switching;
    }
    await this.save({ ...this.prefs(), institutionId, mode: role });
  }

  async setMode(mode: Role) {
    await this.save({ ...this.prefs(), mode });
  }

  async setOnboarded() {
    await SecureStore.setItemAsync(KEY_ONBOARDED, '1', STORE);
    this.set({ onboarded: true });
  }

  async signOut(notice: string | null = null) {
    const token = this.refreshToken;
    this.refreshToken = null;
    this.access = null;
    this.pending = null;
    this.refreshPausedUntil = 0;
    cancelWakeUps();
    // State first, so the evidence collector stops before anything else runs.
    this.set({ phase: 'signedOut', userId: null, memberships: [], institutionId: null, mode: null, notice });
    // Only the email stays, to fill in the sign-in form; the next person must
    // not start with this user's ID, institution or role.
    const email = this.state.email;
    await Promise.all([
      SecureStore.deleteItemAsync(KEY_REFRESH, STORE),
      SecureStore.setItemAsync(
        KEY_PREFS,
        JSON.stringify({ email, userId: null, memberships: [], institutionId: null, mode: null } satisfies Prefs),
        STORE,
      ),
    ]).catch(() => undefined);
    if (token) {
      publicApi.POST('/api/v1/auth/logout', { body: { refreshToken: token } }).catch(() => undefined);
    }
  }

  /** A valid access token, refreshed when missing or about to expire; `null` when signed out. */
  async accessToken(): Promise<string | null> {
    if (this.access && this.access.expiresAt - Date.now() > 30_000) return this.access.token;
    return this.refresh();
  }

  /** After a 401: refresh unless another request already did. */
  async renewAfter(rejected: string): Promise<string | null> {
    if (this.access && this.access.token !== rejected) return this.access.token;
    this.access = null;
    return this.refresh();
  }

  // With the token set explicitly: lib/api/client depends on this module.
  private async fetchMe(): Promise<Me> {
    const token = await this.accessToken();
    if (!token) throw new ApiError({ status: 401, code: 'UNAUTHENTICATED' });
    return call(publicApi.GET('/api/v1/me', { headers: { Authorization: `Bearer ${token}` } }));
  }

  /** After the tokens were adopted: without /me the app cannot work, so undo the sign-in. */
  private async meOrSignOut(): Promise<Me> {
    try {
      return await this.fetchMe();
    } catch (e) {
      await this.signOut();
      throw e;
    }
  }

  private async switchTo(institutionId: string) {
    await this.refreshing?.catch(() => null);
    const token = this.refreshToken;
    if (!token) throw new ApiError({ status: 401, code: 'UNAUTHENTICATED' });
    const tokens = await call(
      publicApi.POST('/api/v1/auth/switch-context', {
        body: { refreshToken: token, scope: 'INSTITUTION', institutionId },
      }),
    );
    // Signed out while waiting: do not bring the session back.
    if (this.refreshToken !== token) throw new ApiError({ status: 401, code: 'UNAUTHENTICATED' });
    await this.adopt(tokens);
  }

  // One refresh at a time: two parallel refreshes with the same token would
  // look like token reuse and revoke the whole family.
  private refresh(): Promise<string | null> {
    if (!this.refreshing && Date.now() < this.refreshPausedUntil) return Promise.resolve(null);
    this.refreshing ??= this.doRefresh().finally(() => {
      this.refreshing = null;
    });
    return this.refreshing;
  }

  private async doRefresh(): Promise<string | null> {
    const token = this.refreshToken;
    if (!token) return null;
    try {
      const pair = await call(publicApi.POST('/api/v1/auth/refresh', { body: { refreshToken: token } }));
      // Signed out (or switched) while the request ran: the result is stale.
      if (this.refreshToken !== token) return this.refreshToken ? (this.access?.token ?? null) : null;
      await this.adopt(pair);
      return pair.accessToken;
    } catch (e) {
      if (this.refreshToken !== token) return null;
      if (endsSession(e)) {
        await this.signOut(
          e.code === 'DEVICE_BINDING_REVOKED'
            ? 'You signed in on another phone, so this one was signed out.'
            : 'Your session has ended. Please sign in again.',
        );
      } else if (!(e instanceof ApiError && e.isNetwork)) {
        // Rate limit or a failing server: the session stays, the next try waits a little.
        this.refreshPausedUntil = Date.now() + REFRESH_PAUSE_MS;
      }
      return null;
    }
  }

  // The phase changes only in save(), with the person and the membership
  // known: screens for the signed-in state never see a half-filled session.
  private async adopt(pair: TokenPair) {
    this.refreshToken = pair.refreshToken;
    this.access = { token: pair.accessToken, expiresAt: Date.now() + pair.accessTokenExpiresIn * 1000 };
    this.refreshPausedUntil = 0;
    await SecureStore.setItemAsync(KEY_REFRESH, pair.refreshToken, STORE);
  }

  private prefs(): Prefs {
    const { email, userId, memberships, institutionId, mode } = this.state;
    return { email, userId, memberships, institutionId, mode };
  }

  private async save(prefs: Prefs) {
    // A refresh that failed meanwhile has signed out; do not bring the session back.
    if (!this.refreshToken) return;
    // Attendance alarms belong to student mode only.
    if (prefs.mode !== 'STUDENT') cancelWakeUps();
    await SecureStore.setItemAsync(KEY_PREFS, JSON.stringify(prefs), STORE);
    this.set({ ...prefs, phase: 'signedIn', notice: null });
  }
}

export const session = new Session();
