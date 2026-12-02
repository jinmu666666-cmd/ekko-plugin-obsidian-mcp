import { createAdapter } from './lib/adapter.mjs'

export async function apply(ctx) {
  const adapter = createAdapter(ctx)
  await adapter.init()
  return () => adapter.dispose()
}
