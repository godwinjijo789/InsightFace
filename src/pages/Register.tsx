import React, { useState, useRef, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { UserPlus, Upload, Camera, Loader2, CheckCircle2, AlertCircle, X, Info, Users, Search, User, Trash2, Edit3 } from 'lucide-react';
import { collection, setDoc, doc, getDocs, query, where, serverTimestamp, deleteDoc } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { loadModels, validateFace } from '../lib/face-api.utils';
import { cn } from '../lib/utils';

interface RegistrationImage {
  id: string;
  file: File;
  url: string;
  status: 'checking' | 'good' | 'warning' | 'error';
  message: string;
  descriptor?: number[];
}

export default function Register() {
  const [formData, setFormData] = useState({
    registerNumber: '',
    name: '',
    department: '',
    mobileNumber: '',
    email: '',
    parentMobile: ''
  });
  const [registrationImages, setRegistrationImages] = useState<RegistrationImage[]>([]);
  const [students, setStudents] = useState<any[]>([]);
  const [loadingStudents, setLoadingStudents] = useState(true);
  const [selectedStudent, setSelectedStudent] = useState<any | null>(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [editingStudent, setEditingStudent] = useState<any | null>(null);
  const [loading, setLoading] = useState(false);
  const [modelsReady, setModelsReady] = useState(false);
  const [status, setStatus] = useState<{ type: 'success' | 'error'; message: string } | null>(null);
  const [showSuccess, setShowSuccess] = useState(false);
  const [isUpdatingStudent, setIsUpdatingStudent] = useState(false);
  
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    loadModels().then(() => setModelsReady(true));
    fetchStudents();
    return () => {
      // Cleanup URLs
      registrationImages.forEach(img => URL.revokeObjectURL(img.url));
    };
  }, []);

  const [showCamera, setShowCamera] = useState(false);
  const [isCapturing, setIsCapturing] = useState(false);
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  const fetchStudents = async () => {
    setLoadingStudents(true);
    try {
      const snapshot = await getDocs(collection(db, 'students'));
      const data = snapshot.docs.map(doc => ({
        id: doc.id,
        ...doc.data()
      }));
      setStudents(data);
    } catch (err) {
      console.error('Failed to fetch students', err);
    } finally {
      setLoadingStudents(false);
    }
  };

  const handleDeleteStudent = async (id: string, name: string) => {
    if (!window.confirm(`Delete student record for ${name}? This cannot be undone.`)) return;
    
    setLoadingStudents(true);
    try {
      console.log(`Attempting to delete student with ID: ${id}`);
      await deleteDoc(doc(db, 'students', id));
      console.log(`Successfully deleted student: ${id}`);
      
      // Update local state immediately for better UX
      setStudents(prev => prev.filter(s => s.id !== id));
      
      setStatus({ type: 'success', message: `Student ${name} deleted successfully.` });
      setTimeout(() => setStatus(null), 3000);
    } catch (err: any) {
      console.error('Delete failed', err);
      // Ensure alert is shown BEFORE throwing or instead of throwing if we want to proceed
      alert(`Failed to delete student: ${err.message || 'Permission denied'}`);
      handleFirestoreError(err, OperationType.DELETE, `students/${id}`);
    } finally {
      setLoadingStudents(false);
    }
  };

  const startCamera = async () => {
    try {
      setShowCamera(true);
      setIsCapturing(true);
      // Wait for state update so video element is rendered
      setTimeout(async () => {
        try {
          const stream = await navigator.mediaDevices.getUserMedia({ 
            video: { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 720 } } 
          });
          if (videoRef.current) {
            videoRef.current.srcObject = stream;
          }
        } catch (e) {
          console.error("Stream failed", e);
          setShowCamera(false);
          setIsCapturing(false);
        }
      }, 100);
    } catch (err) {
      console.error("Camera access denied", err);
      alert("Please grant camera permissions.");
    }
  };

  const stopCamera = () => {
    if (videoRef.current && videoRef.current.srcObject) {
      const tracks = (videoRef.current.srcObject as MediaStream).getTracks();
      tracks.forEach(track => track.stop());
      videoRef.current.srcObject = null;
    }
    setShowCamera(false);
    setIsCapturing(false);
  };

  const capturePhoto = () => {
    if (videoRef.current && canvasRef.current) {
      const video = videoRef.current;
      const canvas = canvasRef.current;
      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        // Mirror the capture to match the mirrored preview
        ctx.translate(canvas.width, 0);
        ctx.scale(-1, 1);
        ctx.drawImage(video, 0, 0);
        canvas.toBlob(async (blob) => {
          if (blob) {
            const file = new File([blob], `capture_${Date.now()}.jpg`, { type: 'image/jpeg' });
            validateAndAddImage(file);
            stopCamera();
          }
        }, 'image/jpeg');
      }
    }
  };

  const validateAndAddImage = async (file: File) => {
    const id = Math.random().toString(36).substr(2, 9);
    const url = URL.createObjectURL(file);
    
    setRegistrationImages(prev => [...prev, {
      id,
      file,
      url,
      status: 'checking',
      message: 'Analyzing image quality...'
    }]);

    try {
      const img = new Image();
      img.src = url;
      await new Promise((resolve, reject) => {
        img.onload = resolve;
        img.onerror = reject;
      });

      const result = await validateFace(img);
      
      setRegistrationImages(prev => prev.map(item => 
        item.id === id 
          ? { 
              ...item, 
              status: result.status as any, 
              message: result.message, 
              descriptor: result.descriptor ? Array.from(result.descriptor) : undefined 
            } 
          : item
      ));
    } catch (err) {
      setRegistrationImages(prev => prev.map(item => 
        item.id === id 
          ? { ...item, status: 'error', message: 'Failed to process image.' } 
          : item
      ));
    }
  };

  const handleImageChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && modelsReady) {
      const files = Array.from(e.target.files) as File[];
      for (const file of files) {
        await validateAndAddImage(file);
      }
    } else if (!modelsReady) {
      setStatus({ type: 'error', message: 'Please wait for models to load before uploading images.' });
    }
  };

  const removeImage = (id: string) => {
    if (!window.confirm('Are you sure you want to remove this photo?')) return;
    setRegistrationImages((prev) => {
      const filtered = prev.filter((img) => img.id !== id);
      const removed = prev.find(img => img.id === id);
      if (removed) URL.revokeObjectURL(removed.url);
      return filtered;
    });
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    processSubmission();
  };

  const processSubmission = async () => {
    if (!modelsReady) return;

    const validImages = registrationImages.filter(img => img.status === 'good' || img.status === 'warning');
    
    if (validImages.length === 0) {
      setStatus({ type: 'error', message: 'Please upload at least one valid face photo with a clear detection.' });
      return;
    }

    setLoading(true);
    setStatus(null);

    try {
      // 1. Check for duplicates
      const q = query(collection(db, 'students'), where('registerNumber', '==', formData.registerNumber));
      const querySnapshot = await getDocs(q);
      if (!querySnapshot.empty) {
        throw new Error('A student with this Register Number already exists.');
      }

      // 2. Get embeddings from our validated list
      const embeddings = validImages
        .filter(img => img.descriptor)
        .map(img => img.descriptor!);

      if (embeddings.length === 0) {
        throw new Error('Could not extract embeddings from the uploaded images.');
      }

      // 3. Save to Firestore
      const firstImage = validImages[0].url; 
      // We can't use blob URL as it's temporary. Let's convert to base64 for profile storage
      const canvas = document.createElement('canvas');
      const img = new Image();
      
      const profilePhoto = await new Promise<string>((resolve) => {
        img.onload = () => {
          canvas.width = 200;
          canvas.height = 200;
          const ctx = canvas.getContext('2d');
          ctx?.drawImage(img, 0, 0, 200, 200);
          resolve(canvas.toDataURL('image/jpeg', 0.7));
        };
        img.onerror = () => resolve('');
        img.src = firstImage;
      });

      const studentData = {
        ...formData,
        embeddings: JSON.stringify(embeddings),
        createdAt: serverTimestamp(),
        photoUrls: [],
        profilePhoto 
      };

      const studentDocPath = `students/${formData.registerNumber}`;
      try {
        await setDoc(doc(db, 'students', formData.registerNumber), studentData);
      } catch (e) {
        handleFirestoreError(e, OperationType.WRITE, studentDocPath);
      }

      setStatus({ type: 'success', message: 'Student registered successfully!' });
      setShowSuccess(true);
      setTimeout(() => {
        setShowSuccess(false);
        setStatus(null);
      }, 3000);
      
      setFormData({ registerNumber: '', name: '', department: '', mobileNumber: '', email: '', parentMobile: '' });
      setRegistrationImages([]);
      fetchStudents();
      
    } catch (error: any) {
      if (error instanceof Error) {
        setStatus({ type: 'error', message: error.message });
      } else {
        handleFirestoreError(error, OperationType.CREATE, 'students');
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="max-w-5xl mx-auto space-y-8">
      <div className="flex items-center space-x-4 mb-4">
        <div className="p-3 bg-indigo-100 text-indigo-600 rounded-2xl">
          <UserPlus size={32} />
        </div>
        <div>
          <h1 className="text-3xl font-bold">Register Student</h1>
          <p className="text-gray-500">Add a new student with real-time face validation.</p>
        </div>
      </div>

      {!modelsReady && (
        <div className="bg-indigo-50 border border-indigo-100 rounded-xl p-4 flex items-center text-indigo-700 animate-pulse">
          <Loader2 className="animate-spin mr-3" size={20} />
          <span className="font-medium">Initializing AI models... This helps analyze photo quality in real-time.</span>
        </div>
      )}

      {status && (
        <motion.div
          initial={{ opacity: 0, y: -10 }}
          animate={{ opacity: 1, y: 0 }}
          className={cn(
            "p-4 rounded-xl flex items-center border",
            status.type === 'success' ? "bg-emerald-50 border-emerald-100 text-emerald-700" : "bg-red-50 border-red-100 text-red-700"
          )}
        >
          {status.type === 'success' ? <CheckCircle2 className="mr-3" size={20} /> : <AlertCircle className="mr-3" size={20} />}
          {status.message}
        </motion.div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
        <div className="lg:col-span-5">
          <form onSubmit={handleSubmit} className="space-y-6 bg-white p-8 rounded-2xl shadow-sm border border-gray-100 sticky top-24">
            <h3 className="text-lg font-bold flex items-center gap-2 mb-2">
              <Info className="text-indigo-600" size={20} />
              Basic Information
            </h3>
            
            <div className="space-y-4">
              <div className="space-y-2">
                <label className="text-sm font-semibold text-gray-700">Register Number</label>
                <input
                  required
                  type="text"
                  value={formData.registerNumber}
                  onChange={(e) => setFormData({ ...formData, registerNumber: e.target.value })}
                  className="w-full px-4 py-3 rounded-xl border border-gray-200 focus:ring-2 focus:ring-indigo-500 focus:border-transparent transition-all outline-none"
                  placeholder="e.g. STU12345"
                />
              </div>
              <div className="space-y-2">
                <label className="text-sm font-semibold text-gray-700">Full Name</label>
                <input
                  required
                  type="text"
                  value={formData.name}
                  onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                  className="w-full px-4 py-3 rounded-xl border border-gray-200 focus:ring-2 focus:ring-indigo-500 focus:border-transparent transition-all outline-none"
                  placeholder="John Doe"
                />
              </div>
              <div className="space-y-2">
                <label className="text-sm font-semibold text-gray-700">Department</label>
                <select
                  required
                  value={formData.department}
                  onChange={(e) => setFormData({ ...formData, department: e.target.value })}
                  className="w-full px-4 py-3 rounded-xl border border-gray-200 focus:ring-2 focus:ring-indigo-500 focus:border-transparent transition-all outline-none bg-white"
                >
                  <option value="">Select Department</option>
                  <option value="Computer Science">Computer Science</option>
                  <option value="Electrical">Electrical</option>
                  <option value="Mechanical">Mechanical</option>
                  <option value="Civil">Civil</option>
                  <option value="Physics">Physics</option>
                </select>
              </div>
              <div className="space-y-2">
                <label className="text-sm font-semibold text-gray-700">Mobile Number</label>
                <input
                  required
                  type="tel"
                  value={formData.mobileNumber}
                  onChange={(e) => setFormData({ ...formData, mobileNumber: e.target.value })}
                  className="w-full px-4 py-3 rounded-xl border border-gray-200 focus:ring-2 focus:ring-indigo-500 focus:border-transparent transition-all outline-none"
                  placeholder="9876543210"
                />
              </div>
              <div className="space-y-2">
                <label className="text-sm font-semibold text-gray-700">Parent/Student Email</label>
                <input
                  type="email"
                  value={formData.email}
                  onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                  className="w-full px-4 py-3 rounded-xl border border-gray-200 focus:ring-2 focus:ring-indigo-500 focus:border-transparent transition-all outline-none"
                  placeholder="parent@example.com"
                />
              </div>
              <div className="space-y-2">
                <label className="text-sm font-semibold text-gray-700">Parent Mobile Number</label>
                <input
                  type="tel"
                  value={formData.parentMobile}
                  onChange={(e) => setFormData({ ...formData, parentMobile: e.target.value })}
                  className="w-full px-4 py-3 rounded-xl border border-gray-200 focus:ring-2 focus:ring-indigo-500 focus:border-transparent transition-all outline-none"
                  placeholder="Parent Mobile"
                />
              </div>
            </div>

            <button
              disabled={loading || !modelsReady || registrationImages.some(img => img.status === 'checking')}
              type="submit"
              className="w-full py-4 bg-indigo-600 text-white rounded-xl font-bold shadow-lg shadow-indigo-200 hover:bg-indigo-700 disabled:opacity-50 disabled:cursor-not-allowed transition-all flex items-center justify-center space-x-2"
            >
              {loading ? <Loader2 className="animate-spin" size={20} /> : <UserPlus size={20} />}
              <span>{loading ? 'Processing...' : 'Complete Registration'}</span>
            </button>
          </form>
        </div>

        <div className="lg:col-span-7 space-y-6">
          <div className="flex flex-col gap-4">
            <div
              onClick={() => modelsReady && fileInputRef.current?.click()}
              className={cn(
                "border-2 border-dashed rounded-2xl p-8 text-center transition-all cursor-pointer group flex-1",
                modelsReady ? "border-gray-300 hover:border-indigo-400 hover:bg-indigo-50" : "border-gray-200 bg-gray-50 opacity-50 cursor-not-allowed"
              )}
            >
              <input
                type="file"
                ref={fileInputRef}
                onChange={handleImageChange}
                multiple
                accept="image/*"
                className="hidden"
              />
              <div className="bg-gray-100 w-12 h-12 rounded-full flex items-center justify-center mx-auto mb-4 group-hover:bg-indigo-100 transition-colors">
                <Upload className="text-gray-500 group-hover:text-indigo-600" size={24} />
              </div>
              <h3 className="text-lg font-bold">Upload Photos</h3>
              <p className="text-gray-500 mt-1 text-sm">Upload multiple photos for better accuracy.</p>
            </div>

            <div className="flex flex-col gap-4">
              {!showCamera ? (
                <button
                  type="button"
                  onClick={startCamera}
                  disabled={!modelsReady}
                  className={cn(
                    "border-2 border-dashed rounded-2xl p-8 text-center transition-all cursor-pointer group flex-1",
                    modelsReady ? "border-gray-200 hover:border-indigo-400 hover:bg-indigo-50 text-gray-900 bg-white" : "border-gray-100 bg-gray-50 opacity-50 cursor-not-allowed text-gray-400"
                  )}
                >
                  <div className="bg-gray-50 w-12 h-12 rounded-full flex items-center justify-center mx-auto mb-4 group-hover:bg-indigo-100 transition-colors shadow-sm">
                    <Camera className="text-gray-400 group-hover:text-indigo-600" size={24} />
                  </div>
                  <h3 className="text-lg font-bold">Take Registration Photo</h3>
                  <p className="mt-1 text-sm opacity-60">Use your camera for real-time validation.</p>
                </button>
              ) : (
                <motion.div 
                  initial={{ opacity: 0, scale: 0.95 }}
                  animate={{ opacity: 1, scale: 1 }}
                  className="bg-black rounded-3xl overflow-hidden relative aspect-video shadow-2xl border-4 border-white"
                >
                  <video 
                    ref={videoRef} 
                    autoPlay 
                    playsInline 
                    muted 
                    className="w-full h-full object-cover scale-x-[-1]"
                  />
                  <div className="absolute inset-0 pointer-events-none flex items-center justify-center">
                    <div className="w-40 h-56 border-2 border-white/40 border-dashed rounded-[2.5rem] shadow-[0_0_0_1000px_rgba(0,0,0,0.5)]">
                      <div className="absolute inset-0 border-2 border-indigo-500 rounded-[2.5rem] animate-pulse opacity-50" />
                    </div>
                  </div>
                  
                  <div className="absolute bottom-6 left-0 right-0 px-6 flex justify-between items-center">
                    <button 
                      type="button"
                      onClick={stopCamera}
                      className="w-12 h-12 flex items-center justify-center bg-white/10 backdrop-blur-xl rounded-full text-white hover:bg-white/20 transition-all border border-white/20"
                    >
                      <X size={24} />
                    </button>
                    
                    <button
                      type="button"
                      onClick={capturePhoto}
                      className="h-14 px-8 bg-indigo-600 text-white rounded-2xl font-black shadow-xl hover:bg-indigo-700 transition-all flex items-center gap-3 transform hover:scale-105 active:scale-95 border-b-4 border-indigo-800"
                    >
                      <Camera size={24} />
                      CAPTURE NOW
                    </button>
                    
                    <div className="w-12" /> {/* Spacer */}
                  </div>
                  
                  <div className="absolute top-6 left-1/2 -translate-x-1/2 bg-black/40 backdrop-blur-md px-4 py-2 rounded-full border border-white/10">
                    <span className="text-[10px] text-white font-black uppercase tracking-[0.2em] whitespace-nowrap">Center your face in the box</span>
                  </div>

                  <canvas ref={canvasRef} className="hidden" />
                </motion.div>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <AnimatePresence>
              {registrationImages.map((img) => (
                <motion.div
                  key={img.id}
                  layout
                  initial={{ opacity: 0, scale: 0.9 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.9 }}
                  className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden flex flex-col"
                >
                  <div className="relative aspect-video">
                    <img src={img.url} alt="Preview" className="w-full h-full object-cover" />
                    <button
                      type="button"
                      onClick={() => removeImage(img.id)}
                      className="absolute top-2 right-2 p-1.5 bg-black/50 text-white rounded-full hover:bg-black/70 transition-colors backdrop-blur-md"
                    >
                      <X size={14} />
                    </button>
                    
                    {img.status === 'checking' && (
                      <div className="absolute inset-0 bg-white/60 flex items-center justify-center backdrop-blur-[2px]">
                        <Loader2 className="animate-spin text-indigo-600" size={24} />
                      </div>
                    )}
                  </div>
                  
                  <div className="p-4 flex-1 flex flex-col justify-between">
                    <div className="space-y-1">
                      <div className="flex items-center gap-2">
                        <div className={cn(
                          "w-2 h-2 rounded-full",
                          img.status === 'good' && "bg-emerald-500",
                          img.status === 'warning' && "bg-yellow-500",
                          img.status === 'error' && "bg-red-500",
                          img.status === 'checking' && "bg-indigo-400 animate-pulse"
                        )} />
                        <span className={cn(
                          "text-xs font-bold uppercase tracking-wider",
                          img.status === 'good' && "text-emerald-600",
                          img.status === 'warning' && "text-yellow-600",
                          img.status === 'error' && "text-red-600",
                          img.status === 'checking' && "text-indigo-600"
                        )}>
                          {img.status}
                        </span>
                      </div>
                      <p className="text-xs text-gray-500 leading-tight">
                        {img.message}
                      </p>
                    </div>
                  </div>
                </motion.div>
              ))}
            </AnimatePresence>
          </div>
          
          {registrationImages.length === 0 && (
            <div className="py-20 text-center border-2 border-dashed border-gray-100 rounded-3xl">
              <Camera size={48} className="mx-auto text-gray-200 mb-4" />
              <p className="text-gray-400">No photos uploaded yet.</p>
            </div>
          )}
        </div>
      </div>

      <div className="pt-16 border-t-2 border-dashed border-gray-100">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 mb-10">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-2 px-3 py-1 bg-indigo-50 text-indigo-600 rounded-full text-[10px] font-bold uppercase tracking-wider mb-2">
              <Users size={12} />
              Database Registry
            </div>
            <h2 className="text-3xl font-black text-gray-900 tracking-tight">
              Registered Students
            </h2>
            <p className="text-gray-500 font-medium">Verify and manage identity records for face recognition.</p>
          </div>
          
          <div className="relative group">
            <div className="absolute inset-y-0 left-4 flex items-center pointer-events-none transition-colors group-focus-within:text-indigo-600 text-gray-400">
              <Search size={18} />
            </div>
            <input
              type="text"
              placeholder="Search by name, ID or department..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="pl-12 pr-6 py-4 bg-white border border-gray-100 rounded-2xl shadow-sm focus:ring-4 focus:ring-indigo-100 focus:border-indigo-500 outline-none w-full md:w-80 transition-all font-medium text-gray-700"
            />
          </div>
        </div>

        {loadingStudents ? (
          <div className="flex flex-col items-center justify-center py-32 bg-white rounded-[3rem] border border-gray-50 shadow-sm">
            <Loader2 className="animate-spin text-indigo-600 mb-4" size={48} />
            <p className="text-gray-400 font-bold animate-pulse">Syncing with database...</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
            <AnimatePresence mode="popLayout">
              {students
                .filter(s => 
                  s.name.toLowerCase().includes(searchTerm.toLowerCase()) || 
                  s.registerNumber.toLowerCase().includes(searchTerm.toLowerCase()) ||
                  s.department.toLowerCase().includes(searchTerm.toLowerCase())
                )
                .map((student, index) => {
                  const deptColors: Record<string, string> = {
                    'Computer Science': 'bg-blue-100 text-blue-600',
                    'Electrical': 'bg-amber-100 text-amber-600',
                    'Mechanical': 'bg-rose-100 text-rose-600',
                    'Civil': 'bg-emerald-100 text-emerald-600',
                    'Physics': 'bg-purple-100 text-purple-600'
                  };
                  const colorClass = deptColors[student.department] || 'bg-gray-100 text-gray-600';

                  return (
                    <motion.div
                      key={student.id}
                      layout
                      initial={{ opacity: 0, y: 20 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, scale: 0.9 }}
                      transition={{ delay: index * 0.05 }}
                      whileHover={{ scale: 1.02, y: -4 }}
                      onClick={() => setSelectedStudent(student)}
                      className="group bg-white p-6 rounded-[2.5rem] border border-gray-100 shadow-sm hover:shadow-2xl hover:shadow-indigo-100 transition-all cursor-pointer relative overflow-hidden"
                    >
                      <div className="flex items-center gap-4 mb-6">
                        <div className={cn(
                          "w-16 h-16 rounded-2xl flex items-center justify-center font-black text-2xl shadow-inner overflow-hidden flex-shrink-0 border-2 border-white",
                          colorClass
                        )}>
                          {student.profilePhoto ? (
                            <img src={student.profilePhoto} alt={student.name} className="w-full h-full object-cover" />
                          ) : (
                            student.name.charAt(0)
                          )}
                        </div>
                        <div className="flex-1 min-w-0">
                          <h3 className="font-bold text-gray-900 group-hover:text-indigo-600 transition-colors truncate">{student.name}</h3>
                          <p className="text-xs font-mono font-black text-indigo-500/60 uppercase tracking-tighter">{student.registerNumber}</p>
                        </div>
                      </div>
                      
                      <div className="absolute top-4 right-4 flex flex-col gap-2 opacity-0 group-hover:opacity-100 transition-all transform translate-x-2 group-hover:translate-x-0">
                        <button
                          onClick={(e) => { e.stopPropagation(); setEditingStudent(student); }}
                          className="flex items-center justify-center w-8 h-8 bg-white text-indigo-600 rounded-full shadow-lg border border-indigo-50 hover:bg-indigo-50 transition-all"
                          title="Edit Student"
                        >
                          <Edit3 size={14} />
                        </button>
                        <button
                          onClick={(e) => { e.stopPropagation(); handleDeleteStudent(student.id, student.name); }}
                          className="flex items-center justify-center w-8 h-8 bg-white text-rose-500 rounded-full shadow-lg border border-rose-50 hover:bg-rose-50 transition-all"
                          title="Delete Student"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>

                      <div className="mt-6 pt-5 border-t border-gray-50 flex items-center justify-between">
                        <span className="text-[10px] font-bold text-gray-400 uppercase tracking-widest">{student.department}</span>
                        <div className="w-2 h-2 rounded-full bg-emerald-500" />
                      </div>
                    </motion.div>
                  );
                })}
            </AnimatePresence>
          </div>
        )}

        {students.length === 0 && !loadingStudents && (
          <div className="text-center py-32 bg-white rounded-[3rem] border border-dashed border-gray-200">
            <div className="w-16 h-16 bg-gray-50 rounded-full flex items-center justify-center mx-auto mb-6">
              <Users className="text-gray-200" size={32} />
            </div>
            <h3 className="text-lg font-bold text-gray-400">Database is empty</h3>
            <p className="text-gray-400 text-sm mt-1 max-w-xs mx-auto">Start by registering students using the form at the top of the page.</p>
          </div>
        )}
      </div>

      {/* Student Details Modal */}
      <AnimatePresence>
        {selectedStudent && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setSelectedStudent(null)}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
          >
            <motion.div
              initial={{ scale: 0.9, y: 20 }}
              animate={{ scale: 1, y: 0 }}
              exit={{ scale: 0.9, y: 20 }}
              onClick={(e) => e.stopPropagation()}
              className="bg-white rounded-[2rem] shadow-2xl max-w-2xl w-full overflow-hidden max-h-[90vh] flex flex-col"
            >
              <div className="p-8 space-y-8 overflow-y-auto custom-scrollbar">
                <div className="flex justify-between items-center">
                  <h2 className="text-3xl font-black text-gray-900 tracking-tight">Student Identity Profile</h2>
                  <button
                    onClick={() => setSelectedStudent(null)}
                    className="p-2 hover:bg-gray-100 rounded-full transition-colors text-gray-400 hover:text-gray-900"
                  >
                    <X size={28} />
                  </button>
                </div>

                <div className="space-y-6">
                  <div className="flex items-center gap-6 pb-6 border-b border-gray-100">
                    <div className="w-24 h-24 bg-indigo-100 rounded-[2.5rem] flex items-center justify-center text-indigo-600 shadow-inner overflow-hidden border-4 border-white flex-shrink-0">
                      {selectedStudent.profilePhoto ? (
                        <img src={selectedStudent.profilePhoto} alt={selectedStudent.name} className="w-full h-full object-cover" />
                      ) : (
                        <User size={48} />
                      )}
                    </div>
                    <div>
                      <h3 className="text-3xl font-bold text-gray-900">{selectedStudent.name}</h3>
                      <p className="text-indigo-600 font-mono font-bold text-lg tracking-tight">{selectedStudent.registerNumber}</p>
                    </div>
                  </div>

                  <div className="space-y-4">
                    <div className="flex items-center gap-2 px-3 py-1 bg-gray-100 text-gray-600 rounded-full text-[10px] font-bold uppercase tracking-wider w-fit">
                      <Info size={12} />
                      Basic Information
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div className="p-4 bg-gray-50 rounded-2xl border border-gray-100">
                        <p className="text-[10px] text-gray-400 font-bold uppercase tracking-widest mb-1">Department</p>
                        <p className="font-bold text-gray-900">{selectedStudent.department}</p>
                      </div>
                      <div className="p-4 bg-gray-50 rounded-2xl border border-gray-100">
                        <p className="text-[10px] text-gray-400 font-bold uppercase tracking-widest mb-1">Mobile Number</p>
                        <p className="font-bold text-gray-900">{selectedStudent.mobileNumber}</p>
                      </div>
                      <div className="p-4 bg-gray-50 rounded-2xl border border-gray-100">
                        <p className="text-[10px] text-gray-400 font-bold uppercase tracking-widest mb-1">Parent Email</p>
                        <p className="font-bold text-gray-900 truncate">{selectedStudent.email || 'N/A'}</p>
                      </div>
                      <div className="p-4 bg-gray-50 rounded-2xl border border-gray-100">
                        <p className="text-[10px] text-gray-400 font-bold uppercase tracking-widest mb-1">Parent Mobile</p>
                        <p className="font-bold text-gray-900">{selectedStudent.parentMobile || 'N/A'}</p>
                      </div>
                      <div className="p-4 bg-indigo-50 border border-indigo-100 rounded-2xl sm:col-span-2">
                        <p className="text-[10px] text-indigo-400 font-bold uppercase tracking-widest mb-1">Registration Timestamp</p>
                        <p className="font-bold text-indigo-900">
                          {selectedStudent.createdAt?.toDate ? selectedStudent.createdAt.toDate().toLocaleString() : 'N/A'}
                        </p>
                      </div>
                    </div>
                  </div>

                  <div className="space-y-4">
                    <div className="flex items-center gap-2 px-3 py-1 bg-gray-100 text-gray-600 rounded-full text-[10px] font-bold uppercase tracking-wider w-fit">
                      <Camera size={12} />
                      Verified Photos
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                      {selectedStudent.profilePhoto && (
                        <div className="aspect-square rounded-2xl overflow-hidden border-2 border-gray-100 shadow-sm">
                          <img src={selectedStudent.profilePhoto} alt="Primary" className="w-full h-full object-cover" />
                        </div>
                      )}
                      {/* In a real app we'd have more photos here. UI placeholder for now if more exist */}
                      {selectedStudent.photoUrls && selectedStudent.photoUrls.map((url: string, i: number) => (
                        <div key={i} className="aspect-square rounded-2xl overflow-hidden border-2 border-gray-100 shadow-sm">
                          <img src={url} alt={`Verified ${i+1}`} className="w-full h-full object-cover" />
                        </div>
                      ))}
                      {!selectedStudent.profilePhoto && (!selectedStudent.photoUrls || selectedStudent.photoUrls.length === 0) && (
                        <div className="col-span-full py-8 text-center bg-gray-50 rounded-2xl border border-dashed border-gray-200 text-gray-400 text-sm">
                          No identity photos available.
                        </div>
                      )}
                    </div>
                  </div>
                </div>

                <button
                  onClick={() => setSelectedStudent(null)}
                  className="w-full py-4 bg-gray-900 text-white rounded-2xl font-bold hover:bg-black transition-all shadow-xl"
                >
                  Close Profile
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
      <AnimatePresence>
        {editingStudent && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm"
          >
            <motion.div
              initial={{ scale: 0.95, y: 20 }}
              animate={{ scale: 1, y: 0 }}
              className="bg-white rounded-[2rem] shadow-2xl max-w-2xl w-full overflow-hidden max-h-[90vh] flex flex-col"
            >
              <div className="p-8 space-y-6 overflow-y-auto custom-scrollbar">
                <div className="flex justify-between items-center">
                  <h3 className="text-2xl font-black text-gray-900">Edit Student Record</h3>
                  <button onClick={() => setEditingStudent(null)} className="p-2 hover:bg-gray-100 rounded-full transition-colors text-gray-400 hover:text-gray-900">
                    <X size={24} />
                  </button>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                  {/* Left Column: Form Details */}
                  <div className="space-y-4">
                    <div className="flex items-center gap-2 px-3 py-1 bg-gray-100 text-gray-600 rounded-full text-[10px] font-bold uppercase tracking-wider w-fit mb-2">
                      <Info size={12} />
                      Basic Information
                    </div>
                    
                    <div className="space-y-1">
                      <label className="text-[10px] font-bold text-gray-400 uppercase tracking-widest pl-1">Register Number (Immutable)</label>
                      <input
                        type="text"
                        disabled
                        value={editingStudent.registerNumber}
                        className="w-full px-4 py-2 bg-gray-50 border border-gray-100 rounded-xl text-gray-500 cursor-not-allowed font-mono text-sm"
                      />
                    </div>

                    <div className="space-y-1">
                      <label className="text-[10px] font-bold text-gray-500 uppercase tracking-widest pl-1">Full Name</label>
                      <input
                        type="text"
                        value={editingStudent.name}
                        onChange={(e) => setEditingStudent({...editingStudent, name: e.target.value})}
                        className="w-full px-4 py-2 border border-gray-200 rounded-xl outline-none focus:ring-2 focus:ring-indigo-500 transition-all font-bold"
                      />
                    </div>

                    <div className="space-y-1">
                      <label className="text-[10px] font-bold text-gray-500 uppercase tracking-widest pl-1">Department</label>
                      <select
                        value={editingStudent.department}
                        onChange={(e) => setEditingStudent({...editingStudent, department: e.target.value})}
                        className="w-full px-4 py-2 border border-gray-200 rounded-xl outline-none focus:ring-2 focus:ring-indigo-500 bg-white font-bold"
                      >
                        {['Computer Science', 'Electrical', 'Mechanical', 'Civil', 'Physics'].map(dept => (
                          <option key={dept} value={dept}>{dept}</option>
                        ))}
                      </select>
                    </div>

                    <div className="grid grid-cols-1 gap-4">
                      <div className="space-y-1">
                        <label className="text-[10px] font-bold text-gray-500 uppercase tracking-widest pl-1">Mobile Number</label>
                        <input
                          type="tel"
                          value={editingStudent.mobileNumber}
                          onChange={(e) => setEditingStudent({...editingStudent, mobileNumber: e.target.value})}
                          className="w-full px-4 py-2 border border-gray-200 rounded-xl outline-none focus:ring-2 focus:ring-indigo-500 transition-all"
                        />
                      </div>
                      <div className="space-y-1">
                        <label className="text-[10px] font-bold text-gray-500 uppercase tracking-widest pl-1">Parent Email</label>
                        <input
                          type="email"
                          value={editingStudent.email || ''}
                          onChange={(e) => setEditingStudent({...editingStudent, email: e.target.value})}
                          className="w-full px-4 py-2 border border-gray-200 rounded-xl outline-none focus:ring-2 focus:ring-indigo-500 transition-all"
                        />
                      </div>
                      <div className="space-y-1">
                        <label className="text-[10px] font-bold text-gray-500 uppercase tracking-widest pl-1">Parent Mobile</label>
                        <input
                          type="tel"
                          value={editingStudent.parentMobile || ''}
                          onChange={(e) => setEditingStudent({...editingStudent, parentMobile: e.target.value})}
                          className="w-full px-4 py-2 border border-gray-200 rounded-xl outline-none focus:ring-2 focus:ring-indigo-500 transition-all"
                        />
                      </div>
                    </div>
                  </div>

                  {/* Right Column: Photos */}
                  <div className="space-y-6">
                    <div className="space-y-4">
                      <div className="flex items-center gap-2 px-3 py-1 bg-gray-100 text-gray-600 rounded-full text-[10px] font-bold uppercase tracking-wider w-fit">
                        <Camera size={12} />
                        Identity Photos
                      </div>
                      
                      <div className="space-y-2">
                        <p className="text-[10px] font-bold text-gray-400 uppercase tracking-widest pl-1">Profile Photo</p>
                        <div className="w-32 h-32 bg-indigo-50 rounded-[2.5rem] overflow-hidden border-4 border-white shadow-md relative group">
                          {editingStudent.profilePhoto ? (
                            <img src={editingStudent.profilePhoto} alt={editingStudent.name} className="w-full h-full object-cover" />
                          ) : (
                            <div className="w-full h-full flex items-center justify-center text-indigo-200">
                              <User size={48} />
                            </div>
                          )}
                        </div>
                      </div>

                      <div className="space-y-2">
                        <p className="text-[10px] font-bold text-gray-400 uppercase tracking-widest pl-1">Verified Samples</p>
                        <div className="grid grid-cols-3 gap-2">
                          {editingStudent.photoUrls && editingStudent.photoUrls.map((url: string, i: number) => (
                            <div key={i} className="aspect-square rounded-xl overflow-hidden border border-gray-100 shadow-sm">
                              <img src={url} alt={`Sample ${i+1}`} className="w-full h-full object-cover" />
                            </div>
                          ))}
                          {(!editingStudent.photoUrls || editingStudent.photoUrls.length === 0) && (
                            <div className="col-span-3 py-6 text-center bg-gray-50 rounded-xl border border-dashed border-gray-200 text-gray-400 text-[10px] font-bold uppercase tracking-widest">
                              No additional samples
                            </div>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="p-4 bg-indigo-50 border border-indigo-100 rounded-2xl">
                      <p className="text-xs text-indigo-600 leading-tight">
                        <strong>Tip:</strong> Student identity is verified against these biometric samples. To update photos, please delete and re-register the student.
                      </p>
                    </div>
                  </div>
                </div>

                <div className="flex gap-4 pt-6 border-t border-gray-50">
                  <button
                    onClick={() => setEditingStudent(null)}
                    className="flex-1 py-4 border border-gray-200 rounded-2xl font-bold text-gray-700 hover:bg-gray-50 transition-all active:scale-95"
                  >
                    Cancel
                  </button>
                  <button
                    disabled={isUpdatingStudent}
                    onClick={async () => {
                      setIsUpdatingStudent(true);
                      try {
                        await setDoc(doc(db, 'students', editingStudent.registerNumber), editingStudent, { merge: true });
                        setEditingStudent(null);
                        fetchStudents();
                        setStatus({ type: 'success', message: `Details for ${editingStudent.name} updated.` });
                        setTimeout(() => setStatus(null), 3000);
                      } catch (e) {
                        console.error("Update failed", e);
                        handleFirestoreError(e, OperationType.WRITE, `students/${editingStudent.registerNumber}`);
                        alert("Failed to update student details.");
                      } finally {
                        setIsUpdatingStudent(false);
                      }
                    }}
                    className="flex-1 py-4 bg-indigo-600 text-white rounded-2xl font-black shadow-xl shadow-indigo-100 hover:bg-indigo-700 transition-all flex items-center justify-center gap-3 transform active:scale-95 disabled:opacity-50"
                  >
                    {isUpdatingStudent ? <Loader2 className="animate-spin" size={20} /> : <CheckCircle2 size={20} />}
                    UPDATE RECORD
                  </button>
                </div>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Success Overlay */}
      <AnimatePresence>
        {showSuccess && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[100] flex items-center justify-center bg-indigo-600/10 p-4 backdrop-blur-md pointer-events-none"
          >
            <motion.div
              initial={{ scale: 0.5, opacity: 0, y: 20 }}
              animate={{ scale: 1, opacity: 1, y: 0 }}
              exit={{ scale: 1.2, opacity: 0 }}
              className="bg-white px-10 py-12 rounded-[3.5rem] shadow-[0_32px_64px_-12px_rgba(79,70,229,0.25)] border border-indigo-100 flex flex-col items-center text-center max-w-sm w-full"
            >
              <div className="w-24 h-24 bg-emerald-50 text-emerald-500 rounded-full flex items-center justify-center mb-6 shadow-inner animate-bounce">
                <CheckCircle2 size={64} strokeWidth={2.5} />
              </div>
              <h3 className="text-3xl font-black text-gray-900 mb-2">Success!</h3>
              <p className="text-gray-500 font-medium px-4">Student has been registered successfully.</p>
              
              <div className="mt-8 flex gap-1">
                {[0, 1, 2].map((i) => (
                  <motion.div
                    key={i}
                    animate={{ scale: [1, 1.2, 1] }}
                    transition={{ repeat: Infinity, duration: 1, delay: i * 0.2 }}
                    className="w-2 h-2 rounded-full bg-indigo-200"
                  />
                ))}
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
