import React, { useState, useEffect, useCallback } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { vehicleAPI } from '../../services/api';
import VehicleCard from '../../components/vehicle/VehicleCard';
import VehicleForm from '../../components/vehicle/VehicleForm';
import {
  ArrowLeft,
  User,
  Mail,
  ShieldCheck,
  Pencil,
  Save,
  X,
  CheckCircle2,
  Car,
  Plus,
  AlertCircle,
  Loader2,
} from 'lucide-react';
import '../../styles/Profile.css';
import '../../styles/Vehicle.css';

const Profile = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const { user, refreshVehicleStatus } = useAuth();

  const [formData, setFormData] = useState({
    name: user?.name || '',
    email: user?.email || '',
    phone: user?.phone || '',
  });

  const [isEditing, setIsEditing] = useState(false);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState('');

  // ─── Vehicle State ───────────────────────────────────────────
  const [vehicles, setVehicles] = useState([]);
  const [loadingVehicles, setLoadingVehicles] = useState(true);
  const [showVehicleModal, setShowVehicleModal] = useState(false);
  const [editingVehicle, setEditingVehicle] = useState(null);
  const [vehicleFeedback, setVehicleFeedback] = useState({ text: '', type: '' });
  const [actionVehicleId, setActionVehicleId] = useState(null);

  // Fetch vehicles
  const fetchVehicles = useCallback(async () => {
    try {
      setLoadingVehicles(true);
      const res = await vehicleAPI.list();
      setVehicles(res.data?.data || []);
    } catch (err) {
      console.error('Failed to fetch vehicles', err);
    } finally {
      setLoadingVehicles(false);
    }
  }, []);

  useEffect(() => {
    fetchVehicles();
  }, [fetchVehicles]);

  // Auto-open add vehicle modal if requested via location state / search
  useEffect(() => {
    if (location.search.includes('action=add-vehicle') || location.state?.openAddVehicle) {
      setEditingVehicle(null);
      setShowVehicleModal(true);
      if (location.state?.openAddVehicle) {
        navigate(location.pathname, { replace: true, state: {} });
      }
    }
  }, [location, navigate]);

  const handleUpdate = async (e) => {
    e.preventDefault();
    setLoading(true);
    setTimeout(() => {
      setLoading(false);
      setMessage('Profile updated successfully');
      setIsEditing(false);
      setTimeout(() => setMessage(''), 3500);
    }, 1000);
  };

  // Set Primary Handler
  const handleSetPrimary = async (vehicleId) => {
    try {
      setActionVehicleId(vehicleId);
      await vehicleAPI.setPrimary(vehicleId);
      await fetchVehicles();
      if (refreshVehicleStatus) await refreshVehicleStatus();
      setVehicleFeedback({ text: 'Primary vehicle updated', type: 'success' });
      setTimeout(() => setVehicleFeedback({ text: '', type: '' }), 3500);
    } catch (err) {
      setVehicleFeedback({
        text: err.response?.data?.message || 'Failed to update primary vehicle',
        type: 'error',
      });
      setTimeout(() => setVehicleFeedback({ text: '', type: '' }), 4000);
    } finally {
      setActionVehicleId(null);
    }
  };

  // Delete Handler
  const handleDelete = async (vehicleId) => {
    if (!window.confirm('Are you sure you want to remove this vehicle?')) return;
    try {
      setActionVehicleId(vehicleId);
      await vehicleAPI.remove(vehicleId);
      await fetchVehicles();
      if (refreshVehicleStatus) await refreshVehicleStatus();
      setVehicleFeedback({ text: 'Vehicle removed successfully', type: 'success' });
      setTimeout(() => setVehicleFeedback({ text: '', type: '' }), 3500);
    } catch (err) {
      setVehicleFeedback({
        text: err.response?.data?.message || 'Failed to remove vehicle',
        type: 'error',
      });
      setTimeout(() => setVehicleFeedback({ text: '', type: '' }), 4000);
    } finally {
      setActionVehicleId(null);
    }
  };

  const handleEdit = (vehicle) => {
    setEditingVehicle(vehicle);
    setShowVehicleModal(true);
  };

  const handleAdd = () => {
    setEditingVehicle(null);
    setShowVehicleModal(true);
  };

  const handleFormSaved = async () => {
    setShowVehicleModal(false);
    setEditingVehicle(null);
    await fetchVehicles();
    if (refreshVehicleStatus) await refreshVehicleStatus();
    setVehicleFeedback({ text: 'Vehicle saved successfully', type: 'success' });
    setTimeout(() => setVehicleFeedback({ text: '', type: '' }), 3500);
  };

  // Initials for avatar
  const getInitials = (name) => {
    if (!name) return 'U';
    const parts = name.trim().split(' ');
    return parts.length >= 2
      ? (parts[0][0] + parts[1][0]).toUpperCase()
      : parts[0][0].toUpperCase();
  };

  return (
    <div className="profile-page">
      <div className="profile-inner">

        {/* ── Left panel — Avatar hero ──────────────────────── */}
        <aside className="profile-left">
          <button className="back-btn" onClick={() => navigate('/home')}>
            <ArrowLeft size={15} strokeWidth={1.5} />
            Back
          </button>

          <div className="avatar-hero">
            <div className="avatar-glow" />
            <div className="profile-avatar">
              {getInitials(user?.name)}
            </div>
          </div>

          <div className="profile-meta">
            <h2 className="profile-name">{user?.name || 'User'}</h2>
            <span className="profile-role-badge">
              <ShieldCheck size={12} strokeWidth={1.5} />
              {user?.role?.toUpperCase() || 'USER'}
            </span>
          </div>

          <p className="profile-hint">
            Register your vehicles below to easily book parking and EV charging bays.
          </p>
        </aside>

        {/* ── Right panel — Profile + Vehicles ───────────────── */}
        <main className="profile-right">
          <div className="profile-right-header">
            <div>
              <p className="section-eyebrow">Account</p>
              <h1>My Profile</h1>
            </div>
            {!isEditing && (
              <button className="edit-btn" onClick={() => setIsEditing(true)}>
                <Pencil size={14} strokeWidth={1.5} />
                Edit Profile
              </button>
            )}
          </div>

          {message && (
            <div className="success-msg">
              <CheckCircle2 size={15} strokeWidth={1.5} />
              {message}
            </div>
          )}

          <form className="profile-form" onSubmit={handleUpdate}>
            {/* Full Name */}
            <div className="form-field">
              <label className="field-label">
                <User size={12} strokeWidth={1.5} />
                Full Name
              </label>
              <input
                type="text"
                className={`field-input ${isEditing ? 'editable' : ''}`}
                value={formData.name}
                disabled={!isEditing}
                onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                placeholder="Your full name"
              />
            </div>

            {/* Email */}
            <div className="form-field">
              <label className="field-label">
                <Mail size={12} strokeWidth={1.5} />
                Email Address
              </label>
              <input
                type="email"
                className="field-input"
                value={formData.email}
                disabled={true}
                placeholder="Email address"
              />
              <span className="field-hint">Email cannot be changed.</span>
            </div>

            {/* Role */}
            <div className="form-field">
              <label className="field-label">
                <ShieldCheck size={12} strokeWidth={1.5} />
                Account Role
              </label>
              <input
                type="text"
                className="field-input"
                value={user?.role?.toUpperCase() || 'USER'}
                disabled={true}
              />
            </div>

            {isEditing && (
              <div className="form-actions">
                <button type="submit" className="save-btn" disabled={loading}>
                  {loading ? (
                    <span className="mini-spinner" />
                  ) : (
                    <Save size={15} strokeWidth={1.5} />
                  )}
                  {loading ? 'Saving...' : 'Save Changes'}
                </button>
                <button
                  type="button"
                  className="cancel-btn"
                  onClick={() => setIsEditing(false)}
                >
                  <X size={15} strokeWidth={1.5} />
                  Cancel
                </button>
              </div>
            )}
          </form>

          {/* ── My Vehicles Section ──────────────────────────── */}
          <div className="vehicles-section" style={{ marginTop: '48px', paddingTop: '32px', borderTop: '1px solid rgba(255,255,255,0.08)' }}>
            <div className="vehicles-section-header">
              <div>
                <p className="section-eyebrow" style={{ color: '#8b5cf6' }}>Registered Fleet</p>
                <h2 style={{ fontSize: '1.4rem', fontWeight: 800, display: 'flex', alignItems: 'center', gap: '10px' }}>
                  <Car size={22} color="#a78bfa" />
                  My Vehicles
                  <span style={{ fontSize: '0.8rem', padding: '2px 8px', borderRadius: '12px', background: 'rgba(139, 92, 246, 0.15)', color: '#c4b5fd', fontWeight: 600 }}>
                    {vehicles.length}/5
                  </span>
                </h2>
              </div>
              <button
                className="add-vehicle-btn"
                onClick={handleAdd}
                disabled={vehicles.length >= 5}
                title={vehicles.length >= 5 ? 'Maximum limit of 5 vehicles reached' : 'Add new vehicle'}
              >
                <Plus size={15} />
                Add Vehicle
              </button>
            </div>

            {vehicleFeedback.text && (
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '8px',
                  padding: '10px 14px',
                  borderRadius: '10px',
                  marginBottom: '16px',
                  fontSize: '13px',
                  background: vehicleFeedback.type === 'error' ? 'rgba(239, 68, 68, 0.1)' : 'rgba(16, 185, 129, 0.1)',
                  color: vehicleFeedback.type === 'error' ? '#ef4444' : '#10b981',
                  border: `1px solid ${vehicleFeedback.type === 'error' ? 'rgba(239, 68, 68, 0.25)' : 'rgba(16, 185, 129, 0.25)'}`,
                }}
              >
                {vehicleFeedback.type === 'error' ? <AlertCircle size={16} /> : <CheckCircle2 size={16} />}
                {vehicleFeedback.text}
              </div>
            )}

            {loadingVehicles ? (
              <div style={{ display: 'flex', justifyContent: 'center', padding: '40px 0', color: '#a1a1aa' }}>
                <Loader2 className="animate-spin" size={24} />
              </div>
            ) : vehicles.length === 0 ? (
              <div className="vehicles-empty">
                <div className="vehicles-empty-icon">
                  <Car size={28} />
                </div>
                <h3>No vehicles registered yet</h3>
                <p>
                  You must register at least one vehicle before booking a parking slot or EV charging bay.
                </p>
                <button className="vehicle-gate-btn" onClick={handleAdd}>
                  <Plus size={16} />
                  Add Your First Vehicle
                </button>
              </div>
            ) : (
              <div className="vehicles-list">
                {vehicles.map((v) => (
                  <VehicleCard
                    key={v._id}
                    vehicle={v}
                    loading={actionVehicleId === v._id}
                    onEdit={handleEdit}
                    onDelete={handleDelete}
                    onSetPrimary={handleSetPrimary}
                  />
                ))}
              </div>
            )}
          </div>

          {/* ── Vehicle Form Modal ────────────────────────────── */}
          {showVehicleModal && (
            <VehicleForm
              vehicle={editingVehicle}
              onClose={() => {
                setShowVehicleModal(false);
                setEditingVehicle(null);
              }}
              onSaved={handleFormSaved}
            />
          )}

        </main>
      </div>
    </div>
  );
};

export default Profile;
