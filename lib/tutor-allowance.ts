import type { StepKey, TutorAllowance, TutorFunctionId } from "@/lib/types";
import { HELP_CHIPS, TUTOR_FUNCTIONS } from "@/lib/types";

export function showOffloadingWarning(allowed: TutorAllowance) {
  return allowed.structural || allowed.idea || allowed.reasoning;
}

function functionMeta(id: TutorFunctionId) {
  return TUTOR_FUNCTIONS.find((item) => item.id === id) ?? TUTOR_FUNCTIONS[0];
}

export function requestFunction(step: StepKey, helpKind: string): TutorFunctionId {
  if (step === "format" || helpKind === "sentences") return "surface";
  if (step === "outline" || helpKind === "order" || helpKind === "connect") return "structural";
  if (
    helpKind === "model" ||
    helpKind === "evidence" ||
    helpKind === "argument" ||
    (step === "research" && helpKind === "compare") ||
    (step === "draft" && helpKind !== "start") ||
    step === "revise"
  ) {
    return "reasoning";
  }
  return "idea";
}

/**
 * The title of a reply the tutor did not answer. It names the help that was asked for, the way an
 * answered reply would, and does not announce the refusal.
 */
export function unansweredTitle(step: StepKey, helpKind: string) {
  return HELP_CHIPS[step].find((chip) => chip.id === helpKind)?.label ?? "Your question";
}

export function effectiveAllowance(settings: TutorAllowance, bypass: TutorFunctionId[]): TutorAllowance {
  return {
    surface: settings.surface || bypass.includes("surface"),
    structural: settings.structural || bypass.includes("structural"),
    idea: settings.idea || bypass.includes("idea"),
    reasoning: settings.reasoning || bypass.includes("reasoning"),
  };
}

export function tutorDecision(settings: TutorAllowance, bypass: TutorFunctionId[], needed: TutorFunctionId) {
  // A function the writer lifted is listed on its own, so the answer is not read as still restricted.
  const names = (keep: (id: TutorFunctionId) => boolean) =>
    TUTOR_FUNCTIONS.filter((item) => keep(item.id)).map((item) => item.label).join(", ");
  const liftedNames = names((id) => !settings[id] && bypass.includes(id));
  const cite = [
    `Allowed: ${names((id) => settings[id]) || "none"}.`,
    liftedNames ? `Lifted by you: ${liftedNames}.` : "",
    `Not allowed: ${names((id) => !settings[id] && !bypass.includes(id)) || "none"}.`,
  ]
    .filter(Boolean)
    .join(" ");
  const meta = functionMeta(needed);
  // The labels are plural ("Surface suggestions"), and the description reads on inside a sentence.
  const needs = `It needs ${meta.label} (${meta.description.charAt(0).toLowerCase()}${meta.description.slice(1)})`;
  const lifted = !settings[needed] && bypass.includes(needed);
  if (!settings[needed] && !lifted) {
    return {
      accepted: false,
      functionId: needed,
      reason: `I am not allowed to answer this question. ${needs}, and ${meta.label} are not allowed. ${cite}`,
    };
  }
  if (lifted) {
    return {
      accepted: true,
      functionId: needed,
      reason: `Yes, I am allowed to answer this question. ${meta.label} are switched off in Settings, but you chose to see the answer anyway, so the restriction is lifted and I may give them. ${cite}`,
    };
  }
  return {
    accepted: true,
    functionId: needed,
    reason: `Yes, I am allowed to answer this question. ${needs}, and ${meta.label} are allowed. ${cite}`,
  };
}

export function allowanceInstructions(allowed: TutorAllowance) {
  const lines = [
    "The writer controls four functions: Surface suggestions, Structural suggestions, Idea suggestions, and Reasoning suggestions. Use those names when you mention one. A function that is off stays off, even when they ask for that kind of help, unless they have already chosen to see an answer anyway, which lifts it.",
    "Every answer must be willing to say whether the question is answered or not, and must not contradict the ruling that cites these functions.",
  ];
  lines.push(
    allowed.surface
      ? "Surface suggestions are allowed. You may address grammar, vocabulary, and local expression, including a clearer wording of a short phrase already on the page."
      : "Surface suggestions are not allowed. Do not correct grammar, vocabulary, or local wording.",
  );
  lines.push(
    allowed.structural
      ? "Structural suggestions are allowed. You may propose outlines, sequencing, and global organization."
      : "Structural suggestions are not allowed. Do not produce an outline, a sequence, or a reorganization. Ask the writer to decide the order.",
  );
  lines.push(
    allowed.idea
      ? "Idea suggestions are allowed. You may suggest claims, examples, perspectives, and content directions."
      : "Idea suggestions are not allowed. Do not invent a claim, an example, a perspective, or a content direction. Ask the writer for the next idea.",
  );
  lines.push(
    allowed.reasoning
      ? "Reasoning suggestions are allowed. You may generate warrants, counterarguments, interpretations of evidence, and argumentative logic."
      : "Reasoning suggestions are not allowed. Do not generate a warrant, a counterargument, an interpretation of the evidence, or the argumentative logic. The writer has to produce that material.",
  );
  if (allowed.surface && allowed.structural && allowed.idea && allowed.reasoning) {
    lines.push("All four functions are allowed, so none of those areas is restricted.");
  }
  lines.push("If a step guideline conflicts with a function that is off, follow the function setting.");
  return lines.join("\n");
}
