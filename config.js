/** Reuse the running Host's schema package, including for a linked local bundle. */
import { createRequire } from 'node:module'
import { join } from 'node:path'

const localRequire = createRequire(import.meta.url)
let schemaPath
try {
  schemaPath = localRequire.resolve('@deepseek-ai/schemastery')
} catch (error) {
  if (error.code !== 'MODULE_NOT_FOUND' || !process.env.DSH_INSTALL_DIR) throw error
  const hostRequire = createRequire(join(process.env.DSH_INSTALL_DIR, 'package.json'))
  schemaPath = hostRequire.resolve('@deepseek-ai/schemastery')
}
const z = localRequire(schemaPath)

export const Config = z.object({
  onMissing: z.union(['placeholder', 'reject']).default('placeholder').volatile(),
})
