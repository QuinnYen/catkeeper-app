貨幣選單用的圓形國旗（1x1 版），來自 flag-icons 7.6.0（MIT，見 LICENSE）。
mx.svg 是自己畫的簡化版（原圖含國徽細節約 80KB）。新增貨幣時，補上對應國家的圖檔，並在 src/config/currencies.js 的 country 填國碼。
換圖要同步更新 src/components/CurrencyFlag.jsx 的 FLAG_VERSION（網址帶 ?v=，檔案設一年快取）。
