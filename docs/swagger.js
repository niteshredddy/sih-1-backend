"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.swaggerSpecs = exports.setupSwagger = void 0;
const swagger_jsdoc_1 = __importDefault(require("swagger-jsdoc"));
const swagger_ui_express_1 = __importDefault(require("swagger-ui-express"));
const options = {
    definition: {
        openapi: '3.0.0',
        info: {
            title: 'College Data Management System API',
            version: '1.0.0',
            description: `
        A comprehensive college data management system for J&K state featuring:
        - RESTful API endpoints for CRUD operations
        - Advanced search with Elasticsearch integration
        - Geospatial queries for location-based searches
        - Real-time synchronization with official APIs
        - Bulk import from government databases
        - Data versioning and quality checks
        - Export functionality for government reports
        - Admin dashboard with analytics
      `,
            contact: {
                name: 'API Support',
                email: 'support@jkcareerportal.gov.in'
            },
            license: {
                name: 'MIT',
                url: 'https://opensource.org/licenses/MIT'
            }
        },
        servers: [
            {
                url: process.env.API_BASE_URL || 'http://localhost:3000',
                description: 'Development server'
            },
            {
                url: 'https://api.jkcareerportal.gov.in',
                description: 'Production server'
            }
        ],
        components: {
            securitySchemes: {
                bearerAuth: {
                    type: 'http',
                    scheme: 'bearer',
                    bearerFormat: 'JWT'
                },
                apiKey: {
                    type: 'apiKey',
                    in: 'header',
                    name: 'X-API-Key'
                }
            },
            schemas: {
                College: {
                    type: 'object',
                    required: ['name', 'type', 'affiliation', 'establishedYear', 'location', 'contact'],
                    properties: {
                        id: {
                            type: 'string',
                            description: 'Unique identifier for the college'
                        },
                        name: {
                            type: 'string',
                            description: 'Full name of the college',
                            example: 'Government College for Women, Srinagar'
                        },
                        shortName: {
                            type: 'string',
                            description: 'Short name or abbreviation',
                            example: 'GCW Srinagar'
                        },
                        type: {
                            type: 'string',
                            enum: ['government', 'private', 'aided', 'autonomous', 'deemed'],
                            description: 'Type of college'
                        },
                        affiliation: {
                            type: 'string',
                            description: 'Affiliated university or board',
                            example: 'University of Kashmir'
                        },
                        establishedYear: {
                            type: 'integer',
                            minimum: 1800,
                            maximum: 2030,
                            description: 'Year the college was established'
                        },
                        status: {
                            type: 'string',
                            enum: ['active', 'inactive', 'pending_approval', 'suspended'],
                            description: 'Current status of the college'
                        },
                        location: {
                            $ref: '#/components/schemas/Location'
                        },
                        contact: {
                            $ref: '#/components/schemas/Contact'
                        },
                        academics: {
                            $ref: '#/components/schemas/Academics'
                        },
                        infrastructure: {
                            $ref: '#/components/schemas/Infrastructure'
                        },
                        statistics: {
                            $ref: '#/components/schemas/Statistics'
                        },
                        fees: {
                            $ref: '#/components/schemas/Fees'
                        },
                        governmentData: {
                            $ref: '#/components/schemas/GovernmentData'
                        },
                        metadata: {
                            $ref: '#/components/schemas/Metadata'
                        }
                    }
                },
                Location: {
                    type: 'object',
                    required: ['address', 'district', 'state', 'pincode'],
                    properties: {
                        address: {
                            type: 'string',
                            description: 'Full address of the college'
                        },
                        district: {
                            type: 'string',
                            description: 'District name'
                        },
                        state: {
                            type: 'string',
                            description: 'State name'
                        },
                        pincode: {
                            type: 'string',
                            pattern: '^[0-9]{6}$',
                            description: '6-digit postal code'
                        },
                        coordinates: {
                            type: 'object',
                            properties: {
                                latitude: {
                                    type: 'number',
                                    minimum: -90,
                                    maximum: 90
                                },
                                longitude: {
                                    type: 'number',
                                    minimum: -180,
                                    maximum: 180
                                }
                            }
                        }
                    }
                },
                Contact: {
                    type: 'object',
                    required: ['phone', 'email'],
                    properties: {
                        phone: {
                            type: 'array',
                            items: {
                                type: 'string',
                                pattern: '^[+]?[0-9]{10,15}$'
                            },
                            description: 'Phone numbers'
                        },
                        email: {
                            type: 'array',
                            items: {
                                type: 'string',
                                format: 'email'
                            },
                            description: 'Email addresses'
                        },
                        website: {
                            type: 'string',
                            format: 'uri',
                            description: 'Official website URL'
                        },
                        fax: {
                            type: 'string',
                            description: 'Fax number'
                        }
                    }
                },
                Academics: {
                    type: 'object',
                    properties: {
                        courses: {
                            type: 'array',
                            items: {
                                $ref: '#/components/schemas/Course'
                            }
                        },
                        departments: {
                            type: 'array',
                            items: {
                                $ref: '#/components/schemas/Department'
                            }
                        },
                        accreditations: {
                            type: 'array',
                            items: {
                                type: 'string'
                            }
                        }
                    }
                },
                Course: {
                    type: 'object',
                    properties: {
                        name: {
                            type: 'string',
                            description: 'Course name'
                        },
                        code: {
                            type: 'string',
                            description: 'Course code'
                        },
                        degree: {
                            type: 'string',
                            enum: ['certificate', 'diploma', 'undergraduate', 'postgraduate', 'doctoral']
                        },
                        duration: {
                            type: 'integer',
                            description: 'Duration in years'
                        },
                        seats: {
                            type: 'integer',
                            description: 'Total available seats'
                        }
                    }
                },
                Department: {
                    type: 'object',
                    properties: {
                        name: {
                            type: 'string',
                            description: 'Department name'
                        },
                        head: {
                            type: 'string',
                            description: 'Head of department'
                        },
                        facultyCount: {
                            type: 'integer',
                            description: 'Number of faculty members'
                        }
                    }
                },
                Infrastructure: {
                    type: 'object',
                    properties: {
                        totalArea: {
                            type: 'number',
                            description: 'Total area in acres'
                        },
                        builtUpArea: {
                            type: 'number',
                            description: 'Built-up area in square feet'
                        },
                        facilities: {
                            type: 'array',
                            items: {
                                type: 'string',
                                enum: ['library', 'laboratory', 'hostel', 'cafeteria', 'sports', 'auditorium', 'parking', 'wifi', 'medical']
                            }
                        },
                        classrooms: {
                            type: 'integer',
                            description: 'Number of classrooms'
                        },
                        laboratories: {
                            type: 'integer',
                            description: 'Number of laboratories'
                        }
                    }
                },
                Statistics: {
                    type: 'object',
                    properties: {
                        totalStudents: {
                            type: 'integer',
                            description: 'Total number of students'
                        },
                        facultyCount: {
                            type: 'integer',
                            description: 'Total number of faculty'
                        },
                        studentFacultyRatio: {
                            type: 'number',
                            description: 'Student to faculty ratio'
                        },
                        placementRate: {
                            type: 'number',
                            minimum: 0,
                            maximum: 100,
                            description: 'Placement rate percentage'
                        },
                        averagePackage: {
                            type: 'number',
                            description: 'Average placement package in lakhs'
                        }
                    }
                },
                Fees: {
                    type: 'object',
                    properties: {
                        tuitionFee: {
                            type: 'number',
                            description: 'Annual tuition fee'
                        },
                        hostelFee: {
                            type: 'number',
                            description: 'Annual hostel fee'
                        },
                        otherFees: {
                            type: 'number',
                            description: 'Other miscellaneous fees'
                        }
                    }
                },
                GovernmentData: {
                    type: 'object',
                    properties: {
                        aisheCode: {
                            type: 'string',
                            description: 'AISHE unique code'
                        },
                        ugcCode: {
                            type: 'string',
                            description: 'UGC recognition code'
                        },
                        naacGrade: {
                            type: 'string',
                            enum: ['A++', 'A+', 'A', 'B++', 'B+', 'B', 'C', 'D'],
                            description: 'NAAC accreditation grade'
                        },
                        complianceStatus: {
                            type: 'object',
                            properties: {
                                ugc: { type: 'boolean' },
                                aicte: { type: 'boolean' },
                                naac: { type: 'boolean' },
                                fireNoc: { type: 'boolean' }
                            }
                        }
                    }
                },
                Metadata: {
                    type: 'object',
                    properties: {
                        createdAt: {
                            type: 'string',
                            format: 'date-time'
                        },
                        updatedAt: {
                            type: 'string',
                            format: 'date-time'
                        },
                        dataSource: {
                            type: 'string',
                            enum: ['manual', 'jk_education_dept', 'ugc_api', 'aicte_api', 'naac_api', 'bulk_import']
                        },
                        verificationStatus: {
                            type: 'string',
                            enum: ['pending', 'verified', 'rejected', 'needs_review']
                        },
                        qualityScore: {
                            type: 'number',
                            minimum: 0,
                            maximum: 100
                        }
                    }
                },
                SearchQuery: {
                    type: 'object',
                    properties: {
                        query: {
                            type: 'string',
                            description: 'Search query string'
                        },
                        filters: {
                            $ref: '#/components/schemas/CollegeFilters'
                        },
                        sort: {
                            type: 'object',
                            properties: {
                                field: {
                                    type: 'string',
                                    enum: ['name', 'establishedYear', 'qualityScore', 'totalStudents', 'placementRate']
                                },
                                order: {
                                    type: 'string',
                                    enum: ['asc', 'desc']
                                }
                            }
                        },
                        pagination: {
                            type: 'object',
                            properties: {
                                page: {
                                    type: 'integer',
                                    minimum: 1,
                                    default: 1
                                },
                                limit: {
                                    type: 'integer',
                                    minimum: 1,
                                    maximum: 100,
                                    default: 20
                                }
                            }
                        }
                    }
                },
                CollegeFilters: {
                    type: 'object',
                    properties: {
                        type: {
                            type: 'array',
                            items: {
                                type: 'string',
                                enum: ['government', 'private', 'aided', 'autonomous', 'deemed']
                            }
                        },
                        district: {
                            type: 'array',
                            items: {
                                type: 'string'
                            }
                        },
                        affiliation: {
                            type: 'array',
                            items: {
                                type: 'string'
                            }
                        },
                        establishedYear: {
                            type: 'object',
                            properties: {
                                min: { type: 'integer' },
                                max: { type: 'integer' }
                            }
                        },
                        naacGrade: {
                            type: 'array',
                            items: {
                                type: 'string',
                                enum: ['A++', 'A+', 'A', 'B++', 'B+', 'B', 'C', 'D']
                            }
                        },
                        facilities: {
                            type: 'array',
                            items: {
                                type: 'string'
                            }
                        }
                    }
                },
                BulkImportRequest: {
                    type: 'object',
                    required: ['source', 'data'],
                    properties: {
                        source: {
                            type: 'string',
                            enum: ['manual', 'jk_education_dept', 'ugc_api', 'aicte_api', 'naac_api', 'bulk_import']
                        },
                        data: {
                            type: 'array',
                            items: {
                                type: 'object'
                            }
                        },
                        options: {
                            type: 'object',
                            properties: {
                                skipDuplicates: { type: 'boolean', default: true },
                                updateExisting: { type: 'boolean', default: false },
                                batchSize: { type: 'integer', minimum: 1, maximum: 100, default: 50 }
                            }
                        }
                    }
                },
                ExportRequest: {
                    type: 'object',
                    required: ['format'],
                    properties: {
                        format: {
                            type: 'string',
                            enum: ['csv', 'excel', 'json', 'pdf']
                        },
                        template: {
                            type: 'string',
                            enum: ['standard', 'government_report', 'academic_summary', 'compliance_report']
                        },
                        filters: {
                            $ref: '#/components/schemas/CollegeFilters'
                        },
                        fields: {
                            type: 'array',
                            items: {
                                type: 'string'
                            },
                            description: 'Specific fields to include in export'
                        }
                    }
                },
                ApiResponse: {
                    type: 'object',
                    properties: {
                        success: {
                            type: 'boolean'
                        },
                        data: {
                            type: 'object'
                        },
                        message: {
                            type: 'string'
                        },
                        timestamp: {
                            type: 'string',
                            format: 'date-time'
                        }
                    }
                },
                ErrorResponse: {
                    type: 'object',
                    properties: {
                        success: {
                            type: 'boolean',
                            example: false
                        },
                        error: {
                            type: 'object',
                            properties: {
                                code: {
                                    type: 'string',
                                    example: 'VALIDATION_ERROR'
                                },
                                message: {
                                    type: 'string',
                                    example: 'Validation failed'
                                },
                                details: {
                                    type: 'array',
                                    items: {
                                        type: 'object'
                                    }
                                },
                                timestamp: {
                                    type: 'string',
                                    format: 'date-time'
                                },
                                path: {
                                    type: 'string'
                                },
                                method: {
                                    type: 'string'
                                }
                            }
                        }
                    }
                }
            },
            responses: {
                BadRequest: {
                    description: 'Bad Request',
                    content: {
                        'application/json': {
                            schema: {
                                $ref: '#/components/schemas/ErrorResponse'
                            }
                        }
                    }
                },
                Unauthorized: {
                    description: 'Unauthorized',
                    content: {
                        'application/json': {
                            schema: {
                                $ref: '#/components/schemas/ErrorResponse'
                            }
                        }
                    }
                },
                Forbidden: {
                    description: 'Forbidden',
                    content: {
                        'application/json': {
                            schema: {
                                $ref: '#/components/schemas/ErrorResponse'
                            }
                        }
                    }
                },
                NotFound: {
                    description: 'Not Found',
                    content: {
                        'application/json': {
                            schema: {
                                $ref: '#/components/schemas/ErrorResponse'
                            }
                        }
                    }
                },
                TooManyRequests: {
                    description: 'Too Many Requests',
                    content: {
                        'application/json': {
                            schema: {
                                $ref: '#/components/schemas/ErrorResponse'
                            }
                        }
                    }
                },
                InternalServerError: {
                    description: 'Internal Server Error',
                    content: {
                        'application/json': {
                            schema: {
                                $ref: '#/components/schemas/ErrorResponse'
                            }
                        }
                    }
                }
            }
        },
        security: [
            {
                bearerAuth: []
            }
        ],
        tags: [
            {
                name: 'Colleges',
                description: 'College management operations'
            },
            {
                name: 'Search',
                description: 'Search and filtering operations'
            },
            {
                name: 'Bulk Operations',
                description: 'Bulk import and export operations'
            },
            {
                name: 'Analytics',
                description: 'Analytics and reporting'
            },
            {
                name: 'Admin',
                description: 'Administrative operations'
            },
            {
                name: 'Sync',
                description: 'Data synchronization operations'
            }
        ]
    },
    apis: [
        './src/routes/*.ts',
        './src/controllers/*.ts'
    ]
};
const specs = (0, swagger_jsdoc_1.default)(options);
exports.swaggerSpecs = specs;
const setupSwagger = (app) => {
    // Swagger UI setup
    app.use('/api-docs', swagger_ui_express_1.default.serve, swagger_ui_express_1.default.setup(specs, {
        explorer: true,
        customCss: `
      .swagger-ui .topbar { display: none }
      .swagger-ui .info { margin: 50px 0 }
      .swagger-ui .info .title { color: #3b82f6 }
    `,
        customSiteTitle: 'College Data Management API',
        swaggerOptions: {
            persistAuthorization: true,
            displayRequestDuration: true,
            filter: true,
            showExtensions: true,
            showCommonExtensions: true
        }
    }));
    // JSON endpoint for the OpenAPI spec
    app.get('/api-docs.json', (req, res) => {
        res.setHeader('Content-Type', 'application/json');
        res.send(specs);
    });
    console.log('📚 API Documentation available at /api-docs');
};
exports.setupSwagger = setupSwagger;
//# sourceMappingURL=swagger.js.map