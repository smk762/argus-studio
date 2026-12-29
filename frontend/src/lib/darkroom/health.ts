import type { Health } from "@/lib/darkroomApi";

export const BACKENDS: { key: keyof Health["backends"]; label: string; note: string }[] = [
  { key: "singguard", label: "SingGuard", note: "Darkroom never runs unguarded; Generate waits for this." },
  { key: "comfyui", label: "ComfyUI", note: "Renders the image." },
  { key: "nudenet", label: "NudeNet", note: "Exposure score. Without it SFW generation is refused." },
  { key: "ollama", label: "Ollama", note: "Optional prompt expansion. Never a guard." },
  { key: "age", label: "Age check", note: "MiVOLO estimate from detected faces, when the extra is installed." },
];
