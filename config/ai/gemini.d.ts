import { GoogleGenerativeAI } from '@google/generative-ai';
declare let genAI: GoogleGenerativeAI;
declare let model: any;
export declare const initializeGeminiAI: () => Promise<void>;
export interface CareerGuidanceRequest {
    userProfile: {
        interests: string[];
        skills: string[];
        education: string;
        experience: string;
        goals: string;
        location: string;
    };
    question: string;
    context?: string;
}
export interface CareerGuidanceResponse {
    recommendations: string[];
    careerPaths: Array<{
        title: string;
        description: string;
        requirements: string[];
        salary: string;
        growth: string;
    }>;
    courses: Array<{
        name: string;
        institution: string;
        duration: string;
        cost: string;
        location: string;
    }>;
    nextSteps: string[];
    aiInsights: string;
}
export declare const generateCareerGuidance: (request: CareerGuidanceRequest) => Promise<CareerGuidanceResponse>;
export declare const generatePersonalizedAssessment: (userResponses: Record<string, any>) => Promise<any>;
export declare const generateEducationalRecommendations: (userProfile: any, targetCareer: string) => Promise<any>;
export { model, genAI };
//# sourceMappingURL=gemini.d.ts.map