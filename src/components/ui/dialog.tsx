import * as React from "react"
import { cn } from "@/lib/utils"
import { XIcon } from "@phosphor-icons/react"
import { Dialog as DialogPrimitive } from "radix-ui"

import { Button } from "@/components/ui/button"

function Dialog({
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Root>) {
  return <DialogPrimitive.Root data-slot="dialog" {...props} />
}

function DialogTrigger({
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Trigger>) {
  return <DialogPrimitive.Trigger data-slot="dialog-trigger" {...props} />
}

function DialogPortal({
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Portal>) {
  return <DialogPrimitive.Portal data-slot="dialog-portal" {...props} />
}

function DialogClose({
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Close>) {
  return <DialogPrimitive.Close data-slot="dialog-close" {...props} />
}

function DialogOverlay({
  className,
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Overlay>) {
  return (
    <DialogPrimitive.Overlay
      data-slot="dialog-overlay"
      className={cn(
        "fixed inset-0 z-50 bg-black/50 data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:animate-in data-[state=open]:fade-in-0",
        className
      )}
      {...props}
    />
  )
}

/**
 * Where the focus goes when the element that opened a window is gone (a deleted row, a button that left the page):
 * the admin `<main tabIndex={-1}>`, or any page container marked with `data-dialog-return-fallback`.
 */
const FOCUS_FALLBACK = "#admin-main, [data-dialog-return-fallback]"

/** Focus `el` and report whether it really took the focus (a hidden or disabled element silently refuses it). */
function focusTakes(el: Element | null | undefined, preventScroll = false): boolean {
  if (!(el instanceof HTMLElement) || el === document.body || !el.isConnected || el.closest("[inert]")) return false
  if ((el as HTMLButtonElement).disabled) return false
  el.focus({ preventScroll })
  return document.activeElement === el
}

/**
 * Radix returns the focus only to a `DialogTrigger`. Windows here are mostly opened by a state flag (`open` from `useState`)
 * with no trigger, so the focus used to fall to `<body>` on close. The element focused at the moment of opening is
 * remembered and focused again; if it is gone or disabled, the page container is focused instead.
 */
function OpenerMemory({ openerRef }: { openerRef: React.RefObject<Element | null> }) {
  // Read while rendering: it is still the opener there, the focus scope moves the focus into the window later.
  const [opener] = React.useState(() => (typeof document === "undefined" ? null : document.activeElement))
  React.useLayoutEffect(() => {
    openerRef.current = opener
  }, [openerRef, opener])
  return null
}

function DialogContent({
  className,
  children,
  showCloseButton = true,
  onCloseAutoFocus,
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Content> & {
  showCloseButton?: boolean
}) {
  const opener = React.useRef<Element | null>(null)
  return (
    <DialogPortal data-slot="dialog-portal">
      <DialogOverlay />
      <DialogPrimitive.Content
        data-slot="dialog-content"
        onCloseAutoFocus={(event) => {
          // A window's own handler wins (warehouse windows keep theirs).
          onCloseAutoFocus?.(event)
          if (event.defaultPrevented) return
          // Nothing was focused when the window opened (a mouse click in Safari does not focus a button): that is
          // Radix's case, it knows the trigger.
          const from = opener.current
          if (!from || from === document.body) return
          // The page container is a whole page long: focusing it must not scroll the page to its top.
          if (focusTakes(from) || focusTakes(document.querySelector<HTMLElement>(FOCUS_FALLBACK), true)) {
            event.preventDefault()
          }
        }}
        className={cn(
          "fixed top-[50%] left-[50%] z-50 grid w-full max-w-[calc(100%-2rem)] translate-x-[-50%] translate-y-[-50%] gap-4 rounded-lg border bg-background p-6 shadow-lg duration-200 outline-none data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=closed]:zoom-out-95 data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:zoom-in-95 sm:max-w-lg",
          className
        )}
        {...props}
      >
        <OpenerMemory openerRef={opener} />
        {children}
        {showCloseButton && (
          <DialogPrimitive.Close
            data-slot="dialog-close"
            className="absolute top-4 right-4 max-lg:top-0.5 max-lg:right-0.5 max-lg:flex max-lg:size-11 max-lg:items-center max-lg:justify-center rounded-xs opacity-70 ring-offset-background transition-opacity hover:opacity-100 focus:ring-2 focus:ring-ring focus:ring-offset-2 focus:outline-hidden disabled:pointer-events-none data-[state=open]:bg-accent data-[state=open]:text-muted-foreground [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4"
          >
            <XIcon />
            <span className="sr-only">Закрыть</span>
          </DialogPrimitive.Close>
        )}
      </DialogPrimitive.Content>
    </DialogPortal>
  )
}

function DialogHeader({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="dialog-header"
      className={cn("flex flex-col gap-2 text-center sm:text-left", className)}
      {...props}
    />
  )
}

function DialogFooter({
  className,
  showCloseButton = false,
  children,
  ...props
}: React.ComponentProps<"div"> & {
  showCloseButton?: boolean
}) {
  return (
    <div
      data-slot="dialog-footer"
      className={cn(
        "flex flex-col-reverse gap-2 sm:flex-row sm:justify-end",
        className
      )}
      {...props}
    >
      {children}
      {showCloseButton && (
        <DialogPrimitive.Close asChild>
          <Button variant="outline">Закрыть</Button>
        </DialogPrimitive.Close>
      )}
    </div>
  )
}

function DialogTitle({
  className,
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Title>) {
  return (
    <DialogPrimitive.Title
      data-slot="dialog-title"
      className={cn("text-lg leading-none font-semibold", className)}
      {...props}
    />
  )
}

function DialogDescription({
  className,
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Description>) {
  return (
    <DialogPrimitive.Description
      data-slot="dialog-description"
      className={cn("text-sm text-muted-foreground", className)}
      {...props}
    />
  )
}

export {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogOverlay,
  DialogPortal,
  DialogTitle,
  DialogTrigger,
}
