// 把自己寫的原生畫面放進 Bubblewrap 產生的 Android 專案。在 android/ 裡、`bubblewrap update` 之後、`bubblewrap build` 之前執行：node native/apply.mjs
// Bubblewrap 每次 update 都重新產生專案，所以每次打包都要套一次。找不到插入點就直接失敗，不要打包出缺畫面的 App。
import fs from 'node:fs'
import path from 'node:path'

const { packageId } = JSON.parse(fs.readFileSync('twa-manifest.json', 'utf8'))

const javaDir = path.join('app/src/main/java', ...packageId.split('.'))
fs.mkdirSync(javaDir, { recursive: true })
for (const file of ['PurchaseActivity.java', 'PriceCache.java']) {
  const source = fs.readFileSync(path.join('native', file), 'utf8').replace('__PACKAGE_ID__', packageId)
  fs.writeFileSync(path.join(javaDir, file), source)
}

// 啟動時在背景查價，並把上次查到的價格帶在開啟的網址上
const launcherPath = path.join(javaDir, 'LauncherActivity.java')
let launcher = fs.readFileSync(launcherPath, 'utf8')
for (const [from, to] of [
  ['super.onCreate(savedInstanceState);', 'super.onCreate(savedInstanceState);\n        PriceCache.refresh(this);'],
  ['return uri;', 'return PriceCache.addTo(this, uri);'],
]) {
  if (launcher.split(from).length !== 2) throw new Error(`${launcherPath} 的插入點不是剛好一處：${from}`)
  launcher = launcher.replace(from, to)
}
fs.writeFileSync(launcherPath, launcher)

// Google Play 結算元件（版本要求見 Google 的淘汰時程：8.x 到 2027-08-31）
const gradlePath = 'app/build.gradle'
const gradle = fs.readFileSync(gradlePath, 'utf8')
const dependencies = /^dependencies \{$/m
if (!dependencies.test(gradle)) throw new Error(`${gradlePath} 找不到 dependencies 區塊`)
fs.writeFileSync(gradlePath, gradle.replace(dependencies, "dependencies {\n    implementation 'com.android.billingclient:billing:8.3.0'"))

const manifestPath = 'app/src/main/AndroidManifest.xml'
const manifest = fs.readFileSync(manifestPath, 'utf8')
if (!manifest.includes('</application>')) throw new Error(`${manifestPath} 找不到 </application>`)
if (manifest.includes('PurchaseActivity')) throw new Error(`${manifestPath} 已經套用過`)
const activity = `    <activity android:name="${packageId}.PurchaseActivity"
            android:exported="true"
            android:theme="@android:style/Theme.Translucent.NoTitleBar"
            android:configChanges="keyboardHidden|keyboard|orientation|screenLayout|screenSize">
            <intent-filter>
                <action android:name="android.intent.action.VIEW" />
                <category android:name="android.intent.category.DEFAULT" />
                <category android:name="android.intent.category.BROWSABLE" />
                <data android:scheme="catkeeper" android:host="purchase" />
                <data android:scheme="catkeeper" android:host="restore" />
            </intent-filter>
        </activity>
    </application>`
fs.writeFileSync(manifestPath, manifest.replace('</application>', activity))
console.log('已放入 PurchaseActivity 與 PriceCache')
