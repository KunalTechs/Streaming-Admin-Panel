import React, { useState } from 'react';
import { X, Plus, Lock, Check, Trash2, ShieldAlert } from 'lucide-react';
import { useUserAuthStore } from '../../store/useUserAuthStore';
import { userAuthService } from '../../services/userAuth.service';
import { UserProfile } from '../../types/userAuth.types';

const AVATAR_OPTIONS = [
  '/avatars/avatar-1.svg',
  '/avatars/avatar-2.svg',
  '/avatars/avatar-3.svg',
  '/avatars/avatar-4.svg',
  '/avatars/avatar-5.svg',
];

interface ProfileSelectorModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const ProfileSelectorModal: React.FC<ProfileSelectorModalProps> = ({ isOpen, onClose }) => {
  const { user, activeProfile, setActiveProfile, setProfiles } = useUserAuthStore();
  const [isAdding, setIsAdding] = useState(false);
  const [newProfileName, setNewProfileName] = useState('');
  const [selectedAvatar, setSelectedAvatar] = useState(AVATAR_OPTIONS[0]);
  const [isKids, setIsKids] = useState(false);
  const [newPinCode, setNewPinCode] = useState('');
  const [pinTargetProfile, setPinTargetProfile] = useState<UserProfile | null>(null);
  const [pinInput, setPinInput] = useState('');
  const [pinError, setPinError] = useState<string | null>(null);
  const [verifyingPin, setVerifyingPin] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!isOpen || !user) return null;

  const handleSelectProfile = (profile: UserProfile) => {
    if (activeProfile?.isKids && !profile.isKids && profile.hasPin) {
      setPinTargetProfile(profile);
      setPinInput('');
      setPinError(null);
      return;
    }
    setActiveProfile(profile);
    onClose();
  };

  const handleVerifyPinSwitch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pinTargetProfile || !pinInput.trim()) return;
    setVerifyingPin(true);
    setPinError(null);
    try {
      const res = await userAuthService.verifyProfilePin(pinTargetProfile._id, pinInput.trim());
      if (res.verified) {
        setActiveProfile(pinTargetProfile);
        setPinTargetProfile(null);
        setPinInput('');
        onClose();
      } else {
        setPinError(res.message || 'Incorrect Profile PIN');
      }
    } catch (err: any) {
      setPinError(err.response?.data?.message || 'Incorrect Profile PIN');
    } finally {
      setVerifyingPin(false);
    }
  };

  const handleCreateProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newProfileName.trim()) return;

    setLoading(true);
    setError(null);
    try {
      const res = await userAuthService.createProfile(
        newProfileName.trim(),
        selectedAvatar,
        isKids,
        !isKids && newPinCode.trim() ? newPinCode.trim() : undefined
      );
      if (res.success && res.profiles) {
        setProfiles(res.profiles);
        const created = res.profiles[res.profiles.length - 1];
        if (created) setActiveProfile(created);
        setIsAdding(false);
        setNewProfileName('');
        setNewPinCode('');
        onClose();
      } else {
        setError('Failed to create profile');
      }
    } catch (err: any) {
      setError(
        err.response?.data?.error ||
          err.response?.data?.message ||
          'Failed to create profile'
      );
    } finally {
      setLoading(false);
    }
  };

  const handleDeleteProfile = async (e: React.MouseEvent, profileId: string) => {
    e.stopPropagation();
    if (!window.confirm('Are you sure you want to delete this profile?')) return;

    try {
      const res = await userAuthService.deleteProfile(profileId);
      if (res.success && res.profiles) {
        setProfiles(res.profiles);
        if (activeProfile?._id === profileId && res.profiles.length > 0) {
          setActiveProfile(res.profiles[0]);
        }
      }
    } catch (err: any) {
      alert(err.response?.data?.message || 'Failed to delete profile');
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/85 backdrop-blur-md animate-fadeIn">
      <div className="relative w-full max-w-2xl glass-panel rounded-3xl p-8 border border-white/10 shadow-2xl overflow-hidden bg-slate-950/90">
        
        {/* Close Button */}
        <button
          onClick={onClose}
          className="absolute top-4 right-4 p-2 rounded-full hover:bg-white/10 text-slate-400 hover:text-white transition"
        >
          <X className="w-5 h-5" />
        </button>

        {pinTargetProfile ? (
          <div className="max-w-sm mx-auto py-4 space-y-5 text-center">
            <div className="w-14 h-14 mx-auto rounded-2xl bg-indigo-500/20 border border-indigo-400/30 flex items-center justify-center text-indigo-300">
              <Lock className="w-7 h-7" />
            </div>
            <div>
              <h2 className="text-xl font-display font-bold text-white">Parental PIN Required</h2>
              <p className="text-xs text-slate-400 mt-1">
                Enter the PIN for <span className="text-white font-semibold">{pinTargetProfile.name}</span> to exit Kids Safe Mode
              </p>
            </div>
            {pinError && (
              <div className="p-2.5 rounded-xl bg-red-500/10 border border-red-500/30 text-red-400 text-xs">
                {pinError}
              </div>
            )}
            <form onSubmit={handleVerifyPinSwitch} className="space-y-4">
              <input
                type="password"
                inputMode="numeric"
                maxLength={6}
                autoFocus
                required
                value={pinInput}
                onChange={(e) => setPinInput(e.target.value.replace(/\D/g, ''))}
                placeholder="4-6 digit PIN"
                className="w-full glass-input rounded-xl px-4 py-3 text-center text-lg tracking-[0.4em] text-white focus:border-indigo-500"
              />
              <div className="flex gap-3">
                <button
                  type="button"
                  onClick={() => setPinTargetProfile(null)}
                  className="flex-1 py-2.5 rounded-xl glass-panel hover:bg-white/10 text-slate-300 text-sm font-semibold border border-white/10 transition"
                >
                  Back
                </button>
                <button
                  type="submit"
                  disabled={verifyingPin}
                  className="flex-1 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-sm font-semibold shadow-lg transition disabled:opacity-50"
                >
                  {verifyingPin ? 'Checking...' : 'Unlock Profile'}
                </button>
              </div>
            </form>
          </div>
        ) : !isAdding ? (
          <div>
            <div className="text-center mb-8">
              <h2 className="text-3xl font-extrabold font-display text-white tracking-tight">Who's Watching?</h2>
              <p className="text-xs text-slate-400 mt-1">Select your profile to load personalized watch history & recommendations</p>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-6 my-6 max-h-[60vh] overflow-y-auto p-2">
              {user.profiles?.map((prof) => {
                const isActive = activeProfile?._id === prof._id;
                return (
                  <div
                    key={prof._id}
                    onClick={() => handleSelectProfile(prof)}
                    className={`group relative cursor-pointer flex flex-col items-center p-4 rounded-2xl glass-panel border transition-all duration-300 ${
                      isActive
                        ? 'border-indigo-500 bg-indigo-600/10 shadow-lg shadow-indigo-500/20 scale-105'
                        : 'border-white/10 hover:border-indigo-400/50 hover:scale-105 hover:bg-white/5'
                    }`}
                  >
                    {/* Delete Profile button (only if > 1 profiles) */}
                    {user.profiles.length > 1 && (
                      <button
                        onClick={(e) => handleDeleteProfile(e, prof._id)}
                        className="absolute top-2 right-2 p-1.5 rounded-lg bg-red-500/20 opacity-0 group-hover:opacity-100 text-red-400 hover:bg-red-500 hover:text-white transition"
                        title="Delete Profile"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}

                    <div className="relative w-20 h-20 rounded-full overflow-hidden border-2 border-indigo-500/30 group-hover:border-indigo-400 mb-3 shadow-md">
                      <img
                        src={prof.avatar || (prof as any).avatarUrl || '/avatars/avatar-1.svg'}
                        alt={prof.name}
                        className="w-full h-full object-cover"
                      />
                      {isActive && (
                        <div className="absolute inset-0 bg-indigo-600/30 flex items-center justify-center">
                          <Check className="w-8 h-8 text-white drop-shadow-md" />
                        </div>
                      )}
                    </div>

                    <span className="text-sm font-semibold text-white group-hover:text-indigo-300 transition">
                      {prof.name}
                    </span>
                    {prof.isKids && (
                      <span className="mt-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-500/20 text-amber-300 border border-amber-500/30">
                        KIDS
                      </span>
                    )}
                  </div>
                );
              })}

              {/* Add Profile Tile (Max 5 profiles) */}
              {(user.profiles?.length || 0) < 5 && (
                <div
                  onClick={() => setIsAdding(true)}
                  className="cursor-pointer flex flex-col items-center justify-center p-4 rounded-2xl border-2 border-dashed border-white/20 hover:border-indigo-500 hover:bg-white/5 transition-all duration-200 group"
                >
                  <div className="w-20 h-20 rounded-full border-2 border-dashed border-white/30 flex items-center justify-center mb-3 group-hover:scale-105 group-hover:border-indigo-400 transition">
                    <Plus className="w-8 h-8 text-slate-400 group-hover:text-indigo-400" />
                  </div>
                  <span className="text-xs font-semibold text-slate-400 group-hover:text-white">Add Profile</span>
                </div>
              )}
            </div>
          </div>
        ) : (
          <div>
            <div className="text-center mb-6">
              <h2 className="text-2xl font-bold font-display text-white">Add New Profile</h2>
              <p className="text-xs text-slate-400 mt-1">Add a profile for another viewer in your household</p>
            </div>

            {error && (
              <div className="mb-4 p-3 rounded-xl bg-red-500/10 border border-red-500/30 text-red-400 text-xs flex items-center gap-2">
                <ShieldAlert className="w-4 h-4 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            <form onSubmit={handleCreateProfile} className="space-y-5">
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">Profile Name</label>
                <input
                  type="text"
                  required
                  value={newProfileName}
                  onChange={(e) => setNewProfileName(e.target.value)}
                  placeholder="e.g. Alex"
                  className="w-full glass-input rounded-xl px-4 py-2.5 text-sm text-white focus:border-indigo-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-2">Choose Avatar</label>
                <div className="flex gap-3 overflow-x-auto pb-2">
                  {AVATAR_OPTIONS.map((avatar, i) => (
                    <img
                      key={i}
                      src={avatar}
                      alt="Avatar option"
                      onClick={() => setSelectedAvatar(avatar)}
                      className={`w-14 h-14 rounded-full cursor-pointer object-cover border-2 transition ${
                        selectedAvatar === avatar ? 'border-indigo-500 scale-110 shadow-lg shadow-indigo-500/30' : 'border-transparent opacity-60 hover:opacity-100'
                      }`}
                    />
                  ))}
                </div>
              </div>

              <div className="flex items-center gap-3 bg-white/5 p-3 rounded-xl border border-white/10">
                <input
                  type="checkbox"
                  id="kidsProfile"
                  checked={isKids}
                  onChange={(e) => setIsKids(e.target.checked)}
                  className="w-4 h-4 rounded text-indigo-600 focus:ring-indigo-500 bg-slate-900 border-white/20"
                />
                <label htmlFor="kidsProfile" className="text-xs text-slate-300 cursor-pointer">
                  Kids Profile (Safe catalog & simplified experience)
                </label>
              </div>

              {!isKids && (
                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">
                    Parental Lock PIN (Optional, 4–6 digits)
                  </label>
                  <input
                    type="password"
                    inputMode="numeric"
                    maxLength={6}
                    value={newPinCode}
                    onChange={(e) => setNewPinCode(e.target.value.replace(/\D/g, ''))}
                    placeholder="Set PIN to lock Kids Safe Mode exit"
                    className="w-full glass-input rounded-xl px-4 py-2.5 text-sm text-white focus:border-indigo-500"
                  />
                </div>
              )}

              <div className="flex gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setIsAdding(false)}
                  className="flex-1 py-2.5 rounded-xl glass-panel hover:bg-white/10 text-slate-300 text-sm font-semibold border border-white/10 transition"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={loading}
                  className="flex-1 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-sm font-semibold shadow-lg shadow-indigo-600/30 transition disabled:opacity-50"
                >
                  {loading ? 'Creating...' : 'Save Profile'}
                </button>
              </div>
            </form>
          </div>
        )}
      </div>
    </div>
  );
};
