import React, { useEffect, useState } from 'react';
import { Shield, UserPlus, Trash2, Key, Edit, RefreshCw, UserCheck } from 'lucide-react';
import { authService } from '../../services/auth.service';
import { AdminUser } from '../../types/auth.types';
import { useAuthStore } from '../../store/useAuthStore';
import { Button } from '../../components/common/Button';
import { Input } from '../../components/common/Input';

export const AdminUsersPage: React.FC = () => {
  const { user: currentUser } = useAuthStore();
  const [admins, setAdmins] = useState<AdminUser[]>([]);
  const [loading, setLoading] = useState(true);

  // Form states for creating new admin
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [newName, setNewName] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [newRole, setNewRole] = useState<'admin' | 'superadmin'>('admin');
  const [createError, setCreateError] = useState('');

  // Form states for profile update
  const [profileName, setProfileName] = useState(currentUser?.username || currentUser?.name || '');
  const [profileEmail, setProfileEmail] = useState(currentUser?.email || '');
  const [profileStatus, setProfileStatus] = useState('');

  // Form states for password update
  const [oldPassword, setOldPassword] = useState('');
  const [newAccountPassword, setNewAccountPassword] = useState('');
  const [passwordStatus, setPasswordStatus] = useState('');

  const fetchAdmins = async () => {
    try {
      setLoading(true);
      const res = await authService.getAllAdmins();
      setAdmins(res.data || []);
    } catch (err: any) {
      console.error('Failed to load admins', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchAdmins();
  }, []);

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
      fetchAdmins();
    } catch (err: any) {
      setCreateError(err.response?.data?.message || 'Failed to register admin');
    }
  };

  const handleDeleteAdmin = async (id: string, name?: string) => {
    if (!window.confirm(`Are you sure you want to delete admin "${name || id}"?`)) return;
    try {
      await authService.deleteAdmin(id);
      fetchAdmins();
    } catch (err: any) {
      alert(err.response?.data?.message || 'Failed to delete admin');
    }
  };

  const handleRoleChange = async (id: string, role: string) => {
    try {
      await authService.updateAdminRole(id, role);
      fetchAdmins();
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
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-white flex items-center gap-2">
            <Shield className="w-6 h-6 text-indigo-400" /> Admin Access & Identity Management
          </h1>
          <p className="text-xs text-slate-400">
            Control RBAC privileges, system superadmins, and account security
          </p>
        </div>

        <div className="flex items-center gap-3">
          <Button variant="secondary" icon={<RefreshCw className="w-4 h-4" />} onClick={fetchAdmins}>
            Refresh
          </Button>
          {currentUser?.role === 'superadmin' && (
            <Button variant="primary" icon={<UserPlus className="w-4 h-4" />} onClick={() => setShowCreateModal(true)}>
              Register Admin
            </Button>
          )}
        </div>
      </div>

      {/* Admin List Table */}
      <div className="glass-panel rounded-3xl overflow-hidden border border-white/10 shadow-xl">
        <div className="p-4 border-b border-white/10 flex items-center justify-between">
          <h2 className="text-sm font-semibold text-white">Registered Administrator Accounts</h2>
          <span className="text-xs text-slate-400">{admins.length} Total Users</span>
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
                      <div className="w-8 h-8 rounded-full bg-indigo-600/30 border border-indigo-500/30 flex items-center justify-center text-indigo-300 font-bold text-xs">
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
                          className="bg-slate-900 border border-white/10 text-xs text-indigo-300 rounded-lg px-2 py-1 outline-none focus:border-indigo-500"
                        >
                          <option value="admin">admin</option>
                          <option value="editor">editor</option>
                        </select>
                      ) : (
                        <span
                          className={`text-xs px-2 py-1 rounded-md font-medium uppercase tracking-wider ${
                            adm.role === 'superadmin'
                              ? 'bg-purple-500/20 text-purple-300 border border-purple-500/30'
                              : 'bg-indigo-500/20 text-indigo-300 border border-indigo-500/30'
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

      {/* Account Settings / Self Profile Section */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {/* Profile Details Form */}
        <div className="glass-panel p-6 rounded-3xl border border-white/10 space-y-4">
          <h3 className="text-base font-semibold text-white flex items-center gap-2">
            <UserCheck className="w-5 h-5 text-indigo-400" /> My Profile Information
          </h3>
          <form onSubmit={handleUpdateProfile} className="space-y-4">
            <Input label="Name / Handle" value={profileName} onChange={(e) => setProfileName(e.target.value)} required />
            <Input label="Email Address" type="email" value={profileEmail} onChange={(e) => setProfileEmail(e.target.value)} required />
            {profileStatus && <p className="text-xs text-indigo-400">{profileStatus}</p>}
            <Button type="submit" variant="primary">
              Save Profile Changes
            </Button>
          </form>
        </div>

        {/* Change Password Form */}
        <div className="glass-panel p-6 rounded-3xl border border-white/10 space-y-4">
          <h3 className="text-base font-semibold text-white flex items-center gap-2">
            <Key className="w-5 h-5 text-amber-400" /> Change Security Password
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
            {passwordStatus && <p className="text-xs text-amber-400">{passwordStatus}</p>}
            <Button type="submit" variant="secondary">
              Update Password
            </Button>
          </form>
        </div>
      </div>

      {/* Register Modal */}
      {showCreateModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-md">
          <div className="glass-panel w-full max-w-md p-6 rounded-3xl border border-white/10 shadow-2xl space-y-4">
            <h3 className="text-lg font-bold text-white flex items-center gap-2">
              <UserPlus className="w-5 h-5 text-indigo-400" /> Register New Administrator
            </h3>
            {createError && <p className="text-xs text-rose-400 bg-rose-500/10 p-2 rounded-xl border border-rose-500/20">{createError}</p>}
            <form onSubmit={handleCreateAdmin} className="space-y-4">
              <Input label="Full Name" value={newName} onChange={(e) => setNewName(e.target.value)} required />
              <Input label="Email Address" type="email" value={newEmail} onChange={(e) => setNewEmail(e.target.value)} required />
              <Input label="Password" type="password" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} required />
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">Assigned Role</label>
                <select
                  value={newRole}
                  onChange={(e) => setNewRole(e.target.value as 'admin' | 'superadmin')}
                  className="w-full bg-slate-900 border border-white/10 text-sm text-white rounded-xl p-3 outline-none focus:border-indigo-500"
                >
                  <option value="admin">Admin</option>
                  <option value="superadmin">Superadmin</option>
                </select>
              </div>
              <div className="flex items-center justify-end gap-3 pt-2">
                <Button variant="glass" onClick={() => setShowCreateModal(false)}>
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
