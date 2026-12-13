import React, { useState, useEffect, useCallback } from 'react';

/**
 * PlateInput — auto-uppercase, strips spaces/hyphens, live validation
 * against plate formats from /api/vehicles/meta.
 */
const PlateInput = ({ value, onChange, plateFormats = [], disabled = false }) => {
  const [displayValue, setDisplayValue] = useState(value || '');
  const [isValid, setIsValid] = useState(null); // null = not checked, true/false

  // Build regexes from string patterns
  const regexes = useCallback(() => {
    return plateFormats.map(p => new RegExp(p));
  }, [plateFormats]);

  const normalize = (raw) => {
    return raw.trim().toUpperCase().replace(/[\s-]/g, '');
  };

  const formatForDisplay = (plate) => {
    if (!plate) return '';
    // BH series
    const bh = plate.match(/^(\d{2})(BH)(\d{4})([A-Z]{1,2})$/);
    if (bh) return `${bh[1]} ${bh[2]} ${bh[3]} ${bh[4]}`;
    // Standard
    const std = plate.match(/^([A-Z]{2})(\d{1,2})([A-Z]{0,3})(\d{4})$/);
    if (std) return `${std[1]} ${std[2]} ${std[3]} ${std[4]}`.replace(/\s+/g, ' ').trim();
    return plate;
  };

  const handleChange = (e) => {
    const raw = e.target.value;
    const normalized = normalize(raw);
    setDisplayValue(raw.toUpperCase().replace(/[\s-]/g, ''));

    if (normalized.length > 0) {
      const valid = regexes().some(re => re.test(normalized));
      setIsValid(valid);
    } else {
      setIsValid(null);
    }

    onChange(normalized);
  };

  useEffect(() => {
    if (value) {
      setDisplayValue(normalize(value));
      if (plateFormats.length > 0) {
        const valid = regexes().some(re => re.test(normalize(value)));
        setIsValid(valid);
      }
    }
  }, [value, plateFormats, regexes]);

  const normalized = normalize(displayValue);

  return (
    <div className="plate-input-wrapper">
      <input
        type="text"
        className={`plate-input ${isValid === true ? 'valid' : ''} ${isValid === false ? 'invalid' : ''}`}
        value={displayValue}
        onChange={handleChange}
        placeholder="PB10AB1234"
        maxLength={15}
        disabled={disabled}
        autoComplete="off"
      />
      {normalized && (
        <div className="plate-preview">
          Formatted: <strong>{formatForDisplay(normalized)}</strong>
          {isValid === false && (
            <span style={{ color: '#ef4444', marginLeft: 8 }}>
              Invalid format
            </span>
          )}
          {isValid === true && (
            <span style={{ color: '#10b981', marginLeft: 8 }}>✓</span>
          )}
        </div>
      )}
    </div>
  );
};

export default PlateInput;
