"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.genAI = exports.model = exports.generateEducationalRecommendations = exports.generatePersonalizedAssessment = exports.generateCareerGuidance = exports.initializeGeminiAI = void 0;
const generative_ai_1 = require("@google/generative-ai");
const logger_1 = require("../../utils/logger");
let genAI;
let model;
const initializeGeminiAI = async () => {
    try {
        const apiKey = process.env.GOOGLE_GEMINI_API_KEY;
        if (!apiKey) {
            logger_1.logger.warn('Google Gemini API key not found. AI features will be disabled.');
            return;
        }
        exports.genAI = genAI = new generative_ai_1.GoogleGenerativeAI(apiKey);
        exports.model = model = genAI.getGenerativeModel({
            model: process.env.GOOGLE_GEMINI_MODEL || 'gemini-pro',
            generationConfig: {
                maxOutputTokens: parseInt(process.env.GOOGLE_GEMINI_MAX_TOKENS || '2048'),
                temperature: parseFloat(process.env.GOOGLE_GEMINI_TEMPERATURE || '0.7'),
            },
        });
        // Test the connection
        const result = await model.generateContent('Hello, test connection.');
        await result.response;
        logger_1.logger.info('✅ Google Gemini AI initialized successfully');
    }
    catch (error) {
        logger_1.logger.error('Failed to initialize Google Gemini AI:', error);
        throw error;
    }
};
exports.initializeGeminiAI = initializeGeminiAI;
const generateCareerGuidance = async (request) => {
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
        logger_1.logger.info('Career guidance generated successfully');
        return parsedResponse;
    }
    catch (error) {
        logger_1.logger.error('Error generating career guidance:', error);
        throw new Error('Failed to generate career guidance');
    }
};
exports.generateCareerGuidance = generateCareerGuidance;
const generatePersonalizedAssessment = async (userResponses) => {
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
        logger_1.logger.info('Personalized assessment generated successfully');
        return parsedResponse;
    }
    catch (error) {
        logger_1.logger.error('Error generating personalized assessment:', error);
        throw new Error('Failed to generate personalized assessment');
    }
};
exports.generatePersonalizedAssessment = generatePersonalizedAssessment;
const generateEducationalRecommendations = async (userProfile, targetCareer) => {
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
        logger_1.logger.info('Educational recommendations generated successfully');
        return parsedResponse;
    }
    catch (error) {
        logger_1.logger.error('Error generating educational recommendations:', error);
        throw new Error('Failed to generate educational recommendations');
    }
};
exports.generateEducationalRecommendations = generateEducationalRecommendations;
//# sourceMappingURL=gemini.js.map