import { motion } from 'motion/react';
import { LogIn, Shield, Info, ArrowRight, Loader2 } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { Navigate, useLocation } from 'react-router-dom';

export default function Login() {
  const { login, user, loading, isAdmin } = useAuth();
  const location = useLocation();
  const from = location.state?.from?.pathname || "/";

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-[60vh]">
        <Loader2 className="animate-spin text-indigo-600" size={48} />
      </div>
    );
  }

  if (user && isAdmin) {
    return <Navigate to={from} replace />;
  }

  return (
    <div className="max-w-md mx-auto py-12">
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        className="bg-white p-8 rounded-3xl shadow-xl border border-gray-100 space-y-8"
      >
        <div className="text-center space-y-2">
          <div className="w-16 h-16 bg-indigo-100 text-indigo-600 rounded-2xl flex items-center justify-center mx-auto mb-4">
            <Shield size={32} />
          </div>
          <h1 className="text-3xl font-bold text-gray-900">Admin Portal</h1>
          <p className="text-gray-500">Authorized personnel only.</p>
        </div>

        <div className="bg-amber-50 border border-amber-100 rounded-xl p-4 flex gap-3 text-amber-800 text-sm">
          <Info className="flex-shrink-0" size={18} />
          <p>
            Logging in grants access to student registration, reports management, and database tools.
          </p>
        </div>

        {user && !isAdmin && (
          <div className="bg-red-50 border border-red-100 rounded-xl p-4 flex gap-3 text-red-800 text-sm">
            <Shield className="flex-shrink-0" size={18} />
            <p>
              Access Denied. Your account ({user.email}) does not have administrator privileges.
            </p>
          </div>
        )}

        <button
          onClick={login}
          className="w-full py-4 bg-indigo-600 text-white rounded-xl font-bold shadow-lg shadow-indigo-100 hover:bg-indigo-700 transition-all flex items-center justify-center gap-2 group"
        >
          <LogIn size={20} />
          <span>Sign in with Google</span>
          <ArrowRight size={18} className="translate-x-0 group-hover:translate-x-1 transition-transform" />
        </button>

        <p className="text-center text-xs text-gray-400">
          By signing in, you agree to the system security protocols.
        </p>
      </motion.div>
    </div>
  );
}
