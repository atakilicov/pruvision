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
    if (this.state.phase === 'loading') await this.restore();
  }

  async restore() {
    const [refresh, prefs, onboarded] = await Promise.all([
      SecureStore.getItemAsync(KEY_REFRESH, STORE),
      SecureStore.getItemAsync(KEY_PREFS, STORE),
      SecureStore.getItemAsync(KEY_ONBOARDED, STORE),
    ]);
    const saved: Prefs | null = prefs ? JSON.parse(prefs) : null;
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
      await this.adopt(result.tokens, email, null);
      const me = await this.fetchMe();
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
      await this.adopt(tokens, email, institutionId);
      const me = await this.fetchMe();
      await this.save({ email, userId: me.userId, memberships, institutionId, mode: role });
      return;
    }
    if (phase !== 'signedIn') return;
    if (institutionId !== this.state.institutionId && this.refreshToken) {
      const tokens = await call(
        publicApi.POST('/api/v1/auth/switch-context', {
          body: { refreshToken: this.refreshToken, scope: 'INSTITUTION', institutionId },
        }),
      );
      await this.adopt(tokens, email, institutionId);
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
    await SecureStore.deleteItemAsync(KEY_REFRESH, STORE);
    cancelWakeUps();
    this.set({ phase: 'signedOut', userId: null, memberships: [], institutionId: null, mode: null, notice });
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

  // One refresh at a time: two parallel refreshes with the same token would
  // look like token reuse and revoke the whole family.
  private refresh(): Promise<string | null> {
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
      await this.adopt(pair, this.state.email, this.state.institutionId);
      return pair.accessToken;
    } catch (e) {
      if (e instanceof ApiError && !e.isNetwork && e.problem.status < 500) {
        await this.signOut(
          e.code === 'DEVICE_BINDING_REVOKED'
            ? 'You signed in on another phone, so this one was signed out.'
            : 'Your session has ended. Please sign in again.',
        );
      }
      return null;
    }
  }

  private async adopt(pair: TokenPair, email: string | null, institutionId: string | null) {
    this.refreshToken = pair.refreshToken;
    this.access = { token: pair.accessToken, expiresAt: Date.now() + pair.accessTokenExpiresIn * 1000 };
    await SecureStore.setItemAsync(KEY_REFRESH, pair.refreshToken, STORE);
    if (this.state.phase !== 'signedIn') {
      this.set({ phase: 'signedIn', email, institutionId, notice: null });
    }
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
    this.set({ ...prefs, phase: 'signedIn' });
  }
}

export const session = new Session();
