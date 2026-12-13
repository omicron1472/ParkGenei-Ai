import React, { useState, useEffect, useCallback, useRef } from 'react';
import { vehicleAPI } from '../../services/api';
import PlateInput from './PlateInput';
import { X, Bike, Car, Truck, Zap, Save, Plus, AlertTriangle } from 'lucide-react';

/**
 * VehicleForm — Add / Edit vehicle modal.
 * Dependent dropdowns: type → make → model → auto-fill category + fuelTypes.
 * EV fields appear when fuelType === 'Electric'.
 */
const VehicleForm = ({ vehicle = null, onClose, onSaved }) => {
  const isEdit = !!vehicle;
  const [meta, setMeta] = useState(() => vehicleAPI.getCachedMeta?.() || null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [fieldErrors, setFieldErrors] = useState({});

  // ─── Form State ──────────────────────────────────────────────
  const [vehicleType, setVehicleType] = useState(vehicle?.vehicleType || '');
  const [make, setMake] = useState(vehicle?.make || '');
  const [model, setModel] = useState(vehicle?.model || '');
  const [fuelType, setFuelType] = useState(vehicle?.fuelType || '');
  const [category, setCategory] = useState(vehicle?.category || '');
  const [plateNumber, setPlateNumber] = useState(vehicle?.plateNumber || '');
  const [color, setColor] = useState(vehicle?.color || '');
  const [nickname, setNickname] = useState(vehicle?.nickname || '');

  // EV fields
  const [connectorType, setConnectorType] = useState(vehicle?.connectorType || '');
  const [batteryCapacityKWh, setBatteryCapacityKWh] = useState(vehicle?.batteryCapacityKWh || '');
  const [rangeKm, setRangeKm] = useState(vehicle?.rangeKm || '');

  // Searchable make dropdown
  const [makeSearch, setMakeSearch] = useState(vehicle?.make || '');
  const [showMakeDropdown, setShowMakeDropdown] = useState(false);
  const makeDropdownRef = useRef(null);

  // Searchable model dropdown
  const [modelSearch, setModelSearch] = useState(vehicle?.model || '');
  const [showModelDropdown, setShowModelDropdown] = useState(false);
  const modelDropdownRef = useRef(null);

  const isEV = fuelType === 'Electric';

  // ─── Load Meta (background refresh) ───────────────────────────
  useEffect(() => {
    let isMounted = true;
    const load = async () => {
      try {
        const res = await vehicleAPI.getMeta();
        if (isMounted && res?.data?.data) {
          setMeta(res.data.data);
        }
      } catch (err) {
        if (isMounted && !meta) {
          setError('Failed to load vehicle catalog. Please retry.');
        }
      }
    };
    load();
    return () => { isMounted = false; };
  }, [meta]);

  // ─── Derived Data ────────────────────────────────────────────
  const getMakes = useCallback(() => {
    if (!meta || !vehicleType) return [];
    const typeData = meta.vehicleData[vehicleType];
    if (!typeData) return [];
    return typeData.makes.map(m => m.name);
  }, [meta, vehicleType]);

  const getModels = useCallback(() => {
    if (!meta || !vehicleType || !make) return [];
    const typeData = meta.vehicleData[vehicleType];
    if (!typeData) return [];
    const makeObj = typeData.makes.find(m => m.name === make);
    if (!makeObj) return [];
    return makeObj.models;
  }, [meta, vehicleType, make]);

  const getModelObj = useCallback(() => {
    const models = getModels();
    return models.find(m => m.name === model);
  }, [getModels, model]);

  // ─── Auto-fill on model select ───────────────────────────────
  useEffect(() => {
    const modelObj = getModelObj();
    if (modelObj) {
      if (modelObj.category) setCategory(modelObj.category);
      // Auto-select fuel type if only one option
      if (modelObj.fuelTypes?.length === 1) {
        setFuelType(modelObj.fuelTypes[0]);
      }
      // Auto-fill default connector for EVs
      if (modelObj.defaultConnector && modelObj.fuelTypes?.includes('Electric')) {
        setConnectorType(modelObj.defaultConnector);
      }
    }
  }, [model, getModelObj]);

  // ─── Reset cascading on type change ──────────────────────────
  useEffect(() => {
    if (!isEdit) {
      setMake('');
      setMakeSearch('');
      setModel('');
      setModelSearch('');
      setFuelType('');
      setCategory('');
      setConnectorType('');
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [vehicleType]);

  // ─── Reset model on make change ──────────────────────────────
  useEffect(() => {
    if (!isEdit) {
      setModel('');
      setModelSearch('');
      setFuelType('');
      setCategory('');
      setConnectorType('');
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [make]);

  // ─── Close dropdowns on outside click ────────────────────────
  useEffect(() => {
    const handleClick = (e) => {
      if (makeDropdownRef.current && !makeDropdownRef.current.contains(e.target)) {
        setShowMakeDropdown(false);
      }
      if (modelDropdownRef.current && !modelDropdownRef.current.contains(e.target)) {
        setShowModelDropdown(false);
      }
    };
    document.addEventListener('mousedown', handleClick);
    return () => document.removeEventListener('mousedown', handleClick);
  }, []);

  // ─── Validation ──────────────────────────────────────────────
  const validate = () => {
    const errors = {};
    if (!vehicleType) errors.vehicleType = 'Required';
    if (!make) errors.make = 'Required';
    if (!model) errors.model = 'Required';
    if (!fuelType) errors.fuelType = 'Required';
    if (!plateNumber) errors.plateNumber = 'Required';
    if (vehicleType === 'fourWheeler' && !category) errors.category = 'Required for 4-wheelers';
    if (isEV && !connectorType) errors.connectorType = 'Required for EVs';

    // Plate format validation
    if (plateNumber && meta?.plateFormats) {
      const valid = meta.plateFormats.some(p => new RegExp(p).test(plateNumber));
      if (!valid) errors.plateNumber = 'Invalid plate format';
    }

    setFieldErrors(errors);
    return Object.keys(errors).length === 0;
  };

  // ─── Submit ──────────────────────────────────────────────────
  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!validate()) return;

    setLoading(true);
    setError('');

    const data = {
      vehicleType,
      fuelType,
      make,
      model,
      category: category || undefined,
      plateNumber,
      color: color || undefined,
      nickname: nickname || undefined,
      connectorType: isEV ? connectorType : undefined,
      batteryCapacityKWh: isEV && batteryCapacityKWh ? Number(batteryCapacityKWh) : undefined,
      rangeKm: isEV && rangeKm ? Number(rangeKm) : undefined,
    };

    try {
      if (isEdit) {
        await vehicleAPI.update(vehicle._id, data);
      } else {
        await vehicleAPI.create(data);
      }
      onSaved();
    } catch (err) {
      const msg = err.response?.data?.message || 'Failed to save vehicle';
      setError(msg);
    } finally {
      setLoading(false);
    }
  };

  // ─── Filtered Lists ─────────────────────────────────────────
  const filteredMakes = getMakes().filter(m =>
    m.toLowerCase().includes(makeSearch.toLowerCase())
  );

  const filteredModels = getModels().filter(m =>
    m.name.toLowerCase().includes(modelSearch.toLowerCase())
  );

  const modelObj = getModelObj();
  const availableFuels = modelObj?.fuelTypes || meta?.fuelTypes || [];

  if (!meta) {
    return (
      <div className="vehicle-modal-overlay" onClick={onClose}>
        <div className="vehicle-modal" onClick={e => e.stopPropagation()}>
          <div style={{ textAlign: 'center', padding: 40, color: error ? '#f87171' : '#a1a1aa' }}>
            {error ? (
              <>
                <AlertTriangle size={36} style={{ margin: '0 auto 16px', color: '#ef4444' }} />
                <p style={{ marginBottom: 16 }}>{error}</p>
                <button type="button" className="btn-primary" onClick={() => window.location.reload()}>Retry</button>
              </>
            ) : (
              <>
                <div className="spinner" style={{ margin: '0 auto 16px' }} />
                Loading vehicle data...
              </>
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="vehicle-modal-overlay" onClick={onClose}>
      <div className="vehicle-modal" onClick={e => e.stopPropagation()}>
        <div className="vehicle-modal-header">
          <h2>
            {isEdit ? <><Save size={18} /> Edit Vehicle</> : <><Plus size={18} /> Add Vehicle</>}
          </h2>
          <button className="vehicle-modal-close" onClick={onClose}>
            <X size={16} />
          </button>
        </div>

        {error && (
          <div style={{
            padding: '10px 14px', marginBottom: 16, borderRadius: 10,
            background: 'rgba(239,68,68,0.1)', border: '1px solid rgba(239,68,68,0.3)',
            color: '#ef4444', fontSize: 13, display: 'flex', alignItems: 'center', gap: 8,
          }}>
            <AlertTriangle size={14} /> {error}
          </div>
        )}

        <form onSubmit={handleSubmit}>
          {/* Vehicle Type */}
          <div className="vf-group" style={{ marginBottom: 14 }}>
            <label>Vehicle Type <span className="required">*</span></label>
            <div className="type-selector">
              {[
                { value: 'twoWheeler', label: '2 Wheeler', icon: Bike },
                { value: 'fourWheeler', label: '4 Wheeler', icon: Car },
                { value: 'threeWheeler', label: '3 Wheeler', icon: Car },
                { value: 'heavyVehicle', label: 'Heavy', icon: Truck },
              ].map(opt => (
                <button
                  key={opt.value}
                  type="button"
                  className={`type-option ${vehicleType === opt.value ? 'active' : ''}`}
                  onClick={() => setVehicleType(opt.value)}
                >
                  <opt.icon size={18} /> {opt.label}
                </button>
              ))}
            </div>
            {fieldErrors.vehicleType && <span className="vf-error">{fieldErrors.vehicleType}</span>}
          </div>

          {vehicleType && (
            <>
              {/* Make (searchable) */}
              <div className="vf-row">
                <div className="vf-group" ref={makeDropdownRef}>
                  <label>Make / Brand <span className="required">*</span></label>
                  <div className="searchable-select">
                    <input
                      type="text"
                      className="searchable-select-input"
                      placeholder="Search brand..."
                      value={makeSearch}
                      onChange={(e) => {
                        setMakeSearch(e.target.value);
                        setShowMakeDropdown(true);
                        if (e.target.value !== make) setMake('');
                      }}
                      onFocus={() => setShowMakeDropdown(true)}
                    />
                    {showMakeDropdown && (
                      <div className="searchable-dropdown">
                        {filteredMakes.length === 0 ? (
                          <div className="searchable-no-results">No brands found</div>
                        ) : (
                          filteredMakes.map(m => (
                            <div
                              key={m}
                              className={`searchable-option ${make === m ? 'highlighted' : ''}`}
                              onClick={() => {
                                setMake(m);
                                setMakeSearch(m);
                                setShowMakeDropdown(false);
                              }}
                            >
                              {m}
                            </div>
                          ))
                        )}
                      </div>
                    )}
                  </div>
                  {fieldErrors.make && <span className="vf-error">{fieldErrors.make}</span>}
                </div>

                {/* Model (searchable) */}
                <div className="vf-group" ref={modelDropdownRef}>
                  <label>Model <span className="required">*</span></label>
                  <div className="searchable-select">
                    <input
                      type="text"
                      className="searchable-select-input"
                      placeholder={make ? "Search model..." : "Select brand first"}
                      value={modelSearch}
                      onChange={(e) => {
                        setModelSearch(e.target.value);
                        setShowModelDropdown(true);
                        if (e.target.value !== model) setModel('');
                      }}
                      onFocus={() => setShowModelDropdown(true)}
                      disabled={!make}
                    />
                    {showModelDropdown && make && (
                      <div className="searchable-dropdown">
                        {filteredModels.length === 0 ? (
                          <div className="searchable-no-results">No models found</div>
                        ) : (
                          filteredModels.map(m => (
                            <div
                              key={m.name}
                              className={`searchable-option ${model === m.name ? 'highlighted' : ''}`}
                              onClick={() => {
                                setModel(m.name);
                                setModelSearch(m.name);
                                setShowModelDropdown(false);
                              }}
                            >
                              {m.name}
                              {m.fuelTypes?.includes('Electric') && (
                                <span style={{ color: '#10b981', marginLeft: 6, fontSize: 11 }}>⚡ EV</span>
                              )}
                            </div>
                          ))
                        )}
                      </div>
                    )}
                  </div>
                  {fieldErrors.model && <span className="vf-error">{fieldErrors.model}</span>}
                </div>
              </div>

              {/* Fuel Type + Category */}
              <div className="vf-row">
                <div className="vf-group">
                  <label>Fuel Type <span className="required">*</span></label>
                  <select
                    className={`vf-select ${fieldErrors.fuelType ? 'error' : ''}`}
                    value={fuelType}
                    onChange={e => setFuelType(e.target.value)}
                    disabled={!model}
                  >
                    <option value="">Select fuel type</option>
                    {availableFuels.map(f => (
                      <option key={f} value={f}>{f}</option>
                    ))}
                  </select>
                  {fieldErrors.fuelType && <span className="vf-error">{fieldErrors.fuelType}</span>}
                </div>

                <div className="vf-group">
                  <label>
                    Category
                    {vehicleType === 'fourWheeler' && <span className="required">*</span>}
                  </label>
                  <select
                    className={`vf-select ${fieldErrors.category ? 'error' : ''}`}
                    value={category}
                    onChange={e => setCategory(e.target.value)}
                  >
                    <option value="">Select category</option>
                    {(vehicleType === 'twoWheeler'
                      ? meta.categories.twoWheeler
                      : meta.categories.fourWheeler
                    ).map(c => (
                      <option key={c} value={c}>{c}</option>
                    ))}
                  </select>
                  {fieldErrors.category && <span className="vf-error">{fieldErrors.category}</span>}
                </div>
              </div>

              {/* Plate Number */}
              <div className="vf-row full">
                <div className="vf-group">
                  <label>Number Plate <span className="required">*</span></label>
                  <PlateInput
                    value={plateNumber}
                    onChange={setPlateNumber}
                    plateFormats={meta.plateFormats}
                  />
                  {fieldErrors.plateNumber && <span className="vf-error">{fieldErrors.plateNumber}</span>}
                </div>
              </div>

              {/* EV-Specific Fields */}
              {isEV && (
                <div className="ev-fields-section">
                  <div className="ev-fields-header">
                    <Zap size={14} /> Electric Vehicle Details
                  </div>
                  <div className="vf-row">
                    <div className="vf-group">
                      <label>Connector Type <span className="required">*</span></label>
                      <select
                        className={`vf-select ${fieldErrors.connectorType ? 'error' : ''}`}
                        value={connectorType}
                        onChange={e => setConnectorType(e.target.value)}
                      >
                        <option value="">Select connector</option>
                        {meta.connectorTypes.map(c => (
                          <option key={c} value={c}>{c}</option>
                        ))}
                      </select>
                      {fieldErrors.connectorType && <span className="vf-error">{fieldErrors.connectorType}</span>}
                    </div>
                    <div className="vf-group">
                      <label>Battery (kWh)</label>
                      <input
                        type="number"
                        className="vf-input"
                        value={batteryCapacityKWh}
                        onChange={e => setBatteryCapacityKWh(e.target.value)}
                        placeholder="e.g. 40"
                        min="1"
                        max="200"
                      />
                    </div>
                  </div>
                  <div className="vf-row">
                    <div className="vf-group">
                      <label>Range (km)</label>
                      <input
                        type="number"
                        className="vf-input"
                        value={rangeKm}
                        onChange={e => setRangeKm(e.target.value)}
                        placeholder="e.g. 312"
                        min="1"
                        max="1000"
                      />
                    </div>
                    <div />
                  </div>
                </div>
              )}

              {/* Optional Fields */}
              <div className="vf-row">
                <div className="vf-group">
                  <label>Color</label>
                  <input
                    type="text"
                    className="vf-input"
                    value={color}
                    onChange={e => setColor(e.target.value)}
                    placeholder="e.g. Pearl White"
                    maxLength={30}
                  />
                </div>
                <div className="vf-group">
                  <label>Nickname</label>
                  <input
                    type="text"
                    className="vf-input"
                    value={nickname}
                    onChange={e => setNickname(e.target.value)}
                    placeholder="e.g. My Daily Ride"
                    maxLength={30}
                  />
                </div>
              </div>

              {/* Submit */}
              <button type="submit" className="vf-submit" disabled={loading}>
                {loading ? (
                  <>
                    <span className="mini-spinner" />
                    {isEdit ? 'Saving...' : 'Adding...'}
                  </>
                ) : (
                  <>
                    {isEdit ? <Save size={16} /> : <Plus size={16} />}
                    {isEdit ? 'Save Changes' : 'Add Vehicle'}
                  </>
                )}
              </button>
            </>
          )}
        </form>
      </div>
    </div>
  );
};

export default VehicleForm;
