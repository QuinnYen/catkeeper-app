import * as React from "react"

import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"

// 只有圖示的按鈕（關閉 ✕、複製、編輯、排序箭頭…）。一律要傳 aria-label。
// 預設是次要文字色；要跟著外層字色就加 className="text-inherit"。
function IconButton({
  className,
  ...props
}: Omit<React.ComponentProps<typeof Button>, "variant" | "size">) {
  return (
    <Button
      variant="ghost"
      size="icon-sm"
      className={cn("text-[var(--cs-text-sub)]", className)}
      {...props}
    />
  )
}

// 頁首左上角的「‹」返回鈕：沒有底色，字色跟頁首走
const BACK_TONE = {
  onBrand: "text-[color:var(--cs-on-brand)]/90",
  inherit: "text-inherit",
  text: "text-[var(--cs-text)]",
} as const

function BackButton({
  tone = "inherit",
  className,
  ...props
}: Omit<React.ComponentProps<typeof Button>, "variant" | "size"> & {
  tone?: keyof typeof BACK_TONE
}) {
  return (
    <Button
      variant="ghost"
      className={cn(
        "h-auto min-w-0 p-0 text-[26px] leading-none font-normal hover:bg-transparent dark:hover:bg-transparent",
        BACK_TONE[tone],
        className
      )}
      {...props}
    />
  )
}

export { IconButton, BackButton }
