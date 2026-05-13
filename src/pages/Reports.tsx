import { useState, useEffect } from 'react';
import type { FormEvent } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { FileText, Download, Filter, Search, Loader2, Calendar, User, Users, Trash2, ShieldAlert, Bell, CheckCircle2, X, Edit3, ShieldCheck, Plus } from 'lucide-react';
import { collection, query, orderBy, getDocs, where, deleteDoc, doc, setDoc, getDoc, updateDoc, serverTimestamp } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { format } from 'date-fns';
import { cn } from '../lib/utils';
import { notificationService } from '../services/notificationService';

export default function Reports() {
  const [activeTab, setActiveTab] = useState<'logs' | 'students' | 'admins'>('logs');
  const [logs, setLogs] = useState<any[]>([]);
  const [students, setStudents] = useState<any[]>([]);
  const [admins, setAdmins] = useState<any[]>([]);
  const [newAdmin, setNewAdmin] = useState({ uid: '', email: '', role: 'Viewer' });
  const [addingAdmin, setAddingAdmin] = useState(false);
  const [updatingStudent, setUpdatingStudent] = useState(false);
  const [settings, setSettings] = useState({
    reminderTime: '10:00',
    targetDepartments: ['Computer Science', 'Electrical'],
    enabled: true
  });
  const [sendingReminders, setSendingReminders] = useState(false);
  const [editingStudent, setEditingStudent] = useState<any | null>(null);
  const [showManualEntry, setShowManualEntry] = useState(false);
  const [manualEntryData, setManualEntryData] = useState({ studentId: '', status: 'Present', date: format(new Date(), 'yyyy-MM-dd'), type: 'Daily' as 'Daily' | 'Period' });
  const [markingManual, setMarkingManual] = useState(false);
  const [notifyingIndividual, setNotifyingIndividual] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState({
    date: format(new Date(), 'yyyy-MM-dd'),
    department: '',
    search: '',
    logType: 'Daily' as 'Daily' | 'Period'
  });

  const fetchLogs = async () => {
    setLoading(true);
    try {
      // 1. Fetch all students first
      const studentSnapshot = await getDocs(collection(db, 'students'));
      const allStudents = studentSnapshot.docs.map(doc => ({
        id: doc.id,
        ...doc.data()
      })) as any[];

      // 2. Fetch attendance for the specific date and TYPE
      const attendanceQuery = query(
        collection(db, 'attendance'), 
        where('date', '==', filter.date),
        where('type', '==', filter.logType)
      );
      const attendanceSnapshot = await getDocs(attendanceQuery);
      const attendanceMap = new Map();
      
      attendanceSnapshot.docs.forEach(doc => {
        const data = doc.data();
        attendanceMap.set(data.studentId, {
          ...data,
          id: doc.id,
          timestamp: data.timestamp?.toDate() || new Date()
        });
      });

      // 3. Merge: If in attendance map -> Present, else -> Absent
      let data = allStudents.map(student => {
        const attended = attendanceMap.get(student.registerNumber);
        return {
          id: attended ? attended.id : student.id,
          studentId: student.registerNumber,
          studentName: student.name,
          department: student.department,
          date: filter.date,
          status: attended ? 'Present' : 'Absent',
          timestamp: attended ? attended.timestamp : null,
          type: attended ? attended.type : filter.logType
        };
      });

      // Update students state as well so profile photos can be resolved in logs tab
      setStudents(allStudents);

      // Apply other client-side filters (Department & Search)
      if (filter.department) {
        data = data.filter(log => log.department === filter.department);
      }
      if (filter.search) {
        const s = filter.search.toLowerCase();
        data = data.filter(log => 
          log.studentName.toLowerCase().includes(s) || 
          log.studentId.toLowerCase().includes(s)
        );
      }

      setLogs(data);
    } catch (err) {
      console.error('Failed to fetch logs', err);
    } finally {
      setLoading(false);
    }
  };

  const fetchStudents = async () => {
    setLoading(true);
    try {
      const snapshot = await getDocs(collection(db, 'students'));
      let data = snapshot.docs.map(doc => ({
        id: doc.id,
        ...doc.data()
      }));

      if (filter.department) data = data.filter((s: any) => s.department === filter.department);
      if (filter.search) {
        const srch = filter.search.toLowerCase();
        data = data.filter((s: any) => 
          s.name.toLowerCase().includes(srch) || 
          s.registerNumber.toLowerCase().includes(srch)
        );
      }
      setStudents(data);
    } catch (err) {
      console.error('Failed to fetch students', err);
    } finally {
      setLoading(false);
    }
  };

  const handleDeleteStudent = async (id: string, name: string) => {
    if (!window.confirm(`Are you sure you want to delete student record for ${name}? This cannot be undone.`)) return;
    setLoading(true);
    try {
      // 1. Delete associated attendance
      const attQuery = query(collection(db, 'attendance'), where('studentId', '==', id));
      const attSnapshot = await getDocs(attQuery);
      const deletePromises = attSnapshot.docs.map(d => deleteDoc(d.ref));
      await Promise.all(deletePromises);

      // 2. Delete student
      await deleteDoc(doc(db, 'students', id));
      console.log(`Deleted student and ${deletePromises.length} attendance records: ${id}`);
      
      // Update local state
      setStudents(prev => prev.filter(s => s.id !== id));
      alert(`Student record for ${name} and related attendance history deleted.`);
    } catch (error) {
      console.error("Delete failed", error);
      handleFirestoreError(error, OperationType.DELETE, `students/${id}`);
      alert("Failed to delete student. You may not have sufficient permissions.");
    } finally {
      setLoading(false);
    }
  };

  const handleDeleteLog = async (id: string, date: string) => {
    if (!window.confirm('Delete this attendance entry?')) return;
    try {
      await deleteDoc(doc(db, 'attendance', id));
      console.log(`Deleted log: ${id}`);
      fetchLogs();
    } catch (error) {
      console.error("Delete log failed", error);
      handleFirestoreError(error, OperationType.DELETE, `attendance/${id}`);
    }
  };

  const handleManualMark = async (student: any, status: 'Present' | 'Absent' = 'Present') => {
    setMarkingManual(true);
    try {
      const docId = `${student.studentId || student.registerNumber}_${filter.date}_${filter.logType}`;
      
      if (status === 'Present') {
        await setDoc(doc(db, 'attendance', docId), {
          studentId: student.studentId || student.registerNumber,
          studentName: student.studentName || student.name,
          date: filter.date,
          status: 'Present',
          timestamp: serverTimestamp(),
          department: student.department,
          type: filter.logType,
          method: 'Manual Entry'
        });
        alert(`Marked ${student.studentName || student.name} as Present.`);
      } else {
        // If manually marking absent, we delete the attendance record if it exists
        await deleteDoc(doc(db, 'attendance', docId));
        alert(`Marked ${student.studentName || student.name} as Absent.`);
      }
      fetchLogs();
    } catch (error) {
      console.error("Manual mark failed", error);
      handleFirestoreError(error, OperationType.WRITE, 'attendance/manual');
    } finally {
      setMarkingManual(false);
    }
  };

  const handleNotifySingle = async (log: any) => {
    setNotifyingIndividual(log.studentId);
    try {
      const studentDetail = students.find(s => s.registerNumber === log.studentId);
      if (studentDetail && (studentDetail.email || studentDetail.parentMobile)) {
        await notificationService.sendAbsenceNotification({
          studentName: log.studentName,
          parentEmail: studentDetail.email,
          parentMobile: studentDetail.parentMobile,
          date: log.date,
          logType: log.type
        });
        alert(`Notification sent to parents of ${log.studentName}.`);
      } else {
        alert("Missing contact info for this student's parents.");
      }
    } catch (error) {
      console.error("Single notification failed", error);
      alert("Failed to send notification.");
    } finally {
      setNotifyingIndividual(null);
    }
  };

  const fetchSettings = async () => {
    try {
      const docRef = doc(db, 'settings', 'notifications');
      const docSnap = await getDoc(docRef);
      if (docSnap.exists()) {
        setSettings(docSnap.data() as any);
      }
    } catch (err) {
      console.error('Failed to fetch settings', err);
    }
  };

  const saveSettings = async () => {
    try {
      await setDoc(doc(db, 'settings', 'notifications'), settings);
      alert("Notification settings saved successfully!");
    } catch (err) {
      console.error('Save failed', err);
      alert("Failed to save settings. Check permissions.");
    }
  };

  const triggerReminders = async () => {
    setSendingReminders(true);
    try {
      // 1. Fetch all students for targeted departments
      const studentSnapshot = await getDocs(collection(db, 'students'));
      const activeStudents = studentSnapshot.docs
        .map(d => d.data())
        .filter(s => settings.targetDepartments.includes(s.department));

      // 2. Fetch today's attendance
      const today = format(new Date(), 'yyyy-MM-dd');
      const attendanceQuery = query(collection(db, 'attendance'), where('date', '==', today));
      const attendanceSnapshot = await getDocs(attendanceQuery);
      const attendedIds = new Set(attendanceSnapshot.docs.map(d => d.data().studentId));

      // 3. Identify absentees
      const absentees = activeStudents.filter(s => !attendedIds.has(s.registerNumber));

      if (absentees.length === 0) {
        alert("All students in selected departments have marked their attendance!");
      } else {
        // Trigger notifications via service for each
        for (const student of absentees) {
          await notificationService.sendAbsenceNotification({
            studentName: student.name,
            parentEmail: student.email,
            parentMobile: student.parentMobile,
            date: today,
            logType: 'Daily'
          });
        }
        alert(`Successfully sent reminders to ${absentees.length} students via email and in-app alerts.`);
      }
    } catch (err) {
      console.error('Reminder trigger failed', err);
      alert("Failed to send reminders.");
    } finally {
      setSendingReminders(false);
    }
  };

  const fetchAdmins = async () => {
    setLoading(true);
    try {
      const snapshot = await getDocs(collection(db, 'admins'));
      const data = snapshot.docs.map(doc => ({
        id: doc.id,
        ...doc.data()
      }));
      setAdmins(data);
    } catch (err) {
      console.error('Failed to fetch admins', err);
    } finally {
      setLoading(false);
    }
  };

  const handleAddAdmin = async (e: FormEvent) => {
    e.preventDefault();
    if (!newAdmin.uid) return;
    setAddingAdmin(true);
    try {
      await setDoc(doc(db, 'admins', newAdmin.uid), {
        email: newAdmin.email,
        role: newAdmin.role,
        addedAt: serverTimestamp()
      });
      setNewAdmin({ uid: '', email: '', role: 'Viewer' });
      fetchAdmins();
      alert('Admin added successfully!');
    } catch (err) {
      console.error('Add admin failed', err);
      alert('Failed to add admin. Check permissions.');
    } finally {
      setAddingAdmin(false);
    }
  };

  const handleUpdateAdminRole = async (uid: string, newRole: string) => {
    try {
      await updateDoc(doc(db, 'admins', uid), {
        role: newRole
      });
      fetchAdmins();
    } catch (err) {
      console.error('Update admin role failed', err);
      alert('Failed to update admin role.');
    }
  };

  const handleDeleteAdmin = async (uid: string) => {
    if (!window.confirm('Remove administrator access?')) return;
    try {
      await deleteDoc(doc(db, 'admins', uid));
      fetchAdmins();
    } catch (err) {
      console.error('Delete admin failed', err);
      alert('Failed to remove admin.');
    }
  };

  useEffect(() => {
    if (activeTab === 'logs') fetchLogs();
    else if (activeTab === 'students') fetchStudents();
    else if (activeTab === 'admins') fetchAdmins();
    else fetchSettings();
  }, [filter.date, filter.department, filter.search, activeTab]);

  const exportToCSV = () => {
    const headers = ['Student ID', 'Name', 'Department', 'Date', 'Time', 'Status'];
    const rows = logs.map(log => [
      log.studentId,
      log.studentName,
      log.department,
      log.date,
      log.timestamp ? format(log.timestamp, 'HH:mm:ss') : '--:--:--',
      log.status
    ]);

    const csvContent = "data:text/csv;charset=utf-8," 
      + headers.join(",") + "\n"
      + rows.map(e => e.join(",")).join("\n");

    const encodedUri = encodeURI(csvContent);
    const link = document.createElement("a");
    link.setAttribute("href", encodedUri);
    link.setAttribute("download", `attendance_${filter.date || 'report'}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold flex items-center">
            <FileText className="mr-3 text-indigo-600" size={32} />
            Administrative Reports
          </h1>
          <p className="text-gray-500">Manage records and view historical data.</p>
        </div>
        
        <div className="flex bg-gray-100 p-1 rounded-xl">
          <button
            onClick={() => setActiveTab('logs')}
            className={cn(
              "px-4 py-2 rounded-lg text-sm font-bold transition-all flex items-center gap-2",
              activeTab === 'logs' ? "bg-white text-indigo-600 shadow-sm" : "text-gray-500 hover:text-gray-700"
            )}
          >
            <FileText size={18} />
            Attendance
          </button>
          <button
            onClick={() => setActiveTab('students')}
            className={cn(
              "px-4 py-2 rounded-lg text-sm font-bold transition-all flex items-center gap-2",
              activeTab === 'students' ? "bg-white text-indigo-600 shadow-sm" : "text-gray-500 hover:text-gray-700"
            )}
          >
            <Users size={18} />
            Students
          </button>
          <button
            onClick={() => setActiveTab('admins')}
            className={cn(
              "px-4 py-2 rounded-lg text-sm font-bold transition-all flex items-center gap-2",
              activeTab === 'admins' ? "bg-white text-indigo-600 shadow-sm" : "text-gray-500 hover:text-gray-700"
            )}
          >
            <ShieldCheck size={18} />
            Admins
          </button>
        </div>
      </div>

      {/* Filters */}
      {activeTab !== 'admins' && (
        <div className="bg-white p-6 rounded-2xl shadow-sm border border-gray-100 grid grid-cols-1 md:grid-cols-4 gap-4">
          {activeTab === 'logs' && (
            <div className="relative">
              <Calendar className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" size={18} />
              <input
                type="date"
                value={filter.date}
                onChange={(e) => setFilter({ ...filter, date: e.target.value })}
                className="w-full pl-10 pr-4 py-2 border border-gray-200 rounded-xl focus:ring-2 focus:ring-indigo-500 outline-none transition-all"
              />
            </div>
          )}
          <div className={cn("relative", activeTab === 'students' && "md:col-span-1")}>
            <Filter className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" size={18} />
            <select
              value={filter.department}
              onChange={(e) => setFilter({ ...filter, department: e.target.value })}
              className="w-full pl-10 pr-4 py-2 border border-gray-200 rounded-xl focus:ring-2 focus:ring-indigo-500 outline-none transition-all bg-white appearance-none"
            >
              <option value="">All Departments</option>
              <option value="Computer Science">Computer Science</option>
              <option value="Electrical">Electrical</option>
              <option value="Mechanical">Mechanical</option>
              <option value="Civil">Civil</option>
              <option value="Physics">Physics</option>
            </select>
          </div>
          <div className={cn("relative", activeTab === 'logs' ? "md:col-span-2" : "md:col-span-3")}>
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" size={18} />
            <input
              type="text"
              placeholder="Search by name or ID..."
              value={filter.search}
              onChange={(e) => setFilter({ ...filter, search: e.target.value })}
              className="w-full pl-10 pr-4 py-2 border border-gray-200 rounded-xl focus:ring-2 focus:ring-indigo-500 outline-none transition-all"
            />
          </div>
        </div>
      )}

      <AnimatePresence mode="wait">
        {activeTab === 'logs' ? (
          <motion.div
            key="logs"
            initial={{ opacity: 0, x: -20 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: 20 }}
            className="space-y-4"
          >
            <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 px-2">
              <div className="flex items-center gap-4">
                <h3 className="font-bold text-gray-700 whitespace-nowrap">Attendance Logs</h3>
                <div className="flex bg-gray-100 p-1 rounded-xl">
                  <button
                    onClick={() => setFilter({ ...filter, logType: 'Daily' })}
                    className={cn(
                      "px-3 py-1 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5",
                      filter.logType === 'Daily' ? "bg-white text-indigo-600 shadow-sm" : "text-gray-500 hover:text-gray-700"
                    )}
                  >
                    Daily
                  </button>
                  <button
                    onClick={() => setFilter({ ...filter, logType: 'Period' })}
                    className={cn(
                      "px-3 py-1 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5",
                      filter.logType === 'Period' ? "bg-white text-indigo-600 shadow-sm" : "text-gray-500 hover:text-gray-700"
                    )}
                  >
                    Period
                  </button>
                </div>
              </div>
              
              <div className="flex items-center gap-4 w-full sm:w-auto overflow-x-auto no-scrollbar pb-1 justify-end">
                <button
                  onClick={() => setShowManualEntry(true)}
                  className="px-4 py-1.5 bg-indigo-600 text-white rounded-lg text-xs font-black uppercase tracking-wider flex items-center gap-2 hover:bg-indigo-700 transition-all shadow-md shadow-indigo-100 whitespace-nowrap"
                >
                  <Plus size={14} />
                  Manual Entry
                </button>
                <button
                  onClick={exportToCSV}
                  disabled={logs.length === 0}
                  className="text-indigo-600 font-bold text-sm hover:underline disabled:opacity-50 flex items-center gap-2 whitespace-nowrap"
                >
                  <Download size={16} /> Export to CSV
                </button>
              </div>
            </div>
            
            <div className="bg-white rounded-2xl shadow-sm border border-gray-100 overflow-hidden overflow-x-auto">
              <table className="w-full text-left">
                <thead>
                  <tr className="bg-gray-50 border-b border-gray-100">
                    <th className="px-6 py-4 text-sm font-bold text-gray-600">Student</th>
                    <th className="px-6 py-4 text-sm font-bold text-gray-600">Department</th>
                    <th className="px-6 py-4 text-sm font-bold text-gray-600">Category</th>
                    <th className="px-6 py-4 text-sm font-bold text-gray-600">Time</th>
                    <th className="px-6 py-4 text-sm font-bold text-gray-600 text-center">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {logs.map((log) => (
                    <tr key={log.id} className="hover:bg-gray-50 transition-colors group">
                      <td className="px-6 py-4">
                        <div className="flex items-center">
                          <div className="w-9 h-9 rounded-xl bg-gray-100 flex items-center justify-center text-gray-400 mr-3 overflow-hidden border border-gray-200">
                            {students.find(s => s.registerNumber === log.studentId)?.profilePhoto ? (
                              <img src={students.find(s => s.registerNumber === log.studentId).profilePhoto} alt="" className="w-full h-full object-cover" />
                            ) : (
                              <User size={18} />
                            )}
                          </div>
                          <div>
                            <p className="font-bold text-gray-900 text-sm group-hover:text-indigo-600 transition-colors">{log.studentName}</p>
                            <p className="text-[10px] text-gray-400 font-mono font-bold">{log.studentId}</p>
                          </div>
                        </div>
                      </td>
                      <td className="px-6 py-4 text-sm text-gray-600">{log.department}</td>
                      <td className="px-6 py-4">
                        <span className={cn(
                          "px-2 py-0.5 rounded text-[10px] font-black uppercase tracking-widest",
                          log.type === 'Daily' ? "bg-indigo-50 text-indigo-500" : "bg-amber-50 text-amber-500"
                        )}>
                          {log.type}
                        </span>
                      </td>
                      <td className="px-6 py-4 text-sm text-gray-600">
                        {log.timestamp ? format(log.timestamp, 'HH:mm:ss') : '--:--:--'}
                      </td>
                      <td className="px-6 py-4 text-center">
                        <div className="flex items-center justify-center gap-2">
                          <span className={cn(
                            "px-2 py-1 rounded-full text-[10px] font-bold",
                            log.status === 'Present' ? "bg-emerald-100 text-emerald-700" : "bg-rose-100 text-rose-700"
                          )}>
                            {log.status}
                          </span>
                          {log.status === 'Absent' && (
                            <div className="flex items-center gap-1">
                              <button
                                onClick={() => handleNotifySingle(log)}
                                disabled={notifyingIndividual === log.studentId}
                                className="p-1 text-gray-400 hover:text-indigo-600 transition-colors disabled:opacity-50"
                                title="Notify Parents Immediately"
                              >
                                {notifyingIndividual === log.studentId ? <Loader2 size={14} className="animate-spin" /> : <Bell size={14} />}
                              </button>
                            </div>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </motion.div>
        ) : activeTab === 'students' ? (
          <motion.div
            key="students"
            initial={{ opacity: 0, x: 20 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: -20 }}
            className="space-y-4"
          >
            <div className="flex justify-between items-center px-2">
              <h3 className="font-bold text-gray-700">Registered Students</h3>
              <p className="text-xs text-gray-500 italic flex items-center gap-1">
                <ShieldAlert size={14} className="text-amber-500" />
                Deleting a student is irreversible
              </p>
            </div>
            
            <div className="bg-white rounded-2xl shadow-sm border border-gray-100 overflow-hidden overflow-x-auto">
              <table className="w-full text-left">
                <thead>
                  <tr className="bg-gray-50 border-b border-gray-100">
                    <th className="px-6 py-4 text-sm font-bold text-gray-600">Reg. Number</th>
                    <th className="px-6 py-4 text-sm font-bold text-gray-600">Full Name</th>
                    <th className="px-6 py-4 text-sm font-bold text-gray-600">Department</th>
                    <th className="px-6 py-4 text-sm font-bold text-gray-600">Mobile</th>
                    <th className="px-6 py-4 text-sm font-bold text-gray-600 text-center">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {students.map((student) => (
                    <tr key={student.id} className="hover:bg-gray-50 transition-colors group">
                      <td className="px-6 py-4 font-mono text-[10px] font-black text-indigo-500/60 tracking-tighter uppercase">{student.registerNumber}</td>
                      <td className="px-6 py-4">
                        <div className="flex items-center">
                          <div className="w-10 h-10 rounded-2xl bg-gray-50 flex items-center justify-center text-gray-400 mr-3 overflow-hidden border border-gray-100 group-hover:border-indigo-100 transition-colors shadow-inner">
                            {student.profilePhoto ? (
                              <img src={student.profilePhoto} alt={student.name} className="w-full h-full object-cover" />
                            ) : (
                              <User size={20} />
                            )}
                          </div>
                          <span className="font-bold text-gray-900 group-hover:text-indigo-600 transition-colors">{student.name}</span>
                        </div>
                      </td>
                      <td className="px-6 py-4 text-sm text-gray-600">{student.department}</td>
                      <td className="px-6 py-4 text-sm text-gray-600">{student.mobileNumber}</td>
                      <td className="px-6 py-4 text-center">
                        -
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </motion.div>
        ) : (
          <motion.div
            key="admins"
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -20 }}
            className="space-y-8"
          >
            <div className="bg-white p-8 rounded-3xl border border-gray-100 shadow-xl space-y-6">
              <div className="space-y-2">
                <h3 className="text-xl font-bold">Add New Administrator</h3>
                <p className="text-gray-500 text-sm">Grant system-wide administrative access to a user via their UID.</p>
              </div>

              <form onSubmit={handleAddAdmin} className="grid grid-cols-1 md:grid-cols-4 gap-4">
                <div className="space-y-1">
                  <label className="text-xs font-bold text-gray-400 uppercase">User UID</label>
                  <input
                    type="text"
                    required
                    placeholder="Enter user UID"
                    value={newAdmin.uid}
                    onChange={(e) => setNewAdmin({ ...newAdmin, uid: e.target.value })}
                    className="w-full px-4 py-2 border rounded-xl outline-none focus:ring-2 focus:ring-indigo-500 text-sm"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-bold text-gray-400 uppercase">Email (Optional)</label>
                  <input
                    type="email"
                    placeholder="Enter email"
                    value={newAdmin.email}
                    onChange={(e) => setNewAdmin({ ...newAdmin, email: e.target.value })}
                    className="w-full px-4 py-2 border rounded-xl outline-none focus:ring-2 focus:ring-indigo-500 text-sm"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-bold text-gray-400 uppercase">Role</label>
                  <select
                    value={newAdmin.role}
                    onChange={(e) => setNewAdmin({ ...newAdmin, role: e.target.value })}
                    className="w-full px-4 py-2 border rounded-xl outline-none focus:ring-2 focus:ring-indigo-500 text-sm bg-white"
                  >
                    <option value="Viewer">Viewer</option>
                    <option value="Editor">Editor</option>
                    <option value="Super Admin">Super Admin</option>
                  </select>
                </div>
                <div className="flex items-end">
                  <button
                    type="submit"
                    disabled={addingAdmin}
                    className="w-full py-2 bg-indigo-600 text-white rounded-xl font-bold flex items-center justify-center gap-2 hover:bg-indigo-700 transition-all disabled:opacity-50"
                  >
                    {addingAdmin ? <Loader2 className="animate-spin" size={18} /> : <Plus size={18} />}
                    Authorize User
                  </button>
                </div>
              </form>
            </div>

            <div className="bg-white rounded-2xl shadow-sm border border-gray-100 overflow-hidden">
              <table className="w-full text-left">
                <thead>
                  <tr className="bg-gray-50 border-b">
                    <th className="px-6 py-4 text-sm font-bold text-gray-600">UID / Identification</th>
                    <th className="px-6 py-4 text-sm font-bold text-gray-600">Email Address</th>
                    <th className="px-6 py-4 text-sm font-bold text-gray-600">Permission Level</th>
                    <th className="px-6 py-4 text-sm font-bold text-gray-600 text-center">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {admins.map((admin) => (
                    <tr key={admin.id} className="hover:bg-gray-50 transition-colors">
                      <td className="px-6 py-4">
                        <div className="flex items-center gap-3">
                          <div className={cn(
                            "w-8 h-8 rounded-full flex items-center justify-center",
                            admin.role === 'Super Admin' ? "bg-rose-100 text-rose-600" : 
                            admin.role === 'Editor' ? "bg-amber-100 text-amber-600" : "bg-indigo-100 text-indigo-600"
                          )}>
                            <ShieldCheck size={16} />
                          </div>
                          <span className="font-mono text-xs font-bold text-gray-600">{admin.id}</span>
                        </div>
                      </td>
                      <td className="px-6 py-4 text-sm text-gray-500">{admin.email || 'N/A'}</td>
                      <td className="px-6 py-4">
                        <select
                          value={admin.role || 'Viewer'}
                          onChange={(e) => handleUpdateAdminRole(admin.id, e.target.value)}
                          className={cn(
                            "text-xs font-bold px-3 py-1.5 rounded-lg border-none focus:ring-2 focus:ring-indigo-500 outline-none transition-all",
                            admin.role === 'Super Admin' ? "bg-rose-50 text-rose-700" : 
                            admin.role === 'Editor' ? "bg-amber-50 text-amber-700" : "bg-indigo-50 text-indigo-700"
                          )}
                        >
                          <option value="Viewer">Viewer</option>
                          <option value="Editor">Editor</option>
                          <option value="Super Admin">Super Admin</option>
                        </select>
                      </td>
                      <td className="px-6 py-4 text-center">
                        <button
                          onClick={() => handleDeleteAdmin(admin.id)}
                          className="p-2 text-gray-400 hover:text-red-500 transition-colors"
                          title="Revoke Admin Access"
                        >
                          <Trash2 size={18} />
                        </button>
                      </td>
                    </tr>
                  ))}
                  {admins.length === 0 && (
                    <tr>
                      <td colSpan={4} className="px-6 py-12 text-center text-gray-400">
                        No secondary administrators registered.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Manual Entry Modal */}
      <AnimatePresence>
        {showManualEntry && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm"
          >
            <motion.div
              initial={{ scale: 0.95, y: 20 }}
              animate={{ scale: 1, y: 0 }}
              className="bg-white rounded-3xl shadow-2xl max-w-md w-full p-8 space-y-6"
            >
              <div className="flex justify-between items-center">
                <h3 className="text-xl font-bold">Manual Attendance Entry</h3>
                <button onClick={() => setShowManualEntry(false)} className="p-1 hover:bg-gray-100 rounded-full">
                  <X size={20} />
                </button>
              </div>

              <div className="space-y-4">
                <div className="space-y-1">
                  <label className="text-xs font-bold text-gray-500 uppercase">Student Registration Number</label>
                  <select
                    value={manualEntryData.studentId}
                    onChange={(e) => setManualEntryData({...manualEntryData, studentId: e.target.value})}
                    className="w-full px-4 py-2 border rounded-xl outline-none focus:ring-2 focus:ring-indigo-500 bg-white"
                  >
                    <option value="">Select Student</option>
                    {students.map(s => (
                      <option key={s.id} value={s.registerNumber}>{s.name} ({s.registerNumber})</option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-bold text-gray-500 uppercase">Status</label>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => setManualEntryData({...manualEntryData, status: 'Present'})}
                      className={cn(
                        "flex-1 py-2 rounded-xl text-xs font-bold border transition-all",
                        manualEntryData.status === 'Present' ? "bg-emerald-50 border-emerald-500 text-emerald-700" : "bg-white border-gray-100 text-gray-400"
                      )}
                    >
                      Present
                    </button>
                    <button
                      type="button"
                      onClick={() => setManualEntryData({...manualEntryData, status: 'Absent'})}
                      className={cn(
                        "flex-1 py-2 rounded-xl text-xs font-bold border transition-all",
                        manualEntryData.status === 'Absent' ? "bg-rose-50 border-rose-500 text-rose-700" : "bg-white border-gray-100 text-gray-400"
                      )}
                    >
                      Absent
                    </button>
                  </div>
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-bold text-gray-500 uppercase">Date</label>
                  <input
                    type="date"
                    value={manualEntryData.date}
                    onChange={(e) => setManualEntryData({...manualEntryData, date: e.target.value})}
                    className="w-full px-4 py-2 border rounded-xl outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-bold text-gray-500 uppercase">Log Type</label>
                  <select
                    value={manualEntryData.type}
                    onChange={(e) => setManualEntryData({...manualEntryData, type: e.target.value as any})}
                    className="w-full px-4 py-2 border rounded-xl outline-none focus:ring-2 focus:ring-indigo-500 bg-white"
                  >
                    <option value="Daily">Daily</option>
                    <option value="Period">Period</option>
                  </select>
                </div>
              </div>

              <div className="flex gap-4 pt-2">
                <button
                  onClick={() => setShowManualEntry(false)}
                  className="flex-1 py-3 border border-gray-200 rounded-xl font-bold hover:bg-gray-50 transition-colors"
                >
                  Cancel
                </button>
                <button
                  disabled={!manualEntryData.studentId || markingManual}
                  onClick={async () => {
                    setMarkingManual(true);
                    try {
                      const student = students.find(s => s.registerNumber === manualEntryData.studentId);
                      const docId = `${manualEntryData.studentId}_${manualEntryData.date}_${manualEntryData.type}`;
                      
                      if (manualEntryData.status === 'Present') {
                        await setDoc(doc(db, 'attendance', docId), {
                          studentId: manualEntryData.studentId,
                          studentName: student?.name || 'Unknown',
                          date: manualEntryData.date,
                          status: 'Present',
                          timestamp: serverTimestamp(),
                          department: student?.department || 'Unknown',
                          type: manualEntryData.type,
                          method: 'Manual Entry'
                        });
                      } else {
                        await deleteDoc(doc(db, 'attendance', docId));
                        // If marked absent manually and is today, we could trigger notification here too
                        if (manualEntryData.date === format(new Date(), 'yyyy-MM-dd')) {
                          if (student && (student.email || student.parentMobile)) {
                            await notificationService.sendAbsenceNotification({
                              studentName: student.name,
                              parentEmail: student.email,
                              parentMobile: student.parentMobile,
                              date: manualEntryData.date,
                              logType: manualEntryData.type
                            });
                            console.log("Absence notification sent for manual entry");
                          }
                        }
                      }
                      
                      setShowManualEntry(false);
                      fetchLogs();
                      alert("Attendance recorded successfully!");
                    } catch (error) {
                      console.error("Manual entry failed", error);
                      alert("Failed to record attendance.");
                    } finally {
                      setMarkingManual(false);
                    }
                  }}
                  className="flex-1 py-3 bg-indigo-600 text-white rounded-xl font-bold hover:bg-indigo-700 transition-all flex items-center justify-center gap-2 disabled:opacity-50 shadow-lg shadow-indigo-100"
                >
                  {markingManual && <Loader2 className="animate-spin" size={18} />}
                  Save Record
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Edit Student Modal */}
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
              className="bg-white rounded-3xl shadow-2xl max-w-md w-full p-8 space-y-6"
            >
              <div className="flex justify-between items-center">
                <h3 className="text-xl font-bold">Edit Student Record</h3>
                <button onClick={() => setEditingStudent(null)} className="p-1 hover:bg-gray-100 rounded-full">
                  <X size={20} />
                </button>
              </div>

              <div className="space-y-4">
                <div className="flex justify-center mb-4">
                  <div className="w-20 h-20 bg-gray-100 rounded-2xl overflow-hidden border border-gray-200">
                    {editingStudent.profilePhoto ? (
                      <img src={editingStudent.profilePhoto} alt={editingStudent.name} className="w-full h-full object-cover" />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center text-gray-400">
                        <User size={32} />
                      </div>
                    )}
                  </div>
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-bold text-gray-500 uppercase">Reg. Number (Immutable)</label>
                  <input
                    type="text"
                    disabled
                    value={editingStudent.registerNumber}
                    className="w-full px-4 py-2 bg-gray-50 border rounded-xl text-gray-500 cursor-not-allowed"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-bold text-gray-500 uppercase">Name</label>
                  <input
                    type="text"
                    value={editingStudent.name}
                    onChange={(e) => setEditingStudent({...editingStudent, name: e.target.value})}
                    className="w-full px-4 py-2 border rounded-xl outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-bold text-gray-500 uppercase">Department</label>
                  <select
                    value={editingStudent.department}
                    onChange={(e) => setEditingStudent({...editingStudent, department: e.target.value})}
                    className="w-full px-4 py-2 border rounded-xl outline-none focus:ring-2 focus:ring-indigo-500"
                  >
                    <option value="Computer Science">Computer Science</option>
                    <option value="Electrical">Electrical</option>
                    <option value="Mechanical">Mechanical</option>
                    <option value="Civil">Civil</option>
                    <option value="Physics">Physics</option>
                  </select>
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-bold text-gray-500 uppercase">Mobile</label>
                  <input
                    type="tel"
                    value={editingStudent.mobileNumber}
                    onChange={(e) => setEditingStudent({...editingStudent, mobileNumber: e.target.value})}
                    className="w-full px-4 py-2 border rounded-xl outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-bold text-gray-500 uppercase">Parent Email</label>
                  <input
                    type="email"
                    value={editingStudent.email || ''}
                    onChange={(e) => setEditingStudent({...editingStudent, email: e.target.value})}
                    className="w-full px-4 py-2 border rounded-xl outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-bold text-gray-500 uppercase">Parent Mobile</label>
                  <input
                    type="tel"
                    value={editingStudent.parentMobile || ''}
                    onChange={(e) => setEditingStudent({...editingStudent, parentMobile: e.target.value})}
                    className="w-full px-4 py-2 border rounded-xl outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>
              </div>

              <div className="flex gap-4 pt-4">
                <button
                  onClick={() => setEditingStudent(null)}
                  className="flex-1 py-3 border border-gray-200 rounded-xl font-bold hover:bg-gray-50 transition-colors"
                >
                  Cancel
                </button>
                <button
                  onClick={async () => {
                    setUpdatingStudent(true);
                    try {
                      const studentId = editingStudent.registerNumber;
                      await setDoc(doc(db, 'students', studentId), editingStudent, { merge: true });
                      setEditingStudent(null);
                      fetchStudents();
                      alert("Student details updated successfully!");
                    } catch (error) {
                      console.error("Update student failed", error);
                      handleFirestoreError(error, OperationType.WRITE, `students/${editingStudent.registerNumber}`);
                      alert("Failed to update student details.");
                    } finally {
                      setUpdatingStudent(false);
                    }
                  }}
                  disabled={updatingStudent}
                  className="flex-1 py-3 bg-indigo-600 text-white rounded-xl font-bold hover:bg-indigo-700 transition-all flex items-center justify-center gap-2 disabled:opacity-50 shadow-lg shadow-indigo-100"
                >
                  {updatingStudent && <Loader2 className="animate-spin" size={18} />}
                  Save Changes
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {loading && (
        <div className="py-12 flex justify-center">
          <Loader2 className="animate-spin text-indigo-600" size={32} />
        </div>
      )}

      {!loading && activeTab === 'logs' && logs.length === 0 && (
        <div className="py-20 text-center bg-white rounded-3xl border-2 border-dashed border-gray-100">
          <FileText size={48} className="mx-auto mb-4 opacity-10" />
          <p className="text-gray-400">No records found for the selected criteria.</p>
        </div>
      )}

      {!loading && activeTab === 'students' && students.length === 0 && (
        <div className="py-20 text-center bg-white rounded-3xl border-2 border-dashed border-gray-100">
          <Users size={48} className="mx-auto mb-4 opacity-10" />
          <p className="text-gray-400">No students registered in this department yet.</p>
        </div>
      )}
    </div>
  );
}
