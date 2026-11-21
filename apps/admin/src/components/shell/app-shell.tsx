'use client';

import { IconButton, Sheet, SheetContent, SheetTrigger, StatusPill, cn } from '@mm/ui';
import { Ellipsis, Menu, PanelLeftClose, PanelLeftOpen } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useState, useSyncExternalStore, type ReactNode } from 'react';
import { MOBILE_TABS, NAV_GROUPS, NAV_ITEMS, findNavItem, type NavItem } from '@/lib/navigation';

const COLLAPSE_KEY = 'mm-admin-sidebar-collapsed';
const COLLAPSE_EVENT = 'mm-admin-sidebar-change';

/** Sidebar preference in localStorage (a per-device convenience); null = follow the breakpoint. */
function readCollapse(): boolean | null {
  try {
    const stored = window.localStorage.getItem(COLLAPSE_KEY);
    return stored === null ? null : stored === 'true';
  } catch {
    return null; // storage unavailable (private mode)
  }
}

function writeCollapse(value: boolean): void {
  try {
    window.localStorage.setItem(COLLAPSE_KEY, String(value));
  } catch {
    // ignore — the toggle still works for this page view via the event below
  }
  window.dispatchEvent(new Event(COLLAPSE_EVENT));
}

function subscribeToCollapse(onChange: () => void): () => void {
  window.addEventListener('storage', onChange);
  window.addEventListener(COLLAPSE_EVENT, onChange);
  return () => {
    window.removeEventListener('storage', onChange);
    window.removeEventListener(COLLAPSE_EVENT, onChange);
  };
}

function isActive(pathname: string, item: NavItem): boolean {
  return item.href === '/'
    ? pathname === '/'
    : pathname === item.href || pathname.startsWith(`${item.href}/`);
}

/** collapsed: true = rail, false = full, null = follow the breakpoint (rail below 1280px). */
function Wordmark({ collapsed }: { collapsed: boolean | null }) {
  return (
    <Link
      href="/"
      className="flex min-h-11 items-center gap-2 font-display text-h3 font-semibold text-ink"
    >
      <span
        aria-hidden
        className="grid size-9 place-items-center rounded-full bg-mama text-small text-brand"
      >
        M
      </span>
      <span
        className={cn(collapsed === true && 'sr-only', collapsed === null && 'lg:max-xl:sr-only')}
      >
        Mama <span className="text-brand-sun">&amp;</span> Mini
      </span>
    </Link>
  );
}

function NavList({
  pathname,
  collapsed = false,
  onNavigate,
}: {
  pathname: string;
  collapsed?: boolean;
  onNavigate?: () => void;
}) {
  return (
    <nav aria-label="Admin" className="flex flex-col gap-5">
      {NAV_GROUPS.map((group, index) => (
        <div key={group.label ?? index}>
          {group.label ? (
            <p
              className={cn(
                'mb-1 px-3 text-caption font-semibold tracking-wider text-ink-muted uppercase',
                collapsed && 'sr-only',
              )}
            >
              {group.label}
            </p>
          ) : null}
          <ul className="flex flex-col gap-0.5">
            {group.items.map((item) => {
              const active = isActive(pathname, item);
              const Icon = item.icon;
              return (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    onClick={onNavigate}
                    aria-current={active ? 'page' : undefined}
                    title={collapsed ? item.label : undefined}
                    className={cn(
                      'flex min-h-10 items-center gap-3 rounded-md px-3 text-small font-medium transition-colors',
                      active
                        ? 'bg-mama text-ink'
                        : 'text-ink-muted hover:bg-surface-muted hover:text-ink',
                      collapsed && 'justify-center px-0',
                    )}
                  >
                    <Icon aria-hidden className={cn('size-5 shrink-0', active && 'text-accent')} />
                    <span className={cn(collapsed && 'sr-only')}>{item.label}</span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </nav>
  );
}

/**
 * Responsive admin shell (docs/PLAN.md §5.5): full sidebar ≥1280px, icon rail 1024–1279px
 * (expandable), overlay drawer 768–1023px, bottom tab bar under 768px.
 */
export function AppShell({
  children,
  environment,
}: {
  children: ReactNode;
  environment: { label: string; tone: 'warning' | 'info' } | null;
}) {
  const pathname = usePathname();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const collapsed = useSyncExternalStore(subscribeToCollapse, readCollapse, () => null);
  const current = findNavItem(pathname);

  const toggleCollapsed = () => writeCollapse(!(collapsed ?? window.innerWidth < 1280));

  // null = follow the breakpoint default (rail on laptops, full sidebar on wide screens).
  const sidebarWidth =
    collapsed === null ? 'lg:w-[72px] xl:w-62' : collapsed ? 'lg:w-[72px]' : 'lg:w-62';
  const contentOffset =
    collapsed === null ? 'lg:pl-[72px] xl:pl-62' : collapsed ? 'lg:pl-[72px]' : 'lg:pl-62';

  return (
    <div className="min-h-dvh">
      <aside
        className={cn(
          'fixed inset-y-0 left-0 z-30 hidden flex-col border-r border-line bg-surface transition-[width] duration-200 ease-enter lg:flex',
          sidebarWidth,
        )}
      >
        <div className="flex h-16 items-center justify-between gap-2 border-b border-line px-3">
          <Wordmark collapsed={collapsed} />
        </div>
        <div className="no-scrollbar flex-1 overflow-y-auto px-3 py-4">
          <SidebarNav pathname={pathname} collapsed={collapsed} />
        </div>
        <div className="border-t border-line p-3">
          <IconButton
            label={collapsed === false ? 'Collapse sidebar' : 'Expand sidebar'}
            size="icon-sm"
            onClick={toggleCollapsed}
          >
            {collapsed === false ? <PanelLeftClose /> : <PanelLeftOpen />}
          </IconButton>
        </div>
      </aside>

      <div
        className={cn(
          'flex min-h-dvh flex-col pb-20 transition-[padding] duration-200 ease-enter md:pb-0',
          contentOffset,
        )}
      >
        <header className="sticky top-0 z-20 flex h-16 items-center gap-3 border-b border-line bg-surface/95 px-4 backdrop-blur md:px-6">
          <Sheet open={drawerOpen} onOpenChange={setDrawerOpen}>
            <SheetTrigger asChild>
              <IconButton label="Open navigation" className="hidden md:inline-flex lg:hidden">
                <Menu />
              </IconButton>
            </SheetTrigger>
            <SheetContent side="left" title="Mama & Mini Admin">
              <NavList pathname={pathname} onNavigate={() => setDrawerOpen(false)} />
            </SheetContent>
          </Sheet>
          <p className="truncate text-body font-semibold text-ink">{current?.label ?? 'Admin'}</p>
          <div className="ml-auto flex items-center gap-2">
            {environment ? (
              <StatusPill tone={environment.tone}>{environment.label}</StatusPill>
            ) : null}
          </div>
        </header>

        <main id="main" className="flex-1 px-4 py-6 md:px-6 lg:px-8 lg:py-8">
          {children}
        </main>
      </div>

      <MobileTabs pathname={pathname} />
    </div>
  );
}

function SidebarNav({ pathname, collapsed }: { pathname: string; collapsed: boolean | null }) {
  if (collapsed === true) return <NavList pathname={pathname} collapsed />;
  if (collapsed === false) return <NavList pathname={pathname} />;
  // Breakpoint default: rail on 1024–1279px, labels on ≥1280px.
  return (
    <>
      <div className="hidden xl:block">
        <NavList pathname={pathname} />
      </div>
      <div className="xl:hidden">
        <NavList pathname={pathname} collapsed />
      </div>
    </>
  );
}

function MobileTabs({ pathname }: { pathname: string }) {
  const [moreOpen, setMoreOpen] = useState(false);
  const tabs = MOBILE_TABS.map((href) => NAV_ITEMS.find((item) => item.href === href)!);
  const moreActive = !tabs.some((tab) => isActive(pathname, tab));

  return (
    <nav
      aria-label="Admin sections"
      className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-surface pb-[env(safe-area-inset-bottom)] md:hidden"
    >
      <ul className="grid grid-cols-4">
        {tabs.map((tab) => {
          const active = isActive(pathname, tab);
          const Icon = tab.icon;
          return (
            <li key={tab.href}>
              <Link
                href={tab.href}
                aria-current={active ? 'page' : undefined}
                className={cn(
                  'flex min-h-16 flex-col items-center justify-center gap-1 text-caption font-medium',
                  active ? 'text-accent' : 'text-ink-muted',
                )}
              >
                <Icon aria-hidden className="size-5" />
                {tab.label}
              </Link>
            </li>
          );
        })}
        <li>
          <Sheet open={moreOpen} onOpenChange={setMoreOpen}>
            <SheetTrigger asChild>
              <button
                type="button"
                className={cn(
                  'flex min-h-16 w-full flex-col items-center justify-center gap-1 text-caption font-medium',
                  moreActive ? 'text-accent' : 'text-ink-muted',
                )}
              >
                <Ellipsis aria-hidden className="size-5" />
                More
              </button>
            </SheetTrigger>
            <SheetContent side="bottom" title="All sections">
              <NavList pathname={pathname} onNavigate={() => setMoreOpen(false)} />
            </SheetContent>
          </Sheet>
        </li>
      </ul>
    </nav>
  );
}
