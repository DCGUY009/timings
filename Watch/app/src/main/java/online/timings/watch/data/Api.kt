package online.timings.watch.data

import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json
import online.timings.watch.BuildConfig
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL
import java.net.URLEncoder
import java.time.ZoneId

/** `status` 0 means the server could not be reached. */
class ApiError(message: String, val status: Int) : Exception(message) {
    /** Worth trying again later */
    val isTransient get() = status == 0 || status == 408 || status == 429 || status >= 500
}

@Serializable
data class Account(
    val userId: String,
    val email: String,
    val accessToken: String,
    val refreshToken: String,
    val expiresAtMs: Long,
)

@Serializable
data class SessionBody(
    val id: String,
    val routineId: String?,
    val routineName: String,
    val timestamp: String,
    val completedAt: String,
    val durationMinutes: Int,
    val completionRate: Int,
)

@Serializable
data class Bootstrap(
    val routines: List<Routine>,
    val history: List<PastSession> = emptyList(),
    val historyTotals: Totals? = null,
) {
    @Serializable data class PastSession(val createdAt: String? = null)
    @Serializable data class Totals(val latestRun: DayRun? = null)
}

val json = Json {
    ignoreUnknownKeys = true
    coerceInputValues = true
}

/** Talks to Supabase for signing in and recordings, and to the Timings API for everything else. */
class Api(private val loadAccount: () -> Account?, private val saveAccount: (Account?) -> Unit) {
    /** Two refreshes at once would use the same one-time token, which signs the person out. */
    private val refreshing = Mutex()

    /** A session the website started for this watch with email and password. */
    suspend fun signInWithRefreshToken(refreshToken: String) =
        signIn("refresh_token", mapOf("refresh_token" to refreshToken))

    suspend fun signInWithCode(code: String, verifier: String) =
        signIn("pkce", mapOf("auth_code" to code, "code_verifier" to verifier))

    /** Starts signing in with a code; returns what the person types on the website. */
    suspend fun createPairing(challenge: String): String =
        json.decodeFromString<Pairing>(open("", mapOf("challenge" to challenge))).code

    suspend fun claimPairing(verifier: String): Claim = json.decodeFromString(open("/claim", mapOf("verifier" to verifier)))

    @Serializable
    private data class Pairing(val code: String)

    /** `status` is "waiting", "approved" or "expired" */
    @Serializable
    data class Claim(val status: String, val authCode: String? = null, val refreshToken: String? = null)

    private suspend fun open(path: String, body: Map<String, String>) =
        send("POST", "${BuildConfig.API_URL}/v1/watch/pairings$path", token = null, json.encodeToString(body)).decodeToString()

    /** Ends this watch's session only; the website stays signed in. */
    suspend fun signOut() {
        val token = loadAccount()?.accessToken
        saveAccount(null)
        if (token != null) runCatching { send("POST", "$AUTH/logout?scope=local", token) }
    }

    suspend fun bootstrap(): Bootstrap {
        val tz = URLEncoder.encode(ZoneId.systemDefault().id, "UTF-8")
        return json.decodeFromString(authed("GET", "${BuildConfig.API_URL}/v1/bootstrap?tz=$tz").decodeToString())
    }

    suspend fun logSession(session: SessionBody) {
        authed("POST", "${BuildConfig.API_URL}/v1/sessions", json.encodeToString(session))
    }

    suspend fun recording(path: String): ByteArray =
        authed("GET", "${BuildConfig.SUPABASE_URL}/storage/v1/object/authenticated/step-audio/$path")

    // -----------------------------------------------------------------------

    @Serializable
    private data class Tokens(
        @SerialName("access_token") val accessToken: String,
        @SerialName("refresh_token") val refreshToken: String,
        @SerialName("expires_in") val expiresIn: Long,
        val user: User,
    ) {
        @Serializable data class User(val id: String, val email: String? = null)

        fun toAccount() = Account(user.id, user.email.orEmpty(), accessToken, refreshToken, System.currentTimeMillis() + expiresIn * 1000)
    }

    private suspend fun signIn(grant: String, body: Map<String, String>) = saveAccount(requestTokens(grant, body))

    private suspend fun requestTokens(grant: String, body: Map<String, String>): Account {
        val reply = send("POST", "$AUTH/token?grant_type=$grant", token = null, json.encodeToString(body))
        return json.decodeFromString<Tokens>(reply.decodeToString()).toAccount()
    }

    /** A usable token. [rejected] is one the server just refused. */
    private suspend fun accessToken(rejected: String? = null): String = refreshing.withLock {
        val account = loadAccount() ?: throw ApiError("Please sign in again", 401)
        val fresh = account.expiresAtMs - System.currentTimeMillis() > 60_000
        if (fresh && account.accessToken != rejected) return account.accessToken
        val renewed = try {
            requestTokens("refresh_token", mapOf("refresh_token" to account.refreshToken))
        } catch (e: ApiError) {
            if (e.isTransient) throw e
            saveAccount(null)
            throw ApiError("Your session has expired. Please sign in again.", 401)
        }
        // Signed out while waiting: stay signed out
        if (loadAccount()?.userId != account.userId) throw ApiError("Please sign in again", 401)
        saveAccount(renewed)
        renewed.accessToken
    }

    private suspend fun authed(method: String, url: String, body: String? = null): ByteArray {
        val token = accessToken()
        return try {
            send(method, url, token, body)
        } catch (e: ApiError) {
            if (e.status != 401) throw e
            send(method, url, accessToken(rejected = token), body)
        }
    }

    private suspend fun send(method: String, url: String, token: String?, body: String? = null): ByteArray =
        withContext(Dispatchers.IO) {
            try {
                val c = URL(url).openConnection() as HttpURLConnection
                try {
                    c.requestMethod = method
                    c.connectTimeout = 15_000
                    c.readTimeout = 20_000
                    // The key is for Supabase; the Timings API does not look at it.
                    if (url.startsWith(BuildConfig.SUPABASE_URL)) c.setRequestProperty("apikey", BuildConfig.SUPABASE_KEY)
                    if (token != null) c.setRequestProperty("Authorization", "Bearer $token")
                    if (body != null) {
                        c.doOutput = true
                        c.setRequestProperty("Content-Type", "application/json")
                        c.outputStream.use { it.write(body.encodeToByteArray()) }
                    }
                    val status = c.responseCode
                    if (status in 200..299) c.inputStream.use { it.readBytes() }
                    else throw ApiError(errorMessage(status, c.errorStream?.use { it.readBytes().decodeToString() }), status)
                } finally {
                    c.disconnect()
                }
            } catch (_: IOException) {
                throw ApiError("No connection. Check the watch's Wi-Fi or Bluetooth.", 0)
            }
        }

    /** The API answers {"error":{"message"}}, Supabase {"msg"} or {"error_description"}. */
    @Serializable
    private data class Failure(val error: Detail? = null) {
        @Serializable data class Detail(val message: String? = null)
    }

    @Serializable
    private data class AuthFailure(val msg: String? = null, @SerialName("error_description") val description: String? = null)

    private fun errorMessage(status: Int, body: String?): String {
        val text = body.orEmpty()
        return runCatching { json.decodeFromString<Failure>(text).error?.message }.getOrNull()
            ?: runCatching { json.decodeFromString<AuthFailure>(text).let { it.msg ?: it.description } }.getOrNull()
            ?: "Something went wrong ($status). Please try again."
    }

    companion object {
        const val AUTH = "${BuildConfig.SUPABASE_URL}/auth/v1"
    }
}
