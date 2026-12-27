import { useSyncExternalStore } from 'react';
import { Admin } from './Admin';
import { App } from './App';

const subscribe = (onChange: () => void) => {
  window.addEventListener('hashchange', onChange);
  return () => window.removeEventListener('hashchange', onChange);
};

/** 管理者の画面は、URL の終わりに #admin を付けて開く。利用者の画面に入口は置かない */
export function Root() {
  const hash = useSyncExternalStore(subscribe, () => window.location.hash);
  return hash === '#admin' ? <Admin /> : <App />;
}
