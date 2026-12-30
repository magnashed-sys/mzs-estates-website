'use client';

import {createContext, useContext, useEffect, useMemo, useRef, type ReactNode} from 'react';
import {useAdminI18n} from '../../lib/admin/i18n';

type Guard = () => boolean;
const NavigationContext = createContext<{canNavigate: Guard; register: (guard: Guard) => () => void}>({
  canNavigate: () => true,
  register: (_guard: Guard): (() => void) => () => {},
});

/** Apply page-specific save and review guards to navigation within administration. */
export function AdminNavigationProvider({children}: {children: ReactNode}) {
  const guards = useRef(new Set<Guard>());
  const value = useMemo(() => ({
    canNavigate: () => [...guards.current].every(guard => guard()),
    register: (guard: Guard) => {
      guards.current.add(guard);
      return () => { guards.current.delete(guard); };
    },
  }), []);

  useEffect(() => {
    function guardLink(event: MouseEvent) {
      if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const link = event.target instanceof Element ? event.target.closest('a[href]') : null;
      if (!(link instanceof HTMLAnchorElement) || (link.target && link.target !== '_self') || link.hasAttribute('download')) return;
      const url = new URL(link.href, window.location.href);
      if (url.origin !== window.location.origin || (url.pathname === window.location.pathname && url.search === window.location.search)) return;
      if (!value.canNavigate()) {
        event.preventDefault();
        event.stopPropagation();
      }
    }
    document.addEventListener('click', guardLink, true);
    return () => document.removeEventListener('click', guardLink, true);
  }, [value]);

  return <NavigationContext.Provider value={value}>{children}</NavigationContext.Provider>;
}

export function useAdminNavigationGuard(guard: Guard) {
  const {register} = useContext(NavigationContext);
  const current = useRef(guard);
  useEffect(() => { current.current = guard; });
  useEffect(() => register(() => current.current()), [register]);
}

export function useAdminUnsavedChanges(dirty: boolean, saving = false) {
  const {t} = useAdminI18n();
  const canLeave = () => !saving && (!dirty || window.confirm(t('Discard unsaved changes?')));
  useAdminNavigationGuard(canLeave);

  useEffect(() => {
    if (!dirty && !saving) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty, saving]);

  return canLeave;
}

export function useAdminNavigation() {
  return useContext(NavigationContext);
}
