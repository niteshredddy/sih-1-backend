import validator from 'validator';
import { 
  RegisterRequest, 
  LoginRequest, 
  ValidationError, 
  UserRole 
} from '../types/auth';

export class ValidationService {
  /**
   * Validate registration data
   */
  async validateRegistration(data: RegisterRequest): Promise<{
    isValid: boolean;
    errors: ValidationError[];
  }> {
    const errors: ValidationError[] = [];

    // Email validation
    if (!data.email) {
      errors.push({
        field: 'email',
        message: 'Email is required',
        code: 'REQUIRED'
      });
    } else if (!validator.isEmail(data.email)) {
      errors.push({
        field: 'email',
        message: 'Invalid email format',
        code: 'INVALID_FORMAT'
      });
    } else if (data.email.length > 255) {
      errors.push({
        field: 'email',
        message: 'Email is too long',
        code: 'TOO_LONG'
      });
    }

    // Phone validation
    if (!data.phone) {
      errors.push({
        field: 'phone',
        message: 'Phone number is required',
        code: 'REQUIRED'
      });
    } else if (!this.isValidIndianPhoneNumber(data.phone)) {
      errors.push({
        field: 'phone',
        message: 'Invalid Indian phone number format',
        code: 'INVALID_FORMAT'
      });
    }

    // Password validation
    const passwordValidation = this.validatePassword(data.password);
    if (!passwordValidation.isValid) {
      errors.push(...passwordValidation.errors);
    }

    // Name validation
    if (!data.firstName || data.firstName.trim().length === 0) {
      errors.push({
        field: 'firstName',
        message: 'First name is required',
        code: 'REQUIRED'
      });
    } else if (data.firstName.length > 50) {
      errors.push({
        field: 'firstName',
        message: 'First name is too long',
        code: 'TOO_LONG'
      });
    } else if (!/^[a-zA-Z\s]+$/.test(data.firstName)) {
      errors.push({
        field: 'firstName',
        message: 'First name can only contain letters and spaces',
        code: 'INVALID_FORMAT'
      });
    }

    if (!data.lastName || data.lastName.trim().length === 0) {
      errors.push({
        field: 'lastName',
        message: 'Last name is required',
        code: 'REQUIRED'
      });
    } else if (data.lastName.length > 50) {
      errors.push({
        field: 'lastName',
        message: 'Last name is too long',
        code: 'TOO_LONG'
      });
    } else if (!/^[a-zA-Z\s]+$/.test(data.lastName)) {
      errors.push({
        field: 'lastName',
        message: 'Last name can only contain letters and spaces',
        code: 'INVALID_FORMAT'
      });
    }

    // Role validation
    if (!data.role) {
      errors.push({
        field: 'role',
        message: 'Role is required',
        code: 'REQUIRED'
      });
    } else if (!Object.values(UserRole).includes(data.role)) {
      errors.push({
        field: 'role',
        message: 'Invalid role',
        code: 'INVALID_VALUE'
      });
    }

    // Date of birth validation (if provided)
    if (data.dateOfBirth) {
      const dob = new Date(data.dateOfBirth);
      const now = new Date();
      const age = now.getFullYear() - dob.getFullYear();
      
      if (dob > now) {
        errors.push({
          field: 'dateOfBirth',
          message: 'Date of birth cannot be in the future',
          code: 'INVALID_DATE'
        });
      } else if (age < 13) {
        errors.push({
          field: 'dateOfBirth',
          message: 'Must be at least 13 years old',
          code: 'TOO_YOUNG'
        });
      } else if (age > 120) {
        errors.push({
          field: 'dateOfBirth',
          message: 'Invalid date of birth',
          code: 'INVALID_DATE'
        });
      }
    }

    // Consent validation
    if (!data.consentGiven || data.consentGiven.length === 0) {
      errors.push({
        field: 'consentGiven',
        message: 'Required consents must be given',
        code: 'REQUIRED'
      });
    } else {
      // Check for required consent types
      const requiredConsents = ['data_processing', 'gdpr'];
      const givenConsentTypes = data.consentGiven
        .filter(consent => consent.given)
        .map(consent => consent.type);

      for (const requiredConsent of requiredConsents) {
        if (!givenConsentTypes.includes(requiredConsent as any)) {
          errors.push({
            field: 'consentGiven',
            message: `${requiredConsent} consent is required`,
            code: 'REQUIRED_CONSENT'
          });
        }
      }
    }

    return {
      isValid: errors.length === 0,
      errors
    };
  }

  /**
   * Validate login data
   */
  async validateLogin(data: LoginRequest): Promise<{
    isValid: boolean;
    errors: ValidationError[];
  }> {
    const errors: ValidationError[] = [];

    // Email validation
    if (!data.email) {
      errors.push({
        field: 'email',
        message: 'Email is required',
        code: 'REQUIRED'
      });
    } else if (!validator.isEmail(data.email)) {
      errors.push({
        field: 'email',
        message: 'Invalid email format',
        code: 'INVALID_FORMAT'
      });
    }

    // Password validation
    if (!data.password) {
      errors.push({
        field: 'password',
        message: 'Password is required',
        code: 'REQUIRED'
      });
    } else if (data.password.length > 128) {
      errors.push({
        field: 'password',
        message: 'Password is too long',
        code: 'TOO_LONG'
      });
    }

    return {
      isValid: errors.length === 0,
      errors
    };
  }

  /**
   * Validate password strength
   */
  validatePassword(password: string): {
    isValid: boolean;
    errors: ValidationError[];
    strength: 'weak' | 'medium' | 'strong';
  } {
    const errors: ValidationError[] = [];
    let score = 0;

    if (!password) {
      errors.push({
        field: 'password',
        message: 'Password is required',
        code: 'REQUIRED'
      });
      return { isValid: false, errors, strength: 'weak' };
    }

    // Length check
    if (password.length < 8) {
      errors.push({
        field: 'password',
        message: 'Password must be at least 8 characters long',
        code: 'TOO_SHORT'
      });
    } else {
      score += 1;
    }

    if (password.length > 128) {
      errors.push({
        field: 'password',
        message: 'Password is too long',
        code: 'TOO_LONG'
      });
    }

    // Complexity checks
    if (!/[a-z]/.test(password)) {
      errors.push({
        field: 'password',
        message: 'Password must contain at least one lowercase letter',
        code: 'MISSING_LOWERCASE'
      });
    } else {
      score += 1;
    }

    if (!/[A-Z]/.test(password)) {
      errors.push({
        field: 'password',
        message: 'Password must contain at least one uppercase letter',
        code: 'MISSING_UPPERCASE'
      });
    } else {
      score += 1;
    }

    if (!/\d/.test(password)) {
      errors.push({
        field: 'password',
        message: 'Password must contain at least one number',
        code: 'MISSING_NUMBER'
      });
    } else {
      score += 1;
    }

    if (!/[!@#$%^&*()_+\-=\[\]{};':"\\|,.<>\/?]/.test(password)) {
      errors.push({
        field: 'password',
        message: 'Password must contain at least one special character',
        code: 'MISSING_SPECIAL'
      });
    } else {
      score += 1;
    }

    // Common password check
    if (this.isCommonPassword(password)) {
      errors.push({
        field: 'password',
        message: 'Password is too common. Please choose a more unique password',
        code: 'COMMON_PASSWORD'
      });
      score -= 2;
    }

    // Sequential characters check
    if (this.hasSequentialCharacters(password)) {
      errors.push({
        field: 'password',
        message: 'Password should not contain sequential characters',
        code: 'SEQUENTIAL_CHARACTERS'
      });
      score -= 1;
    }

    // Repeated characters check
    if (this.hasRepeatedCharacters(password)) {
      errors.push({
        field: 'password',
        message: 'Password should not contain repeated characters',
        code: 'REPEATED_CHARACTERS'
      });
      score -= 1;
    }

    // Determine strength
    let strength: 'weak' | 'medium' | 'strong' = 'weak';
    if (score >= 4) {
      strength = 'strong';
    } else if (score >= 2) {
      strength = 'medium';
    }

    return {
      isValid: errors.length === 0,
      errors,
      strength
    };
  }

  /**
   * Validate email format
   */
  validateEmail(email: string): { isValid: boolean; error?: ValidationError } {
    if (!email) {
      return {
        isValid: false,
        error: {
          field: 'email',
          message: 'Email is required',
          code: 'REQUIRED'
        }
      };
    }

    if (!validator.isEmail(email)) {
      return {
        isValid: false,
        error: {
          field: 'email',
          message: 'Invalid email format',
          code: 'INVALID_FORMAT'
        }
      };
    }

    if (email.length > 255) {
      return {
        isValid: false,
        error: {
          field: 'email',
          message: 'Email is too long',
          code: 'TOO_LONG'
        }
      };
    }

    return { isValid: true };
  }

  /**
   * Validate Indian phone number
   */
  isValidIndianPhoneNumber(phone: string): boolean {
    const cleaned = phone.replace(/\D/g, '');
    
    const patterns = [
      /^91[6-9]\d{9}$/, // +91 followed by 10-digit mobile
      /^[6-9]\d{9}$/, // 10-digit mobile without country code
      /^0[6-9]\d{9}$/ // 10-digit mobile with leading 0
    ];

    return patterns.some(pattern => pattern.test(cleaned));
  }

  /**
   * Validate Aadhaar number
   */
  validateAadhaarNumber(aadhaarNumber: string): { isValid: boolean; error?: ValidationError } {
    if (!aadhaarNumber) {
      return {
        isValid: false,
        error: {
          field: 'aadhaarNumber',
          message: 'Aadhaar number is required',
          code: 'REQUIRED'
        }
      };
    }

    const cleaned = aadhaarNumber.replace(/[\s-]/g, '');
    
    if (!/^\d{12}$/.test(cleaned)) {
      return {
        isValid: false,
        error: {
          field: 'aadhaarNumber',
          message: 'Aadhaar number must be 12 digits',
          code: 'INVALID_FORMAT'
        }
      };
    }

    if (cleaned === '000000000000') {
      return {
        isValid: false,
        error: {
          field: 'aadhaarNumber',
          message: 'Invalid Aadhaar number',
          code: 'INVALID_VALUE'
        }
      };
    }

    // Verhoeff algorithm validation (simplified)
    if (!this.verhoeffCheck(cleaned)) {
      return {
        isValid: false,
        error: {
          field: 'aadhaarNumber',
          message: 'Invalid Aadhaar number checksum',
          code: 'INVALID_CHECKSUM'
        }
      };
    }

    return { isValid: true };
  }

  /**
   * Sanitize input to prevent XSS
   */
  sanitizeInput(input: string): string {
    if (!input) return '';
    
    return input
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#x27;')
      .replace(/\//g, '&#x2F;')
      .trim();
  }

  /**
   * Validate file upload
   */
  validateFileUpload(file: any, allowedTypes: string[], maxSize: number): {
    isValid: boolean;
    error?: ValidationError;
  } {
    if (!file) {
      return {
        isValid: false,
        error: {
          field: 'file',
          message: 'File is required',
          code: 'REQUIRED'
        }
      };
    }

    if (!allowedTypes.includes(file.mimetype)) {
      return {
        isValid: false,
        error: {
          field: 'file',
          message: `File type not allowed. Allowed types: ${allowedTypes.join(', ')}`,
          code: 'INVALID_TYPE'
        }
      };
    }

    if (file.size > maxSize) {
      return {
        isValid: false,
        error: {
          field: 'file',
          message: `File size too large. Maximum size: ${maxSize / 1024 / 1024}MB`,
          code: 'TOO_LARGE'
        }
      };
    }

    return { isValid: true };
  }

  /**
   * Check if password is commonly used
   */
  private isCommonPassword(password: string): boolean {
    const commonPasswords = [
      'password', '123456', '123456789', 'qwerty', 'abc123',
      'password123', 'admin', 'letmein', 'welcome', 'monkey',
      'dragon', 'pass', 'master', 'hello', 'freedom'
    ];

    return commonPasswords.includes(password.toLowerCase());
  }

  /**
   * Check for sequential characters
   */
  private hasSequentialCharacters(password: string): boolean {
    const sequences = ['123', '234', '345', '456', '567', '678', '789', 'abc', 'bcd', 'cde'];
    return sequences.some(seq => password.toLowerCase().includes(seq));
  }

  /**
   * Check for repeated characters
   */
  private hasRepeatedCharacters(password: string): boolean {
    return /(.)\1{2,}/.test(password);
  }

  /**
   * Verhoeff algorithm for Aadhaar validation (simplified)
   */
  private verhoeffCheck(aadhaarNumber: string): boolean {
    const d = [
      [0, 1, 2, 3, 4, 5, 6, 7, 8, 9],
      [1, 2, 3, 4, 0, 6, 7, 8, 9, 5],
      [2, 3, 4, 0, 1, 7, 8, 9, 5, 6],
      [3, 4, 0, 1, 2, 8, 9, 5, 6, 7],
      [4, 0, 1, 2, 3, 9, 5, 6, 7, 8],
      [5, 9, 8, 7, 6, 0, 4, 3, 2, 1],
      [6, 5, 9, 8, 7, 1, 0, 4, 3, 2],
      [7, 6, 5, 9, 8, 2, 1, 0, 4, 3],
      [8, 7, 6, 5, 9, 3, 2, 1, 0, 4],
      [9, 8, 7, 6, 5, 4, 3, 2, 1, 0]
    ];

    const p = [
      [0, 1, 2, 3, 4, 5, 6, 7, 8, 9],
      [1, 5, 7, 6, 2, 8, 3, 0, 9, 4],
      [5, 8, 0, 3, 7, 9, 6, 1, 4, 2],
      [8, 9, 1, 6, 0, 4, 3, 5, 2, 7],
      [9, 4, 5, 3, 1, 2, 6, 8, 7, 0],
      [4, 2, 8, 6, 5, 7, 3, 9, 0, 1],
      [2, 7, 9, 3, 8, 0, 6, 4, 1, 5],
      [7, 0, 4, 6, 9, 1, 3, 2, 5, 8]
    ];

    let c = 0;
    const digits = aadhaarNumber.split('').map(Number).reverse();

    for (let i = 0; i < digits.length; i++) {
      c = d[c][p[i % 8][digits[i]]];
    }

    return c === 0;
  }
}
