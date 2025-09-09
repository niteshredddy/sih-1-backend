export interface User {
  id: string;
  email: string;
  phone: string;
  password?: string; // Optional for social login users
  firstName: string;
  lastName: string;
  role: UserRole;
  isVerified: boolean;
  isActive: boolean;
  aadhaarNumber?: string;
  aadhaarVerified: boolean;
  profilePicture?: string;
  dateOfBirth?: Date;
  address?: Address;
  preferences: UserPreferences;
  createdAt: Date;
  updatedAt: Date;
  lastLoginAt?: Date;
  failedLoginAttempts: number;
  lockedUntil?: Date;
  twoFactorEnabled: boolean;
  twoFactorSecret?: string;
  socialLogins: SocialLogin[];
  consentGiven: ConsentRecord[];
}

export enum UserRole {
  STUDENT = 'student',
  COUNSELOR = 'counselor',
  ADMIN = 'admin',
  PARENT = 'parent',
  SUPER_ADMIN = 'super_admin'
}

export interface Address {
  street: string;
  city: string;
  state: string;
  pincode: string;
  country: string;
}

export interface UserPreferences {
  language: string;
  notifications: NotificationPreferences;
  privacy: PrivacySettings;
}

export interface NotificationPreferences {
  email: boolean;
  sms: boolean;
  push: boolean;
  marketing: boolean;
}

export interface PrivacySettings {
  profileVisibility: 'public' | 'private' | 'friends';
  dataSharing: boolean;
  analytics: boolean;
}

export interface SocialLogin {
  provider: 'google' | 'facebook';
  providerId: string;
  email: string;
  createdAt: Date;
}

export interface ConsentRecord {
  type: 'gdpr' | 'data_processing' | 'marketing' | 'cookies';
  given: boolean;
  timestamp: Date;
  ipAddress: string;
  userAgent: string;
}

export interface AuthTokens {
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
  tokenType: 'Bearer';
}

export interface JWTPayload {
  userId: string;
  email: string;
  role: UserRole;
  sessionId: string;
  iat: number;
  exp: number;
  iss: string;
  aud: string;
}

export interface RefreshTokenPayload {
  userId: string;
  sessionId: string;
  tokenVersion: number;
  iat: number;
  exp: number;
}

export interface LoginRequest {
  email: string;
  password: string;
  rememberMe?: boolean;
  captchaToken?: string;
}

export interface RegisterRequest {
  email: string;
  phone: string;
  password: string;
  firstName: string;
  lastName: string;
  role: UserRole;
  dateOfBirth?: Date;
  consentGiven: ConsentRecord[];
}

export interface MFASetupRequest {
  userId: string;
  phone: string;
}

export interface MFAVerifyRequest {
  userId: string;
  code: string;
  sessionId: string;
}

export interface AadhaarVerificationRequest {
  userId: string;
  aadhaarNumber: string;
  otp: string;
  transactionId: string;
}

export interface PasswordResetRequest {
  email: string;
  captchaToken?: string;
}

export interface PasswordResetConfirm {
  token: string;
  newPassword: string;
}

export interface ChangePasswordRequest {
  userId: string;
  currentPassword: string;
  newPassword: string;
}

export interface Session {
  id: string;
  userId: string;
  deviceInfo: DeviceInfo;
  ipAddress: string;
  userAgent: string;
  isActive: boolean;
  createdAt: Date;
  lastAccessedAt: Date;
  expiresAt: Date;
  refreshTokenVersion: number;
}

export interface DeviceInfo {
  type: 'desktop' | 'mobile' | 'tablet';
  os: string;
  browser: string;
  location?: GeoLocation;
}

export interface GeoLocation {
  country: string;
  state: string;
  city: string;
  latitude?: number;
  longitude?: number;
}

export interface AuditLog {
  id: string;
  userId?: string;
  action: AuditAction;
  resource: string;
  resourceId?: string;
  details: Record<string, any>;
  ipAddress: string;
  userAgent: string;
  timestamp: Date;
  severity: 'low' | 'medium' | 'high' | 'critical';
  status: 'success' | 'failure' | 'error';
}

export enum AuditAction {
  // Authentication
  LOGIN = 'login',
  LOGOUT = 'logout',
  REGISTER = 'register',
  PASSWORD_RESET = 'password_reset',
  PASSWORD_CHANGE = 'password_change',
  MFA_SETUP = 'mfa_setup',
  MFA_VERIFY = 'mfa_verify',
  AADHAAR_VERIFY = 'aadhaar_verify',
  
  // User Management
  USER_CREATE = 'user_create',
  USER_UPDATE = 'user_update',
  USER_DELETE = 'user_delete',
  USER_ACTIVATE = 'user_activate',
  USER_DEACTIVATE = 'user_deactivate',
  ROLE_CHANGE = 'role_change',
  
  // Data Access
  DATA_VIEW = 'data_view',
  DATA_EXPORT = 'data_export',
  DATA_DELETE = 'data_delete',
  
  // Security
  SUSPICIOUS_ACTIVITY = 'suspicious_activity',
  RATE_LIMIT_EXCEEDED = 'rate_limit_exceeded',
  UNAUTHORIZED_ACCESS = 'unauthorized_access'
}

export interface RateLimitConfig {
  windowMs: number;
  maxRequests: number;
  skipSuccessfulRequests?: boolean;
  skipFailedRequests?: boolean;
  keyGenerator?: (req: any) => string;
}

export interface SecurityConfig {
  jwt: {
    accessTokenExpiry: string;
    refreshTokenExpiry: string;
    issuer: string;
    audience: string;
    algorithm: string;
  };
  bcrypt: {
    saltRounds: number;
  };
  rateLimit: {
    login: RateLimitConfig;
    register: RateLimitConfig;
    passwordReset: RateLimitConfig;
    general: RateLimitConfig;
  };
  session: {
    maxConcurrentSessions: number;
    inactivityTimeout: number;
  };
  mfa: {
    codeLength: number;
    codeExpiry: number;
    maxAttempts: number;
  };
  lockout: {
    maxFailedAttempts: number;
    lockoutDuration: number;
  };
}

export interface SMSProvider {
  sendOTP(phone: string, otp: string): Promise<boolean>;
  verifyOTP(phone: string, otp: string, transactionId: string): Promise<boolean>;
}

export interface AadhaarProvider {
  generateOTP(aadhaarNumber: string): Promise<{ transactionId: string; success: boolean }>;
  verifyOTP(aadhaarNumber: string, otp: string, transactionId: string): Promise<{ success: boolean; data?: any }>;
}

export interface AuthResponse<T = any> {
  success: boolean;
  data?: T;
  message: string;
  errors?: ValidationError[];
}

export interface ValidationError {
  field: string;
  message: string;
  code: string;
}

export interface LoginResponse {
  user: Omit<User, 'password' | 'twoFactorSecret'>;
  tokens: AuthTokens;
  requiresMFA: boolean;
  sessionId: string;
}

export interface MFAResponse {
  requiresMFA: boolean;
  qrCode?: string;
  backupCodes?: string[];
  phone?: string;
}

export interface PermissionCheck {
  resource: string;
  action: string;
  conditions?: Record<string, any>;
}

export interface RolePermissions {
  [UserRole.STUDENT]: string[];
  [UserRole.PARENT]: string[];
  [UserRole.COUNSELOR]: string[];
  [UserRole.ADMIN]: string[];
  [UserRole.SUPER_ADMIN]: string[];
}

export interface DataProtectionSettings {
  dataRetentionPeriod: number; // in days
  anonymizationDelay: number; // in days
  exportFormats: string[];
  encryptionRequired: boolean;
  auditRequired: boolean;
}
