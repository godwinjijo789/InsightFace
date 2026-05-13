import { useState, useRef, useEffect, useCallback } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Camera, RefreshCw, Loader2, Users, AlertCircle, CheckCircle2, Clock, Calendar, BookOpen, Settings2, Plus, X } from 'lucide-react';
import * as faceapi from 'face-api.js';
import { collection, getDocs, addDoc, query, where, serverTimestamp, setDoc, doc, getDoc } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { loadModels } from '../lib/face-api.utils';
import { format, parse } from 'date-fns';
import { cn } from '../lib/utils';

export default function Attendance() {
  const [loading, setLoading] = useState(true);
  const [students, setStudents] = useState<any[]>([]);
  const [faceMatcher, setFaceMatcher] = useState<faceapi.FaceMatcher | null>(null);
  const [marking, setMarking] = useState<string | null>(null);
  const [recentMarks, setRecentMarks] = useState<Set<string>>(new Set());
  const [isCameraOn, setIsCameraOn] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [attendanceType, setAttendanceType] = useState<'Daily' | 'Period'>('Daily');
  const [selectedPeriodId, setSelectedPeriodId] = useState<string | null>(null);
  const [timings, setTimings] = useState({
    dailyTimings: { start: '08:00', end: '10:00' },
    periods: [
      { id: 'p1', name: 'Period 1', start: '10:00', end: '11:00' },
      { id: 'p2', name: 'Period 2', start: '11:00', end: '12:00' }
    ]
  });
  const [isWithinWindow, setIsWithinWindow] = useState(true);

  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const recognitionInterval = useRef<any>(null);

  // Load students, models and timings
  useEffect(() => {
    async function init() {
      try {
        setLoading(true);
        await loadModels();
        
        const snapshot = await getDocs(collection(db, 'students'));
        const studentData = snapshot.docs.map(doc => doc.data());
        setStudents(studentData);

        if (studentData.length > 0) {
          const labeledDescriptors = studentData.map(student => {
            let embeddings: number[][];
            try {
              embeddings = typeof student.embeddings === 'string' 
                ? JSON.parse(student.embeddings) 
                : student.embeddings;
            } catch (e) {
              embeddings = [];
            }
            const descriptors = embeddings.map((arr: number[]) => new Float32Array(arr));
            return new faceapi.LabeledFaceDescriptors(student.registerNumber, descriptors);
          });
          setFaceMatcher(new faceapi.FaceMatcher(labeledDescriptors, 0.6));
        }

        // Fetch timings
        const timingsDoc = await getDoc(doc(db, 'settings', 'notifications'));
        if (timingsDoc.exists()) {
          const data = timingsDoc.data();
          setTimings({
            dailyTimings: data.dailyTimings || { start: '08:00', end: '10:00' },
            periods: data.periods || [
              { id: 'p1', name: 'Period 1', start: '10:00', end: '11:00' },
              { id: 'p2', name: 'Period 2', start: '11:00', end: '12:00' }
            ]
          });
        }
        
        setLoading(false);
      } catch (err: any) {
        setError('Failed to initialize: ' + err.message);
        setLoading(false);
      }
    }
    init();
  }, []);

  const startVideo = async () => {
    // If explicitly called by user, allow error if outside window
    // But for auto-start, we only launch if within window anyway
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: {} });
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        setIsCameraOn(true);
        setError(null);
      }
    } catch (err: any) {
      setError('Could not access camera. Please ensure you have given permission.');
    }
  };

  const stopVideo = () => {
    const stream = videoRef.current?.srcObject as MediaStream;
    stream?.getTracks().forEach(track => track.stop());
    setIsCameraOn(false);
    if (recognitionInterval.current) clearInterval(recognitionInterval.current);
  };

  const checkTiming = useCallback(() => {
    const now = new Date();
    const currentTimeStr = format(now, 'HH:mm');
    
    let windowActive = false;
    
    if (attendanceType === 'Daily') {
      const { start, end } = timings.dailyTimings;
      windowActive = currentTimeStr >= start && currentTimeStr <= end;
    } else {
      // Period mode: check if ANY period is currently active
      // or if one is selected, check that one
      if (selectedPeriodId) {
        const period = timings.periods.find(p => p.id === selectedPeriodId);
        if (period) {
          windowActive = currentTimeStr >= period.start && currentTimeStr <= period.end;
        }
      } else {
        // Find if we are currently in ANY period window and auto-select it if none selected
        const currentPeriod = timings.periods.find(p => currentTimeStr >= p.start && currentTimeStr <= p.end);
        if (currentPeriod) {
          windowActive = true;
          setSelectedPeriodId(currentPeriod.id);
        }
      }
    }
    
    setIsWithinWindow(windowActive);
    
    // Auto-launch camera if window becomes active and camera is off
    if (windowActive && !isCameraOn && !loading) {
      startVideo();
    } else if (!windowActive && isCameraOn) {
      // Optional: Auto-stop if window closes?
      // For now let's just let it run but maybe show a warning
    }
  }, [attendanceType, timings, selectedPeriodId, isCameraOn, loading]);

  useEffect(() => {
    checkTiming();
    const interval = setInterval(checkTiming, 30000); // Check every 30 seconds
    return () => clearInterval(interval);
  }, [checkTiming]);

  const saveTimings = async () => {
    try {
      const docRef = doc(db, 'settings', 'notifications');
      const snap = await getDoc(docRef);
      const existing = snap.exists() ? snap.data() : { enabled: true, reminderTime: '10:00', targetDepartments: [] };
      
      await setDoc(docRef, {
        ...existing,
        dailyTimings: timings.dailyTimings,
        periods: timings.periods
      });
      alert('Timings updated successfully!');
    } catch (err) {
      console.error('Failed to save timings', err);
      alert('Failed to save timings. Check permissions.');
    }
  };

  const addPeriod = () => {
    const newPeriod = {
      id: Math.random().toString(36).substr(2, 9),
      name: `Period ${timings.periods.length + 1}`,
      start: '09:00',
      end: '10:00'
    };
    setTimings({
      ...timings,
      periods: [...timings.periods, newPeriod]
    });
  };

  const removePeriod = (id: string) => {
    setTimings({
      ...timings,
      periods: timings.periods.filter(p => p.id !== id)
    });
    if (selectedPeriodId === id) setSelectedPeriodId(null);
  };

  const updatePeriod = (id: string, field: string, value: string) => {
    setTimings({
      ...timings,
      periods: timings.periods.map(p => p.id === id ? { ...p, [field]: value } : p)
    });
  };

  const markAttendance = async (studentId: string) => {
    if (recentMarks.has(studentId)) return;
    if (!isWithinWindow) return;

    try {
      setMarking(studentId);
      const student = students.find(s => s.registerNumber === studentId);
      if (!student) return;

      const today = format(new Date(), 'yyyy-MM-dd');
      
      // For Period attendance, we associate it with the specific period name
      const periodName = attendanceType === 'Period' 
        ? (timings.periods.find(p => p.id === selectedPeriodId)?.name || 'Period') 
        : 'Daily';

      // Check if already marked today for this TYPE and PERIOD/Daily in Firestore
      const q = query(
        collection(db, 'attendance'),
        where('studentId', '==', studentId),
        where('date', '==', today),
        where('type', '==', attendanceType),
        where('subPeriod', '==', periodName)
      );
      const existing = await getDocs(q);
      
      if (existing.empty) {
        await addDoc(collection(db, 'attendance'), {
          studentId,
          studentName: student.name,
          department: student.department,
          date: today,
          timestamp: serverTimestamp(),
          status: 'Present',
          type: attendanceType,
          subPeriod: periodName,
          confidence: 1.0
        });
        
        setRecentMarks(prev => new Set(prev).add(studentId));
        setTimeout(() => setMarking(null), 3000);
      } else {
        setRecentMarks(prev => new Set(prev).add(studentId));
        setMarking(null);
      }
    } catch (err: any) {
      console.error('Attendance marking failed', err);
      setMarking(null);
    }
  };

  const handleVideoPlay = () => {
    if (!faceMatcher || !canvasRef.current || !videoRef.current) return;

    const displaySize = { 
      width: videoRef.current.width, 
      height: videoRef.current.height 
    };
    faceapi.matchDimensions(canvasRef.current, displaySize);

    recognitionInterval.current = setInterval(async () => {
      if (!videoRef.current || !isWithinWindow) return;

      const detections = await faceapi
        .detectAllFaces(videoRef.current, new faceapi.TinyFaceDetectorOptions())
        .withFaceLandmarks()
        .withFaceDescriptors();

      const resizedDetections = faceapi.resizeResults(detections, displaySize);
      const results = resizedDetections.map(d => faceMatcher.findBestMatch(d.descriptor));

      const ctx = canvasRef.current!.getContext('2d');
      ctx!.clearRect(0, 0, displaySize.width, displaySize.height);

      results.forEach((result, i) => {
        const box = resizedDetections[i].detection.box;
        const label = result.toString();
        const drawBox = new faceapi.draw.DrawBox(box, { 
          label: label.includes('unknown') ? 'Unknown' : students.find(s => s.registerNumber === result.label)?.name || result.label,
          boxColor: label.includes('unknown') ? '#ef4444' : '#10b981'
        });
        drawBox.draw(canvasRef.current!);

        if (!label.includes('unknown') && result.distance < 0.5) {
          markAttendance(result.label);
        }
      });
    }, 1000);
  };

  useEffect(() => {
    return () => {
      if (recognitionInterval.current) clearInterval(recognitionInterval.current);
    };
  }, []);

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[60vh] space-y-4">
        <Loader2 className="animate-spin text-indigo-600" size={48} />
        <p className="text-xl font-medium text-gray-600">Initializing face matching engine...</p>
      </div>
    );
  }

  return (
    <div className="space-y-8">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold flex items-center">
            <Camera className="mr-3 text-indigo-600" size={32} />
            Live Attendance
          </h1>
          <p className="text-gray-500">Real-time face recognition and attendance logging.</p>
        </div>
        
        <div className="flex items-center gap-4">
          <div className="flex bg-gray-100 p-1 rounded-xl">
          <button
            onClick={() => setAttendanceType('Daily')}
            className={cn(
              "px-4 py-2 rounded-lg text-sm font-bold transition-all flex items-center gap-2",
              attendanceType === 'Daily' ? "bg-white text-indigo-600 shadow-sm" : "text-gray-500 hover:text-gray-700"
            )}
          >
            <Calendar size={18} />
            Daily
          </button>
          <button
            onClick={() => setAttendanceType('Period')}
            className={cn(
              "px-4 py-2 rounded-lg text-sm font-bold transition-all flex items-center gap-2",
              attendanceType === 'Period' ? "bg-white text-indigo-600 shadow-sm" : "text-gray-500 hover:text-gray-700"
            )}
          >
            <BookOpen size={18} />
            Period
          </button>
        </div>

        {attendanceType === 'Period' && timings.periods.length > 0 && (
          <select
            value={selectedPeriodId || ''}
            onChange={(e) => setSelectedPeriodId(e.target.value)}
            className="px-4 py-2 border border-gray-200 rounded-xl outline-none focus:ring-2 focus:ring-indigo-500 text-sm bg-white font-bold text-indigo-600"
          >
            <option value="">Select Period</option>
            {timings.periods.map(p => (
              <option key={p.id} value={p.id}>{p.name} ({p.start} - {p.end})</option>
            ))}
          </select>
        )}

          {!isCameraOn ? (
            <div className="flex gap-2">
              {students.length > 0 && (
                <button
                  onClick={() => window.location.reload()}
                  className="px-6 py-3 bg-white text-indigo-600 border border-indigo-200 rounded-xl font-bold hover:bg-indigo-50 transition-all flex items-center justify-center"
                  title="Retrain model with latest database"
                >
                  <RefreshCw className="mr-2" size={20} />
                  Retrain Model
                </button>
              )}
              <button
                onClick={startVideo}
                className={cn(
                  "px-6 py-3 text-white rounded-xl font-bold transition-all flex items-center justify-center",
                  isWithinWindow ? "bg-indigo-600 hover:bg-indigo-700" : "bg-gray-400 cursor-not-allowed"
                )}
              >
                <Camera className="mr-2" size={20} />
                Launch Camera
              </button>
            </div>
          ) : (
            <button
              onClick={stopVideo}
              className="px-6 py-3 bg-red-600 text-white rounded-xl font-bold hover:bg-red-700 transition-all flex items-center justify-center"
            >
              <RefreshCw className="mr-2" size={20} />
              Stop Camera
            </button>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
        {/* Camera Feed */}
        <div className="lg:col-span-2 relative bg-black rounded-3xl overflow-hidden aspect-video shadow-2xl border-4 border-white">
          {!isCameraOn && (
            <div className="absolute inset-0 flex flex-col items-center justify-center text-gray-500 p-8 text-center space-y-4">
              <Camera size={64} className="opacity-20" />
              <p className="text-lg">Camera is currently inactive. Click 'Launch Camera' to begin scanning.</p>
              {!isWithinWindow && (
                <p className="text-rose-500 font-bold bg-rose-50 px-4 py-2 rounded-xl border border-rose-100 flex items-center gap-2">
                  <Clock size={18} />
                  Currently outside {attendanceType} window
                </p>
              )}
            </div>
          )}
          
          <video
            ref={videoRef}
            autoPlay
            muted
            onPlay={handleVideoPlay}
            width="800"
            height="500"
            className="w-full h-full object-cover"
          />
          <canvas
            ref={canvasRef}
            className="absolute top-0 left-0 w-full h-full pointer-events-none"
          />

          {error && (
            <div className="absolute top-4 left-4 right-4 bg-red-500/90 text-white p-3 rounded-xl flex items-center space-x-2 backdrop-blur-sm">
              <AlertCircle size={20} />
              <span className="text-sm font-medium">{error}</span>
            </div>
          )}
        </div>

        {/* Sidebar Status */}
        <div className="space-y-6">
          <div className="bg-white p-6 rounded-2xl shadow-sm border border-gray-100">
            <h3 className="text-lg font-bold flex items-center mb-4">
              <Users className="mr-2 text-indigo-600" size={20} />
              Recognition State
            </h3>
            <div className="space-y-4">
              <div className="flex justify-between items-center text-sm">
                <span className="text-gray-500">Mode:</span>
                <span className="font-bold text-gray-900 group flex items-center gap-1">
                  {attendanceType === 'Daily' ? <Calendar size={14} /> : <BookOpen size={14} />}
                  {attendanceType} Attendance
                </span>
              </div>
              <div className="flex justify-between items-center text-sm">
                <span className="text-gray-500">Database Size:</span>
                <span className="font-bold text-gray-900">{students.length} Students</span>
              </div>
              <div className="flex justify-between items-center text-sm">
                <span className="text-gray-500">Camera Status:</span>
                <span className={cn(
                  "px-2 py-1 rounded-full text-xs font-bold",
                  isCameraOn ? "bg-emerald-100 text-emerald-700" : "bg-gray-100 text-gray-600"
                )}>
                  {isCameraOn ? 'ACTIVE' : 'INACTIVE'}
                </span>
              </div>
            </div>
          </div>

          <div className="bg-white p-6 rounded-2xl shadow-sm border border-gray-100">
            <h3 className="text-lg font-bold mb-4">Session Log (Today)</h3>
            <div className="space-y-3 max-h-64 overflow-y-auto pr-2 custom-scrollbar">
              <AnimatePresence mode="popLayout">
                {Array.from(recentMarks).reverse().map((id) => {
                  const student = students.find(s => s.registerNumber === id);
                  return (
                    <motion.div
                      key={id}
                      initial={{ opacity: 0, x: -20 }}
                      animate={{ opacity: 1, x: 0 }}
                      exit={{ opacity: 0, scale: 0.9 }}
                      className="p-3 bg-emerald-50 text-emerald-700 rounded-xl flex items-center border border-emerald-100"
                    >
                      <CheckCircle2 className="mr-3 flex-shrink-0" size={18} />
                      <div className="overflow-hidden">
                        <p className="text-sm font-bold truncate">{student?.name || id}</p>
                        <p className="text-[10px] opacity-75">Marked {attendanceType} Present</p>
                      </div>
                    </motion.div>
                  );
                })}
              </AnimatePresence>
              {recentMarks.size === 0 && (
                <p className="text-sm text-gray-400 text-center py-4">No activity yet</p>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Timing Configuration Section */}
      <div className="bg-white p-8 rounded-[3rem] border border-gray-100 shadow-xl space-y-8">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="space-y-1">
            <h2 className="text-2xl font-bold flex items-center gap-2">
              <Settings2 className="text-indigo-600" size={24} />
              Attendance Timing Schedule
            </h2>
            <p className="text-gray-500 text-sm">Define when students are allowed to mark attendance for each category.</p>
          </div>
          <button
            onClick={saveTimings}
            className="px-8 py-3 bg-indigo-600 text-white rounded-2xl font-bold hover:bg-indigo-700 transition-all shadow-lg shadow-indigo-100"
          >
            Update Permissions
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-8 font-sans">
          <div className="p-6 bg-indigo-50/50 rounded-[2rem] border border-indigo-100/50 space-y-4">
            <div className="flex items-center gap-3 mb-2">
              <div className="w-10 h-10 bg-indigo-100 rounded-xl flex items-center justify-center text-indigo-600">
                <Calendar size={20} />
              </div>
              <h3 className="text-lg font-bold">Daily Attendance</h3>
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-1">
                <label className="text-[10px] font-black text-indigo-400 uppercase tracking-widest pl-1">Starts At</label>
                <input 
                  type="time" 
                  value={timings.dailyTimings.start}
                  onChange={(e) => setTimings({...timings, dailyTimings: { ...timings.dailyTimings, start: e.target.value }})}
                  className="w-full px-4 py-3 bg-white border border-indigo-100 rounded-2xl outline-none focus:ring-2 focus:ring-indigo-500 transition-all"
                />
              </div>
              <div className="space-y-1">
                <label className="text-[10px] font-black text-indigo-400 uppercase tracking-widest pl-1">Ends At</label>
                <input 
                  type="time"
                  value={timings.dailyTimings.end}
                  onChange={(e) => setTimings({...timings, dailyTimings: { ...timings.dailyTimings, end: e.target.value }})}
                  className="w-full px-4 py-3 bg-white border border-indigo-100 rounded-2xl outline-none focus:ring-2 focus:ring-indigo-500 transition-all"
                />
              </div>
            </div>
          </div>

          <div className="p-6 bg-amber-50/50 rounded-[2rem] border border-amber-100/50 space-y-6">
            <div className="flex items-center justify-between gap-3 mb-2">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 bg-amber-100 rounded-xl flex items-center justify-center text-amber-600">
                  <BookOpen size={20} />
                </div>
                <h3 className="text-lg font-bold">Period Attendance</h3>
              </div>
              <button
                onClick={addPeriod}
                className="px-4 py-1.5 bg-amber-600 text-white rounded-lg text-xs font-black uppercase tracking-wider flex items-center gap-2 hover:bg-amber-700 transition-all"
              >
                <Plus size={14} />
                Add Period
              </button>
            </div>
            
            <div className="space-y-4 max-h-[400px] overflow-y-auto pr-2 custom-scrollbar">
              {timings.periods.map((period, index) => (
                <div key={period.id} className="p-4 bg-white rounded-2xl border border-amber-100 shadow-sm relative group">
                  <button
                    onClick={() => removePeriod(period.id)}
                    className="absolute -top-2 -right-2 w-6 h-6 bg-rose-500 text-white rounded-full flex items-center justify-center opacity-0 group-hover:opacity-100 transition-all shadow-lg"
                  >
                    <X size={12} />
                  </button>
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    <div className="space-y-1">
                      <label className="text-[10px] font-black text-amber-400 uppercase tracking-widest pl-1">Name</label>
                      <input 
                        type="text" 
                        value={period.name}
                        onChange={(e) => updatePeriod(period.id, 'name', e.target.value)}
                        className="w-full px-4 py-2 bg-amber-50/30 border border-amber-100 rounded-xl outline-none focus:ring-2 focus:ring-amber-500 transition-all text-sm font-bold"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-[10px] font-black text-amber-400 uppercase tracking-widest pl-1">Start</label>
                      <input 
                        type="time" 
                        value={period.start}
                        onChange={(e) => updatePeriod(period.id, 'start', e.target.value)}
                        className="w-full px-4 py-2 bg-amber-50/30 border border-amber-100 rounded-xl outline-none focus:ring-2 focus:ring-amber-500 transition-all text-sm"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-[10px] font-black text-amber-400 uppercase tracking-widest pl-1">End</label>
                      <input 
                        type="time" 
                        value={period.end}
                        onChange={(e) => updatePeriod(period.id, 'end', e.target.value)}
                        className="w-full px-4 py-2 bg-amber-50/30 border border-amber-100 rounded-xl outline-none focus:ring-2 focus:ring-amber-500 transition-all text-sm"
                      />
                    </div>
                  </div>
                </div>
              ))}
              {timings.periods.length === 0 && (
                <div className="text-center py-8 text-amber-400/60 font-medium italic text-sm">
                  No periods defined. Click "Add Period" to start.
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

