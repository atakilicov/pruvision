import { signOut } from '@/features/auth/actions';
import type { CurrentUser } from '@/lib/session/current-user';
import { Icon } from '../ui/icon';
import styles from './shell.module.css';

function initials(name: string) {
  const parts = name.split(/\s+/).filter(Boolean);
  return `${parts[0]?.[0] ?? ''}${parts.length > 1 ? parts.at(-1)![0] : ''}`.toLocaleUpperCase('tr');
}

/**
 * The account ornament: the person's name opens a menu with their role and
 * Sign out. A native popover (light dismiss and Esc included), so it needs no
 * client JavaScript; Sign out stays the signOut Server Action.
 */
export function UserMenu({ user, role, place }: { user: CurrentUser; role: string; place: string }) {
  return (
    <>
      <button type="button" popoverTarget="account-menu" className={styles.account}>
        <span className={styles.avatar} aria-hidden="true">
          {initials(user.fullName)}
        </span>
        <span className={styles.accountName}>{user.fullName}</span>
        <Icon name="chevronDown" size={14} className={styles.accountChevron} />
      </button>
      <div id="account-menu" popover="auto" className={styles.accountMenu}>
        <div className={styles.accountHead}>
          <span className={styles.avatarLarge} aria-hidden="true">
            {initials(user.fullName)}
          </span>
          <div>
            <b>{user.fullName}</b>
            <span>{user.email}</span>
          </div>
        </div>
        <p className={styles.accountRole}>
          {role}
          <span>{place}</span>
        </p>
        <form action={signOut}>
          <button type="submit" className={styles.menuItem}>
            <Icon name="signOut" size={16} />
            Sign out
          </button>
        </form>
      </div>
    </>
  );
}
