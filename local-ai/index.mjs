import { getLlama, LlamaChatSession, LlamaGrammar } from 'node-llama-cpp'
import { resolve } from 'node:path'

export async function loadModel() {
  const llama = await getLlama({ gpu: false, build: 'never' })
  const model = await llama.loadModel({ modelPath: resolve('data/qwen.gguf') })
  const context = await model.createContext({ contextSize: 1024, threads: 3 })
  const sequence = context.getSequence()
  const grammar = new LlamaGrammar(llama, { grammar: 'root ::= [0-9]' })
  let queue = Promise.resolve()
  return function generate(prompt, lines) {
    const task = queue.then(async () => {
      const systemPrompt = lines
        ? 'You are a concise cricket commentator. Write one accurate line.'
        : 'You are a classifier. Respond with one digit only.'
      const session = new LlamaChatSession({ contextSequence: sequence, systemPrompt })
      try {
        if (lines) {
          const grammar = new LlamaGrammar(llama, {
            grammar: 'root ::= ' + lines.map((line) => JSON.stringify(line)).join(' | '),
          })
          return await session.prompt(prompt, { grammar, maxTokens: 48, temperature: 0.85 })
        }
        return await session.prompt(prompt, { grammar, maxTokens: 1, temperature: 0 })
      } finally {
        session.dispose()
      }
    })
    queue = task.catch(() => {})
    return task
  }
}
