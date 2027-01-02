const NO_LOGIN_SIGN_OUT_KEY = 'artha:no_login_signed_out';

function getSessionStorage(): Storage | null {
  try {
    if (typeof window === 'undefined' || window.sessionStorage === undefined) {
      return null;
    }
    return window.sessionStorage;
  } catch {
    return null;
  }
}

export function hasNoLoginSignOut(storage: Storage | null = getSessionStorage()): boolean {
  if (storage === null) {
    return false;
  }
  try {
    return storage.getItem(NO_LOGIN_SIGN_OUT_KEY) === '1';
  } catch {
    return false;
  }
}

export function markNoLoginSignOut(storage: Storage | null = getSessionStorage()): void {
  if (storage === null) {
    return;
  }
  try {
    storage.setItem(NO_LOGIN_SIGN_OUT_KEY, '1');
  } catch {
    return;
  }
}

export function clearNoLoginSignOut(storage: Storage | null = getSessionStorage()): void {
  if (storage === null) {
    return;
  }
  try {
    storage.removeItem(NO_LOGIN_SIGN_OUT_KEY);
  } catch {
    return;
  }
}
