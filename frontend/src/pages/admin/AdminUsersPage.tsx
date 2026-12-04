import React, { useEffect, useState } from 'react';
import {
  Shield,
  UserPlus,
  Trash2,
  Key,
  RefreshCw,
  UserCheck,
  Users,
  History,
} from 'lucide-react';
import { authService } from '../../services/auth.service';
import { userAuthService } from '../../services/userAuth.service';
import { AdminUser, AuditLogEntry } from '../../types/auth.types';
import { AdminConsumerOverview } from '../../types/userAuth.types';
import { useAuthStore } from '../../store/useAuthStore';
import { Button } from '../../components/common/Button';
import { Input } from '../../components/common/Input';

export const AdminUsersPage: React.FC = () => {
  const { user: currentUser } = useAuthStore();
  const [admins, setAdmins] = useState<AdminUser[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>([]);
  const [consumerStats, setConsumerStats] = useState<AdminConsumerOverview | null>(null);
  const [, setLoading] = useState(true);

  const [showCreateModal, setShowCreateModal] = useState(false);
  const [newName, setNewName] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [newRole, setNewRole] = useState<'admin' | 'superadmin'>('admin');
  const [createError, setCreateError] = useState('');

  const [profileName, setProfileName] = useState(currentUser?.username || currentUser?.name || '');
  const [profileEmail, setProfileEmail] = useState(currentUser?.email || '');
  const [profileStatus, setProfileStatus] = useState('');

  const [oldPassword, setOldPassword] = useState('');
  const [newAccountPassword, setNewAccountPassword] = useState('');
  const [passwordStatus, setPasswordStatus] = useState('');

  const fetchAllIdentityData = async () => {
    try {
      setLoading(true);
      const [admRes, consumerRes, auditRes] = await Promise.all([
        authService.getAllAdmins().catch(() => ({ data: [] })),
        userAuthService.getAdminConsumerOverview().catch(() => null),
        currentUser?.role === 'superadmin'
          ? authService.getAuditLogs(40).catch(() => null)
          : Promise.resolve(null),
      ]);

      setAdmins(admRes.data || []);
      if (consumerRes?.success) setConsumerStats(consumerRes);
      if (auditRes?.success) setAuditLogs(auditRes.logs || []);
    } catch (err: any) {
      console.error('Failed to load identity data', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchAllIdentityData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentUser?.role]);

  const handleCreateAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreateError('');
    try {
      await authService.register({
        name: newName,
        email: newEmail,
        password: newPassword,
        role: newRole,
      });
      setShowCreateModal(false);
      setNewName('');
      setNewEmail('');
      setNewPassword('');
      fetchAllIdentityData();
    } catch (err: any) {
      setCreateError(err.response?.data?.message || 'Failed to register admin');
    }
  };

  const handleDeleteAdmin = async (id: string, name?: string) => {
    if (!window.confirm(`Are you sure you want to delete admin "${name || id}"?`)) return;
    try {
      await authService.deleteAdmin(id);
      fetchAllIdentityData();
    } catch (err: any) {
      alert(err.response?.data?.message || 'Failed to delete admin');
    }
  };

  const handleRoleChange = async (id: string, role: string) => {
    try {
      await authService.updateAdminRole(id, role);
      fetchAllIdentityData();
    } catch (err: any) {
      alert(err.response?.data?.message || 'Failed to update role');
    }
  };

  const handleUpdateProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setProfileStatus('');
    try {
      await authService.updateProfile(profileName, profileEmail);
      setProfileStatus('Profile updated successfully');
    } catch (err: any) {
      setProfileStatus(err.response?.data?.message || 'Failed to update profile');
    }
  };

  const handleUpdatePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPasswordStatus('');
    try {
      await authService.updatePassword(oldPassword, newAccountPassword);
      setPasswordStatus('Password changed successfully');
      setOldPassword('');
      setNewAccountPassword('');
    } catch (err: any) {
      setPasswordStatus(err.response?.data?.message || 'Failed to update password');
    }
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-display font-bold text-white flex items-center gap-2">
            <Shield className="w-6 h-6 text-[#8B3DFF]" /> Identity, RBAC & Audit Logs
          </h1>
          <p className="text-xs text-slate-400">
            Admin RBAC privileges, consumer viewer accounts overview, and system audit trail
          </p>
        </div>

        <div className="flex items-center gap-3">
          <Button variant="secondary" icon={<RefreshCw className="w-4 h-4" />} onClick={fetchAllIdentityData}>
            Refresh
          </Button>
          {currentUser?.role === 'superadmin' && (
            <Button variant="primary" icon={<UserPlus className="w-4 h-4" />} onClick={() => setShowCreateModal(true)}>
              Register Admin
            </Button>
          )}
        </div>
      </div>

      {/* Consumer Platform Accounts Overview */}
      {consumerStats && (
        <div className="glass-panel rounded-3xl p-6 border border-white/10 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-2">
              <Users className="w-5 h-5 text-[#FDE7C8]" />
              <h2 className="text-base font-display font-bold text-white">
                Consumer Platform Accounts (`user-auth-service`)
              </h2>
            </div>
            <div className="flex flex-wrap gap-3 text-xs">
              <span className="px-3 py-1 rounded-xl bg-white/5 border border-white/10 text-white font-bold">
                {consumerStats.totalUsers} Subscribers
              </span>
              <span className="px-3 py-1 rounded-xl bg-purple-500/15 border border-purple-400/30 text-purple-200 font-bold">
                {consumerStats.totalProfiles} Profiles ({consumerStats.kidsProfiles} Kids)
              </span>
              <span className="px-3 py-1 rounded-xl bg-emerald-500/15 border border-emerald-400/30 text-emerald-300 font-bold">
                {consumerStats.activeDeviceTokens} Active Refresh Tokens
              </span>
            </div>
          </div>

          {consumerStats.recentUsers.length > 0 && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              {consumerStats.recentUsers.map((cu) => (
                <div
                  key={cu.id}
                  className="p-3 rounded-2xl bg-white/[0.04] border border-white/[0.08] space-y-1"
                >
                  <p className="text-xs font-bold text-white truncate">{cu.email}</p>
                  <p className="text-[11px] text-purple-300">
                    {cu.profileCount} Profile{cu.profileCount === 1 ? '' : 's'}
                  </p>
                  <p className="text-[10px] text-slate-400">
                    Joined {new Date(cu.createdAt).toLocaleDateString()}
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Admin List Table */}
      <div className="glass-panel rounded-3xl overflow-hidden border border-white/10 shadow-xl">
        <div className="p-4 border-b border-white/10 flex items-center justify-between">
          <h2 className="text-sm font-semibold text-white">Registered Administrator Accounts</h2>
          <span className="text-xs text-slate-400">{admins.length} Total Admins</span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-white/5 border-b border-white/10 text-xs font-semibold text-slate-400 uppercase tracking-wider">
              <tr>
                <th className="p-4">Name / ID</th>
                <th className="p-4">Email</th>
                <th className="p-4">Role</th>
                <th className="p-4">Created Date</th>
                <th className="p-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5">
              {admins.map((adm) => {
                const adminId = adm._id || adm.id || '';
                return (
                  <tr key={adminId} className="hover:bg-white/5 transition-colors">
                    <td className="p-4 font-semibold text-white flex items-center gap-2">
                      <div className="w-8 h-8 rounded-full bg-gradient-to-tr from-[#8B3DFF]/40 to-[#E11D48]/40 border border-purple-400/30 flex items-center justify-center text-white font-bold text-xs">
                        {(adm.name || adm.username || adm.email).charAt(0).toUpperCase()}
                      </div>
                      <div>
                        <div>{adm.name || adm.username || 'Admin User'}</div>
                        <div className="text-[10px] text-slate-500 font-mono">{adminId}</div>
                      </div>
                    </td>
                    <td className="p-4 text-slate-300 text-xs">{adm.email}</td>
                    <td className="p-4">
                      {currentUser?.role === 'superadmin' && adm.role !== 'superadmin' ? (
                        <select
                          value={adm.role}
                          onChange={(e) => handleRoleChange(adminId, e.target.value)}
                          className="bg-slate-900 border border-white/10 text-xs text-purple-300 rounded-lg px-2 py-1 outline-none focus:border-purple-500"
                        >
                          <option value="admin">admin</option>
                          <option value="editor">editor</option>
                        </select>
                      ) : (
                        <span
                          className={`text-xs px-2 py-1 rounded-md font-medium uppercase tracking-wider ${
                            adm.role === 'superadmin'
                              ? 'bg-purple-500/20 text-[#FDE7C8] border border-purple-500/30'
                              : 'bg-rose-500/20 text-rose-300 border border-rose-500/30'
                          }`}
                        >
                          {adm.role}
                        </span>
                      )}
                    </td>
                    <td className="p-4 text-xs text-slate-400">
                      {adm.createdAt ? new Date(adm.createdAt).toLocaleDateString() : 'N/A'}
                    </td>
                    <td className="p-4 text-right">
                      {currentUser?.role === 'superadmin' && adm.role !== 'superadmin' && (
                        <button
                          onClick={() => handleDeleteAdmin(adminId, adm.name || adm.email)}
                          className="p-2 rounded-xl text-slate-400 hover:text-rose-400 hover:bg-rose-500/10 transition"
                          title="Delete Admin"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Security Audit Logs (Superadmin) */}
      {currentUser?.role === 'superadmin' && (
        <div className="glass-panel rounded-3xl overflow-hidden border border-white/10 shadow-xl">
          <div className="p-4 border-b border-white/10 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-white flex items-center gap-2">
              <History className="w-4 h-4 text-[#FDE7C8]" /> Security & RBAC Audit Trail
            </h2>
            <span className="text-xs text-slate-400">{auditLogs.length} Recent Events</span>
          </div>

          {auditLogs.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-400">
              No audit trail records logged yet.
            </div>
          ) : (
            <div className="overflow-x-auto max-h-80 overflow-y-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-white/5 border-b border-white/10 text-slate-400 uppercase tracking-wider sticky top-0">
                  <tr>
                    <th className="p-3.5">Action</th>
                    <th className="p-3.5">Actor</th>
                    <th className="p-3.5">Target</th>
                    <th className="p-3.5">Details</th>
                    <th className="p-3.5">Timestamp</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5">
                  {auditLogs.map((log, i) => {
                    const detailsObj =
                      log.details && typeof log.details === 'object' ? log.details : null;
                    const eventLabel = log.type || log.action || 'EVENT';
                    const actorLabel =
                      log.actor ||
                      detailsObj?.email ||
                      detailsObj?.actor ||
                      detailsObj?.adminId ||
                      'System';
                    const targetLabel =
                      log.target ||
                      detailsObj?.target ||
                      detailsObj?.adminId ||
                      '—';
                    const detailsText =
                      typeof log.details === 'string'
                        ? log.details
                        : detailsObj
                        ? Object.entries(detailsObj)
                            .map(([k, v]) => `${k}: ${String(v)}`)
                            .join(' • ')
                        : '—';

                    return (
                      <tr key={log._id || i} className="hover:bg-white/[0.03]">
                        <td className="p-3.5 font-bold text-[#FDE7C8]">{eventLabel}</td>
                        <td className="p-3.5 font-mono text-purple-300">{String(actorLabel)}</td>
                        <td className="p-3.5 font-mono text-slate-400">{String(targetLabel)}</td>
                        <td className="p-3.5 text-slate-200 max-w-md truncate" title={detailsText}>
                          {detailsText}
                        </td>
                        <td className="p-3.5 text-slate-400 whitespace-nowrap">
                          {new Date(log.timestamp).toLocaleString()}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Account Settings / Self Profile Section */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <div className="glass-panel p-6 rounded-3xl border border-white/10 space-y-4">
          <h3 className="text-base font-semibold text-white flex items-center gap-2">
            <UserCheck className="w-5 h-5 text-purple-400" /> My Profile Information
          </h3>
          <form onSubmit={handleUpdateProfile} className="space-y-4">
            <Input label="Name / Handle" value={profileName} onChange={(e) => setProfileName(e.target.value)} required />
            <Input label="Email Address" type="email" value={profileEmail} onChange={(e) => setProfileEmail(e.target.value)} required />
            {profileStatus && <p className="text-xs text-purple-300">{profileStatus}</p>}
            <Button type="submit" variant="primary">
              Save Profile Changes
            </Button>
          </form>
        </div>

        <div className="glass-panel p-6 rounded-3xl border border-white/10 space-y-4">
          <h3 className="text-base font-semibold text-white flex items-center gap-2">
            <Key className="w-5 h-5 text-[#FDE7C8]" /> Change Security Password
          </h3>
          <form onSubmit={handleUpdatePassword} className="space-y-4">
            <Input
              label="Current Password"
              type="password"
              value={oldPassword}
              onChange={(e) => setOldPassword(e.target.value)}
              required
            />
            <Input
              label="New Password (min 8 chars)"
              type="password"
              value={newAccountPassword}
              onChange={(e) => setNewAccountPassword(e.target.value)}
              required
            />
            {passwordStatus && <p className="text-xs text-[#FDE7C8]">{passwordStatus}</p>}
            <Button type="submit" variant="secondary">
              Update Password
            </Button>
          </form>
        </div>
      </div>

      {/* Register Modal */}
      {showCreateModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md">
          <div className="glass-panel w-full max-w-md p-6 rounded-3xl border border-white/10 shadow-2xl space-y-4">
            <h3 className="text-lg font-bold text-white flex items-center gap-2">
              <UserPlus className="w-5 h-5 text-purple-400" /> Register New Administrator
            </h3>
            {createError && (
              <p className="text-xs text-rose-400 bg-rose-500/10 p-2 rounded-xl border border-rose-500/20">
                {createError}
              </p>
            )}
            <form onSubmit={handleCreateAdmin} className="space-y-4">
              <Input label="Full Name" value={newName} onChange={(e) => setNewName(e.target.value)} required />
              <Input label="Email Address" type="email" value={newEmail} onChange={(e) => setNewEmail(e.target.value)} required />
              <Input label="Password" type="password" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} required />
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">Assigned Role</label>
                <select
                  value={newRole}
                  onChange={(e) => setNewRole(e.target.value as 'admin' | 'superadmin')}
                  className="w-full bg-slate-900 border border-white/10 text-sm text-white rounded-xl p-3 outline-none focus:border-purple-500"
                >
                  <option value="admin">Admin</option>
                  <option value="superadmin">Superadmin</option>
                </select>
              </div>
              <div className="flex items-center justify-end gap-3 pt-2">
                <Button variant="glass" type="button" onClick={() => setShowCreateModal(false)}>
                  Cancel
                </Button>
                <Button variant="primary" type="submit">
                  Register Account
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
