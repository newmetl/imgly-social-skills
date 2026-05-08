export type PollinationsSpec = { prompt: string; width: number; height: number };

export function buildPollinationsUrl(s: PollinationsSpec): string {
  const encoded = encodeURIComponent(s.prompt);
  return `https://image.pollinations.ai/prompt/${encoded}?width=${s.width}&height=${s.height}&nologo=true&model=flux`;
}
