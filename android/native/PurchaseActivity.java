package __PACKAGE_ID__;

import android.app.Activity;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;

import com.android.billingclient.api.BillingClient;
import com.android.billingclient.api.BillingClientStateListener;
import com.android.billingclient.api.BillingFlowParams;
import com.android.billingclient.api.BillingResult;
import com.android.billingclient.api.PendingPurchasesParams;
import com.android.billingclient.api.ProductDetails;
import com.android.billingclient.api.Purchase;
import com.android.billingclient.api.PurchasesUpdatedListener;
import com.android.billingclient.api.QueryProductDetailsParams;
import com.android.billingclient.api.QueryPurchasesParams;

import java.util.Collections;
import java.util.List;

// 原生購買畫面（本身透明，只看得到 Google Play 的付款視窗）：贊助頁用 catkeeper://purchase（購買）或 catkeeper://restore（恢復購買，只查不扣款）叫起，
// 買到的購買代碼帶回 /support#playToken=…，由網頁送雲端函式驗證、升級並確認購買（這裡不做 acknowledge）。
// 失敗帶 #playError=…；使用者自己取消就直接關閉，露出原本的贊助頁。
// 先查 Play 上是否已經買過（換手機、重新安裝、上次兌換沒成功），買過就直接回傳舊代碼，不再扣款。
// 由 android/native/apply.mjs 在打包時放進 Bubblewrap 產生的專案。
public class PurchaseActivity extends Activity implements PurchasesUpdatedListener {
    static final String PRODUCT_ID = "pro_unlock_100"; // 與 src/utils/playBilling.ts、functions/playBilling.ts 一致

    private BillingClient client;
    private boolean launched; // 付款視窗已開過；畫面被系統重建時不要再開一次
    private boolean done;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        launched = savedInstanceState != null && savedInstanceState.getBoolean("launched");
        client = BillingClient.newBuilder(this)
                .setListener(this)
                .enablePendingPurchases(PendingPurchasesParams.newBuilder().enableOneTimeProducts().build())
                .build();
        client.startConnection(new BillingClientStateListener() {
            @Override
            public void onBillingSetupFinished(BillingResult result) {
                if (isOk(result)) checkOwned();
                else fail(result);
            }

            @Override
            public void onBillingServiceDisconnected() {
                returnToWeb("playError=disconnected");
            }
        });
    }

    @Override
    protected void onSaveInstanceState(Bundle outState) {
        super.onSaveInstanceState(outState);
        outState.putBoolean("launched", launched);
    }

    @Override
    protected void onDestroy() {
        done = true;
        client.endConnection();
        super.onDestroy();
    }

    private void checkOwned() {
        QueryPurchasesParams params = QueryPurchasesParams.newBuilder()
                .setProductType(BillingClient.ProductType.INAPP)
                .build();
        client.queryPurchasesAsync(params, (result, purchases) -> runOnUiThread(() -> {
            if (!isOk(result)) fail(result);
            else if (returnPurchase(purchases)) return;
            else if (isRestore()) returnToWeb("playError=not_owned");
            else if (!launched) startPayment();
        }));
    }

    private boolean isRestore() {
        Uri data = getIntent().getData();
        return data != null && "restore".equals(data.getHost());
    }

    static QueryProductDetailsParams productQuery() {
        return QueryProductDetailsParams.newBuilder()
                .setProductList(Collections.singletonList(QueryProductDetailsParams.Product.newBuilder()
                        .setProductId(PRODUCT_ID)
                        .setProductType(BillingClient.ProductType.INAPP)
                        .build()))
                .build();
    }

    private void startPayment() {
        client.queryProductDetailsAsync(productQuery(), (result, details) -> runOnUiThread(() -> {
            if (done) return;
            if (!isOk(result)) {
                fail(result);
                return;
            }
            List<ProductDetails> products = details.getProductDetailsList();
            if (products.isEmpty()) {
                returnToWeb("playError=no_product");
                return;
            }
            BillingFlowParams flow = BillingFlowParams.newBuilder()
                    .setProductDetailsParamsList(Collections.singletonList(BillingFlowParams.ProductDetailsParams.newBuilder()
                            .setProductDetails(products.get(0))
                            .build()))
                    .build();
            launched = true;
            BillingResult started = client.launchBillingFlow(this, flow);
            if (!isOk(started)) fail(started);
        }));
    }

    @Override
    public void onPurchasesUpdated(BillingResult result, List<Purchase> purchases) {
        runOnUiThread(() -> {
            int code = result.getResponseCode();
            if (code == BillingClient.BillingResponseCode.USER_CANCELED) close();
            else if (code == BillingClient.BillingResponseCode.ITEM_ALREADY_OWNED) checkOwned();
            else if (!isOk(result) || purchases == null || !returnPurchase(purchases)) fail(result);
        });
    }

    // 找到這個商品的購買紀錄就回到網頁並回傳 true
    private boolean returnPurchase(List<Purchase> purchases) {
        for (Purchase purchase : purchases) {
            if (!purchase.getProducts().contains(PRODUCT_ID)) continue;
            if (purchase.getPurchaseState() == Purchase.PurchaseState.PURCHASED) {
                returnToWeb("playToken=" + Uri.encode(purchase.getPurchaseToken()));
            } else {
                returnToWeb("playError=purchase_pending");
            }
            return true;
        }
        return false;
    }

    private static boolean isOk(BillingResult result) {
        return result.getResponseCode() == BillingClient.BillingResponseCode.OK;
    }

    private void fail(BillingResult result) {
        returnToWeb("playError=billing_" + result.getResponseCode());
    }

    // 結果放在網址的 # 後面，不會送到伺服器
    private void returnToWeb(String fragment) {
        if (done) return;
        Intent intent = new Intent(this, LauncherActivity.class);
        intent.setAction(Intent.ACTION_VIEW);
        intent.setData(Uri.parse("https://" + getString(R.string.hostName) + "/support#" + fragment));
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        startActivity(intent);
        close();
    }

    private void close() {
        done = true;
        finish();
    }
}
