package com.amiraligrr.arion.internal

import android.content.ContentValues
import android.content.Context
import android.database.sqlite.SQLiteDatabase
import android.database.sqlite.SQLiteOpenHelper

internal data class QueuedEvent(
    val id: Long,
    val eventId: String,
    val payload: String,
    val attempts: Int,
)

internal data class QueuedRecord(
    val id: Long,
    val recordUid: String,
    val schemaName: String,
    val payload: String,
    val attempts: Int,
)

/** Persistent SQLite offline queue for analytics events and dynamic records. All operations are safe no-ops on failure. */
internal class EventQueue(context: Context) {
    private val helper = object : SQLiteOpenHelper(context.applicationContext, "arion_sdk.db", null, 2) {
        override fun onCreate(db: SQLiteDatabase) {
            createEventTable(db)
            createRecordTable(db)
        }

        override fun onUpgrade(db: SQLiteDatabase, oldVersion: Int, newVersion: Int) {
            if (oldVersion < 1) createEventTable(db)
            if (oldVersion < 2) createRecordTable(db)
        }

        private fun createEventTable(db: SQLiteDatabase) {
            db.execSQL(
                "CREATE TABLE IF NOT EXISTS event_queue (" +
                    "id INTEGER PRIMARY KEY AUTOINCREMENT, " +
                    "event_id TEXT UNIQUE NOT NULL, " +
                    "payload TEXT NOT NULL, " +
                    "created_at INTEGER NOT NULL, " +
                    "attempts INTEGER NOT NULL DEFAULT 0, " +
                    "next_attempt_at INTEGER NOT NULL DEFAULT 0)"
            )
            db.execSQL("CREATE INDEX IF NOT EXISTS idx_event_queue_next ON event_queue(next_attempt_at, id)")
        }

        private fun createRecordTable(db: SQLiteDatabase) {
            db.execSQL(
                "CREATE TABLE IF NOT EXISTS record_queue (" +
                    "id INTEGER PRIMARY KEY AUTOINCREMENT, " +
                    "record_uid TEXT UNIQUE NOT NULL, " +
                    "schema_name TEXT NOT NULL, " +
                    "payload TEXT NOT NULL, " +
                    "created_at INTEGER NOT NULL, " +
                    "attempts INTEGER NOT NULL DEFAULT 0, " +
                    "next_attempt_at INTEGER NOT NULL DEFAULT 0)"
            )
            db.execSQL("CREATE INDEX IF NOT EXISTS idx_record_queue_next ON record_queue(next_attempt_at, id)")
        }
    }

    @Synchronized
    fun enqueue(eventId: String, payload: String, now: Long = System.currentTimeMillis()): Boolean {
        return try {
            val db = helper.writableDatabase
            val values = ContentValues().apply {
                put("event_id", eventId)
                put("payload", payload)
                put("created_at", now)
                put("attempts", 0)
                put("next_attempt_at", 0)
            }
            db.insertWithOnConflict("event_queue", null, values, SQLiteDatabase.CONFLICT_IGNORE) != -1L
        } catch (t: Throwable) {
            ArionLogger.w("Failed to enqueue event: ${t.javaClass.simpleName}")
            false
        }
    }

    @Synchronized
    fun peekBatch(limit: Int, now: Long = System.currentTimeMillis()): List<QueuedEvent> {
        val result = ArrayList<QueuedEvent>()
        try {
            helper.readableDatabase.rawQuery(
                "SELECT id, event_id, payload, attempts FROM event_queue WHERE next_attempt_at <= ? ORDER BY id ASC LIMIT ?",
                arrayOf(now.toString(), limit.coerceAtLeast(1).toString()),
            ).use { cursor ->
                while (cursor.moveToNext()) {
                    result.add(QueuedEvent(cursor.getLong(0), cursor.getString(1), cursor.getString(2), cursor.getInt(3)))
                }
            }
        } catch (t: Throwable) {
            ArionLogger.w("Failed to read event queue: ${t.javaClass.simpleName}")
        }
        return result
    }

    @Synchronized
    fun remove(ids: List<Long>) {
        if (ids.isEmpty()) return
        try {
            val placeholders = ids.joinToString(",") { "?" }
            helper.writableDatabase.execSQL(
                "DELETE FROM event_queue WHERE id IN ($placeholders)",
                ids.map { it.toString() }.toTypedArray(),
            )
        } catch (t: Throwable) {
            ArionLogger.w("Failed to remove queued events: ${t.javaClass.simpleName}")
        }
    }

    @Synchronized
    fun markFailed(events: List<QueuedEvent>, now: Long = System.currentTimeMillis(), retryAfterSeconds: Long? = null) {
        if (events.isEmpty()) return
        try {
            val db = helper.writableDatabase
            events.forEach { event ->
                val nextAttempts = event.attempts + 1
                val backoff = ArionBackoff.delayMillis(nextAttempts)
                val retryAfterMs = (retryAfterSeconds ?: 0L).coerceAtLeast(0L) * 1000L
                val delay = maxOf(backoff, retryAfterMs)
                val values = ContentValues().apply {
                    put("attempts", nextAttempts)
                    put("next_attempt_at", now + delay)
                }
                db.update("event_queue", values, "id = ?", arrayOf(event.id.toString()))
            }
        } catch (t: Throwable) {
            ArionLogger.w("Failed to reschedule events: ${t.javaClass.simpleName}")
        }
    }

    @Synchronized
    fun count(): Int {
        return try {
            helper.readableDatabase.rawQuery("SELECT COUNT(*) FROM event_queue", null).use { c ->
                if (c.moveToFirst()) c.getInt(0) else 0
            }
        } catch (t: Throwable) {
            0
        }
    }

    /** Keep the queue bounded to the newest [maxSize] pending events. */
    @Synchronized
    fun trim(maxSize: Int) {
        if (maxSize <= 0) return
        try {
            helper.writableDatabase.execSQL(
                "DELETE FROM event_queue WHERE id NOT IN (SELECT id FROM event_queue ORDER BY id DESC LIMIT ?)",
                arrayOf(maxSize.toString()),
            )
        } catch (t: Throwable) {
            ArionLogger.w("Failed to trim event queue: ${t.javaClass.simpleName}")
        }
    }

    @Synchronized
    fun clear() {
        runCatching { helper.writableDatabase.delete("event_queue", null, null) }
    }

    // ───────────────────────────── Dynamic record queue ─────────────────────────────

    @Synchronized
    fun enqueueRecord(
        recordUid: String,
        schemaName: String,
        payload: String,
        now: Long = System.currentTimeMillis(),
    ): Boolean {
        return try {
            val db = helper.writableDatabase
            val values = ContentValues().apply {
                put("record_uid", recordUid)
                put("schema_name", schemaName)
                put("payload", payload)
                put("created_at", now)
                put("attempts", 0)
                put("next_attempt_at", 0)
            }
            db.insertWithOnConflict("record_queue", null, values, SQLiteDatabase.CONFLICT_IGNORE) != -1L
        } catch (t: Throwable) {
            ArionLogger.w("Failed to enqueue record: ${t.javaClass.simpleName}")
            false
        }
    }

    @Synchronized
    fun peekRecordBatch(limit: Int, now: Long = System.currentTimeMillis()): List<QueuedRecord> {
        val result = ArrayList<QueuedRecord>()
        try {
            helper.readableDatabase.rawQuery(
                "SELECT id, record_uid, schema_name, payload, attempts FROM record_queue WHERE next_attempt_at <= ? ORDER BY id ASC LIMIT ?",
                arrayOf(now.toString(), limit.coerceAtLeast(1).toString()),
            ).use { cursor ->
                while (cursor.moveToNext()) {
                    result.add(
                        QueuedRecord(
                            cursor.getLong(0),
                            cursor.getString(1),
                            cursor.getString(2),
                            cursor.getString(3),
                            cursor.getInt(4),
                        )
                    )
                }
            }
        } catch (t: Throwable) {
            ArionLogger.w("Failed to read record queue: ${t.javaClass.simpleName}")
        }
        return result
    }

    @Synchronized
    fun removeRecords(ids: List<Long>) {
        if (ids.isEmpty()) return
        try {
            val placeholders = ids.joinToString(",") { "?" }
            helper.writableDatabase.execSQL(
                "DELETE FROM record_queue WHERE id IN ($placeholders)",
                ids.map { it.toString() }.toTypedArray(),
            )
        } catch (t: Throwable) {
            ArionLogger.w("Failed to remove queued records: ${t.javaClass.simpleName}")
        }
    }

    @Synchronized
    fun markRecordsFailed(records: List<QueuedRecord>, now: Long = System.currentTimeMillis(), retryAfterSeconds: Long? = null) {
        if (records.isEmpty()) return
        try {
            val db = helper.writableDatabase
            records.forEach { record ->
                val nextAttempts = record.attempts + 1
                val backoff = ArionBackoff.delayMillis(nextAttempts)
                val retryAfterMs = (retryAfterSeconds ?: 0L).coerceAtLeast(0L) * 1000L
                val delay = maxOf(backoff, retryAfterMs)
                val values = ContentValues().apply {
                    put("attempts", nextAttempts)
                    put("next_attempt_at", now + delay)
                }
                db.update("record_queue", values, "id = ?", arrayOf(record.id.toString()))
            }
        } catch (t: Throwable) {
            ArionLogger.w("Failed to reschedule records: ${t.javaClass.simpleName}")
        }
    }

    @Synchronized
    fun recordCount(): Int {
        return try {
            helper.readableDatabase.rawQuery("SELECT COUNT(*) FROM record_queue", null).use { c ->
                if (c.moveToFirst()) c.getInt(0) else 0
            }
        } catch (t: Throwable) {
            0
        }
    }

    /** Keep the queue bounded to the newest [maxSize] pending records. */
    @Synchronized
    fun trimRecords(maxSize: Int) {
        if (maxSize <= 0) return
        try {
            helper.writableDatabase.execSQL(
                "DELETE FROM record_queue WHERE id NOT IN (SELECT id FROM record_queue ORDER BY id DESC LIMIT ?)",
                arrayOf(maxSize.toString()),
            )
        } catch (t: Throwable) {
            ArionLogger.w("Failed to trim record queue: ${t.javaClass.simpleName}")
        }
    }
}
