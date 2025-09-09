import { GoogleGenerativeAI } from '@google/generative-ai';
import { logger } from '../../utils/logger';

let genAI: GoogleGenerativeAI;
let model: any;

export const initializeGeminiAI = async (): Promise<void> => {
  try {
    const apiKey = process.env.GOOGLE_GEMINI_API_KEY;
    
    if (!apiKey) {
      logger.warn('Google Gemini API key not found. AI features will be disabled.');
      return;
    }

    genAI = new GoogleGenerativeAI(apiKey);
    model = genAI.getGenerativeModel({
      model: process.env.GOOGLE_GEMINI_MODEL || 'gemini-pro',
      generationConfig: {
        maxOutputTokens: parseInt(process.env.GOOGLE_GEMINI_MAX_TOKENS || '2048'),
        temperature: parseFloat(process.env.GOOGLE_GEMINI_TEMPERATURE || '0.7'),
      },
    });

    // Test the connection
    const result = await model.generateContent('Hello, test connection.');
    await result.response;
    
    logger.info('✅ Google Gemini AI initialized successfully');
  } catch (error) {
    logger.error('Failed to initialize Google Gemini AI:', error);
    throw error;
  }
};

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

export const generateCareerGuidance = async (
  request: CareerGuidanceRequest
): Promise<CareerGuidanceResponse> => {
  try {
    if (!model) {
      throw new Error('Google Gemini AI not initialized');
    }

    const prompt = `
You are an expert career counselor for the Government of Jammu & Kashmir's Career & Education Advisor Platform.

User Profile:
- Interests: ${request.userProfile.interests.join(', ')}
- Skills: ${request.userProfile.skills.join(', ')}
- Education: ${request.userProfile.education}
- Experience: ${request.userProfile.experience}
- Goals: ${request.userProfile.goals}
- Location: ${request.userProfile.location}

User Question: ${request.question}
${request.context ? `Additional Context: ${request.context}` : ''}

Please provide comprehensive career guidance including:
1. Specific career recommendations based on their profile
2. Detailed career paths with requirements and growth potential
3. Relevant courses and educational institutions in Jammu & Kashmir
4. Actionable next steps
5. AI-powered insights and personalized advice

Focus on opportunities available in Jammu & Kashmir and nearby regions.
Provide practical, actionable advice suitable for Indian students and professionals.

Respond in JSON format with the following structure:
{
  "recommendations": ["array of specific career recommendations"],
  "careerPaths": [
    {
      "title": "Career title",
      "description": "Detailed description",
      "requirements": ["list of requirements"],
      "salary": "Salary range",
      "growth": "Growth potential"
    }
  ],
  "courses": [
    {
      "name": "Course name",
      "institution": "Institution name",
      "duration": "Duration",
      "cost": "Cost range",
      "location": "Location"
    }
  ],
  "nextSteps": ["actionable next steps"],
  "aiInsights": "Personalized AI insights and advice"
}
`;

    const result = await model.generateContent(prompt);
    const response = await result.response;
    const text = response.text();

    // Parse JSON response
    const parsedResponse = JSON.parse(text);
    
    logger.info('Career guidance generated successfully');
    
    return parsedResponse;
  } catch (error) {
    logger.error('Error generating career guidance:', error);
    throw new Error('Failed to generate career guidance');
  }
};

export const generatePersonalizedAssessment = async (
  userResponses: Record<string, any>
): Promise<any> => {
  try {
    if (!model) {
      throw new Error('Google Gemini AI not initialized');
    }

    const prompt = `
You are an expert career assessment specialist. Analyze the following user responses to a career assessment questionnaire and provide personalized insights.

User Responses:
${JSON.stringify(userResponses, null, 2)}

Please provide:
1. Personality type analysis
2. Career compatibility scores
3. Recommended career clusters
4. Skills assessment
5. Development areas
6. Personalized recommendations

Respond in JSON format with detailed analysis and recommendations.
`;

    const result = await model.generateContent(prompt);
    const response = await result.response;
    const text = response.text();

    const parsedResponse = JSON.parse(text);
    
    logger.info('Personalized assessment generated successfully');
    
    return parsedResponse;
  } catch (error) {
    logger.error('Error generating personalized assessment:', error);
    throw new Error('Failed to generate personalized assessment');
  }
};

export const generateEducationalRecommendations = async (
  userProfile: any,
  targetCareer: string
): Promise<any> => {
  try {
    if (!model) {
      throw new Error('Google Gemini AI not initialized');
    }

    const prompt = `
You are an educational counselor specializing in Jammu & Kashmir region. Provide educational recommendations for a user pursuing ${targetCareer}.

User Profile:
${JSON.stringify(userProfile, null, 2)}

Please provide:
1. Recommended educational paths
2. Specific institutions in Jammu & Kashmir
3. Course requirements and duration
4. Cost estimates
5. Admission procedures
6. Scholarship opportunities
7. Alternative learning paths

Focus on institutions and opportunities available in Jammu & Kashmir and nearby regions.

Respond in JSON format with detailed educational recommendations.
`;

    const result = await model.generateContent(prompt);
    const response = await result.response;
    const text = response.text();

    const parsedResponse = JSON.parse(text);
    
    logger.info('Educational recommendations generated successfully');
    
    return parsedResponse;
  } catch (error) {
    logger.error('Error generating educational recommendations:', error);
    throw new Error('Failed to generate educational recommendations');
  }
};

// Export the model for direct use if needed
export { model, genAI };
