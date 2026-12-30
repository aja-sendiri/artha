import { useLayoutEffect, useRef, type ReactNode } from 'react';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';

export interface DataTabItem<T extends string> {
  readonly value: T;
  readonly label: string;
  readonly count?: number;
}

export type DataTabsVariant = 'default' | 'primary';

export interface DataTabsProps<T extends string> {
  readonly value: T;
  readonly onValueChange: (value: T) => void;
  readonly tabs: readonly DataTabItem<T>[];
  readonly variant?: DataTabsVariant;
  readonly compactMobile?: boolean;
  readonly trailing?: ReactNode;
  readonly children: ReactNode;
}

export function DataTabs<T extends string>({
  value,
  onValueChange,
  tabs,
  variant = 'primary',
  compactMobile = false,
  trailing,
  children,
}: DataTabsProps<T>) {
  const isPrimary = variant === 'primary';
  const listRef = useRef<HTMLDivElement | null>(null);
  const pillRef = useRef<HTMLSpanElement | null>(null);
  const itemsRef = useRef<Map<T, HTMLButtonElement>>(new Map());
  const hasMeasuredRef = useRef(false);

  const countSignature = tabs.map((tab) => `${tab.value}:${tab.count ?? ''}`).join('|');

  useLayoutEffect(() => {
    const listEl = listRef.current;
    const pillEl = pillRef.current;
    if (listEl === null || pillEl === null) {
      return;
    }

    let rafId: number | null = null;

    const scheduleEnableAnimation = (): void => {
      if (typeof requestAnimationFrame !== 'function') {
        pillEl.dataset.animated = 'true';
        return;
      }
      if (rafId !== null) {
        cancelAnimationFrame(rafId);
      }
      rafId = requestAnimationFrame(() => {
        rafId = null;
        pillEl.dataset.animated = 'true';
      });
    };

    const measure = (): void => {
      const activeEl = itemsRef.current.get(value);
      if (activeEl === undefined) {
        hasMeasuredRef.current = false;
        pillEl.dataset.ready = 'false';
        pillEl.dataset.animated = 'false';
        pillEl.style.opacity = '0';
        return;
      }

      pillEl.style.transform = `translate3d(${activeEl.offsetLeft}px, ${activeEl.offsetTop}px, 0)`;
      pillEl.style.width = `${activeEl.offsetWidth}px`;
      pillEl.style.height = `${activeEl.offsetHeight}px`;
      pillEl.style.opacity = '1';
      pillEl.dataset.ready = 'true';

      if (!hasMeasuredRef.current) {
        hasMeasuredRef.current = true;
        pillEl.dataset.animated = 'false';
      }
      if (pillEl.dataset.animated !== 'true') {
        scheduleEnableAnimation();
      }
    };

    measure();

    const activeEl = itemsRef.current.get(value);
    const observer =
      typeof ResizeObserver !== 'undefined' ? new ResizeObserver(measure) : null;
    if (observer !== null) {
      observer.observe(listEl);
      if (activeEl !== undefined) {
        observer.observe(activeEl);
      }
    }

    return () => {
      if (rafId !== null && typeof cancelAnimationFrame === 'function') {
        cancelAnimationFrame(rafId);
      }
      observer?.disconnect();
    };
  }, [value, countSignature, tabs.length]);

  function handleValueChange(nextValue: string): void {
    const matched = tabs.find((tab) => tab.value === nextValue);
    if (matched !== undefined) {
      onValueChange(matched.value);
    }
  }

  return (
    <Tabs value={value} onValueChange={handleValueChange} className="flex min-w-0 flex-1 flex-col gap-4">
      <div
        className={
          trailing !== undefined
            ? 'flex flex-wrap items-center justify-between gap-1.5'
            : undefined
        }
      >
        <div
          className={
            compactMobile
              ? trailing !== undefined
                ? '-my-2 min-w-0 overflow-x-auto overflow-y-hidden py-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden'
                : '-my-2 w-full overflow-x-auto overflow-y-hidden py-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden'
              : trailing !== undefined
                ? 'min-w-0 overflow-x-auto overflow-y-hidden [scrollbar-width:none] [&::-webkit-scrollbar]:hidden'
                : 'w-full overflow-x-auto overflow-y-hidden [scrollbar-width:none] [&::-webkit-scrollbar]:hidden'
          }
        >
          <TabsList
            ref={listRef}
            className={
              compactMobile
                ? 'relative h-auto w-fit p-1 group-data-horizontal/tabs:h-auto'
                : 'relative h-auto w-fit min-w-full p-1 group-data-horizontal/tabs:h-auto sm:min-w-0'
            }
          >
            <span
              ref={pillRef}
              aria-hidden="true"
              data-ready="false"
              data-animated="false"
              className={
                isPrimary
                  ? 'pointer-events-none absolute top-0 left-0 z-0 transform-gpu rounded-md border-0 bg-primary opacity-0 shadow-none transition-none data-[animated=true]:transition-[transform,width,height] data-[animated=true]:duration-250 data-[animated=true]:ease-[cubic-bezier(0.22,1,0.36,1)] data-[animated=true]:motion-reduce:transition-none data-[animated=true]:motion-reduce:duration-0'
                  : 'pointer-events-none absolute top-0 left-0 z-0 transform-gpu rounded-md border border-transparent bg-background opacity-0 shadow-sm transition-none data-[animated=true]:transition-[transform,width,height] data-[animated=true]:duration-250 data-[animated=true]:ease-[cubic-bezier(0.22,1,0.36,1)] data-[animated=true]:motion-reduce:transition-none data-[animated=true]:motion-reduce:duration-0 dark:border-input dark:bg-input/30'
              }
            />
            {tabs.map((tab) => {
              const isActive = tab.value === value;
              return (
                <TabsTrigger
                  key={tab.value}
                  value={tab.value}
                  ref={(node) => {
                    if (node !== null) {
                      itemsRef.current.set(tab.value, node);
                    } else {
                      itemsRef.current.delete(tab.value);
                    }
                  }}
                  className={
                    isPrimary
                      ? compactMobile
                        ? 'relative z-10 min-h-7 shrink-0 cursor-pointer border-0 bg-transparent px-2 text-xs transition-colors duration-150 before:absolute before:inset-x-0 before:-inset-y-2 group-data-[variant=default]/tabs-list:data-active:shadow-none data-active:bg-transparent data-active:text-primary-foreground data-active:hover:text-primary-foreground data-active:focus-visible:text-primary-foreground focus-visible:border-transparent focus-visible:ring-0 focus-visible:outline-none motion-reduce:transition-none sm:min-h-8 sm:px-3 sm:text-sm sm:before:hidden dark:data-active:border-transparent dark:data-active:bg-transparent dark:data-active:text-primary-foreground dark:data-active:hover:text-primary-foreground dark:data-active:focus-visible:text-primary-foreground'
                        : 'relative z-10 min-h-11 shrink-0 cursor-pointer border-0 bg-transparent px-3 transition-colors duration-150 group-data-[variant=default]/tabs-list:data-active:shadow-none data-active:bg-transparent data-active:text-primary-foreground data-active:hover:text-primary-foreground data-active:focus-visible:text-primary-foreground focus-visible:border-transparent focus-visible:ring-0 focus-visible:outline-none motion-reduce:transition-none sm:min-h-8 dark:data-active:border-transparent dark:data-active:bg-transparent dark:data-active:text-primary-foreground dark:data-active:hover:text-primary-foreground dark:data-active:focus-visible:text-primary-foreground'
                      : compactMobile
                        ? 'relative z-10 min-h-7 shrink-0 bg-transparent px-2 text-xs transition-colors duration-150 before:absolute before:inset-x-0 before:-inset-y-2 group-data-[variant=default]/tabs-list:data-active:shadow-none data-active:bg-transparent motion-reduce:transition-none sm:min-h-8 sm:px-3 sm:text-sm sm:before:hidden dark:data-active:border-transparent dark:data-active:bg-transparent'
                        : 'relative z-10 min-h-11 shrink-0 bg-transparent px-3 transition-colors duration-150 group-data-[variant=default]/tabs-list:data-active:shadow-none data-active:bg-transparent motion-reduce:transition-none sm:min-h-8 dark:data-active:border-transparent dark:data-active:bg-transparent'
                  }
                >
                  <span>{tab.label}</span>
                  {tab.count !== undefined && (
                    <span
                      className={
                        isPrimary
                          ? isActive
                            ? 'text-xs font-medium leading-none text-primary-foreground/85 tabular-nums transition-colors duration-150 motion-reduce:transition-none'
                            : 'text-xs font-medium leading-none text-muted-foreground tabular-nums transition-colors duration-150 motion-reduce:transition-none'
                          : isActive
                            ? 'inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-muted px-1.5 text-[11px] font-medium leading-none text-foreground/85 tabular-nums transition-colors duration-150 motion-reduce:transition-none dark:bg-foreground/15 dark:text-foreground'
                            : 'inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-background/80 px-1.5 text-[11px] font-medium leading-none text-muted-foreground tabular-nums transition-colors duration-150 motion-reduce:transition-none dark:bg-background/40 dark:text-muted-foreground'
                      }
                    >
                      {tab.count}
                    </span>
                  )}
                </TabsTrigger>
              );
            })}
          </TabsList>
        </div>
        {trailing}
      </div>
      <TabsContent value={value} className="flex min-w-0 flex-1 flex-col">
        {children}
      </TabsContent>
    </Tabs>
  );
}
