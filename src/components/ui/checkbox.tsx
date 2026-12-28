import * as React from "react"
import { CheckIcon } from "lucide-react"
import { Checkbox as CheckboxPrimitive } from "radix-ui"

import { cn } from "@/lib/utils"

const BOX =
  "size-[18px] shrink-0 rounded-[4px] border border-input shadow-xs transition-shadow"

function Checkbox({
  className,
  ...props
}: React.ComponentProps<typeof CheckboxPrimitive.Root>) {
  return (
    <CheckboxPrimitive.Root
      data-slot="checkbox"
      className={cn(
        BOX,
        "peer outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive data-[state=checked]:border-primary data-[state=checked]:bg-primary data-[state=checked]:text-primary-foreground",
        className
      )}
      {...props}
    >
      <CheckboxPrimitive.Indicator
        data-slot="checkbox-indicator"
        className="flex items-center justify-center text-current"
      >
        <CheckIcon className="size-3.5" strokeWidth={3} />
      </CheckboxPrimitive.Indicator>
    </CheckboxPrimitive.Root>
  )
}

// 只負責畫出勾選框外觀（沒有互動）：給「整列本身就是按鈕」的地方用，避免按鈕裡再放按鈕
function CheckMark({
  checked,
  className,
  ...props
}: React.ComponentProps<"span"> & { checked: boolean }) {
  return (
    <span
      aria-hidden="true"
      data-state={checked ? "checked" : "unchecked"}
      className={cn(
        BOX,
        "inline-flex items-center justify-center",
        checked && "border-primary bg-primary text-primary-foreground",
        className
      )}
      {...props}
    >
      {checked && <CheckIcon className="size-3.5" strokeWidth={3} />}
    </span>
  )
}

export { Checkbox, CheckMark }
