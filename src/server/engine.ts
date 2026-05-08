import CreativeEngine from "@cesdk/node";

let cached: Awaited<ReturnType<typeof CreativeEngine.init>> | undefined;
let mutex: Promise<unknown> = Promise.resolve();

async function getEngine(licenseKey: string): Promise<NonNullable<typeof cached>> {
  if (!cached) {
    cached = await CreativeEngine.init({ license: licenseKey });
  }
  return cached;
}

export async function withEngine<T>(
  licenseKey: string,
  fn: (engine: NonNullable<typeof cached>) => Promise<T>,
): Promise<T> {
  const previous = mutex;
  let resolveNext!: () => void;
  mutex = new Promise<void>((r) => {
    resolveNext = r;
  });
  await previous;
  try {
    const engine = await getEngine(licenseKey);
    return await fn(engine);
  } finally {
    resolveNext();
  }
}

export async function disposeEngine(): Promise<void> {
  if (cached) {
    cached.dispose?.();
    cached = undefined;
  }
}
