import { motion } from 'motion/react';
import { Camera, UserPlus, FileText, CheckCircle, Shield, Zap } from 'lucide-react';
import { Link } from 'react-router-dom';

export default function Home() {
  const features = [
    {
      title: 'Real-time Detection',
      description: 'Lightning fast face detection and recognition using optimized AI models.',
      icon: Zap,
      color: 'bg-yellow-500'
    },
    {
      title: 'Secure Matching',
      description: 'Face embeddings are stored securely, ensuring privacy and accuracy.',
      icon: Shield,
      color: 'bg-emerald-500'
    },
    {
      title: 'Automated Reports',
      description: 'Generate and export attendance reports with just a single click.',
      icon: CheckCircle,
      color: 'bg-blue-500'
    }
  ];

  return (
    <div className="space-y-12 py-4">
      {/* Hero Section */}
      <section className="text-center space-y-8 py-8">
        <motion.h1 
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          className="text-5xl font-extrabold tracking-tight sm:text-6xl text-gray-900"
        >
          AI-Powered <span className="text-indigo-600">Smart Attendance</span>
        </motion.h1>
        <motion.p 
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.1 }}
          className="max-w-2xl mx-auto text-xl text-gray-500"
        >
          Eliminate manual registers. Register students, detect faces in real-time, 
          and manage attendance logs effortlessly.
        </motion.p>
        <motion.div 
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.2 }}
          className="flex justify-center gap-4"
        >
          <Link
            to="/attendance"
            className="px-8 py-4 bg-indigo-600 text-white rounded-xl font-semibold shadow-lg hover:bg-indigo-700 transition-all transform hover:scale-105 flex items-center"
          >
            <Camera className="mr-2" size={20} />
            Start Attendance
          </Link>
          <Link
            to="/register"
            className="px-8 py-4 bg-white text-gray-900 border border-gray-200 rounded-xl font-semibold shadow-sm hover:bg-gray-50 transition-all flex items-center"
          >
            <UserPlus className="mr-2" size={20} />
            Register Student
          </Link>
        </motion.div>
      </section>

      {/* Stats/Features */}
      <section className="grid grid-cols-1 md:grid-cols-3 gap-8 pt-8">
        {features.map((feature, idx) => (
          <motion.div
            key={idx}
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.3 + idx * 0.1 }}
            className="bg-white p-8 rounded-2xl shadow-sm border border-gray-100 hover:shadow-md transition-shadow"
          >
            <div className={`${feature.color} w-12 h-12 rounded-xl flex items-center justify-center text-white mb-6 shadow-lg`}>
              <feature.icon size={24} />
            </div>
            <h3 className="text-xl font-bold bg-white text-gray-900 mb-2">{feature.title}</h3>
            <p className="bg-white text-gray-500 leading-relaxed">{feature.description}</p>
          </motion.div>
        ))}
      </section>

      {/* Quick Actions */}
      <motion.section 
        initial={{ opacity: 0 }}
        whileInView={{ opacity: 1 }}
        className="bg-indigo-900 rounded-3xl p-12 text-white relative overflow-hidden"
      >
        <div className="relative z-10 grid grid-cols-1 md:grid-cols-2 items-center gap-8 text-white">
          <div className="space-y-6 text-white">
            <h2 className="text-3xl font-bold text-white">Ready to manage your classroom?</h2>
            <p className="text-indigo-100 text-lg text-white">
              View historical data and download CSV reports for your administration needs.
            </p>
            <Link
              to="/reports"
              className="inline-flex items-center px-6 py-3 bg-white text-indigo-900 rounded-xl font-bold hover:bg-indigo-50 transition-colors shadow-lg"
            >
              <FileText className="mr-2" size={20} />
              Open Reports
            </Link>
          </div>
          <div className="hidden md:flex justify-center text-white">
            <FileText size={160} className="text-indigo-800 opacity-50" />
          </div>
        </div>
        <div className="absolute top-0 right-0 -mt-20 -mr-20 w-80 h-80 bg-indigo-500 rounded-full opacity-20 blur-3xl"></div>
        <div className="absolute bottom-0 left-0 -mb-20 -ml-20 w-80 h-80 bg-indigo-300 rounded-full opacity-20 blur-3xl"></div>
      </motion.section>
    </div>
  );
}
