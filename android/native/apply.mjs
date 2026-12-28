// 把自己寫的原生畫面放進 Bubblewrap 產生的 Android 專案。在 android/ 裡、`bubblewrap update` 之後、`bubblewrap build` 之前執行：node native/apply.mjs
// Bubblewrap 每次 update 都重新產生專案，所以每次打包都要套一次。找不到插入點就直接失敗，不要打包出缺畫面的 App。
import fs from 'node:fs'
import path from 'node:path'

const { packageId } = JSON.parse(fs.readFileSync('twa-manifest.json', 'utf8'))

const javaDir = path.join('app/src/main/java', ...packageId.split('.'))
const source = fs.readFileSync('native/PurchaseActivity.java', 'utf8').replace('__PACKAGE_ID__', packageId)
fs.mkdirSync(javaDir, { recursive: true })
fs.writeFileSync(path.join(javaDir, 'PurchaseActivity.java'), source)

const manifestPath = 'app/src/main/AndroidManifest.xml'
const manifest = fs.readFileSync(manifestPath, 'utf8')
if (!manifest.includes('</application>')) throw new Error(`${manifestPath} 找不到 </application>`)
if (manifest.includes('PurchaseActivity')) throw new Error(`${manifestPath} 已經套用過`)
const activity = `    <activity android:name="${packageId}.PurchaseActivity"
            android:exported="true"
            android:theme="@android:style/Theme.DeviceDefault.Light.NoActionBar">
            <intent-filter>
                <action android:name="android.intent.action.VIEW" />
                <category android:name="android.intent.category.DEFAULT" />
                <category android:name="android.intent.category.BROWSABLE" />
                <data android:scheme="catkeeper" android:host="purchase" />
            </intent-filter>
        </activity>
    </application>`
fs.writeFileSync(manifestPath, manifest.replace('</application>', activity))
console.log('已放入 PurchaseActivity')
