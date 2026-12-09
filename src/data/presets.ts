import type { TagControl, TonePreset, VoiceOption } from '../types/studio';

export const VOICE_OPTIONS: VoiceOption[] = [
  { name: 'Charon', character: 'Informative, resonant, composed', register: 'Deep baritone' },
  { name: 'Kore', character: 'Firm, poised, articulate', register: 'Mid alto' },
  { name: 'Puck', character: 'Upbeat, natural, conversational', register: 'Bright tenor' },
  { name: 'Fenrir', character: 'Bold, textured, cinematic', register: 'Low resonant' },
  { name: 'Zephyr', character: 'Clear, modern, effortless', register: 'Warm mezzo' },
  { name: 'Aoede', character: 'Breezy, expressive, lyrical', register: 'Warm alto' },
  { name: 'Orus', character: 'Grounded, authoritative, steady', register: 'Rich baritone' },
  { name: 'Leda', character: 'Youthful, crisp, engaging', register: 'Clear soprano' },
  { name: 'Sulafat', character: 'Warm, intimate, reflective', register: 'Velvet alto' },
  { name: 'Enceladus', character: 'Breathy, atmospheric, close-mic', register: 'Soft baritone' },
  { name: 'Iapetus', character: 'Direct, journalistic, clean', register: 'Neutral baritone' },
  { name: 'Algieba', character: 'Smooth, unhurried, documentary', register: 'Warm tenor' },
  { name: 'Alnilam', character: 'Decisive, punchy, studio-tight', register: 'Firm baritone' },
  { name: 'Gacrux', character: 'Mature, weathered, narrative', register: 'Deep alto' },
];

export const TONE_PRESETS: TonePreset[] = [
  {
    id: 'documentary-calm',
    name: 'Documentary Calm',
    summary: 'Measured cadence, grounded authority, warm close-mic clarity',
    deliveryStyle:
      'Calm documentary narrator with measured pacing, crisp diction, subtle warmth, and unhurried phrasing.',
    recommendedSingleVoice: 'Charon',
    recommendedSpeakerAVoice: 'Charon',
    recommendedSpeakerBVoice: 'Kore',
  },
  {
    id: 'deep-storyteller',
    name: 'Deep Storyteller',
    summary: 'Intimate, rich low-end resonance for long-form narrative essays',
    deliveryStyle:
      'Deep, intimate long-form storyteller with velvety resonance, thoughtful pauses, and quiet emotional gravity.',
    recommendedSingleVoice: 'Fenrir',
    recommendedSpeakerAVoice: 'Fenrir',
    recommendedSpeakerBVoice: 'Sulafat',
  },
  {
    id: 'sharp-explainer',
    name: 'Sharp Explainer',
    summary: 'Crisp articulation and brisk, intelligent energy for tutorials',
    deliveryStyle:
      'Sharp, articulate explainer with confident cadence, clear emphasis on key ideas, and conversational energy.',
    recommendedSingleVoice: 'Puck',
    recommendedSpeakerAVoice: 'Puck',
    recommendedSpeakerBVoice: 'Zephyr',
  },
  {
    id: 'dramatic-tension',
    name: 'Dramatic Tension',
    summary: 'Controlled suspense, hushed dynamics, and cinematic weight',
    deliveryStyle:
      'Tense, cinematic narrator with controlled intensity, deliberate low-voiced delivery, and suspenseful cadence.',
    recommendedSingleVoice: 'Orus',
    recommendedSpeakerAVoice: 'Orus',
    recommendedSpeakerBVoice: 'Gacrux',
  },
];

export const EMOTION_TAGS: TagControl[] = [
  { label: '<sigh>', tag: '<sigh>', kind: 'emotion', hint: 'Insert audible exhale' },
  { label: '<breath>', tag: '<breath>', kind: 'emotion', hint: 'Insert natural inhale' },
  { label: '<laugh>', tag: '<laugh>', kind: 'emotion', hint: 'Insert light vocal laugh' },
  { label: '<whisper>', tag: '<whisper>', kind: 'emotion', hint: 'Insert hushed whisper cue' },
];

export const PAUSE_TAGS: TagControl[] = [
  { label: '[pause:1s]', tag: '[pause:1s]', kind: 'pause', hint: 'Inject exact 1.0s digital silence' },
  { label: '[pause:2s]', tag: '[pause:2s]', kind: 'pause', hint: 'Inject exact 2.0s digital silence' },
  { label: '[pause:3s]', tag: '[pause:3s]', kind: 'pause', hint: 'Inject exact 3.0s digital silence' },
];

export const SAMPLE_SINGLE_SCRIPT = `At four hundred meters below the surface of the North Atlantic, sunlight disappears completely. [pause:2s] Every color except a faint, dying blue has already been absorbed by the water overhead. <breath> For nearly a century, marine engineers assumed this corridor of the ocean was an acoustic wasteland—too cold, too dense, and too uniform to carry anything beyond the low groan of shifting tectonic plates.

They were wrong. [pause:1s] In the winter of 1944, a small hydrophone crew aboard a research schooner off the coast of Bermuda lowered a four-pound charge into the deep sound channel and waited. Minutes ticked by on the brass deck chronometer. Then, fifteen hundred kilometers away, a listening station on the opposite side of the basin recorded a crisp, unmistakable arrival. The deep ocean was not a barrier at all. It was a natural waveguide—an underwater fiber-optic cable sculpted purely from pressure and temperature. [pause:2s]

To understand how a single sound wave can cross an entire hemisphere without fading into background noise, you have to picture two opposing forces locked in a silent tug-of-war. Near the surface, warm water allows acoustic waves to travel quickly, but as depth increases, temperatures plunge, slowing the pulse down. Around one kilometer deep, temperature finally stabilizes near freezing, and crushing hydrostatic pressure takes over, forcing sound speed to climb once again.

<breath> Caught right between those two slopes sits the minimum-velocity axis—the SOFAR channel. Any acoustic wave that tries to drift upward bends back down toward the axis. Any wave that wanders deeper curves right back up. Trapped in this invisible corridor, a whisper of energy can travel for hours without ever colliding with the surface waves above or the jagged seabed below.

[pause:2s] Long before humanity built hydrophones or mapped submarine canyons, blue and fin whales were already using this exact acoustic highway. A single twenty-hertz call, launched into the channel from the edge of the continental shelf, could once cross an entire ocean basin in under forty minutes. <sigh> Before the rise of container shipping, the deep Atlantic was not silent—it was a cathedral of slow, planetary conversation.

Today, that same corridor carries the steady mechanical hum of sixty thousand commercial vessels. [pause:1s] Propeller cavitation, seismic airguns, and coastal dredging have raised the ambient noise floor by orders of magnitude, shrinking a whale's acoustic neighborhood from an entire ocean down to a fraction of its former reach. Yet the physics of the channel remain unchanged. When researchers briefly measured the basin during rare lulls in maritime traffic, the distant low-frequency chorus returned almost overnight—proof that even in the darkest water on Earth, silence is never truly gone. [pause:3s]

In the quiet laboratories where acoustic oceanographers now rebuild historic soundscapes, they listen to these recordings at ten times normal speed. What sounds to an impatient ear like static resolves into rhythm, patience, and geometry. <whisper> Listen closely to the deep channel, and you realize the ocean has always remembered every voice that entered it.

Every modern breakthrough in passive underwater navigation, tsunami early warning, and deep-sea climate thermometry traces directly back to that cold afternoon in 1944. By measuring the exact fraction of a second it takes a low-frequency pulse to cross a basin, scientists can read the average temperature of millions of cubic kilometers of water without dipping a single thermometer into the abyss. [pause:2s] Faster arrivals mean warmer water; slower arrivals reveal a cooling column. The ocean itself becomes the instrument.

<breath> What began as a wartime experiment to locate downed pilots over open water quietly transformed into one of the most delicate listening tools ever devised. And it started with a simple realization that still holds true across science and storytelling alike: sometimes the signal is not weak at all. [pause:1s] You only have to find the right depth to hear it clearly.`;

export const SAMPLE_DIALOGUE_SCRIPT = `Speaker A: Welcome back to Signal & Craft. <breath> Tonight we are breaking down a question that comes up in almost every studio session: why do long-form voiceovers lose listeners around the four-minute mark?
Speaker B: Honestly, it is almost never the writing. <laugh> Usually the script is solid, the microphone chain is clean, and then someone compresses every natural pause out of the edit until the whole narration feels like a breathless sprint. [pause:2s]

Speaker A: That is such an underrated point. When you are reading a ten-minute documentary essay, silence is not dead air—it is where the audience actually processes the sentence you just delivered.
Speaker B: Exactly. Give a heavy idea a true two-second beat, and suddenly the next line lands with twice the weight. <breath> Try to rush past it, and even the best vocal performance starts to flatten out. [pause:1s]

Speaker A: Let's talk about vocal pacing in long sessions. If you generate an entire ten-minute script in one giant block, you almost always hear drift—either the cadence speeds up near the end, or one awkward pronunciation forces you to redo the whole take.
Speaker B: Right, and nobody wants to throw away nine great minutes just to fix one clunky transition in minute seven. [pause:2s] Splitting the script into roughly four-hundred-fifty-word scenes changes the entire workflow. Each scene is around two and a half to three minutes—short enough to keep vocal energy consistent, and modular enough to regenerate on its own.

Speaker A: <sigh> I remember spending entire afternoons re-splicing room tone by hand just to patch a single paragraph. Having sample-accurate pauses built straight into the scene waveform saves hours.
Speaker B: Plus, you can actually see the rhythm of the episode before you export the master file. <whisper> When a dramatic reveal has a clean three-second breath right before it, you hear the tension immediately on playback. [pause:3s]

Speaker A: And when you are working in a two-host dialogue like this, contrasting vocal registers makes a massive difference. Pairing a grounded, measured lead voice with a slightly brighter conversational co-host keeps the listener's ear engaged across longer chapters.
Speaker B: Completely agree. <breath> You want two distinct textures that complement each other rather than compete for the same frequency range. Once each scene sounds tight on its own, merging them into one clean uncompressed WAV master takes less than a second—and you are straight into final mix.`;
