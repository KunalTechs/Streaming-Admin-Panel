import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Lock, Mail, AlertCircle } from 'lucide-react';
import { Button } from '../../components/common/Button';
import { Input } from '../../components/common/Input';
import { VelorixLogo } from '../../components/common/VelorixLogo';
import { authService } from '../../services/auth.service';
import { useAuthStore } from '../../store/useAuthStore';

export const AdminLoginPage: React.FC = () => {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const { login } = useAuthStore();
  const navigate = useNavigate();

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      setLoading(true);
      setError(null);

      const response = await authService.login(email, password);
      const userObj = response.admin || response.user || {
        id: 'admin_1',
        username: email.split('@')[0],
        email,
        role: 'superadmin',
      };

      login(userObj, response.token || 'mock_jwt_token');
      navigate('/admin/dashboard');
    } catch (err: any) {
      setError(err.response?.data?.error || err.message || 'Login failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center p-4 bg-[#10030b] relative overflow-hidden">
      <div className="pointer-events-none fixed inset-0">
        <div className="absolute top-1/4 left-1/4 w-[420px] h-[420px] rounded-full bg-[#8B3DFF]/15 blur-[130px]" />
        <div className="absolute bottom-1/4 right-1/4 w-[420px] h-[420px] rounded-full bg-[#E11D48]/12 blur-[130px]" />
      </div>
      <div className="relative z-10 w-full max-w-md bg-[#180614]/90 backdrop-blur-2xl rounded-3xl p-8 border border-white/10 shadow-[0_24px_80px_rgba(0,0,0,0.75)] space-y-6">
        <div className="text-center space-y-3 flex flex-col items-center">
          <VelorixLogo size="lg" variant="mark" showText={true} showProgressLine={true} />
          <h1 className="text-lg font-display font-bold text-white pt-1">Velorix Operations Studio</h1>
          <p className="text-xs text-slate-400">Sign in with authorized administrator credentials</p>
        </div>

        {error && (
          <div className="p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/20 text-xs text-rose-400 flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleLogin} className="space-y-4">
          <Input
            label="Admin Email"
            type="email"
            placeholder="admin@velorix.io"
            icon={<Mail className="w-4 h-4" />}
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
          />

          <Input
            label="Password"
            type="password"
            placeholder="••••••••"
            icon={<Lock className="w-4 h-4" />}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
          />

          <Button variant="primary" type="submit" className="w-full" isLoading={loading}>
            Authenticate Session
          </Button>
        </form>
      </div>
    </div>
  );
};
