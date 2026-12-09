import { Check, Mic, Users } from 'lucide-react';
import { TONE_PRESETS, VOICE_OPTIONS } from '../data/presets';
import type { StudioMode, StudioSettings, TonePreset } from '../types/studio';

interface VoiceInspectorProps {
  settings: StudioSettings;
  onModeChange: (mode: StudioMode) => void;
  onVoiceChange: (field: 'singleVoice' | 'speakerAVoice' | 'speakerBVoice', voice: string) => void;
  onDeliveryStyleChange: (style: string) => void;
  onSelectPreset: (preset: TonePreset) => void;
}

export function VoiceInspector({
  settings,
  onModeChange,
  onVoiceChange,
  onDeliveryStyleChange,
  onSelectPreset,
}: VoiceInspectorProps) {
  const activeSingleInfo = VOICE_OPTIONS.find((v) => v.name === settings.singleVoice);
  const activeSpeakerAInfo = VOICE_OPTIONS.find((v) => v.name === settings.speakerAVoice);
  const activeSpeakerBInfo = VOICE_OPTIONS.find((v) => v.name === settings.speakerBVoice);

  return (
    <aside
      id="presets-section"
      className="w-full lg:w-[336px] xl:w-[356px] shrink-0 border-b lg:border-b-0 lg:border-r border-[#232C3B] bg-[#10151C]"
    >
      <div className="flex flex-col divide-y divide-[#232C3B]">
        {/* Section 1: Mode Toggle */}
        <section className="p-6">
          <div className="mb-3 flex items-baseline justify-between">
            <h2 className="font-display text-sm font-semibold text-[#E6EDF3]">
              Production Mode
            </h2>
            <span className="text-xs text-[#69778A]">
              {settings.mode === 'single' ? '1 voice' : '2 speakers'}
            </span>
          </div>

          <div
            role="tablist"
            aria-label="Production mode"
            className="grid grid-cols-2 gap-1 rounded-lg border border-[#232C3B] bg-[#090C10] p-1"
          >
            <button
              type="button"
              role="tab"
              aria-selected={settings.mode === 'single'}
              onClick={() => onModeChange('single')}
              className={`inline-flex items-center justify-center gap-1.5 rounded-md px-3 py-2 text-xs font-medium whitespace-nowrap transition-colors duration-150 ${
                settings.mode === 'single'
                  ? 'bg-[#171E28] text-[#2DD4BF]'
                  : 'text-[#98A6B8] hover:text-[#E6EDF3]'
              }`}
            >
              <Mic className="h-3.5 w-3.5 shrink-0" />
              <span>Single Narrator</span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={settings.mode === 'dialogue'}
              onClick={() => onModeChange('dialogue')}
              className={`inline-flex items-center justify-center gap-1.5 rounded-md px-3 py-2 text-xs font-medium whitespace-nowrap transition-colors duration-150 ${
                settings.mode === 'dialogue'
                  ? 'bg-[#171E28] text-[#2DD4BF]'
                  : 'text-[#98A6B8] hover:text-[#E6EDF3]'
              }`}
            >
              <Users className="h-3.5 w-3.5 shrink-0" />
              <span>Multi-Speaker</span>
            </button>
          </div>
        </section>

        {/* Section 2: Voice Selection */}
        <section className="p-6 space-y-4">
          <div className="flex items-baseline justify-between">
            <h2 className="font-display text-sm font-semibold text-[#E6EDF3]">
              {settings.mode === 'single' ? 'Narrator Voice' : 'Dialogue Cast'}
            </h2>
            <span className="text-xs text-[#69778A]">Gemini Studio Voices</span>
          </div>

          {settings.mode === 'single' ? (
            <div className="space-y-2">
              <label
                htmlFor="single-voice-select"
                className="block text-xs font-medium text-[#98A6B8]"
              >
                Primary Narrator
              </label>
              <select
                id="single-voice-select"
                value={settings.singleVoice}
                onChange={(e) => onVoiceChange('singleVoice', e.target.value)}
                className="w-full rounded-lg border border-[#232C3B] bg-[#171E28] px-3 py-2.5 text-sm text-[#E6EDF3] transition-colors hover:border-[#313D52] focus:border-[#2DD4BF] focus:outline-none"
              >
                {VOICE_OPTIONS.map((voice) => (
                  <option key={voice.name} value={voice.name} className="bg-[#10151C] text-[#E6EDF3]">
                    {voice.name} — {voice.register}
                  </option>
                ))}
              </select>
              {activeSingleInfo && (
                <p className="text-xs text-[#69778A]">
                  {activeSingleInfo.register} · {activeSingleInfo.character}
                </p>
              )}
            </div>
          ) : (
            <div className="space-y-4">
              <div className="space-y-1.5">
                <label
                  htmlFor="speaker-a-voice-select"
                  className="flex items-center justify-between text-xs font-medium text-[#98A6B8]"
                >
                  <span>Speaker A</span>
                  <span className="font-mono text-[11px] text-[#2DD4BF]">Speaker A:</span>
                </label>
                <select
                  id="speaker-a-voice-select"
                  value={settings.speakerAVoice}
                  onChange={(e) => onVoiceChange('speakerAVoice', e.target.value)}
                  className="w-full rounded-lg border border-[#232C3B] bg-[#171E28] px-3 py-2.5 text-sm text-[#E6EDF3] transition-colors hover:border-[#313D52] focus:border-[#2DD4BF] focus:outline-none"
                >
                  {VOICE_OPTIONS.map((voice) => (
                    <option key={voice.name} value={voice.name} className="bg-[#10151C] text-[#E6EDF3]">
                      {voice.name} — {voice.register}
                    </option>
                  ))}
                </select>
                {activeSpeakerAInfo && (
                  <p className="text-xs text-[#69778A]">{activeSpeakerAInfo.character}</p>
                )}
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="speaker-b-voice-select"
                  className="flex items-center justify-between text-xs font-medium text-[#98A6B8]"
                >
                  <span>Speaker B</span>
                  <span className="font-mono text-[11px] text-[#98A6B8]">Speaker B:</span>
                </label>
                <select
                  id="speaker-b-voice-select"
                  value={settings.speakerBVoice}
                  onChange={(e) => onVoiceChange('speakerBVoice', e.target.value)}
                  className="w-full rounded-lg border border-[#232C3B] bg-[#171E28] px-3 py-2.5 text-sm text-[#E6EDF3] transition-colors hover:border-[#313D52] focus:border-[#2DD4BF] focus:outline-none"
                >
                  {VOICE_OPTIONS.map((voice) => (
                    <option key={voice.name} value={voice.name} className="bg-[#10151C] text-[#E6EDF3]">
                      {voice.name} — {voice.register}
                    </option>
                  ))}
                </select>
                {activeSpeakerBInfo && (
                  <p className="text-xs text-[#69778A]">{activeSpeakerBInfo.character}</p>
                )}
              </div>

              <p className="text-xs leading-relaxed text-[#69778A]">
                Prefix dialogue lines with <span className="font-mono text-[#98A6B8]">Speaker A:</span> or{' '}
                <span className="font-mono text-[#98A6B8]">Speaker B:</span> in your script.
              </p>
            </div>
          )}
        </section>

        {/* Section 3: Custom Delivery Style */}
        <section className="p-6 space-y-2.5">
          <div className="flex items-baseline justify-between">
            <label
              htmlFor="delivery-style-input"
              className="font-display text-sm font-semibold text-[#E6EDF3]"
            >
              Delivery Style
            </label>
            <span className="text-xs text-[#69778A]">
              {settings.activePresetId === 'custom' ? 'Custom' : 'Preset active'}
            </span>
          </div>

          <textarea
            id="delivery-style-input"
            rows={3}
            value={settings.deliveryStyle}
            onChange={(e) => onDeliveryStyleChange(e.target.value)}
            placeholder="e.g., Calm documentary narrator with warm close-mic presence and measured pacing"
            className="w-full resize-none rounded-lg border border-[#232C3B] bg-[#171E28] px-3.5 py-2.5 text-sm leading-relaxed text-[#E6EDF3] placeholder:text-[#69778A] transition-colors hover:border-[#313D52] focus:border-[#2DD4BF] focus:outline-none"
          />
        </section>

        {/* Section 4: 4 One-Click Tone Presets */}
        <section className="p-6 space-y-3">
          <div className="flex items-baseline justify-between">
            <h2 className="font-display text-sm font-semibold text-[#E6EDF3]">
              Saved Tone Presets
            </h2>
            <span className="text-xs text-[#69778A]">1-click apply</span>
          </div>

          <div className="divide-y divide-[#232C3B] rounded-lg border border-[#232C3B] bg-[#090C10] overflow-hidden">
            {TONE_PRESETS.map((preset) => {
              const isSelected = settings.activePresetId === preset.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => onSelectPreset(preset)}
                  className={`w-full px-3.5 py-3 text-left transition-colors duration-150 ${
                    isSelected
                      ? 'bg-[#171E28]'
                      : 'hover:bg-[#10151C]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={`text-sm font-medium ${
                        isSelected ? 'text-[#2DD4BF]' : 'text-[#E6EDF3]'
                      }`}
                    >
                      {preset.name}
                    </span>
                    {isSelected && <Check className="h-3.5 w-3.5 shrink-0 text-[#2DD4BF]" />}
                  </div>
                  <p className="mt-0.5 text-xs leading-snug text-[#69778A]">
                    {preset.summary}
                  </p>
                </button>
              );
            })}
          </div>
        </section>

        {/* Section 5: Model Fallback Reference (quiet unboxed metadata) */}
        <section className="px-6 py-5 space-y-1.5">
          <h3 className="text-xs font-medium text-[#98A6B8]">
            Automatic 429 Model Fallback
          </h3>
          <ol className="space-y-1 font-mono text-[11px] tabular-nums text-[#69778A]">
            <li>1. gemini-3.8-flash-tts</li>
            <li>2. gemini-3.8-flash-lite-tts</li>
            <li>3. gemini-2.5-flash-preview-tts</li>
          </ol>
        </section>
      </div>
    </aside>
  );
}
