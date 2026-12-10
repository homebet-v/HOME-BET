export const supportHeader = "x-homebet-support-id";
export const supportCookie = "hb-support";
export const supportMinutes = 15;
export const supportIdPattern = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/;
export const supportTokenPattern = /^[0-9a-f]{64}$/;

export function supportPath(id: string) {
  return `/soporte/${id}`;
}

export function parseSupportPath(path: string) {
  const [root, area, id, ...rest] = path.split("/");
  if (root !== "" || area !== "soporte" || !supportIdPattern.test(id ?? "")) return null;
  return { id, innerPath: "/" + rest.join("/") };
}

export function portalPath(path: string, base?: string) {
  if (!base) return path;
  return path === "/" ? base : base + path;
}
