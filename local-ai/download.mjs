import { createHash } from 'node:crypto'
import { createReadStream, createWriteStream, existsSync, mkdirSync, renameSync } from 'node:fs'
import { pipeline } from 'node:stream/promises'

const url = 'https://huggingface.co/Qwen/Qwen2.5-0.5B-Instruct-GGUF/resolve/main/qwen2.5-0.5b-instruct-q4_k_m.gguf'
const file = 'data/qwen.gguf'
const expected = '74a4da8c9fdbcd15bd1f6d01d621410d31c6fc00986f5eb687824e7b93d7a9db'
mkdirSync('data', { recursive: true })
const present = existsSync(file)
if (!present) {
  console.log('Downloading Qwen2.5 0.5B Instruct (491 MB)…')
  const response = await fetch(url)
  if (!response.ok) throw Error('Model download HTTP ' + response.status)
  await pipeline(response.body, createWriteStream(file + '.part'))
}
const hash = createHash('sha256')
for await (const chunk of createReadStream(present ? file : file + '.part')) hash.update(chunk)
if (hash.digest('hex') !== expected) throw Error('Qwen model checksum mismatch.')
if (!present) renameSync(file + '.part', file)
console.log('Local model verified.')
