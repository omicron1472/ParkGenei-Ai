import React, { createContext, useState, useEffect, useCallback } from 'react';
import { authService, vehicleAPI } from '../services/api';

export const AuthContext = createContext();

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(null);
  const [token, setToken] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [hasVehicle, setHasVehicle] = useState(false);
  const [vehicleCount, setVehicleCount] = useState(0);

  // Fetch vehicle status for the current user
  const refreshVehicleStatus = useCallback(async () => {
    try {
      const res = await vehicleAPI.list();
      const vehicles = res.data?.data || [];
      setVehicleCount(vehicles.length);
      setHasVehicle(vehicles.length > 0);
    } catch {
      // Silently fail — user might not be authenticated yet
    }
  }, []);

  // Initialize auth from localStorage
  useEffect(() => {
    const storedToken = localStorage.getItem('token');
    const storedUser = localStorage.getItem('user');

    if (storedToken && storedUser) {
      setToken(storedToken);
      setUser(JSON.parse(storedUser));
    }
    setLoading(false);
  }, []);

  // Fetch vehicle status whenever user changes
  useEffect(() => {
    if (user && user.role === 'user') {
      refreshVehicleStatus();
    }
  }, [user, refreshVehicleStatus]);

  const register = async (name, email, phone, password) => {
    try {
      setError(null);
      const response = await authService.register({ name, email, phone, password });
      
      const { token, user } = response.data;
      setToken(token);
      setUser(user);
      localStorage.setItem('token', token);
      localStorage.setItem('user', JSON.stringify(user));
      
      return response.data;
    } catch (err) {
      const errorMessage = err.response?.data?.message || 'Registration failed';
      setError(errorMessage);
      throw err;
    }
  };

  const login = async (email, password) => {
    try {
      setError(null);
      const response = await authService.login({ email, password });
      
      const { token, user } = response.data;
      setToken(token);
      setUser(user);
      localStorage.setItem('token', token);
      localStorage.setItem('user', JSON.stringify(user));
      
      return response.data;
    } catch (err) {
      const errorMessage = err.response?.data?.message || 'Login failed';
      setError(errorMessage);
      throw err;
    }
  };

  const logout = () => {
    setUser(null);
    setToken(null);
    setHasVehicle(false);
    setVehicleCount(0);
    localStorage.removeItem('token');
    localStorage.removeItem('user');
    sessionStorage.removeItem('vehiclePromptDismissed');
  };

  const value = {
    user,
    token,
    loading,
    error,
    register,
    login,
    logout,
    isAuthenticated: !!token,
    isAdmin: user?.role === 'admin',
    isStaff: user?.role === 'staff' || user?.role === 'admin',
    hasVehicle,
    vehicleCount,
    refreshVehicleStatus,
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

export const useAuth = () => {
  const context = React.useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within AuthProvider');
  }
  return context;
};

