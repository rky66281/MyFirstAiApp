
export enum AppStatus {
  IDLE = 'IDLE',
  CONNECTING = 'CONNECTING',
  CONNECTED = 'CONNECTED',
  ERROR = 'ERROR'
}

export interface TranscriptionEntry {
  role: 'user' | 'model';
  text: string;
}

export interface AudioProcessingRefs {
  nextStartTime: number;
  sources: Set<AudioBufferSourceNode>;
  inputAudioContext: AudioContext | null;
  outputAudioContext: AudioContext | null;
  stream: MediaStream | null;
}
