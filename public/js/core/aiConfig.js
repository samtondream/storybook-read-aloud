/**
 * Shared World LLM provider catalog (shared between Node.js backend and Web UI).
 */

export const AI_PROVIDERS = {
  auto: {
    id: 'auto',
    label: '自动优选 (服务端已配模型)',
    shortLabel: '自动优选',
    defaultModel: '',
    models: [],
    envKey: '',
    defaultBaseUrl: ''
  },
  gemini: {
    id: 'gemini',
    label: 'Google Gemini',
    shortLabel: 'Gemini',
    defaultModel: 'gemini-3.8-flash',
    models: ['gemini-3.8-flash', 'gemini-4-argon', 'gemini-4-neon', 'gemini-4-hydrogen'],
    envKey: 'GEMINI_API_KEY',
    defaultBaseUrl: ''
  },
  openai: {
    id: 'openai',
    label: 'OpenAI GPT',
    shortLabel: 'OpenAI',
    defaultModel: 'gpt-4.1-mini',
    models: ['gpt-4.1-mini', 'gpt-4.1', 'gpt-4o', 'gpt-4o-mini'],
    envKey: 'OPENAI_API_KEY',
    defaultBaseUrl: 'https://api.openai.com/v1'
  },
  anthropic: {
    id: 'anthropic',
    label: 'Anthropic Claude',
    shortLabel: 'Claude',
    defaultModel: 'claude-sonnet-4-20250514',
    models: ['claude-sonnet-4-20250514', 'claude-3-7-sonnet-latest', 'claude-3-5-haiku-latest'],
    envKey: 'ANTHROPIC_API_KEY',
    defaultBaseUrl: ''
  },
  deepseek: {
    id: 'deepseek',
    label: 'DeepSeek 深度求索',
    shortLabel: 'DeepSeek',
    defaultModel: 'deepseek-chat',
    models: ['deepseek-chat', 'deepseek-reasoner'],
    envKey: 'DEEPSEEK_API_KEY',
    defaultBaseUrl: 'https://api.deepseek.com/v1'
  },
  openrouter: {
    id: 'openrouter',
    label: 'OpenRouter 多模型聚合',
    shortLabel: 'OpenRouter',
    defaultModel: 'google/gemini-2.5-flash',
    models: [
      'google/gemini-2.5-flash',
      'anthropic/claude-sonnet-4',
      'openai/gpt-4.1-mini',
      'deepseek/deepseek-chat'
    ],
    envKey: 'OPENROUTER_API_KEY',
    defaultBaseUrl: 'https://openrouter.ai/api/v1'
  },
  custom: {
    id: 'custom',
    label: '自定义 OpenAI 兼容接口',
    shortLabel: '自定义接口',
    defaultModel: 'gpt-4.1-mini',
    models: [],
    envKey: 'CUSTOM_AI_API_KEY',
    defaultBaseUrl: ''
  }
};

export const AUTO_PROVIDER_PRIORITY = ['gemini', 'openai', 'anthropic', 'deepseek', 'openrouter', 'custom'];

/**
 * Sanitize requested provider & model against catalog.
 * @param {string} [provider]
 * @param {string} [model]
 */
export function resolveProviderSelection(provider = 'auto', model = '') {
  const safeProvider = AI_PROVIDERS[provider] ? provider : 'auto';
  const meta = AI_PROVIDERS[safeProvider];
  const cleanModel = String(model || '').trim().slice(0, 100);
  return {
    provider: safeProvider,
    model: cleanModel || meta.defaultModel || ''
  };
}

export function listProviderMetadata() {
  return Object.values(AI_PROVIDERS).map((p) => ({
    id: p.id,
    label: p.label,
    shortLabel: p.shortLabel,
    defaultModel: p.defaultModel,
    models: [...p.models],
    defaultBaseUrl: p.defaultBaseUrl
  }));
}
