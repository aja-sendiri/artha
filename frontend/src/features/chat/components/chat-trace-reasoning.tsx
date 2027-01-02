import { useState } from 'react';
import { BrainIcon } from 'lucide-react';
import {
  TraceCollapsible,
  TraceCollapsibleContent,
  TraceCollapsibleTrigger,
  TraceIcon,
  TraceLine,
  TraceTitle,
} from '@/components/ui/trace';
import type { RunReasoningStep } from '@/features/chat/types/schema';

export interface ChatTraceReasoningProps {
  readonly entries: readonly RunReasoningStep[];
  readonly isActive?: boolean;
  readonly defaultOpen?: boolean;
  readonly label?: string;
}

function resolveReasoningLabel(
  entries: readonly RunReasoningStep[],
  isActive: boolean,
  explicitLabel?: string,
): string {
  if (explicitLabel !== undefined && explicitLabel.trim() !== '') {
    return explicitLabel.trim();
  }
  if (isActive) {
    return 'Sedang berpikir...';
  }
  if (entries.length > 1) {
    return `Berpikir dalam ${entries.length} langkah`;
  }
  return 'Catatan penalaran';
}

export function ChatTraceReasoning({
  entries,
  isActive = false,
  defaultOpen = false,
  label,
}: ChatTraceReasoningProps) {
  const [isOpen, setIsOpen] = useState(defaultOpen);
  const title = resolveReasoningLabel(entries, isActive, label);

  if (entries.length === 0) {
    if (!isActive) {
      return null;
    }
    return (
      <TraceLine status="running" className="text-xs">
        <TraceIcon>
          <BrainIcon className="size-3.5 text-primary" aria-hidden="true" />
        </TraceIcon>
        <TraceTitle className="text-xs">{title}</TraceTitle>
      </TraceLine>
    );
  }

  return (
    <TraceCollapsible open={isOpen} onOpenChange={setIsOpen}>
      <TraceCollapsibleTrigger className="min-h-11 py-0.5 text-xs sm:min-h-7">
        <TraceLine status={isActive ? 'running' : undefined} className="text-xs">
          <TraceIcon>
            <BrainIcon
              className={isActive ? 'size-3.5 text-primary' : 'size-3.5 text-muted-foreground'}
              aria-hidden="true"
            />
          </TraceIcon>
          <TraceTitle className="text-xs">{title}</TraceTitle>
        </TraceLine>
      </TraceCollapsibleTrigger>
      <TraceCollapsibleContent className="mt-1 mb-0.5 pl-3 text-xs">
        <div className="flex flex-col gap-1.5 rounded-md border border-border/60 bg-muted/50 px-2.5 py-1.5 text-xs text-muted-foreground">
          {entries.map((entry, idx) => (
            <div key={`reasoning-${entry.step_number}-${idx}`} className="flex flex-col gap-0.5">
              {entries.length > 1 ? (
                <span className="text-[11px] font-medium text-foreground/80 tabular-nums">
                  Langkah {entry.step_number}
                </span>
              ) : null}
              <p className="whitespace-pre-wrap break-words leading-relaxed">
                {entry.text}
              </p>
            </div>
          ))}
        </div>
      </TraceCollapsibleContent>
    </TraceCollapsible>
  );
}
