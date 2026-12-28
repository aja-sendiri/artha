import { MonitorIcon, MoonIcon, SunIcon, type LucideIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { useTheme, type ThemePreference } from '@/hooks/useTheme';
import { cn } from '@/lib/utils';

interface ThemeOptionConfig {
  readonly value: ThemePreference;
  readonly label: string;
  readonly icon: LucideIcon;
}

const THEME_OPTIONS: readonly ThemeOptionConfig[] = [
  { value: 'system', label: 'Ikuti Sistem', icon: MonitorIcon },
  { value: 'light', label: 'Terang', icon: SunIcon },
  { value: 'dark', label: 'Gelap', icon: MoonIcon },
];

export function ThemeSettingsSection() {
  const { preference, systemTheme, setThemePreference } = useTheme();
  const systemLabel = systemTheme === 'dark' ? 'Gelap' : 'Terang';

  return (
    <Card>
      <CardHeader>
        <CardTitle>Tampilan</CardTitle>
        <CardDescription>
          Sesuaikan tema aplikasi mengikuti sistem, mode terang, atau mode gelap.
        </CardDescription>
      </CardHeader>

      <CardContent>
        <div
          role="radiogroup"
          aria-label="Pilihan tema"
          className="grid grid-cols-3 items-stretch gap-2 sm:gap-2.5"
        >
          {THEME_OPTIONS.map((option) => {
            const Icon = option.icon;
            const selected = preference === option.value;
            const helperText =
              option.value === 'system'
                ? `Saat ini ${systemLabel.toLowerCase()}`
                : option.value === 'light'
                  ? 'Selalu mode terang'
                  : 'Selalu mode gelap';

            return (
              <Button
                key={option.value}
                type="button"
                variant="outline"
                role="radio"
                aria-checked={selected}
                onClick={() => setThemePreference(option.value)}
                className={cn(
                  'h-auto min-h-11 w-full cursor-pointer flex-col items-center justify-center gap-1.5 rounded-lg border px-2 py-2.5 text-center whitespace-normal transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none sm:flex-row sm:justify-start sm:gap-2.5 sm:px-3 sm:py-2.5 sm:text-left',
                  selected
                    ? 'border-ring bg-primary/10 ring-1 ring-ring/40 hover:bg-primary/10 dark:border-ring dark:bg-primary/15 dark:hover:bg-primary/15'
                    : 'border-border bg-card hover:bg-muted/60 dark:border-border dark:bg-card dark:hover:bg-muted/60',
                )}
              >
                <span
                  className={cn(
                    'flex size-8 shrink-0 items-center justify-center rounded-md border',
                    selected
                      ? 'border-primary/30 bg-primary text-primary-foreground'
                      : 'border-border bg-muted text-muted-foreground',
                  )}
                >
                  <Icon className="size-3.5 sm:size-4" aria-hidden="true" />
                </span>
                <span className="flex min-w-0 flex-col gap-0.5">
                  <span className="text-xs leading-tight font-medium text-foreground sm:text-sm">
                    {option.label}
                  </span>
                  <span className="hidden text-xs leading-tight text-muted-foreground sm:block">
                    {helperText}
                  </span>
                </span>
              </Button>
            );
          })}
        </div>
      </CardContent>
    </Card>
  );
}
