
import React, { useMemo } from 'react';

interface FaceProps {
  isSpeaking: boolean;
  isListening: boolean;
  isActive: boolean;
  intensity: number; // 0 to 1 based on audio volume
}

export const Face: React.FC<FaceProps> = ({ isSpeaking, isListening, isActive, intensity }) => {
  // Mouth logic that reacts to intensity
  const mouthPath = useMemo(() => {
    if (!isActive) return "M 40 75 Q 50 75 60 75"; // Flat closed line
    
    // When speaking or listening, the mouth reacts to volume
    if (isSpeaking || (isListening && intensity > 0.1)) {
      const height = 2 + (intensity * 25);
      const widthExpansion = intensity * 5;
      return `M ${35 - widthExpansion} 75 Q 50 ${75 + height} ${65 + widthExpansion} 75`;
    }
    
    // Idle state: slight "breathing" movement
    const idleBreathe = Math.sin(Date.now() / 1000) * 1;
    return `M 38 75 Q 50 ${77 + idleBreathe} 62 75`;
  }, [isActive, isSpeaking, isListening, intensity]);

  // Eyes reaction
  const eyeScale = useMemo(() => {
    if (!isActive) return 0.8;
    return 1 + (intensity * 0.2);
  }, [isActive, intensity]);

  return (
    <div className="relative w-64 h-64 md:w-80 md:h-80 flex items-center justify-center transition-all duration-700">
      {/* Dynamic Background Glow */}
      <div 
        className={`absolute inset-0 rounded-full blur-[60px] transition-all duration-500 ${
          isActive 
            ? isSpeaking ? 'bg-blue-500/30 scale-110' : 'bg-blue-400/10 scale-100'
            : 'bg-gray-800/5'
        }`}
        style={{ opacity: isActive ? 0.4 + (intensity * 0.6) : 0.1 }}
      />

      {/* Main Face SVG */}
      <svg viewBox="0 0 100 100" className="w-full h-full drop-shadow-[0_0_15px_rgba(59,130,246,0.3)] z-10 overflow-visible">
        <defs>
          <radialGradient id="faceGradient" cx="50%" cy="40%" r="60%">
            <stop offset="0%" stopColor="#1e293b" />
            <stop offset="100%" stopColor="#020617" />
          </radialGradient>
          <filter id="eyeGlow" x="-50%" y="-50%" width="200%" height="200%">
            <feGaussianBlur stdDeviation="2" result="blur" />
            <feComposite in="SourceGraphic" in2="blur" operator="over" />
          </filter>
        </defs>

        {/* Head Structure - Subtle Male Silhouette */}
        <path 
          d="M 25 30 Q 25 8 50 8 Q 75 8 75 30 L 76 60 Q 76 88 50 94 Q 24 88 24 60 Z" 
          fill="url(#faceGradient)"
          stroke="#1e293b"
          strokeWidth="0.5"
          className="transition-all duration-1000"
        />

        {/* Hairline/Top Shadow */}
        <path d="M 28 25 Q 50 15 72 25" stroke="#0f172a" strokeWidth="4" fill="none" opacity="0.6" />

        {/* Eyes Group */}
        <g style={{ transform: `translateY(${intensity * -1}px)` }} className="transition-transform duration-75">
          {/* Left Eye */}
          <g transform={`translate(38, 45) scale(${eyeScale})`}>
            <circle cx="0" cy="0" r="3.5" fill={isActive ? "#3b82f6" : "#1e293b"} filter="url(#eyeGlow)" />
            <circle cx="0" cy="0" r="1.2" fill={isActive ? "white" : "transparent"} />
          </g>
          
          {/* Right Eye */}
          <g transform={`translate(62, 45) scale(${eyeScale})`}>
            <circle cx="0" cy="0" r="3.5" fill={isActive ? "#3b82f6" : "#1e293b"} filter="url(#eyeGlow)" />
            <circle cx="0" cy="0" r="1.2" fill={isActive ? "white" : "transparent"} />
          </g>
        </g>

        {/* Stronger Male Brows */}
        <path 
          d={`M 30 ${38 - (intensity * 2)} Q 38 ${35 - (intensity * 3)} 46 ${37 - (intensity * 2)}`} 
          stroke={isActive ? "#1e293b" : "#0f172a"} 
          strokeWidth="2.5" 
          fill="none" 
          strokeLinecap="round"
        />
        <path 
          d={`M 54 ${37 - (intensity * 2)} Q 62 ${35 - (intensity * 3)} 70 ${38 - (intensity * 2)}`} 
          stroke={isActive ? "#1e293b" : "#0f172a"} 
          strokeWidth="2.5" 
          fill="none" 
          strokeLinecap="round"
        />

        {/* Chiseled Nose */}
        <path d="M 50 48 L 50 64 Q 50 67 47 67" stroke="#0f172a" strokeWidth="1.2" fill="none" opacity="0.8" />

        {/* Responsive Mouth */}
        <path 
          d={mouthPath} 
          stroke={isActive ? (isSpeaking ? "#60a5fa" : "#334155") : "#1e293b"} 
          strokeWidth="2.5" 
          fill="none" 
          strokeLinecap="round"
          className="transition-all duration-75 ease-out"
        />

        {/* Jawline definition */}
        <path d="M 28 68 Q 50 90 72 68" stroke="#0f172a" strokeWidth="1" fill="none" opacity="0.3" />
      </svg>
      
      {/* Audio Reactive Rings */}
      {isActive && (
        <div className="absolute inset-0 z-0 flex items-center justify-center pointer-events-none">
          <div 
            className="rounded-full border border-blue-500/20 transition-all duration-75"
            style={{ 
              width: `${100 + (intensity * 100)}%`, 
              height: `${100 + (intensity * 100)}%`,
              opacity: isSpeaking ? 0.4 : 0.1
            }}
          />
          {isSpeaking && (
            <div className="absolute w-[120%] h-[120%] rounded-full border border-blue-400/10 pulse-effect" />
          )}
        </div>
      )}
    </div>
  );
};
