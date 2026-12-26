import { Sparkles } from 'lucide-react';
import { useAuth } from '../lib/AuthContext';

export function LoginScreen() {
  const { login, isLoggingIn } = useAuth();
  return (
    <div className="flex flex-col items-center justify-center h-full text-center space-y-6">
      <div className="w-20 h-20 bg-teal-600/20 dark:bg-accent/20 rounded-3xl flex items-center justify-center text-teal-600 dark:text-accent rotate-12">
        <Sparkles className="w-10 h-10" />
      </div>
      <div>
        <h1 className="text-3xl font-bold text-olive dark:text-gray-100 mb-2">Mevent</h1>
        <p className="text-gray-600 dark:text-gray-400 leading-relaxed">کشف هوشمند رویدادها و ارتباط با افراد</p>
      </div>
      <button
        onClick={login}
        disabled={isLoggingIn}
        className="w-full max-w-sm mx-auto bg-white dark:bg-surface border border-gray-200 dark:border-white/10 text-gray-800 dark:text-gray-200 py-3.5 rounded-xl font-bold flex items-center justify-center gap-3 hover:bg-gray-100 dark:hover:bg-surface-2 transition-colors shadow-sm disabled:opacity-50"
      >
        <img src="https://www.gstatic.com/firebasejs/ui/2.0.0/images/auth/google.svg" alt="" className="w-5 h-5" />
        {isLoggingIn ? 'در حال ورود...' : 'ورود با حساب گوگل'}
      </button>
    </div>
  );
}
