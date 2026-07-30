// Main backend server

import express from 'express';
import cors from 'cors';
import { CONFIG } from './config.js';
import { execRouter } from './routes/exec.js';
import { stateRouter } from './routes/state.js';
import { screenshotRouter } from './routes/screenshot.js';
import { callLLM, type ChatMessage, type ToolCall } from './llm/client.js';

const app = express();
app.use(cors());
app.use(express.json({ limit: '10mb' }));

// API routes
app.use('/api/exec', execRouter());
app.use('/api/state', stateRouter());
app.use('/api/screenshot', screenshotRouter());

// Chat endpoint: LLM with tool calling
// Returns tool calls to the browser for execution (browser has the Mol* instance)
app.post('/api/chat', async (req, res) => {
  const { message, history } = req.body;
  if (!message && !(history && Array.isArray(history) && history.length > 0)) {
    res.status(400).json({ error: 'message or history is required' });
    return;
  }

  try {
    let messages: ChatMessage[] = [];

    if (history && Array.isArray(history) && history.length > 0) {
      // Continuation: use history directly
      messages = history as ChatMessage[];
    } else {
      // First round: start with user message
      messages = [{ role: 'user', content: message }];
    }

    const llmResp = await callLLM(messages);
    const msg = llmResp.message;

    // Add assistant message
    messages.push(msg);

    // If no tool calls, return the text reply
    if (!msg.tool_calls || msg.tool_calls.length === 0) {
      res.json({ reply: msg.content || 'Done.', toolCalls: null, messages: messages });
      return;
    }

    // Return tool calls for browser to execute
    res.json({
      reply: msg.content || '',
      toolCalls: msg.tool_calls,
      messages: messages,
    });
  } catch (e) {
    res.status(500).json({ error: (e as Error).message });
  }
});

app.listen(CONFIG.PORT, () => {
  console.log(`Backend running on http://localhost:${CONFIG.PORT}`);
  console.log(`LLM: ${CONFIG.LLM_BASE_URL} (model: ${CONFIG.LLM_MODEL})`);
});
