"use client"

import * as React from "react"
import { Drawer as DrawerPrimitive } from "@base-ui/react/drawer"

import { cn } from "@/lib/utils"
import { useBlurOnClose } from "@/lib/text-field"
import { IosScrollLock } from "@/components/ui/ios-scroll-lock"

function BottomSheet({ ...props }: DrawerPrimitive.Root.Props) {
  useBlurOnClose(props.open)
  return <DrawerPrimitive.Root data-slot="bottom-sheet" swipeDirection="down" {...props} />
}

function BottomSheetPortal({ ...props }: DrawerPrimitive.Portal.Props) {
  return <DrawerPrimitive.Portal data-slot="bottom-sheet-portal" {...props} />
}

function BottomSheetBackdrop({ className, ...props }: DrawerPrimitive.Backdrop.Props) {
  return (
    <DrawerPrimitive.Backdrop
      data-slot="bottom-sheet-backdrop"
      className={cn(
        "fixed inset-0 z-50 bg-black/40 transition-opacity duration-300 ease-out data-ending-style:opacity-0 data-starting-style:opacity-0 data-swiping:transition-none",
        className
      )}
      {...props}
    />
  )
}

function BottomSheetContent({
  className,
  children,
  containerRef,
  ...props
}: DrawerPrimitive.Popup.Props & { containerRef?: React.Ref<HTMLDivElement> }) {
  return (
    <BottomSheetPortal>
      <BottomSheetBackdrop />
      {/* Focuses fields without iOS panning the whole screen first, and
          scrolls the focused one clear of the keyboard. The sheet itself
          sits on top of the keyboard through --kb-inset below. */}
      <DrawerPrimitive.VirtualKeyboardProvider>
      <DrawerPrimitive.Viewport className="fixed inset-x-0 bottom-(--kb-inset,0px) z-50 flex justify-center">
        <DrawerPrimitive.Popup
          data-slot="bottom-sheet-content"
          className={cn(
            // touch-pan-y: redundant with the document root now being
            // pan-y-only (see globals.css), kept here as explicit
            // self-documentation — this sheet only ever drags vertically
            // (its own swipeDirection="down" dismiss, or a normal scroll of
            // its content), so it should never regain horizontal panning
            // even if the root's restriction ever changes again.
            "touch-pan-y flex max-h-[min(85dvh,calc(100dvh_-_var(--vv-top,0px)_-_var(--kb-inset,0px)_-_env(safe-area-inset-top)_-_0.5rem))] w-full max-w-md flex-col overflow-hidden rounded-t-3xl border border-b-0 bg-card pt-3 shadow-lg outline-none",
            // The swipe offset transform only applies WHILE swiping — left
            // on permanently (even as translateY(0)) it keeps the whole
            // sheet in a composited transform layer, and mobile browsers
            // intermittently draw a text input's caret at a stale position
            // inside such a layer when the keyboard resizes/pans the
            // viewport (user saw the caret float outside the 備註 field
            // while typing). Enter/exit slide uses the separate `translate`
            // property (translate-y-full), so it's unaffected.
            "transition-transform duration-300 ease-out data-swiping:[transform:translateY(var(--drawer-swipe-movement-y))] data-swiping:transition-none",
            "data-ending-style:translate-y-full data-starting-style:translate-y-full",
            className
          )}
          {...props}
        >
          <IosScrollLock />
          <div className="mx-auto mb-1 h-1.5 w-10 shrink-0 rounded-full bg-muted-foreground/30" />
          <div
            ref={containerRef}
            data-slot="bottom-sheet-body"
            // overflow-x-hidden set explicitly here (not just relying on
            // the outer Popup's own overflow-hidden) — the Popup also
            // carries a CSS transform for its swipe-drag positioning, and
            // `overflow:hidden` + `transform` on the same element is a
            // known WebKit combination that doesn't always clip reliably.
            // This div has no transform of its own, so it clips correctly
            // regardless of whatever's happening one level up.
            // *:shrink-0: when the sheet runs out of height its fields must
            // scroll, not get squeezed flat (flex children shrink by default).
            className="flex min-h-0 flex-1 flex-col gap-4 *:shrink-0 overflow-x-hidden overflow-y-auto px-4 pb-[max(1rem,env(safe-area-inset-bottom))]"
          >
            {children}
          </div>
        </DrawerPrimitive.Popup>
      </DrawerPrimitive.Viewport>
      </DrawerPrimitive.VirtualKeyboardProvider>
    </BottomSheetPortal>
  )
}

function BottomSheetTitle({ className, ...props }: DrawerPrimitive.Title.Props) {
  return (
    <DrawerPrimitive.Title
      data-slot="bottom-sheet-title"
      className={cn("font-heading text-base leading-none font-medium", className)}
      {...props}
    />
  )
}

export { BottomSheet, BottomSheetContent, BottomSheetTitle }
