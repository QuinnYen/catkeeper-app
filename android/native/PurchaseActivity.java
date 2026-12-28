package __PACKAGE_ID__;

import android.app.Activity;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.view.Gravity;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.TextView;

// 原生購買畫面（試作版）：網頁用 catkeeper://purchase 叫起，按鈕帶一個假的購買代碼回贊助頁。
// 目的只是確認「任何瀏覽器都能叫起 App 再回到網頁」，還沒有接 Google Play 結算。
// 由 android/native/apply.mjs 在打包時放進 Bubblewrap 產生的專案。
public class PurchaseActivity extends Activity {
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        TextView text = new TextView(this);
        text.setText("原生購買畫面（試作）");
        text.setTextSize(20);
        text.setGravity(Gravity.CENTER);

        Button back = new Button(this);
        back.setText("帶假代碼回到贊助頁");
        back.setOnClickListener(v -> returnToWeb("playToken=trial"));

        LinearLayout layout = new LinearLayout(this);
        layout.setOrientation(LinearLayout.VERTICAL);
        layout.setGravity(Gravity.CENTER);
        layout.addView(text);
        layout.addView(back);
        setContentView(layout);
    }

    // 結果放在網址的 # 後面，不會送到伺服器
    private void returnToWeb(String fragment) {
        Intent intent = new Intent(this, LauncherActivity.class);
        intent.setAction(Intent.ACTION_VIEW);
        intent.setData(Uri.parse("https://" + getString(R.string.hostName) + "/support#" + fragment));
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        startActivity(intent);
        finish();
    }
}
