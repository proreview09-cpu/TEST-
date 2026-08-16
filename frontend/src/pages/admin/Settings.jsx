import { useState, useEffect } from 'react';
import api from '../../services/api';
import toast from 'react-hot-toast';
import { TONES, LANGUAGES } from '../../constants';

const POPULAR_PROVIDERS = [
  {
    value: 'openai',
    label: 'OpenAI (ChatGPT)',
    models: ['gpt-4o-mini', 'gpt-4o', 'gpt-3.5-turbo'],
    baseUrl: 'https://api.openai.com/v1',
  },
  {
    value: 'anthropic',
    label: 'Anthropic (Claude)',
    models: ['claude-3-5-sonnet-20241022', 'claude-3-opus-20240229'],
    baseUrl: 'https://api.anthropic.com',
  },
  {
    value: 'google',
    label: 'Google (Gemini)',
    models: ['gemini-1.5-flash', 'gemini-1.5-pro', 'gemini-2.0-flash', 'gemini-2.0-flash-exp'],
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai/',
  },
  {
    value: 'deepseek',
    label: 'DeepSeek',
    models: ['deepseek-chat', 'deepseek-coder'],
    baseUrl: 'https://api.deepseek.com/v1',
  },
  {
    value: 'openrouter',
    label: 'OpenRouter',
    models: ['google/gemini-2.0-flash-exp', 'deepseek/deepseek-chat', 'meta-llama/llama-3-8b-instruct:free'],
    baseUrl: 'https://openrouter.ai/api/v1',
  },
];

export default function Settings() {
  const [form, setForm] = useState({
    openaiApiKey: '',
    defaultTone: 'friendly',
    defaultLanguage: 'english',
    aiProviders: [],
    defaultPrompt: '',
  });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [showKey, setShowKey] = useState(false);
  const [generatingDefaultPrompt, setGeneratingDefaultPrompt] = useState(false);

  useEffect(() => {
    api.get('/admin/settings')
      .then(({ data }) => {
        const base = {
          openaiApiKey: data.openaiApiKey || '',
          defaultTone: data.defaultTone || 'friendly',
          defaultLanguage: data.defaultLanguage || 'english',
          aiProviders: data.aiProviders || [],
          defaultPrompt: data.defaultPrompt || '',
        };
        if (!base.aiProviders.length && data.openaiApiKey) {
          const openaiPreset = POPULAR_PROVIDERS.find((p) => p.value === 'openai');
          base.aiProviders = [{
            provider: openaiPreset.label,
            apiKey: data.openaiApiKey,
            model: openaiPreset.models[0],
            baseUrl: openaiPreset.baseUrl,
            priority: 1,
            enabled: true,
          }];
        }
        setForm(base);
      })
      .catch(() => toast.error('Failed to load settings'))
      .finally(() => setLoading(false));
  }, []);

  const toggleProvider = (idx, field) => {
    setForm((prev) => {
      const updated = [...prev.aiProviders];
      updated[idx] = { ...updated[idx], [field]: !updated[idx][field] };
      return { ...prev, aiProviders: updated };
    });
  };

  const updateProvider = (idx, field, value) => {
    setForm((prev) => {
      const updated = [...prev.aiProviders];
      updated[idx] = { ...updated[idx], [field]: value };
      return { ...prev, aiProviders: updated };
    });
  };

  const addProvider = () => {
    const openaiPreset = POPULAR_PROVIDERS.find((p) => p.value === 'openai');
    const next = {
      provider: openaiPreset.label,
      apiKey: '',
      model: openaiPreset.models[0],
      baseUrl: openaiPreset.baseUrl,
      priority: form.aiProviders.length + 1,
      enabled: true,
    };
    setForm({ ...form, aiProviders: [...form.aiProviders, next] });
  };

  const removeProvider = (idx) => {
    const updated = form.aiProviders.filter((_, i) => i !== idx);
    setForm({ ...form, aiProviders: updated });
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      await api.put('/admin/settings', form);
      toast.success('Settings saved');
    } catch {
      toast.error('Failed to save settings');
    } finally {
      setSaving(false);
    }
  };

  const handleGenerateDefaultPrompt = async () => {
    setGeneratingDefaultPrompt(true);
    try {
      const { data } = await api.post('/admin/categories/generate-prompt', {
        generic: true,
        tone: form.defaultTone,
        language: form.defaultLanguage,
      });
      setForm((prev) => ({ ...prev, defaultPrompt: data.prompt }));
      toast.success('Default prompt generated');
    } catch {
      toast.error('Failed to generate default prompt');
    } finally {
      setGeneratingDefaultPrompt(false);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="animate-spin h-8 w-8 border-4 border-purple-600 border-t-transparent rounded-full" />
      </div>
    );
  }

  return (
    <div className="max-w-3xl">
      <h2 className="text-2xl font-bold mb-6">Settings</h2>

      <div className="bg-white rounded-lg shadow p-6 space-y-8">
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">ChatGPT (OpenAI) API Key</label>
          <div className="flex gap-2">
            <input
              type={showKey ? 'text' : 'password'}
              value={form.openaiApiKey}
              onChange={(e) => setForm({ ...form, openaiApiKey: e.target.value })}
              className="flex-1 px-3 py-2 border rounded-lg focus:ring-2 focus:ring-purple-500 outline-none"
              placeholder="sk-..."
            />
            <button type="button" onClick={() => setShowKey(!showKey)}
              className="px-3 py-2 border border-gray-300 rounded-lg text-sm hover:bg-gray-50">
              {showKey ? 'Hide' : 'Show'}
            </button>
          </div>
          <p className="text-xs text-gray-400 mt-1">
            Legacy single-key field. For full multi-provider control use the AI Providers section below.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Default Review Tone</label>
            <select value={form.defaultTone} onChange={(e) => setForm({ ...form, defaultTone: e.target.value })}
              className="w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-purple-500 outline-none bg-white">
              {TONES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
            </select>
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Default Review Language</label>
            <select value={form.defaultLanguage} onChange={(e) => setForm({ ...form, defaultLanguage: e.target.value })}
              className="w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-purple-500 outline-none bg-white">
              {LANGUAGES.map((l) => <option key={l.value} value={l.value}>{l.label}</option>)}
            </select>
          </div>
        </div>

        <div>
          <div className="flex items-center justify-between mb-3">
            <label className="block text-sm font-medium text-gray-700">AI Providers (fallback order by priority)</label>
            <button type="button" onClick={addProvider}
              className="px-3 py-1 bg-purple-600 text-white text-sm rounded-lg hover:bg-purple-700">
              + Add Provider
            </button>
          </div>
          {form.aiProviders.length === 0 ? (
            <p className="text-sm text-gray-400">No providers configured. Add one or enter a legacy key above.</p>
          ) : (
            <div className="space-y-4">
              {form.aiProviders.map((p, i) => (
                  <div key={i} className="border rounded-lg p-4 space-y-3">
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-medium text-gray-600 mb-1">Provider &amp; Model</label>
                        <select
                          value={p.provider && p.model ? JSON.stringify([p.provider, p.model]) : ''}
                          onChange={(e) => {
                            if (!e.target.value) return;
                            const [provLabel, model] = JSON.parse(e.target.value);
                            const preset = POPULAR_PROVIDERS.find((x) => x.label === provLabel);
                            setForm((prev) => {
                              const updated = [...prev.aiProviders];
                              updated[i] = {
                                ...updated[i],
                                provider: provLabel,
                                model: model,
                                ...(preset ? { baseUrl: preset.baseUrl } : {}),
                              };
                              return { ...prev, aiProviders: updated };
                            });
                          }}
                          className="w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-purple-500 outline-none text-sm bg-white"
                        >
                          <option value="">Select provider &amp; model</option>
                          {POPULAR_PROVIDERS.map((pr) => (
                            <optgroup key={pr.value} label={pr.label}>
                              {pr.models.map((m) => (
                                <option key={m} value={JSON.stringify([pr.label, m])}>{m}</option>
                              ))}
                            </optgroup>
                          ))}
                        </select>
                      </div>
                      <div className="md:col-span-2">
                        <label className="block text-xs font-medium text-gray-600 mb-1">API Key</label>
                        <input type="password" value={p.apiKey || ''}
                          onChange={(e) => updateProvider(i, 'apiKey', e.target.value)}
                          className="w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-purple-500 outline-none text-sm font-mono"
                          placeholder="Paste your API key here" />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-gray-600 mb-1">Base URL (optional)</label>
                        <input type="url" value={p.baseUrl || ''}
                          onChange={(e) => updateProvider(i, 'baseUrl', e.target.value)}
                          className="w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-purple-500 outline-none text-sm" />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-gray-600 mb-1">Priority</label>
                      <input type="number" value={p.priority || i + 1} min={1}
                        onChange={(e) => updateProvider(i, 'priority', parseInt(e.target.value, 10) || i + 1)}
                        className="w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-purple-500 outline-none text-sm" />
                    </div>
                  </div>
                  <div className="flex items-center justify-between">
                    <label className="flex items-center gap-2 text-sm text-gray-600">
                      <input type="checkbox" checked={p.enabled !== false}
                        onChange={() => toggleProvider(i, 'enabled')} />
                      Enabled
                    </label>
                    <button type="button" onClick={() => removeProvider(i)}
                      className="text-sm text-red-600 hover:text-red-800">Remove</button>
                  </div>
                </div>
              ))}
            </div>
          )}
          <p className="text-xs text-gray-400 mt-2">Providers are tried in order of priority. Lower numbers run first.</p>
        </div>

        <div>
          <div className="flex items-center justify-between mb-1">
            <label className="block text-sm font-medium text-gray-700">Default Review Prompt</label>
            <button
              type="button"
              onClick={handleGenerateDefaultPrompt}
              disabled={generatingDefaultPrompt}
              className="px-3 py-1 text-xs bg-purple-600 text-white rounded-lg hover:bg-purple-700 disabled:opacity-50 transition-colors"
            >
              {generatingDefaultPrompt ? 'Generating...' : 'Generate with AI'}
            </button>
          </div>
          <textarea
            rows={6}
            value={form.defaultPrompt}
            onChange={(e) => setForm({ ...form, defaultPrompt: e.target.value })}
            className="w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-purple-500 outline-none text-sm font-mono"
            placeholder="Write a default prompt for all review generation. Use [SHOP_NAME] where the shop name should appear." />
          <p className="text-xs text-gray-400 mt-1">
            Default prompt applied to all shops unless a shop has its own prompt. Use [SHOP_NAME] as a placeholder.
          </p>
        </div>

        <button onClick={handleSave} disabled={saving}
          className="w-full md:w-auto px-6 py-2 bg-purple-600 text-white rounded-lg font-semibold hover:bg-purple-700 disabled:opacity-50">
          {saving ? 'Saving...' : 'Save Settings'}
        </button>
      </div>
    </div>
  );
}
