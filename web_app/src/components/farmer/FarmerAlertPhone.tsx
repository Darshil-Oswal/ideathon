import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  MessageCircle,
  PhoneCall,
  Play,
  ShieldAlert,
  Square,
  Volume2,
} from 'lucide-react';
import {
  CartesianGrid,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { SimulationInputs, SimulationOutput, SystemDiagnosis } from '../../core/types';

interface FarmerAlertPhoneProps {
  inputs: SimulationInputs;
  sim: SimulationOutput;
  diagnosis: SystemDiagnosis;
  onSimulateFlush: () => void;
}

type AudioMode = 'mp3' | 'mr-tts' | 'hi-tts' | 'silent' | null;

const WAVE_BARS = [18, 34, 56, 42, 74, 62, 48, 86, 68, 52, 78, 44, 60, 36, 54, 70, 40, 28, 46, 30];

function resolveMp3Key(inputs: SimulationInputs, diagnosis: SystemDiagnosis): string | null {
  const clogPct = Math.round(inputs.clogFrac * 100);
  if (diagnosis.aiVerdict.overrideKind === 'pc_gate') {
    return 'pc_gate';
  }
  if (diagnosis.aiVerdict.overrideKind === 'upstream_bottleneck') {
    return inputs.filterFouling >= 0.35 ? 'dirty_filter' : 'voltage_sag';
  }
  if (diagnosis.aiVerdict.label.includes('Mixed Clog + Leak') && clogPct === 10) {
    return 'mixed_clog_leak';
  }
  if (clogPct === 10 && inputs.leakLpmNominal < 1 && inputs.filterFouling < 0.1) {
    return 'early_clog';
  }
  if (
    inputs.clogFrac < 0.05 &&
    inputs.leakLpmNominal < 1 &&
    inputs.filterFouling < 0.1 &&
    Math.abs(inputs.voltageV - 415) < 5
  ) {
    return 'normal';
  }
  return null;
}

function buildMarathiMessages(
  inputs: SimulationInputs,
  diagnosis: SystemDiagnosis,
): {
  title: string;
  body: string;
  english: string;
  voiceScript: string;
  tone: 'ok' | 'warn' | 'danger' | 'gate';
} {
  const clogPct = Math.round(inputs.clogFrac * 100);
  const { overrideKind, label } = diagnosis.aiVerdict;

  if (overrideKind === 'pc_gate') {
    return {
      title: 'PC दाब संरक्षण सक्रिय',
      body: `विभाग २ — उत्तर द्राक्ष बाग: मुख्य दाब कमी आहे (${diagnosis.aiVerdict.detail}). PC मूल्यमापन तात्पुरते थांबवले आहे.`,
      english: 'Supply pressure is below 0.60 bar. PC clog check paused until pressure recovers.',
      voiceScript:
        'नमस्कार! मुख्य लाईनवरील दाब शून्य पॉईंट सहा बार पेक्षा कमी आहे. योग्य तपासणीसाठी कृपया पंप, फिल्टर आणि वीज सप्लाय तपासा.',
      tone: 'gate',
    };
  }

  if (overrideKind === 'upstream_bottleneck') {
    const isFilter = inputs.filterFouling >= 0.35;
    return {
      title: isFilter ? 'मुख्य दाब कमी — फिल्टर तपासा' : 'मुख्य दाब कमी — वीज/पंप तपासा',
      body: isFilter
        ? 'विभाग २ — उत्तर द्राक्ष बाग: ड्रीपर चोक नाहीत. कृपया स्क्रीन किंवा डिस्क फिल्टर उघडून स्वच्छ करा.'
        : 'विभाग २ — उत्तर द्राक्ष बाग: ड्रीपर चोक नाहीत, पण वीज दाब कमी झाल्यामुळे मुख्य प्रेशर कमी आहे. कृपया मोटर आणि सप्लाय तपासा.',
      english: 'Upstream pressure drop detected. Emitters are intact — check filter, voltage, or well level.',
      voiceScript: isFilter
        ? 'नमस्कार! विभाग दोन मधील ड्रीपर चोक नाहीत, पण मुख्य दाब कमी आहे. कृपया स्क्रीन किंवा डिस्क फिल्टर उघडून स्वच्छ करा.'
        : 'नमस्कार! विभाग दोन मधील ड्रीपर चोक नाहीत, पण वीज दाब कमी झाल्यामुळे मुख्य प्रेशर कमी आहे. कृपया मोटर आणि सप्लाय तपासा.',
      tone: 'warn',
    };
  }

  if (label.includes('Mixed Clog + Leak')) {
    return {
      title: 'धोका: चोक-अप आणि गळती एकत्र!',
      body: `विभाग २ — उत्तर द्राक्ष बाग: सुमारे ${clogPct}% चोक आणि लॅटरल गळती एकत्र आढळली. आज सिंचनानंतर पाईप तपासा व फ्लश करा.`,
      english: `Simultaneous ~${clogPct}% clogging and lateral leak detected. Inspect lines and flush Zone 2.`,
      voiceScript: `नमस्कार! सावधानता सूचना. विभाग दोन मध्ये सुमारे ${clogPct} टक्के चोक आणि त्याच वेळी लॅटरल गळती आढळली आहे. कृपया पाईपलाईन तपासा आणि त्यानंतर लाईन फ्लश करा. काम झाल्यावर एक दाबा.`,
      tone: 'danger',
    };
  }

  if (label.includes('Lateral Leak')) {
    return {
      title: 'लॅटरल गळती आढळली',
      body: `विभाग २ — उत्तर द्राक्ष बाग: सुमारे ${Math.round(inputs.leakLpmNominal)} LPM गळतीचा अंदाज. कृपया लॅटरल पाईप व जॉइंट तपासा.`,
      english: `Lateral leak detected (~${Math.round(inputs.leakLpmNominal)} LPM). Inspect Zone 2 tubing and joints.`,
      voiceScript: 'नमस्कार! विभाग दोन मध्ये लॅटरल गळती आढळली आहे. कृपया पाईप व जोड तपासा.',
      tone: 'danger',
    };
  }

  if (inputs.clogFrac >= 0.15) {
    return {
      title: `गंभीर चोक-अप: ${clogPct}%`,
      body: `विभाग २ — उत्तर द्राक्ष बाग: सुमारे ${clogPct}% चोक होत आहेत. कृपया आज सिंचनानंतर फ्लश व्हॉल्व्ह ५ मिनिटे उघडून लाईन धुवा.`,
      english: `Severe emitter clogging (~${clogPct}%). Flush Zone 2 laterals for 5 minutes after irrigation.`,
      voiceScript: `नमस्कार! तुमच्या बागेतील विभाग दोन मधील ठिबक ड्रीपर सुमारे ${clogPct} टक्के चोक होत आहेत. कृपया आज सिंचनानंतर विभाग दोन चा फ्लश व्हॉल्व्ह पाच मिनिटे उघडून लाईन धुवा. फ्लशिंग केल्यावर एक दाबा.`,
      tone: 'danger',
    };
  }

  if (inputs.clogFrac >= 0.05) {
    return {
      title: `सुरुवातीचा चोक-अप: ${clogPct}%`,
      body: `विभाग २ — उत्तर द्राक्ष बाग: सुमारे ${clogPct}% चोक होत आहेत. कृपया आज सिंचनानंतर फ्लश व्हॉल्व्ह ५ मिनिटे उघडून लाईन धुवा.`,
      english: `Early emitter clogging (~${clogPct}%). Open the Zone 2 flush valve for 5 minutes after watering.`,
      voiceScript: `नमस्कार! तुमच्या बागेतील विभाग दोन मधील ठिबक ड्रीपर सुमारे ${clogPct} टक्के चोक होत आहेत. कृपया आज सिंचनानंतर विभाग दोन चा फ्लश व्हॉल्व्ह पाच मिनिटे उघडून लाईन धुवा. फ्लशिंग केल्यावर एक दाबा.`,
      tone: 'warn',
    };
  }

  return {
    title: 'सिंचन प्रणाली सामान्य',
    body: 'विभाग २ — उत्तर द्राक्ष बाग: सर्व ड्रीपर समान प्रवाहात सुरू आहेत. पाण्याचा दाब आणि प्रवाह सामान्य आहे.',
    english: 'All Zone 2 emitters flowing uniformly. No flush action required.',
    voiceScript:
      'नमस्कार! तुमच्या बागेतील विभाग दोन मधील सर्व ठिबक ड्रीपर सुरळीत चालू आहेत. पाण्याचा दाब आणि प्रवाह सामान्य आहे.',
    tone: 'ok',
  };
}

function getToneClasses(tone: 'ok' | 'warn' | 'danger' | 'gate'): {
  header: string;
  icon: typeof CheckCircle2;
} {
  switch (tone) {
    case 'danger':
      return {
        header: 'border-red-500/45 bg-red-500/15 text-red-200',
        icon: ShieldAlert,
      };
    case 'warn':
      return {
        header: 'border-amber-500/45 bg-amber-500/15 text-amber-200',
        icon: AlertTriangle,
      };
    case 'gate':
      return {
        header: 'border-cyan-500/45 bg-cyan-500/15 text-cyan-200',
        icon: AlertTriangle,
      };
    case 'ok':
    default:
      return {
        header: 'border-emerald-500/45 bg-emerald-500/15 text-emerald-200',
        icon: CheckCircle2,
      };
  }
}

function getAudioBadgeLabel(mode: AudioMode): string | null {
  switch (mode) {
    case 'mp3':
      return 'Offline Marathi Audio (mr-IN)';
    case 'mr-tts':
      return 'Browser Marathi Voice (mr-IN)';
    case 'hi-tts':
      return 'Hindi fallback voice (no mr-IN OS pack)';
    case 'silent':
      return 'Simulated voice preview (no mr-IN voice on this OS)';
    default:
      return null;
  }
}

export function FarmerAlertPhone({
  inputs,
  sim,
  diagnosis,
  onSimulateFlush,
}: FarmerAlertPhoneProps) {
  const [channel, setChannel] = useState<'whatsapp' | 'ivr'>('whatsapp');
  const [isPlaying, setIsPlaying] = useState(false);
  const [playProgress, setPlayProgress] = useState(0);
  const [audioMode, setAudioMode] = useState<AudioMode>(null);
  const [farmerReply, setFarmerReply] = useState<{
    kind: 'flushed' | 'still_issue';
    preClogPct: number;
  } | null>(null);

  // Refs prevent Chromium garbage-collection mid-sentence & avoid re-render cancellations
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const utteranceRef = useRef<SpeechSynthesisUtterance | null>(null);
  const progressTimerRef = useRef<number | null>(null);
  const ttsKeepAliveRef = useRef<number | null>(null);

  const msg = useMemo(() => buildMarathiMessages(inputs, diagnosis), [inputs, diagnosis]);
  const mp3Key = useMemo(() => resolveMp3Key(inputs, diagnosis), [inputs, diagnosis]);
  const toneUi = getToneClasses(msg.tone);
  const ToneIcon = toneUi.icon;
  const clogPct = Math.round(inputs.clogFrac * 100);
  const canConfirmFlush = inputs.clogFrac > 0.01;
  const audioBadge = getAudioBadgeLabel(audioMode);

  // Stable primitive key so unrelated re-renders never kill active speech
  const audioKey = `${mp3Key ?? 'custom'}:${clogPct}:${msg.tone}:${channel}`;

  const clearTimers = () => {
    if (progressTimerRef.current !== null) {
      window.clearInterval(progressTimerRef.current);
      progressTimerRef.current = null;
    }
    if (ttsKeepAliveRef.current !== null) {
      window.clearInterval(ttsKeepAliveRef.current);
      ttsKeepAliveRef.current = null;
    }
  };

  const stopAudio = () => {
    clearTimers();
    if (audioRef.current) {
      audioRef.current.onended = null;
      audioRef.current.onerror = null;
      audioRef.current.ontimeupdate = null;
      audioRef.current.pause();
      audioRef.current.currentTime = 0;
      audioRef.current = null;
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // Ignore TTS cancel errors on restricted browsers
      }
    }
    utteranceRef.current = null;
    setIsPlaying(false);
    setPlayProgress(0);
  };

  // Stop audio strictly when the scenario/channel key actually changes or component unmounts
  useEffect(() => {
    return () => {
      stopAudio();
    };
  }, [audioKey]);

  // Clear local "farmer reply" badge when user manually injects a new clog
  useEffect(() => {
    if (inputs.clogFrac >= 0.05 && farmerReply?.kind === 'flushed') {
      setFarmerReply(null);
    }
  }, [inputs.clogFrac, farmerReply?.kind]);

  const startSilentPreview = () => {
    setAudioMode('silent');
    const startMs = Date.now();
    const durationMs = 6000;
    progressTimerRef.current = window.setInterval(() => {
      const pct = Math.min(100, ((Date.now() - startMs) / durationMs) * 100);
      setPlayProgress(pct);
      if (pct >= 100) {
        stopAudio();
      }
    }, 100);
  };

  const startTtsFallback = () => {
    clearTimers();
    const synth =
      typeof window !== 'undefined' && 'speechSynthesis' in window
        ? window.speechSynthesis
        : null;
    if (!synth) {
      startSilentPreview();
      return;
    }

    try {
      const voices = synth.getVoices();
      const mrVoice = voices.find((v) => v.lang.toLowerCase().startsWith('mr'));
      const hiVoice = voices.find((v) => v.lang.toLowerCase().startsWith('hi'));

      if (!mrVoice && !hiVoice) {
        startSilentPreview();
        return;
      }

      setAudioMode(mrVoice ? 'mr-tts' : 'hi-tts');
      const utterance = new SpeechSynthesisUtterance(msg.voiceScript);
      utterance.voice = mrVoice ?? hiVoice ?? null;
      utterance.lang = mrVoice ? 'mr-IN' : 'hi-IN';
      utterance.rate = 0.94;
      utteranceRef.current = utterance;

      // Estimate smooth visual progress but HOLD at 95% — NEVER cancel speech on a timer!
      const estDurationMs = Math.max(8000, msg.voiceScript.length * 85);
      const startMs = Date.now();
      progressTimerRef.current = window.setInterval(() => {
        const pct = Math.min(95, ((Date.now() - startMs) / estDurationMs) * 100);
        setPlayProgress(pct);
      }, 120);

      // Gentle Chromium keep-alive guard only when speaking longer than 12 s
      ttsKeepAliveRef.current = window.setInterval(() => {
        if (synth.speaking && !synth.paused && Date.now() - startMs > 12000) {
          try {
            synth.pause();
            synth.resume();
          } catch {
            // Ignore pause/resume quirks
          }
        }
      }, 10000);

      utterance.onend = () => {
        clearTimers();
        utteranceRef.current = null;
        setPlayProgress(100);
        window.setTimeout(() => {
          setIsPlaying(false);
          setPlayProgress(0);
        }, 180);
      };
      utterance.onerror = () => {
        stopAudio();
      };

      synth.cancel();
      synth.speak(utterance);
    } catch {
      setAudioMode('silent');
    }
  };

  const handleTogglePlay = () => {
    if (isPlaying) {
      stopAudio();
      return;
    }

    setIsPlaying(true);
    setPlayProgress(0);

    // Priority 1: Local offline Marathi MP3 clip when scenario matches
    if (mp3Key) {
      const audio = new Audio(`./audio/${mp3Key}.mp3`);
      audioRef.current = audio;
      setAudioMode('mp3');

      audio.ontimeupdate = () => {
        if (Number.isFinite(audio.duration) && audio.duration > 0) {
          setPlayProgress(Math.min(100, (audio.currentTime / audio.duration) * 100));
        }
      };

      audio.onended = () => {
        audioRef.current = null;
        setPlayProgress(100);
        window.setTimeout(() => {
          setIsPlaying(false);
          setPlayProgress(0);
        }, 180);
      };

      audio.onerror = () => {
        if (audioRef.current === audio) {
          audioRef.current = null;
          startTtsFallback();
        }
      };

      audio.play().catch(() => {
        if (audioRef.current === audio) {
          audioRef.current = null;
          startTtsFallback();
        }
      });
      return;
    }

    // Priority 2: Browser TTS fallback for custom slider values
    startTtsFallback();
  };

  const handleConfirmFlushed = () => {
    setFarmerReply({ kind: 'flushed', preClogPct: Math.max(clogPct, 10) });
    onSimulateFlush();
  };

  // Post-flush recovery mini-chart (Cycles 1..6 showing 3-cycle hysteresis confirmation)
  const recoverySeries = useMemo(() => {
    const activeDk = farmerReply?.kind === 'flushed' ? -farmerReply.preClogPct : sim.dK_pct;
    const isRecovered = farmerReply?.kind === 'flushed' && inputs.clogFrac <= 0.015;
    const hasFault = Math.abs(activeDk) >= 2.0;

    if (!hasFault && !isRecovered) {
      return [
        { cycle: 'C1', dK: 0.0 },
        { cycle: 'C2', dK: -0.2 },
        { cycle: 'C3', dK: 0.1 },
        { cycle: 'C4', dK: 0.0 },
        { cycle: 'C5', dK: -0.1 },
        { cycle: 'C6', dK: 0.0 },
      ];
    }

    const round1 = (n: number) => Math.round(n * 10) / 10;
    return [
      { cycle: 'C1', dK: round1(activeDk * 0.72) },
      { cycle: 'C2', dK: round1(activeDk * 0.9) },
      { cycle: 'C3', dK: round1(activeDk) },
      { cycle: 'C4', dK: round1(isRecovered ? activeDk * 0.25 : activeDk) },
      { cycle: 'C5', dK: round1(isRecovered ? -0.3 : activeDk) },
      { cycle: 'C6', dK: round1(isRecovered ? 0.0 : activeDk) },
    ];
  }, [farmerReply, inputs.clogFrac, sim.dK_pct]);

  const recoveryMin = Math.min(
    -15,
    Math.floor((Math.min(...recoverySeries.map((p) => p.dK)) - 4) / 5) * 5,
  );

  return (
    <section className="panel-card flex flex-col gap-3 rounded-xl p-4">
      <div>
        <h2 className="text-[14px] font-semibold tracking-tight text-white">
          Zero-App Marathi Farmer Alerting UX
        </h2>
        <p className="mt-0.5 text-[11px] leading-snug text-slate-400">
          Only ~2% of Indian farmers actively use farm apps; 92.5% trust regional voice advisories
          (no app install required)
        </p>
      </div>

      {/* Channel Toggle Pill */}
      <div className="grid grid-cols-2 gap-1.5 rounded-lg border border-[#243447] bg-[#0B1117] p-1">
        <button
          type="button"
          onClick={() => setChannel('whatsapp')}
          className={`inline-flex items-center justify-center gap-1.5 rounded-md py-1.5 text-[11.5px] font-semibold transition ${
            channel === 'whatsapp'
              ? 'border border-emerald-500/45 bg-emerald-500/18 text-emerald-200'
              : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          <MessageCircle className="h-3.5 w-3.5" />
          WhatsApp Alert (&#8377;0.175)
        </button>
        <button
          type="button"
          onClick={() => setChannel('ivr')}
          className={`inline-flex items-center justify-center gap-1.5 rounded-md py-1.5 text-[11.5px] font-semibold transition ${
            channel === 'ivr'
              ? 'border border-cyan-500/45 bg-cyan-500/18 text-cyan-200'
              : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          <PhoneCall className="h-3.5 w-3.5" />
          Feature Phone IVR
        </button>
      </div>

      {/* Phone Mockup */}
      {channel === 'whatsapp' ? (
        <div className="mx-auto w-full max-w-[360px] rounded-[26px] border-2 border-[#2A3B4E] bg-[#090F15] p-2.5 shadow-2xl">
          {/* Status bar */}
          <div className="mb-1.5 flex items-center justify-between px-3 font-mono text-[9.5px] text-slate-400">
            <span>Demo Preview</span>
            <span className="h-1.5 w-12 rounded-full bg-[#1E293B]" />
            <span>4G</span>
          </div>

          {/* WhatsApp Header */}
          <div className="flex items-center gap-2.5 rounded-t-xl border-b border-[#1F2D3D] bg-[#12202B] px-3 py-2">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-emerald-500/20 text-emerald-300 ring-1 ring-emerald-500/40">
              <MessageCircle className="h-4 w-4" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-white">
                <span className="truncate">Hydraulic AI Alert</span>
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
              </div>
              <div className="truncate text-[10px] text-slate-400">
                Demo Zone 2 &mdash; North Grape Block
              </div>
            </div>
          </div>

          {/* Chat Surface */}
          <div className="space-y-2.5 rounded-b-xl bg-[#0D161E] p-3">
            {/* Incoming Alert Bubble */}
            <div className={`rounded-xl rounded-tl-sm border p-3 ${toneUi.header}`}>
              <div className="flex items-center gap-1.5 font-devanagari text-xs font-bold">
                <ToneIcon className="h-3.5 w-3.5 shrink-0" />
                <span>{msg.title}</span>
              </div>
              <p className="mt-1.5 font-devanagari text-[13px] leading-relaxed text-white">
                {msg.body}
              </p>
              <p className="mt-1.5 text-[10.5px] leading-snug text-slate-300">{msg.english}</p>

              {/* Voice Note Player inside bubble */}
              <div className="mt-2.5 flex items-center gap-2 rounded-lg border border-white/10 bg-[#091118]/80 px-2.5 py-2">
                <button
                  type="button"
                  onClick={handleTogglePlay}
                  aria-label={isPlaying ? 'Stop Marathi voice note' : 'Play Marathi voice note'}
                  className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-emerald-500 text-[#0B1117] transition hover:bg-emerald-400"
                >
                  {isPlaying ? (
                    <Square className="h-3 w-3 fill-current" />
                  ) : (
                    <Play className="h-3.5 w-3.5 translate-x-[1px] fill-current" />
                  )}
                </button>
                <div className="flex h-6 flex-1 items-center gap-[2.5px]">
                  {WAVE_BARS.map((h, idx) => {
                    const threshold = (idx / WAVE_BARS.length) * 100;
                    const active = isPlaying && playProgress >= threshold;
                    return (
                      <span
                        key={idx}
                        className={`flex-1 rounded-full transition-colors ${
                          active ? 'bg-emerald-400' : 'bg-slate-600'
                        }`}
                        style={{ height: `${Math.max(22, h)}%` }}
                      />
                    );
                  })}
                </div>
                <Volume2 className="h-3.5 w-3.5 shrink-0 text-slate-400" />
              </div>

              {audioBadge && (
                <p className="mt-1 font-mono text-[9.5px] text-emerald-300/90">{audioBadge}</p>
              )}

              {/* Safety Guardrail when clogging >= 15% */}
              {inputs.clogFrac >= 0.15 && (
                <p className="mt-2 rounded border border-amber-500/35 bg-amber-500/10 px-2 py-1 text-[9.5px] leading-snug text-amber-200">
                  Rule: Hydraulic flush first. Never dose phosphoric acid if borewell Ca &gt; 50 ppm;
                  confirm HCl with local agronomist.
                </p>
              )}
            </div>

            {/* Action Button / Reply Bubble */}
            {canConfirmFlush ? (
              <button
                type="button"
                onClick={handleConfirmFlushed}
                className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-emerald-500/50 bg-emerald-500/20 px-3 py-2 font-devanagari text-[12.5px] font-semibold text-emerald-100 transition hover:bg-emerald-500/30"
              >
                <CheckCircle2 className="h-4 w-4 text-emerald-300" />
                फ्लशिंग केले &mdash; Press 1 (Confirm Flush)
              </button>
            ) : farmerReply?.kind === 'flushed' ? (
              <div className="ml-auto max-w-[85%] rounded-xl rounded-tr-sm border border-emerald-500/40 bg-emerald-600/20 px-3 py-1.5 text-right text-[11.5px] text-emerald-100">
                <span className="font-devanagari font-semibold">1 — फ्लशिंग केले</span>
                <span className="ml-1.5 text-[10px] text-emerald-300">(Flushed &check;)</span>
              </div>
            ) : (
              <div className="rounded-lg border border-emerald-500/35 bg-emerald-500/10 px-3 py-1.5 text-center font-mono text-[10.5px] text-emerald-300">
                Verified: Uniform Flow (&Delta;K &approx; 0%)
              </div>
            )}
          </div>
        </div>
      ) : (
        /* Feature Phone IVR Mockup */
        <div className="mx-auto w-full max-w-[290px] rounded-[24px] border-2 border-[#334155] bg-[#121A24] p-3 shadow-2xl">
          {/* LCD Screen */}
          <div className="rounded-xl border border-cyan-500/35 bg-[#08121B] p-3">
            <div className="flex items-center justify-between font-mono text-[9.5px] text-cyan-300">
              <span className="inline-flex items-center gap-1">
                <PhoneCall className="h-3 w-3 animate-pulse" />
                INCOMING CALL
              </span>
              <span>Simulated IVR Demo</span>
            </div>
            <div className="mt-1 text-center text-xs font-semibold text-white">
              Hydraulic AI Voice Advisory
            </div>
            <div className="text-center text-[10px] text-slate-400">
              Demo Zone 2 &mdash; North Grape Block
            </div>

            {/* Audio waveform + play button */}
            <div className="mt-2.5 flex items-center gap-2 rounded-lg border border-[#1F2D3D] bg-[#0D1620] px-2 py-1.5">
              <button
                type="button"
                onClick={handleTogglePlay}
                className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-cyan-500 text-[#0B1117] transition hover:bg-cyan-400"
                aria-label={isPlaying ? 'Stop IVR audio' : 'Play IVR audio'}
              >
                {isPlaying ? (
                  <Square className="h-3 w-3 fill-current" />
                ) : (
                  <Play className="h-3.5 w-3.5 translate-x-[1px] fill-current" />
                )}
              </button>
              <div className="flex h-5 flex-1 items-center gap-[2px]">
                {WAVE_BARS.slice(0, 14).map((h, idx) => (
                  <span
                    key={idx}
                    className={`flex-1 rounded-full ${
                      isPlaying && playProgress >= (idx / 14) * 100
                        ? 'bg-cyan-400'
                        : 'bg-slate-600'
                    }`}
                    style={{ height: `${Math.max(25, h)}%` }}
                  />
                ))}
              </div>
            </div>

            <p className="mt-2 font-devanagari text-[11.5px] leading-snug text-slate-200">
              &ldquo;{msg.voiceScript}&rdquo;
            </p>
            {audioBadge && (
              <p className="mt-1 font-mono text-[9px] text-cyan-300/90">{audioBadge}</p>
            )}
          </div>

          {/* Tactile Keypad Buttons */}
          <div className="mt-3 grid grid-cols-2 gap-2">
            <button
              type="button"
              disabled={!canConfirmFlush}
              onClick={handleConfirmFlushed}
              className="rounded-lg border border-emerald-500/45 bg-emerald-500/18 px-2.5 py-2.5 text-center transition hover:bg-emerald-500/28 disabled:opacity-45"
            >
              <div className="font-mono text-base font-bold text-emerald-200">1</div>
              <div className="text-[10px] font-medium text-emerald-100">Confirm Flush</div>
            </button>
            <button
              type="button"
              onClick={() => setFarmerReply({ kind: 'still_issue', preClogPct: clogPct })}
              className="rounded-lg border border-amber-500/40 bg-amber-500/15 px-2.5 py-2.5 text-center transition hover:bg-amber-500/25"
            >
              <div className="font-mono text-base font-bold text-amber-200">2</div>
              <div className="text-[10px] font-medium text-amber-100">Still Clogged / Leak</div>
            </button>
          </div>
          {farmerReply?.kind === 'still_issue' && (
            <p className="mt-2 rounded-md border border-amber-500/35 bg-amber-500/10 px-2 py-1 text-center text-[10px] text-amber-200">
              Follow-up queued: agronomist lateral inspection advised.
            </p>
          )}
        </div>
      )}

      {/* Post-Flush Recovery Mini-Chart */}
      <div className="mt-auto rounded-lg border border-[#1F2D3D] bg-[#0B1117] p-3">
        <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="text-[11.5px] font-semibold text-white">
              Post-Flush Recovery Verification
            </div>
            <div className="text-[10px] text-slate-400">
              3-cycle hysteresis confirmation (C1&ndash;C3) prevents alert fatigue
            </div>
          </div>
          <span
            className={`rounded-full border px-2 py-0.5 font-mono text-[9.5px] font-semibold ${
              farmerReply?.kind === 'flushed' && inputs.clogFrac <= 0.015
                ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                : inputs.clogFrac >= 0.05
                  ? 'border-amber-500/40 bg-amber-500/15 text-amber-300'
                  : 'border-emerald-500/35 bg-emerald-500/10 text-emerald-300'
            }`}
          >
            {farmerReply?.kind === 'flushed' && inputs.clogFrac <= 0.015
              ? 'Recovered ~0.0%'
              : inputs.clogFrac >= 0.05
                ? `Active dK ${sim.dK_pct.toFixed(1)}%`
                : 'Healthy Band'}
          </span>
        </div>

        <div className="h-[108px] w-full">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={recoverySeries} margin={{ top: 8, right: 12, left: -20, bottom: 0 }}>
              <CartesianGrid stroke="#1C2836" strokeDasharray="3 3" vertical={false} />
              <XAxis
                dataKey="cycle"
                stroke="#64748B"
                tick={{ fill: '#94A3B8', fontSize: 10, fontFamily: 'JetBrains Mono, monospace' }}
              />
              <YAxis
                domain={[recoveryMin, 4]}
                tickFormatter={(v) => `${v}%`}
                stroke="#64748B"
                tick={{ fill: '#94A3B8', fontSize: 9.5, fontFamily: 'JetBrains Mono, monospace' }}
              />
              <Tooltip
                contentStyle={{
                  backgroundColor: '#0D141D',
                  borderColor: '#2A3B4E',
                  borderRadius: '6px',
                  fontSize: '10.5px',
                  fontFamily: 'JetBrains Mono, monospace',
                  color: '#E2E8F0',
                }}
                formatter={(v: number) => [`${v.toFixed(1)}%`, 'ΔK']}
              />
              <ReferenceLine y={0} stroke="#10B981" strokeOpacity={0.45} strokeDasharray="3 3" />
              {farmerReply?.kind === 'flushed' && (
                <ReferenceLine
                  x="C4"
                  stroke="#06B6D4"
                  strokeDasharray="3 3"
                  label={{
                    value: 'Pressed 1',
                    position: 'insideTopRight',
                    fill: '#67E8F9',
                    fontSize: 9,
                  }}
                />
              )}
              <Line
                type="monotone"
                dataKey="dK"
                stroke={
                  farmerReply?.kind === 'flushed' && inputs.clogFrac <= 0.015
                    ? '#10B981'
                    : inputs.clogFrac >= 0.05
                      ? '#F59E0B'
                      : '#10B981'
                }
                strokeWidth={2.2}
                dot={{ r: 3 }}
                isAnimationActive={false}
              />
            </LineChart>
          </ResponsiveContainer>
        </div>
      </div>
    </section>
  );
}
