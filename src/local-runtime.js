/* CommunityLoop local runtime.
   On claude.ai the page gets window.claude from the artifact platform. When you run the app
   yourself, this file stands in for it:
   - claude.use('sample')    -> AI through the local server (server.mjs), only when it has an API key
   - claude.use('dictation') -> voice input through the browser's Web Speech API, when available
   - anything else           -> null, so the app uses its local demo mode (data saved in this browser)
*/
(function () {
  if (window.claude) return;

  let aiStatus = null;
  function aiEnabled() {
    if (!aiStatus) {
      aiStatus = fetch('/api/status')
        .then((r) => (r.ok ? r.json() : { ai: false }))
        .then((s) => s.ai === true)
        .catch(() => false);
    }
    return aiStatus;
  }

  function toDataURL(img) {
    if (typeof img === 'string') return Promise.resolve(img);
    return new Promise((resolve, reject) => {
      const fr = new FileReader();
      fr.onload = () => resolve(fr.result);
      fr.onerror = () => reject(fr.error);
      fr.readAsDataURL(img);
    });
  }

  async function callAI(prompt, opts, wantJSON) {
    opts = opts || {};
    const images = await Promise.all((opts.images || []).map(toDataURL));
    const res = await fetch('/api/sample', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ prompt: String(prompt), images, modelTier: opts.modelTier || 'default', json: wantJSON }),
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) {
      const err = new Error(body.error || 'AI request failed');
      err.code = res.status === 429 ? 'rate_limited' : 'ai_error';
      throw err;
    }
    return body;
  }

  function makeSample() {
    const sample = async (input, opts) => ({ text: (await callAI(input, opts, false)).text || '' });
    sample.json = async (prompt, opts) => (await callAI(prompt, opts, true)).json;
    sample.limits = async () => ({ images: true });
    return sample;
  }

  function makeDictation() {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) return null;
    const handlers = { partial: [], final: [], state: [] };
    const emit = (kind, data) => handlers[kind].forEach((h) => { try { h(data); } catch (e) {} });
    let rec = null;
    return {
      onPartial: (h) => handlers.partial.push(h),
      onFinal: (h) => handlers.final.push(h),
      onState: (h) => handlers.state.push(h),
      start() {
        return new Promise((resolve, reject) => {
          rec = new SR();
          rec.lang = document.documentElement.lang || 'en-US';
          rec.interimResults = true;
          rec.continuous = false;
          rec.onstart = () => { emit('state', { state: 'listening' }); resolve(); };
          rec.onresult = (e) => {
            let interim = '';
            for (let i = e.resultIndex; i < e.results.length; i++) {
              const r = e.results[i];
              if (r.isFinal) emit('final', { text: r[0].transcript.trim() });
              else interim += r[0].transcript;
            }
            if (interim) emit('partial', { text: interim });
          };
          rec.onerror = (e) => {
            const err = new Error(e.error || 'speech error');
            if (e.error === 'not-allowed' || e.error === 'service-not-allowed') err.code = 'not_granted';
            reject(err);
          };
          rec.onend = () => emit('state', { state: 'idle' });
          rec.start();
        });
      },
      stop() { if (rec) rec.stop(); return Promise.resolve(); },
    };
  }

  window.claude = {
    local: true,
    use: async (name) => {
      if (name === 'sample') return (await aiEnabled()) ? makeSample() : null;
      if (name === 'dictation') return makeDictation();
      return null;
    },
  };
})();
