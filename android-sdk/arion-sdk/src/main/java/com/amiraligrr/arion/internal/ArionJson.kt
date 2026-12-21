package com.amiraligrr.arion.internal

import org.json.JSONArray
import org.json.JSONObject
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.TimeZone
import kotlin.math.min

/** Pure validation helpers shared by the SDK and unit tests. */
object ArionValidators {
    private val EVENT_NAME = Regex("^[a-z][a-z0-9_]{1,63}$")
    private val KEY_NAME = Regex("^[a-z][a-z0-9_]{1,63}$")
    const val MAX_PROPERTIES_BYTES = 8192
    const val MAX_EVENT_NAME_LENGTH = 64

    fun isValidEventName(name: String): Boolean = EVENT_NAME.matches(name)
    fun isValidPlacement(name: String): Boolean = KEY_NAME.matches(name)

    fun toJsonValue(value: Any?): Any? = when (value) {
        null -> JSONObject.NULL
        is JSONObject, is JSONArray -> value
        is Boolean, is Int, is Long, is Double, is Float, is String -> value
        is Number -> value.toDouble()
        is Map<*, *> -> {
            val obj = JSONObject()
            value.forEach { (k, v) -> if (k != null) obj.put(k.toString(), toJsonValue(v)) }
            obj
        }
        is Iterable<*> -> {
            val arr = JSONArray()
            value.forEach { arr.put(toJsonValue(it)) }
            arr
        }
        is Array<*> -> {
            val arr = JSONArray()
            value.forEach { arr.put(toJsonValue(it)) }
            arr
        }
        else -> value.toString()
    }

    @Suppress("UNCHECKED_CAST")
    fun toJsonObject(map: Map<String, Any?>?): JSONObject {
        val obj = JSONObject()
        map?.forEach { (k, v) -> obj.put(k, toJsonValue(v)) }
        return obj
    }

    fun withinPropertyLimit(obj: JSONObject?): Boolean {
        return obj == null || obj.toString().toByteArray(Charsets.UTF_8).size <= MAX_PROPERTIES_BYTES
    }
}

/** Exponential backoff with a 15 minute ceiling. */
object ArionBackoff {
    const val BASE_DELAY_MS = 2_000L
    const val MAX_DELAY_MS = 15 * 60 * 1000L

    fun delayMillis(attempts: Int): Long {
        val shift = attempts.coerceIn(0, 10)
        val delay = BASE_DELAY_MS * (1L shl min(shift, 10))
        return min(MAX_DELAY_MS, delay)
    }
}

/** Dot-path configuration resolution: `"feature_flags.new_ui"` walks nested JSON objects. */
object ArionConfigResolver {
    fun resolve(json: JSONObject?, path: String): Any? {
        if (json == null || path.isEmpty()) return null
        if (json.has(path) && !path.contains('.')) {
            return jsonToKotlin(json.opt(path))
        }
        val parts = path.split('.')
        var current: Any? = json
        for (part in parts) {
            current = when (current) {
                is JSONObject -> if (current.has(part)) current.opt(part) else return null
                is Map<*, *> -> if (current.containsKey(part)) current[part] else return null
                else -> return null
            }
        }
        return jsonToKotlin(current)
    }

    fun jsonToKotlin(value: Any?): Any? = when (value) {
        null, JSONObject.NULL -> null
        is JSONObject -> {
            val map = LinkedHashMap<String, Any?>()
            val keys = value.keys()
            while (keys.hasNext()) {
                val key = keys.next()
                map[key] = jsonToKotlin(value.opt(key))
            }
            map
        }
        is JSONArray -> {
            val list = ArrayList<Any?>(value.length())
            for (i in 0 until value.length()) list.add(jsonToKotlin(value.opt(i)))
            list
        }
        else -> value
    }
}

object ArionTime {
    fun iso(ms: Long = System.currentTimeMillis()): String {
        val fmt = SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'", Locale.US)
        fmt.timeZone = TimeZone.getTimeZone("UTC")
        return fmt.format(Date(ms))
    }
}

object ArionErrorParser {
    data class Parsed(val code: String?, val message: String?)

    fun parse(body: String?): Parsed {
        if (body.isNullOrBlank()) return Parsed(null, null)
        return try {
            val obj = JSONObject(body)
            val err = obj.optJSONObject("error")
            if (err != null) {
                Parsed(err.optString("code", null), err.optString("message", null))
            } else {
                Parsed(obj.optString("code", null), obj.optString("message", null))
            }
        } catch (_: Throwable) {
            Parsed(null, null)
        }
    }
}
