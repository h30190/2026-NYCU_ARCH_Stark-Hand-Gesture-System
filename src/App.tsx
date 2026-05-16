import React, { useEffect, useRef, useState, useCallback } from 'react';
import { FilesetResolver, HandLandmarker, NormalizedLandmark } from '@mediapipe/tasks-vision';
import { motion, AnimatePresence } from 'motion/react';
import { Activity, Target, Maximize2, MousePointer2, Layers, Cpu, ShieldCheck, Zap, Box } from 'lucide-react';
import { GestureEngine, GestureState, GestureType } from './lib/gestureEngine.ts';
import { OneEuroFilter } from './lib/smoothing.ts';
import Object3D from './components/Object3D.tsx';

const GESTURE_LABELS: Record<GestureType, string> = {
  NONE: 'IDLE',
  POINT: 'CURSOR_CONTROL',
  GRAB: 'OBJECT_LOCKED',
  EXPAND: 'SCALING_OPERATION',
  SCROLL: 'VIEW_SCROLL'
};

export default function App() {
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const handLandmarkerRef = useRef<HandLandmarker | null>(null);
  const requestRef = useRef<number>(null);
  const engineLeftRef = useRef(new GestureEngine());
  const engineRightRef = useRef(new GestureEngine());
  
  // Smoothing filters for both hands
  const cursorFilters = useRef({
    Left: { x: new OneEuroFilter(2.0, 0.01), y: new OneEuroFilter(2.0, 0.01) },
    Right: { x: new OneEuroFilter(2.0, 0.01), y: new OneEuroFilter(2.0, 0.01) }
  });
  const scaleFilters = useRef({
    Left: new OneEuroFilter(1.0, 0.01),
    Right: new OneEuroFilter(1.0, 0.01)
  });

  const [handStates, setHandStates] = useState<Record<string, GestureState>>({});
  const [smoothedHands, setSmoothedHands] = useState<Record<string, { x: number, y: number, scale: number }>>({});
  const [isCameraReady, setIsCameraReady] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Initialize MediaPipe
  const initMediaPipe = useCallback(async () => {
    try {
      const vision = await FilesetResolver.forVisionTasks(
        "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.0/wasm"
      );
      handLandmarkerRef.current = await HandLandmarker.createFromOptions(vision, {
        baseOptions: {
          modelAssetPath: `https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task`,
          delegate: "GPU"
        },
        runningMode: "VIDEO",
        numHands: 2
      });
      console.log('MediaPipe Hand Landmarker initialized (Dual Hand)');
    } catch (err) {
      console.error('Failed to init MediaPipe:', err);
      setError('System Error: Neural engine failure.');
    }
  }, []);

  // Initialize Camera
  const initCamera = useCallback(async () => {
    if (!videoRef.current) return;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { width: 1280, height: 720 }
      });
      videoRef.current.srcObject = stream;
      videoRef.current.onloadedmetadata = () => {
        videoRef.current?.play();
        setIsCameraReady(true);
      };
    } catch (err) {
      console.error('Camera error:', err);
      setError('Access Denied: Camera hardware not found.');
    }
  }, []);

  // Continuous Tracking Loop
  const trackingLoop = useCallback(() => {
    if (handLandmarkerRef.current && videoRef.current && videoRef.current.readyState >= 2) {
      const startTimeMs = performance.now();
      const results = handLandmarkerRef.current.detectForVideo(videoRef.current, startTimeMs);
      
      const canvas = canvasRef.current;
      const ctx = canvas?.getContext('2d');

      if (canvas && ctx) {
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        
        const newStates: Record<string, GestureState> = {};
        const newSmoothed: Record<string, { x: number, y: number, scale: number }> = {};

        if (results.landmarks && results.landmarks.length > 0) {
          results.landmarks.forEach((landmarks, idx) => {
            const handedness = results.handednesses[idx][0].categoryName; // 'Left' or 'Right'
            const engine = handedness === 'Left' ? engineLeftRef.current : engineRightRef.current;
            
            drawSkeleton(ctx, landmarks, handedness === 'Left' ? '#00f2ff' : '#ff4444');
            
            const state = engine.analyze(landmarks);
            newStates[handedness] = state;

            // Apply specific smoothing
            const hFilters = cursorFilters.current[handedness as 'Left' | 'Right'];
            const sFilter = scaleFilters.current[handedness as 'Left' | 'Right'];
            
            newSmoothed[handedness] = {
              x: hFilters.x.filter(state.cursor.x, startTimeMs),
              y: hFilters.y.filter(state.cursor.y, startTimeMs),
              scale: sFilter.filter(state.scale, startTimeMs)
            };
          });
        }
        setHandStates(newStates);
        setSmoothedHands(newSmoothed);
      }
    }
    requestRef.current = requestAnimationFrame(trackingLoop);
  }, []);

  const drawSkeleton = (ctx: CanvasRenderingContext2D, landmarks: NormalizedLandmark[], color: string) => {
    ctx.strokeStyle = color;
    ctx.lineWidth = 2;
    ctx.lineCap = 'round';
    ctx.shadowBlur = 10;
    ctx.shadowColor = color;

    const connections = [
      [0, 1, 2, 3, 4], [0, 5, 6, 7, 8], [0, 9, 10, 11, 12],
      [0, 13, 14, 15, 16], [0, 17, 18, 19, 20], [5, 9, 13, 17]
    ];

    connections.forEach(path => {
      ctx.beginPath();
      path.forEach((idx, i) => {
        const x = (1 - landmarks[idx].x) * ctx.canvas.width;
        const y = landmarks[idx].y * ctx.canvas.height;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      ctx.stroke();
    });

    landmarks.forEach(lm => {
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc((1 - lm.x) * ctx.canvas.width, lm.y * ctx.canvas.height, 2, 0, Math.PI * 2);
      ctx.fill();
    });
  };


  useEffect(() => {
    initMediaPipe();
    initCamera();
    return () => {
      if (requestRef.current) cancelAnimationFrame(requestRef.current);
    };
  }, [initMediaPipe, initCamera]);

  useEffect(() => {
    if (isCameraReady) {
      requestRef.current = requestAnimationFrame(trackingLoop);
    }
  }, [isCameraReady, trackingLoop]);

  return (
    <div className="relative w-screen h-screen bg-[#050505] text-[#A0A0A0] font-mono flex flex-col p-8 overflow-hidden border-4 border-[#1A1A1A]">
      {/* Background Grid Texture */}
      <div className="absolute inset-0 pointer-events-none opacity-5 bg-grid" />
      
      {/* Scanline Effect */}
      <div className="scanline" />

      {/* Top Header */}
      <header className="flex justify-between items-start border-b border-[#00F0FF]/20 pb-4 relative z-10">
        <div>
          <div className="text-[10px] uppercase tracking-[0.3em] text-[#00F0FF] font-bold mb-1">Stark Industries // H.G.I.S.</div>
          <h1 className="text-4xl font-light text-white tracking-tighter uppercase leading-none">Hand Gesture <span className="text-[#00F0FF]">Interaction System</span></h1>
        </div>
        <div className="text-right">
          <div className="inline-block px-3 py-1 border border-[#00F0FF]/30 text-[10px] font-mono text-[#00F0FF] mb-2 uppercase">Core_Target: v2.0.4 - {isCameraReady ? 'Live' : 'System_Init'}</div>
          <div className="text-[11px] font-mono opacity-50 uppercase tracking-widest">Neural Load: 12.4ms</div>
        </div>
      </header>

      {/* Main Content Area */}
      <main className="flex-1 grid grid-cols-12 gap-6 mt-6 relative z-10">
        
        {/* Left Column: Left Hand Data */}
        <section className="col-span-3 flex flex-col gap-4">
          <div className="bg-[#0A0A0A] border-l-2 border-[#00F0FF] p-4 h-fit">
            <h2 className="text-[12px] font-bold uppercase tracking-widest text-[#00F0FF] mb-3">L_HAND_TELEMETRY</h2>
            <div className="space-y-4">
              <HudDataPoint label="Expansion" value={handStates['Left']?.expansion.toFixed(3) || '0.000'} />
              <HudDataPoint label="Scale_Factor" value={smoothedHands['Left']?.scale.toFixed(3) || '1.000'} />
              <HudDataPoint label="State" value={GESTURE_LABELS[handStates['Left']?.type || 'NONE']} />
            </div>
          </div>
          
          <div className="bg-[#0A0A0A] border-l-2 border-[#00F0FF]/30 p-4 flex-1">
            <h2 className="text-[12px] font-bold uppercase tracking-widest text-white mb-3">System Logic</h2>
            <ul className="space-y-4">
              <HudListItem title="Neural_Sync" desc="Dual-hand operation active." active={Object.keys(handStates).length === 2} />
              <HudListItem title="Smoothing" desc="Adapative One-Euro filtering." active={true} />
              <HudListItem title="Clutch" desc="ROI central lock engaged." active={true} />
            </ul>
          </div>
        </section>

        {/* Center Column: HUD Visualization */}
        <section className="col-span-6 relative flex flex-col items-center justify-center border-x border-white/5">
          <div className="absolute top-0 left-0 text-[10px] font-mono text-[#00F0FF]/40">[ CAMERA_FEED_ALPHA ]</div>
          
          <div className="relative w-full h-[50vh] stark-glass rounded-lg overflow-hidden mt-4">
            <video 
              ref={videoRef} 
              className="absolute inset-0 w-full h-full object-cover opacity-20 transform scale-x-[-1]"
              muted 
              playsInline
            />
            <canvas 
              ref={canvasRef} 
              className="absolute inset-0 w-full h-full z-10"
              width={1280}
              height={720}
            />

            {/* Interaction Core Component */}
            <div className="absolute inset-0 z-20 pointer-events-none">
                <Object3D 
                  rotation={{
                    x: (smoothedHands['Right']?.y || smoothedHands['Left']?.y || 0.5) * Math.PI - Math.PI / 2,
                    y: (smoothedHands['Right']?.x || smoothedHands['Left']?.x || 0.5) * Math.PI * 2,
                    z: 0
                  }}
                  scale={(smoothedHands['Right']?.scale || smoothedHands['Left']?.scale || 1)}
                  isLocked={handStates['Right']?.isLocked || handStates['Left']?.isLocked || false}
                />
            </div>
          </div>

          <div className="mt-8 text-center flex flex-col items-center">
            <div className="text-[10px] uppercase tracking-widest text-[#00F0FF] mb-1">Active Neural Nodes</div>
            <div className="text-2xl font-mono text-white tracking-widest glow-text">
              {Object.keys(handStates).length} HANDS_DETECTED
            </div>
            
            <div className="mt-4 grid grid-cols-2 gap-4 w-64">
              {['Left', 'Right'].map(h => (
                <div key={h} className={`h-1 rounded-full overflow-hidden ${handStates[h] ? 'bg-white/10' : 'bg-transparent'}`}>
                  <motion.div 
                    animate={{ width: `${(handStates[h]?.expansion || 0) * 100}%` }}
                    className={`h-full ${h === 'Left' ? 'bg-[#00F0FF]' : 'bg-[#ff4444]'}`} 
                  />
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Right Column: Right Hand Data */}
        <section className="col-span-3 flex flex-col gap-4 text-right">
          <div className="bg-[#0A0A0A] border-r-2 border-[#ff4444] p-4 h-fit">
            <h2 className="text-[12px] font-bold uppercase tracking-widest text-[#ff4444] mb-3">R_HAND_TELEMETRY</h2>
            <div className="space-y-4">
              <HudDataPoint label="Expansion" value={handStates['Right']?.expansion.toFixed(3) || '0.000'} align="right" />
              <HudDataPoint label="Scale_Factor" value={smoothedHands['Right']?.scale.toFixed(3) || '1.000'} align="right" />
              <HudDataPoint label="State" value={GESTURE_LABELS[handStates['Right']?.type || 'NONE']} align="right" />
            </div>
          </div>
          
          <div className="bg-[#111] p-4 flex-1 border-r-2 border-white/5">
            <h2 className="text-[12px] font-bold uppercase tracking-widest text-white mb-4">Matrix State</h2>
            <div className="space-y-1">
              <MatrixItem label="Point" effect="XY" active={Object.values(handStates).some(s => s.type === 'POINT')} />
              <MatrixItem label="Grab" effect="Lock" active={Object.values(handStates).some(s => s.type === 'GRAB')} />
              <MatrixItem label="Expand" effect="Zoom" active={Object.values(handStates).some(s => s.type === 'EXPAND')} />
            </div>
          </div>
        </section>

      </main>

      {/* Footer Bar */}
      <footer className="mt-6 pt-4 border-t border-white/5 flex justify-between items-center relative z-10">
        <div className="flex gap-12 text-[10px]">
          <FooterStat label="System" value="NOMINAL" color="text-green-500" />
          <FooterStat label="L_Hand" value={handStates['Left'] ? 'TRACKING' : 'OFFLINE'} color={handStates['Left'] ? 'text-[#00F0FF]' : 'text-white/20'} />
          <FooterStat label="R_Hand" value={handStates['Right'] ? 'TRACKING' : 'OFFLINE'} color={handStates['Right'] ? 'text-[#ff4444]' : 'text-white/20'} />
        </div>
        <div className="text-[9px] font-mono tracking-[0.4em] opacity-30 uppercase">Confidential Document // Mark LXXXV</div>
      </footer>

      {/* Virtual Cursors */}
      {['Left', 'Right'].map(h => smoothedHands[h] && (
        <motion.div
          key={h}
          animate={{ 
            x: (1 - smoothedHands[h].x) * window.innerWidth, 
            y: smoothedHands[h].y * window.innerHeight 
          }}
          transition={{ type: 'spring', damping: 20, stiffness: 150 }}
          className="fixed top-0 left-0 w-6 h-6 pointer-events-none z-[100] mix-blend-difference"
        >
          <div className="relative">
            <div className={`w-4 h-4 border-t border-l absolute top-0 left-0 ${h === 'Left' ? 'border-[#00F0FF]' : 'border-[#ff4444]'}`} />
            <div className={`w-1 h-1 absolute top-0 left-0 ${h === 'Left' ? 'bg-[#00F0FF]' : 'bg-[#ff4444]'}`} />
          </div>
        </motion.div>
      ))}


      {/* Error Overlay */}
      {error && (
        <div className="fixed inset-0 bg-[#050505]/95 flex items-center justify-center z-[200] backdrop-blur-xl">
          <div className="text-center p-8 border border-red-500/30 rounded-lg bg-red-500/5 max-w-sm">
            <h2 className="text-lg font-bold text-red-500 mb-2 uppercase tracking-widest">System Failure</h2>
            <p className="text-[11px] text-red-400/80 mb-6 font-mono">{error}</p>
            <button 
              onClick={() => window.location.reload()}
              className="px-8 py-2 border border-red-500/50 text-red-500 text-[10px] tracking-widest hover:bg-red-500/10 transition-all font-bold uppercase"
            >
              Retry_Initialization
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

function HudDataPoint({ label, value, align = "left" }: { label: string, value: string, align?: "left" | "right" }) {
  return (
    <div className={`flex flex-col ${align === 'right' ? 'items-end' : 'items-start'}`}>
      <span className="text-[9px] uppercase tracking-tighter opacity-40">{label}</span>
      <span className="text-[14px] font-mono text-white glow-text">{value}</span>
    </div>
  );
}

function HudListItem({ title, desc, active }: { title: string, desc: string, active: boolean }) {
  return (
    <li className="flex gap-3">
      <div className={`w-1 h-1 mt-1.5 shrink-0 ${active ? 'bg-[#00F0FF]' : 'bg-white/10'}`} />
      <div className="text-[11px]">
        <strong className={`block uppercase ${active ? 'text-white' : 'opacity-30'}`}>{title}</strong>
        <span className="opacity-50">{desc}</span>
      </div>
    </li>
  );
}

function MatrixItem({ label, effect, active }: { label: string, effect: string, active: boolean }) {
  return (
    <div className={`flex justify-between items-center p-2 border-b border-white/5 transition-all
      ${active ? 'bg-[#00F0FF]/10 border-[#00F0FF]/30' : 'opacity-40'}`}>
      <span className={`text-[11px] font-bold uppercase ${active ? 'text-[#00F0FF]' : 'text-white'}`}>{label}</span>
      <span className={`text-[10px] font-mono ${active ? 'text-[#00F0FF]' : ''}`}>{effect}</span>
    </div>
  );
}

function FooterStat({ label, value, color = "text-white" }: { label: string, value: string, color?: string }) {
  return (
    <div className="flex flex-col">
      <span className="text-[9px] uppercase tracking-wider opacity-40">{label}</span>
      <span className={`text-[10px] font-mono ${color}`}>{value}</span>
    </div>
  );
}


