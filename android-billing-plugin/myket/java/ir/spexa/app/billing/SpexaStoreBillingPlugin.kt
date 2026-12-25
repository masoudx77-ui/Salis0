package ir.spexa.app.billing

import com.getcapacitor.JSArray
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin
import ir.myket.billingclient.IabHelper
import ir.myket.billingclient.util.Purchase
import ir.spexa.app.BuildConfig

/**
 * Myket flavor implementation of SpexaStoreBilling using official Myket Billing Client SDK.
 * Place in: android/app/src/myket/java/ir/spexa/app/billing/SpexaStoreBillingPlugin.kt
 */
@CapacitorPlugin(name = "SpexaStoreBilling")
class SpexaStoreBillingPlugin : Plugin() {
    private var iabHelper: IabHelper? = null
    private var isSetupComplete = false

    private fun ensureHelper(onReady: (IabHelper) -> Unit, onError: (String) -> Unit) {
        val current = iabHelper
        if (current != null && isSetupComplete) {
            onReady(current)
            return
        }

        val publicKey = BuildConfig.MYKET_RSA_PUBLIC_KEY
        val helper = IabHelper(context.applicationContext, publicKey)
        iabHelper = helper

        helper.startSetup { result ->
            if (!result.isSuccess) {
                isSetupComplete = false
                onError(result.message ?: "اتصال به برنامه مایکت برقرار نشد. لطفاً مایکت را بررسی کنید.")
            } else {
                isSetupComplete = true
                onReady(helper)
            }
        }
    }

    @PluginMethod
    fun isAvailable(call: PluginCall) {
        ensureHelper(
            onReady = {
                val ret = JSObject()
                ret.put("available", true)
                ret.put("storeName", "myket")
                call.resolve(ret)
            },
            onError = { message ->
                val ret = JSObject()
                ret.put("available", false)
                ret.put("storeName", "myket")
                ret.put("message", message)
                call.resolve(ret)
            }
        )
    }

    @PluginMethod
    fun purchase(call: PluginCall) {
        val sku = call.getString("sku")
        val payload = call.getString("developerPayload") ?: ""
        if (sku.isNullOrBlank()) {
            call.reject("شناسه محصول (SKU) ارسال نشده است.")
            return
        }

        val currentActivity = activity
        if (currentActivity == null) {
            call.reject("صفحه فعال برای شروع پرداخت یافت نشد.")
            return
        }

        ensureHelper(
            onReady = { helper ->
                helper.launchPurchaseFlow(
                    currentActivity,
                    sku,
                    { result, purchase ->
                        if (result.isFailure || purchase == null) {
                            call.reject(result.message ?: "خرید درون‌برنامه‌ای مایکت لغو یا ناموفق بود.")
                            return@launchPurchaseFlow
                        }
                        val ret = JSObject()
                        ret.put("purchaseToken", purchase.token)
                        ret.put("sku", purchase.sku)
                        ret.put("orderId", purchase.orderId)
                        ret.put("developerPayload", purchase.developerPayload)
                        ret.put("purchaseState", purchase.purchaseState)
                        call.resolve(ret)
                    },
                    payload
                )
            },
            onError = { message -> call.reject(message) }
        )
    }

    @PluginMethod
    fun consume(call: PluginCall) {
        val sku = call.getString("sku")
        val purchaseToken = call.getString("purchaseToken")
        if (sku.isNullOrBlank() || purchaseToken.isNullOrBlank()) {
            call.reject("شناسه محصول یا توکن خرید ارسال نشده است.")
            return
        }

        ensureHelper(
            onReady = { helper ->
                helper.queryInventoryAsync(false, listOf(sku)) { queryResult, inventory ->
                    if (queryResult.isFailure || inventory == null) {
                        call.reject("یافتن خرید برای مصرف در مایکت ناموفق بود.")
                        return@queryInventoryAsync
                    }
                    val target: Purchase? = inventory.getPurchase(sku)
                    if (target == null || target.token != purchaseToken) {
                        val ret = JSObject()
                        ret.put("consumed", false)
                        call.resolve(ret)
                        return@queryInventoryAsync
                    }
                    helper.consumeAsync(target) { _, consumeResult ->
                        if (consumeResult.isSuccess) {
                            val ret = JSObject()
                            ret.put("consumed", true)
                            call.resolve(ret)
                        } else {
                            call.reject(consumeResult.message ?: "مصرف خرید در مایکت ناموفق بود.")
                        }
                    }
                }
            },
            onError = { message -> call.reject(message) }
        )
    }

    @PluginMethod
    fun queryOwnedPurchases(call: PluginCall) {
        ensureHelper(
            onReady = { helper ->
                helper.queryInventoryAsync(false, null) { result, inventory ->
                    if (result.isFailure || inventory == null) {
                        call.reject(result.message ?: "دریافت خریدهای قبلی از مایکت ناموفق بود.")
                        return@queryInventoryAsync
                    }
                    val arr = JSArray()
                    val skus = listOf("spexa_exam_sprint_14d", "spexa_pro_monthly", "spexa_pro_yearly")
                    for (sku in skus) {
                        val item = inventory.getPurchase(sku) ?: continue
                        val obj = JSObject()
                        obj.put("token", item.token)
                        obj.put("sku", item.sku)
                        obj.put("developerPayload", item.developerPayload)
                        arr.put(obj)
                    }
                    val ret = JSObject()
                    ret.put("purchases", arr)
                    call.resolve(ret)
                }
            },
            onError = { message -> call.reject(message) }
        )
    }

    override fun handleOnDestroy() {
        iabHelper?.dispose()
        iabHelper = null
        isSetupComplete = false
        super.handleOnDestroy()
    }
}
