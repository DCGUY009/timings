package online.timings.watch.data

import android.content.Context
import androidx.core.content.edit
import androidx.work.BackoffPolicy
import androidx.work.Constraints
import androidx.work.CoroutineWorker
import androidx.work.ExistingWorkPolicy
import androidx.work.NetworkType
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.WorkerParameters
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import kotlinx.serialization.Serializable
import online.timings.watch.BuildConfig
import online.timings.watch.TimingsApp
import java.io.File
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import java.time.ZonedDateTime
import java.util.UUID
import java.util.concurrent.TimeUnit

data class AppData(
    /** Null when signed out */
    val email: String? = null,
    val routines: List<Routine> = emptyList(),
    val progress: Progress = Progress(),
    val syncing: Boolean = false,
    val syncError: String? = null,
    /** Sessions still waiting for a connection */
    val unsent: Int = 0,
)

/**
 * The person's routines and sessions. Everything is kept on the watch, so
 * routines run without a connection and sessions are sent once there is one.
 */
class Repository(private val context: Context) {
    /** What the server last told us, for [userId] */
    @Serializable
    private data class Synced(
        val userId: String,
        val routines: List<Routine>,
        val days: Set<String>,
        /** The newest [KEPT_SESSIONS], newest first */
        val sessions: List<PastSession> = emptyList(),
        val totals: Totals = Totals(),
    )

    @Serializable
    private data class Unsent(val userId: String, val session: SessionBody)

    private companion object {
        /** More than enough for this week, the latest sessions and which routines come first */
        const val KEPT_SESSIONS = 100
    }

    private val prefs = context.getSharedPreferences("timings", Context.MODE_PRIVATE)
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Default)
    private val api = Api(::account, ::saveAccount)
    private val builtIn: List<Routine> =
        json.decodeFromString(context.assets.open("routines.json").use { it.readBytes().decodeToString() })
    private val syncLock = Mutex()
    private val sendLock = Mutex()
    private val voiceDir = File(context.filesDir, "voice")

    private val _data = MutableStateFlow(AppData())
    val data = _data.asStateFlow()

    val canSignIn = BuildConfig.SUPABASE_URL.isNotEmpty() && BuildConfig.SUPABASE_KEY.isNotEmpty()

    init {
        refresh()
    }

    // ---- what is stored on the watch ----------------------------------------

    private inline fun <reified T> read(key: String): T? =
        prefs.getString(key, null)?.let { runCatching { json.decodeFromString<T>(it) }.getOrNull() }

    private inline fun <reified T> write(key: String, value: T?) = prefs.edit(commit = true) {
        if (value == null) remove(key) else putString(key, json.encodeToString(value))
    }

    private fun account(): Account? = read("account")

    private fun saveAccount(account: Account?) {
        write("account", account)
        refresh()
    }

    private fun synced(): Synced? = account()?.let { a -> read<Synced>("synced")?.takeIf { it.userId == a.userId } }

    private fun unsent(): List<Unsent> = read("unsent") ?: emptyList()

    /** Changes the waiting sessions; the lock keeps a send and a new session from losing one another. */
    @Synchronized
    private fun updateUnsent(change: (List<Unsent>) -> List<Unsent>) = write("unsent", change(unsent()))

    private fun mine() = account()?.let { a -> unsent().filter { it.userId == a.userId } }.orEmpty()

    /** Works out [data] again from what is stored. */
    fun refresh() {
        val account = account()
        val synced = synced()
        // One the server has, but whose answer never reached us, is still waiting here: do not count it twice.
        val known = synced?.sessions.orEmpty().map { it.id }.toSet()
        val waiting = mine().map { it.session.toPast() }.filter { it.id !in known }
        val zone = ZoneId.systemDefault()
        val days = synced?.days.orEmpty().map(LocalDate::parse).toSet() +
            practiceDays(waiting.mapNotNull { it.createdAt }, null, zone)
        _data.update {
            it.copy(
                email = account?.email,
                routines = allRoutines(synced?.routines.orEmpty(), builtIn),
                progress = progress(synced?.sessions.orEmpty(), synced?.totals ?: Totals(), waiting, days, LocalDate.now(zone), zone),
                syncError = if (account == null) null else it.syncError,
                unsent = waiting.size,
            )
        }
    }

    // ---- account --------------------------------------------------------------

    suspend fun signInWithCode(code: String, verifier: String) {
        api.signInWithCode(code, verifier)
        sync()
    }

    /**
     * Signs in with a code typed on the website: [show] gets the code, then this
     * waits until the person has signed in there. Cancel to give up.
     */
    suspend fun signInWithWebsite(show: (String) -> Unit) {
        val secret = Secret()
        show(api.createPairing(secret.challenge))
        while (true) {
            delay(3_000)
            val claim = try {
                api.claimPairing(secret.verifier)
            } catch (e: ApiError) {
                if (e.isTransient) continue else throw e
            }
            when (claim.status) {
                "approved" -> {
                    val refreshToken = claim.refreshToken
                    if (refreshToken == null) return signInWithCode(checkNotNull(claim.authCode), secret.verifier)
                    api.signInWithRefreshToken(refreshToken)
                    return sync()
                }
                "expired" -> throw ApiError("The code has expired. Please try again.", 410)
            }
        }
    }

    /** Sessions not sent yet are kept for when the same person signs in again. */
    fun signOut() {
        scope.launch {
            api.signOut()
            write<Synced>("synced", null)
            voiceDir.deleteRecursively()
            refresh()
        }
    }

    // ---- syncing ----------------------------------------------------------------

    fun sync() {
        if (account() == null || !syncLock.tryLock()) return
        _data.update { it.copy(syncing = true, syncError = null) }
        scope.launch {
            var error: String? = null
            try {
                sendWaiting()
                val account = account() ?: return@launch
                val reply = api.bootstrap()
                val zone = ZoneId.systemDefault()
                val days = practiceDays(reply.history.mapNotNull { it.createdAt }, reply.historyTotals?.latestRun, zone)
                if (account()?.userId == account.userId) {
                    val totals = reply.historyTotals ?: totalsOf(reply.history, zone)
                    write(
                        "synced",
                        Synced(account.userId, reply.routines, days.map { it.toString() }.toSet(), reply.history.take(KEPT_SESSIONS), totals),
                    )
                }
            } catch (e: CancellationException) {
                throw e
            } catch (e: ApiError) {
                error = e.message
            } catch (_: Exception) {
                error = "Could not read your routines. Please try again."
            } finally {
                syncLock.unlock()
                refresh()
                _data.update { it.copy(syncing = false, syncError = error) }
            }
            if (error == null) keepRecordings()
        }
    }

    /** Call when a routine ends. Returns false when signed out: there is nowhere to save it. */
    fun completeSession(routine: Routine, minutes: Int, completionRate: Int): Boolean {
        val account = account() ?: return false
        val now = ZonedDateTime.now()
        val session = SessionBody(
            id = UUID.randomUUID().toString(),
            routineId = routine.savedId,
            routineName = routine.name,
            timestamp = sessionDisplayTime(now),
            completedAt = Instant.now().truncatedTo(java.time.temporal.ChronoUnit.MILLIS).toString(),
            durationMinutes = minutes,
            completionRate = completionRate,
        )
        updateUnsent { it + Unsent(account.userId, session) }
        refresh()
        SendWorker.enqueue(context)
        return true
    }

    /** Sends the waiting sessions. Throws if one has to wait longer. */
    suspend fun sendWaiting() = sendLock.withLock {
        for (item in mine()) {
            try {
                api.logSession(item.session)
            } catch (e: ApiError) {
                // Refused for good: trying again would never work. (401: kept until the person signs in.)
                if (e.isTransient || e.status == 401) throw e
            }
            // The server ignores an id it already has, so sending twice is harmless.
            synced()?.takeIf { s -> s.sessions.none { it.id == item.session.id } }?.let { s ->
                val day = practiceDays(listOf(item.session.completedAt), null, ZoneId.systemDefault()).map { it.toString() }
                val totals = s.totals.copy(sessions = s.totals.sessions + 1, minutes = s.totals.minutes + item.session.durationMinutes)
                val sessions = (listOf(item.session.toPast()) + s.sessions).take(KEPT_SESSIONS)
                write("synced", s.copy(days = s.days + day, sessions = sessions, totals = totals))
            }
            updateUnsent { list -> list.filter { it.session.id != item.session.id } }
        }
        refresh()
    }

    // ---- voice recordings -----------------------------------------------------

    private fun voiceFile(path: String) = File(voiceDir, path.replace('/', '_'))

    /** The recording of each voice step that has one, by step id. Downloads what is missing. */
    suspend fun recordings(routine: Routine): Map<String, File> = withContext(Dispatchers.IO) {
        routine.steps.mapNotNull { step ->
            val path = step.audioPath?.takeIf { step.format == StepFormat.Voice } ?: return@mapNotNull null
            val file = voiceFile(path)
            if (!file.exists()) {
                try {
                    val bytes = api.recording(path)
                    voiceDir.mkdirs()
                    val part = File.createTempFile("part", null, voiceDir)
                    part.writeBytes(bytes)
                    part.renameTo(file)
                } catch (_: ApiError) {
                    return@mapNotNull null
                } catch (_: java.io.IOException) {
                    return@mapNotNull null // the watch is full
                }
            }
            step.id to file
        }.toMap()
    }

    /** Downloads every recording ahead of time and drops the ones no longer used. */
    private suspend fun keepRecordings() {
        val routines = data.value.routines
        routines.forEach { recordings(it) }
        val used = routines.flatMap { it.steps }.mapNotNull { it.audioPath }.map(::voiceFile).toSet()
        voiceDir.listFiles()?.filter { it !in used }?.forEach { it.delete() }
    }
}

/** Sends finished sessions as soon as the watch is online, even if the app was closed. */
class SendWorker(context: Context, params: WorkerParameters) : CoroutineWorker(context, params) {
    override suspend fun doWork(): Result = try {
        (applicationContext as TimingsApp).repository.sendWaiting()
        Result.success()
    } catch (e: ApiError) {
        if (e.isTransient) Result.retry() else Result.failure()
    }

    companion object {
        fun enqueue(context: Context) {
            val work = OneTimeWorkRequestBuilder<SendWorker>()
                .setConstraints(Constraints(requiredNetworkType = NetworkType.CONNECTED))
                .setBackoffCriteria(BackoffPolicy.EXPONENTIAL, 30, TimeUnit.SECONDS)
                .build()
            WorkManager.getInstance(context).enqueueUniqueWork("send-sessions", ExistingWorkPolicy.APPEND_OR_REPLACE, work)
        }
    }
}
