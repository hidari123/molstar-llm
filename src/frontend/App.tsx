import React, { useEffect, useRef, useState, useCallback } from 'react';
import { PluginContext } from 'molstar/lib/mol-plugin/context';
import { PluginConfig } from 'molstar/lib/mol-plugin/config';
import { DefaultPluginSpec } from 'molstar/lib/mol-plugin/spec';
import { MmcifProvider, PdbProvider } from 'molstar/lib/mol-plugin-state/formats/trajectory';
import { MolStarController } from './molstar-controller';
import type { ExecResult, MolStarState } from '../shared/types';

export default function App() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const pluginRef = useRef<PluginContext | null>(null);
  const controllerRef = useRef<MolStarController | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [ready, setReady] = useState(false);
  const [status, setStatus] = useState<string>('');
  const [chatInput, setChatInput] = useState('');
  const [chatLog, setChatLog] = useState<{ role: string; content: string }[]>([]);

  // Set up client-side API handler: intercept fetch('/api/exec'), fetch('/api/state'), fetch('/api/screenshot')
  // so they go directly to the MolStarController in the browser, not to the Vite server
  useEffect(() => {
    const origFetch = window.fetch;
    window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;

      // Only intercept our API routes
      if (url.startsWith('/api/exec') || url.endsWith('/api/exec')) {
        const body = init?.body ? JSON.parse(init.body as string) : {};
        const ctrl = controllerRef.current;
        if (!ctrl) {
          return new Response(JSON.stringify({ success: false, results: [], error: 'Mol* not initialized yet' }), {
            status: 200, headers: { 'Content-Type': 'application/json' },
          });
        }
        const result = await ctrl.exec(body.spec);
        return new Response(JSON.stringify(result), {
          status: 200, headers: { 'Content-Type': 'application/json' },
        });
      }

      if (url.startsWith('/api/state') || url.endsWith('/api/state')) {
        const ctrl = controllerRef.current;
        if (!ctrl) {
          return new Response(JSON.stringify({
            structures: [], camera: { position: [0,0,0], target: [0,0,0], up: [0,1,0], mode: 'perspective' },
            canvas: { backgroundColor: '#FCFBF9' },
          }), { status: 200, headers: { 'Content-Type': 'application/json' } });
        }
        const state = ctrl.getState();
        return new Response(JSON.stringify(state), {
          status: 200, headers: { 'Content-Type': 'application/json' },
        });
      }

      if (url.startsWith('/api/screenshot') || url.endsWith('/api/screenshot')) {
        const ctrl = controllerRef.current;
        if (!ctrl) {
          return new Response(JSON.stringify({ error: 'Mol* not initialized yet' }), {
            status: 500, headers: { 'Content-Type': 'application/json' },
          });
        }
        try {
          const shot = await ctrl.getScreenshot();
          return new Response(JSON.stringify(shot), {
            status: 200, headers: { 'Content-Type': 'application/json' },
          });
        } catch (e) {
          return new Response(JSON.stringify({ error: (e as Error).message }), {
            status: 500, headers: { 'Content-Type': 'application/json' },
          });
        }
      }

      // All other requests go through normal fetch
      return origFetch(input, init);
    };

    return () => { window.fetch = origFetch; };
  }, []);

  // Initialize Mol*
  useEffect(() => {
    if (!canvasRef.current || !containerRef.current) return;

    const init = async () => {
      try {
        const spec = DefaultPluginSpec();
        spec.config = [
          [PluginConfig.General.InitialRadius, 10],
          [PluginConfig.General.Transparency, 'wboit'],
        ];
        spec.customFormats = [
          ['mmcif', MmcifProvider],
          ['cif', MmcifProvider],
          ['pdb', PdbProvider],
        ];

        const plugin = new PluginContext(spec);
        await plugin.init();
        await plugin.initViewerAsync(canvasRef.current!, containerRef.current!);

        pluginRef.current = plugin;
        controllerRef.current = new MolStarController(plugin);
        setReady(true);
        setStatus('Mol* initialized');
      } catch (e) {
        setStatus(`Init error: ${(e as Error).message}`);
        console.error(e);
      }
    };

    init();

    return () => {
      pluginRef.current?.dispose();
    };
  }, []);

  const execSpec = useCallback(async (spec: string) => {
    if (!controllerRef.current) return null;
    return controllerRef.current.exec(spec);
  }, []);

  const getState = useCallback(async (): Promise<MolStarState | null> => {
    if (!controllerRef.current) return null;
    return controllerRef.current.getState();
  }, []);

  const getScreenshot = useCallback(async () => {
    if (!controllerRef.current) return null;
    return controllerRef.current.getScreenshot();
  }, []);

  const sendChat = useCallback(async () => {
    if (!chatInput.trim()) return;
    const userMsg = chatInput.trim();
    setChatLog(prev => [...prev, { role: 'user', content: userMsg }]);
    setChatInput('');
    setStatus('Thinking...');

    try {
      // Multi-round: LLM returns tool calls, browser executes them, sends results back
      let history: any[] = [];
      let userContent = userMsg;
      const maxRounds = 5;

      for (let round = 0; round < maxRounds; round++) {
        const resp = await fetch('/api/chat', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ message: userContent, history }),
        });
        const data = await resp.json();

        if (data.error) {
          setChatLog(prev => [...prev, { role: 'assistant', content: `Error: ${data.error}` }]);
          setStatus('');
          return;
        }

        // If no tool calls, we're done — show the reply
        if (!data.toolCalls || data.toolCalls.length === 0) {
          if (data.reply) {
            setChatLog(prev => [...prev, { role: 'assistant', content: data.reply }]);
          }
          setStatus('');
          return;
        }

        // Execute tool calls locally (browser has Mol* access)
        const toolResults: any[] = [];
        for (const tc of data.toolCalls) {
          const { name, arguments: argsStr } = tc.function;
          let args: any;
          try { args = JSON.parse(argsStr); } catch { args = {}; }

          let resultStr: string;
          try {
            const ctrl = controllerRef.current;
            if (!ctrl) {
              resultStr = JSON.stringify({ success: false, error: 'Mol* not initialized' });
            } else {
              switch (name) {
                case 'exec_molstar_operation': {
                  const result = await ctrl.exec(args.spec);
                  resultStr = JSON.stringify(result);
                  break;
                }
                case 'get_molstar_state': {
                  const state = ctrl.getState();
                  resultStr = JSON.stringify(state);
                  break;
                }
                case 'screenshot_molstar': {
                  const shot = await ctrl.getScreenshot();
                  resultStr = `Screenshot taken (${shot.width}x${shot.height}).`;
                  break;
                }
                default:
                  resultStr = `Unknown tool: ${name}`;
              }
            }
          } catch (e) {
            resultStr = `Error: ${(e as Error).message}`;
          }

          toolResults.push({
            role: 'tool',
            content: resultStr,
            tool_call_id: tc.id,
          });
        }

        // Update history for next round: assistant message + tool results
        history = [...data.messages, ...toolResults];
        // For next round, use empty message (the history contains everything)
        userContent = '';
      }

      setStatus('Max tool calls reached.');
    } catch (e) {
      setStatus(`Chat error: ${(e as Error).message}`);
    }
  }, [chatInput]);

  const loadDemo = useCallback(async () => {
    setStatus('Loading 1CBS...');
    try {
      const loadSpec = JSON.stringify({
        operations: [
          { action: 'load_structure', source: { type: 'pdb', id: '1cbs' }, preset: 'polymer-and-ligand' }
        ]
      });
      const result = await execSpec(loadSpec);
      if (!result?.success) {
        setStatus(`Load error: ${result?.error || JSON.stringify(result?.results)}`);
        return;
      }
      setStatus('Loaded 1CBS ✓');
    } catch (e) {
      setStatus(`Load error: ${(e as Error).message}`);
    }
  }, [execSpec]);

  const colorChainA = useCallback(async () => {
    setStatus('Coloring chain A...');
    try {
      const state = await getState();
      if (!state || state.structures.length === 0) {
        setStatus('No structure loaded. Click "Load 1CBS" first.');
        return;
      }
      const spec = JSON.stringify({
        operations: [{ action: 'color', selection: 'chain A', color: 'red' }]
      });
      const result = await execSpec(spec);
      setStatus(result?.success ? 'Colored chain A red ✓' : `Error: ${result?.error || JSON.stringify(result?.results)}`);
    } catch (e) {
      setStatus(`Color error: ${(e as Error).message}`);
    }
  }, [execSpec, getState]);

  return (
    <div style={{ display: 'flex', height: '100vh', width: '100vw' }}>
      <div ref={containerRef} style={{ flex: 1, position: 'relative' }}>
        <canvas ref={canvasRef} style={{ position: 'absolute', inset: 0 }} />
        {!ready && <div style={{ position: 'absolute', top: '50%', left: '50%', transform: 'translate(-50%, -50%)' }}>Loading Mol*...</div>}
      </div>

      <div style={{ width: 380, borderLeft: '1px solid #ccc', display: 'flex', flexDirection: 'column', padding: 12 }}>
        <h3>Mol* LLM Controller</h3>
        <div style={{ fontSize: 12, color: '#666', marginBottom: 8 }}>{status}</div>

        <div style={{ display: 'flex', gap: 8, marginBottom: 12, flexWrap: 'wrap' }}>
          <button onClick={loadDemo} disabled={!ready}>Load 1CBS</button>
          <button onClick={colorChainA} disabled={!ready}>Color Chain A Red</button>
          <button onClick={async () => {
            const state = await getState();
            setStatus(JSON.stringify(state, null, 2));
          }} disabled={!ready}>Get State</button>
          <button onClick={async () => {
            const shot = await getScreenshot();
            if (shot) window.open(shot.image, '_blank');
          }} disabled={!ready}>Screenshot</button>
          <button onClick={() => fileInputRef.current?.click()} disabled={!ready}>Upload CIF/PDB</button>
          <input
            ref={fileInputRef}
            type="file"
            accept=".cif,.mmcif,.pdb,.bcif,.gro,.mol2,.sdf"
            style={{ display: 'none' }}
            onChange={async (e) => {
              const file = e.target.files?.[0];
              if (!file || !controllerRef.current) return;
              setStatus(`Loading ${file.name}...`);
              const result = await controllerRef.current.loadFromFile(file);
              setStatus(result.success ? `Loaded ${file.name} ✓` : `Load error: ${result.error}`);
              e.target.value = ''; // reset input
            }}
          />
        </div>

        <div style={{ flex: 1, overflow: 'auto', border: '1px solid #eee', padding: 8, marginBottom: 8 }}>
          {chatLog.map((msg, i) => (
            <div key={i} style={{ marginBottom: 6, textAlign: msg.role === 'user' ? 'right' : 'left' }}>
              <span style={{
                display: 'inline-block',
                padding: '4px 8px',
                borderRadius: 8,
                background: msg.role === 'user' ? '#007bff' : '#f0f0f0',
                color: msg.role === 'user' ? 'white' : 'black',
                fontSize: 13,
              }}>{msg.content}</span>
            </div>
          ))}
        </div>

        <div style={{ display: 'flex', gap: 4 }}>
          <input
            value={chatInput}
            onChange={e => setChatInput(e.target.value)}
            onKeyDown={e => e.key === 'Enter' && sendChat()}
            placeholder="Tell the LLM what to do..."
            style={{ flex: 1, padding: 6 }}
          />
          <button onClick={sendChat}>Send</button>
        </div>
      </div>
    </div>
  );
}
