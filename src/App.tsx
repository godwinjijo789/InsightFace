import { BrowserRouter as Router, Routes, Route, Link, useLocation, useNavigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'motion/react';
import { Camera, UserPlus, FileText, LayoutDashboard, Menu, X, LogIn, LogOut, ShieldCheck } from 'lucide-react';
import { useState } from 'react';
import Register from './pages/Register';
import Attendance from './pages/Attendance';
import Reports from './pages/Reports';
import Home from './pages/Home';
import Login from './pages/Login';
import { cn } from './lib/utils';
import { AuthProvider, useAuth } from './context/AuthContext';
import ProtectedRoute from './components/ProtectedRoute';

function Navigation() {
  const [isOpen, setIsOpen] = useState(false);
  const location = useLocation();
  const { user, isAdmin, logout } = useAuth();

  const navItems = [
    { name: 'Dashboard', path: '/', icon: LayoutDashboard, public: true },
    { name: 'Register Student', path: '/register', icon: UserPlus, admin: true },
    { name: 'Live Attendance', path: '/attendance', icon: Camera, public: true },
    { name: 'Reports', path: '/reports', icon: FileText, admin: true },
  ];

  const visibleItems = navItems.filter(item => item.public || (isAdmin && item.admin));

  return (
    <nav className="bg-white border-b border-gray-200 sticky top-0 z-50">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex justify-between h-16">
          <div className="flex items-center">
            <Link to="/" className="flex-shrink-0 flex items-center">
              <div className="w-10 h-10 bg-indigo-600 rounded-lg flex items-center justify-center text-white shadow-lg">
                <Camera size={24} />
              </div>
              <span className="ml-3 text-xl font-bold text-gray-900 tracking-tight">InsightFace</span>
            </Link>
            <div className="hidden sm:ml-10 sm:flex sm:space-x-8">
              {visibleItems.map((item) => (
                <Link
                  key={item.path}
                  to={item.path}
                  className={cn(
                    "inline-flex items-center px-1 pt-1 border-b-2 text-sm font-medium transition-colors",
                    location.pathname === item.path
                      ? "border-indigo-600 text-gray-900"
                      : "border-transparent text-gray-500 hover:border-gray-300 hover:text-gray-700"
                  )}
                >
                  <item.icon size={18} className="mr-2" />
                  {item.name}
                </Link>
              ))}
            </div>
          </div>
          <div className="hidden sm:flex sm:items-center sm:ml-6 space-x-4">
            {user ? (
              <div className="flex items-center gap-4">
                <div className="flex flex-col items-end">
                  <span className="text-sm font-bold text-gray-900">{user.displayName || 'Admin'}</span>
                  {isAdmin && (
                    <span className="text-[10px] bg-indigo-100 text-indigo-700 font-bold px-2 rounded-full flex items-center gap-1">
                      <ShieldCheck size={10} /> Admin
                    </span>
                  )}
                </div>
                <button
                  onClick={logout}
                  className="p-2 text-gray-400 hover:text-red-500 transition-colors"
                  title="Sign Out"
                >
                  <LogOut size={20} />
                </button>
              </div>
            ) : (
              <Link
                to="/login"
                className="inline-flex items-center px-4 py-2 border border-transparent text-sm font-medium rounded-md text-white bg-indigo-600 hover:bg-indigo-700 shadow-sm"
              >
                <LogIn size={18} className="mr-2" />
                Admin Login
              </Link>
            )}
          </div>
          <div className="sm:hidden flex items-center">
            <button
              onClick={() => setIsOpen(!isOpen)}
              className="inline-flex items-center justify-center p-2 rounded-md text-gray-400 hover:text-gray-500 hover:bg-gray-100 focus:outline-none"
            >
              {isOpen ? <X size={24} /> : <Menu size={24} />}
            </button>
          </div>
        </div>
      </div>

      <AnimatePresence>
        {isOpen && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            className="sm:hidden bg-white border-b border-gray-200 overflow-hidden"
          >
            <div className="pt-2 pb-3 space-y-1">
              {visibleItems.map((item) => (
                <Link
                  key={item.path}
                  to={item.path}
                  onClick={() => setIsOpen(false)}
                  className={cn(
                    "block pl-3 pr-4 py-2 border-l-4 text-base font-medium transition-colors",
                    location.pathname === item.path
                      ? "bg-indigo-50 border-indigo-500 text-indigo-700"
                      : "border-transparent text-gray-500 hover:bg-gray-50 hover:border-gray-300 hover:text-gray-700"
                  )}
                >
                  <div className="flex items-center">
                    <item.icon size={20} className="mr-3" />
                    {item.name}
                  </div>
                </Link>
              ))}
              {!user && (
                <Link
                  to="/login"
                  onClick={() => setIsOpen(false)}
                  className="block pl-3 pr-4 py-2 border-l-4 border-transparent text-base font-medium text-indigo-600 hover:bg-gray-50"
                >
                  <div className="flex items-center">
                    <LogIn size={20} className="mr-3" />
                    Admin Login
                  </div>
                </Link>
              )}
              {user && (
                <button
                  onClick={() => {
                    logout();
                    setIsOpen(false);
                  }}
                  className="w-full text-left pl-3 pr-4 py-2 border-l-4 border-transparent text-base font-medium text-red-600 hover:bg-red-50"
                >
                  <div className="flex items-center">
                    <LogOut size={20} className="mr-3" />
                    Sign Out
                  </div>
                </button>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </nav>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <Router>
        <div className="min-h-screen bg-gray-50 font-sans text-gray-900">
          <Navigation />
          <main className="max-w-7xl mx-auto py-8 px-4 sm:px-6 lg:px-8">
            <Routes>
              <Route path="/" element={<Home />} />
              <Route path="/login" element={<Login />} />
              <Route path="/register" element={
                <ProtectedRoute adminOnly>
                  <Register />
                </ProtectedRoute>
              } />
              <Route path="/attendance" element={<Attendance />} />
              <Route path="/reports" element={
                <ProtectedRoute adminOnly>
                  <Reports />
                </ProtectedRoute>
              } />
            </Routes>
          </main>
        </div>
      </Router>
    </AuthProvider>
  );
}
