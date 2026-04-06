import React, { useState, useRef, useEffect } from 'react';
import ReactPlayer from 'react-player';
import WaveSurfer from 'wavesurfer.js';
import { 
  Play, 
  Pause, 
  SkipBack, 
  SkipForward, 
  Music, 
  Youtube, 
  Upload, 
  Zap, 
  Volume2, 
  VolumeX,
  Settings,
  RefreshCw,
  Share2,
  Activity,
  Timer,
  Repeat,
  Maximize2,
  ArrowRight,
  Minus,
  Plus
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { analyze } from 'web-audio-beat-detector';
import { cn } from './lib/utils';

// --- Types ---
interface Track {
  id: string;
  url: string;
  title: string;
  type: 'youtube' | 'local';
  duration: number;
  bpm?: number;
  originalBpm?: number;
  energy?: string;
  isAnalyzing?: boolean;
  playbackRate: number;
}

// --- Components ---

const ReactPlayerAny = ReactPlayer as any;

const Deck = ({ 
  side, 
  track, 
  onTrackChange, 
  volume, 
  isPlaying, 
  onTogglePlay,
  onSeek,
  effectValue = 0,
  queue = [],
  onAddToQueue,
  onLoadFromQueue,
  seekRequest
}: { 
  side: 'A' | 'B', 
  track: Track | null, 
  onTrackChange: (t: Track) => void,
  volume: number,
  isPlaying: boolean,
  onTogglePlay: () => void,
  onSeek: (p: number) => void,
  effectValue?: number,
  queue?: Track[],
  onAddToQueue: (t: Track) => void,
  onLoadFromQueue: (index: number) => void,
  seekRequest?: { progress: number, timestamp: number }
}) => {
  const [inputUrl, setInputUrl] = useState('');
  const [tapTimes, setTapTimes] = useState<number[]>([]);
  const [bend, setBend] = useState(1);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const waveformRef = useRef<HTMLDivElement>(null);
  const wavesurfer = useRef<WaveSurfer | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [eq, setEq] = useState({ low: 0, mid: 0, high: 0 });
  const [zoom, setZoom] = useState(10);
  const filters = useRef<{ low: BiquadFilterNode, mid: BiquadFilterNode, high: BiquadFilterNode, lp: BiquadFilterNode } | null>(null);

  // --- EQ Initialization ---
  const initEQ = (audio: HTMLAudioElement) => {
    const audioCtx = new (window.AudioContext || (window as any).webkitAudioContext)();
    const source = audioCtx.createMediaElementSource(audio);
    
    const low = audioCtx.createBiquadFilter();
    low.type = 'lowshelf';
    low.frequency.value = 320;
    low.gain.value = eq.low;

    const mid = audioCtx.createBiquadFilter();
    mid.type = 'peaking';
    mid.frequency.value = 1000;
    mid.Q.value = 1;
    mid.gain.value = eq.mid;

    const high = audioCtx.createBiquadFilter();
    high.type = 'highshelf';
    high.frequency.value = 3200;
    high.gain.value = eq.high;

    const lp = audioCtx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 20000;
    lp.Q.value = 5; // Resonant filter for synth feel

    source.connect(low);
    low.connect(mid);
    mid.connect(high);
    high.connect(lp);
    lp.connect(audioCtx.destination);

    filters.current = { low, mid, high, lp };
  };

  useEffect(() => {
    if (filters.current) {
      // Modulate filter based on effectValue (0 to 1)
      // When effectValue is 1, filter is open (20kHz)
      // When effectValue is 0, filter is closed (400Hz)
      const freq = 400 + (effectValue * 19600);
      filters.current.lp.frequency.setTargetAtTime(freq, filters.current.lp.context.currentTime, 0.05);
    }
  }, [effectValue]);

  useEffect(() => {
    if (filters.current) {
      filters.current.low.gain.value = eq.low;
      filters.current.mid.gain.value = eq.mid;
      filters.current.high.gain.value = eq.high;
    }
  }, [eq]);

  // --- Audio Analysis ---
  const analyzeAudio = async (fileUrl: string) => {
    if (!track) return;
    onTrackChange({ ...track, isAnalyzing: true });
    
    try {
      const response = await fetch(fileUrl);
      const arrayBuffer = await response.arrayBuffer();
      const audioCtx = new (window.AudioContext || (window as any).webkitAudioContext)();
      const audioBuffer = await audioCtx.decodeAudioData(arrayBuffer);
      
      const bpmValue = await analyze(audioBuffer);
      const bpm = Math.round(bpmValue);
      
      const rawData = audioBuffer.getChannelData(0);
      let sumSquares = 0;
      for (let i = 0; i < rawData.length; i++) {
        sumSquares += rawData[i] * rawData[i];
      }
      const rms = Math.sqrt(sumSquares / rawData.length);
      const energy = rms > 0.15 ? 'High' : rms > 0.08 ? 'Medium' : 'Low';

      onTrackChange({ 
        ...track, 
        bpm: Math.round(bpm), 
        originalBpm: Math.round(bpm),
        energy, 
        isAnalyzing: false,
        title: track.title.replace(/\.[^/.]+$/, "")
      });
    } catch (err) {
      console.error("Analysis failed:", err);
      onTrackChange({ ...track, isAnalyzing: false });
    }
  };

  const handleTap = () => {
    const now = Date.now();
    const newTaps = [...tapTimes, now].slice(-4);
    setTapTimes(newTaps);
    
    if (newTaps.length >= 2) {
      const intervals = [];
      for (let i = 1; i < newTaps.length; i++) {
        intervals.push(newTaps[i] - newTaps[i-1]);
      }
      const avgInterval = intervals.reduce((a, b) => a + b) / intervals.length;
      const bpm = Math.round(60000 / avgInterval);
      if (track) onTrackChange({ ...track, bpm });
    }
  };

  useEffect(() => {
    if (waveformRef.current && track?.type === 'local') {
      // Clean up previous instance
      if (wavesurfer.current) {
        wavesurfer.current.destroy();
        wavesurfer.current = null;
      }
      
      // Ensure container is empty
      if (waveformRef.current) {
        waveformRef.current.innerHTML = '';
      }
      
      const audio = new Audio();
      audio.src = track.url;
      audio.crossOrigin = "anonymous";
      audioRef.current = audio;

      const ws = WaveSurfer.create({
        container: waveformRef.current,
        media: audio,
        waveColor: side === 'A' ? '#3b82f6' : '#ec4899',
        progressColor: side === 'A' ? '#60a5fa' : '#f472b6',
        cursorColor: '#ffffff',
        barWidth: 2,
        barRadius: 3,
        height: 60,
        minPxPerSec: zoom,
      });

      wavesurfer.current = ws;

      ws.on('ready', () => {
        if (audioRef.current) initEQ(audioRef.current);
        if (track) {
          onTrackChange({ ...track, duration: ws.getDuration() });
        }
      });

      ws.on('timeupdate', (currentTime) => {
        onSeek(currentTime / ws.getDuration());
      });

      ws.on('finish', () => onTogglePlay());
      
      analyzeAudio(track.url);

      return () => {
        ws.destroy();
        wavesurfer.current = null;
      };
    }
  }, [track?.url, side]);

  const playPromise = useRef<Promise<void> | null>(null);

  useEffect(() => {
    const ws = wavesurfer.current;
    if (ws && track?.type === 'local') {
      if (isPlaying) {
        playPromise.current = ws.play();
        playPromise.current.catch(err => {
          if (err.name !== 'AbortError') console.error("Play error:", err);
        });
      } else {
        if (playPromise.current) {
          playPromise.current
            .then(() => {
              if (!isPlaying) ws.pause();
            })
            .catch(() => {
              ws.pause();
            });
        } else {
          ws.pause();
        }
      }
    }
  }, [isPlaying, track?.type]);

  useEffect(() => {
    if (seekRequest && wavesurfer.current) {
      wavesurfer.current.seekTo(seekRequest.progress);
    }
  }, [seekRequest]);

  useEffect(() => {
    if (wavesurfer.current) {
      wavesurfer.current.zoom(zoom);
    }
  }, [zoom]);

  useEffect(() => {
    if (wavesurfer.current) {
      wavesurfer.current.setVolume(volume);
      wavesurfer.current.setPlaybackRate((track?.playbackRate || 1) * bend);
    }
  }, [volume, track?.playbackRate, bend]);

  const handleUrlSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (inputUrl) {
      const newTrack: Track = {
        id: Math.random().toString(36).substr(2, 9),
        url: inputUrl,
        title: 'YouTube Track',
        type: 'youtube',
        duration: 0,
        playbackRate: 1
      };
      if (track) {
        onAddToQueue(newTrack);
      } else {
        onTrackChange(newTrack);
      }
      setInputUrl('');
    }
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      const url = URL.createObjectURL(file);
      const newTrack: Track = {
        id: Math.random().toString(36).substr(2, 9),
        url,
        title: file.name,
        type: 'local',
        duration: 0,
        playbackRate: 1
      };
      if (track) {
        onAddToQueue(newTrack);
      } else {
        onTrackChange(newTrack);
      }
    }
  };

  return (
    <div className={cn(
      "flex flex-col gap-5 p-6 rounded-[2.5rem] transition-all duration-700 glass-panel",
      side === 'A' ? "hover:border-blue-500/30" : "hover:border-pink-500/30",
    )}>
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className={cn(
            "w-2 h-8 rounded-full",
            side === 'A' ? "bg-blue-500 shadow-[0_0_15px_rgba(59,130,246,0.5)]" : "bg-pink-500 shadow-[0_0_15px_rgba(236,72,153,0.5)]"
          )} />
          <h3 className={cn(
            "text-2xl font-black tracking-tighter uppercase italic",
            side === 'A' ? "text-blue-400" : "text-pink-400"
          )}>Deck {side}</h3>
        </div>
        <div className="flex gap-2">
          <button 
            onClick={() => fileInputRef.current?.click()}
            className="p-2.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/5 transition-all hover:scale-105 active:scale-95"
            title="Upload Track"
          >
            <Upload size={18} className="text-white/60" />
          </button>
          <input 
            type="file" 
            ref={fileInputRef} 
            className="hidden" 
            accept="audio/*" 
            onChange={handleFileUpload} 
          />
        </div>
      </div>

      <AnimatePresence mode="wait">
        {!track ? (
          <motion.div 
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.98 }}
            className="flex flex-col gap-6 py-12 items-center justify-center border-2 border-dashed border-white/5 rounded-[2rem] bg-white/[0.01]"
          >
            <div className="relative">
              <Music size={64} className="text-white/5" />
              <motion.div 
                animate={{ rotate: 360 }}
                transition={{ duration: 10, repeat: Infinity, ease: "linear" }}
                className="absolute inset-0 flex items-center justify-center"
              >
                <div className="w-16 h-16 border-2 border-dashed border-white/10 rounded-full" />
              </motion.div>
            </div>
            <form onSubmit={handleUrlSubmit} className="w-full px-8 flex gap-2">
              <div className="relative flex-1 group">
                <Youtube className="absolute left-4 top-1/2 -translate-y-1/2 text-white/20 group-focus-within:text-red-500 transition-colors" size={18} />
                <input 
                  type="text" 
                  placeholder="Paste YouTube URL..." 
                  value={inputUrl}
                  onChange={(e) => setInputUrl(e.target.value)}
                  className="w-full bg-white/5 border border-white/10 rounded-xl py-3 pl-12 pr-4 text-sm focus:outline-none focus:border-white/20 focus:bg-white/[0.08] transition-all"
                />
              </div>
              <button type="submit" className="bg-white/10 hover:bg-white/20 px-5 rounded-xl transition-all hover:scale-105 active:scale-95 border border-white/5">
                <Zap size={18} />
              </button>
            </form>
            <p className="text-[10px] font-bold text-white/20 uppercase tracking-[0.3em]">Drop MP3 or Paste URL</p>
          </motion.div>
        ) : (
          <motion.div 
            initial={{ opacity: 0, scale: 0.98 }}
            animate={{ opacity: 1, scale: 1 }}
            className="flex flex-col gap-6"
          >
            <div className="flex items-center gap-4 bg-white/[0.03] p-5 rounded-[2rem] border border-white/5 shadow-inner">
              <div className={cn(
                "w-14 h-14 rounded-2xl flex items-center justify-center relative overflow-hidden",
                side === 'A' ? "bg-blue-500/10 text-blue-400" : "bg-pink-500/10 text-pink-400",
              )}>
                {isPlaying && (
                  <motion.div 
                    animate={{ rotate: 360 }}
                    transition={{ duration: 4, repeat: Infinity, ease: "linear" }}
                    className="absolute inset-0 border-2 border-dashed border-current opacity-20"
                  />
                )}
                {track.type === 'youtube' ? <Youtube size={28} /> : <Music size={28} />}
              </div>
              <div className="flex-1 overflow-hidden">
                <h4 className="font-bold truncate text-white/90 text-lg tracking-tight">{track.title}</h4>
                <div className="flex gap-2 mt-1.5">
                  {track.isAnalyzing ? (
                    <span className="text-[10px] font-black uppercase flex items-center gap-2 text-white/30">
                      <RefreshCw size={12} className="animate-spin" /> Analyzing Signal
                    </span>
                  ) : (
                    <>
                      {track.bpm && (
                        <span className="text-[10px] font-bold px-2 py-1 bg-white/5 rounded-lg text-white/60 flex items-center gap-1.5 border border-white/5">
                          <Timer size={12} className="text-blue-400" /> {track.bpm} BPM
                        </span>
                      )}
                      {track.energy && (
                        <span className="text-[10px] font-bold px-2 py-1 bg-white/5 rounded-lg text-white/60 flex items-center gap-1.5 border border-white/5">
                          <Activity size={12} className="text-pink-400" /> {track.energy} ENERGY
                        </span>
                      )}
                    </>
                  )}
                </div>
              </div>
              <div className="flex gap-2">
                {track.type === 'youtube' && (
                  <button onClick={handleTap} className="px-3 py-2 bg-white/5 rounded-xl text-[10px] font-black hover:bg-white/10 border border-white/5 transition-all">TAP</button>
                )}
                <button 
                  onClick={() => onTrackChange(null as any)} 
                  className="p-2.5 text-white/20 hover:text-white/60 transition-colors"
                >
                  <RefreshCw size={18} />
                </button>
              </div>
            </div>

            {track.type === 'youtube' ? (
              <div className="aspect-video rounded-[2rem] overflow-hidden bg-black relative group border border-white/10 shadow-2xl">
                <ReactPlayerAny 
                  url={track.url} 
                  width="100%" 
                  height="100%" 
                  playing={isPlaying}
                  volume={volume}
                  playbackRate={track.playbackRate * bend}
                  onProgress={(p: any) => onSeek(p.played)}
                  config={{ youtube: { playerVars: { controls: 0, rel: 0, showinfo: 0, modestbranding: 1 } } as any }}
                />
                <div className="absolute inset-0 bg-black/60 opacity-0 group-hover:opacity-100 transition-all duration-500 flex items-center justify-center backdrop-blur-sm">
                   <button onClick={onTogglePlay} className="p-6 bg-white/10 backdrop-blur-2xl rounded-full hover:scale-110 transition-all border border-white/20 shadow-2xl">
                      {isPlaying ? <Pause fill="white" size={32} /> : <Play fill="white" size={32} />}
                   </button>
                </div>
              </div>
            ) : (
              <div className="flex flex-col gap-4">
                <div className="flex items-center justify-between px-2">
                  <span className="text-[10px] font-black text-white/20 uppercase tracking-widest">Waveform Engine</span>
                  <div className="flex items-center gap-3">
                    <Maximize2 size={12} className="text-white/20" />
                    <input 
                      type="range" 
                      min="1" 
                      max="100" 
                      value={zoom}
                      onChange={(e) => setZoom(parseInt(e.target.value))}
                      className="pro-slider w-24"
                    />
                    <span className="text-[10px] font-mono text-white/40 w-8">{zoom}x</span>
                  </div>
                </div>
                <div className="flex gap-6 items-center">
                  <div ref={waveformRef} className={cn(
                    "bg-black/40 rounded-[2rem] p-4 h-[100px] flex-1 flex items-center overflow-hidden transition-all duration-500 border border-white/5 shadow-inner",
                    effectValue < 0.5 && "brightness-150 shadow-[0_0_30px_rgba(255,255,255,0.05)]"
                  )} />
                  
                  {/* EQ Controls */}
                  <div className="flex gap-4 p-4 bg-white/[0.02] rounded-[2rem] border border-white/5 shadow-inner">
                    {(['low', 'mid', 'high'] as const).map((band) => (
                      <div key={band} className="flex flex-col items-center gap-2">
                        <div className="relative h-24 w-2 bg-white/5 rounded-full overflow-hidden flex flex-col-reverse shadow-inner">
                          <motion.div 
                            className={cn(
                              "w-full rounded-full shadow-[0_0_10px_currentColor]",
                              side === 'A' ? "bg-blue-500 text-blue-500/50" : "bg-pink-500 text-pink-500/50"
                            )}
                            animate={{ height: `${((eq[band] + 20) / 40) * 100}%` }}
                          />
                          <input 
                            type="range" 
                            min="-20" 
                            max="20" 
                            step="0.5"
                            value={eq[band]}
                            onChange={(e) => setEq({ ...eq, [band]: parseFloat(e.target.value) })}
                            className="absolute inset-0 w-full h-full opacity-0 cursor-pointer orientation-vertical"
                            style={{ appearance: 'slider-vertical' } as any}
                          />
                        </div>
                        <span className="text-[8px] font-black text-white/30 uppercase tracking-tighter">{band}</span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}

            <div className="flex items-center justify-between gap-6 bg-white/[0.02] p-4 rounded-[2rem] border border-white/5">
              <div className="flex items-center gap-4">
                <div className="flex items-center gap-2 bg-black/20 rounded-2xl p-2 border border-white/5">
                  <button 
                    onMouseDown={() => setBend(0.98)}
                    onMouseUp={() => setBend(1)}
                    onMouseLeave={() => setBend(1)}
                    onTouchStart={() => setBend(0.98)}
                    onTouchEnd={() => setBend(1)}
                    className="p-2 hover:bg-white/5 rounded-xl text-white/30 hover:text-white transition-all active:scale-90"
                    title="Pitch Bend Down"
                  >
                    <Minus size={14} />
                  </button>
                  <div className="flex flex-col items-center px-2 border-x border-white/5">
                    <div className="flex items-center gap-2">
                      <button 
                        onClick={() => onTrackChange({ ...track, playbackRate: Math.max(0.5, track.playbackRate - 0.001) })}
                        className="p-1 hover:bg-white/5 rounded-lg text-white/20 hover:text-white/60 transition-all"
                      >
                        <SkipBack size={12} />
                      </button>
                      <span className="text-xs font-mono font-bold w-14 text-center text-white/90 tabular-nums">{(track.playbackRate * 100).toFixed(1)}%</span>
                      <button 
                        onClick={() => onTrackChange({ ...track, playbackRate: Math.min(2, track.playbackRate + 0.001) })}
                        className="p-1 hover:bg-white/5 rounded-lg text-white/20 hover:text-white/60 transition-all"
                      >
                        <SkipForward size={12} />
                      </button>
                    </div>
                    <span className="text-[7px] font-black text-white/20 uppercase tracking-[0.2em] mt-0.5">Pitch Engine</span>
                  </div>
                  <button 
                    onMouseDown={() => setBend(1.02)}
                    onMouseUp={() => setBend(1)}
                    onMouseLeave={() => setBend(1)}
                    onTouchStart={() => setBend(1.02)}
                    onTouchEnd={() => setBend(1)}
                    className="p-2 hover:bg-white/5 rounded-xl text-white/30 hover:text-white transition-all active:scale-90"
                    title="Pitch Bend Up"
                  >
                    <Plus size={14} />
                  </button>
                </div>
                
                <div className="flex flex-col items-center">
                  <button 
                    onClick={() => (window as any).syncDecks?.(side)}
                    className={cn(
                      "px-5 py-2 rounded-xl text-[10px] font-black uppercase transition-all shadow-xl border relative overflow-hidden group",
                      side === 'A' 
                        ? "bg-blue-500/10 hover:bg-blue-500/20 border-blue-500/20 text-blue-400" 
                        : "bg-pink-500/10 hover:bg-pink-500/20 border-pink-500/20 text-pink-400"
                    )}
                  >
                    <motion.div 
                      className="absolute inset-0 bg-white/10 -translate-x-full group-hover:translate-x-full transition-transform duration-700 skew-x-12"
                    />
                    Sync
                  </button>
                  <span className="text-[7px] font-black text-white/20 uppercase mt-1 tracking-widest">Beat Match</span>
                </div>
              </div>

              <div className="flex gap-3">
                <button 
                  onClick={onTogglePlay}
                  className={cn(
                    "w-16 h-16 rounded-full flex items-center justify-center transition-all shadow-2xl border-4 border-white/5 hover:scale-105 active:scale-95",
                    side === 'A' ? "bg-blue-500 hover:bg-blue-400" : "bg-pink-500 hover:bg-pink-400"
                  )}
                >
                  {isPlaying ? <Pause fill="white" size={24} /> : <Play fill="white" size={24} className="ml-1" />}
                </button>
              </div>

              <div className="flex-1 flex flex-col gap-2">
                <div className="flex justify-between items-center px-1">
                  <Volume2 size={14} className="text-white/20" />
                  <span className="text-[10px] font-mono text-white/40">{Math.round(volume * 100)}%</span>
                </div>
                <div className="h-2 w-full bg-black/40 rounded-full overflow-hidden border border-white/5 shadow-inner">
                  <motion.div 
                    className={cn("h-full shadow-[0_0_15px_currentColor]", side === 'A' ? "bg-blue-500 text-blue-500/50" : "bg-pink-500 text-pink-500/50")} 
                    initial={{ width: 0 }}
                    animate={{ width: `${volume * 100}%` }}
                    transition={{ type: "spring", bounce: 0 }}
                  />
                </div>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Queue Section */}
      <div className="mt-6 pt-6 border-t border-white/5">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2">
            <Repeat size={14} className="text-white/20" />
            <span className="text-[10px] font-black text-white/30 uppercase tracking-[0.2em]">Upcoming Queue</span>
          </div>
          <span className="text-[10px] font-mono text-white/20 px-2 py-0.5 bg-white/5 rounded-full border border-white/5">{queue.length} tracks</span>
        </div>
        <div className="flex flex-col gap-2.5">
          {queue.length === 0 ? (
            <div className="py-6 text-center border-2 border-dashed border-white/[0.03] rounded-[1.5rem] bg-white/[0.01]">
              <p className="text-[10px] font-bold text-white/10 uppercase tracking-widest">No tracks in queue</p>
            </div>
          ) : (
            <div className="max-h-[160px] overflow-y-auto pr-2 flex flex-col gap-2 custom-scrollbar">
              {queue.map((t, i) => (
                <motion.div 
                  key={t.id}
                  initial={{ opacity: 0, x: -10 }}
                  animate={{ opacity: 1, x: 0 }}
                  className="flex items-center gap-4 bg-white/[0.03] p-3 rounded-2xl group border border-white/5 hover:bg-white/[0.06] transition-all"
                >
                  <div className="w-10 h-10 rounded-xl bg-white/5 flex items-center justify-center text-white/30 border border-white/5 group-hover:text-white/60 transition-colors">
                    {t.type === 'youtube' ? <Youtube size={16} /> : <Music size={16} />}
                  </div>
                  <div className="flex-1 overflow-hidden">
                    <p className="text-xs font-bold truncate text-white/70 group-hover:text-white transition-colors">{t.title}</p>
                    <p className="text-[8px] font-black text-white/20 uppercase tracking-tighter mt-0.5">Ready for Deck {side}</p>
                  </div>
                  <button 
                    onClick={() => onLoadFromQueue(i)}
                    className="opacity-0 group-hover:opacity-100 p-2 bg-white/10 hover:bg-white/20 rounded-xl transition-all hover:scale-110 active:scale-90 border border-white/10"
                  >
                    <ArrowRight size={14} className="text-white" />
                  </button>
                </motion.div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default function App() {
  console.log("Pulse Pro: App component is rendering...");
  const [trackA, setTrackA] = useState<Track | null>(null);
  const [trackB, setTrackB] = useState<Track | null>(null);
  const [isPlayingA, setIsPlayingA] = useState(false);
  const [isPlayingB, setIsPlayingB] = useState(false);
  const [crossfade, setCrossfade] = useState(0.5);
  const [autoFadeDuration, setAutoFadeDuration] = useState(60);
  const [isAutoFading, setIsAutoFading] = useState(false);
  const fadeInterval = useRef<number | null>(null);
  const [isMagicMixing, setIsMagicMixing] = useState(false);
  const [progressA, setProgressA] = useState(0);
  const [progressB, setProgressB] = useState(0);
  const [seekA, setSeekA] = useState<{ progress: number, timestamp: number } | undefined>();
  const [seekB, setSeekB] = useState<{ progress: number, timestamp: number } | undefined>();
  const [queueA, setQueueA] = useState<Track[]>([]);
  const [queueB, setQueueB] = useState<Track[]>([]);

  const addToQueueA = (t: Track) => setQueueA([...queueA, t]);
  const addToQueueB = (t: Track) => setQueueB([...queueB, t]);

  const loadFromQueueA = (index: number) => {
    const nextTrack = queueA[index];
    setTrackA(nextTrack);
    setQueueA(queueA.filter((_, i) => i !== index));
  };

  const loadFromQueueB = (index: number) => {
    const nextTrack = queueB[index];
    setTrackB(nextTrack);
    setQueueB(queueB.filter((_, i) => i !== index));
  };

  // Calculate beat-synced effect values
  const getEffectValue = (progress: number, track: Track | null) => {
    if (!isMagicMixing || !track || !track.bpm || !track.duration) return 1;
    const currentTime = progress * track.duration;
    const beatsPerSecond = track.bpm / 60;
    const beatCount = currentTime * beatsPerSecond;
    
    // Create a pulsing effect that syncs with the beat
    // This creates a "wobble" or "synth" sweep effect
    const pulse = (Math.sin(beatCount * Math.PI * 2) + 1) / 2; // 0 to 1
    
    // During Magic Mix, we modulate the filter
    // We want it to be mostly open but pulse shut on the beats
    return 0.3 + (pulse * 0.7);
  };

  const effectA = getEffectValue(progressA, trackA);
  const effectB = getEffectValue(progressB, trackB);

  const startAutoFade = (target: number) => {
    if (isAutoFading) return;
    setIsAutoFading(true);
    const start = crossfade;
    const startTime = Date.now();
    const duration = autoFadeDuration * 1000;

    const animate = () => {
      const elapsed = Date.now() - startTime;
      const progress = Math.min(elapsed / duration, 1);
      const current = start + (target - start) * progress;
      
      setCrossfade(current);

      if (progress < 1) {
        fadeInterval.current = requestAnimationFrame(animate);
      } else {
        setIsAutoFading(false);
      }
    };

    fadeInterval.current = requestAnimationFrame(animate);
  };

  const syncDecks = (sourceSide: 'A' | 'B') => {
    const sourceTrack = sourceSide === 'A' ? trackA : trackB;
    const targetTrack = sourceSide === 'A' ? trackB : trackA;
    const setTargetTrack = sourceSide === 'A' ? setTrackB : setTrackA;

    if (sourceTrack?.bpm && targetTrack?.originalBpm) {
      const newRate = sourceTrack.bpm / targetTrack.originalBpm;
      setTargetTrack({ ...targetTrack, playbackRate: newRate, bpm: sourceTrack.bpm });
      
      // Align beats
      setTimeout(() => syncPhase(sourceSide), 50);
    }
  };

  const syncPhase = (sourceSide: 'A' | 'B') => {
    const sourceProgress = sourceSide === 'A' ? progressA : progressB;
    const sourceTrack = sourceSide === 'A' ? trackA : trackB;
    const targetTrack = sourceSide === 'A' ? trackB : trackA;
    const setSeekTarget = sourceSide === 'A' ? setSeekB : setSeekA;

    if (sourceTrack?.bpm && targetTrack?.bpm && sourceTrack.duration && targetTrack.duration) {
      const sourceTime = sourceProgress * sourceTrack.duration;
      const beatDurationSource = 60 / sourceTrack.bpm;
      const phase = (sourceTime / beatDurationSource) % 1;
      
      const targetProgress = sourceSide === 'A' ? progressB : progressA;
      const targetTime = targetProgress * targetTrack.duration;
      const beatDurationTarget = 60 / targetTrack.bpm;
      
      const currentN = Math.floor(targetTime / beatDurationTarget);
      const newTargetTime = (currentN + phase) * beatDurationTarget;
      
      setSeekTarget({ progress: newTargetTime / targetTrack.duration, timestamp: Date.now() });
    }
  };

  const syncDecksGradual = (sourceSide: 'A' | 'B') => {
    const sourceTrack = sourceSide === 'A' ? trackA : trackB;
    const targetTrack = sourceSide === 'A' ? trackB : trackA;
    const setTargetTrack = sourceSide === 'A' ? setTrackB : setTrackA;

    if (sourceTrack?.bpm && targetTrack?.originalBpm) {
      const targetRate = sourceTrack.bpm / targetTrack.originalBpm;
      const currentRate = targetTrack.playbackRate;
      const steps = 100;
      const stepSize = (targetRate - currentRate) / steps;
      let currentStep = 0;

      const interval = setInterval(() => {
        currentStep++;
        const nextRate = currentRate + (stepSize * currentStep);
        setTargetTrack(prev => {
          if (!prev) return prev;
          return { ...prev, playbackRate: nextRate, bpm: Math.round(nextRate * prev.originalBpm!) };
        });

        if (currentStep >= steps) {
          clearInterval(interval);
        }
      }, 30); // ~3 seconds total for pitch transition
    }
  };

  const startMagicMix = () => {
    if (!trackA || !trackB || isMagicMixing) return;
    setIsMagicMixing(true);
    
    // Determine source and target
    const sourceSide = crossfade < 0.5 ? 'A' : 'B';
    
    // 1. Sync BPM gradually
    syncDecksGradual(sourceSide);
    
    // 2. Align beats
    setTimeout(() => syncPhase(sourceSide), 100);
    
    // 3. Start Auto Fade to the other side
    const target = sourceSide === 'A' ? 1 : 0;
    
    // Start the fade
    startAutoFade(target);
    
    // Reset Magic state after duration
    setTimeout(() => {
      setIsMagicMixing(false);
    }, autoFadeDuration * 1000);
  };

  const volA = (1 - crossfade) * (isMagicMixing ? (0.7 + (effectA * 0.3)) : 1.0);
  const volB = crossfade * (isMagicMixing ? (0.7 + (effectB * 0.3)) : 1.0);

  const syncBPM = () => {
    if (trackA?.bpm && trackB?.bpm) {
      const ratio = trackA.bpm / trackB.bpm;
      setTrackB({ ...trackB, playbackRate: ratio });
    }
  };

  useEffect(() => {
    (window as any).syncDecks = (side: 'A' | 'B') => {
      syncDecks(side);
    };
  }, [trackA, trackB]);

  return (
    <div className={cn(
      "min-h-screen bg-[#0a0a0c] text-white font-sans selection:bg-blue-500/30 transition-all duration-1000",
      isMagicMixing && "shadow-[inset_0_0_100px_rgba(59,130,246,0.2)]"
    )}>
      <AnimatePresence>
        {isMagicMixing && (
          <motion.div 
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 pointer-events-none z-[100] bg-gradient-to-t from-blue-500/5 to-pink-500/5 mix-blend-screen"
          >
            <div className="absolute inset-0 bg-[url('https://www.transparenttextures.com/patterns/stardust.png')] opacity-20 animate-pulse" />
          </motion.div>
        )}
      </AnimatePresence>

      <header className="border-b border-white/[0.05] bg-black/40 backdrop-blur-2xl sticky top-0 z-50 shadow-2xl">
        <div className="max-w-7xl mx-auto px-8 h-20 flex items-center justify-between">
          <div className="flex items-center gap-4">
            <div className="w-12 h-12 bg-gradient-to-br from-blue-600 to-pink-600 rounded-2xl flex items-center justify-center shadow-[0_0_30px_rgba(59,130,246,0.3)] relative group">
              <motion.div 
                animate={{ rotate: 360 }}
                transition={{ duration: 2, repeat: Infinity, ease: "linear" }}
                className="absolute inset-0 border-2 border-dashed border-white/20 rounded-2xl opacity-0 group-hover:opacity-100 transition-opacity"
              />
              <Zap size={28} fill="white" className="relative z-10" />
            </div>
            <div>
              <h1 className="text-3xl font-black tracking-tighter italic uppercase bg-gradient-to-r from-white via-white to-white/40 bg-clip-text text-transparent leading-none">
                Pulse Pro
              </h1>
              <p className="text-[8px] font-black text-white/20 uppercase tracking-[0.4em] mt-1">Advanced Mixing Engine</p>
            </div>
          </div>

          {/* Mix Duration Box at Top */}
          <div className="hidden lg:flex items-center gap-6 px-6 py-2 bg-white/[0.03] border border-white/[0.08] rounded-2xl shadow-inner">
            <div className="flex items-center gap-3">
              <Timer size={16} className="text-blue-400" />
              <span className="text-[10px] font-black text-white/40 uppercase tracking-widest">Mix Duration</span>
            </div>
            <div className="flex items-center gap-4 w-48">
              <input 
                type="range" 
                min="5" 
                max="120" 
                value={autoFadeDuration}
                onChange={(e) => setAutoFadeDuration(parseInt(e.target.value))}
                className="pro-slider flex-1"
              />
              <span className="text-[12px] font-mono font-bold text-blue-400 w-16 text-right tabular-nums">
                {Math.floor(autoFadeDuration / 60)}m {autoFadeDuration % 60}s
              </span>
            </div>
          </div>

          <div className="flex items-center gap-6">
            <div className="hidden md:flex items-center gap-3 px-4 py-2 bg-white/[0.03] border border-white/[0.08] rounded-2xl shadow-inner">
              <div className="w-2 h-2 bg-green-500 rounded-full animate-pulse shadow-[0_0_10px_rgba(34,197,94,0.5)]" />
              <span className="text-[10px] font-black text-white/40 uppercase tracking-widest">System Online</span>
            </div>
            <button className="p-3 text-white/30 hover:text-white hover:bg-white/5 rounded-2xl transition-all border border-transparent hover:border-white/10">
              <Settings size={22} />
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-6 py-8">
        {/* Match View / Beat Visualizer */}
        <div className={cn(
          "mb-10 rounded-[2.5rem] p-5 overflow-hidden relative h-28 flex flex-col justify-center transition-all duration-700 glass-panel",
          isMagicMixing && effectA < 0.5 && "border-blue-500/40 shadow-[0_0_50px_rgba(59,130,246,0.15)]"
        )}>
          <div className="absolute inset-y-0 left-1/2 w-1 bg-white/20 z-20 shadow-[0_0_20px_rgba(255,255,255,0.3)] rounded-full" />
          
          <div className="relative h-16 w-full overflow-hidden rounded-2xl bg-black/40 border border-white/5 shadow-inner">
            {/* Overlapping Phases */}
            <div className="absolute inset-0 flex flex-col">
              {/* Deck A Phase */}
              <motion.div 
                className="h-1/2 relative overflow-hidden"
                animate={{ x: `${(progressA * 100) % 100 - 100}%` }}
                transition={{ type: "tween", ease: "linear" }}
              >
                <div className="absolute inset-y-0 right-0 w-1.5 bg-blue-500 shadow-[0_0_20px_rgba(59,130,246,1)]" />
                <div className="absolute inset-0 bg-blue-500/5" />
              </motion.div>

              {/* Deck B Phase */}
              <motion.div 
                className="h-1/2 relative overflow-hidden"
                animate={{ x: `${(progressB * 100) % 100 - 100}%` }}
                transition={{ type: "tween", ease: "linear" }}
              >
                <div className="absolute inset-y-0 right-0 w-1.5 bg-pink-500 shadow-[0_0_20px_rgba(236,72,153,1)]" />
                <div className="absolute inset-0 bg-pink-500/5" />
              </motion.div>
            </div>

            {/* Grid Lines for Beats */}
            <div className="absolute inset-0 flex justify-between pointer-events-none opacity-10">
              {[...Array(40)].map((_, i) => (
                <div key={i} className="w-px h-full bg-white" />
              ))}
            </div>
          </div>

          <div className="mt-3 flex justify-between items-center px-4">
            <span className="text-[8px] font-black text-blue-500/60 uppercase tracking-[0.3em]">Signal A Phase</span>
            <div className="flex items-center gap-3 px-4 py-1.5 bg-white/[0.02] rounded-full border border-white/5">
              <div className={cn(
                "w-2 h-2 rounded-full transition-all duration-500",
                Math.abs(progressA % 0.25 - progressB % 0.25) < 0.02 ? "bg-green-400 shadow-[0_0_15px_rgba(74,222,128,1)] scale-150" : "bg-white/5"
              )} />
              <span className="text-[8px] font-black text-white/20 uppercase tracking-[0.4em]">Phase Lock</span>
            </div>
            <span className="text-[8px] font-black text-pink-500/60 uppercase tracking-[0.3em]">Signal B Phase</span>
          </div>
        </div>

        {/* Auto-Mixer Panel at Top */}
        <div className="mb-10 glass-panel rounded-[2.5rem] p-6 flex flex-col lg:flex-row items-center gap-8">
          <div className="flex-1 w-full flex flex-col items-center gap-2">
            <span className="text-[10px] font-black text-white/20 uppercase tracking-[0.4em]">Auto-Mixer</span>
            <div className="relative w-full h-12 bg-black/40 rounded-2xl border border-white/5 p-1.5 flex items-center overflow-hidden shadow-inner">
              <div className="absolute left-4 right-4 h-0.5 bg-white/5 rounded-full" />
              <motion.div 
                className="w-8 h-8 bg-white rounded-xl shadow-[0_0_20px_rgba(255,255,255,0.3)] z-10 border border-white/20 flex items-center justify-center" 
                animate={{ x: `${crossfade * (100 - 100/3)}%` }} 
                transition={{ type: "spring", bounce: 0.2, duration: 0.5 }} 
              >
                <div className="w-0.5 h-4 bg-black/20 rounded-full" />
              </motion.div>
              {isMagicMixing && (
                <motion.div 
                  className="absolute inset-0 bg-blue-500/5 flex items-center justify-center backdrop-blur-[2px]"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                >
                  <span className="text-[9px] font-black text-blue-400 uppercase tracking-[0.3em] animate-pulse">Remixing</span>
                </motion.div>
              )}
            </div>
            <div className="flex justify-between w-full px-4">
              <span className={cn("text-[12px] font-black transition-colors", crossfade < 0.3 ? "text-blue-400" : "text-white/10")}>A</span>
              <span className={cn("text-[12px] font-black transition-colors", crossfade > 0.7 ? "text-pink-400" : "text-white/10")}>B</span>
            </div>
          </div>

          <div className="w-full lg:w-64">
            <button 
              onClick={startMagicMix}
              disabled={!trackA || !trackB || isMagicMixing}
              className={cn(
                "w-full py-4 rounded-[1.5rem] border transition-all flex items-center justify-center gap-3 group relative overflow-hidden shadow-2xl",
                isMagicMixing 
                  ? "bg-gradient-to-br from-blue-600 to-purple-600 border-white/20 text-white" 
                  : "bg-white/[0.03] border-white/[0.08] text-white/40 hover:bg-white/[0.08] hover:text-white hover:border-white/20"
              )}
            >
              {isMagicMixing && (
                <motion.div 
                  className="absolute inset-0 bg-white/10"
                  animate={{ x: ['-100%', '100%'] }}
                  transition={{ repeat: Infinity, duration: 1.5, ease: "linear" }}
                />
              )}
              <Zap size={20} className={cn(
                "relative z-10 transition-all duration-500",
                isMagicMixing ? "animate-bounce text-yellow-400" : "group-hover:text-yellow-400 group-hover:scale-110"
              )} />
              <span className="text-[12px] font-black uppercase tracking-[0.3em] relative z-10">Magic Mix</span>
            </button>
          </div>

          <div className="w-full lg:w-80 grid grid-cols-2 gap-4">
            <div className="p-3 bg-black/40 rounded-2xl border border-white/5 flex flex-col gap-1 shadow-inner">
              <div className="flex justify-between items-center">
                <span className="text-[8px] font-black text-white/20 uppercase tracking-widest">Master BPM</span>
                <span className="text-[12px] font-mono font-bold text-blue-400 tabular-nums">{trackA?.bpm || 0}</span>
              </div>
              <div className="h-1 w-full bg-white/5 rounded-full overflow-hidden">
                <motion.div 
                  className="h-full bg-blue-500/40"
                  animate={{ width: `${Math.min((trackA?.bpm || 0) / 200 * 100, 100)}%` }}
                />
              </div>
            </div>
            <div className="p-3 bg-black/40 rounded-2xl border border-white/5 flex flex-col gap-1 shadow-inner">
              <div className="flex justify-between items-center">
                <span className="text-[8px] font-black text-white/20 uppercase tracking-widest">Pitch B</span>
                <span className="text-[12px] font-mono font-bold text-pink-400 tabular-nums">{trackB?.playbackRate?.toFixed(2) || "1.00"}</span>
              </div>
              <div className="h-1 w-full bg-white/5 rounded-full overflow-hidden">
                <motion.div 
                  className="h-full bg-pink-500/40"
                  animate={{ width: `${Math.min((trackB?.playbackRate || 1) / 2 * 100, 100)}%` }}
                />
              </div>
            </div>
          </div>
        </div>

        <div className="flex flex-col gap-8">
            <div className="w-full">
              <Deck 
                side="A" 
                track={trackA} 
                onTrackChange={setTrackA} 
                volume={volA} 
                isPlaying={isPlayingA} 
                onTogglePlay={() => setIsPlayingA(!isPlayingA)} 
                onSeek={setProgressA} 
                effectValue={effectA}
                queue={queueA}
                onAddToQueue={addToQueueA}
                onLoadFromQueue={loadFromQueueA}
                seekRequest={seekA}
              />
            </div>

            <div className="w-full">
              <Deck 
                side="B" 
                track={trackB} 
                onTrackChange={setTrackB} 
                volume={volB} 
                isPlaying={isPlayingB} 
                onTogglePlay={() => setIsPlayingB(!isPlayingB)} 
                onSeek={setProgressB} 
                effectValue={effectB}
                queue={queueB}
                onAddToQueue={addToQueueB}
                onLoadFromQueue={loadFromQueueB}
                seekRequest={seekB}
              />
            </div>
          </div>

        <div className="mt-12 grid grid-cols-1 md:grid-cols-3 gap-8">
          <div className="bg-white/5 border border-white/10 rounded-3xl p-6 flex items-center gap-4">
            <div className="w-12 h-12 bg-blue-500/10 rounded-2xl flex items-center justify-center text-blue-400">
              <Activity size={24} />
            </div>
            <div>
              <h4 className="text-sm font-bold uppercase tracking-tight">Signal Analysis</h4>
              <p className="text-xs text-white/40">Real-time RMS & Beat Detection</p>
            </div>
          </div>
          <div className="bg-white/5 border border-white/10 rounded-3xl p-6 flex items-center gap-4">
            <div className="w-12 h-12 bg-pink-500/10 rounded-2xl flex items-center justify-center text-pink-400">
              <Repeat size={24} />
            </div>
            <div>
              <h4 className="text-sm font-bold uppercase tracking-tight">Loop Engine</h4>
              <p className="text-xs text-white/40">Deterministic rhythmic looping</p>
            </div>
          </div>
          <div className="bg-white/5 border border-white/10 rounded-3xl p-6 flex items-center gap-4">
            <div className="w-12 h-12 bg-orange-500/10 rounded-2xl flex items-center justify-center text-orange-400">
              <Maximize2 size={24} />
            </div>
            <div>
              <h4 className="text-sm font-bold uppercase tracking-tight">Zero Latency</h4>
              <p className="text-xs text-white/40">Client-side processing only</p>
            </div>
          </div>
        </div>
      </main>

      <footer className="mt-20 border-t border-white/5 py-12">
        <div className="max-w-7xl mx-auto px-6 flex flex-col md:flex-row items-center justify-between gap-8">
          <div className="flex items-center gap-3 opacity-50">
            <Zap size={20} />
            <span className="text-sm font-bold tracking-tighter uppercase">Pulse Pro Signal Engine</span>
          </div>
          <p className="text-xs text-white/20">© 2026 Pulse Pro. No API Keys Required.</p>
        </div>
      </footer>
    </div>
  );
}
