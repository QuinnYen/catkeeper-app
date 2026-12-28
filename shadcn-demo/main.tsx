// shadcn/ui 試玩頁（獨立入口 /shadcn-demo/，不在正式 build 內、不碰 App；試玩結束就整個資料夾刪掉）
import { StrictMode, useState } from 'react'
import { createRoot } from 'react-dom/client'
import '../src/index.css'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Card, CardContent, CardDescription, CardHeader, CardTitle, CardFooter } from '@/components/ui/card'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog'

function Demo() {
  const [dark, setDark] = useState(new URLSearchParams(location.search).get('theme') === 'dark')
  document.documentElement.dataset.theme = dark ? 'dark' : 'light'
  return (
    <div className="mx-auto max-w-[480px] space-y-4 p-4" style={{ background: 'var(--cs-bg)', minHeight: '100vh' }}>
      <div className="flex items-center justify-between">
        <h1 className="text-lg font-semibold">shadcn/ui 試玩</h1>
        <Button variant="outline" size="sm" onClick={() => setDark(!dark)}>{dark ? '淺色' : '深色'}</Button>
      </div>
      <Card>
        <CardHeader>
          <CardTitle>日本五日遊</CardTitle>
          <CardDescription>3 位成員・待收 ¥12,400</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <Input placeholder="輸入金額或品項" />
          <div className="flex flex-wrap gap-2">
            <Button>新增帳目</Button>
            <Button variant="secondary">次要</Button>
            <Button variant="outline">外框</Button>
            <Button variant="ghost">幽靈</Button>
            <Button variant="destructive">刪除</Button>
            <Button disabled>停用</Button>
          </div>
        </CardContent>
        <CardFooter>
          <Dialog>
            <DialogTrigger asChild><Button variant="outline">開啟彈窗</Button></DialogTrigger>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>確定刪除這筆帳目？</DialogTitle>
                <DialogDescription>刪除後 30 天內可從垃圾桶還原。</DialogDescription>
              </DialogHeader>
              <DialogFooter>
                <Button variant="outline">取消</Button>
                <Button variant="destructive">刪除</Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        </CardFooter>
      </Card>
    </div>
  )
}
createRoot(document.getElementById('root')!).render(<StrictMode><Demo /></StrictMode>)
