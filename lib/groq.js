// Backup provider. Takes the same request as Gemini's Interactions API and
// returns the same shape, so the agents do not care who answered.
const URL = 'https://api.groq.com/openai/v1/chat/completions';
const ROOM = 22_000; // characters that fit the free tier's 8,000 tokens a minute

export const isGroq = (model) => model.startsWith('groq:');
export const startedOnGroq = (input) => Array.isArray(input) && input.some((s) => s.type === 'function_call' && s.id.startsWith('groq_'));
export const groqCanTake = (request) => !!process.env.GROQ_API_KEY && JSON.stringify(request).length < ROOM;

const textOf = (content) => content.map((c) => c.text ?? '').join('');

function toMessages({ system_instruction, input }) {
  const messages = [{ role: 'system', content: system_instruction }];
  if (typeof input === 'string') return [...messages, { role: 'user', content: input }];
  for (const step of input) {
    if (step.type === 'user_input') messages.push({ role: 'user', content: textOf(step.content) });
    if (step.type === 'function_result') messages.push({ role: 'tool', tool_call_id: step.call_id, content: textOf(step.result) });
    if (step.type === 'function_call') {
      const call = { id: step.id, type: 'function', function: { name: step.name, arguments: JSON.stringify(step.arguments) } };
      const last = messages.at(-1);
      if (last.tool_calls) last.tool_calls.push(call);
      else messages.push({ role: 'assistant', content: null, tool_calls: [call] });
    }
  }
  return messages;
}

export async function askGroq(model, request, signal) {
  // Structured output becomes one forced tool call, which every model supports.
  const schema = request.response_format?.schema;
  const tools = schema
    ? [{ type: 'function', function: { name: 'answer', description: 'Give the final answer.', parameters: schema } }]
    : request.tools.map(({ name, description, parameters }) => ({ type: 'function', function: { name, description, parameters } }));
  const res = await fetch(URL, {
    method: 'POST', signal,
    headers: { Authorization: `Bearer ${process.env.GROQ_API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ model: model.slice(5), messages: toMessages(request), tools, tool_choice: 'required', max_completion_tokens: 1800 }),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(body.error?.message ?? 'Groq error'), { status: res.status, headers: res.headers });
  const calls = body.choices?.[0]?.message?.tool_calls ?? [];
  if (schema) return { status: calls.length ? 'completed' : 'incomplete', output_text: calls[0]?.function.arguments };
  const steps = calls.map((c) => {
    let args = {};
    try { args = JSON.parse(c.function.arguments); } catch { /* the agent loop reports invalid arguments */ }
    return { type: 'function_call', id: `groq_${c.id}`, name: c.function.name, arguments: args };
  });
  return { status: 'requires_action', steps };
}
