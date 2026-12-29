package __PACKAGE_ID__;

import android.content.Context;
import android.content.SharedPreferences;
import android.net.Uri;

import com.android.billingclient.api.BillingClient;
import com.android.billingclient.api.BillingClientStateListener;
import com.android.billingclient.api.BillingResult;
import com.android.billingclient.api.PendingPurchasesParams;
import com.android.billingclient.api.ProductDetails;

import java.util.List;

// 贊助按鈕上的價格：網頁查不到 Play 價格，所以 App 每次啟動時在背景向 Play 查（幣別與格式依使用者的 Play 帳號）並存在手機，
// 開網頁時用 ?playPrice=… 帶過去（網頁端見 src/utils/playBilling.ts）。啟動不等查詢結果，帶的是上次查到的價格，
// 所以剛安裝第一次開啟沒有價格。由 android/native/apply.mjs 在打包時放進專案並接到 LauncherActivity。
final class PriceCache {
    private static final String PREFS = "play_price";
    private static final String KEY = "price";

    static void refresh(Context context) {
        SharedPreferences prefs = context.getApplicationContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        BillingClient client = BillingClient.newBuilder(context.getApplicationContext())
                .setListener((result, purchases) -> { }) // 這裡只查價格，不會有購買結果
                .enablePendingPurchases(PendingPurchasesParams.newBuilder().enableOneTimeProducts().build())
                .build();
        client.startConnection(new BillingClientStateListener() {
            @Override
            public void onBillingSetupFinished(BillingResult result) {
                if (result.getResponseCode() != BillingClient.BillingResponseCode.OK) {
                    client.endConnection();
                    return;
                }
                client.queryProductDetailsAsync(PurchaseActivity.productQuery(), (queried, details) -> {
                    if (queried.getResponseCode() == BillingClient.BillingResponseCode.OK) {
                        List<ProductDetails> products = details.getProductDetailsList();
                        ProductDetails.OneTimePurchaseOfferDetails offer =
                                products.isEmpty() ? null : products.get(0).getOneTimePurchaseOfferDetails();
                        if (offer != null) prefs.edit().putString(KEY, offer.getFormattedPrice()).apply();
                    }
                    client.endConnection();
                });
            }

            @Override
            public void onBillingServiceDisconnected() {
                client.endConnection();
            }
        });
    }

    // 帶 # 的網址是購買結果返回（PurchaseActivity），維持原樣
    static Uri addTo(Context context, Uri uri) {
        String price = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString(KEY, null);
        if (price == null || uri.getFragment() != null) return uri;
        return uri.buildUpon().appendQueryParameter("playPrice", price).build();
    }
}
