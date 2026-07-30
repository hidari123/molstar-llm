// LLM client: OpenAI-compatible API for local model

import { CONFIG } from '../config.js';
import { SYSTEM_PROMPT } from './prompt.js';
import { ALL_TOOLS } from './tool-def.js';

export interface ChatMessage {
  role: 'system' | 'user' | 'assistant' | 'tool';
  content: string;
  tool_call_id?: string;
  tool_calls?: ToolCall[];
}

export interface ToolCall {
  id: string;
  type: 'function';
  function: { name: string; arguments: string };
}

export interface LLMResponse {
  message: ChatMessage;
  finish_reason: string;
}

export async function callLLM(messages: ChatMessage[]): Promise<LLMResponse> {
  const systemMessage: ChatMessage = { role: 'system', content: SYSTEM_PROMPT };

  const resp = await fetch(`${CONFIG.LLM_BASE_URL}/chat/completions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${CONFIG.LLM_API_KEY}`,
    },
    body: JSON.stringify({
      model: CONFIG.LLM_MODEL,
      messages: [systemMessage, ...messages],
      tools: ALL_TOOLS,
      tool_choice: 'auto',
      temperature: 0.1,
      max_tokens: 4096,
    }),
  });

  if (!resp.ok) {
    throw new Error(`LLM API error ${resp.status}: ${await resp.text()}`);
  }

  const data = await resp.json();
  const choice = data.choices[0];

  return {
    message: choice.message,
    finish_reason: choice.finish_reason,
  };
}
