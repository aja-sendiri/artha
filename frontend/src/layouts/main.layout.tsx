import { useMemo, useState, type ReactNode } from 'react';
import {
  BugIcon,
  CheckIcon,
  ChevronDownIcon,
  LogOutIcon,
  MonitorIcon,
  MoonIcon,
  SettingsIcon,
  SunIcon,
  UserIcon,
  type LucideIcon,
} from 'lucide-react';
import { Link, useLocation } from 'react-router';
import { AppSidebar } from '@/components/custom/app-sidebar';
import { ConfirmActionDialog } from '@/components/custom/confirm-action-dialog';
import { isNavItemActive } from '@/config/navigation';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuPortal,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  SidebarInset,
  SidebarProvider,
  SidebarTrigger,
} from '@/components/ui/sidebar';
import { useIsMobile } from '@/hooks/use-mobile';
import { useTheme, type ThemePreference } from '@/hooks/useTheme';
import { useWorkspace } from '@/features/workspaces';
import { HeaderBreadcrumb } from '@/layouts/header-breadcrumb';
import {
  HeaderBreadcrumbContext,
  type HeaderBreadcrumbDetail,
} from '@/layouts/header-breadcrumb-context';
import {
  resolveSidebarUserProfile,
  type UserDisplaySource,
} from '@/lib/user-display';

interface MainLayoutProps {
  readonly children: ReactNode;
  readonly pageTitle: string;
  readonly pendingApprovalCount: number;
  readonly notificationsSlot?: ReactNode;
  readonly user?: UserDisplaySource | null;
  readonly onSignOut?: () => void;
  readonly fullHeight?: boolean;
}

interface ThemeMenuOption {
  readonly value: ThemePreference;
  readonly label: string;
  readonly icon: LucideIcon;
}

const BUG_REPORT_URL = 'https://github.com/aja-sendiri/artha/issues/new';

const THEME_MENU_OPTIONS: readonly ThemeMenuOption[] = [
  { value: 'system', label: 'Sistem', icon: MonitorIcon },
  { value: 'light', label: 'Terang', icon: SunIcon },
  { value: 'dark', label: 'Gelap', icon: MoonIcon },
];

function NavbarProfileMenu({
  user,
  onSignOut,
}: {
  readonly user: UserDisplaySource | null;
  readonly onSignOut?: () => void;
}) {
  const [logoutOpen, setLogoutOpen] = useState(false);
  const [mobileThemeOpen, setMobileThemeOpen] = useState(false);
  const isMobile = useIsMobile();
  const { pathname } = useLocation();
  const isSettingsActive = isNavItemActive(pathname, '/settings');
  const profile = resolveSidebarUserProfile(user);
  const { preference, setThemePreference } = useTheme();
  const activeOption =
    THEME_MENU_OPTIONS.find((option) => option.value === preference) ??
    THEME_MENU_OPTIONS[0];
  const ActiveThemeIcon = activeOption?.icon ?? MonitorIcon;

  return (
    <>
      <DropdownMenu
        onOpenChange={(open) => {
          if (!open) {
            setMobileThemeOpen(false);
          }
        }}
      >
        <DropdownMenuTrigger asChild>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label="Menu akun"
            className={cn(
              'relative size-7 cursor-pointer rounded-full after:absolute after:-inset-2 hover:bg-primary/15 hover:text-primary aria-expanded:bg-primary/15 aria-expanded:text-primary focus-visible:ring-2 focus-visible:ring-ring dark:hover:bg-primary/20 dark:hover:text-primary dark:aria-expanded:bg-primary/20 dark:aria-expanded:text-primary md:size-8 md:after:hidden',
              isSettingsActive
                ? 'bg-primary/15 text-primary dark:bg-primary/20 dark:text-primary'
                : 'text-foreground',
            )}
          >
            <UserIcon className="size-4" aria-hidden="true" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent
          align="end"
          sideOffset={8}
          collisionPadding={12}
          className="w-[min(15rem,calc(100vw-1.5rem))] rounded-lg"
          onCloseAutoFocus={(event) => event.preventDefault()}
        >
          <DropdownMenuLabel className="flex min-w-0 flex-col gap-0.5 py-2 font-normal">
            <span className="truncate text-sm font-semibold text-foreground">
              {profile.displayName}
            </span>
            <span className="truncate text-xs text-muted-foreground">
              {profile.email}
            </span>
          </DropdownMenuLabel>

          <DropdownMenuSeparator />

          <DropdownMenuItem asChild className="min-h-11 gap-2 md:min-h-9">
            <Link to="/settings">
              <SettingsIcon className="size-4" aria-hidden="true" />
              <span>Pengaturan</span>
            </Link>
          </DropdownMenuItem>

          {isMobile ? (
            <>
              <DropdownMenuItem
                onSelect={(event) => {
                  event.preventDefault();
                  setMobileThemeOpen((prev) => !prev);
                }}
                aria-expanded={mobileThemeOpen}
                className="min-h-11 gap-2"
              >
                <ActiveThemeIcon className="size-4" aria-hidden="true" />
                <span>Tampilan</span>
                <ChevronDownIcon
                  aria-hidden="true"
                  className={
                    mobileThemeOpen
                      ? 'ml-auto size-4 shrink-0 rotate-180 text-muted-foreground transition-transform duration-150'
                      : 'ml-auto size-4 shrink-0 text-muted-foreground transition-transform duration-150'
                  }
                />
              </DropdownMenuItem>
              {mobileThemeOpen ? (
                <div className="flex flex-col border-l border-border/80 ml-4 pl-1">
                  {THEME_MENU_OPTIONS.map((option) => {
                    const Icon = option.icon;
                    const isSelected = preference === option.value;
                    return (
                      <DropdownMenuItem
                        key={option.value}
                        onSelect={(event) => {
                          event.preventDefault();
                          setThemePreference(option.value);
                        }}
                        className="min-h-11 gap-2"
                      >
                        <Icon className="size-4" aria-hidden="true" />
                        <span>{option.label}</span>
                        {isSelected ? (
                          <CheckIcon
                            className="ml-auto size-4 shrink-0 text-primary"
                            aria-hidden="true"
                          />
                        ) : null}
                      </DropdownMenuItem>
                    );
                  })}
                </div>
              ) : null}
            </>
          ) : (
            <DropdownMenuSub>
              <DropdownMenuSubTrigger className="min-h-11 gap-2 md:min-h-9">
                <ActiveThemeIcon className="size-4" aria-hidden="true" />
                <span>Tampilan</span>
              </DropdownMenuSubTrigger>
              <DropdownMenuPortal>
                <DropdownMenuSubContent
                  collisionPadding={12}
                  className="min-w-40 rounded-lg"
                >
                  {THEME_MENU_OPTIONS.map((option) => {
                    const Icon = option.icon;
                    const isSelected = preference === option.value;
                    return (
                      <DropdownMenuItem
                        key={option.value}
                        onSelect={(event) => {
                          event.preventDefault();
                          setThemePreference(option.value);
                        }}
                        className="min-h-11 gap-2 md:min-h-9"
                      >
                        <Icon className="size-4" aria-hidden="true" />
                        <span>{option.label}</span>
                        {isSelected ? (
                          <CheckIcon
                            className="ml-auto size-4 shrink-0 text-primary"
                            aria-hidden="true"
                          />
                        ) : null}
                      </DropdownMenuItem>
                    );
                  })}
                </DropdownMenuSubContent>
              </DropdownMenuPortal>
            </DropdownMenuSub>
          )}

          <DropdownMenuSeparator />

          <DropdownMenuItem asChild className="min-h-11 gap-2 md:min-h-9">
            <a href={BUG_REPORT_URL} target="_blank" rel="noopener noreferrer">
              <BugIcon className="size-4" aria-hidden="true" />
              <span>Laporkan bug</span>
            </a>
          </DropdownMenuItem>

          {onSignOut !== undefined ? (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                onSelect={() => setLogoutOpen(true)}
                className="min-h-11 gap-2 hover:bg-destructive-soft hover:text-destructive-soft-foreground focus:bg-destructive-soft focus:text-destructive-soft-foreground md:min-h-9"
              >
                <LogOutIcon className="size-4" aria-hidden="true" />
                <span>Keluar</span>
              </DropdownMenuItem>
            </>
          ) : null}
        </DropdownMenuContent>
      </DropdownMenu>

      {onSignOut !== undefined ? (
        <ConfirmActionDialog
          open={logoutOpen}
          onOpenChange={setLogoutOpen}
          title="Keluar dari Artha?"
          description="Sesi Anda pada perangkat ini akan diakhiri. Anda perlu masuk kembali untuk mengakses workspace."
          confirmLabel="Keluar"
          cancelLabel="Batal"
          variant="destructive"
          onConfirm={() => {
            setLogoutOpen(false);
            onSignOut();
          }}
        />
      ) : null}
    </>
  );
}

export function MainLayout({
  children,
  pageTitle,
  pendingApprovalCount,
  notificationsSlot,
  user = null,
  onSignOut,
  fullHeight = false,
}: MainLayoutProps) {
  const { activeWorkspace } = useWorkspace();
  const [breadcrumbDetail, setBreadcrumbDetail] =
    useState<HeaderBreadcrumbDetail | null>(null);
  const breadcrumbContextValue = useMemo(
    () => ({ detail: breadcrumbDetail, setDetail: setBreadcrumbDetail }),
    [breadcrumbDetail],
  );

  return (
    <HeaderBreadcrumbContext.Provider value={breadcrumbContextValue}>
      <SidebarProvider className="[&>[data-slot=sidebar]]:[--sidebar-width:14.5rem] [&>[data-slot=sidebar]]:[--sidebar-width-icon:3.25rem] [&_[data-slot=sidebar-container]]:md:group-data-[collapsible=icon]:w-[calc(var(--sidebar-width-icon)+(--spacing(2))+2px)] [&_[data-slot=sidebar-gap]]:md:group-data-[collapsible=icon]:w-[calc(var(--sidebar-width-icon)+(--spacing(2))+2px)]">
        <AppSidebar pendingApprovalCount={pendingApprovalCount} />
        <SidebarInset
          className={
            fullHeight
              ? 'flex h-dvh min-w-0 flex-col overflow-hidden'
              : 'min-w-0'
          }
        >
          <div className="sticky top-0 z-20 shrink-0 bg-background pt-2">
            <header className="relative mx-2 flex h-14 shrink-0 items-center justify-between gap-2 rounded-md border border-border bg-card px-2.5 shadow-none md:rounded-lg md:px-5">
              <div className="flex min-w-0 items-center gap-2">
                <SidebarTrigger className="relative size-7 rounded-md after:absolute after:-inset-2 hover:bg-primary/15 hover:text-primary dark:hover:bg-primary/20 dark:hover:text-primary md:hidden" />
                <HeaderBreadcrumb
                  pageTitle={pageTitle}
                  detail={breadcrumbDetail}
                  workspaceName={activeWorkspace?.name ?? null}
                />
              </div>
              <div className="flex items-center gap-4 md:gap-2">
                {notificationsSlot}
                <NavbarProfileMenu user={user} onSignOut={onSignOut} />
              </div>
            </header>
          </div>
          <main
            className={
              fullHeight
                ? 'flex min-h-0 flex-1 flex-col overflow-hidden p-0'
                : 'flex flex-1 flex-col gap-6 p-4 md:px-6 md:pt-4 md:pb-6 lg:px-8 lg:pt-5 lg:pb-8'
            }
          >
            <div
              className={
                fullHeight
                  ? 'flex min-h-0 w-full min-w-0 flex-1 flex-col'
                  : 'flex w-full min-w-0 flex-1 flex-col gap-6'
              }
            >
              {children}
            </div>
          </main>
        </SidebarInset>
      </SidebarProvider>
    </HeaderBreadcrumbContext.Provider>
  );
}
