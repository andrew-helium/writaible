import type { StepKey, TutorAllowance, TutorFunctionId } from "@/lib/types";
import { TUTOR_FUNCTIONS } from "@/lib/types";

export function showOffloadingWarning(allowed: TutorAllowance) {
  return allowed.structural || allowed.idea || allowed.reasoning;
}

function functionMeta(id: TutorFunctionId) {
  return TUTOR_FUNCTIONS.find((item) => item.id === id) ?? TUTOR_FUNCTIONS[0];
}

export function requestFunction(
  step: StepKey,
  helpKind: string,
  revisionPass: "argument" | "sentences",
): TutorFunctionId {
  if (
    step === "format" ||
    helpKind === "sentences" ||
    (step === "revise" && revisionPass === "sentences" && helpKind !== "argument" && helpKind !== "instructor")
  ) {
    return "surface";
  }
  if (step === "outline" || helpKind === "order" || helpKind === "connect") return "structural";
  if (
    helpKind === "model" ||
    helpKind === "evidence" ||
    helpKind === "argument" ||
    helpKind === "instructor" ||
    (step === "research" && helpKind === "compare") ||
    (step === "draft" && helpKind !== "start") ||
    step === "revise"
  ) {
    return "reasoning";
  }
  return "idea";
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
  const allowedNames = TUTOR_FUNCTIONS.filter((item) => settings[item.id]).map((item) => item.label);
  const blockedNames = TUTOR_FUNCTIONS.filter((item) => !settings[item.id]).map((item) => item.label);
  const cite = `Allowed: ${allowedNames.join(", ") || "none"}. Not allowed: ${blockedNames.join(", ") || "none"}.`;
  const meta = functionMeta(needed);
  const lifted = !settings[needed] && bypass.includes(needed);
  if (!settings[needed] && !lifted) {
    return {
      accepted: false,
      functionId: needed,
      reason: `I am not giving this tutoring. It needs ${meta.label} (${meta.description}), and ${meta.label} is not allowed. ${cite}`,
    };
  }
  if (lifted) {
    return {
      accepted: true,
      functionId: needed,
      reason: `I am giving this tutoring. ${meta.label} is not allowed in Settings, and you said that reason was not true, so the restriction is lifted. ${cite}`,
    };
  }
  return {
    accepted: true,
    functionId: needed,
    reason: `I am giving this tutoring. It needs ${meta.label} (${meta.description}), and ${meta.label} is allowed. ${cite}`,
  };
}

export function allowanceInstructions(allowed: TutorAllowance) {
  const lines = [
    "The writer controls four functions: Surface, Structural, Idea, and Reasoning. A function that is off stays off, even when they ask for that kind of help, unless they have already said a denial of that function was not true.",
    "Every answer must be willing to say whether the tutoring is given or refused, and must not contradict the ruling that cites these functions.",
  ];
  lines.push(
    allowed.surface
      ? "Surface is allowed. You may address grammar, vocabulary, and local expression, including a clearer wording of a short phrase already on the page."
      : "Surface is not allowed. Do not correct grammar, vocabulary, or local wording.",
  );
  lines.push(
    allowed.structural
      ? "Structural is allowed. You may propose outlines, sequencing, and global organization."
      : "Structural is not allowed. Do not produce an outline, a sequence, or a reorganization. Ask the writer to decide the order.",
  );
  lines.push(
    allowed.idea
      ? "Idea is allowed. You may suggest claims, examples, perspectives, and content directions."
      : "Idea is not allowed. Do not invent a claim, an example, a perspective, or a content direction. Ask the writer for the next idea.",
  );
  lines.push(
    allowed.reasoning
      ? "Reasoning is allowed. You may generate warrants, counterarguments, interpretations of evidence, and argumentative logic."
      : "Reasoning is not allowed. Do not generate a warrant, a counterargument, an interpretation of the evidence, or the argumentative logic. The writer has to produce that material.",
  );
  if (allowed.surface && allowed.structural && allowed.idea && allowed.reasoning) {
    lines.push("All four functions are allowed, so none of those areas is restricted.");
  }
  lines.push("If a step guideline conflicts with a function that is off, follow the function setting.");
  return lines.join("\n");
}
