import { mkdirSync, writeFileSync } from 'fs'
import { join } from 'path'

// REVIEW-002C Issue 3B: portable test output directory.
// Vaikimisi `<repo>/.test-output/` (gitignore'itud), üleroritav
// DW_OUTPUT_DIR keskkonnamuutujaga. Töötab Windows'il ja Linux'il.
// Kataloog luuakse automaatselt.

export function testOutputDir(): string {
  return process.env.DW_OUTPUT_DIR || join(process.cwd(), '.test-output')
}

/** Kirjutab JSON tulemuse test-väljundi kataloogi. Tagastab faili tee. */
export function writeTestOutput(filename: string, data: unknown): string {
  const dir = testOutputDir()
  mkdirSync(dir, { recursive: true })
  const p = join(dir, filename)
  writeFileSync(p, JSON.stringify(data, null, 2))
  return p
}
