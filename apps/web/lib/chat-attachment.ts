const chatImageTypes = new Set(["image/jpeg", "image/png", "image/webp"]);
const extensions: Record<string, string> = { jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp" };

export const chatImageAccept = "image/jpeg,image/png,image/webp";

export function chatImageType(file: { name: string; type: string }) {
  if (chatImageTypes.has(file.type)) return file.type;
  const extension = file.name.toLowerCase().split(".").pop() ?? "";
  return extensions[extension] ?? "";
}

export function chatDropDecision(files: { name: string; type: string; size: number }[]) {
  let rejected = false;
  for (const file of files) {
    if (file.size <= 0) continue;
    if (chatImageType(file)) return "attach" as const;
    rejected = true;
  }
  return rejected ? "reject" as const : "ignore" as const;
}
