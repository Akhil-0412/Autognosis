import * as Dialog from "@radix-ui/react-dialog";
import type { ReactNode } from "react";

import { useReturnFocus } from "@/lib/a11y";
import { cn } from "@/lib/utils";
import { Icon } from "./Icon";

/**
 * The HUD's dialog frame. Radix supplies focus trapping, Escape to close and
 * the labelled-dialog semantics the old hand-rolled overlays were missing.
 */
export function Modal({
  open,
  onOpenChange,
  icon,
  title,
  subtitle,
  children,
  className,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  icon: string;
  title: string;
  subtitle?: string;
  children: ReactNode;
  className?: string;
}) {
  const focus = useReturnFocus();
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-void/70 backdrop-blur-md data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:animate-in data-[state=open]:fade-in-0" />
        <Dialog.Content
          {...focus}
          className={cn(
            "fixed top-1/2 left-1/2 z-50 flex max-h-[calc(100dvh-2rem)] w-[calc(100vw-2rem)] max-w-lg -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden glass-float rounded-xl border border-plasma/30 duration-200 data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=closed]:zoom-out-95 data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:zoom-in-95 data-[state=open]:slide-in-from-bottom-2",
            className,
          )}
        >
          <div className="flex items-center justify-between gap-3 border-b border-line bg-surface-container-low px-5 py-4">
            <div className="flex min-w-0 items-center gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-plasma/20 text-plasma">
                <Icon name={icon} className="h-5 w-5" />
              </div>
              <div className="min-w-0">
                <Dialog.Title className="font-display text-xl leading-tight text-text">
                  {title}
                </Dialog.Title>
                {subtitle ? (
                  <Dialog.Description className="truncate font-terminal text-label-sm text-muted">
                    {subtitle}
                  </Dialog.Description>
                ) : (
                  <Dialog.Description className="sr-only">{title}</Dialog.Description>
                )}
              </div>
            </div>
            <Dialog.Close
              className="rounded-lg p-1.5 text-muted transition-colors hover:bg-surface-container hover:text-text"
              aria-label="Close"
            >
              <Icon name="close" className="h-5 w-5" />
            </Dialog.Close>
          </div>
          <div className="overflow-y-auto">{children}</div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
