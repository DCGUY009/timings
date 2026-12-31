package online.timings.watch.data

import java.security.MessageDigest
import java.security.SecureRandom
import java.util.Base64

/**
 * The watch's half of signing in with a code. [verifier] never leaves the watch
 * until it collects the result; the server and the website only see [challenge].
 */
class Secret {
    val verifier: String = encode(ByteArray(32).also(SecureRandom()::nextBytes))
    val challenge: String = challengeFor(verifier)

    companion object {
        fun challengeFor(verifier: String) = encode(MessageDigest.getInstance("SHA-256").digest(verifier.encodeToByteArray()))

        private fun encode(bytes: ByteArray) = Base64.getUrlEncoder().withoutPadding().encodeToString(bytes)
    }
}
