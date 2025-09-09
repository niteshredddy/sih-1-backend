import { Redis } from 'ioredis';
import { 
  UserRole, 
  PermissionCheck, 
  RolePermissions, 
  User,
  AuthResponse 
} from '../types/auth';
import { AuditService } from './auditService';

// Define permissions for each role
const ROLE_PERMISSIONS: RolePermissions = {
  [UserRole.STUDENT]: [
    'profile:read',
    'profile:update',
    'colleges:search',
    'colleges:view',
    'colleges:compare',
    'applications:create',
    'applications:read',
    'applications:update',
    'assessments:take',
    'assessments:view_results',
    'reviews:create',
    'reviews:read',
    'deadlines:view',
    'notifications:read'
  ],
  [UserRole.PARENT]: [
    'profile:read',
    'profile:update',
    'children:view',
    'children:applications:read',
    'children:assessments:view_results',
    'colleges:search',
    'colleges:view',
    'colleges:compare',
    'reviews:read',
    'deadlines:view',
    'notifications:read'
  ],
  [UserRole.COUNSELOR]: [
    'profile:read',
    'profile:update',
    'students:view',
    'students:assessments:view_results',
    'students:applications:read',
    'students:guidance:create',
    'colleges:search',
    'colleges:view',
    'colleges:compare',
    'colleges:manage_info',
    'assessments:create',
    'assessments:manage',
    'reviews:read',
    'reviews:moderate',
    'deadlines:view',
    'notifications:read',
    'notifications:send',
    'reports:generate'
  ],
  [UserRole.ADMIN]: [
    'profile:read',
    'profile:update',
    'users:create',
    'users:read',
    'users:update',
    'users:delete',
    'users:activate',
    'users:deactivate',
    'colleges:create',
    'colleges:read',
    'colleges:update',
    'colleges:delete',
    'assessments:create',
    'assessments:read',
    'assessments:update',
    'assessments:delete',
    'reviews:read',
    'reviews:moderate',
    'reviews:delete',
    'applications:read',
    'applications:update',
    'deadlines:manage',
    'notifications:create',
    'notifications:send',
    'reports:generate',
    'reports:export',
    'audit:read',
    'system:configure'
  ],
  [UserRole.SUPER_ADMIN]: [
    '*' // All permissions
  ]
};

// Resource-specific permissions
const RESOURCE_PERMISSIONS = {
  profile: ['read', 'update', 'delete'],
  users: ['create', 'read', 'update', 'delete', 'activate', 'deactivate'],
  colleges: ['create', 'read', 'update', 'delete', 'search', 'view', 'compare', 'manage_info'],
  assessments: ['create', 'read', 'update', 'delete', 'take', 'view_results', 'manage'],
  applications: ['create', 'read', 'update', 'delete'],
  reviews: ['create', 'read', 'update', 'delete', 'moderate'],
  deadlines: ['view', 'manage'],
  notifications: ['read', 'create', 'send'],
  reports: ['generate', 'export'],
  audit: ['read'],
  system: ['configure'],
  students: ['view', 'assessments:view_results', 'applications:read', 'guidance:create'],
  children: ['view', 'applications:read', 'assessments:view_results']
};

export class RBACService {
  private redis: Redis;
  private auditService: AuditService;

  constructor(redis: Redis, auditService: AuditService) {
    this.redis = redis;
    this.auditService = auditService;
  }

  /**
   * Check if user has permission for a specific action
   */
  async hasPermission(
    user: User,
    permission: PermissionCheck,
    ipAddress: string,
    userAgent: string
  ): Promise<boolean> {
    try {
      // Super admin has all permissions
      if (user.role === UserRole.SUPER_ADMIN) {
        return true;
      }

      // Get user's role permissions
      const rolePermissions = ROLE_PERMISSIONS[user.role] || [];
      
      // Check if user has wildcard permission
      if (rolePermissions.includes('*')) {
        return true;
      }

      // Build permission string
      const permissionString = `${permission.resource}:${permission.action}`;
      
      // Check direct permission
      if (rolePermissions.includes(permissionString)) {
        return await this.checkConditions(user, permission);
      }

      // Check if user has general resource access
      if (rolePermissions.includes(`${permission.resource}:*`)) {
        return await this.checkConditions(user, permission);
      }

      // Log unauthorized access attempt
      await this.auditService.log({
        userId: user.id,
        action: 'unauthorized_access',
        resource: permission.resource,
        details: {
          attempted_action: permission.action,
          user_role: user.role,
          conditions: permission.conditions
        },
        ipAddress,
        userAgent,
        severity: 'medium',
        status: 'failure'
      });

      return false;
    } catch (error) {
      console.error('Error checking permission:', error);
      return false;
    }
  }

  /**
   * Check additional conditions for permission
   */
  private async checkConditions(user: User, permission: PermissionCheck): Promise<boolean> {
    if (!permission.conditions) {
      return true;
    }

    // Check ownership conditions
    if (permission.conditions.ownerId) {
      return permission.conditions.ownerId === user.id;
    }

    // Check parent-child relationship for parents
    if (user.role === UserRole.PARENT && permission.conditions.studentId) {
      return await this.isParentOfStudent(user.id, permission.conditions.studentId);
    }

    // Check counselor-student assignment
    if (user.role === UserRole.COUNSELOR && permission.conditions.studentId) {
      return await this.isCounselorAssignedToStudent(user.id, permission.conditions.studentId);
    }

    // Check time-based conditions
    if (permission.conditions.timeWindow) {
      const now = new Date();
      const startTime = new Date(permission.conditions.timeWindow.start);
      const endTime = new Date(permission.conditions.timeWindow.end);
      return now >= startTime && now <= endTime;
    }

    // Check location-based conditions
    if (permission.conditions.allowedLocations) {
      // This would require IP geolocation or other location verification
      return true; // Simplified for now
    }

    return true;
  }

  /**
   * Get all permissions for a user role
   */
  getUserPermissions(role: UserRole): string[] {
    return ROLE_PERMISSIONS[role] || [];
  }

  /**
   * Check if user can access specific resource
   */
  async canAccessResource(
    user: User,
    resource: string,
    action: string,
    conditions?: Record<string, any>
  ): Promise<boolean> {
    return this.hasPermission(
      user,
      { resource, action, conditions },
      'system',
      'system'
    );
  }

  /**
   * Get user's effective permissions (including inherited)
   */
  async getEffectivePermissions(user: User): Promise<string[]> {
    const basePermissions = ROLE_PERMISSIONS[user.role] || [];
    
    // Add any additional permissions granted to the user
    const additionalPermissions = await this.getAdditionalPermissions(user.id);
    
    return [...new Set([...basePermissions, ...additionalPermissions])];
  }

  /**
   * Grant additional permission to a user
   */
  async grantPermission(
    userId: string,
    permission: string,
    grantedBy: string,
    expiresAt?: Date,
    ipAddress: string,
    userAgent: string
  ): Promise<AuthResponse<void>> {
    try {
      const permissionData = {
        permission,
        grantedBy,
        grantedAt: new Date(),
        expiresAt,
        active: true
      };

      // Store in Redis with expiry if specified
      const key = `user_permission:${userId}:${permission}`;
      if (expiresAt) {
        const ttl = Math.floor((expiresAt.getTime() - Date.now()) / 1000);
        await this.redis.setex(key, ttl, JSON.stringify(permissionData));
      } else {
        await this.redis.set(key, JSON.stringify(permissionData));
      }

      await this.auditService.log({
        userId: grantedBy,
        action: 'permission_granted',
        resource: 'user',
        resourceId: userId,
        details: {
          permission,
          expiresAt
        },
        ipAddress,
        userAgent,
        severity: 'medium',
        status: 'success'
      });

      return {
        success: true,
        message: 'Permission granted successfully'
      };
    } catch (error) {
      await this.auditService.log({
        userId: grantedBy,
        action: 'permission_granted',
        resource: 'user',
        resourceId: userId,
        details: {
          permission,
          error: error instanceof Error ? error.message : 'Unknown error'
        },
        ipAddress,
        userAgent,
        severity: 'high',
        status: 'error'
      });

      return {
        success: false,
        message: 'Failed to grant permission'
      };
    }
  }

  /**
   * Revoke permission from a user
   */
  async revokePermission(
    userId: string,
    permission: string,
    revokedBy: string,
    ipAddress: string,
    userAgent: string
  ): Promise<AuthResponse<void>> {
    try {
      const key = `user_permission:${userId}:${permission}`;
      await this.redis.del(key);

      await this.auditService.log({
        userId: revokedBy,
        action: 'permission_revoked',
        resource: 'user',
        resourceId: userId,
        details: { permission },
        ipAddress,
        userAgent,
        severity: 'medium',
        status: 'success'
      });

      return {
        success: true,
        message: 'Permission revoked successfully'
      };
    } catch (error) {
      await this.auditService.log({
        userId: revokedBy,
        action: 'permission_revoked',
        resource: 'user',
        resourceId: userId,
        details: {
          permission,
          error: error instanceof Error ? error.message : 'Unknown error'
        },
        ipAddress,
        userAgent,
        severity: 'high',
        status: 'error'
      });

      return {
        success: false,
        message: 'Failed to revoke permission'
      };
    }
  }

  /**
   * Create a role hierarchy check
   */
  canManageRole(managerRole: UserRole, targetRole: UserRole): boolean {
    const hierarchy = {
      [UserRole.SUPER_ADMIN]: 5,
      [UserRole.ADMIN]: 4,
      [UserRole.COUNSELOR]: 3,
      [UserRole.PARENT]: 2,
      [UserRole.STUDENT]: 1
    };

    return hierarchy[managerRole] > hierarchy[targetRole];
  }

  /**
   * Get users by role
   */
  async getUsersByRole(role: UserRole): Promise<string[]> {
    // This would typically query your database
    // For now, return from Redis cache if available
    const key = `users_by_role:${role}`;
    const userIds = await this.redis.smembers(key);
    return userIds;
  }

  /**
   * Add user to role cache
   */
  async addUserToRoleCache(userId: string, role: UserRole): Promise<void> {
    const key = `users_by_role:${role}`;
    await this.redis.sadd(key, userId);
  }

  /**
   * Remove user from role cache
   */
  async removeUserFromRoleCache(userId: string, role: UserRole): Promise<void> {
    const key = `users_by_role:${role}`;
    await this.redis.srem(key, userId);
  }

  /**
   * Check if user can perform bulk operations
   */
  async canPerformBulkOperation(
    user: User,
    operation: string,
    targetCount: number
  ): Promise<boolean> {
    // Define limits for bulk operations by role
    const bulkLimits = {
      [UserRole.STUDENT]: { max: 10, operations: ['applications:create'] },
      [UserRole.PARENT]: { max: 5, operations: ['children:view'] },
      [UserRole.COUNSELOR]: { max: 100, operations: ['students:view', 'notifications:send'] },
      [UserRole.ADMIN]: { max: 1000, operations: ['*'] },
      [UserRole.SUPER_ADMIN]: { max: Infinity, operations: ['*'] }
    };

    const userLimits = bulkLimits[user.role];
    if (!userLimits) return false;

    // Check if operation is allowed
    if (!userLimits.operations.includes('*') && !userLimits.operations.includes(operation)) {
      return false;
    }

    // Check count limit
    return targetCount <= userLimits.max;
  }

  /**
   * Generate permission report for compliance
   */
  async generatePermissionReport(): Promise<{
    rolePermissions: RolePermissions;
    userCounts: Record<UserRole, number>;
    additionalPermissions: Array<{
      userId: string;
      permission: string;
      grantedBy: string;
      grantedAt: Date;
      expiresAt?: Date;
    }>;
  }> {
    try {
      // Get user counts by role
      const userCounts = {} as Record<UserRole, number>;
      for (const role of Object.values(UserRole)) {
        const users = await this.getUsersByRole(role);
        userCounts[role] = users.length;
      }

      // Get additional permissions
      const additionalPermissions: Array<{
        userId: string;
        permission: string;
        grantedBy: string;
        grantedAt: Date;
        expiresAt?: Date;
      }> = [];

      const pattern = 'user_permission:*';
      const keys = await this.redis.keys(pattern);
      
      for (const key of keys) {
        const data = await this.redis.get(key);
        if (data) {
          const permissionData = JSON.parse(data);
          const [, , userId, permission] = key.split(':');
          
          additionalPermissions.push({
            userId,
            permission,
            grantedBy: permissionData.grantedBy,
            grantedAt: new Date(permissionData.grantedAt),
            expiresAt: permissionData.expiresAt ? new Date(permissionData.expiresAt) : undefined
          });
        }
      }

      return {
        rolePermissions: ROLE_PERMISSIONS,
        userCounts,
        additionalPermissions
      };
    } catch (error) {
      console.error('Error generating permission report:', error);
      throw new Error('Failed to generate permission report');
    }
  }

  /**
   * Clean up expired permissions
   */
  async cleanupExpiredPermissions(): Promise<void> {
    try {
      const pattern = 'user_permission:*';
      const keys = await this.redis.keys(pattern);
      let cleanedCount = 0;

      for (const key of keys) {
        const data = await this.redis.get(key);
        if (data) {
          const permissionData = JSON.parse(data);
          
          if (permissionData.expiresAt && new Date() > new Date(permissionData.expiresAt)) {
            await this.redis.del(key);
            cleanedCount++;
          }
        }
      }

      if (cleanedCount > 0) {
        await this.auditService.log({
          action: 'permissions_cleanup',
          resource: 'system',
          details: { cleanedCount },
          ipAddress: 'system',
          userAgent: 'system',
          severity: 'low',
          status: 'success'
        });
      }
    } catch (error) {
      console.error('Error cleaning up expired permissions:', error);
    }
  }

  // Helper methods (implement based on your database)
  private async getAdditionalPermissions(userId: string): Promise<string[]> {
    try {
      const pattern = `user_permission:${userId}:*`;
      const keys = await this.redis.keys(pattern);
      const permissions: string[] = [];

      for (const key of keys) {
        const data = await this.redis.get(key);
        if (data) {
          const permissionData = JSON.parse(data);
          
          // Check if permission is still active and not expired
          if (permissionData.active && 
              (!permissionData.expiresAt || new Date() <= new Date(permissionData.expiresAt))) {
            const permission = key.split(':').pop();
            if (permission) {
              permissions.push(permission);
            }
          }
        }
      }

      return permissions;
    } catch (error) {
      console.error('Error getting additional permissions:', error);
      return [];
    }
  }

  private async isParentOfStudent(parentId: string, studentId: string): Promise<boolean> {
    // Implement database query to check parent-child relationship
    // For now, return false as placeholder
    return false;
  }

  private async isCounselorAssignedToStudent(counselorId: string, studentId: string): Promise<boolean> {
    // Implement database query to check counselor-student assignment
    // For now, return false as placeholder
    return false;
  }
}
