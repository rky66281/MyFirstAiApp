
import React, { useState, useCallback, useRef, useEffect } from 'react';
import { GoogleGenAI, Modality, LiveServerMessage } from '@google/genai';
import { AppStatus, TranscriptionEntry, AudioProcessingRefs } from './types';
import { Face } from './components/Face';
import { encode, decode, decodeAudioData, createBlob } from './utils/audio-processing';

const API_KEY = process.env.API_KEY || '';

const App: React.FC = () => {
  const [status, setStatus] = useState<AppStatus>(AppStatus.IDLE);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [intensity, setIntensity] = useState(0);
  const [transcriptions, setTranscriptions] = useState<TranscriptionEntry[]>([]);
  const [error, setError] = useState<string | null>(null);

  // Audio & Session Refs
  const audioRefs = useRef<AudioProcessingRefs & { 
    inputAnalyser: AnalyserNode | null,
    outputAnalyser: AnalyserNode | null,
    animationFrame: number | null
  }>({
    nextStartTime: 0,
    sources: new Set(),
    inputAudioContext: null,
    outputAudioContext: null,
    stream: null,
    inputAnalyser: null,
    outputAnalyser: null,
    animationFrame: null
  });
  
  const currentInputTranscription = useRef('');
  const currentOutputTranscription = useRef('');
  const sessionRef = useRef<any>(null);

  const updateIntensity = useCallback(() => {
    const refs = audioRefs.current;
    let maxVol = 0;

    // Check input volume
    if (refs.inputAnalyser) {
      const dataArray = new Uint8Array(refs.inputAnalyser.frequencyBinCount);
      refs.inputAnalyser.getByteFrequencyData(dataArray);
      const average = dataArray.reduce((a, b) => a + b, 0) / dataArray.length;
      maxVol = Math.max(maxVol, average / 128); // Normalize roughly
    }

    // Check output volume
    if (refs.outputAnalyser) {
      const dataArray = new Uint8Array(refs.outputAnalyser.frequencyBinCount);
      refs.outputAnalyser.getByteFrequencyData(dataArray);
      const average = dataArray.reduce((a, b) => a + b, 0) / dataArray.length;
      maxVol = Math.max(maxVol, average / 128);
    }

    setIntensity(prev => (prev * 0.7) + (maxVol * 0.3)); // Smooth transition
    refs.animationFrame = requestAnimationFrame(updateIntensity);
  }, []);

  const cleanupAudio = useCallback(() => {
    const refs = audioRefs.current;
    if (refs.animationFrame) cancelAnimationFrame(refs.animationFrame);
    if (refs.stream) {
      refs.stream.getTracks().forEach(track => track.stop());
      refs.stream = null;
    }
    if (refs.inputAudioContext) {
      refs.inputAudioContext.close();
      refs.inputAudioContext = null;
    }
    if (refs.outputAudioContext) {
      refs.outputAudioContext.close();
      refs.outputAudioContext = null;
    }
    refs.sources.forEach(s => {
      try { s.stop(); } catch(e) {}
    });
    refs.sources.clear();
    refs.nextStartTime = 0;
    refs.inputAnalyser = null;
    refs.outputAnalyser = null;
    setIntensity(0);
  }, []);

  const handleStop = useCallback(() => {
    if (sessionRef.current) {
      sessionRef.current.close();
      sessionRef.current = null;
    }
    cleanupAudio();
    setStatus(AppStatus.IDLE);
    setIsSpeaking(false);
  }, [cleanupAudio]);

  const handleStart = async () => {
    if (!API_KEY) {
      setError("API Key missing. Please check your environment.");
      return;
    }

    setStatus(AppStatus.CONNECTING);
    setError(null);

    try {
      // 1. Setup Audio Contexts & Analysers
      const inputCtx = new (window.AudioContext || (window as any).webkitAudioContext)({ sampleRate: 16000 });
      const outputCtx = new (window.AudioContext || (window as any).webkitAudioContext)({ sampleRate: 24000 });
      
      const inputAnalyser = inputCtx.createAnalyser();
      inputAnalyser.fftSize = 256;
      const outputAnalyser = outputCtx.createAnalyser();
      outputAnalyser.fftSize = 256;

      audioRefs.current.inputAudioContext = inputCtx;
      audioRefs.current.outputAudioContext = outputCtx;
      audioRefs.current.inputAnalyser = inputAnalyser;
      audioRefs.current.outputAnalyser = outputAnalyser;

      // 2. Get User Media
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      audioRefs.current.stream = stream;

      // Start visualization loop
      updateIntensity();

      // 3. Connect to Gemini Live
      const ai = new GoogleGenAI({ apiKey: API_KEY });
      const sessionPromise = ai.live.connect({
        model: 'gemini-2.5-flash-native-audio-preview-12-2025',
        config: {
          responseModalities: [Modality.AUDIO],
          speechConfig: {
            voiceConfig: { prebuiltVoiceConfig: { voiceName: 'Fenrir' } },
          },
          systemInstruction: `You are Atlas, a world-class male AI companion for iPhone. 
          Your tone is calm, sophisticated, and slightly dry but warm. 
          You are deeply knowledgeable and focused on providing high-quality assistance. 
          Keep responses concise for voice interaction.`,
          inputAudioTranscription: {},
          outputAudioTranscription: {},
        },
        callbacks: {
          onopen: () => {
            setStatus(AppStatus.CONNECTED);
            
            // Connect mic to input analyser and then process
            const source = inputCtx.createMediaStreamSource(stream);
            source.connect(inputAnalyser);
            
            const scriptProcessor = inputCtx.createScriptProcessor(4096, 1, 1);
            scriptProcessor.onaudioprocess = (e) => {
              const inputData = e.inputBuffer.getChannelData(0);
              const pcmBlob = createBlob(inputData);
              sessionPromise.then(session => {
                session.sendRealtimeInput({ media: pcmBlob });
              });
            };
            source.connect(scriptProcessor);
            scriptProcessor.connect(inputCtx.destination);
          },
          onmessage: async (message: LiveServerMessage) => {
            // Handle Transcription
            if (message.serverContent?.inputTranscription) {
              currentInputTranscription.current += message.serverContent.inputTranscription.text;
            }
            if (message.serverContent?.outputTranscription) {
              currentOutputTranscription.current += message.serverContent.outputTranscription.text;
              setIsSpeaking(true);
            }
            
            if (message.serverContent?.turnComplete) {
              const uText = currentInputTranscription.current;
              const mText = currentOutputTranscription.current;
              if (uText || mText) {
                setTranscriptions(prev => [...prev, 
                  ...(uText ? [{ role: 'user', text: uText } as TranscriptionEntry] : []),
                  ...(mText ? [{ role: 'model', text: mText } as TranscriptionEntry] : [])
                ].slice(-10));
              }
              currentInputTranscription.current = '';
              currentOutputTranscription.current = '';
              setIsSpeaking(false);
            }

            // Handle Audio Playback
            const audioData = message.serverContent?.modelTurn?.parts?.[0]?.inlineData?.data;
            if (audioData) {
              const refs = audioRefs.current;
              const outCtx = refs.outputAudioContext;
              const outAnalyser = refs.outputAnalyser;
              if (!outCtx || !outAnalyser) return;

              setIsSpeaking(true);
              refs.nextStartTime = Math.max(refs.nextStartTime, outCtx.currentTime);
              
              const audioBuffer = await decodeAudioData(decode(audioData), outCtx, 24000, 1);
              const sourceNode = outCtx.createBufferSource();
              sourceNode.buffer = audioBuffer;
              
              // Route through analyser
              sourceNode.connect(outAnalyser);
              outAnalyser.connect(outCtx.destination);
              
              sourceNode.addEventListener('ended', () => {
                refs.sources.delete(sourceNode);
              });

              sourceNode.start(refs.nextStartTime);
              refs.nextStartTime += audioBuffer.duration;
              refs.sources.add(sourceNode);
            }

            if (message.serverContent?.interrupted) {
              audioRefs.current.sources.forEach(s => { try { s.stop(); } catch(e) {} });
              audioRefs.current.sources.clear();
              audioRefs.current.nextStartTime = 0;
              setIsSpeaking(false);
            }
          },
          onerror: (err) => {
            console.error('Gemini Live error:', err);
            setError("Atlas lost connection. Reconnecting...");
            handleStop();
          },
          onclose: () => {
            handleStop();
          },
        },
      });

      sessionRef.current = await sessionPromise;

    } catch (err: any) {
      console.error('Failed to start session:', err);
      setError(err.message || "Could not access microphone.");
      setStatus(AppStatus.ERROR);
    }
  };

  useEffect(() => {
    return () => cleanupAudio();
  }, [cleanupAudio]);

  return (
    <div className="flex flex-col items-center justify-between min-h-screen p-6 bg-[#020617] text-slate-100 overflow-hidden">
      {/* iOS Style Status Bar Space */}
      <div className="h-10 w-full" />

      {/* Header */}
      <header className="w-full flex flex-col items-center py-4 px-2">
        <div className="flex items-center gap-2 mb-1">
          <div className={`w-1.5 h-1.5 rounded-full transition-colors duration-500 ${status === AppStatus.CONNECTED ? 'bg-blue-400 shadow-[0_0_8px_rgba(96,165,250,0.8)]' : 'bg-slate-600'}`} />
          <span className="text-[10px] uppercase tracking-[0.2em] font-bold text-slate-500">
            {status === AppStatus.CONNECTED ? 'System Online' : 'System Idle'}
          </span>
        </div>
        <h1 className="text-sm font-medium text-slate-300 tracking-tight">ATLAS INTERFACE</h1>
      </header>

      {/* Main Avatar Section */}
      <main className="flex-1 flex flex-col items-center justify-center w-full max-w-md relative">
        <Face 
          isSpeaking={isSpeaking} 
          isListening={status === AppStatus.CONNECTED && !isSpeaking}
          isActive={status === AppStatus.CONNECTED} 
          intensity={intensity}
        />
        
        <div className="mt-16 text-center w-full h-12 flex items-center justify-center px-8">
          {status === AppStatus.CONNECTED ? (
            <div className="flex flex-col items-center">
               <p className={`text-lg font-light transition-all duration-500 ${isSpeaking ? 'text-blue-200' : 'text-slate-400'}`}>
                {isSpeaking ? "Atlas is speaking..." : "Listening for you..."}
              </p>
              <div className="flex gap-1 mt-2">
                {[...Array(5)].map((_, i) => (
                  <div 
                    key={i} 
                    className="w-1 bg-blue-500/40 rounded-full transition-all duration-75" 
                    style={{ height: `${4 + (intensity * 20 * (1 - Math.abs(2-i)*0.3))}px` }} 
                  />
                ))}
              </div>
            </div>
          ) : status === AppStatus.CONNECTING ? (
            <div className="flex flex-col items-center gap-3">
              <p className="text-lg font-light text-blue-400 animate-pulse">Initializing Neural Link...</p>
            </div>
          ) : (
            <p className="text-lg font-light text-slate-500 opacity-60">Secure connection required</p>
          )}
        </div>

        {error && (
          <div className="absolute top-0 w-full bg-red-900/20 border border-red-500/30 rounded-xl p-3 text-center text-red-400 text-xs backdrop-blur-sm animate-bounce">
            {error}
          </div>
        )}
      </main>

      {/* Transcripts (Subtle overlay) */}
      <div className="w-full max-w-md pointer-events-none mb-4">
          <div className="flex flex-col gap-2 max-h-24 overflow-hidden opacity-40">
              {transcriptions.slice(-3).map((t, i) => (
                  <p key={i} className={`text-[11px] leading-tight ${t.role === 'user' ? 'text-right text-blue-300' : 'text-left text-slate-300'}`}>
                    {t.text}
                  </p>
              ))}
          </div>
      </div>

      {/* Control Area */}
      <footer className="w-full max-w-md pb-12 px-6 flex justify-center">
        {status === AppStatus.CONNECTED ? (
          <button 
            onClick={handleStop}
            className="w-full py-4 bg-slate-800/50 hover:bg-slate-800 border border-slate-700 text-slate-300 rounded-2xl font-semibold text-sm active:scale-95 transition-all backdrop-blur-md flex items-center justify-center gap-3"
          >
            <div className="w-2.5 h-2.5 bg-red-500/80 rounded-sm shadow-[0_0_8px_rgba(239,68,68,0.5)]" />
            Terminate Link
          </button>
        ) : (
          <button 
            onClick={handleStart}
            disabled={status === AppStatus.CONNECTING}
            className="w-full py-5 bg-blue-600 hover:bg-blue-500 disabled:bg-slate-800 disabled:text-slate-600 text-white rounded-2xl font-bold text-lg shadow-[0_10px_30px_-10px_rgba(37,99,235,0.4)] active:scale-95 transition-all flex items-center justify-center gap-4 group"
          >
            <div className="relative">
                <svg className="w-6 h-6 relative z-10" fill="currentColor" viewBox="0 0 24 24">
                    <path d="M12 14c1.66 0 3-1.34 3-3V5c0-1.66-1.34-3-3-3S9 3.34 9 5v6c0 1.66 1.34 3 3 3z"/>
                    <path d="M17 11c0 2.76-2.24 5-5 5s-5-2.24-5-5H5c0 3.53 2.61 6.43 6 6.92V21h2v-3.08c3.39-.49 6-3.39 6-6.92h-2z"/>
                </svg>
                {status !== AppStatus.CONNECTING && (
                    <div className="absolute inset-0 bg-blue-400 blur-md opacity-0 group-hover:opacity-40 transition-opacity" />
                )}
            </div>
            {status === AppStatus.CONNECTING ? 'Connecting...' : 'Initialize Atlas'}
          </button>
        )}
      </footer>

      {/* Decorative Bottom Bar (iPhone Indicator) */}
      <div className="w-32 h-1 bg-slate-800 rounded-full mb-2 opacity-50" />
    </div>
  );
};

export default App;
