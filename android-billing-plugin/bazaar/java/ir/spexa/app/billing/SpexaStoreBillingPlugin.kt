package ir.spexa.app.billing

import com.getcapacitor.JSArray
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin
import ir.cafebazaar.poolakey.Connection
import ir.cafebazaar.poolakey.Payment
import ir.cafebazaar.poolakey.config.PaymentConfiguration
import ir.cafebazaar.poolakey.config.SecurityCheck
import ir.cafebazaar.poolakey.request.PurchaseRequest
import ir.spexa.app.BuildConfig

/**
 * Cafe Bazaar flavor implementation of SpexaStoreBilling using official Poolakey SDK.
 * Place in: android/app/src/bazaar/java/ir/spexa/app/billing/SpexaStoreBillingPlugin.kt
 */
@CapacitorPlugin(name = "SpexaStoreBilling")
class SpexaStoreBillingPlugin : Plugin() {
    private var payment: Payment? = null
    private var connection: Connection? = null

    private fun ensurePayment(onReady: (Payment) -> Unit, onError: (String) -> Unit) {
        val currentPayment = payment
        val currentConn = connection
        if (currentPayment != null && currentConn != null && currentConn.getState().name == "Connected") {
            onReady(currentPayment)
            return
        }

        val rsaKey = BuildConfig.BAZAAR_RSA_PUBLIC_KEY
        val securityCheck = if (rsaKey.isNotBlank()) {
            SecurityCheck.Enable(rsaPublicKey = rsaKey)
        } else {
            SecurityCheck.Disable
        }

        val p = Payment(
            context = context.applicationContext,
            config = PaymentConfiguration(localSecurityCheck = securityCheck)
        )
        payment = p

        connection = p.connect {
            connectionSucceed { onReady(p) }
            connectionFailed { throwable ->
                onError(throwable.message ?: "اتصال به برنامه کافه‌بازار برقرار نشد. لطفاً کافه‌بازار را بررسی کنید.")
            }
            disconnected {
                connection = null
            }
        }
    }

    @PluginMethod
    fun isAvailable(call: PluginCall) {
        ensurePayment(
            onReady = {
                val ret = JSObject()
                ret.put("available", true)
                ret.put("storeName", "bazaar")
                call.resolve(ret)
            },
            onError = { message ->
                val ret = JSObject()
                ret.put("available", false)
                ret.put("storeName", "bazaar")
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

        ensurePayment(
            onReady = { p ->
                val request = PurchaseRequest(
                    productId = sku,
                    payload = payload
                )
                p.purchaseProduct(
                    registry = currentActivity.activityResultRegistry,
                    request = request
                ) {
                    purchaseSucceed { entity ->
                        val ret = JSObject()
                        ret.put("purchaseToken", entity.purchaseToken)
                        ret.put("sku", entity.productId)
                        ret.put("orderId", entity.orderId)
                        ret.put("developerPayload", entity.developerPayload)
                        ret.put("purchaseState", entity.purchaseState.ordinal)
                        call.resolve(ret)
                    }
                    purchaseCanceled {
                        call.reject("خرید درون‌برنامه‌ای توسط کاربر لغو شد.")
                    }
                    purchaseFailed { throwable ->
                        call.reject(throwable.message ?: "فرآیند خرید در کافه‌بازار ناموفق بود.")
                    }
                }
            },
            onError = { message -> call.reject(message) }
        )
    }

    @PluginMethod
    fun consume(call: PluginCall) {
        val purchaseToken = call.getString("purchaseToken")
        if (purchaseToken.isNullOrBlank()) {
            call.reject("توکن خرید ارسال نشده است.")
            return
        }

        ensurePayment(
            onReady = { p ->
                p.consumeProduct(purchaseToken) {
                    consumeSucceed {
                        val ret = JSObject()
                        ret.put("consumed", true)
                        call.resolve(ret)
                    }
                    consumeFailed { throwable ->
                        call.reject(throwable.message ?: "مصرف خرید در کافه‌بازار ناموفق بود.")
                    }
                }
            },
            onError = { message -> call.reject(message) }
        )
    }

    @PluginMethod
    fun queryOwnedPurchases(call: PluginCall) {
        ensurePayment(
            onReady = { p ->
                p.getPurchasedProducts {
                    querySucceed { items ->
                        val arr = JSArray()
                        for (entity in items) {
                            val obj = JSObject()
                            obj.put("token", entity.purchaseToken)
                            obj.put("sku", entity.productId)
                            obj.put("developerPayload", entity.developerPayload)
                            arr.put(obj)
                        }
                        val ret = JSObject()
                        ret.put("purchases", arr)
                        call.resolve(ret)
                    }
                    queryFailed { throwable ->
                        call.reject(throwable.message ?: "دریافت خریدهای قبلی از کافه‌بازار ناموفق بود.")
                    }
                }
            },
            onError = { message -> call.reject(message) }
        )
    }

    override fun handleOnDestroy() {
        connection?.disconnect()
        connection = null
        payment = null
        super.handleOnDestroy()
    }
}
