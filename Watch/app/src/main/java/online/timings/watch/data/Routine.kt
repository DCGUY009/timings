package online.timings.watch.data

import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import kotlinx.serialization.Transient

/** The same shapes as Frontend/src/types.ts, as the API sends them. */

@Serializable
enum class Cue {
    @SerialName("single-chime") Single,
    @SerialName("double-chime") Double,
    @SerialName("silent") Silent,
}

@Serializable
enum class StepType {
    @SerialName("work") Work,
    @SerialName("rest") Rest,
    @SerialName("interval") Interval,
    @SerialName("flow") Flow,
}

@Serializable
enum class StepFormat {
    @SerialName("duration") Duration,
    @SerialName("reps") Reps,
    @SerialName("audio-loop") Voice,
}

@Serializable
data class Step(
    val id: String,
    val name: String,
    val description: String = "",
    /** Seconds. For reps: the rest between sets. For voice: the length of one loop. */
    val duration: Double = 0.0,
    val cue: Cue = Cue.Single,
    val type: StepType = StepType.Work,
    @SerialName("stepFormat") val format: StepFormat = StepFormat.Duration,
    val sets: Int = 1,
    val reps: Int = 0,
    val repPace: Double = 3.0,
    val audioPath: String? = null,
) {
    /** Reps in a set, or loops of a recording */
    val repCount get() = if (reps > 0) reps else if (format == StepFormat.Voice) 21 else 12
    val setCount get() = maxOf(1, sets)
    val paceSeconds get() = if (repPace > 0) repPace else 3.0
}

@Serializable
data class ChecklistItem(val id: String, val label: String)

@Serializable
data class Routine(
    val id: String,
    val name: String,
    val description: String = "",
    val steps: List<Step>,
    val checklist: List<ChecklistItem> = emptyList(),
    val templateId: String? = null,
    /** The person's own row in the database. A built-in routine may have none. */
    @Transient val savedId: String? = null,
)

/**
 * Every routine the person can run: their own first, then the built-in ones.
 * A saved copy of a built-in routine only adds recordings; its steps always
 * come from the app. Same rules as Frontend/src/data/templates.ts.
 */
fun allRoutines(saved: List<Routine>, builtIn: List<Routine>): List<Routine> {
    val builtInIds = builtIn.map { it.id }.toSet()
    val own = saved.filter { it.templateId !in builtInIds && it.id !in builtInIds }
    return own.map { it.copy(savedId = it.id) } + builtIn.map { template ->
        val copy = saved.find { it.templateId == template.id } ?: saved.find { it.id == template.id }
        template.copy(
            savedId = copy?.id,
            steps = template.steps.map { step ->
                val mine = copy?.steps?.find { it.id == step.id } ?: return@map step
                val isVoice = step.format == StepFormat.Voice
                step.copy(
                    duration = if (isVoice && mine.duration > 0) mine.duration else step.duration,
                    audioPath = mine.audioPath,
                )
            },
        )
    }
}
