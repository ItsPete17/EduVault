import { extractDocument, ExtractionLimits } from './extraction';

// This process receives one file path and numeric parser budgets, not API
// configuration, user/session credentials, prompts, or historical context.
globalThis.fetch = async () => { throw new Error('External fetching is disabled in extraction'); };
process.once('message', async (message: { path: string; extension: string; limits: ExtractionLimits }) => {
  try {
    const result = await extractDocument(message.path,message.extension,message.limits);
    process.send?.({ ok: true, result }, () => process.disconnect());
  } catch { process.send?.({ ok: false }, () => process.disconnect()); }
});
